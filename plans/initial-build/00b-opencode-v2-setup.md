# 00b — OpenCode V2 setup

**Status: prerequisite.** The plugin is built on the OpenCode **V2** plugin
API (`@opencode/plugin`, `Plugin.define`), not V1 — see the feasibility
findings in the parent plan. OpenCode is mid-migration, so the version is
**pinned** and upgrades are deliberate events, not accidents.

## What

1. Install OpenCode at the pinned version; record the exact version in this
   file and in the repo (a version file / lockfile the install docs point to).
2. A hello-world V2 plugin in `plugin/` (or the repo's chosen location) that
   loads, registers one hook, and logs a line on session start.
3. The v0 kit config (`config/`) stays as-is until later subtasks replace
   parts of it — this subtask does not migrate agent configs yet.

## Test / done when

- `opencode --version` (or equivalent) reports the pinned version.
- Starting a session loads the hello-world plugin and its log line appears.
- Reinstalling from the documented steps on a clean config reproduces both.

## Dual-track note (decision 18, Dec 7, 2026)

This subtask delivers the **stable baseline**: pinned 1.19.6, whose
plugin API is the function-style Hooks API (`event`, `chat.message`,
`experimental.chat.messages.transform`, …). The define-style V2 API is
not in any stable release; it is spiked separately under subtask 00
against a pinned exact snapshot, which decides the build target. The
hello-world below is written against the stable API — it is the
always-works baseline, not the presumed final API surface.

## Risks / warnings

- V1→V2 churn: hook names and the catalog API have already broken once.
  Any OpenCode upgrade requires re-running subtask 00 (spike checks) and
  the fixture suites (03, 04) before use.
- Experimental APIs (`generate.decisions`, per-request model resolve) are
  not to be depended on; if the hello-world plugin touches one, it is behind
  a feature check.
