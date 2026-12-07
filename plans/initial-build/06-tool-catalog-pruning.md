# 06 — Tool-catalog pruning (Jev)

**Depends on:** 00 (spike demo c), 05. **Status: build step.**
Cross-cutting constraint: cache discipline (11) governs how this may be
applied.

## What

Coding harnesses resend every tool schema on every call. Jev picks only
the tool **bundle** a phase needs (precedent: SuperQode's OpenCode eval,
10 → 6 tools, ~64% average catalogue reduction, 100% required-tool
recall).

- Pruning is **coarse-grained**: Jev chooses from a small set of bundles
  (e.g. files+search, shell, web, delegation), not arbitrary per-tool
  subsets. Fewer combinations → the same prefix recurs → cache hits.
- Protected core tools are always included.
- Any doubt → the full catalog. Failure mode: **fail-open** (a Jev error
  means the full catalog, never a blocked call).
- **The selection is made once per phase and locked for that agent's
  session** — never re-picked per turn (see 11).

## Test / done when

- For fixture turns, the pruned catalog contains every tool the turn
  actually used (a missing-tool log entry is a failing test).
- The catalog's prefix hash is stable across all turns of a phase.
- Cache tokens are compared pruned vs. full over a fixture session, and
  pruning is only a win if *pruning savings − extra cache writes* > 0.
- A Jev outage degrades pruning to the full catalog.
