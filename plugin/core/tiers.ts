// Tier configuration logic (decision 20): the /tier command's brain.
// Host-neutral and fully testable — the plugin entry only supplies the
// form primitive and the file write. A pick is valid only if the slug
// is in the tier's pool (comparable-only, enforced by construction).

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
