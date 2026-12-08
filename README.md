# budi-orc

**budi-orc** (budi orchestrator) — a multi-model coding plugin for
OpenCode + OpenRouter. Cheap models scout, a workhorse executes,
frontier models plan — and a deterministic rule engine, shadowed by
TypeSafe's Jev decision model, decides which is which for every
prompt. Built to stretch a capped monthly budget without dumbing
down the work.

**Status: initial build complete** (subtasks 00–14, Dec 2026).
[PLAN.md](PLAN.md) holds the overview and the full decisions log;
[plans/initial-build.md](plans/initial-build.md) is the build record.

## What it does

- **Per-prompt routing.** Deterministic rules classify each prompt
  (explicit `@agent` mentions and phrases win first; small edits go
  to the workhorse, questions to the scout, design work to the
  frontier). Models are pinned per tier in `config/models.json` —
  the router chooses the *tier*, never a cheaper substitute model.
- **Jev in shadow mode.** Every non-explicit prompt also goes to
  Jev; its answers are logged next to the rule's decision, and the
  rule wins. Disagreements feed the shadow review (below), and
  promotion out of shadow is a deliberate, per-question-type,
  human decision — never automatic.
- **Session continuity.** Follow-ups stay on the same task, model,
  and tool catalog. On genuine ambiguity the plugin *asks you*
  (continue vs. new task) instead of guessing.
- **Cache discipline.** The tool catalog is locked per phase and
  config changes apply only at clean boundaries (new sessions),
  because mid-session catalog changes cost ~12× a turn in cache
  rebuilds (measured).
- **Tool pruning, plan gate, verification triage, loop guard.**
  Per-phase tool bundles with a fail-open ladder; spec quality
  gating before execution; diff-based choice of verification depth;
  a 3-round loop cap that asks before continuing.
- **Visual capture for the user.** UI work can capture a screenshot
  / video of the result for *your* verification — with your
  approval first; no automated designer loop unless you approve one.
- **Cost visibility.** Every model step logs a cost line; every
  completed task gets a report (route chain, catalog, visual
  outcome, cost) under `~/.local/share/budi-orc/reports/`.
- **`/tier` commands.** `/tier` shows tiers and pools; `/tier scout`
  (etc.) opens a pool picker. Picks write `config/models.json` and
  apply to new sessions.
- **Shadow review automation.** A CLI (`tools/shadow-review/`)
  periodically reviews the central log: agreement rates per question
  type, Jev calibration over *labeled* turns only, disagreement
  clusters with verdicts that exist only where your own corrections
  provide gold labels, and draft config fixes with fixture receipts.
  Nothing is ever applied automatically.

## Requirements

- **OpenCode V2** — the plugin targets the V2 plugin API, pinned to
  `@opencode/cli@2.4.5` (`tools/opencode-v2-version.txt`). It does
  not load on the 1.x line.
- **An OpenRouter account + API key.** Bring your own key. The
  recommended setup is a *dedicated* key for the plugin with a
  **monthly spend limit** set in the OpenRouter dashboard (key
  limits are per key and are the budget guardrail).
- `OPENROUTER_API_KEY` exported in the shell that launches
  `opencode`. OpenCode's own calls can use a `/connect`-stored key,
  but the plugin's Jev calls read the environment variable only.
- Optional, for visual capture: Node + `playwright-core` and a
  Chromium (installed via `./install.sh --with-capture`).

## Install

```bash
git clone https://github.com/dbudimir/budi-orc
cd budi-orc
export OPENROUTER_API_KEY="sk-or-..."   # your dedicated, capped key
./install.sh                  # all projects (global shim)
./install.sh --project <dir>  # or just one project
./install.sh --with-capture   # add visual-capture deps
```

The installer checks your OpenCode version, warns if the key is
missing, and writes a one-line shim that re-exports the plugin from
the clone — so `git pull` is the whole upgrade path, and there is
exactly one copy of the config (this clone's `config/`).

Verify: launch `opencode`, ask a question, then check the central
log at `~/.local/share/budi-orc/budi-orc-YYYY-MM.log` for
`budi-orc loaded; jev=live (shadow mode)` and route lines.

## Layout

```text
plugin/
  budi-orc.ts          # plugin entry (OpenCode V2 wiring)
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
plans/                 # the plan, subtask records, and backlog
install.sh             # the installer above
```

The legacy v0 agent kit (`config/agents/`, `config/opencode.json`)
predates the plugin and is kept for reference only — the installer
no longer uses it.
