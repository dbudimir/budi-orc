# Plan: TUI footer indicator — registration spike, then the live build

**Goal.** A persistent indicator in the OpenCode TUI showing that
budi-orc is running — live version: current tier/model + session cost
so far, in the prompt footer. This plan's spike phase is written to be
run by a local agent (or by hand) on the machine where OpenCode is
actually used. The VM that authors this plan cannot run the pinned
OpenCode binary (it failed an execution-risk check there), so the
spike runs locally and reports back; the build phase then happens in
this repo against the proven mechanism.

## What is already established (from the pinned 2.4.5 type definitions)

- TUI plugins are a separate definition from server plugins:
  `define({ id, setup })` from `@opencode/plugin/tui`. `setup` receives
  a context with `ui.slot(claim)`, `ui.model.current()` (reactive:
  `{ providerID, modelID, variant }`), `client` (the SDK client),
  `ui.tabs.list()` (open sessions), and durable `storage`.
- A slot claim is `{ append: <path>, render: (input) => JSX }` (also
  `prepend` / `before` / `after` / `replace`). Relevant slot paths:
  `prompt.footer.status`, `home.footer.status`, `sidebar.footer`,
  `sidebar.content`, `session.composer.top`.
- Rendering is SolidJS via OpenTUI (2.4.5 requires OpenTUI ≥ 0.8);
  plugin files are `.tsx` with the `@opentui/solid` JSX pragma.
- The server plugin already loads from a bare `import … from
  "@opencode/plugin"` inside a file the loader picks up via a one-line
  shim in `~/.config/opencode/plugins/` (see install.sh). Whether the
  TUI process resolves `@opencode/plugin/tui` the same way, and which
  registration surface it reads, is exactly what the spike settles.

## Phase 0 — setup (local machine)

1. Update the clone: `git pull` (main has everything through PR #38).
2. Back up the config dir: `cp -r ~/.config/opencode ~/.config/opencode.bak-spike`
3. Make a scratch project: `mkdir -p /tmp/orc-spike-proj && cd /tmp/orc-spike-proj`
4. Confirm the starting state: launch `opencode` there, note the
   footer contents on the home screen and in a session (no marker —
   that's the baseline). Quit.

## Phase 1 — the spike plugin

Create `<CLONE>/spike-tui/orc-spike.tsx` with exactly this content:

```tsx
/** @jsxImportSource @opentui/solid */
import { define } from "@opencode/plugin/tui"

export default define({
  id: "budi-orc-spike",
  setup(ctx) {
    ctx.ui.slot({
      append: "home.footer.status",
      render: () => <text>◆ ORC-SPIKE</text>,
    })
    ctx.ui.slot({
      append: "prompt.footer.status",
      render: () => <text>◆ ORC-SPIKE</text>,
    })
    ctx.ui.slot({
      append: "sidebar.footer",
      render: () => <text>◆ ORC-SPIKE</text>,
    })
  },
})
```

One file claims all three slots so a single launch tests every
placement at once.

## Phase 2 — registration hypotheses (test in order, one at a time)

For each: apply ONLY that change, launch `opencode` in the scratch
project, check (a) home screen footer, (b) a session's prompt footer,
(c) the sidebar footer if visible. Record any error output verbatim.
Revert the change before testing the next hypothesis. Stop at the
first hypothesis that renders the marker.

- **H1 — plugins-directory shim** (mirrors how the server half loads
  today). Create `~/.config/opencode/plugins/orc-spike.ts`:
  ```ts
  export { default } from "<CLONE>/spike-tui/orc-spike"
  ```
  (absolute path to your clone, no extension).
- **H2 — a dedicated TUI config file.** Create
  `~/.config/opencode/tui.json`:
  ```json
  { "plugin": ["<CLONE>/spike-tui/orc-spike.tsx"] }
  ```
- **H3 — the main config's plugin array.** In
  `~/.config/opencode/opencode.json`, add (creating the key if
  absent, preserving everything else):
  ```json
  { "plugin": ["<CLONE>/spike-tui/orc-spike.tsx"] }
  ```

**Control test** (after any success): remove that registration,
relaunch, confirm the marker is gone. This proves the registration —
not a cached UI — caused it.

**Failure data is useful:** if a launch errors (JSX pragma rejected,
bare import unresolved, loader complaint), capture the exact message;
it discriminates between hypotheses as surely as a render does. If
the bare `@opencode/plugin/tui` import fails under the winning
registration, retry that hypothesis with the import rewritten to the
absolute path of the package inside your OpenCode installation, and
note that it was necessary.

## Phase 3 — liveness probes (only once a registration renders)

Extend the spike file one probe at a time; each is independently
checkable. Revert to the static version between probes if one breaks
the render.

1. **Model reactivity.** Change the `prompt.footer.status` render to
   show the live model:
   ```tsx
   render: () => <text>◆ {ctx.ui.model.current()?.modelID ?? "no model"}</text>
   ```
   Pass condition: the footer names the session's current model, and
   after sending a prompt that budi-orc routes (e.g. a lookup, which
   goes to scout), the footer updates to the routed model without a
   restart.
2. **Session cost via the SDK client.** Using `ctx.client`, fetch the
   active session's messages (the client mirrors the HTTP API the A/B
   harness uses: session message list; each assistant message carries
   `cost` and `model` at top level) and render the summed cost next
   to the marker. Pass condition: the figure matches the session
   total in the `/orc` readout for the same session. Discover the
   exact client call from the installed client's types; if the client
   cannot reach message data from the TUI process, record that.
3. **Filesystem access.** In `setup`, try reading
   `~/.local/share/budi-orc/sessions.json` with `node:fs` and render
   the active task's tier/model from it in the sidebar claim. Pass
   condition: the tier shown matches the task the server plugin is
   running. Failure is also a finding: it means the production
   indicator must derive tier from the serving model via
   `config/models.json` actives instead of reading the store.

## Report back

A table: hypothesis → marker seen (home / prompt / sidebar / none) →
errors verbatim. Plus: probe 1/2/3 pass-or-fail with the evidence, the
exact registration that worked, and whether the bare import resolved.
That report is the input to the build phase.

## Phase 4 — the build (in this repo, after the spike reports)

- `plugin/tui/budi-orc-tui.tsx`: claims `home.footer.status`
  (`◆ budi-orc`) and `prompt.footer.status`
  (`◆ orc · <tier>/<model> · $<session cost>`), tier derived via the
  winning data path from phase 3, cost summed from session messages.
  Pure helpers (slug→tier, cost sum) live in `plugin/core/` with unit
  tests, shared with the server half's accounting so the footer and
  the task reports can never disagree.
- `install.sh`: writes the TUI shim/registration next to the server
  shim using the proven mechanism; `--check` verifies both halves;
  same backup discipline as the server shim.
- Acceptance: indicator present on home and in session; model/tier
  update after a routed prompt; cost matches the task report at
  session end; removing the registration removes the indicator;
  server-half behavior (suite) unchanged.
