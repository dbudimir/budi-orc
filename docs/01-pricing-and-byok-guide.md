# Pricing & BYOK Guide: $200 Cursor / Grok Build vs. OpenRouter

## The Catch with Cursor / Grok Build Ultra ($200/mo)

Following SpaceX/xAI's acquisition of Cursor and its rebrand to **Grok Build**, the individual plans (Plus $8, Premium $30, Super $100, **Ultra $200/mo** or $2,000/yr) changed a key rule:

- The **$200 Ultra weekly pool (50x Plus)** only covers Grok and Cursor's own models (Grok 4.7, 4.6, 4.5, and Composer 2.5).
- **Third-party models (Claude, GPT, Gemini)** are excluded from the included pool and must be paid for separately via prepaid credits at API list price *on top* of the subscription (only grandfathered legacy Ultra accounts retain the older "Other Models" monthly pool).

## Side-by-Side Comparison

| Dimension | Cursor / Grok Build Ultra ($200/mo) | OpenRouter Standard ($200 Prepaid) | OpenRouter BYOK ($200 Budget) |
| :--- | :--- | :--- | :--- |
| **Billing Model** | Fixed subscription ($200/mo or $2,000/yr) | Pay-as-you-go credits (no monthly fee) | Pay-as-you-go billed directly by model labs |
| **Platform / Fee Overhead** | $0 extra on included Grok pool | **5.5%** card/bank fee (5.0% crypto); **0% token markup** | **$0 OpenRouter fee** up to $25k/mo spend |
| **Actual Model Spend per $200** | 50x Plus weekly pool *(Grok/Composer only)* | **~$189.57** in net credits *(or pay $211 for $200 credits)* | **$200.00** (100% goes to tokens) |
| **Multi-Model Switching** | Extra cost for Claude/GPT/Gemini | **600+ models** under one balance | All major labs via one unified endpoint |
| **Unused Budget Rollover** | **No** — resets weekly (use-it-or-lose-it) | **Yes** — credits roll over (valid up to 1 year) | **Yes** — pay only for actual usage |
| **Tooling Lock-In** | High — Grok Build ecosystem | **None** — works with any open-source CLI | **None** — works with any open-source CLI |

## What $200 Buys on OpenRouter (10–49 Turn CLI Coding Sessions)

| Tier | Example Models | API Price (In / Out per 1M) | Median CLI Session Cost | Sessions per ~$190 Net Credits |
| :--- | :--- | :--- | :--- | :--- |
| **Ultra-Budget** *(scouting, boilerplate, small fixes)* | GPT-6 Luna / DeepSeek V4.1 Flash | $0.10/$0.50 & $0.30/$1.20 *(half off-peak)* | ~$0.024 – $0.036 | ~5,200 – 7,800 sessions |
| **Workhorse** *(daily feature execution)* | GPT-6.1/6.2 Sol / Claude Sonnet 5.5 / Gemini 4 Hydrogen | $2.00/$10.00, $2.00/$10.00, $1.50/$7.50 | ~$0.43 – $0.76 | ~250 – 440 sessions |
| **Heavy Frontier** *(architecture, hard bugs)* | Claude Opus 5.5 | $4.00 / $20.00 | ~$1.33 – $1.60 | ~118 – 142 sessions |

**Routing multiplier:** Handling ~70% of routine work with ultra-budget/workhorse models and reserving frontier models for planning and complex refactors stretches a $200 deposit across **2–4+ months**.

## How BYOK (Bring Your Own Key) Works

1. Create direct API accounts with the labs you actually use (e.g., Anthropic, OpenAI, DeepSeek, Google).
2. Paste those provider keys into your OpenRouter dashboard under BYOK.
3. Point your CLI harness to OpenRouter with a single OpenRouter API key.

**Why use BYOK:**
- **$0 OpenRouter platform fees** up to $25,000/month in list-price spend (avoids the 5.5% credit-loading fee).
- Your own provider rate limits (often lower latency on Anthropic).
- Unified logging, model switching, and API normalization across every lab.

**Important setting:** By default, if your provider key hits a rate limit, OpenRouter falls back to its own shared capacity (billed to OpenRouter credits). Toggle **"Never use shared capacity"** on each BYOK key if you want strict direct-lab billing only.
