/** @jsxImportSource @opentui/solid */
// orc-probe-tui — decision 33 feasibility probes P2/P3/P4 (TUI half).
//
// P2: does a sidebar.content claim render a digest-shaped block?
// P3: does ui.toast.show render when fired from a store-watcher
//     callback, outside any turn? (Trigger: touch the toast file.)
// P4: does ui.panel.open("orc-probe") surface the session.panel
//     claim? (Trigger: touch the panel file; the claim below renders
//     only when the panel input's name is "orc-probe", per the
//     PanelInput contract.)
//
// Inert visually except the sidebar block; triggers are files in the
// budi-orc data dir. Logs to ~/.local/share/budi-orc/probe.log.
// See README.md in this directory for install/run/remove.

import { Plugin } from "@opencode/plugin/tui"
import { appendFileSync, existsSync, mkdirSync, unlinkSync, watch } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const dir = join(homedir(), ".local", "share", "budi-orc")
try {
  mkdirSync(dir, { recursive: true })
} catch {}
const log = (m: string) => {
  try {
    appendFileSync(join(dir, "probe.log"), `${new Date().toISOString()} [tui] ${m}\n`)
  } catch {}
}
const TOAST_TRIGGER = join(dir, "probe-toast.trigger")
const PANEL_TRIGGER = join(dir, "probe-panel.trigger")

export default Plugin.define({
  id: "orc-probe.tui",
  setup(ctx) {
    log("tui probe loaded")

    // P2 — the digest, as it would sit in the sidebar: visible and
    // persistent, and NOT a session message (zero context cost).
    ctx.ui.slot({
      append: "sidebar.content",
      render: () => (
        <text>
          <span style={{ fg: ctx.theme.text.feedback.info.base }}>{"⬢ orc · side result ready"}</span>
          {"\n"}
          <span style={{ fg: ctx.theme.text.base }}>{"Q: what does command I do in Xcode?"}</span>
          {"\n"}
          <span style={{ fg: ctx.theme.text.muted }}>
            {"It jumps to the previous issue in the issue navigator. (probe digest — answered from a fresh context; it did not see this session's history)"}
          </span>
          {"\n"}
          <span style={{ fg: ctx.theme.text.muted }}>{"scout · $0.001 · /orc side for full text · /orc use to admit"}</span>
        </text>
      ),
    })

    // P4 — the panel claim: renders only when opened under our name.
    ctx.ui.slot({
      append: "session.panel",
      render: (input) =>
        input.name === "orc-probe" ? (
          <text>
            <span style={{ fg: ctx.theme.text.feedback.info.base }}>{"⬢ orc probe — side result (full text)"}</span>
            {"\n"}
            <span style={{ fg: ctx.theme.text.base }}>
              {"Command-I in Xcode jumps to the previous issue in the issue navigator. (probe full text)"}
            </span>
          </text>
        ) : (
          <text>{""}</text>
        ),
    })

    // P3/P4 triggers — a store watcher, exactly like the real
    // delivery path (the footer indicator already watches this dir).
    let watcher: ReturnType<typeof watch> | undefined
    try {
      watcher = watch(dir, (_event, file) => {
        if (file === "probe-toast.trigger" && existsSync(TOAST_TRIGGER)) {
          try {
            unlinkSync(TOAST_TRIGGER)
          } catch {}
          try {
            const active = ctx.ui.tabs.list().find((t) => t.active)
            ctx.ui.toast.show({
              title: "Orc",
              message: "Side result ready — 'what does command I do in Xcode?'",
              variant: "success",
              duration: 5000,
              ...(active ? { sessionID: active.sessionID } : {}),
            })
            log(`toast fired from watcher (sessionID ${active ? "attached" : "omitted"})`)
          } catch (e) {
            log(`toast failed: ${String(e).slice(0, 160)}`)
          }
        }
        if (file === "probe-panel.trigger" && existsSync(PANEL_TRIGGER)) {
          try {
            unlinkSync(PANEL_TRIGGER)
          } catch {}
          try {
            const opened = ctx.ui.panel.open("orc-probe")
            log(`panel.open("orc-probe") returned ${opened}`)
          } catch (e) {
            log(`panel.open failed: ${String(e).slice(0, 160)}`)
          }
        }
      })
      watcher.on("error", () => (watcher = undefined))
    } catch (e) {
      log(`watch failed: ${String(e).slice(0, 140)}`)
    }
  },
})
