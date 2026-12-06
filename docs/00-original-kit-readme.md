# OpenCode + OpenRouter Multi-Model CLI Kit

A ready-to-use configuration bundle and reference guide for running a cost-effective, multi-model CLI coding workflow with **zero Grok lock-in**.

## What's Included

```text
opencode-openrouter-kit/
├── README.md                                  # Quickstart & daily usage guide
├── install.sh                                 # Safe installer (backs up existing config)
├── config/
│   ├── opencode.json                          # Global OpenCode config (sets orchestrator as default)
│   └── agents/
│       ├── orchestrator.md                    # Primary prompt router (GPT-6 Luna, read-only)
│       ├── scout.md                           # Cheap repo researcher (DeepSeek V4.1 Flash, read-only)
│       ├── planner.md                         # Frontier architect (Claude Opus 5.5, read-only)
│       ├── designer.md                        # Frontend UI/UX specialist (Claude Opus 5.5, read-only)
│       └── executor.md                        # Workhorse implementer (Claude Sonnet 5.5, full tools)
└── docs/
    ├── 01-pricing-and-byok-guide.md           # $200 Cursor/Grok Build vs. OpenRouter & BYOK math
    ├── 02-cli-harnesses-and-compaction.md     # 3-layer architecture, pruning, auto-compaction, CLI matrix
    └── 03-routing-and-prompt-cache-playbook.md # Scout→Planner→Executor & prompt-cache efficiency rules
```

## Quickstart (2 Minutes)

### 1. Install the Config Files
Run the included script from inside the unzipped folder (it backs up any existing `~/.config/opencode` files before copying):

```bash
chmod +x install.sh
./install.sh
```

Or copy manually:

```bash
mkdir -p ~/.config/opencode/agents
cp config/opencode.json ~/.config/opencode/opencode.json
cp config/agents/*.md ~/.config/opencode/agents/
```

### 2. Connect OpenRouter
Launch OpenCode in any project directory:

```bash
opencode
```

Inside the TUI:
1. Run `/connect`, choose **OpenRouter**, and paste your OpenRouter API key.
2. *(Recommended for $0 platform fees)* Add your direct Anthropic / OpenAI / DeepSeek API keys under **BYOK** in the OpenRouter dashboard, and enable **"Never use shared capacity"** if you want strict lab-only billing.
3. Run `/models` to confirm the exact `openrouter/...` model slugs available in your account and update any `.md` frontmatter if a slug differs.

### 3. Optional: Inherit Existing Project Rules
If your repos already use `.cursor/rules/*.mdc` or `AGENTS.md`, add an `instructions` array to `~/.config/opencode/opencode.json`:

```json
"instructions": [".cursor/rules/*.mdc", "AGENTS.md"]
```

## Daily Usage

* **Normal flow:** Start `opencode` and type your prompt normally. Because `default_agent` is set to `orchestrator`, every prompt is automatically classified:
  * `@scout` runs automatically (`allow`) to gather context cheaply.
  * `@planner`, `@designer`, and `@executor` pause with a 2-line `Route` + `Why` proposal (`ask`) before spending heavier tokens or editing files.
* **Go hands-free:** Once you trust the routing, change `ask` to `allow` under `permission.task` in `~/.config/opencode/agents/orchestrator.md`.
* **Manual override:** Prefix a prompt with `@executor`, `@planner`, `@designer`, or `@scout`, or press `Tab` to switch primary agents.
* **Keep caches warm:** Avoid toggling models mid-thread. Let each subagent finish its phase cleanly, and run `/compact` before escalating or switching roles on long sessions.
