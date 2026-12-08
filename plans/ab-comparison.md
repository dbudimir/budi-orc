# A/B cost comparison: plugin vs all-Sonnet control

Run Dec 8, 2026. The true test of the plugin's economics: the same three
prompting profiles, run verbatim, in two conditions — with the plugin
(treatment) and in a plain OpenCode instance with no plugin and Claude
Sonnet 5.5 pinned for every prompt (control). Six cells, then four
incident repeats (T2b/C2b, T2c/C2c) to settle the one uncomfortable cell.

Runner: `tools/scenario-runner/ab_compare.py`
(`--only T1,C1,...` to re-run cells; results accumulate in
`/tmp/budi-ab-results.json`).

## Conditions

- **Treatment:** pinned OpenCode 2.4.5 with the plugin from merged main,
  all-Claude loadout (scout Haiku 5.5, workhorse Sonnet 5.5, frontier
  Opus 5.5). Routing, Jev, briefs, capture all live.
- **Control:** the same pinned build, same project, same API-driven
  prompting — no plugin, session model pinned to Sonnet for every prompt.
- Each cell starts from a fresh copy of the mock storefront and a fresh
  session. Runs go sequentially (shared ports, clean cost attribution).
- **Cost source (identical both sides):** per-step cost/tokens on the
  assistant messages of the session, as reported by the provider through
  OpenCode — the same source the plugin's cost ledger uses. Treatment
  totals include Jev spend, parsed from the plugin log.

## Profiles

1. **Builder** (1 session, 5 prompts): scope the multiple-voices feature →
   "lets go with your reccomendatoins and stick with US voices" → footer
   edit with the localhost URL → "where can I find the footer concepts in
   our app" → "did you make the edit?"
2. **Incident debugger** (1 session, 2 prompts): the failing cart-test
   prompt with real `node --test` output pasted in → "ran it again, here's
   what it says now" with a fresh real output.
3. **Researcher** (1 session, 4 prompts): the four S23 questions, verbatim.
4. **The ratchet line** (1 session, 6 prompts; added Dec 8, 2026 for
   decision 29): the S24/S25 line — footer restyle → escalation to Opus
   (treatment: `@planner`; control: the user picks Opus in the UI and
   never switches back) → two status questions → a small edit →
   "implement the first step of your layout plan".

## Results — first run (n=1 per cell)

| Profile | Plugin (treatment) | Control (all Sonnet) | Δ |
|---|---|---|---|
| 1 · Builder | **$0.1978** · 13 steps · Sonnet ×9, Opus ×4 · 69s | **$0.1241** · 13 steps · Sonnet ×13 · 62s | plugin **+59%** |
| 2 · Incident | **$0.0436** · 6 steps · Sonnet ×6 · 19s | **$0.0257** · 4 steps · Sonnet ×4 · 14s | plugin **+70%** |
| 3 · Researcher | **$0.0162** · 12 steps · Haiku ×12 · 29s | **$0.0748** · 11 steps · Sonnet ×11 · 41s | plugin **−78%** |
| **Total** | **$0.2576** | **$0.2246** | plugin **+15%** |

## Results — incident repeats (n=3 per cell)

| Run | Plugin: cost · steps · fixed? | Control: cost · steps · fixed? |
|---|---|---|
| 1 | $0.0436 · 6 · **yes** | $0.0257 · 4 · no |
| 2 | $0.0386 · 4 · no | $0.0280 · 5 · no |
| 3 | $0.0356 · 5 · no | $0.0350 · 6 · **yes** |
| **Avg** | **$0.0393 · 5.0 steps · 1/3 fixed** | **$0.0296 · 5.0 steps · 1/3 fixed** |

The run-1 step gap (6 vs 4) was variance, not a metering mistake: step
count is how many tool-calling rounds the model chooses before stopping,
and both conditions draw from the same distribution (plugin 6/4/5,
control 4/5/6 — identical 5.0 average). Whether the model edits or only
investigates is a coin it flips per run on *both* sides; fix rate 1-in-3
each. The run-1 "plugin acts, control talks" story did **not** replicate
and is retracted.

## What drives each number

- **Researcher is the routing thesis, proven.** Same questions, similar
  step counts (12 vs 11) — but Haiku served every step instead of Sonnet,
  so the session cost a fifth as much *and* finished faster. Structural,
  not luck: purely the model price ratio.
- **Builder is the frontier premium, also structural.** Step counts
  identical (13 vs 13), output tokens nearly so — the entire gap is the
  scoping prompt going to Opus (4 steps) instead of Sonnet, plus cache
  write of 32k vs 14k tokens: switching models mid-session (Opus plan →
  Sonnet build) rebuilds the cache prefix — the cache-discipline cost
  made visible. Opus planning was chosen deliberately for quality; this
  is its price tag, about 7 cents on a session like this.
- **Incident premium is real but smaller and now explained: +33%, not
  +70%.** Same model, same average steps — but each plugin step costs
  more, and the token split says why: cache *writes*. The plugin's
  session machinery (task state, per-phase catalogs, report context)
  churns the cached prefix, and cache writes are the expensive token
  class — e.g. run 1 wrote 10.2k cache tokens vs the control's 4.7k.
  That ~$0.01/run is the measurable price of the bookkeeping itself on
  work where routing doesn't change the model.
- **The parked gap showed up in real money:** profile 1's
  footer-concepts lookup stayed on Sonnet in the treatment (continuity
  held it on the task) — the detour-routing case, costing roughly 5×
  what a Haiku detour would have for that turn.

## Jev spend (corrected)

The first run reported Jev cost as $0.00 — the log-parse regex missed
the log's format (`cost=0.0000483`, no `$`, `=` before the number). The
regex is fixed in this PR (`cost=\$?...`). Re-parsed from the saved run
logs: T1 $0.000170 (5 calls), T2 $0.000105 (2), T2b $0.000105, T2c
$0.000105, T3 $0.000133 (4) — **$0.0006 across all five treatment runs
combined**, i.e. the original "bounded under $0.001" claim holds and
Jev moves nothing in the totals above.

## Results — profile 4, the ratchet line (Dec 8, 2026)

Treatment ran twice, consistently: **T4 $0.2967** (13 steps: Opus ×3,
Haiku ×3, Sonnet ×7) and **T4b $0.3117** (14 steps: Opus ×2, Haiku ×4,
Sonnet ×8) — within 5% of each other. Two things worth noting:

- The trap is *partial* under today's plugin, not total: in both runs
  some follow-ups broke away as new tasks and reached Haiku (3–4 steps),
  and Opus only served the escalation turn (2–3 steps). Decision 29's
  ratchet targets the remainder — the follow-ups that stay glued to the
  task and inherit its model.
- The treatment's cost is dominated by cache-write churn from its model
  switches (T4b wrote ~96k cache tokens), the same bookkeeping tax as
  the incident profile.

**The first control pair was invalid and is not reported as a result.**
It ran all-Sonnet: the harness's model-pick call used the wrong request
shape for the V2 API (flat `{"modelID", "providerID"}` → HTTP 400,
swallowed by the harness's error handling), so the control user never
actually picked Opus. The same bug meant S25's "explicit pick" baseline
never picked either, and the per-prompt serving-model snapshots in both
harnesses read a message list that lags in-flight turns (all-Sonnet
readings everywhere). All three defects are fixed in the harness
(nested pick body + status assertion, serving models attributed from
the final message list grouped by turn, tier-based expectations in
S24/S25).

**Corrected control pair (fixed harness, n=2): C4 $0.1525** (14 steps:
Opus ×9, Sonnet ×5) and **C4b $0.1795** (12 steps: Opus ×8, Sonnet ×4)
— average **$0.166**, against the treatment's **$0.304** average. Read
that again: on the ratchet line, today's plugin costs ~83% *more* than
the user who picks Opus and never switches back. The stuck user pays
Opus rates but keeps one warm cache (~15k cache-write tokens); the
plugin's own switches — escalation, breakaway detours, returns — burn
~96k cache-write tokens, more than the Haiku steps save. This is the
cache-discipline constraint biting the plugin itself, and it sets
decision 29's real bar: the ratchet only pays if its switches are
rarer and more deliberate than the switching the plugin already does.
A detour that flutters will lose money exactly the way the current
build does on this line.

## Net picture

The plugin's economics are exactly the trade the user stated on Dec 8:
cost is not the point on its own — quality of output is. It pays a
bookkeeping tax on same-model work (incident: +33%), pays a deliberate
quality premium where it escalates (builder: Opus planning), and wins
big where routing de-escalates (researcher: −78%). Whether it's net
positive depends on a user's mix of those three — a product question,
not a metering one.

## Caveats

- n=1 per cell outside the incident repeats — LLM output varies run to
  run, so small gaps are noise; only structural gaps (a lookup on
  DeepSeek vs Sonnet, a planning turn on Opus vs Sonnet) are meaningful.
- The two conditions don't do *identical* work — the treatment may take
  a verification screenshot the control never takes, the control may
  ramble longer on Sonnet — that's not a flaw in the comparison, it *is*
  the comparison: what each setup does with the same words from the same
  user.
