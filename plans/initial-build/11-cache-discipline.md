# 11 — Cache discipline: Jev everywhere, cache-safe

**Depends on:** 00 (spike demo e). **Validates:** 06 (pruning), 02 (tier
swaps), 04 (continuity). **Status: build step + end-to-end validation.**

## The problem

Tool definitions and the system prompt form the cached prompt prefix.
Change either one mid-session — a different tool catalog, a different
model — and the cache invalidates: the next call re-pays full price for
the whole prefix (Anthropic's documented behavior; prefix hierarchy is
tools → system → messages). A fluttering tool selection would cost more
in cache misses than pruning ever saves. So Jev may *decide* often, but
the system may only *change* rarely.

## The rules

1. **Decide once per phase, then lock.** The tool catalog for an agent is
   chosen when that agent's phase starts (scout / planner / designer /
   executor) and is frozen for the life of that agent session. Jev is not
   re-asked per turn, and its answer is not re-applied per turn.
2. **Change only at clean boundaries.** New session, phase change,
   post-`/compact`, or an explicit tier/model swap. Those are the moments
   the cache is being rebuilt anyway.
3. **Prune in coarse bundles, not individual tools** (see 06).
4. **Deterministic serialization.** The catalog is emitted in a canonical
   order with identical formatting every time. No timestamps, no random
   ordering, no whitespace drift — byte-identical prefixes are what get
   cached.
5. **Cache the decisions themselves.** Jev's routing/pruning answers are
   stored per session (and keyed by agent + route for reuse), so repeat
   turns reuse the prior decision instead of re-rolling it.
6. **A missing tool does not trigger a mid-session swap.** The agent
   finishes or fails the turn, logs the miss, and the catalog is widened
   at the *next boundary* — or, if the task truly can't continue, the
   phase restarts once with the full catalog: one deliberate rebuild
   rather than repeated flutter.
7. **Sticky models, same rule.** A tier's pinned model does not change
   inside a phase (02), and briefs — not transcripts — cross phase
   boundaries, so each phase's prefix stays small and stable.
8. **Measure it.** The executor's report logs cache read/write tokens per
   phase from the provider usage data. If the cache hit rate drops after
   a change, that change is suspect by default.

Also from the v0 cleanup: drop the "don't pause" rule (it optimized the
user's thinking time for a 5-minute cache TTL), and prefer the longer
Anthropic cache TTL where OpenRouter offers it.

## Known limit

This discipline is Anthropic-shaped. Other families cache differently,
and OpenRouter may switch the underlying provider for the same pinned
model — a backlogged spike (see backlog.md). In the conditions that
matter we do not change models mid-session, which keeps the exposure small.

## Test / done when

- A multi-turn fixture session with a locked catalog shows cache reads on
  turns 2+; the same session with a mid-session catalog change shows the
  rebuild cost — both recorded from provider usage data.
- A mid-session turn provably reuses the locked catalog (same prefix hash
  across turns).
- Cache tokens appear per phase in the executor's report.
- The "don't pause" advice is gone from docs/config everywhere it appeared.
