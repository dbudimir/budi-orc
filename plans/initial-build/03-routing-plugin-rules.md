# 03 — Routing plugin: core + deterministic rules

**Depends on:** 00 (spike), 02 (tiers). **Status: build step.**
Jev routing itself is subtask 05; this subtask is the plugin skeleton and
everything deterministic around it.

## What

- **Intercept.** The V2 plugin sees the prompt before any LLM call.
- **Explicit intent bypasses Jev entirely.** An `@agent` mention sets the
  agent; an explicit visual flag ("with visuals" / "no visuals", or an
  equivalent flag) locks the visual-loop setting for that task. The flag
  settles only that setting — the rest of the prompt still routes normally.
- **Rules checklist** (below) runs on every non-explicit prompt.
- **Typed eligibility constraints, filtered in code before Jev.** Routes
  and agents declare hard requirements as data — e.g. `needs_tools`,
  `needs_vision`, `min_context_tokens` — and any route that fails a
  prompt's constraints is removed from the option set *before* the Jev
  call, so Jev never chooses (and we never pay to ask about) an option
  that couldn't serve the request anyway. (Pattern adopted from
  jev-model-router / jev-router, see ../reference-implementations.md.)
- **Route proposal.** Before heavy spend, the user sees: chain, tier,
  pinned model, visual-capture state, and — when a model/catalog change
  will cost a cache rebuild — that fact. Approvals apply only where
  configured (planner/designer routes above a size threshold).
- **Fallback.** Jev low-confidence/timeout/error (where Jev is the decider)
  falls back to the v0 LLM orchestrator. **The fallback orchestrator is not
  routed by us:** it runs on the model the user has already selected in
  their OpenCode/OpenRouter configuration.
- **Circuit breaker.** A second Jev failure in a session disables Jev for
  the rest of that session; everything degrades to rules/orchestrator.
  Jev being down must never make OpenCode unusable.

## Rules checklist — what "obvious" means, in code

A prompt qualifies for a rule-based route only if **every** required check
passes and **no** veto fires. Anything else goes to Jev (05), shadow-logged
where a rule also fired.

**Route A — obvious small edit → executor directly.** All required:

1. **Concrete target.** A file path, a backticked symbol, or the active
   file/selection in the editor. No target, no fast-path.
2. **Verb in the lexicon.** A closed list, versioned in config: `rename`,
   `change … to …`, `remove`, `delete` (line/block only — see vetoes),
   `add` (import / line / parameter / field), `fix typo`, `bump`, `update`
   (version / value), `move` (within one file), `replace … with …`.
3. **Single action.** One verb, one target, one clause. A second action
   joined by "and / then / also" fails the check.
4. **Values supplied.** Where the edit needs a new name/value, the prompt
   contains it ("to `fetchUser`", "to 3001"). "Rename it to something
   better" fails — that needs judgment.
5. **Scope within the ceiling** (checked against the target, not guessed):
   one file, no file creation or deletion, expected diff ≤ ~20 lines, and —
   for a symbol rename — ≤ 5 references across the codebase (the plugin
   counts; above that it's a refactor, not an edit).

*Vetoes for Route A (any one kills it):* question form; uncertainty words
(maybe, probably, I think, not sure); architecture/design words (refactor,
redesign, rethink, approach, pattern, extract, introduce); scope words
(all, everywhere, across, every); targets in sensitive files (`package.json`,
lockfiles, `.env*`, CI config, auth/security code) — those always route via
Jev at minimum; a bug described without a concrete target ("fix the login
bug").

**Route B — pure question → scout only.** All required: question form
(interrogative or an explicit "show me / where is / what does" phrasing);
no edit verb from the lexicon; no follow-up action clause ("…and then fix
it" fails). *Veto:* a diagnostic question that implies a fix ("why does
login fail?") — ambiguous by design, goes to Jev.

**Tuning.** Every checklist decision is logged with the checks that passed
and any veto that fired, alongside Jev's shadow answer. A rule that
disagrees with Jev *and* with the user's later correction twice in the logs
gets reviewed — the lexicon and ceilings are config, changed deliberately,
never learned automatically.

## Test / done when

- **Unit tests only — no Jev, no live models:** a fixture file of prompts
  (the worked examples in the parent plan plus edge cases) classifies
  exactly as specced.
- The sensitive-file veto demonstrably routes a `package.json` edit through
  Jev.
- `@agent` mentions and explicit visual flags route with zero Jev calls.
