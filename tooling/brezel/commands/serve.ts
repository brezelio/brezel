import { brokerDirectory, startTailnetSupervisor } from "../lib/tailnet-supervisor"
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { emitKeypressEvents } from "node:readline"
import { runComposeCommand as runCompose, runComposeCommandCaptured } from "../lib/compose"
import { runBakeryArgsStreamingCaptured } from "../lib/bakery"
import { getCommandMetadata } from "../lib/command-metadata"
import { getProjectEnvValue } from "../lib/env"
import { getProjectDir, runProjectCommandInteractive, runProjectCommandStreamingCaptured } from "../lib/exec"
import { readLoginInfo, type LoginInfo } from "../lib/login-info"
import { sendLinuxNotification } from "../lib/notifications"
import { buildCommandOutput, normalizeOutputLines } from "../lib/output"
import { ensureRuntimeState, readRuntimeState } from "../lib/runtime"
import { readStackStatus, readStackStatusAsync, type StackStatus } from "../lib/stack-status"
import { startWorkerReloadWatcher } from "../lib/worker-reload"
import { ansi, brezelLogo, centerLine, createLogoShimmerController, createScreenRenderer, type CommandOutput, hotkey, hyperlink, isPrintableInput, padVisible, paint, paintReset, renderInlineBox, renderInlineBoxLines, renderLogoLine, statusLine, stripAnsi, wrapOutputLines } from "../lib/ui"
import { startExploreDb } from "./explore-db"
import { runLogsCommand } from "./logs"
import { restartStack } from "./restart"

export async function runServeCommand(args: string[]): Promise<number> {
  let interactive = false
  let rebuild = false
  let skipStackStart = false
  const appSystem = getProjectEnvValue("APP_SYSTEM") || "example"
  let runtimeState = readRuntimeState()

  for (const arg of args) {
    if (arg === "interactive") {
      interactive = true
      continue
    }

    if (arg === "--rebuild") {
      rebuild = true
      continue
    }

    if (arg === "--skip-stack-start") {
      skipStackStart = true
      continue
    }

    console.error("Usage: brezel serve [interactive] [--rebuild]")
    return 1
  }

  if (interactive && !commandExists("zellij")) {
    console.error("zellij is required for brezel serve but was not found in PATH.")
    return 1
  }

  if (!skipStackStart) {
    // Validate the bind source before stopping a running stack.
    brokerDirectory()
    console.log("Cleaning up any existing Docker stack for this project")
    runCompose(["down", "--remove-orphans"], { profiles: ["db-explore"] })

    runtimeState = await ensureRuntimeState(appSystem)

    console.log("Starting brezel using Docker Compose")
    if (rebuild) {
      console.log("Rebuilding Docker images first...")
      const buildExitCode = runCompose(["build"])
      if (buildExitCode !== 0) {
        return buildExitCode
      }
    }

    const databaseExitCode = ensureDatabaseInitialized()
    if (databaseExitCode !== 0) {
      runCompose(["down", "--remove-orphans"])
      return databaseExitCode
    }

    const upExitCode = runCompose(["up", "-d", "--remove-orphans"])
    if (upExitCode !== 0) {
      return upExitCode
    }
  }

  let cleanedUp = false
  let inForegroundAction = false
  const stopTailnet = startTailnetSupervisor()
  const stopWorkerReloadWatcher = startWorkerReloadWatcher()

  const cleanup = () => {
    if (cleanedUp) {
      return
    }

    stopTailnet()
    stopWorkerReloadWatcher()
    clearTerminalAfterDashboard()
    console.log("")
    console.log("Cleaning up and shutting down Brezel stack...")
    console.log("")

    cleanedUp = true
    runCompose(["down", "--remove-orphans"], { profiles: ["db-explore"] })
  }

  const handleSignal = (_signal: NodeJS.Signals) => {
    if (inForegroundAction) {
      return
    }

    cleanup()
    process.exit(128)
  }

  process.on("SIGINT", handleSignal)
  process.on("SIGTERM", handleSignal)
  process.on("SIGHUP", handleSignal)

  let sessionExitCode = 0

  if (interactive) {
    const layoutPath = join(getProjectDir(), "bin", "assets", "zellij", "layout.kdl")
    sessionExitCode = await runProjectCommandInteractive({
      unixCommand: "zellij",
      windowsCommand: "zellij",
      args: ["--layout", layoutPath],
    })
  } else {
    runtimeState = runtimeState ?? await ensureRuntimeState(appSystem)
    console.log("")
    console.log("Brezel stack has started.")
    console.log("")
    console.log("=== Service Dashboard ===")

    sessionExitCode = await runServeControlLoop(appSystem, runtimeState.urls.spa, {
      setForegroundAction(value) {
        inForegroundAction = value
      },
      stop() {
        cleanup()
      },
    })
  }

  process.removeListener("SIGINT", handleSignal)
  process.removeListener("SIGTERM", handleSignal)
  process.removeListener("SIGHUP", handleSignal)

  cleanup()
  return sessionExitCode
}

// Only `brezel setup` initializes the database (e.g. after `brezel teardown`). Without it,
// workers and scheduler crash on the missing schema and restart forever.
function ensureDatabaseInitialized(): number {
  console.log("Checking the Brezel database")
  const upExitCode = runCompose(["up", "-d", "--wait", "mariadb"])
  if (upExitCode !== 0) {
    return upExitCode
  }

  const result = runComposeCommandCaptured([
    "exec", "-T", "mariadb", "mariadb",
    `--user=${getProjectEnvValue("TENANCY_USERNAME") || "brezel"}`,
    `--password=${getProjectEnvValue("TENANCY_PASSWORD") || "secret"}`,
    `--database=${getProjectEnvValue("TENANCY_DATABASE") || "brezel_meta"}`,
    "-N", "-e", "SELECT 1 FROM systems WHERE deleted_at IS NULL LIMIT 1",
  ])

  if (result.exitCode === 0 && result.stdout.trim() === "1") {
    return 0
  }

  if (result.exitCode !== 0 && !result.stderr.includes("ERROR 1146")) {
    console.error(result.stderr.trim())
    console.error("Could not check whether the Brezel database is initialized.")
    return 1
  }

  console.error("")
  console.error("The Brezel database is not initialized (e.g. after `brezel teardown`).")
  console.error("Run `brezel setup` first; it initializes the database and starts Brezel afterwards.")
  return 1
}

function renderServeEndpointLine(spaUrl: string): string {
  const url = spaUrl
  return `Brezel is available at ${hyperlink(url)}`
}

type ServeControlContext = {
  setForegroundAction: (value: boolean) => void
  stop: () => void
}

type LastActionOutput = CommandOutput

type PromptState = {
  kind: "bakery" | "command"
  value: string
}

type LiveOutputUpdater = (title: string, lines: string[]) => void

type ServeControlLayout = {
  lines: string[]
  statusRow: number
  helpRow: number
  outputStartRow: number | null
  outputLines: string[]
}

const outputVisibleLineCount = 12

async function runServeControlLoop(appSystem: string, spaUrl: string, context: ServeControlContext): Promise<number> {
  if (!process.stdin.isTTY) {
    console.log("Brezel is running in the foreground.")
    console.log("Press Ctrl+C to stop it and clean up the local Docker stack.")
    return await waitForever()
  }

  emitKeypressEvents(process.stdin)

  let busy = false
  let capturedActionRunning = false
  let cleanedUpInput = false
  let usingAlternateScreen = false
  let showHelp = false
  let statusTimer: ReturnType<typeof setInterval> | null = null
  let suspendDashboardRefresh = false
  let lastActionOutput: LastActionOutput | null = null
  let liveActionOutput: LastActionOutput | null = null
  let outputScrollOffset = 0
  let prompt: PromptState | null = null
  let stackStatus: StackStatus = readStackStatus()
  let statusPollInFlight = false
  const loginInfo = readLoginInfo(appSystem)
  const screenRenderer = createScreenRenderer()
  const logoRowOffset = 1
  const shimmer = createLogoShimmerController(() => {
    if (busy || cleanedUpInput) {
      return
    }

    renderLogoOnly()
  })
  let currentLayout = buildServeControlLayout(spaUrl, showHelp, shimmer.getFrame(), liveActionOutput ?? lastActionOutput, prompt, stackStatus, loginInfo, outputScrollOffset)

  const render = () => {
    currentLayout = buildServeControlLayout(spaUrl, showHelp, shimmer.getFrame(), liveActionOutput ?? lastActionOutput, prompt, stackStatus, loginInfo, outputScrollOffset)
    screenRenderer.queueRender(currentLayout.lines)
  }
  const renderLogoOnly = () => screenRenderer.queueRenderRows(logoRowOffset, renderServeLogoLines(shimmer.getFrame()))
  const renderStatusAndHelpOnly = () => {
    currentLayout = buildServeControlLayout(spaUrl, showHelp, shimmer.getFrame(), liveActionOutput ?? lastActionOutput, prompt, stackStatus, loginInfo, outputScrollOffset)
    screenRenderer.queueRenderRows(
      currentLayout.statusRow,
      currentLayout.lines.slice(currentLayout.statusRow, currentLayout.helpRow + 1),
    )
  }
  const renderOutputOnly = () => {
    currentLayout = buildServeControlLayout(spaUrl, showHelp, shimmer.getFrame(), liveActionOutput ?? lastActionOutput, prompt, stackStatus, loginInfo, outputScrollOffset)
    if (currentLayout.outputStartRow !== null) {
      screenRenderer.queueRenderRows(currentLayout.outputStartRow, currentLayout.outputLines)
    }
  }
  const onResize = () => {
    if (!cleanedUpInput) {
      screenRenderer.reset()
      render()
    }
  }
  const updateLiveActionOutput: LiveOutputUpdater = (title, lines) => {
    liveActionOutput = {
      title,
      lines: lines.length > 0 ? lines : ["Running..."],
      success: true,
      live: true,
    }
    outputScrollOffset = 0
    render()
  }

  const restoreRawMode = () => {
    if (typeof process.stdin.setRawMode === "function") {
      process.stdin.setRawMode(true)
    }
  }

  const disableRawMode = () => {
    if (typeof process.stdin.setRawMode === "function") {
      process.stdin.setRawMode(false)
    }
  }

  const cleanupInput = () => {
    if (cleanedUpInput) {
      return
    }

    cleanedUpInput = true
    shimmer.stop()
    stopStatusPolling()
    disableRawMode()
    leaveAlternateScreen()
    screenRenderer.cleanup()
    clearTerminalAfterDashboard()
    process.stdout.removeListener("resize", onResize)
    process.stdin.removeListener("keypress", onKeypress)
    process.removeListener("exit", cleanupInput)
    process.stdin.pause()
  }

  const enterAlternateScreen = () => {
    if (!process.stdout.isTTY || usingAlternateScreen) {
      return
    }

    process.stdout.write("\u001b[?1049h\u001b[H")
    usingAlternateScreen = true
  }

  const leaveAlternateScreen = () => {
    if (!process.stdout.isTTY || !usingAlternateScreen) {
      return
    }

    process.stdout.write("\u001b[?1049l")
    usingAlternateScreen = false
  }

  const startStatusPolling = () => {
    if (statusTimer || cleanedUpInput) {
      return
    }

    statusTimer = setInterval(() => {
      if (cleanedUpInput || suspendDashboardRefresh || statusPollInFlight) {
        return
      }

      statusPollInFlight = true
      void readStackStatusAsync()
        .then((nextStatus) => {
          if (cleanedUpInput) {
            return
          }

          if (nextStatus.label !== stackStatus.label || nextStatus.detail !== stackStatus.detail) {
            stackStatus = nextStatus
            render()
          }
        })
        .finally(() => {
          statusPollInFlight = false
        })
    }, 3000)
  }

  const stopStatusPolling = () => {
    if (!statusTimer) {
      return
    }

    clearInterval(statusTimer)
    statusTimer = null
  }

  const runAction = async (action: () => Promise<number> | number, expectedExitCodes: number[] = [0]) => {
    busy = true
    suspendDashboardRefresh = true
    context.setForegroundAction(true)
    shimmer.stop()
    disableRawMode()
    screenRenderer.cleanup()

    try {
      console.log("")
      const exitCode = await action()
      if (!expectedExitCodes.includes(exitCode)) {
        console.log("")
        console.log(`Command exited with status ${exitCode}.`)
      }
    } finally {
      context.setForegroundAction(false)
      suspendDashboardRefresh = false
      if (!cleanedUpInput) {
        process.stdin.resume()
        restoreRawMode()
        render()
        shimmer.start()
      }
      busy = false
    }
  }

  const runBackgroundAction = async (action: () => Promise<number> | number, optimisticStatus?: StackStatus) => {
    busy = true
    context.setForegroundAction(true)

    if (optimisticStatus) {
      stackStatus = optimisticStatus
      render()
    }

    try {
      const exitCode = await action()

      if (exitCode !== 0) {
        lastActionOutput = {
          title: "brezel restart",
          lines: ["Restart failed. Run `brezel restart` manually to inspect the full output."],
          success: false,
        }
        outputScrollOffset = 0
      }
    } finally {
      context.setForegroundAction(false)
      if (!cleanedUpInput) {
        render()
      }
      busy = false
    }
  }

  // Captured commands render into the dashboard, so raw mode stays on. Otherwise the terminal echoes
  // keys and mouse-wheel scrolling (e.g. `^[[A`) over the dashboard while the command runs.
  const runCapturedAction = async (action: () => Promise<LastActionOutput>) => {
    busy = true
    capturedActionRunning = true
    suspendDashboardRefresh = true
    context.setForegroundAction(true)
    if (process.platform === "win32") {
      disableRawMode()
    }

    try {
      liveActionOutput = {
        title: "Running command",
        lines: ["Starting..."],
        success: true,
        live: true,
      }
      outputScrollOffset = 0
      render()
      lastActionOutput = await action()
      liveActionOutput = null
      outputScrollOffset = 0

      if (lastActionOutput.success) {
        sendLinuxNotification(
          `${lastActionOutput.title} is done`,
          `The command finished successfully.`,
        )
      }
    } finally {
      context.setForegroundAction(false)
      suspendDashboardRefresh = false
      capturedActionRunning = false
      busy = false
      if (!cleanedUpInput) {
        restoreRawMode()
        render()
      }
    }
  }

  const onKeypress = async (_str: string, key: { ctrl?: boolean, name?: string }) => {
    if (busy) {
      // Raw mode suppresses the terminal's SIGINT, so forward Ctrl+C to cancel the running command
      // like before. The serve signal handler ignores it during foreground actions.
      if (capturedActionRunning && key.ctrl && key.name === "c") {
        process.kill(0, "SIGINT")
      }
      return
    }

    if (prompt) {
      if (key.ctrl && key.name === "c") {
        prompt = null
        render()
        return
      }

      switch (key.name) {
        case "escape":
          prompt = null
          render()
          return
        case "return":
        case "enter": {
          const command = prompt.value
          const kind = prompt.kind
          prompt = null
          await runCapturedAction(() => kind === "bakery"
            ? runBakeryPromptCommand(command, updateLiveActionOutput)
            : runServeCommandPrompt(command, updateLiveActionOutput))
          return
        }
        case "backspace":
          prompt.value = prompt.value.slice(0, -1)
          render()
          return
        default:
          if (_str && isPrintableInput(_str)) {
            prompt.value += _str
            render()
          }
          return
      }
    }

    if (key.ctrl) {
      switch (key.name) {
        case "c":
          cleanupInput()
          context.stop()
          resolveExit(0)
          return
        case "d":
          outputScrollOffset = scrollOutput(outputScrollOffset, liveActionOutput ?? lastActionOutput, -Math.ceil(outputVisibleLineCount / 2))
          renderOutputOnly()
          return
        case "u":
          outputScrollOffset = scrollOutput(outputScrollOffset, liveActionOutput ?? lastActionOutput, Math.ceil(outputVisibleLineCount / 2))
          renderOutputOnly()
          return
      }
    }

    switch (key.name) {
      case "q":
        cleanupInput()
        context.stop()
        resolveExit(0)
        return
      case "h":
        showHelp = !showHelp
        renderStatusAndHelpOnly()
        return
      case "j":
      case "down":
        outputScrollOffset = scrollOutput(outputScrollOffset, liveActionOutput ?? lastActionOutput, -1)
        renderOutputOnly()
        return
      case "k":
      case "up":
        outputScrollOffset = scrollOutput(outputScrollOffset, liveActionOutput ?? lastActionOutput, 1)
        renderOutputOnly()
        return
      case "c":
        lastActionOutput = null
        liveActionOutput = null
        outputScrollOffset = 0
        render()
        return
      case "r":
        await runBackgroundAction(
          () => restartStack({ mirrorStdout: false, mirrorStderr: false }),
          { phase: "restarting", label: "stack: restarting", detail: "requested by dashboard" },
        )
        return
      case "b":
        prompt = { kind: "bakery", value: "" }
        render()
        return
      case "x":
        prompt = { kind: "command", value: "" }
        render()
        return
      case "u":
        await runCapturedAction(() => runUpdateCommandCaptured(updateLiveActionOutput))
        return
      case "a":
        await runCapturedAction(() => runApplyCommandCaptured(updateLiveActionOutput))
        return
      case "l":
        await runCapturedAction(() => runLoadCommandCaptured(updateLiveActionOutput))
        return
      case "e":
        await runCapturedAction(() => startExploreDb(updateLiveActionOutput))
        return
      case "d":
        console.log("Choose a logfile to view. Press Ctrl+C to return.")
        await runAction(() => runLogsCommand(["file"]), [0, 1, 130])
        return
      case "p":
        console.log("Peeking into stack logs. Press Ctrl+C to return.")
        await runAction(() => runLogsCommand(["all"]), [0, 1, 130])
        return
      case "w":
        console.log("Opening worker logs. Press Ctrl+C to return.")
        await runAction(() => runLogsCommand(["workers"]), [0, 1, 130])
        return
    }
  }

  let resolveExit: (code: number) => void = () => {}

  process.stdin.on("keypress", onKeypress)
  process.stdin.resume()
  enterAlternateScreen()
  process.stdout.on("resize", onResize)
  process.once("exit", cleanupInput)
  restoreRawMode()
  render()
  shimmer.start()
  startStatusPolling()

  return await new Promise<number>((resolve) => {
    resolveExit = resolve
  })
}

function buildServeControlLayout(spaUrl: string, showHelp: boolean, shimmerFrame: number, lastActionOutput: LastActionOutput | null, prompt: PromptState | null, stackStatus: StackStatus, loginInfo: LoginInfo[], outputScrollOffset: number): ServeControlLayout {
  const lines: string[] = []
  lines.push("")
  const statusLabel = showHelp ? "help: visible" : "help: hidden"
  for (const line of renderServeLogoLines(shimmerFrame)) {
    lines.push(line)
  }
  lines.push("")

  for (const line of renderInlineBox(renderStackHeadline(stackStatus))) {
    lines.push(centerLine(line))
  }

  lines.push("")
  const statusRow = lines.length
  const renderedStatusLine = centerLine(statusLine([stackStatus.label, stackStatus.detail, statusLabel]))
  lines.push(renderedStatusLine)
  lines.push("")
  lines.push(centerLine(`${paint(ansi.bold)}${renderServeEndpointLine(spaUrl)}${paintReset()}`))
  if (loginInfo.length > 0) {
    lines.push("")
    for (const line of renderLoginInfoBlock(loginInfo)) {
      lines.push(centerLine(line))
    }
  }
  lines.push("")

  const helpRow = lines.length
  const renderedHelpLine = renderServeHelpLine(showHelp)
  if (showHelp) {
    lines.push(renderedHelpLine)
  } else {
    lines.push(renderedHelpLine)
  }

  if (prompt) {
    lines.push("")
    for (const line of renderPromptBlock(prompt)) {
      lines.push(centerLine(line))
    }
  }

  let outputStartRow: number | null = null
  let outputLines: string[] = []
  if (lastActionOutput) {
    lines.push("")
    outputStartRow = lines.length
    outputLines = [
      ...renderScrollableCommandOutputBlock(lastActionOutput, outputScrollOffset),
      "",
      `${paint(ansi.dim)}Scroll: ${hotkey("↑")}${paint(ansi.dim)}/${hotkey("k")}${paint(ansi.dim)} up  ${hotkey("↓")}${paint(ansi.dim)}/${hotkey("j")}${paint(ansi.dim)} down  ${hotkey("Ctrl+U")}${paint(ansi.dim)}/${hotkey("Ctrl+D")}${paint(ansi.dim)} half page  ${hotkey("c")}${paint(ansi.dim)} clear${paintReset()}`,
    ].map((line) => centerLine(line))
    for (const line of outputLines) {
      lines.push(line)
    }
  }

  return {
    lines,
    statusRow,
    helpRow,
    outputStartRow,
    outputLines,
  }
}

function renderServeLogoLines(shimmerFrame: number): string[] {
  return brezelLogo.map((entry, index) => centerLine(renderLogoLine(entry, index, shimmerFrame)))
}

function renderScrollableCommandOutputBlock(output: CommandOutput, scrollOffset: number): string[] {
  const lines = wrapOutputLines(output.lines)
  const totalLines = lines.length
  const maxScrollOffset = Math.max(0, totalLines - outputVisibleLineCount)
  const clampedOffset = Math.min(Math.max(scrollOffset, 0), maxScrollOffset)
  const end = totalLines - clampedOffset
  const start = Math.max(0, end - outputVisibleLineCount)
  const visibleLines = lines.slice(start, end)
  while (visibleLines.length < outputVisibleLineCount) {
    visibleLines.push(visibleLines.length === 0 ? "No output yet." : "")
  }
  const prefix = output.live ? "Running" : "Last output"
  const statusColor = output.success ? ansi.green : ansi.yellow
  const header = `${paint(statusColor, ansi.bold)}${prefix}:${paintReset()} ${output.title}`
  const rangeLabel = totalLines > outputVisibleLineCount
    ? `${paint(ansi.dim)}Showing lines ${start + 1}-${end} of ${totalLines}${paintReset()}`
    : `${paint(ansi.dim)}Showing all ${totalLines} lines${paintReset()}`

  return renderInlineBoxLines([
    header,
    rangeLabel,
    "",
    ...(visibleLines.length > 0 ? visibleLines : ["No output yet."]),
  ])
}

function renderServeHelpLine(showHelp: boolean): string {
  if (showHelp) {
    const dimHotkey = (key: string) => `${hotkey(key)}${paint(ansi.dim)}`
    return centerLine(
      `${paint(ansi.dim)}Actions: ${dimHotkey("b")} bakery  ${dimHotkey("x")} brezel  ${dimHotkey("u")} update  ${dimHotkey("a")} apply  ${dimHotkey("l")} load  ${dimHotkey("r")} restart  ` +
      `${dimHotkey("e")} explore db  ${dimHotkey("d")} debug  ${dimHotkey("p")} peek  ${dimHotkey("w")} jobs  ${dimHotkey("q")} quit  ${dimHotkey("h")} hide help${paintReset()}`
    )
  }

  return centerLine(`${paint(ansi.dim)}Press ${hotkey("h")}${paint(ansi.dim)} for controls, ${hotkey("q")}${paint(ansi.dim)} or ${hotkey("Ctrl+C")}${paint(ansi.dim)} to stop Brezel.${paintReset()}`)
}

function scrollOutput(currentOffset: number, output: CommandOutput | null, delta: number): number {
  if (!output) {
    return 0
  }

  const maxOffset = Math.max(0, wrapOutputLines(output.lines).length - outputVisibleLineCount)
  return Math.min(Math.max(currentOffset + delta, 0), maxOffset)
}

function renderStackHeadline(stackStatus: StackStatus): string {
  switch (stackStatus.phase) {
    case "running":
      return `${paint(ansi.bold, ansi.green)}Brezel is running${paintReset()}`
    case "restarting":
      return `${paint(ansi.bold, ansi.yellow)}Brezel is restarting${paintReset()}`
    case "stopped":
      return `${paint(ansi.bold, ansi.yellow)}Brezel is stopped${paintReset()}`
    default:
      return `${paint(ansi.bold, ansi.yellow)}Brezel status is unknown${paintReset()}`
  }
}

function renderLoginInfoBlock(loginInfo: LoginInfo[]): string[] {
  const rows = chunkLoginInfoRows(loginInfo, 3)
  const roleLabelWidth = Math.max(...loginInfo.map((entry) => entry.root ? 4 : 4))
  const cards = loginInfo.map((entry) => formatLoginLines(entry, roleLabelWidth))
  const cardWidth = Math.max(...cards.flatMap((lines) => lines.map((line) => stripAnsi(line).length)))

  const rowLines = rows.flatMap((entries, rowIndex) => {
    const rowCards = entries.map((entry) => formatLoginLines(entry, roleLabelWidth))
    const maxCardHeight = Math.max(...rowCards.map((lines) => lines.length))

    const renderedRow = Array.from({ length: maxCardHeight }, (_value, index) => rowCards
      .map((card) => padVisible(card[index] || "", cardWidth))
      .join("    ")
      .trimEnd())

    return rowIndex < rows.length - 1 ? [...renderedRow, ""] : renderedRow
  })

  const lines = [
    `${paint(ansi.bold)}Login information${paintReset()}`,
    "",
    ...rowLines,
  ]

  return renderInlineBoxLines(lines)
}

function formatLoginLines(entry: LoginInfo, roleLabelWidth: number): string[] {
  const label = entry.root
    ? `${paint(ansi.bold, ansi.green)}ROOT${paintReset()}`
    : `${paint(ansi.bold)}USER${paintReset()}`
  const labelPadding = " ".repeat(roleLabelWidth)

  return [
    `${padVisible(label, roleLabelWidth)}  email: ${entry.email}`,
    `${labelPadding}  password: ${entry.password}`,
  ]
}

function chunkLoginInfoRows(loginInfo: LoginInfo[], maxPerRow: number): LoginInfo[][] {
  const rows: LoginInfo[][] = []

  for (let index = 0; index < loginInfo.length; index += maxPerRow) {
    rows.push(loginInfo.slice(index, index + maxPerRow))
  }

  return rows
}

function renderPromptBlock(prompt: PromptState): string[] {
  const title = prompt.kind === "bakery" ? "Bakery command" : "Brezel command"
  const prefix = prompt.kind === "bakery" ? "brezel bakery " : "brezel "
  const placeholder = prompt.kind === "bakery"
    ? "type a bakery command..."
    : "type any brezel command..."
  const displayValue = prompt.value.length > 0 ? prompt.value : `${paint(ansi.dim)}${placeholder}${paintReset()}`

  return renderInlineBoxLines([
    `${paint(ansi.bold)}${title}${paintReset()}`,
    "",
    `> ${prefix}${displayValue}`,
    `${paint(ansi.dim)}Enter to run, Esc to cancel${paintReset()}`,
  ])
}

async function runBakeryPromptCommand(input: string, onUpdate: LiveOutputUpdater): Promise<LastActionOutput> {
  const trimmedInput = input.trim()

  if (!trimmedInput) {
    return {
      title: "Bakery command",
      lines: ["No Bakery command entered."],
      success: true,
    }
  }

  const args = splitCommandLine(trimmedInput)
  if (args === null) {
    return {
      title: `brezel bakery ${trimmedInput}`,
      lines: ["Could not parse Bakery command. Check your quotes and try again."],
      success: false,
    }
  }

  return await runBakeryCommandStreaming(`brezel bakery ${trimmedInput}`, args, onUpdate)
}

async function runServeCommandPrompt(input: string, onUpdate: LiveOutputUpdater): Promise<LastActionOutput> {
  const trimmedInput = input.trim()

  if (!trimmedInput) {
    return {
      title: "Brezel command",
      lines: ["No Brezel command entered."],
      success: true,
    }
  }

  const normalizedInput = trimmedInput.startsWith("brezel ") ? trimmedInput.slice("brezel ".length).trim() : trimmedInput
  const args = splitCommandLine(normalizedInput)
  if (args === null) {
    return {
      title: `brezel ${trimmedInput}`,
      lines: ["Could not parse Brezel command. Check your quotes and try again."],
      success: false,
    }
  }

  if (args.length === 0) {
    return {
      title: "Brezel command",
      lines: ["No Brezel command entered."],
      success: true,
    }
  }

  const [commandName] = args
  const metadata = getCommandMetadata(commandName)

  if (!metadata && !["help", "--help", "-h"].includes(commandName)) {
    return {
      title: `brezel ${normalizedInput}`,
      lines: [
        `Unknown brezel command: ${commandName}`,
        "",
        "Run `brezel --help` to see available commands.",
      ],
      success: false,
    }
  }

  if (metadata && !metadata.serveDashboard.allowed) {
    return {
      title: `brezel ${normalizedInput}`,
      lines: [metadata.serveDashboard.reason ?? "That command cannot run inside the serve dashboard."],
      success: false,
    }
  }

  return await runBrezelCommandStreaming(`brezel ${normalizedInput}`, args, onUpdate)
}

async function runApplyCommandCaptured(onUpdate: LiveOutputUpdater): Promise<LastActionOutput> {
  return await runBakeryCommandStreaming("brezel apply", ["apply"], onUpdate)
}

async function runLoadCommandCaptured(onUpdate: LiveOutputUpdater): Promise<LastActionOutput> {
  return await runBakeryCommandStreaming("brezel load", ["load"], onUpdate)
}

async function runUpdateCommandCaptured(onUpdate: LiveOutputUpdater): Promise<LastActionOutput> {
  const steps: Array<{ title: string, args: string[] }> = [
    { title: "migrate --force", args: ["migrate", "--force"] },
    { title: "load", args: ["load"] },
    { title: "apply", args: ["apply"] },
  ]
  const outputSections: string[] = []

  for (const step of steps) {
    let stdout = ""
    let stderr = ""
    const result = await runBakeryArgsStreamingCaptured(step.args, {
      mirrorStdout: false,
      mirrorStderr: false,
      onStdoutChunk: (chunk) => {
        stdout += chunk
        onUpdate("brezel update", buildUpdateOutputLines(outputSections, step.args, stdout, stderr))
      },
      onStderrChunk: (chunk) => {
        stderr += chunk
        onUpdate("brezel update", buildUpdateOutputLines(outputSections, step.args, stdout, stderr))
      },
    })
    const sectionLines = normalizeOutputLines(result.stdout, result.stderr)

    outputSections.push(`$ brezel bakery ${step.args.join(" ")}`)
    if (sectionLines.length > 0) {
      outputSections.push(...sectionLines)
    }

    if (result.exitCode !== 0) {
      return {
        title: "brezel update",
        lines: outputSections,
        success: false,
      }
    }

    outputSections.push("")
  }

  while (outputSections.length > 0 && outputSections[outputSections.length - 1] === "") {
    outputSections.pop()
  }

  return {
    title: "brezel update",
    lines: outputSections.length > 0 ? outputSections : ["Command completed successfully."],
    success: true,
  }
}

async function runBakeryCommandStreaming(title: string, args: string[], onUpdate: LiveOutputUpdater): Promise<LastActionOutput> {
  let stdout = ""
  let stderr = ""

  const result = await runBakeryArgsStreamingCaptured(args, {
    mirrorStdout: false,
    mirrorStderr: false,
    onStdoutChunk: (chunk) => {
      stdout += chunk
      onUpdate(title, normalizeOutputLines(stdout, stderr))
    },
    onStderrChunk: (chunk) => {
      stderr += chunk
      onUpdate(title, normalizeOutputLines(stdout, stderr))
    },
  })

  return buildCommandOutput(title, result.stdout, result.stderr, result.exitCode)
}

async function runBrezelCommandStreaming(title: string, args: string[], onUpdate: LiveOutputUpdater): Promise<LastActionOutput> {
  let stdout = ""
  let stderr = ""

  const result = await runProjectCommandStreamingCaptured({
    unixCommand: "bun",
    windowsCommand: "bun",
    args: ["./bin/brezel.ts", ...args],
  }, {
    mirrorStdout: false,
    mirrorStderr: false,
    onStdoutChunk: (chunk) => {
      stdout += chunk
      onUpdate(title, normalizeOutputLines(stdout, stderr))
    },
    onStderrChunk: (chunk) => {
      stderr += chunk
      onUpdate(title, normalizeOutputLines(stdout, stderr))
    },
  })

  return buildCommandOutput(title, result.stdout, result.stderr, result.exitCode)
}

function buildUpdateOutputLines(outputSections: string[], stepArgs: string[], stdout: string, stderr: string): string[] {
  const lines = [...outputSections, `$ brezel bakery ${stepArgs.join(" ")}`]
  const currentLines = normalizeOutputLines(stdout, stderr)

  if (currentLines.length > 0) {
    lines.push(...currentLines)
  }

  return lines
}

function splitCommandLine(input: string): string[] | null {
  const args: string[] = []
  let current = ""
  let quote: '"' | "'" | null = null

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index]

    if (quote) {
      if (character === quote) {
        quote = null
      } else {
        current += character
      }
      continue
    }

    if (character === '"' || character === "'") {
      quote = character
      continue
    }

    if (/\s/.test(character)) {
      if (current.length > 0) {
        args.push(current)
        current = ""
      }
      continue
    }

    current += character
  }

  if (quote) {
    return null
  }

  if (current.length > 0) {
    args.push(current)
  }

  return args
}

async function waitForever(): Promise<number> {
  return await new Promise<number>(() => {
    process.stdin.resume()
  })
}

function commandExists(command: string): boolean {
  const check = process.platform === "win32"
    ? spawnSync("where", [command], { stdio: "ignore" })
    : spawnSync("sh", ["-lc", `command -v ${command}`], { stdio: "ignore" })

  return check.status === 0
}

function clearTerminalAfterDashboard(): void {
  if (!process.stdout.isTTY) {
    return
  }

  process.stdout.write("\u001b[2J\u001b[H")
}
