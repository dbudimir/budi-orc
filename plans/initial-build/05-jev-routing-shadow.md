# 05 — Jev routing, in shadow mode first

**Depends on:** 00a (Jev via OpenRouter), 03 (plugin + rules), 04 (continuity).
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
- **Multiple questions, one call.** Jev's API takes a questions dict —
  so the routing call asks everything that is open for this prompt in a
  single request: route (Choice), continuity when a session is active
  (Choice, per 04), and a visual-capture recommendation (Noul/Choice).
  One round trip, one log entry, probabilities per question. (Pattern
  adopted from jev-model-router's 5-questions-in-one-call design, see
  ../reference-implementations.md.)
- **Minimized packets.** What goes to TypeSafe is a minimized summary,
  never raw history: the last message (truncated to a configured length),
  route/option descriptions, and structured signals — never the full
  transcript, never file contents. (Recipe adopted from jev-router.)
- **Failure vocabulary.** Every Jev use in this plan declares its failure
  mode by name: *fail-open* = on Jev error, proceed with the safe local
  behavior (pruning → full catalog, 06; plan gate → pass with a note, 07);
  *fail-safe* = on Jev error, take the more conservative action
  (verification triage → fullest check, 08); routing fails over to the
  LLM orchestrator (03). No Jev use fails silently or blocks.
- **Jev is called via OpenRouter** (decision 17, details in 00a):
  `POST openrouter.ai/api/alpha/decisions` with model
  `typesafe/jev-1.14` and the OpenRouter key — or the TypeSafe SDK
  pointed at OpenRouter's `/api/v1/systemone`. Chat completions refuses
  this model. OpenCode's experimental `generate.decisions` is not
  depended on.
- Feature packets stay small: beyond ~32k of text Jev runs in a slower,
  less accurate long-context mode, and our packets are briefs by design.

## Test / done when

- Live Jev calls run in shadow over the 03/04 fixture prompts; the output
  is a log plus an agreement report (Jev vs. rules, per route).
- An ambiguous prompt with no rule decision routes via Jev; a simulated
  Jev timeout/error demonstrably falls back to the LLM orchestrator.
- Every Jev decision is in the log with its probabilities, alongside the
  session's cost line.

## Completion record (Dec 7, 2026)

- **Done.** `plugin/core/jev.ts`: minimized packet builder (prompt
  truncated at 2,000 chars, brief + structured signals, never the
  transcript), `OpenRouterJevClient` (POST /api/alpha/decisions,
  15s timeout), answer parsing for the live response shape. One call
  per non-explicit prompt carries route + continuity + visual
  questions; explicit prompts never call Jev.
- **Shadow mode in `turn.ts`:** rule decisions win; Jev disagreements
  logged as SHADOW DISAGREEMENT with probabilities; where rules send a
  prompt to the decider, Jev routes behind a 0.6 top-probability gate;
  Jev error/timeout/below-gate → user-selected fallback (routing) or
  ask-the-user (continuity). Nothing fails silently.
- **Tests (48/48 across the core suite):** shadow win + disagreement
  measurement, zero Jev calls for explicit prompts, Jev routing an
  ambiguous prompt, timeout and low-confidence fallbacks.
- **Live (Dec 7, 2026):** three real turns, three Jev calls
  (~$0.00002–0.00003 each): turn 1 route executor p=1.0 (agreed with
  the rule); turn 2 continuity continue-same-phase p=0.65 (agreed);
  turn 3 continuity new-task p=1.0 and route planner p=1.0 — the
  rule also said new-task, and with no rule route for the prompt,
  Jev's planner answer dispatched it to Opus 5.5. Agreement so far:
  3/3 questions where both decided.
