# Reference implementations — what others built, what we took, what we didn't

Reviewed Dec 7, 2026 (READMEs, not a code audit). These projects exist and
run; budi-orc is still a plan — their maturity is why this file exists.
Revisit it when a backlog item is promoted: someone may have solved it.

## lucianfialho/jev-model-router (Python library)

Jev classifies a request with **5 narrow questions in one call** (domain,
complexity, needs-long-context, needs-vision, latency-sensitive); a
deterministic scorer then ranks OpenRouter's **live full catalog** by
blended price against a complexity-derived price percentile. Hard
constraints filter the catalog *before* Jev is called. Jev failure →
cheapest-first fallback, configurable `fail_open` / `fail_closed`. Ships a
small labeled eval (8 prompts), honestly labeled directional.

- **Adopted:** multiple Jev questions in one call (subtask 05); typed hard
  constraints filtered in code before Jev (03); fail_open/fail_closed as
  the named vocabulary for every Jev use (05–08); a published
  "what data goes where" section (parent plan).
- **Not adopted:** the objective. Jev classifies, code price-sorts the
  whole live catalog — cheapest-eligible is exactly what this project
  rejects. Our tiers stay user-pinned (root PLAN.md, decision 6).

## alexei-led/pi-model-router (Pi coding-agent extension)

The most mature of the three (160+ commits, 40+ releases). Four tiers ×
**reasoning effort as a separate axis**; deterministic baselines with the
classifier as *optional advice* — Jev 1.14 pinned, off by default,
**explicit per-profile approval** required because the classifier sees
your text. Re-evaluates between tool-loop requests with **switch-cost
controls** that can hold an expensive switch; repeated tool failures
escalate one tier; in-prompt nudge words (`morethink`, `highthink`,
`maxthink`) bump a single turn; a `/router` inspector UI shows decisions,
usage, and held proposals.

- **Adopted as backlog items:** effort/variant as an axis separate from
  tier; one-turn nudge words; a routing inspector/status command;
  switch-cost-aware re-tiering as the reference design for the backlogged
  escalation and tier-selection items.
- **Noted, not adopted (yet):** per-profile classifier consent. Our Jev
  use is central rather than optional advice, but a per-project Jev
  opt-out is recorded in the backlog alongside the data-flow section.

## prismhq/jev-router (LiteLLM proxy)

Any client points at the proxy with `model: "jev-router"`; Jev picks the
real model per request from YAML-described candidates. Capability filter
runs before the decision; the request sent to TypeSafe is a **minimized
summary** (recent messages' roles + truncated text + image/tool signals);
any failure falls back to a named model; without a Jev key it runs
cheapest-eligible locally. Experimental (single commit at review time).

- **Adopted:** the minimization recipe for Jev packets — truncated text,
  roles/signals, never raw history (04, 05); the explicit privacy section
  pattern (parent plan's "What data goes where").
- **Not adopted:** the proxy shape. A proxy is client-agnostic but
  stateless per request — it cannot do session continuity, per-agent
  chains, tool-catalog control, or cache discipline, which are the core
  of this design. Our interception point stays in the harness (OpenCode
  plugin).

## Where budi-orc's design goes beyond all three (intent, not evidence)

- **Objective:** user-pinned model families, quality-first; cheapest is
  an input, never the objective.
- **Scope:** a task pipeline (scout → planner/designer → executor,
  briefs, plan gate, verification triage, visual evidence, loop guard,
  task report), not per-request routing.
- **Sessions:** continuity decisions and cache discipline; none of the
  three addresses prompt-cache invalidation or session stickiness.
- **Ambiguity:** when the system genuinely can't decide, it asks the
  user. All three answer ambiguity with a fallback instead.
