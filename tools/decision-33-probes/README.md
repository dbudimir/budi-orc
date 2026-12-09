# Decision 33 feasibility probes

Two throwaway plugins that answer the build's open questions on a
real machine (the pinned OpenCode binary can't run in the build
environment). They are **inert** until triggered, log everything to
`~/.local/share/budi-orc/probe.log`, and come out as easily as they
go in. Plan and pass criteria: `plans/decision-33-probes.md`.

## Install

```bash
# server probe (P1: session spawn)
cp tools/decision-33-probes/orc-probe.ts ~/.config/opencode/plugins/

# TUI probe (P2 sidebar, P3 toast, P4 panel)
mkdir -p ~/.config/opencode/plugins/orc-probe-tui
cp tools/decision-33-probes/orc-probe-tui.tsx ~/.config/opencode/plugins/orc-probe-tui/tui.tsx
```

Restart OpenCode. (While you're in there: this restart also loads
the merged decision-32 build — see the last section.)

## Run

**P1 — spawn (round 2).** In any project, send the prompt:

```text
orc-probe: spawn
```

The probe replaces that turn with a one-line reply ("probe fired" —
one tiny turn on your current model) and runs the spawn sequence in
the background: create a child session → pin DeepSeek Flash on it →
read the child's model back → prompt it for a fixed token while
capturing the text-bearing events → wait → read it back → remove
it. Give it ~30 seconds, then check the log (below).

**Run it twice:** once as-is, and once after sending `/orc off`
(then `/orc on` when you're done). Round 1's child ran on Sonnet
instead of the pinned DeepSeek; the second run tells us whether
budi-orc's own router re-pinned it or the pin itself doesn't hold.

**P2 — sidebar.** Just look: with a session open, the sidebar
should show an "⬢ orc · side result ready" block with a sample
question, digest, and cost line. (If your sidebar is hidden, open
it — the probe can't and shouldn't force it.)

**P3 — toast.** From another terminal, while OpenCode is open (idle
is fine — that's the point):

```bash
touch ~/.local/share/budi-orc/probe-toast.trigger
```

A "Side result ready" toast should appear within a second or two,
fired from the file watcher, outside any turn.

**P4 — panel.** Same idea:

```bash
touch ~/.local/share/budi-orc/probe-panel.trigger
```

The session panel should open with the probe's full-text block.

## Report back

Paste (or upload) the whole probe log:

```bash
cat ~/.local/share/budi-orc/probe.log
```

plus a sentence each on P2/P3/P4: did the sidebar block render,
did the toast appear, did the panel open with the text? The log's
`SPAWN PROBE RESULT` line is the P1 verdict; the shape snippets
above it are what the build will code against.

## Remove

```bash
rm ~/.config/opencode/plugins/orc-probe.ts
rm -rf ~/.config/opencode/plugins/orc-probe-tui
rm -f ~/.local/share/budi-orc/probe-*.trigger
```

Restart OpenCode. Nothing else was touched; the child session the
probe creates is removed by the probe itself (and would show in the
log if that failed).

## While you're restarting anyway — decision 32

This restart loads the first build with the decision-32 fix. After
any work, the tells that it's live: cost lines in
`~/.local/share/budi-orc/budi-orc-YYYY-MM.log` name their model
(`cost line: anthropic/claude-sonnet-5.5 · …`), and a mid-session
`/orc tier` pick followed by a new task logs `tier pick applied at
task boundary`. A harvest exported after this restart is the first
one with exact per-model attribution.
