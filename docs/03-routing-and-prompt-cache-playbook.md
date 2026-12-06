# Model Routing & Prompt-Cache Efficiency Playbook

## 1. Plan with Frontier, Execute with Cheaper Models

| Phase | Token Volume | Role | Ideal Model Tier |
| :--- | :--- | :--- | :--- |
| **Scout** | Low–Medium | Grep, read files, summarize wiring | Ultra-budget (DeepSeek V4.1 Flash, GPT-6 Luna) |
| **Planner / Designer** | Low (~25–30%) | Architecture, edge cases, exact file/type specs | Frontier (Claude Opus 5.5, GPT-6.2, Gemini 4 Neon) |
| **Executor** | High (~70%+) | Apply diffs, fix imports, run tests/linters | Workhorse (Claude Sonnet 5.5, GPT-6.1 Sol) |

**Optimal 3-step pipeline:** `Cheap Scout -> Frontier Planner/Designer -> Mid/Budget Executor`.

- Cuts total build spend by **50–80%** with minimal quality drop.
- **Why the reverse fails (Cheap Planner -> Frontier Executor):** A weak plan misses constraints and edge cases, causing your expensive frontier model to burn massive token volume implementing or fighting a flawed design.
- **Escalation rule:** If the executor hits the same test or type failure twice, stop immediately and escalate to `@planner` rather than letting it loop.

## 2. Why Mid-Thread Model Switching Hurts (Prompt Cache Trap)

In a long coding session, your harness resends the entire conversation history every turn.

- **Staying sticky on one model:** Providers reuse their server-side KV cache for the unchanged prefix. Active coding loops routinely hit **90–99% cache hit rates**, cutting cached input costs dramatically (often 10% of normal input cost on Anthropic, 25–50% on OpenAI, even less on DeepSeek).
- **Toggling models mid-thread:** Model B cannot read Model A's cache. Cache hit rate drops to **0%**, latency spikes while the transcript is re-processed from scratch, and you pay full uncached input rates (plus a 1.25x cache-write surcharge on Anthropic and GPT-5.6+ models). On a 100K-token session, a single cache miss can cost as much as ~25 cache hits.
- **Secondary drawbacks:** Lost provider-side reasoning traces, style/convention drift, and forced truncation if moving to a smaller context window.

## 3. Why Subagents Solve This

| Pattern | What Crosses the Boundary | Cache Impact | Verdict |
| :--- | :--- | :--- | :--- |
| **Mid-thread model toggling** | Full 50K–100K raw transcript + tool logs | **Severe** — full cache miss every switch | Avoid |
| **Subagent handoff** (`@scout -> @planner -> @executor`) | Only a 1K–2K structured brief or spec | **Minimal** — each agent keeps its own warm cache | Best practice |
| **Boundary switch** (new session or post-`/compact`) | Clean summary or markdown handoff | **Minimal** — small prefix warms in 1 turn | Safe |

## 4. Four Rules of Thumb for Prompt Efficiency

1. **Stay sticky during execution:** Once `@executor` begins editing and running tests, keep it on one model for the full loop so it stays in the 95%+ cache-hit zone.
2. **Switch only at clean boundaries:** If you must change models mid-task, run `/compact` first—or save a short handoff note and start a fresh session.
3. **Watch idle gaps:** Anthropic's default cache TTL is **5 minutes** (OpenRouter also offers a 1-hour TTL option for Anthropic), and cache hits across providers drop sharply after 2–10 minute pauses. Batch follow-ups when deep in a large context window.
4. **Don't mutate early context mid-session:** Editing your system prompt, `AGENTS.md`, or toggling MCP tools mid-thread invalidates everything in the cache after the changed block.
