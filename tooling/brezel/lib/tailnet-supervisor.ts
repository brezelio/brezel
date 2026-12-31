import { spawnSync } from "node:child_process"
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs"
import { createServer, type Socket } from "node:net"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { getProjectDir } from "./exec"
import { runTailnetNode, nodeLabel, projectId } from "./tailnet"

const project = getProjectDir()

export function brokerDirectory(): string | null {
  if (process.platform !== "linux" || !process.getuid?.()) return null
  // Docker may restart before the CLI after a reboot. A bind source in /tmp can then be recreated as root.
  const dir = join(homedir(), ".local", "state", "brezel", `net-${projectId}`)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const stat = lstatSync(dir)
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o077)) {
    throw new Error(`Unsafe local network access directory: ${dir} (expected owner UID ${process.getuid()} and mode 0700)`)
  }
  return dir
}

export function removeTailnetNodes(): void {
  const result = spawnSync("docker", ["ps", "-aq", "--filter", `label=${nodeLabel}`], { encoding: "utf8" })
  const ids = result.stdout?.split(/\s+/).filter(value => /^[a-f0-9]{12,64}$/.test(value)) ?? []
  if (ids.length && spawnSync("docker", ["rm", "-f", ...ids], { stdio: "ignore" }).status !== 0) {
    console.error("Could not remove all local Tailscale nodes")
  }
}

export function launchNode(socket: Socket, run = runTailnetNode): void {
  const controller = new AbortController()
  socket.on("error", () => socket.destroy())
  socket.on("close", () => controller.abort())
  socket.setTimeout(5000, () => socket.destroy())
  socket.setEncoding("utf8")
  let input = ""
  socket.on("data", chunk => {
    input += chunk
    if (input.length > 4096) return socket.destroy()
    if (!input.includes("\n")) return
    let request
    try {
      request = JSON.parse(input)
    } catch {
      return socket.destroy()
    }
    const { key, system } = request ?? {}
    if (typeof system !== "string" || typeof key !== "string" || !/^tskey-auth-[a-zA-Z0-9_-]+$/.test(key)) return socket.destroy()
    socket.setTimeout(0)
    socket.removeAllListeners("data")
    socket.on("data", () => socket.destroy())
    void run(controller.signal, async () => key, path => socket.write(`${path}\n`), system).catch(() => socket.destroy())
  })
}

export function startTailnetSupervisor(run = runTailnetNode): () => void {
  const dir = brokerDirectory()
  if (!dir) return () => {}
  removeTailnetNodes()
  const privateDir = mkdtempSync(join(tmpdir(), "brezel-launch-"))
  const launcher = join(privateDir, "launch.sock")
  const binary = join(privateDir, "tailnet-local")
  const operator = join(project, "../operator")
  const compiler = Bun.which("mise") ? ["mise", "x", "go@1.26.0", "--", "go"] : ["go"]
  const built = existsSync(join(operator, "cmd/tailnet-local/main.go")) && spawnSync(compiler[0], [
    ...compiler.slice(1), "build", "-o", binary, "./cmd/tailnet-local",
  ], { cwd: operator, timeout: 60000, stdio: "ignore" }).status === 0
  if (!built) {
    rmSync(privateDir, { recursive: true })
    console.warn("Tailscale unavailable: local development requires ../operator and Go 1.26.")
    return () => {}
  }
  for (const name of readdirSync(dir)) {
    if (/^(control|[a-f0-9]{16})\.sock$/.test(name)) rmSync(join(dir, name), { force: true })
  }
  const server = createServer(socket => launchNode(socket, run))
  server.listen(launcher)
  const child = Bun.spawn([binary, dir, launcher], { stdin: "pipe", stdout: "ignore", stderr: "ignore" })
  let stopped = false
  const stop = () => {
    if (stopped) return
    stopped = true
    child.stdin.end()
    server.close()
    removeTailnetNodes()
    rmSync(privateDir, { recursive: true, force: true })
  }
  void child.exited.then(() => {
    if (!stopped) console.error("Local Tailscale supervisor stopped unexpectedly")
    stop()
  })
  return stop
}
