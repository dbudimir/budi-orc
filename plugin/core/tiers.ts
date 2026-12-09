// Tier configuration logic (decisions 20 + 23): the /orc command's
// brain. Host-neutral and fully testable — the plugin entry only
// supplies the notice primitive and the file write. A pick is valid
// only if the slug is in the tier's pool (comparable-only, enforced
// by construction). Form-free since decision 23: the 2.4.5 TUI never
// rendered the session forms the original /tier picker depended on.

export interface TierConfig {
  active: string
  pool: string[]
  fallbacks?: string[]
}
export interface ModelsConfig {
  tiers: Record<string, TierConfig>
  [k: string]: unknown
}

export const TIER_NAMES = ["scout", "workhorse", "frontier"]

export function formatTierSummary(models: ModelsConfig): string {
  return TIER_NAMES.map((name) => {
    const t = models.tiers[name]
    if (!t) return `${name}: (not configured)`
    return `${name}: active ${t.active} · pool ${t.pool.join(", ")}`
  }).join("\n")
}

/** Parse a /tier argument: a tier name, or undefined for the overview. */
export function parseTierArg(text: string): string | undefined {
  const m = text.toLowerCase().match(/\b(scout|workhorse|frontier)\b/)
  return m?.[1]
}

export type TierPickResult =
  | { ok: true; tier: string; slug: string; models: ModelsConfig }
  | { ok: false; reason: string }

/** Resolve a user's model query against a tier's pool: an exact slug,
 *  or a unique case-insensitive substring ("haiku" → the pool's Haiku
 *  slug). Ambiguity and absence are reported, never guessed. */
export function resolvePoolPick(models: ModelsConfig, tier: string, query: string): { ok: true; slug: string } | { ok: false; reason: string } {
  const t = models.tiers[tier]
  if (!t) return { ok: false, reason: `unknown tier: ${tier}` }
  const q = query.trim().toLowerCase()
  if (!q) return { ok: false, reason: "no model given" }
  const exact = t.pool.find((s) => s.toLowerCase() === q)
  if (exact) return { ok: true, slug: exact }
  const hits = t.pool.filter((s) => s.toLowerCase().includes(q))
  if (hits.length === 1) return { ok: true, slug: hits[0] }
  if (hits.length === 0) return { ok: false, reason: `"${query}" is not in the ${tier} pool (pool: ${t.pool.join(", ")}). Only pool members can be activated — add it to the pool in config/models.json first.` }
  return { ok: false, reason: `"${query}" matches more than one pool member: ${hits.join(", ")} — be more specific.` }
}

export type OrcArgs =
  | { kind: "status" }
  | { kind: "off" }
  | { kind: "on" }
  | { kind: "tier-show"; tier?: string }
  | { kind: "tier-set"; tier: string; query: string }

/** Parse /orc arguments (the text after the command name; a leading
 *  "/orc" is tolerated since hosts differ on what they pass). */
export function parseOrcArgs(text: string): OrcArgs {
  const tokens = text
    .toLowerCase()
    .replace(/^\/?orc\b/, " ")
    .split(/\s+/)
    .filter(Boolean)
  if (tokens.length === 0 || tokens[0] === "status") return { kind: "status" }
  if (tokens[0] === "off") return { kind: "off" }
  if (tokens[0] === "on") return { kind: "on" }
  if (tokens[0] === "tier" || tokens[0] === "tiers") {
    const tier = tokens.find((t) => TIER_NAMES.includes(t))
    if (!tier) return { kind: "tier-show" }
    const rest = tokens.slice(tokens.indexOf(tier) + 1)
    if (rest.length === 0) return { kind: "tier-show", tier }
    return { kind: "tier-set", tier, query: rest.join("-") }
  }
  const tier = tokens.find((t) => TIER_NAMES.includes(t))
  if (tier) return { kind: "tier-show", tier }
  return { kind: "status" }
}

/**
 * Which models config a turn resolves its tier from (decision 32):
 * the session's snapshot — UNLESS the turn begins a new task, in
 * which case the live config, so an /orc tier pick lands at the
 * next task boundary instead of only in brand-new sessions (the
 * field-harvest defect: a frontier pick sat unused for the life of
 * the session that made it). Continuations and phase advances pass
 * beginsNewTask=false and keep the snapshot the task started with:
 * cache discipline is about mid-task churn, and a new task pays a
 * fresh context build anyway.
 */
export function modelsForTurn(snapshot: ModelsConfig, current: ModelsConfig, beginsNewTask: boolean): ModelsConfig {
  return beginsNewTask ? current : snapshot
}

export function formatTierDetail(models: ModelsConfig, tier: string): string {
  const t = models.tiers[tier]
  if (!t) return `${tier}: (not configured)`
  return `${tier}:\n  active: ${t.active}\n  pool: ${t.pool.join(", ")}${t.fallbacks?.length ? `\n  fallbacks: ${t.fallbacks.join(", ")}` : ""}\nSet with: /orc tier ${tier} <model> (full slug or a unique part of one, e.g. "haiku")`
}

export const ORC_USAGE = [
  "usage:",
  "  /orc                              status (tiers, key source)",
  "  /orc tier                         all tiers and pools",
  "  /orc tier <tier>                  one tier in detail",
  "  /orc tier <tier> <model>          set the tier's active model from its pool",
  "  /orc off                          turn orc off — prompts pass through untouched",
  "  /orc on                           turn orc back on",
  "Picks write config/models.json and apply from your next task (decision 32).",
].join("\n")

export function applyTierPick(models: ModelsConfig, tier: string, slug: string): TierPickResult {
  const t = models.tiers[tier]
  if (!t) return { ok: false, reason: `unknown tier: ${tier}` }
  if (slug === t.active) return { ok: false, reason: `${slug} is already the active ${tier} model` }
  if (!t.pool.includes(slug)) {
    return { ok: false, reason: `${slug} is not in the ${tier} pool — only pool members can be activated (add it to the pool in config first)` }
  }
  const next: ModelsConfig = {
    ...models,
    tiers: { ...models.tiers, [tier]: { ...t, active: slug } },
  }
  return { ok: true, tier, slug, models: next }
}
