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

## How it works — target behavior

The interception point is an **OpenCode plugin** that runs before any LLM call. The
LLM orchestrator from v0 is no longer the front door — it's the fallback.

```mermaid
flowchart TD
    A["User prompt in OpenCode"] --> B["Plugin intercepts<br/>(before any LLM call)"]
    B --> C{"Rules fast-path"}
    C -->|"@agent mention, explicit<br/>visual flag, obvious edit/question"| R["Route set"]
    C -->|"ambiguous"| D["Jev decision call<br/>~140 ms · sees last message + tier<br/>descriptions, not the transcript"]
    D --> E{"Confidence OK?"}
    E -->|"yes"| R
    E -->|"no · timeout · error"| F["LLM orchestrator (v0 agent)<br/>classifies as fallback"]
    F --> R
    R --> G["Route proposal shown:<br/>chain · tier · pinned model · visual loop on/off<br/>(approval only where configured)"]
    G --> S["Scout — DeepSeek Flash<br/>read-only, returns a brief"]
    S --> P{"Route"}
    P -->|"feature / refactor"| PL["Planner — Opus → spec"]
    P -->|"UI work"| DS["Designer — Opus → UI spec"]
    P -->|"question only"| DONE
    PL --> X["Executor — Sonnet<br/>edits + tests/lint"]
    DS --> X
    G -->|"scoped edit, no chain"| X
    X --> V{"Visual loop on?"}
    V -->|"yes"| VL["Dev server + screenshots"] --> DS2["Designer reviews shots"] -->|"tweaks"| X
    V -->|"no"| DONE["Report: files changed, verification,<br/>tokens + cost line → logged"]
    VL --> DONE
```

Step by step:

1. **Intercept.** You type a prompt; the plugin sees it first. No model has been called
   yet, so routing costs nothing so far.
2. **Rules fast-path.** Obvious cases resolve in code with zero LLM/Jev calls: an
   explicit `@agent` mention, a "with visuals / no visuals" instruction, an obvious
   small edit, a pure codebase question.
3. **Jev decides the ambiguous ones.** One call with the last message plus short
   descriptions of the four routes; Jev returns a choice and probabilities. It never
   sees the full transcript and never generates text.
4. **Confidence gate.** Low confidence, a timeout, or an error sends the prompt to the
   v0 LLM orchestrator, which classifies the slow way. The system degrades to v0
   behavior, never to a dead end.
5. **Proposal.** You see the chain, the tier, the pinned model that tier maps to
   (item 3), and whether the visual loop is on — before any heavy tokens are spent.
   Approvals apply only where configured (planner/designer routes above a size
   threshold).
6. **The chain runs on pinned models.** Scout (Flash) returns a *brief*, not a
   transcript; planner/designer (Opus) turn it into a spec; executor (Sonnet) edits and
   verifies. Each agent keeps its own session and warm prompt cache; only briefs and
   specs cross the boundaries.
7. **Inside every agent call, tool pruning applies:** Jev picks the tool schemas the
   turn needs (protected core tools always included, selection stable for the whole
   turn, full catalog on any doubt). See "Where else Jev can be leveraged," item 1.
8. **Visual loop, if on:** the executor serves the app and screenshots the result; the
   designer reviews the shots and sends tweaks back to the executor.
9. **Escalation:** an executor failure goes to a Jev choice (retry / escalate to
   planner / switch tier) once that candidate is built; until then the v0 two-failure
   rule applies.
10. **Report and log.** Files changed, verification results, and a token + cost line.
    In the background throughout: OpenRouter enforces the monthly key cap and retries
    fallback models — configuration, not code (see "Configure, don't build").

**Worked example** — you type: *"add a dark-mode toggle to the settings page."*
Rules can't settle it (UI work, unclear scope) → Jev picks the designer chain → the
proposal shows `scout → designer → executor`, frontier/workhorse tiers, visual loop
**on** (designer-route default) → Flash briefs the settings code → Opus specs the
toggle → Sonnet implements and screenshots it → Opus reviews the shots and approves →
report lands with the cost line. Your only touchpoints: the proposal, and the result.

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
   cost per task. Without that, "savings" are vibes. (Resolved in the cleanup below:
   cost data comes from OpenRouter itself — see "Configure, don't build.")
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

### 2. Cut the routing tax — DECIDED: rules + Jev
The orchestrator's LLM classification + proposal + approval pause is paid on every prompt,
including trivial ones. **Decision (Dec 6, 2026): option A + B** — deterministic rules for
the obvious cases, Jev for the ambiguous ones, the LLM orchestrator as fallback only.
The options as considered:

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
- **C. Gateway auto-routing — REJECTED.** OpenRouter's auto-router and price-sorted
  provider routing hand model choice to the platform, optimizing for cheapest. That's
  not the goal: which model family does which level of work is a deliberate choice
  (see item 3), not a price sort.

Implementation starts with the plugin skeleton: rules first, the Jev call behind a
confidence threshold, orchestrator fallback on error or low confidence.

### 3. Model families per tier — user-pinned, never price-sorted
Work is organized into three capability tiers — **small, medium, large** — and every
family offers a model at each size. Each tier is pinned to one *active* model in config,
with a *pool* of comparable models it can be swapped through at any time.

**Family proposals** (slugs provisional until the verify script, item 1, confirms them
against the live catalog):

| Family | Small (scout) | Medium (workhorse) | Large (frontier) |
| :--- | :--- | :--- | :--- |
| Claude | Haiku 5.5 | Sonnet 5.5 | Opus 5.5 |
| OpenAI | GPT-6 Luna | GPT-6.1/6.2 Sol | GPT-6.2 |
| Google | *(flash-class, to confirm)* | Gemini 4 Hydrogen | Gemini 4 Neon |
| DeepSeek / open | DeepSeek V4.1 Flash | open-model pool | — |

**Starting pins — "Best of Breed" (chosen Dec 6, 2026):**
- **Scout: DeepSeek V4.1 Flash** (pool: Haiku 5.5, GPT-6 Luna). Scouting is mechanical —
  grep, read, summarize — so the near-free model takes it, and brief quality gets checked
  downstream. Haiku is the fallback if Flash's briefs come back sloppy.
- **Workhorse: Claude Sonnet 5.5** (pool: GPT-6.1/6.2 Sol, Gemini 4 Hydrogen). This tier
  carries ~70% of token volume, so it gets the best coding judgment per dollar — and
  it's the tier worth cycling through its pool over real tasks to compare cost and feel.
- **Frontier: Claude Opus 5.5** (pool: Gemini 4 Neon, GPT-6.2). Planning and design stay
  on Opus, where taste lives. Neon is the alternate for second opinions and
  very-large-context planning passes.

**Mix and match (a requirement, not an afterthought):**
- Each tier in config is `{ active: <slug>, pool: [<comparable slugs>] }`. Cycling a
  tier to another model in its pool — Sonnet → Sol → Hydrogen at workhorse, or DeepSeek
  Flash at scout — is a one-line change to `active`.
- Pools hold only *comparable* models (same capability class), so a swap never silently
  changes what a tier can do.
- The router (rules + Jev) chooses the **tier**, never the model. Which model fills a
  tier is the user's call, changed only by editing config — deliberately, never
  automatically, never by price.
- Swaps take effect at a clean boundary (new session or post-`/compact`), per the cache
  rules in item 5 — cycling mid-session would torch the prompt cache.
- A tiny CLI wrapper (`budi-orc tier workhorse use openai/…`) could make cycling one
  command later; plain config edits are enough for v1.

Rules:
- No `openrouter/auto`, no cross-model price sorting. OpenRouter provider settings may
  prefer a provider *for the pinned model* (e.g. by latency or reliability), but the
  model itself is never substituted for a cheaper one.
- Cheapest is one input when pinning a tier, not the objective: the scout tier is cheap
  because scouting tolerates it, not because cheap is the goal.
- This supersedes doc 01's provider-shopping/BYOK framing; that doc stays as background
  pricing reference only.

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

### 5. Fix the cache guidance
Drop the "don't pause" rule. Prefer the longer Anthropic cache TTL where OpenRouter
offers it. Keep: sticky model within a phase, switch only at clean boundaries
(post-`/compact` or fresh session), briefs not transcripts at handoffs.

## Configure, don't build — OpenRouter already provides these

Dropped from the backlog (Dec 6, 2026 cleanup): these were build items for features the
platform already has. They become settings, verified once during setup:

- **Fallback models.** OpenRouter retries a fallback model list per request when the
  primary is unavailable. One config field per agent; no code.
- **Monthly spend cap.** Budget is **$200/month on OpenRouter credits**, which roll over
  (up to a year), so an unspent month isn't lost. Monthly cap only, **no daily cap**
  (decided Dec 6, 2026) — enforced by the per-key spend limit in OpenRouter settings.
  The two-failure escalation rule still limits loops within a task.
- **Cost over time.** OpenRouter's usage/activity data is the cost record; the trend
  over weeks and months is what's watched (no per-PR metric — decided Dec 6, 2026).
  The only build: a one-line token + cost note in the executor's completion report, so
  sessions can be matched to tasks and Jev's decisions can be audited against savings.

## Where else Jev can be leveraged

Jev's pattern — a fast, cheap, closed-set decision with probabilities, where code keeps
the final say — fits several other points in this pipeline. Candidates, roughly in order
of expected value:

1. **Tool-catalog pruning (build alongside routing).** Send only the tool schemas a turn
   needs; schemas are resent on every call, so the saving compounds across a session.
   (SuperQode's OpenCode eval is the precedent — see item 2.)
2. **Escalation calls.** Replace the executor's fixed "two failures, then stop" rule with
   a Jev choice over the failure's features: retry, escalate to planner, or switch model
   tier. The fixed rule stays as the fallback.
3. **Tier selection inside a role.** Executor tasks vary in difficulty; Jev can pick
   which pinned tier a task belongs to — the TrueFoundry simple/medium/complex pattern,
   one level down. (Jev picks the tier; the tier's family stays user-pinned per item 3.)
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
   remaining monthly budget?" Advisory only — the cap itself is an OpenRouter key
   limit (see "Configure, don't build").
9. **Visual-loop triage.** Jev's Box primitive localizes regions in an image — a
   candidate for pointing at *where* in a screenshot the layout broke, feeding the
   designer's next iteration in item 4.

Guardrails for every Jev use: closed option sets only, confidence thresholds with a
safe default, code makes the final call, and every decision gets logged alongside the
executor's cost line — so we can measure whether Jev's calls actually pay.

## Decisions log (Dec 6, 2026)

1. **Routing:** rules + Jev (A + B); LLM orchestrator as fallback. Gateway auto-routing
   rejected — model choice stays with the user (item 3).
2. **Budget:** OpenRouter credits, $200/month, monthly cap only — no daily cap;
   credits roll over. Cap enforced by OpenRouter's per-key limit.
3. **Designer:** stays on the frontier model. The visual loop is user-controlled
   per task (item 4).
4. **Repo visibility:** public — nothing sensitive in the kit, and it keeps the
   CLI-Hub publishing path open.
5. **Success metric:** no per-PR metric. Success is judged on general cost over time,
   from OpenRouter's usage data.
6. **Model selection:** families are pinned per tier by the user (item 3). Cheapest is
   an input, never the objective; nothing auto-substitutes a cheaper model.
7. **Starting loadout:** "Best of Breed" — DeepSeek V4.1 Flash scouts, Sonnet 5.5
   executes, Opus 5.5 plans/designs, Neon in the frontier pool (item 3).

## Open questions for the refining round

1. Which of the "Where else Jev" candidates make the first build? (Tool-catalog
   pruning is the standing suggestion.)
2. ~~Family pins (item 3): which loadout to start with?~~ **Decided Dec 6, 2026:**
   Best of Breed (see item 3 and decision 7). Still open: Google's small-tier model
   name, and pool tweaks once the verify script confirms the real slugs.

## Working method

- Changes land on branches and ship as PRs; nothing goes straight to `main`.
- First build after this plan is approved: the verify script (item 1).
- Docs get date-stamps; any number in a doc must trace to the verify script or a
  named source.
