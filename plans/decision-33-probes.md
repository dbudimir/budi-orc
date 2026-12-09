# Decision 33 — feasibility probes (run before the build)

Status: probe kit built Dec 8, 2026 (`tools/decision-33-probes/`);
awaiting a local run. The proposal (`plans/decision-33-side-sessions.md`)
lists four probes; the pinned `@opencode/cli@2.4.5` type definitions
already settle the API *surface* for all four — what remains is
runtime behavior, which only a live run can answer (the pinned
binary cannot run in the build environment).

## Type-level evidence (settled, no probe needed)

- **Spawn surface exists.** The plugin context's session domain is
  `Pick<SessionApi, "list" | "create" | "get" | "remove" |
  "switchAgent" | "switchModel" | "prompt" | "generate" | "command"
  | "compact" | "synthetic" | "interrupt" | "update" | "move" |
  "context" | "form"> & Pick<ExperimentalSessionApi, "wait" |
  "instructions">` (`@opencode/plugin/dist/promise/session.d.ts`).
  Same awaited-call flavor as the adapter's proven verbs.
- **Sidebar/panel inputs are specified.** `sidebar.content` takes
  `{sessionID}`; `session.panel` takes `PanelInput {name, sessionID,
  width, presentation, focused, focus(), close(), toggleFullscreen()}`
  — contributions render when `name` matches what
  `ui.panel.open(name)` set (`@opencode/plugin/dist/tui/context.d.ts`).
- **Toast is specified.** `ui.toast.show({title?, message, variant?,
  duration?, sessionID?})`, same file.

## The probes

- **P1 — spawn round trip** (`orc-probe.ts`). From a prompt hook:
  create → switchModel (cheap scout default) → prompt for a fixed
  token → wait → read back → remove. Defensive by design: it tries
  the plausible payload shapes in order and logs the *shape* of
  every return, so the run produces the exact signatures the build
  codes against. **Pass:** `SPAWN PROBE RESULT: create=ok prompt=ok
  answer-read=<somewhere>`. Any answer channel (prompt return, wait
  return, get return, step-ended event) is a pass — the build uses
  whichever exists. **Fail:** create/prompt not drivable from the
  plugin → side sessions need a different mechanism (e.g. the serve
  HTTP API from the plugin, with its per-start password problem) and
  the proposal reopens.
- **P2 — sidebar digest** (`orc-probe-tui.tsx`). A static
  digest-shaped claim on `sidebar.content`. **Pass:** renders
  readably in the sidebar. **Fail:** the fallback ladder applies
  (footer badge + `/orc side` readout) — economics unchanged.
- **P3 — toast out-of-turn.** The TUI half watches the data dir
  (the indicator's proven pattern); a trigger file fires
  `ui.toast.show`. **Pass:** the toast renders while OpenCode is
  idle, with no turn running. **Fail:** toasts only render during
  turns → the badge is the only arrival signal; delivery design
  adjusts (the result still waits in the store).
- **P4 — panel open.** A second trigger calls
  `ui.panel.open("orc-probe")`; the panel claim renders only under
  that name. **Pass:** the panel opens with the full text and
  `panel.open` returns true. This gates only the `panel` notify
  posture, never the default.

## What the results unlock

P1 pass → adapter gains `canSpawnSideSession` and the build
proceeds as proposed (Jev question 4, gates, registry, `/orc side`,
delivery layers per P2–P4 outcomes, S27). P1 fail → stop and
redesign the spawn mechanism before any other decision-33 code.
