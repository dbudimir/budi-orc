# Plan: tier picks take effect at the next task boundary

**Status:** IMPLEMENTED Dec 8, 2026 (the user approved the build the
same evening; this document shipped with the fix and its status
updated). Logged as decision 32 in PLAN.md. Fixes the defect found
in field harvest #1: a tier pick never reaches a session that has
already started.

## The defect, with field evidence

From the Dec 8, 2026 harvest (ear-shot session, times EST):

- **22:04** — `/orc tier frontier google/gemini-4-neon` applies
  cleanly: "tier frontier active → google/gemini-4-neon (written to
  config/models.json; applies to new sessions)".
- **22:05** — a phase continuation stays on Opus. Correct.
- **22:09** — a genuinely new task routes planner → tier frontier →
  **anthropic/claude-opus-5.5**. Wrong.
- Across the whole log, "gemini" appears exactly twice: the command
  and its confirmation. It never served a turn.

## Root cause

`plugin/budi-orc.ts` snapshots the models config per session at the
session's first prompt (`sessionModels`), and the tier branch
resolves the active slug from that snapshot. `/orc tier` updates the
module-level config and writes `config/models.json`, but no existing
session's snapshot is ever refreshed. So "applies to new sessions"
in practice means "applies after a restart or in a brand-new
session" — and a working session is exactly where picks get made.
(The harvest shows the pattern twice more: scout was set to Haiku at
00:54 and re-set to the same value at 08:09 — a no-op re-pick
consistent with "it didn't seem to take.")

## The fix

**Tier picks take effect at the next task boundary inside existing
sessions.** When a prompt begins a new task, the session's snapshot
refreshes from the current config before the tier slug is resolved.
Continuations (same phase) and phase advances keep the active task's
pinned model and the snapshot it started with — the cache-discipline
invariant this design exists for is about *mid-task* churn, and a
new task pays a fresh context build anyway.

### Changes

1. **core helper** (new, unit-tested): given the session snapshot,
   the current config, and whether this turn begins a new task,
   return the config to resolve tiers from. Pure function; the
   adapter stays thin.
2. **plugin/budi-orc.ts**: the snapshot becomes re-resolvable —
   after `routeTurn` reports the continuity outcome, if the turn
   begins a new task (not `continue-same-phase`, not a
   `continue-next-phase` advance), refresh the session's entry in
   `sessionModels` from the live config and resolve the tier slug
   from the refreshed copy. Log the refresh when it changes an
   active slug: `tier pick applied at task boundary: frontier →
   google/gemini-4-neon`.
3. **Notice wording**: the tier-set confirmation stops saying
   "applies to new sessions" and says what is now true: "applies
   from your next task in this session, and to new sessions".
   The load log and `/orc` status are unchanged (they read the live
   config already).

### What must not change

- Mid-task: a pick during a task never retcons that task — its
  continuations and phase advances stay on the pinned model.
- Explicit and user-selected routes: untouched (no tier pin).
- Picks with no following task: the written file already covers new
  sessions and restarts.
- Multiple picks before a boundary: the latest wins (the refresh
  reads the live config once, at the boundary).

## Tests

- **Unit** (core helper): same-task turn → snapshot returned;
  phase advance → snapshot returned; new task → current config
  returned; new task with no pick since → identical either way.
- **Scenario S26** (live suite, regression for this defect, scripted
  from the harvested sequence): in ONE session — (1) a prompt that
  opens a frontier task; (2) `/orc tier frontier <another pool
  model>`; (3) a continuation prompt → still served by the original
  model; (4) an explicit "new task" prompt that routes to frontier →
  served by the picked model. Served models read from the final
  message list, per the harness's established method. Specified in
  plans/decision-scenarios.md; **the runner cannot invoke /orc
  commands yet** (it drives prompts and API model picks only;
  whether a prompt POST triggers the command transform is
  unverified), so S26 is specified-but-harness-blocked — interim
  verification is the unit tests plus a manual replay of the
  harvested sequence in a local session.

## Acceptance

- Core tests green (modelsForTurn cases added); entry files
  syntax-checked. Live suite + S26 run locally (the pinned binary
  does not run on the planning VM).
- Replaying the harvested 22:04 → 22:09 sequence under the fix
  serves the 22:09 task on the picked model.
- Decision logged in PLAN.md (32).

## Companion fix (same PR, from the same harvest)

Per-step cost lines in the central log did not name the serving
model (the ledger logged the literal word "model"), which forced
inferred attribution in the harvest analysis and makes repricing
unsound. Now: `UsageEvent`/`UsageReport` carry an optional model,
the OpenCode adapter extracts it from the step-ended event when
present, and the log call site passes it — falling back to the
session's active task model, which for routed tasks is exactly the
model that served the step.
