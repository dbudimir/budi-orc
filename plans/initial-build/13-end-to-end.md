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
