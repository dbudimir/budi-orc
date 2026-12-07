# Initial build

**Status: the focus.** This is the first build of budi-orc — nothing in
[backlog.md](backlog.md) is in scope until this ships and is in real use.

budi-orc is a multi-model coding setup on **OpenCode + OpenRouter**: cheap models
do the legwork, frontier models do the thinking, a workhorse model does the
building. The goal is token efficiency on a **$200/month metered budget**
(separate from any flat-rate plan) *without* giving up the ability to make
good stuff.

## Scope

### In

1. **Verify script** — make the facts self-checking.
2. **Routing plugin** — rules fast-path + Jev for ambiguous prompts, LLM
   orchestrator as fallback only.
3. **Model tiers** — Best of Breed pins in a `{active, pool}` config structure.
4. **Tool-catalog pruning (Jev)** — built alongside routing.
5. **Plan quality gate (Jev)** — spec completeness check before execution.
6. **Verification triage (Jev)** — choose the verification level from the diff.
7. **Visual capture & optional loop** — screenshots/video evidence for the
   user on visual tasks, ask-first; designer review loop only when approved.
8. **Cache discipline** — Jev decisions applied only at clean boundaries;
   per-phase locked tool catalogs; cache tokens measured in every report.
9. **Configure, don't build** — the OpenRouter settings checklist (see root
   PLAN.md): fallback models, monthly key cap, cost-over-time from OpenRouter
   usage data, plus a one-line token + cost note in the executor's report.

### Out (see backlog.md)

- Jev: escalation calls, tier selection inside a role, compaction timing,
  parallel workstream fan-out, budget pacing, visual-loop triage.
- Gateway auto-routing / cheapest-provider sorting — rejected outright, not
  backlogged. Model choice stays with the user; cheapest is an input, never
  the objective.
- A CLI wrapper for cycling tier models — plain config edits are enough for v1.

## How it works — target behavior

The interception point is an **OpenCode plugin** that runs before any LLM call.
The LLM orchestrator from v0 is no longer the front door — it's the fallback.

```mermaid
flowchart TD
    classDef jev fill:#7c3aed,stroke:#4c1d95,color:#ffffff,stroke-width:2px
    classDef cache fill:#fef3c7,stroke:#d97706,color:#92400e,stroke-width:2px
    A["User prompt in OpenCode"] --> B["Plugin intercepts<br/>(before any LLM call)"]
    B --> C{"Explicit intent?<br/>@agent mention or<br/>explicit visual flag"}
    C -->|"yes — rules only,<br/>Jev is never consulted"| R["Route set"]
    C -->|"no"| SC{"Session check<br/>continuation of the<br/>active task?"}
    SC -->|"yes — strong signal<br/>or Jev continuity call"| RES["Resume active task<br/>same agent · same pinned model ·<br/>same locked tool catalog<br/>(no re-route, no re-prune)"]
    RES -->|"rejoins at<br/>current phase"| X
    SC -->|"ambiguous — no strong signal,<br/>Jev low-confidence or down"| ASK["ASK THE USER<br/>continue or new task?<br/>(state-dependent lean shown<br/>as the suggested answer)"]
    ASK -->|"continue"| RES
    ASK -->|"new task"| RC
    SC -->|"no — new task"| RC["Rules check<br/>(obvious edit / pure question<br/>checklist — see step 2)"]
    RC --> D["JEV — Routing<br/>runs on every non-explicit prompt<br/>~140 ms · sees last message + route<br/>descriptions, not the transcript"]:::jev
    D --> E{"Did a rule<br/>already decide?"}
    E -->|"yes — SHADOW MODE:<br/>rule wins, Jev's answer<br/>is logged, not used"| R
    E -->|"no rule — Jev decides"| CF{"Jev confidence OK?"}
    CF -->|"yes"| R
    CF -->|"no · timeout · error"| F["LLM orchestrator (v0 agent)<br/>classifies as fallback"]
    F --> R
    R --> G["Route proposal shown:<br/>chain · tier · pinned model · visual loop on/off<br/>(approval only where configured)"]
    G --> T["JEV — Tool-catalog pruning<br/>picks the tool bundle once per phase,<br/>locked for that agent session<br/>(full catalog on any doubt)"]:::jev
    T --> S["Scout — DeepSeek Flash<br/>read-only, returns a brief"]
    S --> P{"Route"}
    P -->|"feature / refactor"| PL["Planner — Opus → spec"]
    P -->|"UI work"| DS["Designer — Opus → UI spec"]
    P -->|"question only"| DONE
    PL --> QG["JEV — Plan quality gate<br/>spec complete? files named, types<br/>pinned, verification steps present"]:::jev
    DS --> QG
    QG -->|"low score — gaps listed"| REV["Spec revised by its author<br/>(planner or designer)"]
    REV --> QG
    QG -->|"pass"| X["Executor — Sonnet<br/>edits the code"]
    G -->|"scoped edit, no chain"| X
    X --> VT["JEV — Verification triage<br/>targeted tests / full suite /<br/>tests + type-check + lint"]:::jev
    VT --> VF["Verification runs<br/>at the level Jev chose"]
    VF --> V{"Visual task, and user<br/>approved capture?"}
    V -->|"yes"| VL["Dev server + capture<br/>screenshots / short video"]
    VL --> VR{"Designer review loop<br/>approved for this task?"}
    VR -->|"yes"| DS2["Designer reviews captures"] -->|"tweaks (loop guard applies)"| X
    VR -->|"no"| DONE
    V -->|"no / not applicable"| DONE["Report: files changed, verification,<br/>captures if any, tokens + cost line → logged"]
    CD["CACHE DISCIPLINE (amber)<br/>Tool catalog + model locked per phase.<br/>Jev decisions are applied only at clean<br/>boundaries: new session · phase change ·<br/>post-/compact · explicit swap.<br/>Byte-identical prefix, cache tokens<br/>measured in every report (step 6)"]:::cache
    T -.-> CD
    CD -.-> S
    CD -.-> PL
    CD -.-> DS
    CD -.-> X
```

**Purple nodes are Jev. The amber node is cache discipline, which constrains
every phase.** The initial build uses Jev in exactly four places: routing,
tool-catalog pruning, the plan quality gate, and verification triage. Every
other Jev candidate is in the backlog. Routing runs in **shadow mode** first:
on any prompt that isn't explicit intent, Jev is always called — but while a
rule also decides that prompt, the rule wins and Jev's answer is only logged,
until measured accuracy on real prompts earns Jev promotion out of shadow
mode. Every other Jev node degrades to a safe default on low confidence,
timeout, or error — full catalog, gate passes with a note, full verification,
orchestrator fallback for routing, and a second Jev failure disables Jev for
the session. The one exception is the continuity call: when *it* is ambiguous
there is no silent default — the system asks the user (see the
session-continuity spec under build step 2).

Step by step:

1. **Intercept.** You type a prompt; the plugin sees it first. No model has been
   called yet, so routing costs nothing so far.
2. **Explicit intent bypasses Jev entirely.** An `@agent` mention or an
   explicit "with visuals / no visuals" flag is intent the user stated — rules
   set the route/flag in code and Jev is never consulted on it.
3. **Session check, then — for new tasks only — rules check + a Jev call, in
   shadow mode.** First the plugin asks whether this prompt continues the
   active task (spec: "Session continuity" under build step 2). A continuation
   resumes the current phase untouched — same agent, model, and locked
   catalog, no re-route. Only a new task continues down this step. The rules
   checklist still runs (obvious small edit, pure codebase question — every
   box must pass, any veto kills it), and Jev is called too: one call with the
   last message plus short descriptions of the four routes, returning a choice
   and probabilities; it never sees the full transcript and never generates
   text. If a rule decided the prompt, **the rule wins and Jev's answer is
   logged only** (shadow mode). If no rule decided it, Jev's answer routes
   the prompt. Shadow mode ends only when the logged agreement/accuracy rate
   on real prompts justifies promoting Jev — see build step 2. And if the
   continuity call itself is the ambiguous part — no strong signal, Jev
   unsure — the system asks you, Continue or New task, instead of guessing
   (the one deliberate approval pause in the design).
4. **Confidence gate.** Where Jev is the decider, low confidence, a timeout,
   or an error sends the prompt to the v0 LLM orchestrator, which classifies
   the slow way. The system degrades to v0 behavior, never to a dead end.
5. **Proposal.** You see the chain, the tier, the pinned model that tier maps
   to, and whether the visual loop is on — before any heavy tokens are spent.
   Approvals apply only where configured (planner/designer routes above a size
   threshold).
6. **The chain runs on pinned models.** Scout (Flash) returns a *brief*, not a
   transcript; planner/designer (Opus) turn it into a spec; executor (Sonnet)
   edits. Each agent keeps its own session and warm prompt cache; only briefs
   and specs cross the boundaries.
7. **Tool pruning applies inside every agent phase (Jev):** at the start of
   each phase Jev picks the tool bundle that phase needs (protected core tools
   always included, full catalog on any doubt), and that selection is then
   locked for the whole agent session — see step 6, cache discipline.
8. **Plan quality gate (Jev).** Before the executor starts, Jev scores the
   spec for completeness — files named, types pinned, verification steps
   present. A low score sends the spec back to its author with the gaps
   listed. Scoped edits with no spec skip the gate.
9. **Verification triage (Jev).** After the executor edits, Jev reads the
   diff's shape and chooses the verification level — targeted tests, full
   suite, or tests + type-check + lint — and verification runs at that level.
   Any doubt defaults to the fuller check.
10. **Visual capture, if applicable and approved:** for a visual task the
    executor serves the app and captures screenshots (or a short video of a
    flow) for the *user* to verify — that evidence is the point. Only if the
    user approved the designer review loop for this task does the designer
    also review the captures and send tweaks back to the executor.
11. **Escalation (v1 rule):** the v0 two-failure rule applies. Jev-based
    escalation is a backlog item, to be designed once we have real failure data.
12. **Report and log.** Files changed, verification results, and a token + cost
    line — with every Jev decision logged alongside it. In the background
    throughout: OpenRouter enforces the monthly key cap and retries fallback
    models — configuration, not code.

**Worked example** — you type: *"add a dark-mode toggle to the settings page."*
Rules can't settle it (UI work, unclear scope) → Jev picks the designer chain →
the proposal shows `scout → designer → executor`, frontier/workhorse tiers,
and asks about visual capture (you approve screenshots, skip the designer
loop) → Jev prunes the tool catalog for each phase → Flash briefs the
settings code → Opus specs the toggle → Jev's plan gate passes the spec →
Sonnet implements it → Jev triages verification to targeted tests +
type-check → screenshots are captured → report lands with the screenshots
for *you* to verify, plus the cost line and the Jev decisions. Your only
touchpoints: the proposal, and the result.

## Feasibility — what the web research found (Dec 7, 2026)

A sourced research pass over the official OpenCode docs, the OpenCode repo,
Anthropic/OpenRouter cache docs, and TypeSafe's Jev docs. Headlines:

- **OpenCode is mid-migration V1 → V2 plugin API.** V1 (`@opencode-ai/plugin`,
  string hooks like `chat.message`) vs. V2 (`@opencode/plugin`,
  `Plugin.define` with domain hooks/transforms). **Decision: build on V2 and
  pin the version** — the catalog/plugin APIs have already broken once in
  this migration.
- **Intercepting and modifying a prompt before the LLM call: supported.**
  V2's `ctx.session.hook("prompt")` intercepts before attachment/skill
  resolution, with a mutable draft; `ctx.session.hook("context")` can modify
  system/messages/tools immediately before model dispatch.
- **Parking/blocking a prompt: no first-class primitive.** Hooks are awaited,
  so awaiting an external (Jev) decision inside a hook delays the turn —
  that covers routing/pruning decisions. But there is no typed prompt
  rejection API, so the continuity **ask-the-user** pause must be
  implemented carefully (transform/hold pattern) and proven in the spike
  below. The only real allow/ask/deny decision API is for *permissions*.
- **Tool-catalog control: supported.** Per-agent permissions, per-session
  `ctx.session.update({permissions})`, global `ctx.tool.transform`
  (add/update/remove), and per-call tool snapshots via the context hook —
  the documented example literally deletes a tool before dispatch.
- **Per-agent model pinning + programmatic sessions: supported, with
  limits.** Agents pin `provider/model#variant`; sessions can be
  created/prompted/switched programmatically. Limits that matter: V2
  subagents always run in the background (our chains must not assume a
  synchronous subagent return), and per-request model resolution is
  same-provider only.
- **Prompt caching: transforms are supported; cache guarantees are not
  OpenCode's.** OpenCode records `tokens.cache.{read,write}` per message,
  but the invalidation rules come from Anthropic: tools → system → messages
  prefix hierarchy, and modifying tool definitions invalidates the whole
  cache. This *confirms* step 6's design (lock catalogs per phase).
- **Custom tools/commands/shell/git: supported.** Including first-class
  `ctx.vcs.diff()`. Caveats: command shell blocks run outside the agent
  permission flow, and **Playwright does not run natively in Bun** — the
  visual-capture step will need a spawned Node sidecar (precedent exists in
  the OpenCode repo).
- **Jev: publicly documented API.** TypeSafe's "System One" decision model:
  `POST api.typesafe.ai/v1/systemone` with a key from console.typesafe.ai,
  JS/TS SDK `@typesafe-ai/sdk`. Primitives map cleanly onto our uses:
  Choice (routing, pruning bundles, continuity), Score (plan quality gate),
  Noul (probability checks), Box (backlog visual triage). Context caps:
  64k/request, 32k/question — our feature packets must stay well under
  that. Pin a versioned model ID (jev-1.14.0 / jev-1.13.0) rather than the
  `jev-latest` alias if thresholds are tuned against it. Bonus: OpenCode V2
  docs themselves show an *experimental* `generate.decisions` call using
  Jev — promising, but experimental means we build against the direct API.
  (Pricing is officially documented; per the user, Dec 7, it is not a
  concern for this project and is not tracked here.)

**Step 0 — hands-on feasibility spike (before step 1).** The research says
the pieces exist; the spike proves them together in one afternoon-sized
prototype: a V2 plugin that (a) intercepts a prompt and awaits a real Jev
Choice call before dispatch, (b) implements the ask-the-user hold for an
ambiguous prompt, (c) deletes a tool via the context hook and confirms the
catalog snapshot changed, (d) pins two agents to two models and runs a
scout → executor handoff, and (e) records cache read/write tokens for a
locked vs. changed catalog. *Done when:* all five are demonstrated in a
throwaway branch, or the failing ones have a documented workaround that the
plan is updated to reflect.

## Build steps, in order

### 1. Verify script — make the facts self-checking

A script that queries the OpenRouter model API, confirms every slug referenced
in `config/` exists, and pulls current pricing. Run it in CI on a schedule so
slug/price drift surfaces as an issue instead of a broken session. Date-stamp
doc 01 and generate its price table from this check.

*Done when:* the script passes against the live catalog, every slug in
`config/` is confirmed (or corrected), the family table in step 3 has no
provisional entries left, and pricing in the docs traces to the script output.

### 2. Routing plugin — rules first, Jev behind a confidence threshold

The plugin skeleton: deterministic rules for the obvious cases, the Jev call
for ambiguous ones, orchestrator fallback on error or low confidence.

**Jev-almost-everywhere, adopted Dec 7, 2026.** Jev is cheap enough
(~2.5¢/1,000 calls) and its ~140 ms latency is acceptable (prompts routinely
take minutes to execute), so cost and latency are *not* reasons to ration Jev
calls. The design therefore is:

- **Explicit intent is never consulted on.** `@agent` mentions and explicit
  visual flags stay rules-only — that is intent the user stated, and no model
  gets a vote on it.
- **Everything else gets a Jev call**, including prompts the rules could have
  decided.
- **Shadow mode first.** Where a rule and Jev disagree, the rule wins and the
  disagreement is logged. Promotion out of shadow mode — Jev's answer actually
  routing the prompt — happens only when the logs show a measured agreement /
  accuracy rate on real prompts. That makes "Jev on every call" a data
  decision, not a bet.
- **Circuit breaker.** A Jev timeout or error degrades to rules / LLM
  orchestrator; a second failure disables Jev for the rest of the session.
  Jev being down must never make OpenCode unusable.
- **Cache discipline governs all of it** — see step 6. A Jev decision may be
  *made* on any call, but it may only be *applied* at a clean boundary.
- **The fallback orchestrator is not routed by us.** When it runs, it runs on
  the model the user has already selected in their OpenCode/OpenRouter
  configuration — we neither pin nor route a model for it.

*Done when:* `@agent` mentions and explicit visual flags route with zero Jev
calls; all other prompts produce a logged Jev routing decision (shadow mode);
ambiguous prompts route via Jev; a Jev timeout/error demonstrably falls back
to the LLM orchestrator; route proposals show chain, tier, pinned model, and
visual-loop state before heavy spend.

#### Session continuity — continuation vs. new task (critical)

Routing is per *task*, but a session outlives a task. Getting this decision
wrong in either direction is expensive: treating a follow-up as a new task
re-runs scout/planner and torches the cache; treating a new task as a
follow-up drags an unrelated context into the wrong agent on the wrong model.
This is therefore a first-class decision in the plugin, made **before**
routing, with its own spec.

**Session state the plugin maintains** (per OpenCode session):

- `active_task`: id, route chain, status (`in-progress` / `awaiting-user` /
  `reported`), and the brief that created it
- current phase + agent, and that phase's pinned model
- the locked tool bundle and a hash of the serialized catalog (the cache
  prefix identity)
- `files_in_play`: files read or edited by the active task, plus symbols named
- open loops: verification failing, visual review pending, a question the
  agent asked the user

**Decision order:**

1. **Explicit user signals win, always.** "New task", "different thing",
   "same task, but…", an `@agent` mention for a different agent, `/compact`,
   or starting a new session. No detector overrides the user.
2. **Strong deterministic signals decide in code** (Jev shadow-logged):
   - *Continuation:* the prompt answers a question the agent asked (incl.
     bare approvals — "yes", "go ahead"); it references the active task's
     output with no new target ("that", "it", "there", corrections and
     feedback on the last result); every file/symbol it names is in
     `files_in_play`; follow-up verbs (also, tweak, undo, revert, retry,
     again, instead) with no new goal object; it arrives while an open loop
     exists (failing verification, pending visual review) and speaks to it.
   - *New task:* the previous task's status is `reported` **and** the prompt
     names a target outside `files_in_play` with a new goal; or it names no
     file in play and a goal object unrelated to the active brief.
3. **No strong signal → Jev continuity call.** This is a variant of the
   routing call, not a fifth Jev use: Jev still never sees the transcript.
   The plugin sends a *feature packet* built by code — the new prompt, the
   active task's brief (not its transcript), `files_in_play`, task status,
   and open loops — with a closed option set: `continue-same-phase`,
   `continue-next-phase`, `new-task`.
4. **Ambiguous → ask the user (decided Dec 7, 2026).** There is no silent
   default. If no strong signal fired and Jev is low-confidence, timed out,
   or down, the plugin pauses before routing and asks — one line, one tap:
   it names the active task, shows Jev's lean with its probabilities if it
   has one, and offers **Continue** / **New task**. The state-dependent lean
   survives as the *suggested* answer, not a decision: an open task suggests
   Continue (a wrong re-route pays a full cache rebuild and a redundant
   scout pass); a `reported` task suggests New task (a wrong continue
   pollutes a finished context). Until the user answers, the prompt is
   parked as `awaiting-user` and no model tokens are spent on it. The answer
   is an explicit user signal — the strongest kind — and is logged as a
   tuning case. This is the one deliberate exception to the "no approval
   pause" rule: it fires only on genuine continuity ambiguity, which the
   shadow-mode logs will let us count and drive down over time.

**What each outcome does:**

- **Continue, same phase:** same agent, same pinned model, same locked
  catalog, byte-identical prefix. No re-route, no re-prune, no new proposal
  (a one-line "continuing: executor · Sonnet · catalog locked" note only).
- **Continue, next phase:** the chain's planned progression (scout →
  planner → executor). This is a clean boundary: new phase = new agent
  session, its own locked catalog and pinned model, brief/spec carries over.
- **New task:** the active task is closed in the log. Full routing (rules +
  Jev) runs. A new task does **not** automatically mean a new model — if it
  routes to the same agent/tier with the same bundle, the prefix cache is
  still valid and is reused; the proposal notes when a model/catalog change
  *will* cost a rebuild. For an unrelated new task in a long session, the
  proposal may recommend `/compact` or a fresh session to keep the context
  clean — a recommendation, never automatic.

**Worked pairs:**

- "add a dark-mode toggle to the settings page" → …task runs… →
  **"make the toggle remember the choice"** → *continue, same phase*
  (target in play, no new goal object).
- …same task… → **"now spec out the billing page redesign"** → *new task*
  (new target outside files in play, new goal; routes fresh, designer chain).
- …task reported… → **"the toggle label wraps on mobile, fix that"** →
  *continue* by explicit reference to the finished task's output — it reopens
  as a linked follow-up on the same agent/model rather than a cold re-route.
- **"yes"** after the agent asked "apply the migration?" → *continue*
  (answer to an open question beats every other signal).

**Logging & measurement.** Every continuity decision is logged with its
signals (which deterministic rule fired, or the Jev feature packet +
probabilities) alongside the session's cache tokens, so a misclassification
can be traced to the signal that caused it and the checklist tuned from real
cases — same shadow-mode discipline as routing.

*Continuity done when:* the worked pairs above classify as specified; a
continuation turn's prefix hash is identical to the previous turn's; and a
misclassified prompt can be corrected by the user ("new task" / "same task")
with the correction logged as a tuning case.

One more continuity rule (Dec 7, 2026): **uncertainty about the session state
itself counts as ambiguity.** If the plugin cannot tell whether the active
task finished (agent ended without a report, status looks stale, session was
resumed after a crash), it does not guess from the stale state — it asks the
user, exactly as in item 4 of the decision order above.

#### Rules checklist — what "obvious" means, in code

The fast-path is a checklist, not a vibe. A prompt qualifies for a rule-based
route only if **every** required check passes and **no** veto fires. Anything
else goes to Jev (routing, shadow-logged where a rule also fired).

**Route A — obvious small edit → executor directly.** All required:

1. **Concrete target.** A file path, a backticked symbol, or the active
   file/selection in the editor. No target, no fast-path.
2. **Verb in the lexicon.** A closed list, versioned in config: `rename`,
   `change … to …`, `remove`, `delete` (line/block only — see vetoes),
   `add` (import / line / parameter / field), `fix typo`, `bump`, `update`
   (version / value), `move` (within one file), `replace … with …`.
3. **Single action.** One verb, one target, one clause. A second action
   joined by "and / then / also" fails the check.
4. **Values supplied.** Where the edit needs a new name/value, the prompt
   contains it ("to `fetchUser`", "to 3001"). "Rename it to something
   better" fails — that needs judgment.
5. **Scope within the ceiling** (checked against the target, not guessed):
   one file, no file creation or deletion, expected diff ≤ ~20 lines, and —
   for a symbol rename — ≤ 5 references across the codebase (the plugin
   counts; above that it's a refactor, not an edit).

*Vetoes for Route A (any one kills it):* question form; uncertainty words
(maybe, probably, I think, not sure); architecture/design words (refactor,
redesign, rethink, approach, pattern, extract, introduce); scope words (all,
everywhere, across, every); targets in sensitive files (`package.json`,
lockfiles, `.env*`, CI config, auth/security code) — those always route via
Jev at minimum; a bug described without a concrete target ("fix the login
bug").

**Route B — pure question → scout only.** All required: question form
(interrogative or an explicit "show me / where is / what does" phrasing);
no edit verb from the lexicon; no follow-up action clause ("…and then fix
it" fails). *Veto:* a diagnostic question that implies a fix ("why does
login fail?") — that is ambiguous by design and goes to Jev.

**Explicit routes (checked before A/B):** `@agent` mention → that agent;
explicit visual flag → locks the visual-loop setting (flag only; the rest of
the prompt still routes normally).

**Tuning.** Every checklist decision is logged with the checks that passed
and any veto that fired, alongside Jev's shadow answer. A rule that
disagrees with Jev *and* with the user's later correction twice in the logs
gets reviewed — the lexicon and ceilings are config, changed deliberately,
never learned automatically.

*Checklist done when:* a fixture set of example prompts (the worked examples
in this plan plus the user's real corrections from the logs) classifies
exactly as specced, and the sensitive-file veto demonstrably routes a
`package.json` edit through Jev.

### 3. Model tiers — user-pinned, never price-sorted

Work is organized into three capability tiers — **small, medium, large** — and
every family offers a model at each size. Each tier is pinned to one *active*
model in config, with a *pool* of comparable models it can be swapped through
at any time.

**Family proposals** (slugs provisional until the verify script, step 1,
confirms them against the live catalog):

| Family | Small (scout) | Medium (workhorse) | Large (frontier) |
| :--- | :--- | :--- | :--- |
| Claude | Haiku 5.5 | Sonnet 5.5 | Opus 5.5 |
| OpenAI | GPT-6 Luna | GPT-6.1/6.2 Sol | GPT-6.2 |
| Google | *(flash-class, to confirm)* | Gemini 4 Hydrogen | Gemini 4 Neon |
| DeepSeek / open | DeepSeek V4.1 Flash | open-model pool | — |

**Starting pins — "Best of Breed" (chosen Dec 6, 2026):**

- **Scout: DeepSeek V4.1 Flash** (pool: Haiku 5.5, GPT-6 Luna). Scouting is
  mechanical — grep, read, summarize — so the near-free model takes it, and
  brief quality gets checked downstream. Haiku is the fallback if Flash's
  briefs come back sloppy. **DeepSeek is only the default:** the scout tier
  is user-pinned exactly like every other tier — nothing in the code
  hardcodes it, and swapping the scout to any comparable model in its pool
  (e.g. Haiku, for code the user would rather keep with another provider)
  is the same one-line config change as any other tier.
- **Workhorse: Claude Sonnet 5.5** (pool: GPT-6.1/6.2 Sol, Gemini 4 Hydrogen).
  This tier carries ~70% of token volume, so it gets the best coding judgment
  per dollar — and it's the tier worth cycling through its pool over real tasks
  to compare cost and feel.
- **Frontier: Claude Opus 5.5** (pool: Gemini 4 Neon, GPT-6.2). Planning and
  design stay on Opus, where taste lives. Neon is the alternate for second
  opinions and very-large-context planning passes.

**Mix and match (a requirement, not an afterthought):**

- Each tier in config is `{ active: <slug>, pool: [<comparable slugs>] }`.
  Cycling a tier to another model in its pool is a one-line change to `active`.
- Pools hold only *comparable* models (same capability class), so a swap never
  silently changes what a tier can do.
- The router (rules + Jev) chooses the **tier**, never the model. Which model
  fills a tier is the user's call, changed only by editing config —
  deliberately, never automatically, never by price.
- Swaps take effect at a clean boundary (new session or post-`/compact`), per
  the cache rules in step 6 — cycling mid-session would torch the prompt cache.
- No `openrouter/auto`, no cross-model price sorting. OpenRouter provider
  settings may prefer a provider *for the pinned model* (e.g. by latency or
  reliability), but the model itself is never substituted for a cheaper one.

*Done when:* config expresses all three tiers as `{active, pool}` with the
Best of Breed pins, and a pool swap is a one-line config edit that takes effect
on the next session.

### 4. Jev in the initial build — three uses beyond routing

Guardrails for every Jev use: closed option sets only, confidence thresholds
with a safe default (the continuity call excepted — it asks the user, per the
session-continuity spec in step 2), code makes the final call, and every
decision gets logged alongside the executor's cost line — so we can measure
whether Jev's calls actually pay.

**a. Tool-catalog pruning.** Coding harnesses resend every tool schema on
every call. Jev sends only the tools a turn needs (precedent: SuperQode's
OpenCode eval, 10 → 6 tools, ~64% average catalogue reduction, 100%
required-tool recall). Protected core tools are always included, and any
doubt means the full catalog. **The selection is made once per phase and
locked for that agent's session** — never re-picked per turn (see step 6,
cache discipline).

**b. Plan quality gate.** Jev scores the planner's/designer's spec for
completeness (files named, types pinned, verification steps present) before
the executor burns tokens on it; a low score sends it back with the gaps
listed.

**c. Verification triage.** Given the diff's shape, Jev chooses: targeted
tests, full suite, or tests + type-check + lint. Spend verification tokens
where the risk is; default to the fuller check on any doubt.

*Done when:* all three are live behind their confidence thresholds, every Jev
decision is in the log with its probabilities, and a Jev outage degrades all
three to their safe defaults (full catalog / gate passes with a note / full
verification).

**Loop guard — no loop spins silently (decided Dec 7, 2026).** Every loop in
the system carries a per-task counter: plan-gate revisions, visual-loop
iterations, and executor retries under the two-failure rule. When a loop
reaches its cap (default **3 rounds**, configurable per loop), it stops and
asks the user, in so many words: *"I have looped 3 times on [the plan gate /
the visual loop / this fix] without converging — continue or stop?"*
Continuing grants another capped block of rounds; stopping ends the task
with a report of where it got stuck. No loop ever auto-extends past its cap,
and every cap-hit and the user's answer are logged — a loop that regularly
hits its cap is a design smell to fix, not a cap to raise quietly.

### 5. Visual capture & loop — evidence for the user first (revised Dec 7, 2026)

The primary purpose of the visual step is **evidence for the user**: after a
UI change, the executor starts the dev server and captures screenshots (and,
for a flow, a short video recording), which are attached to the task report
for the user to verify themselves. The designer iterating on those captures
(the "loop" proper) is an optional second step, not the default behavior —
because the user will often be running the changes in their own local
environment anyway and doesn't need the system to look on their behalf.

- **Detection is smart, not automatic.** The plugin decides whether a task is
  even visual: UI/component/style files in play, a dev server exists, the
  change alters something renderable. CLI/library/config changes are not
  visual, and the route proposal says "visual capture: not applicable"
  rather than silently skipping it.
- **Ask first, usually.** When a task *is* visual, the route proposal asks
  whether to run visual capture at all — and separately whether to add the
  designer review loop — unless an explicit flag already settled it. The
  proposal shows the recommendation (visual tasks default to suggesting
  capture; the designer loop is suggested only for designer routes).
- **Explicit instruction wins.** "With visuals" / "no visuals" (or an
  equivalent flag) forces capture on or off; "have the designer check it"
  turns on the review loop. Jev may recommend, never override.
- **Designer loop, when approved:** designer (frontier) reviews the captures
  and sends tweaks back to the executor — under the loop guard (step 4):
  capped rounds, then it stops and asks.
- **Implementation note:** capture runs through a spawned Node sidecar —
  Playwright does not run natively in Bun (see Feasibility, above).

*Done when:* a visual task's report carries screenshots (or a flow video)
for the user to verify; a non-visual task's proposal says capture is not
applicable; an explicit "no visuals" demonstrably skips capture; and the
designer loop only ever runs when the user approved it for that task.

### 6. Cache discipline — Jev everywhere, cache-safe

**The problem.** Tool definitions and the system prompt form the cached
prompt prefix. Change either one mid-session — a different tool catalog, a
different model — and the cache invalidates: the next call re-pays full price
for the whole prefix. A fluttering tool selection would cost more in cache
misses than pruning ever saves. So Jev may *decide* often, but the system may
only *change* rarely. The rules:

1. **Decide once per phase, then lock.** The tool catalog for an agent is
   chosen when that agent's phase starts (scout / planner / designer /
   executor) and is frozen for the life of that agent session. Jev is not
   re-asked per turn, and its answer is not re-applied per turn.
2. **Change only at clean boundaries.** New session, phase change,
   post-`/compact`, or an explicit tier/model swap. Those are the moments the
   cache is being rebuilt anyway, so a new catalog or model costs nothing extra.
3. **Prune in coarse bundles, not individual tools.** Jev chooses from a small
   set of tool *bundles* (e.g. files+search, shell, web, delegation) rather
   than arbitrary per-tool subsets. Fewer distinct combinations means the same
   prefix recurs across sessions — and recurs is what makes a cache hit.
4. **Deterministic serialization.** The catalog is emitted in a canonical
   order with identical formatting every time. No timestamps, no random
   ordering, no whitespace drift — byte-identical prefixes are what get cached.
5. **Cache the decisions themselves.** Jev's routing/pruning answers are
   stored per session (and keyed by agent + route for reuse), so repeat turns
   reuse the prior decision instead of re-rolling it.
6. **A missing tool does not trigger a mid-session swap.** If an agent hits a
   step its locked catalog can't do, it finishes or fails the turn, logs the
   miss, and the catalog is widened at the *next boundary* — or, if the task
   truly can't continue, the phase restarts once with the full catalog,
   accepting a single deliberate cache rebuild rather than repeated flutter.
7. **Sticky models, same rule.** A tier's pinned model does not change inside
   a phase (pool swaps land at boundaries, per step 3), and briefs — not
   transcripts — cross phase boundaries, so each phase's prefix stays small
   and stable.
8. **Measure it.** The executor's report logs cache read/write tokens per
   phase from the provider usage data. If the cache hit rate drops after a
   change, that change is suspect by default. Pruning is only a win when
   *pruning savings − extra cache writes* is positive.

Also from the v0 cleanup: drop the "don't pause" rule (it optimized the
user's thinking time for a 5-minute cache TTL), and prefer the longer
Anthropic cache TTL where OpenRouter offers it.

*Done when:* the docs/config reflect the new rules, the "don't pause" advice
is gone everywhere it appeared, a mid-session turn provably reuses the locked
catalog (same prefix hash across turns), and cache tokens appear in the
executor's report.

## Working method

- Changes land on branches and ship as PRs; nothing goes straight to `main`.
- First build step is the verify script (step 1 above).
- Docs get date-stamps; any number in a doc must trace to the verify script or
  a named source.
- Success is judged on general cost over time, from OpenRouter's usage data —
  no per-PR metric.
