import { expect, test } from "bun:test"
import { once } from "node:events"
import { chmodSync, lstatSync, mkdtempSync, rmSync } from "node:fs"
import { connect, createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { launchNode } from "./tailnet-supervisor"

test.skipIf(process.platform !== "linux" || !process.getuid?.())("broker uses private persistent storage and rejects unsafe permissions", () => {
  const home = mkdtempSync(join(tmpdir(), "broker-test-"))
  try {
    const run = () => Bun.spawnSync([process.execPath, "--no-env-file", "-e",
      'import {brokerDirectory} from "./tailnet-supervisor"; console.log(brokerDirectory())',
    ], { cwd: import.meta.dir, env: { ...process.env, HOME: home, TMPDIR: home } })
    const dir = run().stdout.toString().trim()
    expect(dir.startsWith(join(home, ".local/state/brezel/"))).toBe(true)
    expect(lstatSync(dir).mode & 0o777).toBe(0o700)
    expect(run().stdout.toString().trim()).toBe(dir)
    chmodSync(dir, 0o755)
    expect(run().stderr.toString()).toContain("Unsafe local network access directory")
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test("host launcher rejects OAuth secrets and cancels the node when its private connection closes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "launch-test-"))
  const path = join(dir, "launch.sock")
  const keys: string[] = []
  const stopped = Promise.withResolvers<void>()
  const server = createServer(socket => launchNode(socket, async (signal, issue, ready, system) => {
    keys.push(`${system}:${await issue()}`)
    ready("/private/ts.sock")
    await once(signal, "abort")
    stopped.resolve()
    throw new Error("aborted")
  }))
  try {
    server.listen(path)
    await once(server, "listening")
    const invalid = connect(path)
    invalid.write(JSON.stringify({system: "main", key: "tskey-client-secret"}) + "\n")
    await once(invalid, "close")
    expect(keys).toEqual([])
    const valid = connect(path)
    valid.write('{"system":"main","key":"tskey-auth-')
    valid.write('test"}\n')
    const [reply] = await once(valid, "data")
    expect(reply.toString()).toBe("/private/ts.sock\n")
    valid.end()
    await stopped.promise
    expect(keys).toEqual(["main:tskey-auth-test"])
  } finally {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
