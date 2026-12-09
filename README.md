<table>
<tr>
<td valign="top">

<h1>Orc</h1>

<p><strong>Every prompt on the right model — automatically.</strong></p>

<p>A multi-model orchestration plugin for <strong>OpenCode</strong>:
deterministic rules route the obvious calls, TypeSafe's
<strong>Jev</strong> decision model (via <strong>OpenRouter</strong>)
judges the close ones, and models stay pinned per tier — cheap
models scout, a workhorse executes, frontier models plan. You
never pick a model by hand.</p>

<p><sub>FOR: OPENCODE 2.4.5 &nbsp;·&nbsp; OPENROUTER &nbsp;·&nbsp; JEV</sub></p>

</td>
<td valign="top" width="210">
<img src="assets/orc.png" width="200" alt="Orc — a pixel-art orc, in the 1-bit style of 1984" />
</td>
</tr>
</table>

```text
┌────────────────────────────────────────────────────┐
│  ■  About This Plugin                              │
│ ────────────────────────────────────────────────── │
│  Orc · a budi-orc production · Dec 2026            │
│  Built for OpenCode 2.4.5 · OpenRouter · Jev       │
│  Runs happily in 512K. (The models don't.)         │
└────────────────────────────────────────────────────┘
```

**Status: in daily use.** [PLAN.md](PLAN.md) holds the overview
and the full decisions log; [plans/](plans/) holds the build
records and design proposals.

## <img src="assets/icons/signpost.png" width="26" alt="" /> Quickstart

```bash
git clone https://github.com/dbudimir/budi-orc
cd budi-orc
export OPENROUTER_API_KEY=<redacted>
./install.sh        # all projects (global shim)
```

Restart OpenCode, open any project, and type `/orc`. If the
status readout answers, you're installed. Set your models with
`/orc tier scout haiku`, `/orc tier frontier <model>`, and so on
— picks apply from your next task. `./install.sh --check`
verifies the install at any time; the details (per-project
installs, visual capture, how the shim works) are in
[Install](#install) below.

## What it does

### <img src="assets/icons/branch.png" width="18" alt="" /> Per-prompt routing

Deterministic rules classify each prompt
(explicit `@agent` mentions and phrases win first; small edits go
to the workhorse, questions to the scout, design work to the
frontier). Models are pinned per tier in `config/models.json` —
the router chooses the *tier*, never a cheaper substitute model.

### <img src="assets/icons/eye.png" width="18" alt="" /> Jev in shadow mode

Every non-explicit prompt also goes to
Jev; its answers are logged next to the rule's decision, and the
rule wins. Disagreements feed the shadow review (below), and
promotion out of shadow is a deliberate, per-question-type,
human decision — never automatic.

### <img src="assets/icons/chain.png" width="18" alt="" /> Session continuity

Follow-ups stay on the same task, model,
and tool catalog. On genuine ambiguity the plugin *asks you*
(continue vs. new task) instead of guessing.

### <img src="assets/icons/cabinet.png" width="18" alt="" /> Cache discipline

The tool catalog is locked per phase and
config changes apply only at clean boundaries — a tier pick
lands at your next task, never mid-task — because mid-session
catalog changes cost ~12× a turn in cache rebuilds (measured).

### <img src="assets/icons/wrench.png" width="18" alt="" /> Tool pruning, plan gate, verification triage, loop guard

Per-phase tool bundles with a fail-open ladder; spec quality
gating before execution; diff-based choice of verification depth;
a 3-round loop cap that asks before continuing.

### <img src="assets/icons/camera.png" width="18" alt="" /> Visual capture for the user

UI work can capture a screenshot
/ video of the result for *your* verification — with your
approval first; no automated designer loop unless you approve one.

### <img src="assets/icons/coins.png" width="18" alt="" /> Cost visibility

Every model step logs a cost line; every
completed task gets a report (route chain, catalog, visual
outcome, cost) under `~/.local/share/budi-orc/reports/`.

### <img src="assets/icons/prompt.png" width="18" alt="" /> The `/orc` command

`/orc` shows status and tiers;
`/orc tier scout haiku` sets a tier's active model from its pool
(full slug or a unique part of one). Picks write
`config/models.json` and apply from your next task in the
current session, and to new sessions (decision 32). (It replaces the
original form-based `/tier` picker: the 2.4.5 TUI never rendered
those forms — decision 23.) `/orc off` / `/orc on` switch the
whole plugin: while off, prompts pass through untouched (no
routing, no Jev calls, no model switches) and the footer
indicator hides, leaving OpenCode's default footer. The state
persists in `~/.local/share/budi-orc/settings.json`;
`BUDI_ORC_DISABLED=1` forces off for a process (decision 31).

### <img src="assets/icons/tag.png" width="18" alt="" /> Footer indicator

The TUI footer shows `⬢ orc` while the
plugin is loaded; in a session it shows the active task's tier and
model (`⬢ orc · scout · claude-haiku-5.5`, or `⬢ orc · manual` for
a user-selected model), updating live as tasks are routed. It reads
the session state in `~/.local/share/budi-orc/sessions.json`. While
orc is off (`/orc off`) it renders nothing — the default footer.

### <img src="assets/icons/magnifier.png" width="18" alt="" /> Shadow review automation

A CLI (`tools/shadow-review/`)
periodically reviews the central log: agreement rates per question
type, Jev calibration over *labeled* turns only, disagreement
clusters with verdicts that exist only where your own corrections
provide gold labels, and draft config fixes with fixture receipts.
Nothing is ever applied automatically.

## <img src="assets/icons/mac.png" width="26" alt="" /> System requirements

- **OpenCode V2** — the plugin targets the V2 plugin API, pinned to
`@opencode/cli@2.4.5` (`tools/opencode-v2-version.txt`). It does
not load on the 1.x line.
- **An OpenRouter account + API key.** Bring your own key. The
recommended setup is a *dedicated* key for the plugin with a
**monthly spend limit** set in the OpenRouter dashboard (key
limits are per key and are the budget guardrail).
- A key reachable by the plugin. It resolves in this order:
`OPENROUTER_API_KEY` exported in the shell that launches
`opencode`, then OpenCode's credential store — in 2.4.5,
`/connect` writes to the `credential` table of
`~/.local/share/opencode/opencode.db` (the legacy `auth.json`
is also honored). Either route feeds both OpenCode's model
calls and the plugin's Jev calls.
- Optional, for visual capture: Node + `playwright-core` and a
Chromium (installed via `./install.sh --with-capture`).

## Install

```bash
git clone https://github.com/dbudimir/budi-orc
cd budi-orc
export OPENROUTER_API_KEY=<redacted>
./install.sh                  # all projects (global shim)
./install.sh --project <dir>  # or just one project
./install.sh --with-capture   # add visual-capture deps
```

The installer checks your OpenCode version, warns if no key is
reachable, and writes a one-line shim that re-exports the plugin
from the clone — so `git pull` is the whole upgrade path, and
there is exactly one copy of the config (this clone's `config/`).

Two things worth knowing about the shim:

- **It embeds this clone's absolute path**, so a project shim is
machine-local — don't commit it to a repo other people clone;
each machine installs its own.
- **Re-running is tidy:** an identical shim is left untouched, and
a changed one is backed up under
`~/.local/share/budi-orc/installer-backups/` — never inside the
plugins directory, where a loader might pick backups up. (If an
older installer left `.backup.*` files next to your shim, delete
them; they're inert but don't belong there.)

The installer also writes `plugins/budi-orc-tui/tui.tsx`, the TUI
part that draws the footer indicator (a plugin directory, because
the TUI only loads a `tui.tsx` entry from one).

Verify any time with `./install.sh --check` (both shims current, key
resolvable, capture deps and browser present). At runtime, check
the central log at `~/.local/share/budi-orc/budi-orc-YYYY-MM.log`
for `budi-orc loaded; jev=live (shadow mode)` and route lines.
Browse it with `node tools/log-viewer/serve.mjs`, or open
`tools/log-viewer/index.html` and drop the log file on the page.

## <img src="assets/icons/map.png" width="26" alt="" /> Layout

```text
plugin/
  budi-orc.ts          # plugin entry (OpenCode V2 wiring)
  tui/budi-orc-tui.tsx # TUI part: the footer indicator
  core/                # host-neutral logic + tests (bun test plugin/core/)
  adapters/opencode.ts # the OpenCode host adapter (a Pi adapter is backlog)
config/
  models.json          # tiers: {active, pool, fallbacks} per tier
  rules.json           # the routing/continuity lexicon — config, changed
                       # deliberately, never learned automatically
tools/
  verify-models.py     # check every configured slug against the live catalog
  capture/             # visual capture sidecar (Node + playwright-core)
  shadow-review/       # the review CLI (decision 22)
  log-viewer/          # local HTML browser for the central log
  field-harvest/       # export the plugin's local records for analysis
assets/
  orc.png              # the mascot (1-bit, as nature intended)
  icons/               # the section icons, same 1-bit style
plans/                 # the plan, subtask records, and backlog
install.sh             # the installer above
```
