# 09 — Visual capture & optional designer loop

**Depends on:** 00 (spike — Playwright sidecar), 03 (proposal).
**Status: build step.** Constrained by the loop guard (10).
Revised Dec 7, 2026.

## What

The primary purpose of the visual step is **evidence for the user**: after
a UI change, the executor starts the dev server and captures screenshots
(and, for a flow, a short video recording), attached to the task report for
the user to verify themselves. The designer iterating on those captures
(the "loop" proper) is an optional second step — the user will often be
running the changes in their own local environment anyway.

- **Detection is smart, not automatic.** The plugin decides whether a task
  is even visual: UI/component/style files in play, a dev server exists,
  the change alters something renderable. CLI/library/config changes are
  not visual, and the route proposal says "visual capture: not applicable"
  rather than silently skipping it.
- **Ask first, usually.** When a task *is* visual, the route proposal asks
  whether to run visual capture at all — and separately whether to add the
  designer review loop — unless an explicit flag already settled it. The
  proposal shows the recommendation (visual tasks default to suggesting
  capture; the designer loop is suggested only for designer routes).
- **Explicit instruction wins.** "With visuals" / "no visuals" forces
  capture on or off; "have the designer check it" turns on the review loop.
  Jev may recommend, never override.
- **Designer loop, when approved:** designer (frontier) reviews the
  captures and sends tweaks back to the executor — under the loop guard
  (10): capped rounds, then it stops and asks.
- **Implementation:** capture runs through a spawned Node sidecar —
  Playwright does not run natively in Bun.

## Test / done when

- A sample UI change in a test app produces a screenshot (and a flow
  video) attached to its report.
- A non-visual task's proposal says capture is not applicable.
- An explicit "no visuals" demonstrably produces no capture.
- The designer loop only ever runs when the user approved it for that task.
