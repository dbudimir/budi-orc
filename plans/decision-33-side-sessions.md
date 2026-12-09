# Decision 33 (proposal, refined Dec 8, 2026): side sessions for standalone prompts, hysteresis for real switches

Supersedes the hysteresis-only draft of the same number
(the hysteresis-only draft, kept in the workspace). Field harvest #1 changed the
picture twice over: it priced a switch from real data, and it showed
the most common reason to switch — a standalone lookup inside a long
session — should never switch at all. The refined proposal has two
mechanisms, one per problem:

1. **Side sessions** (new): standalone prompts are answered by a
   fresh scout sub-session in the background; the main session never
   changes model, and the result enters its context only if the
   user admits it.
2. **Hysteresis** (from the earlier draft, kept): the switches that
   remain — genuine task changes — are priced and dwelled, so the
   session crosses models only when the toll is provably worth it.

## The problem, priced from field data (harvest #1, Dec 8)

- **Context size is a session property.** In the largest harvested
  segment (148 steps), the frontier model's cache-read per step grew
  5k → ~142k median → ~199k as the transcript grew. Any model serving
  a turn in that session inherits the whole history.
- **A switch costs ~40k cache-write tokens.** Prompt caches are
  per-model. At 18 observed transitions, the incoming model's first
  step read ~1.4k tokens and wrote 32k–55k: it must write the history
  into its own cache before reading it cheaply. A return after the
  5-minute TTL lapses pays it again. (The mock line's ~15k rebuild
  understated this: real prefixes run 60–200k.)
- **So an in-session scout detour is the worst shape**: a cheap model
  pays a cold-cache full-history write plus full-history reads to
  answer a question worth a few thousand tokens fresh. The harvested
  counterexample: standalone scout tasks in the same log ran 12 steps
  for $0.014 all-in.
- **The canonical case** (harvest, 22:08 EST): mid-frontier-session,
  "what does command I do in Xcode?" — Jev: scout 0.97, new-task
  0.98. A completely standalone question, answered at big-session
  prices because there was nowhere else for it to go.

## Mechanism 1 — side sessions ("side quests")

**The loop.**

1. **Spot.** A prompt is a side-quest candidate when Jev routes it
   scout + new-task AND it is *standalone*: answerable well by a
   fresh session with project access, without this session's
   history. Standalone is the new judgment — proposed as a fourth
   Jev question (it already judges route and continuity; this is
   adjacent), gated by the same confidence machinery. Explicit
   signals bypass judgment: an `@scout`-style mention or a side
   prefix fires one on demand; references to session state
   (the active task's files, "that function", prior outputs) veto.
2. **Spawn detached.** A new session in the same project on the
   scout tier, seeded with: the question, the active task's
   files-in-play *names* (cheap aim), and the files-search catalog.
   No transcript. The prompt is consumed by the side session — the
   main session does not also answer it (no double-pay), and the
   dispatch announces itself with a `[budi-orc]` note in the main
   session ("fired to a scout side session — answer will arrive as
   a notice"), per the announce pattern of decisions 24/27.
3. **Run in the background.** The main session continues on its
   pinned model, its cache untouched — no switch out, no switch
   back, no TTL roulette. The side session pays its own small
   context at scout rates.
4. **Report — delivery is layered** (refined Dec 8, after the
   user asked where the answer actually appears; the naive
   channel is wrong for this — see below):
   - **Arrival signal:** the result lands in the central store;
     the TUI half already watches that directory, so the footer
     flips to `⬢ orc · side result ready` the moment it completes.
     Free, visible even while the user is idle, touches nothing.
   - **Arrival toast (explored Dec 8 against the pinned 2.4.5
     type definitions — confirmed, not speculative):** the TUI
     context exposes `ui.toast.show({title?, message, variant?,
     duration?, sessionID?})`. The TUI half fires it from the same
     store watcher when a side result completes: message is a
     pointer, never content — "Side result ready" plus the
     question's first few words — variant `success`, duration
     ~5s. The `sessionID` option matters for the multi-session
     case: a toast tied to a session whose family isn't open
     offers to open it, so a result lands in front of the user
     even if they've switched sessions. Rules: one toast per
     completion batch (results landing together collapse into a
     count), never for a result the user is already looking at,
     and only from the TUI half — the server plugin's context has
     no toast surface (probed, Dec 7–8).
   - **Beyond the terminal (opt-in, off by default):** the same
     types define an Attention surface — OS notification plus a
     named sound (the sound list literally includes
     `subagent_done`) with focus-aware skip semantics. For a user
     who fires a side quest and switches apps, that's the channel
     that reaches them. Proposed as a config posture, never the
     default: notification fatigue is a real cost and the skip
     reasons (`attention_disabled`, `blurred`, `focused`) mean
     delivery is best-effort by design.
   - **Delivery posture is config** (`sideQuests.notify`):
     `badge` (footer only) · `toast` (badge + toast; proposed
     default) · `panel` (badge + toast + `ui.panel.open` with the
     digest — the types expose a sanctioned panel-open; it is
     the assertive option for users who want the result in front
     of them, and it stays opt-in because it opens UI).
   - **The digest lives in the sidebar:** the TUI half renders
     the pending result (question, digest of the answer, cost,
     and the label "answered from a fresh context — it did not
     see this session's history") in a sidebar/panel slot from
     the store. Visible and persistent, and — the point — it is
     not a session message, so it costs no context until admitted.
     If the user has the sidebar hidden, the digest is hidden
     with it — a slot claim renders inside its region and does
     not force the region open, and the design treats forcing it
     open as hostile. The footer badge is the guaranteed-visible
     layer; the digest waits in the store (sidebar when opened,
     `/orc side` on demand) for as long as needed.
   - **Full text on demand:** `/orc side` prints the complete
     answer into the transcript via the readout channel, when the
     user asks for it there.
   Why not auto-deliver via the readout (the `/orc` channel)? It
   is a *waking* synthetic: the frontier model must generate the
   repeat (a paid frontier turn per result), and the repeated text
   becomes a transcript message — silently admitting the answer
   into context and voiding the admission gate in step 5. The
   readout stays what it is good at: small, user-invoked output.
5. **Admit — user-gated.** Nothing enters the frontier context
   automatically. `/orc use` (or an equivalent affirmation) prepends
   the digest to the user's next prompt as a visible context block
   — a few hundred tokens at frontier rates, joining the warm
   cache. Ignored results cost the main session exactly nothing.

**Guards.** Child session IDs are registered; the router never
routes, and never spawns from, a child session (no recursion). Step
cap per side session (~12, config). Concurrency cap (~2). `/orc
side` lists running side sessions; `/orc side cancel` stops one.
A side session that fails or times out reports that, briefly,
instead of vanishing.

**Feasibility probes (before the build, in order).**
- Session creation + prompting from the plugin (adapter capability;
  the harness does it over HTTP — the in-plugin client shape needs
  one probe).
- Reading a child session's final assistant message.
- Sidebar/panel slot rendering from the TUI half (footer slots
  are proven by the indicator; `sidebar.content` /
  `session.panel` claims are not yet exercised). Fallback if the
  panel slots render poorly: footer badge + `/orc side` readout
  on demand — the answer waits in the store instead of the
  sidebar; economics unchanged.
- Toast/attention *runtime behavior* (the APIs are confirmed in
  the 2.4.5 types; what needs a live probe is behavior): does
  `ui.toast.show` render when fired from a store-watcher callback
  outside any turn, does the sessionID toast really offer
  navigation when the family isn't open, and do the attention
  skip semantics behave as typed. Probe from the TUI half only.

## Mechanism 2 — hysteresis for the switches that remain

Unchanged from the earlier draft, with field numbers substituted:

1. **Price every switch.** Rebuild cost = current prefix tokens
   (measured from the session's cache-write history; field range
   60–200k, not the mock's 15k) × target model's cache-write rate.
   Switch only if expected saving > **2× rebuild cost**.
2. **Dwell.** After a switch, no further switch for at least two
   prompts — and the harvest adds a wrinkle: a return *inside* the
   5-minute TTL is a cheap cache read, outside it a full rewrite,
   so dwell should also be time-aware (a switch back after the TTL
   is a new switch for pricing purposes, whatever the prompt count).
3. **Reuse Jev's existing signal** (it already leans on these
   follow-ups at 0.84–0.87); no new judge call.

**The draft's open empirical question is answered.** "Is the return
a read or a write?" — both, decided by the TTL: warm return = read,
cold return = ~40k write. The instrumented experiment the draft
called for is unnecessary; the harvest's 18 transitions are the
measurement. This is why dwell + TTL-awareness outrank the price
rule alone.

## What this deliberately does not do

- No per-prompt model detours in the main session (decision 30
  stands; this removes the pressure that created them).
- No automatic injection of side results (the user admits context
  to their expensive session — that gate is the design, not a
  limitation).
- Bookkeeping churn (the incident profile's +33% with no switch)
  is untouched and remains its own follow-up.

## Acceptance

- **Side-quest scenario (new, S27):** a long frontier session; a
  standalone lookup prompt → a side session fires; the main
  session's served model never changes; the notice arrives; total
  cost of the lookup (side session + Jev) beats the same lookup
  dispatched in-session by a wide margin (field reference: ~$0.05/
  step in-session vs $0.014/task standalone).
- **Profile 4 A/B (hysteresis half):** treatment beats the
  stuck-user control's **$0.166 avg** (decision 30's standing bar).
- **Field metric after a week:** side-session cost per answered
  lookup, and the count of in-session model switches per session —
  both should fall against harvest #1's baseline.

## What building it touches

- `plugin/adapters/opencode.ts` — session create/prompt/read as a
  probed capability (canSpawnSideSession), beside canSwitchModel.
- `plugin/core/` — the standalone judgment (Jev packet question 4 +
  gate), a side-session registry in the session store, the digest
  formatter. All pure and unit-tested, per house pattern.
- `plugin/budi-orc.ts` — the dispatch branch (consume + spawn +
  announce), the completion watcher on the existing step-ended
  subscription, `/orc side`, `/orc side cancel`, `/orc use`.
- `config/rules.json` — a `sideQuests` block (enabled, confidence
  gate, step cap, concurrency) and the hysteresis block (margin,
  dwell), both deliberate config, never learned.
- Scenario runner — S27; ab_compare profile 4 re-run.

## Open questions for the user

- **Trigger posture for v1:** announce-and-fire (the house default
  since decision 24), or ask-first until trust is established?
  **RESOLVED Dec 8: announce-and-fire** — the user's pick. The
  spawn is the cheap, reversible step; admission stays gated.
- **Jev question 4** vs a cheaper heuristic for standalone (prompt
  references session state or not)? **RESOLVED Dec 8: Jev question
  4** — the user's call ("a jev question is fine its cheap").
- **`/orc use` vs natural language** ("use that") for admission —
  the command is deterministic; the phrase is nicer. Both?
  **RESOLVED Dec 8: both** — the user's pick. The command is the
  guaranteed path; a narrow prompt-start phrase ("use that", "use
  the side result") is the convenience path, armed only while a
  side result is actually pending.
- **Parallel mode** (main prompt ALSO dispatches while a side
  session researches a sub-question): excluded from v1 — detached
  only. **PARKED Dec 8 at the user's direction** ("don't lose
  track of this but we will follow up") — tracked here as the
  first v2 candidate, to revisit once v1 has field data.
