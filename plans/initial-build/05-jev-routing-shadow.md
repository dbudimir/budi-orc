# 05 — Jev routing, in shadow mode first

**Depends on:** 00a (Jev account), 03 (plugin + rules), 04 (continuity).
**Status: build step.**

## The decision (Dec 7, 2026)

Jev is cheap and its latency is acceptable (prompts routinely take minutes
to execute), so cost and latency are *not* reasons to ration Jev calls:

- **Explicit intent is never consulted on** (03) — `@agent` mentions and
  explicit visual flags stay rules-only.
- **Everything else gets a Jev call**, including prompts the rules could
  have decided.
- **Shadow mode first.** Where a rule and Jev disagree, the rule wins and
  the disagreement is logged. Where no rule decided, Jev's answer routes
  the prompt (behind its confidence gate; fallback per 03). Promotion out
  of shadow mode — Jev's answer routing *against* a rule — happens only
  when the logs show a measured agreement/accuracy rate on real prompts.
  (The eval set + numeric promotion criteria are a backlog item; until
  they exist, promotion is a deliberate judgment call, not an automatic
  threshold.)
- **Continuity calls** (04) are this same call with the continuity option
  set and feature packet — not a separate Jev integration.

## Mechanics

- One call per non-explicit prompt: last message + short descriptions of
  the four routes. Jev returns a Choice + probabilities. It never sees the
  full transcript and never generates text.
- Direct API (`@typesafe-ai/sdk` / `systemone` endpoint), pinned model ID
  (00a). OpenCode's experimental `generate.decisions` is not depended on.
- Feature packets stay well under Jev's context caps (64k/request,
  32k/question).

## Test / done when

- Live Jev calls run in shadow over the 03/04 fixture prompts; the output
  is a log plus an agreement report (Jev vs. rules, per route).
- An ambiguous prompt with no rule decision routes via Jev; a simulated
  Jev timeout/error demonstrably falls back to the LLM orchestrator.
- Every Jev decision is in the log with its probabilities, alongside the
  session's cost line.
