import { expect, test } from "bun:test"
import { once } from "node:events"
import { mkdtempSync, rmSync } from "node:fs"
import { connect, createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { launchNode } from "./tailnet-supervisor"

test("host launcher rejects OAuth secrets and cancels the node when its private connection closes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "launch-test-"))
  const path = join(dir, "launch.sock")
  const keys: string[] = []
  const stopped = Promise.withResolvers<void>()
  const server = createServer(socket => launchNode(socket, async (signal, issue, ready) => {
    keys.push(await issue())
    ready("/private/ts.sock")
    await once(signal, "abort")
    stopped.resolve()
    throw new Error("aborted")
  }))
  try {
    server.listen(path)
    await once(server, "listening")
    const invalid = connect(path)
    invalid.write("tskey-client-secret\n")
    await once(invalid, "close")
    expect(keys).toEqual([])
    const valid = connect(path)
    valid.write("tskey-auth-")
    valid.write("test\n")
    const [reply] = await once(valid, "data")
    expect(reply.toString()).toBe("/private/ts.sock\n")
    valid.end()
    await stopped.promise
    expect(keys).toEqual(["tskey-auth-test"])
  } finally {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
