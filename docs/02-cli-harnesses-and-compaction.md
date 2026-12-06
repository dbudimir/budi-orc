# CLI Harnesses, Architecture & Auto-Compaction

## The 3-Layer Open Stack

Unlike bundled tools (such as Cursor / Grok Build), an open CLI setup cleanly separates three layers:

1. **The Model (Claude, GPT, Gemini, DeepSeek):** Stateless reasoning engine. Text and tool definitions in; text and tool calls out.
2. **The Gateway (OpenRouter):** API plumbing. Normalizes 600+ models behind one endpoint, handles BYOK auth, and passes through prompt-caching headers. Knows nothing about your repo.
3. **The Code Harness (OpenCode, Kilo Code, Cline CLI):** The local terminal runtime that manages:
   - The agent loop (executing tool calls locally and feeding outputs back).
   - File search and surgical diff editing (`ripgrep`, glob, patch/replace).
   - Shell execution, tests, and linters with permission controls.
   - LSP diagnostics (real-time TypeScript/compiler/linter feedback).
   - Project rules (`AGENTS.md`, `.cursor/rules/*.mdc`) and MCP integrations.
   - Subagents, checkpoints, and context compaction.

## How Auto-Compaction Works (Handled by the Harness)

Modern harnesses manage long-session context in two stages:

1. **Tool-Output Pruning (Zero LLM cost):** Silently strips stale, bulky tool outputs from earlier turns (e.g., 400-line test logs or old file reads) and replaces them with short stubs.
2. **Auto-Compaction (LLM summarization):** As token usage approaches the context ceiling (or when you manually trigger `/compact` or `/smol`), the harness summarizes the prior conversation into a structured handoff (goals, modified files, architectural decisions, next steps) and keeps recent turns verbatim. Because prior history is typically warm in the prompt cache, the compaction call is relatively cheap.

## Top OpenRouter-Compatible CLI Harnesses

| Feature | OpenCode | Kilo Code (CLI & IDE) | Cline CLI |
| :--- | :--- | :--- | :--- |
| **Auto-Compacting** | Yes (`compaction.auto: true`) + `/compact` | Yes (custom `%` threshold, headroom, verbatim `tail_turns`) + `/compact` | Yes (Auto Compact) + `/smol` |
| **Tool-Output Pruning** | Yes (`compaction.prune: true`) | Yes (prunes outputs outside a 40K recency window) | Yes + automatic file-read deduplication |
| **Custom Compaction Model** | Via config/plugins (`opencode-context-compress`) | Built-in (assign a cheap model strictly for summarization) | Uses active model (truncation fallback) |
| **Standout Strengths** | Fast native TUI, built-in LSP diagnostics, custom Markdown subagents, `permission.task` gating | Built-in `Auto Model` router, Architect/Code/Debug modes, codebase indexing, VS Code parity | Checkpoints (roll back to *before* a compaction), strict Plan/Act split, visual token/cost meter |
