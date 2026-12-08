# 12 — Configure OpenRouter (don't build)

**Depends on:** 00c (account exists), 02. **Status: setup checklist.** These are OpenRouter
platform features, verified once during setup — no code. (Full rationale
in the root PLAN.md, "Configure, don't build.")

## Checklist

- [x] **Fallback models.** Each agent's request carries a fallback model
  list in config, so OpenRouter retries a fallback when the primary is
  unavailable. One config field per agent.
- [x] **Monthly spend cap.** The OpenRouter API key's spend limit is set
  to the $200/month budget. Monthly cap only, **no daily cap** (decided
  Dec 6, 2026); credits roll over (up to a year), so an unspent month
  isn't lost.
- [x] **Cost over time.** OpenRouter's usage/activity view is confirmed
  as the cost record; the trend over weeks/months is what's watched
  (no per-PR metric).
- [x] **Cost line in reports.** The executor's completion report carries
  a one-line token + cost note (the only build item in this subtask), so
  sessions can be matched to tasks and Jev's decisions audited against
  savings.

## Test / done when

Each box is verified by inspection in the OpenRouter dashboard/config, and
a completed task's report demonstrably contains its token + cost line.

## Completion record (Dec 7, 2026)

- **Fallback models: done.** Each tier in `config/models.json` now
  carries a `fallbacks` field (= its pool: the comparable models
  OpenRouter retries when the primary is unavailable). All fallback
  slugs re-verified against the live catalog by
  `tools/verify-models.py` (10 slugs + Jev, PASS).
- **Cost line: done (the one build item).** `plugin/core/report.ts`
  formats the per-turn token + cost line and accumulates a per-session
  ledger; the plugin logs it via the adapter's usage events. **Live
  proof:** `cost line: model · in 3724 · out 506 · cache read 1408 ·
  cache write 0 · $0.000754`.
- **Adapter bug found by that live proof (fixed here):** V2's
  `ctx.event.subscribe` returns an AsyncIterable — there is no
  handler-callback form, and the callback form silently never fires.
  Both `onUsage` and `onSessionEvent` now consume the iterable. (The
  event payload shape itself — `data.tokens` + `data.cost` on
  `session.step.ended` — was confirmed against the live event stream.)
- **Cost over time: done.** The key API reports usage_daily /
  usage_weekly / usage_monthly directly (Dec 7: $0.0014 daily, $0.1788
  total), and the dashboard activity view is the detailed record. The
  trend is what's watched; no per-PR metric, per the decision.
- **Monthly spend cap: NOT set — one user dashboard action remains.**
  Verified live (Dec 7, 2026): the key's limit is $200 with
  `reset_interval: null` — a total cap, not monthly. The key is an
  inference key (`is_management_key: false`), so it cannot change its
  own limit via the API. To match the Dec 6 decision: OpenRouter
  dashboard → API Keys → the "budi-orc" key → set the limit reset to
  monthly. Balance context: $10 of credits, $0.18 spent, ~$9.82 left —
  nothing is blocked meanwhile. (Parked by the user Dec 7: "cross this
  bridge when we get to it" — this is the bridge; it is a two-minute
  dashboard edit whenever he chooses.)

- **Monthly cap RESOLVED (Dec 7, 2026, later that evening):** the user
  set the reset in the OpenRouter dashboard; verified live via the API
  minutes later — `reset_interval: "monthly"`, `resets_at:
  2027-01-01`, limit $200, spent $0.18, remaining $199.82. The key now
  matches the Dec 6 decision exactly: a $200/month guardrail that
  re-arms itself; the same key works indefinitely. Subtask 12 is fully
  Done, asterisk closed.
