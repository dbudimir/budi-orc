# 14 — Shadow review automation: an agent does the review, the user only decides

**Depends on:** 05 (shadow logging), 13 (central log, decision 21).
**Status: build step** (added Dec 7, 2026, decision 22).

## Why

Shadow mode (05) only pays off if the disagreement log is actually
reviewed and the rules tuned. Asking the user to periodically excavate
a log and adjudicate disagreements is labor nobody will sustain — so
the review itself is automated. The user supplies decisions; an agent
supplies the labor. The review never interrupts a live session.

## The run

- **Trigger:** scheduled (weekly) or by volume (every ~200 logged
  prompts), whichever comes first. Reads the central log
  (`~/.local/share/budi-orc/`, decision 21) only.
- **Analysis:** agreement rates per question type (route, continuity,
  visual, bundle); Jev calibration (stated probability vs. observed
  accuracy where a label exists); Jev spend for the period.
  Disagreements are clustered by apparent cause.
- **Judgments, with evidence:** each cluster is labeled probable rule
  bug / probable Jev error / unresolvable-from-data. Gold labels are
  the user's actual corrections (answered continuity asks, explicit
  "new task" overrides). Clusters with no label are reported as
  unresolvable — the agent never invents a verdict.
- **Prepared fixes:** for each probable rule bug, a draft `rules.json`
  edit plus fixture tests built from the real logged cases, with the
  full core suite run against the proposed config. Every proposal
  carries its receipt: which historical cases flip, and that all
  existing fixtures still pass.

## What the user sees

- **During development (now):** one PR against this repo per review,
  one decision per cluster — merge or reject.
- **In the shipped plugin:** a local proposal (diff + evidence +
  fixture results) against the user's local config at
  `~/.local/share/budi-orc/rules.json`, approved or rejected per
  cluster in-session or from a digest. Applied changes keep
  timestamped version history in the data directory, so any tuning
  change is auditable and reversible.

## Hard limits

- **Promotions are never automated.** Flipping a question type from
  shadow to Jev-wins is always the user's explicit decision; the agent
  recommends with its numbers attached.
- **No direct writes to main / the live config.** Development changes
  arrive as PRs; shipped-plugin changes arrive as proposals. Nothing
  is applied silently.
- **Optional pre-authorization:** the user may pre-approve a narrow
  class of fixes to apply without review (e.g. lexicon additions that
  pass every fixture and flip ≥3 logged cases). Promotions and ceiling
  changes are never eligible for pre-authorization.

## Dogfooding note

The review agent is itself a headless session on a schedule and can
run through budi-orc: scout tier for the log analysis, workhorse for
drafting fixes. The system tunes itself; the user remains the only
approval gate.

## Test / done when

- A review run over a seeded log (known disagreements planted)
  produces a report whose clusters and verdicts match the seed.
- A proposal PR/proposal for a planted rule bug includes the config
  diff, fixtures built from the logged cases, and a passing suite run.
- A run over a log with no disagreements produces an empty report and
  no proposal — silence, not noise.

## Completion record (Dec 7, 2026)

**Status: Done.** 95/95 core tests. Built as a deterministic core
(`plugin/core/review.ts`) plus a CLI (`tools/shadow-review/review.ts`)
— the script pre-pass does the whole analysis; a scheduled agent
(weekly cron or the ~200-prompt volume trigger, `--check-trigger`)
runs the CLI and delivers the report. Dogfooding the drafting step
through budi-orc itself remains possible but is not required for the
loop to work, and keeping the analysis deterministic keeps verdicts
auditable.

**Enabling log changes (in this PR):** each prompt is now logged
(truncated, local log only), continuity asks log the rule's
suggestion and the active task's brief, and ask answers are logged
as gold labels. Without the suggestion + brief, neither verdicts nor
honest fixtures are possible — the first CLI run proved this: its
receipt showed 0/3 fixture flips because an invented fixture context
made the cases vacuous. Fixtures now reconstruct the logged
situation.

**Verified against the done-when list:**
- Seeded log (planted rule bug ×3 labeled, planted Jev error ×1,
  unlabeled route disagreements ×2) → clusters and verdicts match
  the seed exactly: probable-rule-bug / probable-jev-error /
  unresolvable-from-data. Calibration reported over labeled turns
  only (4 labeled, Jev matched 3, mean stated probability 0.69).
- The rule-bug proposal carries the config diff (add "scrap that"
  to `continuity.explicitNewTask`), fixtures built from the three
  logged cases, and a receipt: **fixtures flipped 3/3, core suite
  PASSES**.
- Empty log → empty report, no proposals. Volume trigger verified
  via `--check-trigger` + watermark.

**Hard limits held:** verdicts exist only where gold labels exist;
proposals are drafted, never applied; promotions are not proposed
as diffs at all. During development a proposal becomes a PR (this
one is the pattern); in the shipped plugin it lands as a local
proposal under `~/.local/share/budi-orc/reviews/`.
