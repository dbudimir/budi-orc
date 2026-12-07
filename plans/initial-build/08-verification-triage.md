# 08 — Verification triage (Jev Choice)

**Depends on:** 05. **Status: build step.**

## What

After the executor edits, Jev reads the diff's shape (`ctx.vcs.diff()`)
and chooses the verification level: targeted tests, full suite, or tests +
type-check + lint. Spend verification tokens where the risk is.

- Any doubt defaults to the **fuller** check. Failure mode: **fail-safe**
  (a Jev error means the fullest verification level, never less checking).
- The diff source is git; a non-git working tree falls back to the fullest
  level (no diff shape to triage from).

## Out of scope here

What happens when verification **fails** (the failure loop back to the
executor) is a backlog item — this subtask only chooses and runs the level.

## Test / done when

- Fixture diffs — typo-only, public API change, auth-touching change —
  map to the expected verification level.
- A simulated low-confidence Jev answer produces the fuller check.
- A Jev outage degrades triage to the fullest level.

## Completion record (Dec 7, 2026)

- **Done (core).** `plugin/core/triage.ts`: diff-shape extraction
  (files, added/removed lines, auth-touching, public-API, typo-only),
  a deterministic floor (auth → fullest, API change → full, typo →
  targeted, no diff → fullest), and Jev Choice resolution that can
  raise but never lower the level; low confidence steps one level
  fuller; any Jev failure → fullest (fail-safe).
- **Tests:** the three fixture diffs (typo-only, public API change,
  auth-touching) map to targeted / full / fullest; low-confidence and
  outage cases produce the fuller/fullest check; a confident Jev pick
  below the floor does not lower the level.
- Host wiring (reading `ctx.vcs.diff()` after executor turns and
  running the chosen level) lands with subtask 13; the failure loop
  after a failed verification stays a backlog item, as specced.
