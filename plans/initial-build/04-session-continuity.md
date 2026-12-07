# 04 — Session continuity: continuation vs. new task (critical)

**Depends on:** 03. **Status: build step.**

Routing is per *task*, but a session outlives a task. Getting this decision
wrong in either direction is expensive: treating a follow-up as a new task
re-runs scout/planner and torches the cache; treating a new task as a
follow-up drags an unrelated context into the wrong agent on the wrong
model. This decision is made **before** routing, with its own spec.

## Session state the plugin maintains (per OpenCode session)

- `active_task`: id, route chain, status (`in-progress` / `awaiting-user` /
  `reported`), and the brief that created it
- current phase + agent, and that phase's pinned model
- the locked tool bundle and a hash of the serialized catalog (the cache
  prefix identity)
- `files_in_play`: files read or edited by the active task, plus symbols named
- open loops: verification failing, visual review pending, a question the
  agent asked the user

## Decision order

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
3. **No strong signal → Jev continuity call.** A variant of the routing
   call, not a fifth Jev use: Jev still never sees the transcript. The
   plugin sends a *feature packet* built by code — the new prompt, the
   active task's brief (not its transcript), `files_in_play`, task status,
   and open loops — with a closed option set: `continue-same-phase`,
   `continue-next-phase`, `new-task`. The packet is a minimized summary
   (truncated text + structured signals, per subtask 05), and the
   continuity question rides in the same Jev call as routing — it is not
   a separate round trip.
4. **Ambiguous → ask the user (decided Dec 7, 2026).** There is no silent
   default. If no strong signal fired and Jev is low-confidence, timed out,
   or down, the plugin pauses before routing and asks — one line, one tap:
   it names the active task, shows Jev's lean with its probabilities if it
   has one, and offers **Continue** / **New task**. The state-dependent
   lean survives as the *suggested* answer, not a decision: an open task
   suggests Continue (a wrong re-route pays a full cache rebuild and a
   redundant scout pass); a `reported` task suggests New task (a wrong
   continue pollutes a finished context). Until the user answers, the
   prompt is parked as `awaiting-user` and no model tokens are spent on
   it. The answer is an explicit user signal — the strongest kind — and is
   logged as a tuning case. This is the one deliberate exception to the
   "no approval pause" rule: it fires only on genuine continuity ambiguity,
   which the shadow-mode logs will let us count and drive down over time.
5. **State uncertainty counts as ambiguity.** If the plugin cannot tell
   whether the active task finished (agent ended without a report, status
   looks stale, session resumed after a crash), it does not guess from the
   stale state — it asks, exactly as in item 4 above.

## What each outcome does

- **Continue, same phase:** same agent, same pinned model, same locked
  catalog, byte-identical prefix. No re-route, no re-prune, no new proposal
  (a one-line "continuing: executor · Sonnet · catalog locked" note only).
- **Continue, next phase:** the chain's planned progression (scout →
  planner → executor). A clean boundary: new phase = new agent session,
  its own locked catalog and pinned model, brief/spec carries over.
- **New task:** the active task is closed in the log. Full routing (03/05)
  runs. A new task does **not** automatically mean a new model — if it
  routes to the same agent/tier with the same bundle, the prefix cache is
  still valid and is reused; the proposal notes when a model/catalog change
  *will* cost a rebuild. For an unrelated new task in a long session, the
  proposal may recommend `/compact` or a fresh session — a recommendation,
  never automatic.

## Worked pairs

- "add a dark-mode toggle to the settings page" → …task runs… →
  **"make the toggle remember the choice"** → *continue, same phase*.
- …same task… → **"now spec out the billing page redesign"** → *new task*.
- …task reported… → **"the toggle label wraps on mobile, fix that"** →
  *continue* by explicit reference to the finished task's output — reopens
  as a linked follow-up on the same agent/model.
- **"yes"** after the agent asked "apply the migration?" → *continue*.

## Logging & measurement

Every continuity decision is logged with its signals (which deterministic
rule fired, or the Jev feature packet + probabilities) alongside the
session's cache tokens, so a misclassification can be traced to the signal
that caused it and the checklist tuned from real cases.

## Test / done when

- A fixture set of (session state + follow-up prompt) pairs classifies
  exactly as specced, including the ask-the-user cases.
- A continuation turn's prefix hash is identical to the previous turn's.
- A misclassified prompt can be corrected by the user ("new task" / "same
  task") with the correction logged as a tuning case.

## Completion record (Dec 7, 2026)

- **Done.** `plugin/core/session.ts` (session state, deterministic
  continuity signals in the spec's decision order) +
  `plugin/core/turn.ts` (continuity runs before routing; outcomes:
  explicit / rule / Jev / asked / lean).
- **Tests:** the four worked pairs classify exactly as specced, plus
  explicit-signal, open-loop, bare-approval, and suggestion-lean cases
  (session.test.ts); turn-level tests prove a rule continuation
  short-circuits routing with the catalog hash untouched, and that
  low-confidence or failed Jev continuity asks the user.
- **Live (pinned 2.4.5, Dec 7, 2026):** turn 1 "rename `getUser`…"
  began a task on Sonnet 5.5; turn 2 "also rename `getOrder`… there"
  → continue-same-phase by rule (Jev's continuity answer agreed,
  p=0.65), logged "continuing: executor · Sonnet · catalog locked",
  answered on Sonnet; turn 3 "now spec out the billing page redesign"
  → new-task by rule (Jev agreed, p=1.0) and re-routed to frontier.
- Known simplification: `files_in_play` is seeded from files named in
  prompts/briefs; tool-event tracking (reads/edits) lands with the
  usage/event wiring in later subtasks. The catalog hash is a
  route-level placeholder until subtask 11 measures real prefixes.
