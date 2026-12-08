
## Completion record (Dec 7, 2026)

- **Done (core + live validation).** `plugin/core/cache.ts`:
  canonical catalog serialization (sorted, byte-stable) + prefix hash;
  the boundary policy (new-session / phase-change / post-compact /
  explicit-swap allowed; mid-phase refused with the reason); a
  per-session DecisionCache keyed by agent + route; the missing-tool
  protocol (widen at next boundary; one full-catalog phase restart if
  blocked; then fail the turn); and per-phase usage accounting with
  hit rates for the executor's report.
- **Live validation (pinned 2.4.5, Dec 7, 2026):** a 3-turn session on
  one pinned model with a locked catalog — cache read/write per turn:
  5,445/2,172 → 7,617/538 → 8,155/564. Reads dominate from turn 2 and
  writes shrink to the new-message increment, as the discipline
  predicts (contrast spike (e): one mid-session tool deletion zeroed
  the reads and forced a ~5.7k write).
- The "don't pause" rule appears nowhere in the shipped docs/config
  (checked); per-phase cache tokens surface in reports via
  `summarizeUsage`, wired into the report in 13.
