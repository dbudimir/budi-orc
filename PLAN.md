# bud-orc — Plan of Action

**bud-orc** (budi orchestrator) is a multi-model coding setup on **OpenCode + OpenRouter**:
cheap models do the legwork, frontier models do the thinking, a workhorse model does the building.
The goal is token efficiency on a **$200 metered budget** (separate from any flat-rate plan)
*without* giving up the ability to make good stuff.

Status: **planning round**. The imported kit is v0 — it works as a starting point, but nothing
in it is treated as settled until this plan has been through one more round of refining.

---

## What's here now (v0 import)

The original `opencode-openrouter-kit`, imported unchanged:

- `config/opencode.json` — global config, `orchestrator` as default agent
- `config/agents/` — orchestrator, scout, planner, designer, executor
- `docs/` — pricing/BYOK guide, harness/compaction notes, routing & prompt-cache playbook
- `install.sh` — backs up `~/.config/opencode`, then copies the config in

## Agreed critique of v0 (from review, Dec 6 2026)

1. **Facts are unsourced.** Model slugs, prices, session-cost estimates, and savings claims
   (50–80%) are asserted, not measured. The quickstart itself admits slugs may not match the
   account. Nothing should be trusted until verified against the live OpenRouter catalog.
2. **Savings are overstated.** The executor phase is ~70% of token volume and stays on a
   full-price workhorse model. Routing only discounts the small slices (scout, planner),
   while the orchestrator adds a tax to *every* prompt: a classification call, a route
   proposal, and an approval pause.
3. **No visual loop.** The pipeline is scout → spec → implement → tests/lint. Nothing ever
   looks at the result. Fine for mechanical work; a real weakness for UI/design work,
   where iteration is screenshot → react → tweak.
4. **No measurement.** The kit's whole purpose is efficiency, yet nothing records tokens or
   cost per task. Without that, "savings" are vibes.
5. **Cache advice fights human workflow.** "Batch follow-ups, avoid pauses" optimizes the
   user's thinking time for a 5-minute cache TTL. Stickiness within a phase and switching at
   clean boundaries are the good rules; the pause rule goes.
6. **What v0 gets right** (keep): read-only scout/planner/designer with gated edits;
   the executor's two-failure escalation rule; briefs instead of transcripts at handoffs;
   frontier plans, cheaper execution — never the reverse.

## Improvement backlog (proposed order)

### 1. Verify script — make the facts self-checking
A script that queries the OpenRouter model API, confirms every slug referenced in
`config/` exists, and pulls current pricing. Run it in CI on a schedule so slug/price
drift surfaces as an issue instead of a broken session. Date-stamp doc 01 and generate
its price table from this check.

### 2. Instrumentation — prove the efficiency
Executor's completion report gains token count and estimated cost. Keep a per-task log.
**Metric that matters: cost per merged PR** (plus rework count), not cost per session.

### 3. Cut the routing tax
The orchestrator's LLM classification + proposal + approval pause is paid on every prompt,
including trivial ones. Options, not yet decided (see Open Questions):

- **A. Deterministic fast paths (plugin/rules).** `@agent` mentions, obvious small edits,
  and question-shaped prompts route with zero LLM calls. Reserve `ask` approvals for
  planner/designer routes above a size threshold.
- **B. Jev as the classifier.** TypeSafe's Jev is a decision model (not a chat LLM): given a
  request and named options, it returns a choice + probabilities in ~140 ms at ~2.5¢ per
  1,000 calls. A small OpenCode plugin could ask Jev "scout / planner / designer /
  executor?" and route on its answer, with code-side rules for low confidence
  (default to executor) and errors (fall back to the LLM orchestrator). This replaces a
  full LLM round-trip with a near-free, near-instant decision.
  - Precedent: TrueFoundry's gateway uses Jev for complexity-tier routing
    (simple/medium/complex) and reports Opus-level accuracy at 57% lower cost on their
    1,300-prompt eval — vendor numbers, to be validated on our own prompts.
  - Second, independent use: **tool-catalog pruning**. Coding harnesses resend every tool
    schema on every call. SuperQode already uses Jev with OpenCode to send only the tools
    a turn needs (their eval: OpenCode 10 → 6 tools, ~64% average catalogue reduction,
    100% required-tool recall). This saving compounds across a whole session.
  - Limits: Jev sees the request, not the full conversation; it picks from a closed set —
    it cannot write the route proposal or judge nuance. Code keeps the final say
    (confidence thresholds, protected defaults), per the pattern in existing write-ups.
- **C. Gateway auto-routing.** OpenRouter's own auto-router picks the model per request.
  Simpler (no extra vendor), but it selects *models*, not agent workflows — it would
  complement role pinning inside an agent, not replace the orchestrator's delegation.

Recommendation to test in the refining round: **A + B** — rules for the obvious cases,
Jev for the ambiguous ones, LLM orchestrator as fallback only.

### 4. Add the visual loop
For UI routes, the executor starts the dev server and screenshots the result
(Playwright); screenshots go in its report, and the designer iterates from them.
Spec → implement → *look* → tweak.

### 5. Budget guardrails
Per-key spend limits on the OpenRouter side and a documented daily cap. The
two-failure escalation rule limits loops; a hard ceiling limits damage.

### 6. Fallback chains
Configure a fallback model per agent (OpenRouter supports this) so a deprecated or
unavailable slug degrades gracefully instead of dead-ending the pipeline.

### 7. Fix the cache guidance
Drop the "don't pause" rule. Prefer the longer Anthropic cache TTL where OpenRouter
offers it. Keep: sticky model within a phase, switch only at clean boundaries
(post-`/compact` or fresh session), briefs not transcripts at handoffs.

## Open questions for the refining round

1. Routing tax: rules only (A), rules + Jev (A+B), or gateway auto-routing (C)?
   Jev means a second vendor + API key (TypeSafe) — worth it?
2. Budget: what daily/session caps? BYOK (direct lab keys, $0 platform fee to $25k/mo)
   or plain OpenRouter credits (5.5% load fee, simpler)?
3. Does the designer stay on the frontier model, or is that overkill once the visual
   loop exists?
4. Repo visibility: private now; public later for CLI-Hub publishing (like budi-kit
   issue #2's direction)?
5. Success bar: what cost-per-merged-PR number makes this worth keeping vs. a plain
   single-model setup?

## Working method

- Changes land on branches and ship as PRs; nothing goes straight to `main`.
- First build after this plan is approved: the verify script (item 1).
- Docs get date-stamps; any number in a doc must trace to the verify script or a
  named source.
