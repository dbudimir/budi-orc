# budi-orc — Plan of Action

**budi-orc** (budi orchestrator) is a multi-model coding setup on **OpenCode + OpenRouter**:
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

### 2. Instrumentation — track cost over time
Executor's completion report gains token count and estimated cost. Keep a per-task log
that rolls up into spend over time (per session, per week, per month) — that's the
number that gets watched. (Decided Dec 6, 2026: no per-PR metric; the general cost
trend is the signal. Per-task logs still matter — they're what the trend is built from,
and they let Jev's decisions be audited against what they actually saved.)

### 3. Cut the routing tax — DECIDED: rules + Jev
The orchestrator's LLM classification + proposal + approval pause is paid on every prompt,
including trivial ones. **Decision (Dec 6, 2026): option A + B** — deterministic rules for
the obvious cases, Jev for the ambiguous ones, the LLM orchestrator as fallback only.
Option C remains available as a complement inside roles. The options as considered:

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

Implementation starts with the plugin skeleton: rules first, the Jev call behind a
confidence threshold, orchestrator fallback on error or low confidence.

### 4. Add the visual loop — designer stays frontier, loop is user-controlled
The designer stays on the frontier model (decided Dec 6, 2026). For UI routes, the
executor starts the dev server and screenshots the result (Playwright); screenshots go
in its report, and the designer iterates from them. Spec → implement → *look* → tweak.

But not every UI task needs the loop, and the user controls when it runs:
- **Explicit instruction wins.** "With visuals" / "no visuals" in the prompt (or an
  equivalent flag) forces the loop on or off for that task.
- **Default:** on for designer routes, off for everything else.
- **Jev may recommend** flipping the default for a given task, but a recommendation
  never overrides an explicit instruction — and the route proposal shows which way
  the loop is set before work starts.

### 5. Budget guardrails — monthly only
Budget is **$200/month on OpenRouter credits**, which roll over (up to a year), so an
unspent month isn't lost. Decided Dec 6, 2026: **monthly cap only, no daily cap** — a
heavy building day is fine as long as the month holds. Enforcement: a per-key monthly
spend limit on the OpenRouter side, checked against item 2's cost log. The two-failure
escalation rule still limits loops within a task.

### 6. Fallback chains
Configure a fallback model per agent (OpenRouter supports this) so a deprecated or
unavailable slug degrades gracefully instead of dead-ending the pipeline.

### 7. Fix the cache guidance
Drop the "don't pause" rule. Prefer the longer Anthropic cache TTL where OpenRouter
offers it. Keep: sticky model within a phase, switch only at clean boundaries
(post-`/compact` or fresh session), briefs not transcripts at handoffs.

## Where else Jev can be leveraged

Jev's pattern — a fast, cheap, closed-set decision with probabilities, where code keeps
the final say — fits several other points in this pipeline. Candidates, roughly in order
of expected value:

1. **Tool-catalog pruning (build alongside routing).** Send only the tool schemas a turn
   needs; schemas are resent on every call, so the saving compounds across a session.
   (SuperQode's OpenCode eval is the precedent — see item 3.)
2. **Escalation calls.** Replace the executor's fixed "two failures, then stop" rule with
   a Jev choice over the failure's features: retry, escalate to planner, or switch model
   tier. The fixed rule stays as the fallback.
3. **Tier selection inside a role.** Executor tasks vary in difficulty; Jev can pick
   workhorse vs. budget tier per task — the TrueFoundry simple/medium/complex pattern,
   one level down.
4. **Compaction timing.** Instead of a fixed context-% threshold, Jev scores whether the
   session is worth compacting now, at the next clean boundary, or not yet.
5. **Verification triage.** Given the diff's shape, choose: targeted tests, full suite,
   or tests + type-check + lint. Spend verification tokens where the risk is.
6. **Plan quality gate.** Jev scores the planner's spec for completeness (files named,
   types pinned, verification steps present) before the executor burns tokens on it;
   a low score sends it back with the gaps listed.
7. **Parallel workstream fan-out.** For multi-part tasks, Jev answers the triage
   questions in one fan-out request: which subtasks are independent, which conflict on
   the same files, what order to run them. (The jev-router MCP project is a working
   example of this pattern.)
8. **Budget pacing.** A score for "does this task warrant frontier spend given the
   remaining monthly budget?" Advisory only — the hard caps in item 5 stay code-enforced.
9. **Visual-loop triage.** Jev's Box primitive localizes regions in an image — a
   candidate for pointing at *where* in a screenshot the layout broke, feeding the
   designer's next iteration in item 4.

Guardrails for every Jev use: closed option sets only, confidence thresholds with a
safe default, code makes the final call, and every decision gets logged — which feeds
item 2's instrumentation, so we can measure whether Jev's calls actually pay.

## Open questions for the refining round

1. ~~Routing tax: rules only (A), rules + Jev (A+B), or gateway auto-routing (C)?~~
   **Decided Dec 6, 2026: A + B** (rules + Jev, orchestrator as fallback). Remaining
   sub-question: which of the "Where else Jev" candidates make the first build?
2. ~~Budget: what daily/session caps? BYOK or credits?~~ **Decided Dec 6, 2026:**
   OpenRouter credits, $200/month, monthly cap only — no daily cap; credits roll over.
3. ~~Does the designer stay on the frontier model?~~ **Decided Dec 6, 2026:** yes,
   designer stays frontier. The visual loop is user-controlled per task (see item 4).
4. ~~Repo visibility: private or public?~~ **Decided Dec 6, 2026:** public — nothing
   sensitive in the kit, and it keeps the CLI-Hub publishing path open.
5. ~~Success bar: what cost-per-merged-PR number?~~ **Decided Dec 6, 2026:** no per-PR
   metric. Success is judged on general cost over time (see item 2).

## Working method

- Changes land on branches and ship as PRs; nothing goes straight to `main`.
- First build after this plan is approved: the verify script (item 1).
- Docs get date-stamps; any number in a doc must trace to the verify script or a
  named source.
