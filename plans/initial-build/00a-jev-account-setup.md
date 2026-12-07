# 00a — Jev access via OpenRouter

**Status: prerequisite.** Nothing Jev-related can be tested without this:
the feasibility spike (00) and every Jev subtask (05–08) depend on a
working Jev call.

**Route decision (user, Dec 7, 2026): Jev is called through OpenRouter —
the primary route. No TypeSafe account is needed.** Jev is a decision
model on OpenRouter, billed to the same OpenRouter account and key as
every other model in this project (00c). The direct TypeSafe console
route is the documented fallback only (see below).

## What

1. **Depends on 00c:** the OpenRouter account and key must exist first.
   Jev calls authenticate with `OPENROUTER_API_KEY` — there is no
   `TYPESAFE_API_KEY` on this route.
2. **Call shape (verified live, Dec 7, 2026):**
   - Endpoint: `POST https://openrouter.ai/api/alpha/decisions`
     (OpenRouter's Decisions API — an alpha path, treat as a moving part).
     Alternative: `POST https://openrouter.ai/api/v1/systemone` speaks
     TypeSafe's own format, so the `@typesafe-ai/sdk` works with its base
     URL pointed at OpenRouter.
   - Model ID on this route: **`typesafe/jev-1.14`** (pinned; 1.13 is
     `typesafe/jev-1.13`). Never the `~typesafe/jev-latest` alias — our
     confidence thresholds are tuned against a specific model.
   - Request body: a `model`, a `state`, and a `questions` map (Choice /
     Score / Noul / Box). **Chat completions refuses this model** — it is
     a decisions model, not a text model.
   - Note for tooling: Jev does not appear in OpenRouter's default model
     catalog listing; it is visible with
     `GET /api/v1/models?output_modalities=decisions`. Any catalog-driven
     code (01's verify script) must use that filter for Jev.
   - Price (verified Dec 7, 2026): $0.042 per million input tokens,
     output free, 262,144 context — the same as TypeSafe's list price,
     paid from OpenRouter credits (the one $200 budget).
3. **Key handling:** the OpenRouter key lives in environment / secure
   storage (set up in 00c). **It never goes in this repo** — not in
   config, not in docs, not in a committed `.env`. Config refers to it
   by name only.
4. A standalone connectivity test script (`scripts/jev-ping` or
   equivalent): makes one real Jev **Choice** call ("is this prompt a
   question or an edit?" over a trivial prompt) via the Decisions
   endpoint and prints the choice, probabilities, the exact model build
   the response names (e.g. `typesafe/jev-1.14-20261014`), and
   `usage.cost`.

## Fallback route — direct TypeSafe (not the plan, kept for reference)

If the OpenRouter route ever becomes unusable, the direct route is:
sign up at console.typesafe.ai, create a `TYPESAFE_API_KEY`, call
`POST api.typesafe.ai/v1/systemone` with the pinned direct model ID
(`jev-1.14.0` — note the direct IDs differ from the OpenRouter IDs).
Known friction: on Dec 7, 2026 the console's Cloudflare Turnstile
rejected this project's automated browser on every sign-in attempt;
TypeSafe signups themselves are open (no waitlist).

## Constraints

- Jev returns typed decisions, not text. If a call seems to return
  prose, something is misconfigured.
- Long-context caution (OpenRouter's Jev guide): requests beyond
  ~32k of text run in a slower, less accurate mode. Our feature packets
  (routing, continuity) are small by design — keep them that way.
- Box questions require `typesafe/jev-1.14` (1.13 errors on them).
  Only relevant if the visual work ever uses Box (09 currently doesn't).

## Completion record (Dec 7, 2026)

- **Done.** The jev-ping test ran green against the live Decisions
  endpoint using the 00c key: the test prompt ("what does this function
  do?") was classified **question, probability 1.0, confidence 1**; the
  response named the exact build `typesafe/jev-1.14-20261014`, used 346
  input tokens, and cost **$0.0000145**.
- One format lesson, learned from a 400: each question needs a
  `criteria` record mapping every option to a description, alongside
  `instructions`. The working helper lives outside the repo with the
  connector (`custom.openrouter/bin/openrouter.py`, command `jev-ping`);
  subtask 05 builds the real client in-repo.
- The account also sees all three Jev IDs via the decisions-filtered
  catalog (`typesafe/jev-1.14`, `typesafe/jev-1.13`,
  `~typesafe/jev-latest`).

## Test / done when

- The test script runs green against the live Decisions endpoint and
  prints a Choice answer with probabilities, the exact model build,
  and the call cost.
- `git grep` for the key value in this repo finds nothing; the key is
  referenced by name only.
- The pinned model ID (`typesafe/jev-1.14`) is recorded in config.
