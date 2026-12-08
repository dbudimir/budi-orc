# Backlog — enhancements

Ideas that are **not** in the initial build. An item moves into
[initial-build.md](initial-build.md) (or a later plan) only by a deliberate
decision, not by drift. Roughly in expected-value order within each section.

## Jev enhancements

Jev's pattern — a fast, cheap, closed-set decision with probabilities, where
code keeps the final say — fits several more points in the pipeline. These six
candidates were reviewed Dec 7, 2026 and deliberately deferred:

1. **Escalation calls.** Replace the executor's fixed "two failures, then stop"
   rule with a Jev choice over the failure's features: retry, escalate to
   planner, or switch model tier. The fixed rule stays as the fallback.
   *Why deferred:* needs real failure data from the initial build to design
   and tune against; a bad escalation policy could loop or escalate too
   eagerly. First candidate for promotion once the initial build is in use.
   *Reference:* pi-model-router's **switch-cost-aware** re-tiering — it can
   hold an expensive switch when the remaining horizon is short, and
   escalates one tier on repeated tool failures — is the design to study
   when this is promoted (see plans/reference-implementations.md). Any
   design here must also respect cache discipline: a tier switch is a
   boundary event, never a mid-phase flutter.

2. **Tier selection inside a role.** Executor tasks vary in difficulty; Jev
   can pick which pinned tier a task belongs to — the TrueFoundry
   simple/medium/complex pattern, one level down. (Jev picks the tier; the
   tier's model stays user-pinned.)
   *Why deferred:* overlaps routing in v1, and under-powering a hard edit costs
   more in rework than it saves. Revisit once routing has proven itself.
   *Reference:* pi-model-router's adaptive tool-loop reviews (above).

3. **Verification / plan-gate tuning from logs.** Not a new Jev call — using
   the decision logs the initial build produces to tune the thresholds of the
   plan quality gate and verification triage, and to validate whether Jev's
   calls actually pay.
   *Why deferred:* there is no log data to tune from yet.

4. **Compaction timing.** Instead of a fixed context-% threshold, Jev scores
   whether the session is worth compacting now, at the next clean boundary, or
   not yet.
   *Why deferred:* marginal, hard-to-measure payoff for v1.

5. **Parallel workstream fan-out.** For multi-part tasks, Jev answers the
   triage questions in one fan-out request: which subtasks are independent,
   which conflict on the same files, what order to run them. (The jev-router
   MCP project is a working example of this pattern.)
   *Why deferred:* highest complexity of the candidates — it also requires
   parallel execution infrastructure that does not exist yet. A v2 feature.

6. **Budget pacing.** A score for "does this task warrant frontier spend given
   the remaining monthly budget?" Advisory only — the cap itself is an
   OpenRouter key limit.
   *Why deferred:* no spend patterns to pace against yet, and quality should
   not be throttled on a guess. May end up as a dashboard instead of a Jev call.

7. **Visual-loop triage.** Jev's Box primitive localizes regions in an image —
   a candidate for pointing at *where* in a screenshot the layout broke,
   feeding the designer's next iteration.
   *Why deferred:* depends on the visual loop existing and being proven, and
   the frontier designer can already see the screenshot itself. Revisit once
   the loop is in real use.

## From the Dec 7, 2026 critical review

Items the user reviewed and deliberately deferred:

- **Verification failure path.** The initial-build flow runs verification and
  moves on; what happens on failure (loop back to executor, where the
  two-failure rule bites, how it interacts with the loop guard) is undesigned.
  Design it once real verification failures exist to learn from.
- **Mid-flight steering.** A prompt arriving *while* a task is executing —
  queue it, interrupt, or treat it as continuity input — is unhandled. The
  continuity spec assumes the previous turn finished.
- **Shadow-mode eval set + promotion criteria.** A hand-labeled set of real
  prompts (route + continuity ground truth) and a numeric threshold/sample
  size for promoting Jev out of shadow mode. Until this exists, shadow mode
  produces logs; promotion stays a judgment call.
- **Provider-pinning / cross-family cache spike.** Anthropic-style cache
  discipline is specced, but OpenRouter can switch the underlying provider
  for the same pinned model, which may invalidate cache regardless. Spike
  this before relying on cache numbers across families. Lower urgency than
  it first appeared: in the conditions that matter we are not changing
  models mid-session — the session stays in whatever family it started in.
- **Parked-task resume (task stack).** A new task currently *closes* the
  active task; there is no way to pivot away and later resume where a task
  left off. A task stack (park / resume) is the fix, if the pain shows up.
- **Prompt injection via codebase content (deep backlog — explicitly not a
  priority).** Scout briefs are treated as trusted input by planner/executor;
  a hostile or odd file in a read tree could inject instructions through a
  brief. A "briefs are data, not instructions" rule and sanitization belong
  here if this ever becomes a live concern.

## From the reference implementations (Dec 7, 2026)

Ideas from pi-model-router worth having on record (full comparison in
plans/reference-implementations.md):

- **Effort as an axis separate from tier.** Our tiers bundle model size and
  thinking effort together. A model × effort grid (OpenCode model variants
  may support this) would let a tier keep its pinned model and vary effort
  per task — cheaper than a tier switch, and cache-friendlier.
- **One-turn nudge words.** Prompt prefixes in the spirit of pi's
  `morethink` / `highthink` / `maxthink`: bump this one turn up or down a
  tier/effort level without changing any config. Fits our explicit-intent
  family (like `@agent` and visual flags) — deterministic, never Jev's call.
- **Routing inspector / status command.** A `/budi`-style in-session view:
  current route, tier, model, catalog lock state, recent Jev decisions and
  their probabilities, session cache tokens. Our route proposal + logs are
  the primitive version; pi's `/router` inspector is the ideal state.
- **Per-project Jev opt-out.** pi requires explicit per-profile approval
  before a classifier sees text. Our Jev use is central, not optional
  advice — but a per-project setting to disable Jev (falling back to
  rules/orchestrator for that project) is the consent-shaped version of
  the same idea, for code the user doesn't want summarized to a third
  party at all.

## Other enhancements

- **Pi adapter (host portability).** The subtask-03 adapter interface
  is host-neutral (verbs + capability flags, decision 19). A second
  adapter for Pi (pi.dev) would pair the same core with that CLI.
  *Why deferred:* one host is enough until there's a concrete reason
  to run the system on Pi; the seam is designed now precisely so this
  stays a new-adapter job rather than a rewrite. Study pi-model-router
  (reference-implementations.md) for how routing already maps onto Pi.
- **Tier-cycling CLI.** A tiny wrapper (`budi-orc tier workhorse use openai/…`)
  to make cycling a tier through its pool one command instead of a config edit.
  Plain config edits are enough for v1.
- **Google small-tier model.** The family table's Google/small slot is
  unfilled. The verify script (initial-build subtask 01) confirms the real
  flash-class slug; if no comparable model exists, the slot stays empty by
  design — pools hold only comparable models.
- **Pool tuning.** Once the verify script confirms real slugs and the initial
  build is in use, cycle the workhorse tier through its pool (Sonnet → Sol →
  Hydrogen) over real tasks and record cost/feel before changing any pin.

## Rejected — not backlog

These were considered and closed. Do not re-pitch them without new evidence:

- **Gateway auto-routing** (OpenRouter's auto-router, price-sorted provider
  routing). Hands model choice to the platform and optimizes for cheapest.
  Model families are pinned per tier by the user; cheapest is an input, never
  the objective, and nothing auto-substitutes a cheaper model.
- **Building fallback chains, spend-cap enforcement, or cost accounting.**
  OpenRouter already provides all three — they are configuration, verified
  once during setup (see "Configure, don't build" in the root PLAN.md).
- **Daily spend caps.** Monthly cap only (decided Dec 6, 2026); OpenRouter
  credits roll over, so an unspent month isn't lost.
- **A per-PR / per-task success metric.** Success is general cost over time.

## Deep backlog — collective tuning (raised Dec 7, 2026; explicitly not now)

- **Centralized shadow reporting across users.** The shadow log is
  structurally a labeled dataset (signals → rule answer → Jev answer →
  user correction). Pooled across installs, it could tune the shipped
  lexicon from data, calibrate promotion thresholds, and remove the
  cold start. Blockers that keep this deep: opt-in consent and
  pre-egress redaction (packets contain truncated prompt text),
  weak ground truth (most disagreements are unlabeled), distribution
  shift across codebases, poisoning, and the trust cost to the
  "your data stays local" story.
- **Stepping stone: shareable rules packs.** Because the rules are
  config, tuning is portable without any telemetry — users publish and
  import curated `rules.json` packs (ESLint-config style). Most of the
  collective benefit, none of the data leaving the machine. Build this
  before any centralized reporting is reconsidered.
- **Upstream proposals.** An accepted local tuning change could be
  submitted upstream (anonymized, aggregate stats only, no prompt
  text) as a suggested defaults change — the one place a real PR
  exists in the shipped product's world.
