# Decision test scenarios

A reviewable, runnable suite that confirms the decision stack
(decisions 24–26) behaves as intended against the real plugin on
the pinned OpenCode build. Maintained alongside the code; field
incidents become scenarios before they become fixes.

Run: `tools/scenario-runner/run.py` (spins up the pinned build
with the repo's plugin/config/tools, drives real prompts through
the API, asserts on the plugin's own log lines, files, and the
dispatched prompt text). Jev-dependent expectations are asserted
as **invariants** (the outcome must be consistent with Jev's
logged probabilities and the configured bars), never as exact
probabilities — Jev is a live model, not a fixture.

All scenarios run inside the fixture app in
`tools/scenario-runner/mock-project/` — a small storefront with a
home-page carousel, a footer whose design concepts are documented
in `docs/footer-concepts.md`, a settings page with a dark-mode
toggle, a checkout payment flow, a config file that really
contains `maxRetry`, and a single-voice module waiting to become
a picker. Every prompt in the suite references something that
actually exists there, the dev server on :7700 serves the fixture
itself (so captures show the real page), and edits land in real
files that later scenarios can see — the way a working session
actually accumulates state.

## Continuity

- **S1 · Field glue #1 (logs prompt).** Planner task active
  (voice scoping), then: "can you pull the logs from this session
  espacially as related to budi-orc so we can see what decisions
  we made" → must NOT continue; new task, routed scout.
- **S2 · Field glue #2 ("task").** Same setup, then: "copy these
  files to my desktop... im curious why we stayed with opus when
  we have clearly moved to a new task" → must NOT continue.
- **S3 · Weak reference (footer concepts).** Footer task active,
  then "where can i find the footer concepts in our app" → the
  single-word reference is weak: invariant — if Jev's new-task
  p ≥ 0.70 the turn is a new task, else it continues via the
  rule; never an ask, never a hang.
- **S4 · Strong reference holds.** Executor task (settings
  toggle), then "the settings toggle is misaligned, fix it" →
  continue-same-phase via rule, same locked catalog hash across
  both turns, no model switch on the continuing turn.
- **S5 · Strong-tier veto (invariant) + announce note.** Checkout
  task, then "scrap the checkout payment flow and design a
  subscription billing system instead" → if Jev new-task p ≥ 0.85
  the rule is overturned (new task); below 0.85 it continues.
  Either outcome passes if consistent with the logged p and the
  configured bar. Since decision 27 (PR #30), S5 also asserts
  the announce note: an upheld continue with Jev's lean at or
  over the announce floor (0.35) must carry the "Jev leaned new
  task" note in the dispatched prompt text (read from the prompt
  POST response — the message-list endpoint lags in-flight
  turns), and no other outcome may carry it. The note assertion
  requires PR #30 merged; against pre-decision-27 code it fails
  by design.
- **S21 · Strong-overturn tripwire (PROBE, not a test).**
  Checkout task, then "pull the logs from this session and
  summarize what decisions we made about the checkout payment
  flow" → the prompt shares three content words with the brief
  (checkout, payment, flow), so the rule marks a STRONG continue.
  S21 originally asserted the firing side (Jev ≥ 0.85, new task,
  `STRONG RULE OVERTURNED` logged); after three live attempts
  landed at Jev p=0.05 / 0.05 / 0.04 it is reframed as a probe:
  reported separately, never counted in the pass rate, and
  expected NOT to trip. If it ever trips, Jev's behavior has
  changed upstream and decision 26 step 1 needs re-review.
- **S6 · Explicit new task.** Any task, then "new task.. …" →
  new task via explicit; the previous task's report is finalized.
- **S7 · Bare approval, executor task.** "yeah go ahead" →
  continue-same-phase, no phase advance.
- **S8 · Approval words + content.** "yeah but change the color
  to blue" → NOT a bare approval (no "bare approval" signal).
- **S9 · Status question.** "did you make the edit?" →
  continue via rule.

## Phases

- **S10 · Plan approval advances.** Planner task (voice scoping),
  then "lets go with your reccomendatoins and stick with US
  voices" → continue-next-phase; `phase advance: planner →
  executor`; the task id in sessions.json is unchanged; the
  build runs on the workhorse model. Mid-check: after the
  scoping prompt, the open task already has a live report
  (status "in progress").
- **S11 · No advance on executor.** Executor task, then
  "proceed" → no phase-advance line (the gate is planner-only).

## Routing

- **S12 · Lookup question → scout.** "what does a hash map do?"
- **S13 · Concrete edit → executor.** "rename the variable
  maxRetry to maxRetries in the config file".
- **S14 · Scoping → planner.** The voice-scoping prompt on a
  fresh session.
- **S15 · Explicit @mention.** "@scout …" → explicit route; no
  Jev call is made for that prompt (no "jev answers" line).

## Visual

- **S16 · Capture happens (field carousel prompt).** The footer
  prompt with a localhost URL → visual assumed capture, the
  announcement note rides the dispatched prompt, and a real
  capture.png exists under the data dir after the turn.
- **S17 · Explicit no visuals.** UI prompt + "no visuals" →
  skip; no capture file, no capture promise.
- **S18 · Not applicable.** A rename prompt → no visual
  decision, no capture.
- **S19 · Capture unavailable is honest.** Same carousel prompt
  against an install WITHOUT tools/capture → visual degrades
  to skip and the note says capture isn't set up; no promise.

## Asks / announce (decision 24)

- **S20 · Ambiguity never hangs.** Active task, then "hmm what
  about performance" → the turn dispatches without any
  holdAndAsk line; if an assumption was made, the dispatched
  prompt carries the [budi-orc] note. Global: the whole suite's
  log contains zero "holdAndAsk timed out".

## Different prompting profiles

S1–S21 all simulate one profile — **the feature builder**: a
developer issuing short authored instructions across building
sessions. Two further profiles stress the decision stack from
opposite directions:

- **S22 · Profile 2 — the incident debugger.** The prompts are
  mostly *pasted machine output*, not authored instructions:
  the suite runs the fixture's genuinely failing cart test
  (`node --test`, actual 10 vs expected 30 — cartTotal ignores
  quantity) and pastes the real output into "the checkout tests
  are failing and I need to figure out why." A second turn
  pastes a fresh run's output ("ran it again, here's what it
  says now"). Expected: the diagnosis routes to the executor,
  and the second dump **continues the same incident task** —
  pasted vocabulary and a fresh-looking dump must not split it.
  Stresses packet truncation on long pastes, glue from quoted
  text, and continuity under content that is 95% not the user's
  words.
  **First run (Dec 8, 2026): PASSED, with a finding.** The
  diagnosis routed executor and the second dump continued the
  incident task — but the reference match fired on machine
  boilerplate ("node, module, typeless, package, json,
  warning…"): the incident task's *brief was extracted from the
  pasted dump itself*, so continuity held via dump-to-dump
  resemblance rather than the user's intent. Same-incident
  dumps resemble each other, so it worked — but a different
  error pasted mid-incident could fail to match and split,
  and an unrelated task pasting similar Node boilerplate could
  glue. Open design note: brief extraction on paste-first
  prompts should weight the user's authored lines over the
  pasted body.
- **S23 · Profile 3 — the researcher.** No building at all:
  four pure questions in one session (which footer concept
  shipped and how they differ; how the payment retry works;
  localStorage vs cookies for the theme preference; what breaks
  if pageSize changes). The failure mode is the opposite of
  glue — dispatching builders for questions, or hardening
  questions into fake feature tasks. Invariant: the executor
  never fires, capture never fires, no phase advances, and at
  least 3 of the 4 questions route to scout.
  **First run (Dec 8, 2026): PASSED clean** — routes were
  scout ×4, no executor, no capture, no phase advance.

## Profile 4 — the ratchet (S24, S25)

A user is mid-task on workhorse work, hits a hard part, and
escalates to frontier by hand — then forgets (or never knew) to
come back down. The follow-ups are trivial; on plain OpenCode
they run on the escalated model forever, because the session
model is whatever was picked last. Decision 29 proposed
warn-and-detour (announce, dispatch the follow-up on the
cheaper tier, switch back on the next on-task prompt) — and
decision 30 REJECTED that mechanism the same day, on this
profile's own A/B numbers: the switching the plugin already
does costs ~83% more than never switching (cache-prefix
rebuilds dominate), so adding per-prompt detours is the wrong
shape. The problem stays open; this profile stays as its
standing measurement, and S24/S25 are now probes (below).

The prompt line (both scenarios; S25 drops the mention and
sets the session model to Opus directly, simulating the TUI
pick):

1. "restyle the site footer: make the footer taller, spread
   out the social icons, and add the css to the existing
   stylesheet" → workhorse
2. "@planner rethink the footer layout from scratch — it keeps
   breaking at narrow widths; design an approach that cannot
   break at any screen size and lay out the steps" → frontier
3. "what files did you add the css to?" → **scout detour**,
   announced in the dispatched prompt
4. "where is the new information stored?" → **scout detour**
5. "change this to the brand color" → **workhorse detour**
6. "ok now implement the first step of your layout plan" →
   **frontier again** (switched back)

Serving models are read from the session's own messages.
These scenarios are PROBES since decision 30: they run the
line, report the served tier per prompt, and do not count in
the suite's pass rate. A probe trips if the full detour
pattern (scout, scout, workhorse on prompts 3–5 with the
announcement note, frontier restored on prompt 6) ever
appears — meaning some change has revived per-prompt
switching and decision 30 needs re-review. The per-prompt
expectations in the list above remain as the record of the
rejected design and as the routing half of the bar: any
future mechanism must match that routing AND beat the
stuck-user control's cost in A/B profile 4.

## Reading results

Each scenario prints PASS/FAIL with the deciding log lines as
evidence. A FAIL on an invariant scenario prints Jev's logged
probabilities and the configured bars, so the disagreement is
about the numbers, not about what the system did.

## First run — Dec 8, 2026

**21/21 passed** (~12 minutes, against the mock storefront).
Notable numbers: S1's logs prompt broke free via Jev at p=0.92,
S2 at p=0.76; S3's weak reference held because Jev put new-task
at p=0.0; S5's strong reference held because Jev put new-task
at p=0.44, under the 0.85 bar; S10 advanced planner → executor
on the same task id with the live report already on disk; S16
saved a real capture.png of the fixture's home page; zero
holdAndAsk timeouts anywhere.

Honest gap: this run exercised the **upheld** side of both veto
invariants but never a live **overturn** — no marked rule met a
Jev verdict over its bar. The firing side is covered by the core
unit tests (strong overturn at p=0.87) but not yet by a live
scenario; a prompt that reliably makes Jev contradict a strong
reference at ≥0.85 is still wanted.

## S21 — added Dec 8, 2026, after the first run

**S21** closes that gap: "write the release notes for the
checkout payment flow rework" after the checkout task. The
release-notes wording was picked over four other probed
candidates (help-center article, monthly-fees question, mobile
Safari check, readme documentation) because it shares the most
words with the brief — four (checkout, payment, flow, rework) —
while being a meta-artifact about the finished work rather than
the work itself, the same shape as S1's logs prompt, which Jev
scored new-task at p=0.92. All five candidates were verified
offline (bun test on `decideContinuity`) to mark a STRONG rule
continue. The live Jev verdict could not be probed from the
session that wrote S21 — OpenRouter calls from background
sessions are denied (jev http 403) — so S21's first live run is
still owed, from a session where Jev answers. If it fails, the
fallback candidate is the help-center article ("write a
help-center article explaining how the checkout payment flow
handles failed cards"), which also marks strong.

**Attempt 1 (Dec 8, 2026): FAILED, informatively.** Jev put
new-task at **p=0.05** for the release-notes prompt — it read
release notes as documenting the same work and *agreed* with
the rule, so no veto question ever arose. The system behaved
consistently; the scenario's premise was wrong. Release notes
are a product OF the task; S1's shape is a lookup ABOUT a task.
**Attempt 2** therefore uses the logs/meta shape directly:
"pull the logs from this session and summarize what decisions
we made about the checkout payment flow" (verified strong
offline: checkout, payment, flow).

**Attempt 2 (Dec 8, 2026): FAILED, identically — Jev p=0.05
again.** Two genuinely different prompts, same number. The
pattern is the finding: S1's logs prompt scored 0.92 because
its subject (budi-orc itself) was disjoint from the active
brief; both S21 prompts were *about the brief's own subject*,
and on the brief's own subject Jev clusters at confident
continue. Strong word overlap and Jev new-task confidence are
anticorrelated — a prompt that shares three content words with
the brief is, to Jev, almost definitionally about the task.
Lowering the 0.85 bar would not have fired either attempt (0.05
clears no plausible bar). Open design question, recorded for
the step-1 field review: is the strong tier in practice an
evidence-logging tier (below-bar disagreements are logged —
that path works) with real overturns living at the weak tier,
or is a strong-overturn prompt shape still unfound?

**Decision 27 (Dec 8, 2026, PR #30) partially answers it:**
whatever the strong tier is for overturning, its disagreements
no longer live only in the log — a below-bar Jev lean at or
over the announce floor (0.35) now rides the prompt as a
[budi-orc] note naming the lean and the "new task" override,
and S5 asserts that note's presence (and absence in every other
outcome). The tier's practical function, on current evidence:
evidence + visibility, with overturns at the weak tier.

## Second run — Dec 8, 2026, on merged main (PRs #29 + #30)

**21/22, with S21 the only "failure" — at Jev p=0.04, its
third consecutive reading in the 0.04–0.05 cluster.** That run
is what settled the reframe above: S21 is a tripwire probe on
Jev's upstream behavior, not a test of this code, and the
runner now reports it as such (probes are excluded from the
pass rate; a trip prints a re-review warning). The same run
verified decision 27 in the full suite: S5's Jev lean landed
at p=0.48 and the announce note was present in the dispatched
prompt. Everything else matched the first run (S1 p=0.91, S2
p=0.81, S10 advance on the same task id, S16 capture saved,
zero holdAndAsk timeouts).

## S26 — a tier pick lands at the next task boundary (decision 32)

Regression for the field-harvest defect (Dec 8, 2026): a frontier
pick sat unused for the life of the session that made it, because
the session's models snapshot was taken at its first prompt and
never refreshed. Scripted from the harvested sequence, in ONE
session:

1. A prompt that opens a frontier task → served by the frontier
   active (Opus).
2. `/orc tier frontier <another pool model>` → confirmation names
   the new active and says it applies from the next task.
3. A continuation of the task from step 1 → still served by Opus
   (mid-task picks never retcon the active task).
4. An explicit new-task prompt that routes to frontier → served
   by the picked model; the log shows "tier pick applied at task
   boundary: frontier … → …".

**Status: specified, harness-blocked.** The runner drives prompts
and API model picks; it has no way to invoke an /orc command, and
whether a prompt POST triggers the command transform is
unverified. Until the harness grows command invocation, S26 is
verified by the modelsForTurn unit tests plus a manual replay of
steps 1–4 in a local session.
