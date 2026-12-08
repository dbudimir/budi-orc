
## Completion record (Dec 7, 2026)

- **Done (decision core + capture sidecar).** `plugin/core/visual.ts`:
  deterministic visual detection (UI file types in play, or UI language
  in the prompt without CLI/library markers), explicit flag wins, a
  visual task without a flag resolves to ASK with capture recommended,
  and the designer loop is suggested only on planner/designer routes —
  it runs only when the user approved it for that task.
- **Capture:** `tools/capture/capture.mjs`, a Node sidecar on
  playwright-core + the installed Chromium headless shell. **Live
  proof (Dec 7, 2026):** captured a real screenshot (12 KB PNG) and a
  flow video (WebM) of a sample settings page; the sidecar normalizes
  Playwright's hashed video filename to `capture.webm`.
- **Tests:** UI vs CLI detection, not-applicable proposals, explicit
  "no visuals" producing no capture, explicit "with visuals" capturing
  without an ask, designer-loop suggestion gating by route.
- Wiring the capture step into the live task report lands in 13.
