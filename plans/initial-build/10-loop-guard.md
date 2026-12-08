
## Completion record (Dec 7, 2026)

- **Done.** `plugin/core/loops.ts` (LoopManager) generalizes the
  LoopGuard built under 07: per-task, per-loop counters for plan-gate,
  visual-loop, and executor-retry; configurable caps (default 3). At
  the cap the attempt is refused (the blocked round does not consume a
  round) and the ask is produced in the specced shape: "I have looped
  3 times on the plan gate without converging — continue or stop?"
  Continue grants exactly one more capped block; Stop produces the
  stuck report. Cap-hits and answers are returned for logging.
- **Tests:** non-converging loop asks at the cap verbatim-in-shape;
  continue grants one block then asks again; stop report; counters
  independent per task and per loop.
