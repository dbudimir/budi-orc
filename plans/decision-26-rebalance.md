# Decision 26 (DRAFT): Rebalance rules and Jev

Status: approved Dec 8 2026 with the proposed defaults (strong
bar 0.85; continuity first, route flip after field data). Step 1
(continuity strong-tier veto) implemented in PR #28; steps 2–3
pending. Builds on decision 25 (PR #26), whose weak-reference
veto is the first instance of the pattern this spec generalizes.

## Why

The first real session log (Dec 8, six prompts) plus the Dec 7
field rounds give a clean split:

- **Rules that never failed** match signals the user invokes
  deliberately: "new task", `@agent`, "with visuals", whole-prompt
  approvals. Conventions — determinism is true because the user
  controls the input.
- **Every failure came from rules inferring intent from content**:
  shared-word continuity ("what", "task"), question-word status
  detection, a phase-advance concept no rule produced. Language is
  an unbounded input space; design-time enumeration cannot cover
  it, and each miss required a field failure + code release to fix.
- **A false rule decision is total, not degraded.** When a rule
  fired, Jev was never consulted or was discarded, and everything
  downstream inherited the error: task identity, model, tool
  catalog, cache lock — for the whole turn, silently.
- **Jev's field record was better than its "advisor" status**:
  executor 0.99, scout 0.97 / 0.92, planner 0.93 on the logged
  prompts, at ~$0.00003 per call. Its misses (continuity nuance)
  were soft: one suboptimal turn, logged and visible.

## Principles

1. **Hard determinism only where determinism is true.** Explicit
   user signals and system invariants stay rule-decided, always:
   explicit continuity phrases, `@agent` mentions, explicit visual
   flags, tier pins and pool membership (never auto-substituted),
   cache discipline (catalog changes only at clean boundaries),
   phase successors, the loop-guard cap, cost accounting.
2. **Interpretive decisions are Jev-primary with graded priors.**
   Every rule outcome on an interpretive question carries a
   strength. Jev decides unless the rule is overwhelming; the Jev
   confidence required to overturn rises with rule strength.
3. **Every threshold is config** (`rules.json → jevAuthority`), so
   tuning is a config edit, never a code release — the Dec 7–8
   failure loop (field miss → PR → release) is what this kills.
4. **Disagreement stays observable.** Every overturn and every
   upheld-against-Jev decision is logged with both strengths, so
   the shadow review measures each layer against gold labels (the
   user's actual corrections) and the thresholds earn their values.

## The strength model

| Strength | Meaning | Jev overturn threshold |
|---|---|---|
| overwhelming | Deliberate user signal or invariant | never (Jev logged as shadow only) |
| strong | Multiple corroborating signals | ≥ 0.85 (proposed) |
| weak | A single signal | ≥ 0.70 (already shipped for continuity, decision 25) |
| none | No rule signal | Jev decides at the standard 0.6 gate |

Below its gate, Jev does not decide either: the existing fallbacks
apply unchanged (route → user-selected; continuity → announced
suggestion; bundle → fail-open full; visual → skip). Jev down or
timed out → rules decide at every strength, as today, logged.

## Per-decision application

### Continuity
- overwhelming: explicit phrases, bare approvals, phase-advance
  phrases (planner tasks).
- strong: ≥2 shared content words; a shared word naming a file in
  play; an anchored status question; follow-up verb + files in
  play; open-loop reference.
- weak: a single shared content word (shipped, decision 25);
  follow-up verb with no target.
- Jev already receives the continuity signal in its packet; it
  will also receive the strength.

### Route
- overwhelming: `@agent` / explicit model selection.
- strong: multiple corroborating lexicon signals (e.g. an action
  verb + scope/architecture words).
- weak: a single lexicon hit (one verb, one uncertainty word).
- Today the lexicon decides and Jev shadows. Under this decision
  the lexicon's output becomes the prior; `classify()` must report
  which signals fired so strength can be computed honestly
  (signal count + kinds, not a vibe).

### Bundle
- Already Jev-primary in practice (Jev behind the 0.6 gate,
  fail-open to full). Formalize: no rule prior; the only hard rule
  is the cache constraint that bundles change at phase boundaries.

### Visual
- overwhelming: explicit "with visuals" / "no visuals".
- Otherwise Jev decides within applicability; deterministic
  detection (UI files/words) remains the applicability gate — a
  system fact about the work, not an intent inference.

## Packet and logging changes

- The Jev packet gains, per question, the rule prior + strength
  (it already carries `ruleRoute` and `continuitySignal`; extend,
  don't restructure).
- Log lines gain a uniform shape for interpretive decisions:
  `decide <question>: rule=<x> (strong) jev=<y> p=0.87 → <outcome>
  (jev overturn | rule upheld | jev, no prior | fallback)`.
  The shadow review consumes this directly; overturn outcomes
  become a first-class review category alongside disagreements.

## Rollout (each step its own PR, field fixtures as tests)

1. **Continuity completion** — strong-tier veto at 0.85 (weak at
  0.70 already shipped). Small: `decideContinuity` already marks
  weakness; add the strong marking + the second threshold.
2. **Route flip** — `classify()` reports signals; turn.ts applies
  the strength model to route. The big one: route errors are the
  most visible (wrong model = wrong cost/quality).
3. **Formalize bundle + visual** — mostly bookkeeping: priors and
  log shape aligned with the model; no behavior change expected.

## Risks and mitigations

- **Jev confidence is not calibrated.** A 0.59 bundle pick was a
  coin flip; a 1.0 visual pick was right. Mitigation: overturn
  thresholds sit well above the decision gate, and the shadow
  review tracks overturn accuracy against gold labels before any
  threshold is loosened. Thresholds only move on review evidence.
- **Jev becomes a single point of failure for interpretation.**
  Mitigation: unchanged — Jev failure degrades to rules at every
  strength, logged. Rules remain a complete (if blunter) decider.
- **Cost/latency.** No new calls: Jev is already called once per
  non-explicit prompt with all questions. Cost stays ~$0.00003
  per prompt; latency unchanged.
- **Predictability.** A user who learned the rules' behavior gets
  a system that sometimes follows Jev instead. Mitigation: the
  announce mode already surfaces consequential assumptions in the
  turn; overturns are logged with reasons, and `/orc` can report
  the last decisions on request (future work, not this spec).

## Open questions for the user

1. Strong-tier overturn threshold: 0.85 proposed. Higher (0.9)
  trusts rules more; the field evidence (Jev's route record)
  suggests 0.85 is already conservative.
  **Resolved Dec 8, 2026 — immaterial.** Three live S21 probes
  of the strong tier landed at Jev new-task p=0.05 / 0.05 /
  0.04: strong word overlap and Jev new-task confidence are
  anticorrelated (the overlap is Jev's own strongest continuity
  evidence), so no threshold in any plausible range ever binds.
  The bar stays 0.85 as a safety valve; the tier's practical
  function is evidence + visibility (decision 27's announce
  note), with overturns living at the weak tier. S21 remains in
  the scenario suite as a tripwire probe in case Jev's behavior
  changes upstream.
2. Should route get the flip in step 2, or should continuity run
  Jev-primary alone for a week of field data first? The spec is
  written so either order works.
3. Gold-label supply: overturn accuracy can only be measured when
  the user corrects a decision. Accept sparse labels (slow tuning)
  or add a lightweight "wrong — <what>" convention the review can
  parse from ordinary replies?
