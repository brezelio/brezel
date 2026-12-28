import { createHash, randomUUID } from "node:crypto"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { getProjectDir } from "./exec"

export const projectId = createHash("sha256").update(getProjectDir()).digest("hex").slice(0, 20)
export const nodeLabel = `io.brezel.tailnet.project=${projectId}`
const image = "tailscale/tailscale:v1.106.6@sha256:b6f00ab1c0a8423591e587847c58ac21f64c043fc644a161a7f85791dbd94f45"

type Docker = (args: string[], input?: string, signal?: AbortSignal) => Promise<string>

const runDocker: Docker = async (args, input, signal) => {
  signal?.throwIfAborted()
  const child = Bun.spawn(["docker", ...args], {
    stdin: input ? new Blob([input]) : "ignore",
    stdout: "pipe",
    stderr: "ignore",
    signal,
  })
  const output = await new Response(child.stdout).text()
  if (await child.exited !== 0) throw new Error("Tailscale container operation failed")
  return output
}

// Only the host supervisor owns this directory. Never mount it in the application stack.
export async function runTailnetNode(
  signal: AbortSignal,
  issueKey: () => Promise<string>,
  ready: (socket: string) => void,
  system: string,
  docker: Docker = runDocker,
): Promise<never> {
  signal.throwIfAborted()
  const uid = process.getuid?.()
  const gid = process.getgid?.()
  if (!uid || gid === undefined) throw new Error("A non-root Unix user is required for Tailscale")
  const uuid = randomUUID()
  const name = `brezel-ts-${uuid}`
  const slug = system.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 41).replace(/^-|-$/g, "") || "system"
  const hostname = `brezel-local-${slug}-${uuid.slice(0, 8)}`
  const dir = await mkdtemp(join(tmpdir(), "brezel-ts-"))
  const cli = [name, "tailscale", "--socket=/run/node/ts.sock"]
  try {
    // Let Docker finish creating the container before attempting removal on cancellation.
    await docker([
      "run", "--detach", "--rm", "--name", name, "--label", nodeLabel, "--user", `${uid}:${gid}`,
      "--cap-drop=ALL", "--security-opt=no-new-privileges", "--read-only", "--log-driver=none",
      "--tmpfs", "/tmp:rw,noexec,nosuid,nodev", "--mount", `type=bind,src=${dir},dst=/run/node`,
      "--entrypoint", "tailscaled", image, "--tun=userspace-networking", "--state=mem:",
      "--statedir=/tmp/ts", "--socket=/run/node/ts.sock", "--no-logs-no-support",
    ])
    signal.throwIfAborted()
    const key = await issueKey()
    signal.throwIfAborted()
    if (!/^tskey-auth-[a-zA-Z0-9_-]+$/.test(key)) throw new Error("Invalid Tailscale key")
    await docker([
      "exec", "-i", ...cli, "up", "--auth-key=file:/dev/stdin", `--hostname=${hostname}`,
      "--shields-up", "--accept-dns", "--accept-routes", "--timeout=30s",
    ], key, signal)
    const status = JSON.parse(await docker(["exec", ...cli, "status", "--json"], undefined, signal))
    if (status.BackendState !== "Running" || !Array.isArray(status.TailscaleIPs) || !status.TailscaleIPs.length) {
      throw new Error("Tailscale node unavailable")
    }
    signal.throwIfAborted()
    ready(join(dir, "ts.sock"))
    await docker(["wait", name], undefined, signal)
    throw new Error("Tailscale node stopped")
  } finally {
    try {
      await docker(["rm", "--force", name])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
}
