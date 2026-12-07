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
