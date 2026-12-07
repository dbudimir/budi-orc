# 07 — Plan quality gate (Jev Score)

**Depends on:** 05. **Status: build step.** Constrained by the loop guard (10).

## What

Before the executor burns tokens on a spec, Jev **scores** the
planner's/designer's spec for completeness — files named, types pinned,
verification steps present (Jev Score primitive, 1–10). A low score sends
the spec back to its author with the gaps listed. Scoped edits with no spec
skip the gate. Failure mode: **fail-open** (a Jev error means the spec
passes with a note, never a blocked task).

## Test / done when

- Fixture specs — one complete, one deliberately gappy — score pass /
  returned-with-gaps correctly, and the returned gaps name the actual
  missing elements.
- The revision loop trips the loop guard (10) at its cap and asks the user
  instead of revising forever.
- A Jev outage degrades the gate to pass-with-a-note.
