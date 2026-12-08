# 13 — End-to-end: the worked example, for real

**Depends on:** everything (00–12). **Status: final acceptance.**

## The run

You type: *"add a dark-mode toggle to the settings page."*

Expected flow, exactly as the parent plan's diagram shows:

1. Rules can't settle it (UI work, unclear scope) → Jev picks the designer
   chain.
2. The proposal shows `scout → designer → executor`, frontier/workhorse
   tiers, and asks about visual capture — in this run: screenshots
   approved, designer loop skipped.
3. Jev prunes the tool catalog per phase; catalogs lock.
4. Flash briefs the settings code → Opus specs the toggle → Jev's plan
   gate passes the spec.
5. Sonnet implements it → Jev triages verification to targeted tests +
   type-check → verification runs.
6. Screenshots are captured and attached.
7. The report lands with: files changed, verification results, the
   screenshots for the user to verify, the token + cost line, the cache
   tokens per phase, and the full Jev decision log.

## Done when

- The run completes with no manual intervention beyond the proposal and
  the visual-capture answer.
- Every artifact named above is present in the report.
- A second run of a follow-up prompt ("make the toggle remember the
  choice") continues the same task on the same model with an identical
  prefix hash (continuity + cache working together).

## Infrastructure additions (decision 21, Dec 7, 2026)

- **Central local log.** All plugin log lines (Jev answers, routes,
  continuity, shadow disagreements, tuning cases) go to
  `~/.local/share/budi-orc/budi-orc.log` — one file across all
  projects, each line tagged with its project directory. Per-project
  `budi-orc.log` files are retired. Fully local, plain text, never
  uploaded; the minimized-packet rule is unchanged.
- **Persisted session state.** 04's per-session state (active task,
  catalog hash, files in play, open loops) is written to
  `~/.local/share/budi-orc/sessions.json` on every change and reloaded
  at plugin start, so continuity survives an OpenCode restart. State
  that fails to load or fails validation is treated as state
  uncertainty (04 item 5: ask, never guess).
- **Done-when additions:** a session continued across a plugin restart
  keeps its task and catalog hash; log lines from two different
  project directories land in the one central file with correct
  project tags.
- **Log growth (measured Dec 7, 2026):** a live turn logs ~850 bytes
  (the Jev answers JSON is the longest line, ~560 B). At a heavy
  100 prompts/day that is ~2.5 MB/month, ~30 MB/year of plain text —
  no rotation needed for size alone, but the writer rolls monthly
  (`budi-orc-YYYY-MM.log`) so files stay greppable and archivable, and
  old months compress ~10:1 if the user ever cares.

## Completion record (Dec 7, 2026)

**Status: Done.** 90/90 core tests. The worked example ran for real in
a fixture settings app, after three bugs were found and fixed — all
three were in seams no earlier live run had exercised:

1. **The 500 (the important one).** Every `holdAndAsk` call site in
   the plugin entry passed an object (`{question, options}`), but the
   adapter's contract is positional (`sessionID, title,
   options[{value,label}]`). Passing the object as the form title
   threw inside form creation and the prompt hook returned 500. It
   never fired before because no earlier live run ever reached an
   ask — continuity always resolved by rule or Jev. Fixed at all four
   call sites (continuity ask, visual ask, both /tier forms). Lesson
   recorded: the entry file is not covered by the core test suite's
   type discipline; live runs are the only thing that caught this.
2. **/tier 400.** The driver's command payload was the wrong shape:
   the V2 session command input is `{name, text}`, not
   `{command, arguments}` (verified in the installed client types).
   The plugin's registration was correct.
3. **Capture in the test harness.** `playwright-core` is an ESM
   import, so NODE_PATH cannot supply it; the sidecar must run where
   the package is installed. Known packaging requirement for the
   shipped plugin: install.sh / docs must place playwright-core
   alongside the sidecar (its header already declares the dependency).

**Live evidence (fixture app, pinned 2.4.5):**
- "add a dark-mode toggle to the settings page" → visual ask form
  fired, answered capture → routed executor → Sonnet (Jev route
  p=0.93, bundle edit p=0.91) → dark mode implemented in index.html,
  app.js, and styles.css; capture produced capture.png (21.9 KB) +
  capture.webm (61 KB) of the result.
- "also make the toggle remember the choice in localStorage" →
  continuity continue via rule (references the toggle), same model,
  catalog locked; localStorage added.
- `/tier scout` → pool form → picked anthropic/claude-haiku-5.5 →
  config/models.json rewritten, logged as applying to new sessions.
- Serve restarted → "sessions restored: 1" → the same session's next
  prompt continued the same task with the same catalog hash
  (decision 21 persistence proven across a plugin restart).
- "new task: write a haiku about caching" → the dark-mode task's
  report was written to the central data dir: route chain, catalog
  hash, visual: capture, and the session cost ledger ($0.049114,
  2 steps at close).
- Two projects' lines land in the one central monthly log with
  project tags (unit-tested); corrupt session state loads as empty
  (unit-tested).
