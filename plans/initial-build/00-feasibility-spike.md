# 00 — Feasibility spike (hands-on)

**Depends on:** 00a (Jev via OpenRouter), 00b (OpenCode V2), 00c (OpenRouter account).
**Status: gate.** Later subtasks assume these five demonstrations pass, or
that a documented workaround has been folded back into the plan.

**Target order (decisions 18–19, Dec 7, 2026):** run this spike FIRST
against **pinned `@opencode/cli@2.4.5`** (the shipped V2 line; plugin
package `@opencode/plugin@2.4.5`), starting with demos (a) and (b) —
the riskiest. If (a) and (b) pass, 2.4.5 is the build target and the
remaining demos run there too. If they fail, run the demos against the
stable 1.19.6 Hooks API instead (`chat.message` intercept, `event`,
`experimental.chat.messages.transform`) and the build proceeds there.
Either way, plugin code from subtask 03 onward sits behind the
host-neutral adapter (see 03), so the core never touches any host's
API directly.

## Research findings this spike verifies (Dec 7, 2026 web research)

- **Intercept/modify a prompt pre-LLM: supported.** V2
  `ctx.session.hook("prompt")` intercepts before attachment/skill
  resolution with a mutable draft; `ctx.session.hook("context")` modifies
  system/messages/tools immediately before model dispatch.
- **Park/block a prompt: no first-class primitive.** Hooks are awaited (so
  awaiting a Jev decision delays the turn), but there is no typed prompt
  rejection API — the continuity ask-the-user hold needs a workaround.
  The only real allow/ask/deny decision API is for *permissions*.
- **Tool-catalog control: supported.** Per-agent permissions, per-session
  `ctx.session.update({permissions})`, global `ctx.tool.transform`, and
  per-call tool snapshots via the context hook (docs example deletes a tool
  before dispatch).
- **Per-agent model pinning + programmatic sessions: supported, with
  limits.** V2 subagents always run in the background — chains must not
  assume synchronous subagent returns. Per-request model resolution is
  same-provider only.
- **Caching:** OpenCode records `tokens.cache.{read,write}` per message but
  guarantees nothing; Anthropic's rules govern: tools → system → messages
  prefix, and modifying tool definitions invalidates the whole cache.
- **Custom tools/commands/shell/git: supported**, including
  `ctx.vcs.diff()`. Caveats: command shell blocks run outside the agent
  permission flow; **Playwright does not run natively in Bun** — visual
  capture (09) needs a spawned Node sidecar.
- **Jev:** documented API and primitives (Choice / Score / Noul / Box);
  see 00a for setup and caps.

## The five demonstrations

In a throwaway branch, one small prototype that shows:

a. A V2 plugin intercepts a prompt and **awaits a real Jev Choice call**
   before dispatch; the turn proceeds with Jev's answer logged.
b. The **ask-the-user hold**: an ambiguous prompt is held (not dispatched),
   the user is asked, and the answer releases it — the workaround for the
   missing park primitive, whatever shape it takes.
c. A tool is **deleted via the context hook** and the dispatched catalog
   snapshot demonstrably changed.
d. Two agents pinned to **two different models** run a scout → executor
   handoff (accounting for background-only subagents).
e. **Cache tokens recorded** for a locked catalog across turns vs. a
   changed catalog — locked shows cache reads, changed shows the rebuild.

## Spike log

**Dec 7, 2026 — type-level verification against shipped 2.4.5**
(`@opencode/plugin` dist types, installed locally): the API surface
the demos need is real, not docs-only.

- `Plugin.define({ id, setup(ctx) })` exists; `setup` receives the
  full context (`ctx.session`, `ctx.tool`, `ctx.permission`, …).
- `ctx.session.hook(name, cb)` is typed over `SessionHooks`:
  `prompt`, `context`, `compaction`, `generate`, `title`,
  `model.request`, `http.request`, `retry`, `fork`, plus experimental
  entries. Callbacks are async — an awaited Jev call in the `prompt`
  hook delays the turn (demo a's mechanism).
- `SessionPrompt.prompt` is `DeepMutable` — the draft can be edited
  in the hook (demo b's hold works by awaiting before returning;
  `ctx.session` also exposes a `form` API worth testing for the
  ask-user question itself).
- `SessionContext.tools` is a mutable record of tool definitions —
  deleting a key is demo (c)'s mechanism.
- Remaining: the live demos themselves, which need a working model
  dispatch through OpenRouter in the V2 CLI.

**Dec 7, 2026 — live demos (a) and (b): PASS on pinned 2.4.5.**
Setup: `@opencode/cli@2.4.5` served locally; project config points the
`openrouter` provider at the user's key (a surrogate credential in the
process env, swapped for the real key on egress — the real key never
touches this machine's disk, config, or repo); plugin in
`.opencode/plugins/`.

- **(a) Intercept + await Jev: PASS.** The `prompt` hook fired before
  dispatch, awaited a real Jev Choice call (HTTP 200, ~250–900 ms,
  build `typesafe/jev-1.14-20261014`, ~$0.0000145/call), and the turn
  then dispatched to `openrouter/deepseek/deepseek-chat` and returned
  a real answer (assistant message, finish=stop, cost $0.00196, token
  counts incl. cache fields recorded). Repeatable across prompts.
- **(b) Ask-the-user hold: PASS — and the primitive is native.** V2
  has a session **form** API (`ctx.session.form.create/get/reply/
  cancel`; pending forms are listable/replyable over the HTTP API).
  The hook created a form for an ambiguous prompt; prompt admission
  blocked while it was pending (the prompt POST itself did not return
  for the full 120 s test hold, which then released cleanly on the
  plugin's timeout). On a second run, an API reply
  (`{scope: "src"}`) released the hold in ~5 s, the plugin appended
  the clarification to the prompt text, and the dispatched model
  acted on it. Gotcha recorded: form state nests under
  `detail.state.status` / `detail.state.answer`, not top-level.
- **Consequence (decision 19):** demos (a)+(b) passing makes pinned
  `@opencode/cli@2.4.5` the build target. Demos (c) tool-catalog,
  (d) two-model handoff, (e) cache tokens still to run — they verify
  on this target, they no longer gate the choice of it.
**Dec 7, 2026 — live demos (c), (d), (e): PASS. Spike complete.**

- **(c) Tool-catalog control: PASS.** The `context` hook receives the
  dispatch catalog as a mutable record (12 tools: edit, execute, glob,
  grep, question, read, shell, skill, subagent, webfetch, websearch,
  write). Deleting `shell` + `execute` in the hook changed the
  dispatched snapshot (12 → 10, logged every turn) and made command
  execution actually impossible — the model reported no available
  tool could run the command, vs. the control run where `shell` ran
  it successfully. (Catalog names are V2's own: the shell tool is
  `shell`, not `bash`.)
- **(d) Two models, scout → executor handoff: PASS.** Agents pinned
  per-agent in config (`scout` → `openrouter/deepseek/deepseek-chat`,
  `executor` → `openrouter/openai/gpt-4o-mini`); the scout session
  produced terse risk bullets on DeepSeek, the executor session
  turned them into prose on GPT-4o-mini — assistant messages record
  each session's own model. Handoff was orchestrated across sessions
  via the API, consistent with V2 subagents being background-only.
- **(e) Cache tokens, locked vs. changed catalog: PASS — the cache
  discipline premise is measured, not theoretical.** On
  `anthropic/claude-haiku-4.5` via OpenRouter, locked-catalog turns
  ran at cache.read ≈ 5,856–5,869 tokens, cache.write ≈ 0–12,
  ~$0.00061/turn. One catalog change (a single tool deleted) dropped
  cache.read to **0** and forced a full prefix rebuild
  (cache.write 5,672, ~$0.00712 — roughly 12× the turn cost); the
  next turn read the rebuilt cache. Tool definitions sit in the
  cached prefix exactly as subtask 11 assumes.
- API gotchas for later subtasks: the message list is newest-first;
  context-hook messages are AI-SDK-shaped (`role` + `content` parts),
  not the session-message shape.

- Environment note: `opencode run` (CLI one-shot) stalls on this VM
  the same way 1.x did; `opencode serve` + the `/api/...` HTTP API is
  the reliable harness here (API base is `/api/session`, responses
  wrap payloads in `{"data": …}`, serve prints a per-start server
  password for basic auth).

## Test / done when

All five pass, or each failing one has a documented workaround recorded
here and the affected plan files (parent diagram, 04, 06, 11) are updated
to match reality. The spike code is not kept — its *findings* are.
