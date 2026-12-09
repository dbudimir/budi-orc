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

## Round 1 results (live run, Dec 9, 2026)

- **P1 — round trip works.** `create({})` returns the session
  object directly (`{id, projectID, cost, tokens, time, location}`,
  created in the parent session's project). Prompt shape is
  `{sessionID, text}`; its return is the accepted *user* message
  (`{id, sessionID, time, type: "user", payload: {text},
  delivery: "steer"}`), not the answer. `wait` resolves with
  `undefined` (a pure wait). `get` returns session metadata
  (`{id, projectID, model, cost, tokens, outcome, time, title,
  location}`) — no message text. `remove` works. Whole round trip
  ≈ 1 s; child outcome `succeeded`.
- **Correction:** round 1's verdict line claimed
  `answer-read=prompt return` — a false positive. The prompt
  return echoes the *question* (which contained the token). No
  channel the probe read carries the child's answer text.
- **Open: the answer channel.** Candidates not yet observed:
  `session.text.delta` / `session.text.ended` /
  `session.message.content.updated` events (all present in the
  2.4.5 event schema). Round 2 captures them.
- **Open: the pin.** The child read back as
  `anthropic/claude-sonnet-5.5`, not the pinned
  `deepseek/deepseek-v4.1-flash`, despite `switchModel` returning
  ok before the prompt. Two explanations: budi-orc's own router
  re-routed the child's first prompt (it was a fresh session in an
  orc-managed project — the registry guard in the proposal exists
  for exactly this), or the pin doesn't hold across the prompt.
  Round 2 reads the child's model after the pin, pre-prompt, and
  is run twice — once normally, once with `/orc off`.
- **P2 — PASS.** The `sidebar.content` claim renders the digest
  block correctly (confirmed visually by the user, Dec 9). A
  hidden sidebar is not forced open — as designed; badge/toast
  cover that case.
- **P3 — fired.** The watcher fired `ui.toast.show` out-of-turn
  (logged, no error). Note: it fired once per loaded TUI instance
  (three) — the real delivery code needs single-instance
  discipline (e.g. only the instance attached to the parent
  session fires).
- **P4 — PASS.** `panel.open("orc-probe")` returned true and the
  panel rendered (the user saw it — and then had to hunt for how
  to close it; panels take focus, Esc goes to the focused scope).
  Also fired once per TUI instance — same discipline note.

## Prior art noted Dec 9: `/btw`

OpenCode ships a native side-question command: `/btw <question>`
answers from the session's context on the session's current model,
in a hidden fork, rendered in a dialog, never added to the
transcript. It solves the transcript-pollution half natively for
questions *about the conversation*. It does not solve decision
33's cost half: a standalone question through `/btw` pays the
frontier model with the full history attached. The split stands:
context-needing questions are `/btw`'s (and the standalone test's
veto already excludes them from side quests); standalone
questions are the side sessions'. `/btw` is also user-invoked and
synchronous; side quests are router-initiated and background.
