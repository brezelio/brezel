import { expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { runTailnetNode } from "./tailnet"

const key = "tskey-auth-test"

test("only stdin receives the key and the private socket is removed on exit", async () => {
  const calls: string[][] = []
  let socket = ""
  const docker = async (args: string[], input?: string) => {
    calls.push(args)
    if (args.includes("up")) expect(input).toBe(key)
    else expect(input).toBeUndefined()
    if (args.includes("status")) return JSON.stringify({ BackendState: "Running", TailscaleIPs: ["100.64.0.1"] })
    if (args[0] === "wait") throw new Error("node exited")
    return ""
  }
  await expect(runTailnetNode(new AbortController().signal, async () => key, path => {
    socket = path
    expect(existsSync(path.slice(0, path.lastIndexOf("/")))).toBe(true)
  }, "Brezel_Test", docker)).rejects.toThrow()
  expect(socket).toEndWith("/ts.sock")
  expect(existsSync(socket.slice(0, socket.lastIndexOf("/")))).toBe(false)
  expect(calls.map(args => args[0])).toEqual(["run", "exec", "exec", "wait", "rm"])
  expect(calls.flat().join(" ")).not.toContain(key)
  expect(calls[0]).toContain("--read-only")
  expect(calls[0]).toContain("--cap-drop=ALL")
  expect(calls[1]).toContain("--auth-key=file:/dev/stdin")
  expect(calls[1]).toContain("--accept-routes")
  expect(calls[1].find(arg => arg.startsWith("--hostname="))).toMatch(/^--hostname=brezel-local-brezel-test-[a-f0-9]{8}$/)
})

test("cancellation while obtaining a key cannot log in or report readiness", async () => {
  const control = new AbortController()
  const calls: string[] = []
  let ready = false
  await expect(runTailnetNode(control.signal, async () => {
    control.abort()
    return key
  }, () => { ready = true }, "main", async args => {
    calls.push(args[0])
    return ""
  })).rejects.toThrow()
  expect(calls).toEqual(["run", "rm"])
  expect(ready).toBe(false)
})

test("a failed health check always removes the node", async () => {
  const calls: string[] = []
  let ready = false
  await expect(runTailnetNode(new AbortController().signal, async () => key, () => { ready = true }, "main", async args => {
    calls.push(args[0])
    return '{"BackendState":"NeedsLogin"}'
  })).rejects.toThrow()
  expect(calls).toEqual(["run", "exec", "exec", "rm"])
  expect(ready).toBe(false)
})
