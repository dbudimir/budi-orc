# Initial build — parent plan

**Status: the focus.** This file is the top level: what we're building, the
flow diagram, the warnings register, and the index of subtasks. **All detail
lives in the subtask files** under [`initial-build/`](initial-build/) — each
one is independently testable and carries its own "done when."

budi-orc is a multi-model coding setup on **OpenCode + OpenRouter**: cheap
models do the legwork, frontier models do the thinking, a workhorse model
does the building. The goal is token efficiency on a **$200/month metered
budget** (separate from any flat-rate plan) *without* giving up the ability
to make good stuff.

Decisions live in the root [PLAN.md](../PLAN.md) decisions log. Deferred
work lives in [backlog.md](backlog.md).

## Scope

**In:** a V2 OpenCode plugin that intercepts prompts; deterministic rules +
Jev (shadow mode first) for routing; session continuity with an ask-the-user
rule for ambiguity; user-pinned model tiers (Best of Breed); Jev tool-catalog
pruning, plan quality gate, and verification triage; visual capture as
evidence for the user; a loop guard on every loop; cache discipline; and the
OpenRouter configuration checklist.

**Out (see backlog.md):** Jev escalation calls, tier selection inside a
role, compaction timing, parallel fan-out, budget pacing, visual-loop
triage; the verification failure path; mid-flight steering; shadow-mode
eval/promotion criteria; provider-pinning cache spike; parked-task resume;
prompt-injection hardening (deep backlog). Gateway auto-routing /
cheapest-provider sorting is rejected outright, not backlogged.

## How it works

The interception point is an **OpenCode plugin** (V2 API, pinned) that runs
before any LLM call. The LLM orchestrator from v0 is no longer the front
door — it's the fallback.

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
    SC -->|"no — new task"| RC["Rules check<br/>(obvious edit / pure question<br/>checklist — subtask 03)"]
    RC --> D["JEV — Routing<br/>runs on every non-explicit prompt<br/>sees last message + route<br/>descriptions, not the transcript"]:::jev
    D --> E{"Did a rule<br/>already decide?"}
    E -->|"yes — SHADOW MODE:<br/>rule wins, Jev's answer<br/>is logged, not used"| R
    E -->|"no rule — Jev decides"| CF{"Jev confidence OK?"}
    CF -->|"yes"| R
    CF -->|"no · timeout · error"| F["LLM orchestrator (v0 agent)<br/>classifies as fallback"]
    F --> R
    R --> G["Route proposal shown:<br/>chain · tier · pinned model · visual capture<br/>(approval only where configured)"]
    G --> T["JEV — Tool-catalog pruning<br/>picks the tool bundle once per phase,<br/>locked for that agent session<br/>(full catalog on any doubt)"]:::jev
    T --> S["Scout — DeepSeek Flash (default)<br/>read-only, returns a brief"]
    S --> P{"Route"}
    P -->|"feature / refactor"| PL["Planner — Opus → spec"]
    P -->|"UI work"| DS["Designer — Opus → UI spec"]
    P -->|"question only"| DONE
    PL --> QG["JEV — Plan quality gate<br/>spec complete? files named, types<br/>pinned, verification steps present"]:::jev
    DS --> QG
    QG -->|"low score — gaps listed<br/>(loop guard applies)"| REV["Spec revised by its author<br/>(planner or designer)"]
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
    CD["CACHE DISCIPLINE (amber)<br/>Tool catalog + model locked per phase.<br/>Jev decisions are applied only at clean<br/>boundaries: new session · phase change ·<br/>post-/compact · explicit swap.<br/>Byte-identical prefix, cache tokens<br/>measured in every report (subtask 11)"]:::cache
    T -.-> CD
    CD -.-> S
    CD -.-> PL
    CD -.-> DS
    CD -.-> X
```

**Purple nodes are Jev** (four uses: routing, pruning, plan gate,
verification triage — continuity is a variant of the routing call).
**The amber node is cache discipline**, which constrains every phase.
In words: explicit intent bypasses Jev → session check (continuation
resumes untouched; ambiguity *asks the user*) → for new tasks, rules +
Jev in shadow mode → proposal → the chain runs on pinned models with
briefs, not transcripts, crossing phases → Jev gate before execution,
Jev triage after → visual capture as evidence for the user → report with
files, verification, captures, cost line, cache tokens, and the Jev log.
Every loop is capped by the loop guard, which stops and asks rather than
spinning. The end-to-end version of this flow is subtask 13.

## Warnings & concerns register

Nothing here is allowed to get lost. Each item names where it is handled
and its status; subtask files repeat the warnings that apply to them.

| # | Concern | Severity | Handled in | Status |
| :-- | :--- | :--- | :--- | :--- |
| W1 | OpenCode V1→V2 plugin API churn; APIs have broken once already | High | 00b (pin version), 00 (re-run on upgrade) | Mitigated by pinning; upgrade = deliberate re-test |
| W2 | No first-class park/block primitive for prompts — the ask-the-user hold is a workaround | High | 00 spike demo (b) | **Unproven until the spike passes** |
| W3 | V2 subagents always run in the background — chains can't assume synchronous handoffs | Medium | 00 spike demo (d), 03 | Design must account for it |
| W4 | Modifying tool definitions invalidates the whole prompt cache (Anthropic-documented) | High | 11 (lock per phase), 06 | Designed around; validated in 11 |
| W5 | Playwright does not run natively in Bun — visual capture needs a Node sidecar | Medium | 00, 09 | Workaround known (spawned sidecar) |
| W6 | Jev context caps: 64k/request, 32k/question — feature packets must stay small | Medium | 00a, 05 | By design (packets are briefs, not transcripts) |
| W7 | Jev model alias drift — tuning against `jev-latest` would silently change behavior | Medium | 00a (pin versioned ID) | Mitigated by pinning |
| W8 | OpenCode experimental APIs (`generate.decisions`, per-request model resolve) may change or vanish | Medium | 00b, 05 (direct Jev API instead) | Not depended on |
| W9 | Command shell blocks run outside the agent permission flow | Medium | 03 (plugin design) | Avoid shell blocks in commands we author |
| W10 | OpenRouter may switch the underlying provider for a pinned model, possibly invalidating cache | Medium | Backlog spike; exposure small (sessions stay in one family) | Backlogged, consciously |
| W11 | Verification failure path is undesigned — the flow assumes verification passes | Medium | Backlog | Backlogged, consciously |
| W12 | Mid-flight steering (prompt arriving while a task executes) is unhandled | Medium | Backlog | Backlogged, consciously |
| W13 | Shadow mode has no numeric promotion criteria yet | Low | Backlog (eval set) | Promotion stays a judgment call until then |
| W14 | ~~Jev console access (open signup vs. waitlist) unconfirmed~~ | Medium | 00a | **Resolved (Dec 7, 2026):** Jev runs via OpenRouter (decision 17) — no TypeSafe account needed; signups are open anyway. New exposure: the OpenRouter Decisions endpoint is an alpha path — treat as a moving part |
| W15 | Scout briefs are trusted input downstream — prompt injection via codebase content | Low | Backlog (deep) | Explicitly not a priority (user, Dec 7) |

## What data goes where

Three parties can see work data. This is the complete list — if a flow
isn't here, it doesn't happen.

| Destination | What it receives | What it never receives |
| :--- | :--- | :--- |
| **OpenRouter** (→ the pinned model's provider) | The prompt and session context for the agent doing the work — this is the work itself, unavoidable and intended | Other agents' full transcripts (only briefs/specs cross phases) |
| **TypeSafe (Jev), via OpenRouter** | Minimized decision packets: the last message (truncated), route/option descriptions, the active task's *brief*, structured signals (files in play, task status, diff shape) | The full transcript, file contents, the codebase |
| **Local only** | API keys (Jev + OpenRouter), session state, decision logs, cache measurements | — (keys never enter this repo; logs stay on the user's machine) |

Designs borrowed from the reference implementations are recorded in
[reference-implementations.md](reference-implementations.md) — including
what we deliberately did *not* adopt, and why.

## Subtasks

Each file is self-contained: what, constraints, and its own test / "done
when." Build order follows the dependency chain.

**Status is tracked in this table** — it is the single source of truth for
subtask progress. Values: `Not started` / `In progress` / `Done` /
`Blocked — <reason>`. Update the row in the same commit that changes a
subtask's state.

**Prerequisites are subtasks 00a–00c:** Jev access via OpenRouter (00a,
which itself depends on the OpenRouter account), an
OpenCode V2 install (the harness), and an **OpenRouter account — the
primary and only model gateway**: every agent's pinned model is called
through OpenRouter, and there are no direct provider integrations in this
design. There is now exactly **one** signup (OpenRouter, a user step) and
one key; it never enters this repo.

| # | Subtask | Depends on | Status | Test in one line |
| :-- | :--- | :--- | :--- | :--- |
| 00a | [Jev access via OpenRouter](initial-build/00a-jev-account-setup.md) | 00c | Done (Dec 7, 2026) | Live Jev Choice call via the OpenRouter Decisions endpoint prints choice + probabilities + cost; no key in repo |
| 00b | [OpenCode V2 setup](initial-build/00b-opencode-v2-setup.md) | — | Done (Dec 7, 2026) | Pinned version; hello-world plugin loads and logs |
| 00c | [OpenRouter account setup](initial-build/00c-openrouter-account-setup.md) | — (user signup) | Done (Dec 7, 2026) | Trivial prompt completes via OpenRouter; tier slugs visible to the account |
| 00 | [Feasibility spike](initial-build/00-feasibility-spike.md) | 00a, 00b, 00c | Done (Dec 7, 2026) | Five demonstrations, pass/fail each |
| 01 | [Verify script](initial-build/01-verify-script.md) | 00b, 00c | Done (Dec 7, 2026) | Live catalog pass; wrong-slug fixture fails |
| 02 | [Model tiers config](initial-build/02-model-tiers-config.md) | 01 | Done (Dec 7, 2026) | `{active, pool}` validates; one-line swap + verify still passes |
| 03 | [Routing plugin: core + rules](initial-build/03-routing-plugin-rules.md) | 00, 02 | Done (Dec 7, 2026) | Fixture prompts classify exactly as specced (unit tests, no Jev) |
| 04 | [Session continuity](initial-build/04-session-continuity.md) | 03 | Done (Dec 7, 2026) | Fixture state+prompt pairs; continuation prefix hash identical |
| 05 | [Jev routing — shadow mode](initial-build/05-jev-routing-shadow.md) | 00a, 03, 04 | Done (Dec 7, 2026) | Shadow agreement report over the same fixtures |
| 06 | [Tool-catalog pruning](initial-build/06-tool-catalog-pruning.md) | 00, 05 | Done (Dec 7, 2026) | Required tools never missing; stable prefix hash; net saving > 0 |
| 07 | [Plan quality gate](initial-build/07-plan-quality-gate.md) | 05 | Done (Dec 7, 2026) | Complete vs. gappy fixture specs score correctly |
| 08 | [Verification triage](initial-build/08-verification-triage.md) | 05 | Done (Dec 7, 2026) | Fixture diffs map to expected verification level |
| 09 | [Visual capture](initial-build/09-visual-capture.md) | 00, 03 | Done (Dec 7, 2026) | Sample UI change yields captures in its report |
| 10 | [Loop guard](initial-build/10-loop-guard.md) | 03 | Done (Dec 7, 2026) | Non-converging loop trips the cap and asks |
| 11 | [Cache discipline validation](initial-build/11-cache-discipline.md) | 00 | Done (Dec 7, 2026) | Locked vs. changed catalog cache tokens, measured |
| 12 | [Configure OpenRouter](initial-build/12-configure-openrouter.md) | 02 | Done* (Dec 7, 2026) | Checklist verified by inspection; cost line in a real report |
| 13 | [End-to-end](initial-build/13-end-to-end.md) | all | Not started | The dark-mode worked example, run for real |
| 14 | [Shadow review automation](initial-build/14-shadow-review-automation.md) | 05, 13 | Not started | Agent-run review: seeded log → correct clusters + a proposal with passing fixtures |

## Working method

- Changes land on branches and ship as PRs; nothing goes straight to `main`.
- Build order is the table above; a subtask starts only when its
  dependencies are done.
- Docs get date-stamps; any number in a doc must trace to the verify script
  or a named source.
- Success is judged on general cost over time, from OpenRouter's usage
  data — no per-PR metric.
