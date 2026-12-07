# 02 — Model tiers config

**Depends on:** 01 (verified slugs). **Status: build step.**

## What

Work is organized into three capability tiers — **small, medium, large** —
and every family offers a model at each size. Each tier is pinned to one
*active* model in config, with a *pool* of comparable models it can be
swapped through at any time. Each tier in config is
`{ active: <slug>, pool: [<comparable slugs>] }`.

**Family table** (slugs verified by 01 against the live catalog, Dec 7, 2026):

| Family | Small (scout) | Medium (workhorse) | Large (frontier) |
| :--- | :--- | :--- | :--- |
| Claude | `anthropic/claude-haiku-5.5` | `anthropic/claude-sonnet-5.5` | `anthropic/claude-opus-5.5` |
| OpenAI | `openai/gpt-6-luna` | `openai/gpt-6.2-sol` | `openai/gpt-6.2-astra` |
| Google | `google/gemini-3.8-flash` (flash-class; the Gemini 4 line has no small) | `google/gemini-4-hydrogen` | `google/gemini-4-neon` |
| DeepSeek / open | `deepseek/deepseek-v4.1-flash` | open-model pool | — |

**Starting pins — "Best of Breed" (chosen Dec 6, 2026):**

- **Scout: DeepSeek V4.1 Flash** (pool: Haiku 5.5, GPT-6 Luna). **DeepSeek
  is only the default:** the scout tier is user-pinned exactly like every
  other tier — nothing hardcodes it, and swapping the scout to any
  comparable pool model (e.g. Haiku, for code the user would rather keep
  with another provider) is the same one-line config change as any tier.
- **Workhorse: Claude Sonnet 5.5** (pool: GPT-6.1/6.2 Sol, Gemini 4
  Hydrogen). This tier carries ~70% of token volume.
- **Frontier: Claude Opus 5.5** (pool: Gemini 4 Neon, GPT-6.2). Planning
  and design stay on Opus; Neon is the alternate for second opinions and
  very-large-context planning passes.

## Rules

- The router (rules + Jev) chooses the **tier**, never the model. Which
  model fills a tier is the user's call, changed only by editing config.
- Pools hold only *comparable* models, so a swap never silently changes
  what a tier can do.
- Swaps take effect at a clean boundary (new session or post-`/compact`),
  per cache discipline (11) — cycling mid-session torches the prompt cache.
- No `openrouter/auto`, no cross-model price sorting. Provider settings may
  prefer a provider *for the pinned model*, but the model itself is never
  substituted for a cheaper one. Cheapest is an input, never the objective.

## Test / done when

- Config expresses all three tiers as `{active, pool}` with the Best of
  Breed pins and validates.
- A pool swap is a one-line edit, takes effect on the next session, and
  the verify script (01) still passes afterwards.

## Configuration interface (decision 20, Dec 7, 2026)

- `/tier` — shows the three tiers, each tier's active model, and its pool.
- `/tier <tier>` — opens a session form listing that tier's pool; the
  pick is written to `config/models.json` and takes effect on the next
  session. Only pool members are offered (comparable-only by
  construction). Adding a model to a pool stays a deliberate config
  edit, verified by the 01 script.
- Storage stays `config/models.json`; no TUI panel; the tier-cycling
  CLI remains a backlog item.

## Completion record (Dec 7, 2026)

- **Done.** `config/models.json` expresses all three tiers as
  `{active, pool}` with the Best of Breed pins; the 01 verify script
  passes against it.
- **Swap proof (live, Dec 7, 2026):** with the 03 plugin reading this
  config, a pure question dispatched to the scout pin
  (`deepseek/deepseek-v4.1-flash`); after a one-line swap of scout's
  active to `anthropic/claude-haiku-5.5`, the next session's identical
  question dispatched to Haiku. Swaps take effect on the next session,
  per the boundary rule.
- The `/tier` command + form picker (decision 20) is specced above and
  tracked as this subtask's remaining build item; the config format it
  writes is the one verified here.
