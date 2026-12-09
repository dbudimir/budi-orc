# budi-orc — Plan of Action

**budi-orc** (budi orchestrator) is a multi-model coding setup on **OpenCode + OpenRouter**:
cheap models do the legwork, frontier models do the thinking, a workhorse model does the building.
The goal is token efficiency on a **$200 metered budget** (separate from any flat-rate plan)
*without* giving up the ability to make good stuff.

Status: **planning round — split Dec 7, 2026.** The detailed build plan now lives in
[`plans/`](plans/README.md):

- **[plans/initial-build.md](plans/initial-build.md) — the focus.** The first build,
  in order, with acceptance criteria.
- **[plans/backlog.md](plans/backlog.md) — enhancements.** Everything deliberately
  deferred, plus the rejected list so closed ideas stay closed.

This file keeps the project overview, the critique of v0, the decisions log, and the
"configure, don't build" list.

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
   cost per task. Without that, "savings" are vibes. (Resolved in the cleanup below:
   cost data comes from OpenRouter itself — see "Configure, don't build.")
5. **Cache advice fights human workflow.** "Batch follow-ups, avoid pauses" optimizes the
   user's thinking time for a 5-minute cache TTL. Stickiness within a phase and switching at
   clean boundaries are the good rules; the pause rule goes.
6. **What v0 gets right** (keep): read-only scout/planner/designer with gated edits;
   the executor's two-failure escalation rule; briefs instead of transcripts at handoffs;
   frontier plans, cheaper execution — never the reverse.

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

## Decisions log

### Dec 6, 2026

1. **Routing:** rules + Jev; LLM orchestrator as fallback. Gateway auto-routing
   rejected — model choice stays with the user.
2. **Budget:** OpenRouter credits, $200/month, monthly cap only — no daily cap;
   credits roll over. Cap enforced by OpenRouter's per-key limit.
3. **Designer:** stays on the frontier model. The visual loop is user-controlled
   per task.
4. **Repo visibility:** public — nothing sensitive in the kit, and it keeps the
   CLI-Hub publishing path open.
5. **Success metric:** no per-PR metric. Success is judged on general cost over time,
   from OpenRouter's usage data.
6. **Model selection:** families are pinned per tier by the user. Cheapest is
   an input, never the objective; nothing auto-substitutes a cheaper model.
7. **Starting loadout:** "Best of Breed" — DeepSeek V4.1 Flash scouts, Sonnet 5.5
   executes, Opus 5.5 plans/designs, Neon in the frontier pool.

### Dec 7, 2026

8. **Plan split:** the plan is split into `plans/initial-build.md` (the focus) and
   `plans/backlog.md` (enhancements). This file keeps overview, critique, and decisions.
9. **Jev first build:** routing (core) plus tool-catalog pruning, plan quality gate,
   and verification triage. The other six Jev candidates — escalation calls, tier
   selection inside a role, compaction timing, parallel fan-out, budget pacing, and
   visual-loop triage — go to the backlog.
10. **Jev-almost-everywhere + cache discipline:** Jev's cost (~2.5¢/1,000 calls)
    and latency (~140 ms) are non-issues (decided Dec 7, 2026 — the user is fine
    waiting seconds on prompts that take minutes), so every non-explicit prompt
    gets a Jev call, starting in shadow mode (rules win disagreements, all
    logged) until measured accuracy earns promotion. Explicit `@agent` mentions
    and visual flags are never consulted on. The hard constraint is the prompt
    cache: Jev may decide on any call, but decisions are only *applied* at clean
    boundaries — tool catalogs are chosen per phase and locked for the session,
    in coarse bundles, serialized deterministically (initial-build subtask 11).
11. **Session continuity is a first-class plugin decision** (Dec 7, 2026),
    made before routing: the plugin tracks the active task (route, phase,
    pinned model, locked catalog hash, files in play, open loops, status).
    Explicit user signals win; strong deterministic signals decide in code;
    otherwise a Jev continuity call decides from a code-built feature packet
    (the active task's brief, never the transcript) over
    continue-same-phase / continue-next-phase / new-task. A
    continuation changes nothing — same agent, model, and catalog. Full spec
    in initial-build subtask 04.
12. **Continuity ambiguity asks the user** (Dec 7, 2026, superseding the
    state-dependent silent defaults proposed in decision 11's spec): when no
    strong signal fires and the Jev continuity call is low-confidence or
    unavailable, the plugin pauses and asks — Continue or New task — with the
    state-dependent lean (open task → Continue, reported task → New task)
    shown only as the suggested answer. The prompt parks as `awaiting-user`
    with no model tokens spent until the user answers; the answer is logged
    as a tuning case.
13. **Critical-review dispositions** (Dec 7, 2026): a web feasibility pass on
    OpenCode + Jev was run (findings and a hands-on spike (subtask 00) are in
    initial-build.md — build on the V2 plugin API, pinned; Jev pricing is
    documented and explicitly not a concern). Into the initial build: a loop
    guard (every loop is capped, default 3 rounds, then stops and asks the
    user "looped X times — continue or stop?"), the rules checklist specced
    in full, visual capture redefined as screenshots/video evidence for the
    user (ask-first; the designer review loop runs only when approved), the
    scout confirmed as user-pinnable like any tier (DeepSeek is only the
    default), the fallback orchestrator noted as running on the user's
    already-selected model, and session-state uncertainty treated as
    ambiguity (→ ask the user). Into the backlog: verification failure path,
    mid-flight steering, shadow-mode eval set + promotion criteria,
    provider-pinning/cross-family cache spike, parked-task resume, and
    prompt-injection via codebase briefs (deep backlog, not a priority).
    A per-task budget ceiling was considered and skipped for now.
14. **Initial build split into subtasks + warnings register** (Dec 7, 2026):
    plans/initial-build.md is now a parent plan (overview, diagram, scope,
    warnings & concerns register W1–W15, subtask index); all detail lives in
    plans/initial-build/ subtask files 00a–13, each independently testable
    with its own "done when." Jev access (00a) is a named prerequisite
    subtask — the user does the signup; the key never enters the repo.
15. **OpenRouter account setup is a prerequisite subtask (00c)** (Dec 7,
    2026): OpenRouter is the primary and only model gateway — every agent's
    pinned model is called through it, with no direct provider integrations.
    Signup/credits/key are a user step, like the Jev signup (00a).
16. **Reference implementations folded in** (Dec 7, 2026): a comparison of
    jev-model-router, pi-model-router, and prismhq/jev-router lives in
    plans/reference-implementations.md, including what was deliberately not
    adopted (cheapest-eligible objectives, the stateless proxy shape).
    Adopted into the initial build: multiple Jev questions in one call
    (05), typed eligibility constraints filtered before Jev (03), the
    fail-open / fail-safe failure vocabulary (05–08), minimized Jev packets
    (04, 05), and a "What data goes where" section in the parent plan.
    Adopted into the backlog: effort as a separate axis, one-turn nudge
    words, a routing inspector/status command, per-project Jev opt-out,
    and switch-cost-aware re-tiering as the reference for the escalation
    and tier-selection items. Subtask progress is tracked in a Status
    column in the parent plan's subtask table — the single source of
    truth for progress.
17. **Jev via OpenRouter is the primary route** (user, Dec 7, 2026): no
    TypeSafe account is needed. Jev is a decision model on OpenRouter —
    verified live Dec 7, 2026 against OpenRouter's own models API
    (`typesafe/jev-1.14`, `typesafe/jev-1.13`, `~typesafe/jev-latest`;
    $0.042/M input, output free, 262k context; visible only with the
    `output_modalities=decisions` catalog filter). Calls go to
    `POST openrouter.ai/api/alpha/decisions` (or `/api/v1/systemone` with
    the TypeSafe SDK pointed at OpenRouter) using the OpenRouter key;
    chat completions refuses the model. Subtask 00a is rewritten for this
    route and now depends on 00c, so exactly one signup and one key
    remain. The direct TypeSafe console route is the documented fallback
    in 00a (its IDs differ: `jev-1.14.0`; its signup is open, but its
    Turnstile rejected this project's automated browser on Dec 7, 2026).
    W14 in the parent plan is resolved accordingly.
18. **Dual-track on the OpenCode plugin API** (user, Dec 7, 2026): the
    define-style "V2" plugin API (`Plugin.define`, `ctx.session.hook`)
    exists only in snapshot/next builds — no stable release carries it
    (verified Dec 7, 2026 against `@opencode-ai/plugin` 1.19.6, whose
    API is the function-style Hooks API). The project still builds
    *toward* V2, because its first-class prompt intercept-and-await and
    ask-user hold are this design's two riskiest needs. Strategy:
    (a) subtask 00's spike runs FIRST against a pinned exact V2 snapshot
    version, testing the riskiest demos (intercept+await, ask-user hold)
    before anything else is built; (b) all plugin logic sits behind a
    thin adapter layer, so our routing/continuity code never touches
    OpenCode's API directly and an API migration is an adapter swap;
    (c) the stable 1.19.6 install + hello-world remains the always-works
    baseline; (d) V2 snapshot upgrades are deliberate, scheduled events,
    never automatic. If the V2 spike passes, the pinned snapshot becomes
    the build target; if it fails, the build proceeds on the 1.19.6
    Hooks API behind the same adapter.
19. **V2 already shipped — spike retargeted; adapter is host-neutral**
    (user, Dec 7, 2026; supersedes decision 18's premise, keeps its
    adapter). Changelog research (Dec 7, 2026) found the V2 plugin API
    is GA, not upcoming: `@opencode/cli` 2.0.0 shipped Sep 11, 2026
    after a ~3-month beta, announced Oct 12, 2026, current release
    2.4.5 (Dec 4, 2026), plugin package `@opencode/plugin` in lockstep.
    All primitives this design needs (session prompt/context hooks,
    tool transform, permission hooks, programmatic sessions) are in
    2.4.5. Therefore: (a) the spike (00) runs demos (a) and (b) FIRST
    against **pinned `@opencode/cli@2.4.5`** — no snapshot build is
    involved; if they pass, 2.4.5 is the build target; (b) the known
    risk is churn, not readiness: 2.x minors have deliberately broken
    the plugin contract (2.1.0, 2.2.0, 2.2.7), so pins are exact and
    minor bumps are deliberate re-test events; (c) the 1.19.6 install
    (package `opencode-ai`, a separate line) remains the fallback
    baseline; (d) the adapter layer (subtask 03) is designed
    **host-neutral** — core logic speaks only host verbs (intercept,
    hold/ask, dispatch-on-model, restrict-tools, report-usage,
    session-events) plus capability flags for verbs a host may not
    support — so the system is not welded to OpenCode; a future
    adapter for another CLI host (Pi, pi.dev, is the named candidate;
    see backlog) is a new adapter, not a rewrite. Only the OpenCode
    adapter is built in the initial build.

## Open questions

1. ~~Which of the Jev candidates make the first build?~~ **Decided Dec 7, 2026**
   (decision 9 above).
2. ~~Family pins: which loadout to start with?~~ **Decided Dec 6, 2026:**
   Best of Breed. Still open: Google's small-tier model name, and pool tweaks once
   the verify script confirms the real slugs — tracked in the backlog.

## Working method

- Changes land on branches and ship as PRs; nothing goes straight to `main`.
- First build after this plan is approved: the verify script
  (plans/initial-build/01-verify-script.md).
- Docs get date-stamps; any number in a doc must trace to the verify script or a
  named source.
20. **Tier configuration UX: slash commands + form picker** (user,
    Dec 7, 2026). Users configure tier pins inside OpenCode, not by
    hand-editing JSON: a `/tier` command shows the three tiers with
    their active models and pools; `/tier <tier>` opens a session form
    (the native form API proven in demo (b)) listing that tier's pool;
    picking one writes `config/models.json` and takes effect next
    session (the boundary rule from 02/11). Only pool members are ever
    offered, so the comparable-only rule is enforced by construction.
    The JSON file remains the storage format; the backlogged
    tier-cycling CLI stays backlogged, and no TUI panel is built.
    Spec lives in subtask 02.
21. **Central local log + persisted session state** (user, Dec 7,
    2026). Shadow-mode data must accumulate in ONE place from day one:
    the plugin log moves from per-project `budi-orc.log` files to a
    central local log (`~/.local/share/budi-orc/budi-orc.log`, still
    plain text, still fully local, project recorded per line) so
    agreement stats span everything the user works on. And session
    state (04's active task, catalog hash, files in play, open loops)
    is persisted to disk alongside it, so a restart resumes with real
    state instead of state-uncertainty asks. Both land in subtask 13.
22. **Shadow review is automated; the user only decides** (user,
    Dec 7, 2026). A scheduled/volume-triggered agent reviews the
    central shadow log, clusters disagreements, judges rule bug vs.
    Jev error vs. unresolvable (gold labels = the user's actual
    corrections; it never invents verdicts), and prepares fixes —
    config diff + fixtures from real cases + a passing suite run.
    During development the proposals arrive as PRs to this repo; in
    the shipped plugin they are local proposals against the user's
    local config in `~/.local/share/budi-orc/` (versioned, reversible).
    Promotions out of shadow mode are NEVER automated. Spec:
    subtask 14. Centralized/cross-user tuning is deep backlog.
23. **One command namespace: `/orc`, form-free** (user, Dec 7, 2026;
    supersedes the /tier UX half of decision 20). Field evidence:
    OpenCode 2.4.5's TUI never rendered the plugin's session forms —
    every continuity/visual ask and every /tier invocation in the
    first local test went unanswered to timeout — and command return
    values are discarded (204, no transcript entry). So: a single
    `/orc` command with plain-argument subcommands (`/orc`,
    `/orc tier <tier> [model]`, model = full slug or unique pool
    substring), answering through synthetic transcript notices, the
    one channel the TUI renders. Pool-only picks and
    applies-to-new-sessions are unchanged. Forms remain the ask
    mechanism for hosts that render them; on this host they degrade
    to suggestion-after-timeout (60s cap, PR #18).
    (Refinement, same evening: notices are queued with
    `resume: false` — an instantly-waking notice made the model
    answer it like a prompt, burying the readout under confirmation
    prose. Queued, the readout lands as its own transcript entry at
    the next wake. Also: the shipped scout pool now includes the
    DeepSeek default, so the shipped active is a pool member and
    switching back works.)
    (Second refinement, Dec 8: queued notices proved unreliable
    in the field — bare /orc "often gave nothing" even after a
    flush prompt. Readouts now wake the session framed as a
    repeat-verbatim instruction; the model's reply is the readout.
    The plugin context offers no toast/UI surface — probed — so
    this is the only instant, system-voiced channel on this host.)
24. **Asks announce; they do not block** (user, Dec 8, 2026;
    refines the ask-on-ambiguity half of the Dec 7 dispositions).
    Field evidence: every blocking ask on OpenCode 2.4.5's TUI is a
    60-second hang — the form never renders — and the timed-out
    default was the system's own suggestion in every logged case.
    Depending on users knowing explicit signal phrases ("with
    visuals") is not realistic either (user, Dec 8). So, in the
    default `askMode: "announce"` (config/rules.json): continuity
    disagreements proceed on the rule's suggestion, visual consent
    follows a confident Jev pick or defaults to skip, and each
    assumption is announced inside the turn it affects, where the
    override phrases are taught at the moment they matter.
    Announced assumptions are logged as assumptions — never as
    gold labels for the shadow review. `askMode: "form"` restores
    blocking asks for hosts whose clients render forms.
25. **Field fixes from the first real session log** (Dec 8, 2026;
    the user's six-prompt ear-shot session, analyzed against lines
    462–520 of his log). (a) Brief-vocabulary glue: briefs are full
    sentences, so their ordinary English is now stopworded (what,
    task, would, like, give, users, …); a continue decided on a
    SINGLE shared content word is marked weak, and a confident Jev
    new-task verdict (≥ 0.7) overturns it — the two prompts that
    stayed glued to a planning task ("…what decisions we made",
    "…moved to a new task") both reach Jev now and break free.
    (b) Phases actuate: approving a plan (a phase-advance phrase
    or a bare approval, planner tasks only) yields
    continue-next-phase; routing assigns the deterministic
    successor (planner → executor, scout → planner) and the entry
    re-pins model + catalog on the SAME task — implementation no
    longer runs on the frontier model. (c) Capture is wired: the
    decision finally has an actuator (sidecar probed at load,
    armed per task, run at turn end against the task's URL), and
    an install without the sidecar degrades capture to skip with
    the reason announced — no empty promises. (d) Task reports
    refresh live each turn ("in progress") and finalize at close.
    (e) The duplicate "jev cost" log line is gone (it made session
    totals look doubled). Known remaining gap: a lookup question
    inside an active task (Jev route: scout, 0.97) still runs on
    the task's model and tools when continuity continues — detour
    routing is a separate design question (cache cost of switching
    away and back), not yet built.
26. **Rebalance rules and Jev** (drafted Dec 8, 2026, after the
    decision-25 field fixes; spec in plans/decision-26-rebalance.md).
    The deterministic layer keeps hard authority only where
    determinism is true — explicit user signals and system
    invariants (tier pins, cache boundaries, phase successors).
    Interpretive decisions (continuity, route, bundle, visual)
    become Jev-primary with graded rule priors: every rule outcome
    carries a strength (overwhelming / strong / weak), and the Jev
    confidence needed to overturn rises with strength. PR #26's
    weak-reference veto is the first instance of the pattern; this
    decision generalizes it. Status: APPROVED Dec 8, 2026 with
    the proposed defaults (strong bar 0.85, continuity first);
    step 1 (continuity strong-tier veto, thresholds in
    rules.json → jevAuthority) implemented in PR #28. Steps 2
    (route flip) and 3 (bundle/visual formalization) pending
    field data from step 1.
27. **Below-bar Jev disagreements are announced, not just logged**
    (Dec 8, 2026, from the S21/scenario-suite findings). When a
    marked rule continue is upheld but Jev leaned new-task at or
    over the announce floor (rules.json → jevAuthority →
    announceFloor, default 0.35 — deliberately below the 0.6
    confidence gate, since the S5 field shape, a Jev plurality
    lean at p=0.44, previously vanished entirely: not overturned,
    not logged, not announced), the upheld decision rides the
    dispatched prompt as a [budi-orc] note naming Jev's lean and
    the "new task" override. Still never a blocking ask
    (decision 24 stands); the note makes the contested call
    visible in the transcript and correctable by reply. The S21
    finding behind it: strong overlap and Jev new-task confidence
    are anticorrelated, so the strong tier's practical function
    is evidence + visibility, with overturns living at the weak
    tier.
28. **Briefs are derived from the user's authored lines**
    (Dec 8, 2026, from the S22 incident-profile finding). A task's
    brief was the opening prompt verbatim, so a paste-first
    prompt (an incident report with a test dump) made the brief
    the dump — and continuity matched on machine boilerplate
    (node, module, typeless, package, json…) instead of the
    user's words. `beginTask` now stores `deriveBrief(prompt)`:
    fenced blocks stripped, the paste body (runs of ≥4 non-prose
    lines, with stack frames and log shapes rejected by form)
    removed, authored prose before and after kept; the full
    prompt still goes to the model untouched, and named files
    are still extracted from the full text (a dump's paths
    genuinely are in play). Prompts without a paste are
    unchanged; an all-paste prompt falls back to its head.
29. **Warn-and-detour: the ratchet** (Dec 8, 2026, the user's
    mechanism pick; MECHANISM REJECTED by decision 30 the same
    day — kept here as the record of what was considered). A manual escalation (an @mention to a
    higher tier, or an explicit model pick) otherwise strands
    every later follow-up on the expensive model — trivial
    questions included — because continuations never re-route
    and a user-selected task is never switched. When a follow-
    up's standalone route is a CHEAPER tier than the current
    task's tier, the plugin announces the switch in the prompt
    note ("switching to Haiku for this question — back to Opus
    for the task after"), dispatches that one turn on the
    cheaper model with that tier's bundle, and the next
    on-task prompt returns to the task's model. Never a
    blocking ask; never detour below the tier the follow-up's
    own work needs (an edit detours to workhorse, not scout).
    Cache shape, from the measured discipline: switches happen
    only at prompt boundaries; the detour turn pays its own
    model's cache write (cheap tier, amortized over the
    lookup's steps); the return reads the escalated model's
    still-warm cache (5-minute TTL) plus a small write for the
    appended exchange. Spec scenarios S24 (@mention path) and
    S25 (explicit-pick path) in plans/decision-scenarios.md;
    A/B profile 4 prices the trap against plain OpenCode.
30. **The ratchet mechanism is rejected; the problem stays
    open** (Dec 8, 2026, the user's call on the A/B profile-4
    evidence). The numbers: treatment avg $0.304 vs the
    stuck-on-Opus control's avg $0.166 (n=2 each) — the
    switching the plugin already does costs ~83% MORE than
    never switching at all, because every switch pays a
    cache-prefix rebuild (~96k cache-write tokens vs the
    control's ~15k warm cache). Warn-and-detour would add
    still more switches to a system already losing money by
    switching; per-prompt detours are the wrong shape for
    the fix, whatever the routing logic. What survives: the
    problem is real — a manual escalation strands trivial
    follow-ups on the frontier model — and it stays open.
    Profile 4 and S24/S25 stay as the standing measurement:
    any future mechanism must beat the stuck-user control's
    cost on this line, not merely route the follow-ups to
    the right tier. S24/S25 accordingly become probes: they
    run and report the served tiers, and trip if the full
    detour pattern ever appears (meaning some change has
    revived per-prompt switching and decision 30 needs
    re-review).
31. **An on/off switch: /orc off, /orc on** (Dec 8, 2026,
    the user's ask — until now the only way to disable orc
    was deleting the install shim). The state persists in
    the central store (settings.json, core/settings.ts) and
    takes effect on the next prompt without a restart. While
    off, the prompt pipeline is a pure pass-through: no
    routing, no Jev call (no Jev spend), no model switch, no
    announced notes, no catalog lock, prompt text not even
    logged — plain OpenCode. /orc commands keep working
    while off (status shows the state; tier picks still
    apply, taking effect when orc is back on). The TUI half
    watches the same file and, while off, renders nothing —
    the footer is exactly OpenCode's default (the user's
    call, over an "orc · off" label). BUDI_ORC_DISABLED=1
    forces off for a process (scripts, CI); /orc on cannot
    override it and the readout says why. Missing or corrupt
    settings default to ON — off is always a deliberate,
    readable choice. Toggling off mid-task leaves the active
    task open in the store; re-enabling resumes continuity
    against it. (The switch-economics proposal drafted
    earlier on Dec 8 under the working number 31 is
    renumbered decision 33; it remains a proposal awaiting
    the user's go.)
32. **Tier picks land at the next task boundary** (Dec 8,
    2026; field-harvest defect, fixed the same evening).
    Before this, a session kept the models snapshot from its
    first prompt for its whole life, so an /orc tier pick
    applied only to brand-new sessions — in the Dec 8 harvest
    a frontier pick (google/gemini-4-neon) was confirmed and
    written, then never served a turn; a new task minutes
    later still routed to Opus. Now the snapshot refreshes
    when a turn begins a new task (modelsForTurn in
    core/tiers.ts): continuations and phase advances keep
    the snapshot the task started with — cache discipline
    governs mid-task churn, and a new task pays a fresh
    context build anyway. The confirmation wording follows
    the behavior ("applies from your next task"). Companion
    fix from the same harvest: cost lines name the serving
    model (the step-ended event's model when the host
    reports it, else the active task's), ending the inferred
    attribution the harvest analysis had to settle for.
    Regression: S26 in plans/decision-scenarios.md
    (specified; the runner cannot invoke /orc commands yet).
    (The switch-economics proposal drafted Dec 8 under the
    working number 31, then 32, is renumbered decision 33;
    it remains a proposal awaiting the user's go.)

