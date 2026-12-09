/** @jsxImportSource @opentui/solid */
// budi-orc TUI part: a footer indicator that the plugin is running.
// Home footer: "⬢ orc". Session prompt footer: "⬢ orc · <tier> · <model>"
// for the active task, read from the session state the server half
// persists. Session cost is not repeated here — OpenCode's footer
// already shows it beside this slot.

import { Plugin } from "@opencode/plugin/tui"
import { createSignal } from "solid-js"
import { mkdirSync, watch } from "node:fs"
import { dataDir, loadSessions } from "../core/store"
import { indicatorLabel, ORC_ICON } from "../core/indicator"

export default Plugin.define({
  id: "budi-orc.tui",
  setup(ctx) {
    const [sessions, setSessions] = createSignal(loadSessions())
    let timer: ReturnType<typeof setTimeout> | undefined
    const reload = () => {
      clearTimeout(timer)
      timer = setTimeout(() => setSessions(loadSessions()), 100)
    }

    let watcher: ReturnType<typeof watch> | undefined
    try {
      mkdirSync(dataDir(), { recursive: true })
      watcher = watch(dataDir(), (_event, file) => {
        if (!file || file === "sessions.json") reload()
      })
      watcher.on("error", () => (watcher = undefined))
    } catch {
      // No watcher: the execution events below still refresh it.
    }
    const stopEvents = ctx.data.on("session.execution.succeeded", reload)

    const Indicator = (props: { label: string }) => (
      <text wrapMode="none">
        <span style={{ fg: ctx.theme.text.feedback.info.base }}>{ORC_ICON}</span>
        <span style={{ fg: ctx.theme.text.muted }}> {props.label}</span>
      </text>
    )

    ctx.ui.slot({
      append: "home.footer.status",
      render: () => <Indicator label={indicatorLabel()} />,
    })
    ctx.ui.slot({
      append: "prompt.footer.status",
      render: (input) => (
        <Indicator label={indicatorLabel(input.sessionID ? sessions()[input.sessionID]?.activeTask : undefined)} />
      ),
    })

    return () => {
      clearTimeout(timer)
      watcher?.close()
      stopEvents()
    }
  },
})
