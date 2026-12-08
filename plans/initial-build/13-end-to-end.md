# 13 — End-to-end: the worked example, for real

**Depends on:** everything (00–12). **Status: final acceptance.**

## The run

You type: *"add a dark-mode toggle to the settings page."*

Expected flow, exactly as the parent plan's diagram shows:

1. Rules can't settle it (UI work, unclear scope) → Jev picks the designer
   chain.
2. The proposal shows `scout → designer → executor`, frontier/workhorse
   tiers, and asks about visual capture — in this run: screenshots
   approved, designer loop skipped.
3. Jev prunes the tool catalog per phase; catalogs lock.
4. Flash briefs the settings code → Opus specs the toggle → Jev's plan
   gate passes the spec.
5. Sonnet implements it → Jev triages verification to targeted tests +
   type-check → verification runs.
6. Screenshots are captured and attached.
7. The report lands with: files changed, verification results, the
   screenshots for the user to verify, the token + cost line, the cache
   tokens per phase, and the full Jev decision log.

## Done when

- The run completes with no manual intervention beyond the proposal and
  the visual-capture answer.
- Every artifact named above is present in the report.
- A second run of a follow-up prompt ("make the toggle remember the
  choice") continues the same task on the same model with an identical
  prefix hash (continuity + cache working together).

## Infrastructure additions (decision 21, Dec 7, 2026)

- **Central local log.** All plugin log lines (Jev answers, routes,
  continuity, shadow disagreements, tuning cases) go to
  `~/.local/share/budi-orc/budi-orc.log` — one file across all
  projects, each line tagged with its project directory. Per-project
  `budi-orc.log` files are retired. Fully local, plain text, never
  uploaded; the minimized-packet rule is unchanged.
- **Persisted session state.** 04's per-session state (active task,
  catalog hash, files in play, open loops) is written to
  `~/.local/share/budi-orc/sessions.json` on every change and reloaded
  at plugin start, so continuity survives an OpenCode restart. State
  that fails to load or fails validation is treated as state
  uncertainty (04 item 5: ask, never guess).
- **Done-when additions:** a session continued across a plugin restart
  keeps its task and catalog hash; log lines from two different
  project directories land in the one central file with correct
  project tags.
- **Log growth (measured Dec 7, 2026):** a live turn logs ~850 bytes
  (the Jev answers JSON is the longest line, ~560 B). At a heavy
  100 prompts/day that is ~2.5 MB/month, ~30 MB/year of plain text —
  no rotation needed for size alone, but the writer rolls monthly
  (`budi-orc-YYYY-MM.log`) so files stay greppable and archivable, and
  old months compress ~10:1 if the user ever cares.
