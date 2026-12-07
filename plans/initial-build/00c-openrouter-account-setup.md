# 00c — OpenRouter account setup

**Status: prerequisite.** OpenRouter is the **primary (and only) model
gateway** for budi-orc: every agent — scout, planner, designer, executor,
and the fallback orchestrator — calls its pinned model *through*
OpenRouter. There are no direct provider integrations in this design.
This subtask makes that account real; subtask 12 is the later
configuration pass (fallbacks, key cap) that builds on it.

## What

1. **User step (only the user can do this):** sign up at openrouter.ai,
   add credits (the budget is $200/month, credits roll over), and create
   an API key.
2. Store the key where OpenCode expects it: connect via `opencode`
   `/connect` → OpenRouter → paste the key (the v0 kit's install flow).
   **The key never goes in this repo.**
3. Confirm the account can see the models the tiers need: run `/models`
   in OpenCode and check the Best of Breed slugs (subtask 02) are listed
   for this account — the verify script (01) later makes this check
   automatic, this step is the manual first pass.

## Test / done when

- A trivial prompt in OpenCode completes against an OpenRouter model with
  the connected key.
- `/models` shows the pinned-tier slugs for this account (or the missing
  ones are recorded in the parent plan's warnings register).
- `git grep` for the key value in this repo returns nothing.

## Risks / warnings

- Slugs and availability are account-dependent (the v0 critique's core
  complaint) — which is why 01 exists; this subtask only proves the
  account works at all.
