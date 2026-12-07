# 10 — Loop guard: no loop spins silently

**Depends on:** 03 (plugin core). **Applies to:** 07 (plan gate), 09
(visual loop), and executor retries. **Status: build step.**
Decided Dec 7, 2026.

## What

Every loop in the system carries a per-task counter: plan-gate revisions,
visual-loop iterations, and executor retries under the two-failure rule.
When a loop reaches its cap (default **3 rounds**, configurable per loop),
it stops and asks the user, in so many words:

> *"I have looped 3 times on [the plan gate / the visual loop / this fix]
> without converging — continue or stop?"*

- Continuing grants another capped block of rounds.
- Stopping ends the task with a report of where it got stuck.
- No loop ever auto-extends past its cap.
- Every cap-hit and the user's answer are logged — a loop that regularly
  hits its cap is a design smell to fix, not a cap to raise quietly.

## Test / done when

- A deliberately non-converging test loop (e.g. a fixture spec the gate
  always scores low) hits the cap and produces the ask, verbatim in shape.
- "Continue" grants exactly one more capped block; "Stop" ends the task
  with a stuck report.
- Counters are per-task and per-loop: one loop hitting its cap does not
  consume another loop's rounds.
