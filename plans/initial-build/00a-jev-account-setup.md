# 00a — Jev account setup

**Status: prerequisite — first.** Nothing Jev-related can be tested without
this: the feasibility spike (00) and every Jev subtask (05–08) depend on a
working Jev API key.

## What

1. **User step (only the user can do this):** sign up at
   console.typesafe.ai, create an API key (`TYPESAFE_API_KEY`).
2. Store the key in environment / secure storage for local development.
   **The key never goes in this repo** — not in config, not in docs, not in
   a committed `.env`. Config refers to it by name only.
3. Pin the Jev model ID in config: a versioned ID (`jev-1.14.0` or
   `jev-1.13.0`), never the `jev-latest` alias — our confidence thresholds
   will be tuned against a specific model.
4. A standalone connectivity test script (`scripts/jev-ping` or equivalent):
   makes one real Jev **Choice** call ("is this prompt a question or an
   edit?" over a trivial prompt) using the direct API
   (`POST api.typesafe.ai/v1/systemone`, or the `@typesafe-ai/sdk` TS SDK)
   and prints the choice, probabilities, and confidence.

## Constraints from the research (Dec 7, 2026)

- Context caps: 64k per request, 32k per question. Our feature packets
  (routing, continuity) must stay well under this — they are small by design.
- Jev returns typed decisions, not text. If a call seems to return prose,
  something is misconfigured.

## Test / done when

- The test script runs green against the live API and prints a Choice answer
  with probabilities.
- `git grep TYPESAFE_API_KEY` in this repo returns only references to the
  variable name — no key value anywhere.
- The pinned model ID is recorded in config and in this file's checklist.

## Risks / warnings

- Console access state (open signup vs. waitlist) was not confirmable from
  public docs at research time; if signup is gated, that is a blocker for
  00/05–08 and gets recorded in the parent plan's warnings register.
