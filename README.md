# budi-orc

**budi-orc** (budi orchestrator) — a multi-model coding setup on OpenCode + OpenRouter.
Cheap models scout, frontier models plan and design, a workhorse model executes.
Built to stretch a $200 metered budget without dumbing down the work.

**Status: planning round.** Start with [PLAN.md](PLAN.md) for the overview, critique,
and decisions, then [plans/initial-build.md](plans/initial-build.md) — the first build,
which is the current focus. Deferred ideas live in [plans/backlog.md](plans/backlog.md).

## Layout

```text
config/
  opencode.json        # global OpenCode config (orchestrator is the default agent)
  agents/              # orchestrator, scout, planner, designer, executor
docs/                  # pricing/BYOK guide, harness notes, routing & cache playbook
plans/                 # initial-build.md (the focus) and backlog.md (enhancements)
install.sh             # backs up ~/.config/opencode, then installs the config
```

## Install (v0 kit)

```bash
./install.sh
```

Then launch `opencode`, run `/connect`, choose OpenRouter, and paste your API key.
Run `/models` to confirm the model slugs in `config/agents/` match your account —
see plans/initial-build/01-verify-script.md for why that verification is about to become a script.
