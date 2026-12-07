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

## Completion record (Dec 7, 2026)

- **Done (core).** `plugin/core/plangate.ts`: structural gap detection
  (files named / types pinned / verification steps), Jev Score via the
  decisions API, pass threshold 7/10, fail-open pass-with-note on any
  Jev failure, and the revision loop capped by `plugin/core/loopguard.ts`
  (cap 3 — subtask 10's guard, built here because 07 depends on it;
  at the cap the verdict is ask-user).
- **Wire-format finding (live probe, Dec 7, 2026):** Score questions
  require `criteria` as an ARRAY of legend anchors; the returned
  `score` is a continuous position across the legend (0..n-1), not a
  1–10 value. `normalizeScore` maps it to 1–10. Probe results: the
  complete fixture spec scored 1.79/2 → 9.1/10; the gappy spec scored
  0.25/2 → 2.1/10.
- **Tests:** gap detection names the actual missing elements; the two
  live probe scores classify pass/return correctly; four consecutive
  returns trip the guard into ask-user; Jev outage passes with a note;
  scoped edits skip.
- Host wiring (intercepting the planner→executor handoff inside a live
  session) lands with the end-to-end subtask 13; the gate itself is
  host-neutral and fully tested.
