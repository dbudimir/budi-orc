# 12 — Configure OpenRouter (don't build)

**Depends on:** 00c (account exists), 02. **Status: setup checklist.** These are OpenRouter
platform features, verified once during setup — no code. (Full rationale
in the root PLAN.md, "Configure, don't build.")

## Checklist

- [ ] **Fallback models.** Each agent's request carries a fallback model
  list in config, so OpenRouter retries a fallback when the primary is
  unavailable. One config field per agent.
- [ ] **Monthly spend cap.** The OpenRouter API key's spend limit is set
  to the $200/month budget. Monthly cap only, **no daily cap** (decided
  Dec 6, 2026); credits roll over (up to a year), so an unspent month
  isn't lost.
- [ ] **Cost over time.** OpenRouter's usage/activity view is confirmed
  as the cost record; the trend over weeks/months is what's watched
  (no per-PR metric).
- [ ] **Cost line in reports.** The executor's completion report carries
  a one-line token + cost note (the only build item in this subtask), so
  sessions can be matched to tasks and Jev's decisions audited against
  savings.

## Test / done when

Each box is verified by inspection in the OpenRouter dashboard/config, and
a completed task's report demonstrably contains its token + cost line.
