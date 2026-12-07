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

## Completion record (Dec 7, 2026)

- **Done (stable baseline).** OpenCode **1.19.6** installed from npm
  (`opencode-ai@1.19.6`) on the build machine; `opencode --version`
  reports 1.19.6. The pin lives in `tools/opencode-version.txt` and the
  install steps in `plugin/README.md`.
- **Hello-world verified end to end:** `plugin/hello-world.ts` copied
  into a scratch project's `.opencode/plugin/`, server started with
  `opencode serve`, session created over the API — the log shows both
  the plugin-loaded line and `session created: ses_…`. Zero-dependency
  plugin, written against the 1.19.6 Hooks API (`event` hook).
- **Environment note (this VM):** `opencode run` against the free
  built-in `opencode/…-free` models stalls for many minutes (the model
  catalog fetch took ~5 minutes; a `run` never completed) — the free
  Zen endpoint through this VM's proxy is the bottleneck, not OpenCode
  startup, which logs `init` in under a second. Smoke tests on this
  machine should use `opencode serve` + the API, as above. Real model
  calls will go through OpenRouter (00c key), wired in later subtasks.

## Dual-track note (decision 18, Dec 7, 2026)

This subtask delivers the **stable baseline**: pinned 1.19.6, whose
plugin API is the function-style Hooks API (`event`, `chat.message`,
`experimental.chat.messages.transform`, …). The hello-world below is
written against that API — it is the fallback baseline, not the
presumed final API surface.

**Correction (decision 19, Dec 7, 2026):** the V2 API was in fact
already GA — under a *different package line* (`@opencode/cli` +
`@opencode/plugin`, 2.0.0 shipped Sep 11, 2026; current 2.4.5, pinned
in `tools/opencode-v2-version.txt`). The 1.x line installed here is
the separate `opencode-ai` package. Subtask 00 spikes shipped 2.4.5
first; this baseline is the fallback if the spike fails.

## Risks / warnings

- V1→V2 churn: hook names and the catalog API have already broken once.
  Any OpenCode upgrade requires re-running subtask 00 (spike checks) and
  the fixture suites (03, 04) before use.
- Experimental APIs (`generate.decisions`, per-request model resolve) are
  not to be depended on; if the hello-world plugin touches one, it is behind
  a feature check.
