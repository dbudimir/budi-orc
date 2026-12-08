// Cache discipline (subtask 11): Jev may DECIDE often; the system may
// only CHANGE rarely. Catalogs and models change only at clean
// boundaries; serializations are canonical (byte-identical prefixes);
// decisions are cached per session; a missing tool widens the catalog
// at the next boundary — or restarts the phase once with the full
// catalog — never flutters mid-phase. Usage is accounted per phase.

/** Canonical serialization of a tool catalog: sorted, stable, no drift. */
export function serializeCatalog(tools: string[]): string {
  return [...tools].sort().join("\n")
}

export function prefixHash(tools: string[]): string {
  const h = new Bun.CryptoHasher("sha256")
  h.update(serializeCatalog(tools))
  return `px-${h.digest("hex").slice(0, 12)}`
}

export type BoundaryEvent = "new-session" | "phase-change" | "post-compact" | "explicit-swap" | "mid-phase"

export function canApplyChange(event: BoundaryEvent): { allowed: boolean; reason: string } {
  if (event === "mid-phase") {
    return { allowed: false, reason: "mid-phase change would invalidate the cached prefix — deferred to the next clean boundary" }
  }
  return { allowed: true, reason: `${event} is a clean boundary (the cache is being rebuilt anyway)` }
}

/** Jev decisions cached per session, keyed by agent + route (rule 5). */
export class DecisionCache {
  private store = new Map<string, string>()
  private key(sessionID: string, agent: string, route: string): string {
    return `${sessionID}::${agent}::${route}`
  }
  get(sessionID: string, agent: string, route: string): string | undefined {
    return this.store.get(this.key(sessionID, agent, route))
  }
  set(sessionID: string, agent: string, route: string, decision: string): void {
    this.store.set(this.key(sessionID, agent, route), decision)
  }
}

/** Missing-tool protocol (rule 6): log the miss, widen at the next
 *  boundary; if the task truly cannot continue, restart the phase ONCE
 *  with the full catalog. */
export class CatalogState {
  widenAtNextBoundary = false
  private restartUsed = false
  misses: string[] = []

  onMissingTool(tool: string, taskBlocked: boolean): { action: "widen-at-boundary" | "restart-phase-full" | "fail-turn"; reason: string } {
    this.misses.push(tool)
    if (!taskBlocked) {
      this.widenAtNextBoundary = true
      return { action: "widen-at-boundary", reason: `tool ${tool} missed but the turn can finish; catalog widens at the next boundary` }
    }
    if (!this.restartUsed) {
      this.restartUsed = true
      return { action: "restart-phase-full", reason: `task blocked on missing tool ${tool}; phase restarts once with the full catalog (one deliberate rebuild)` }
    }
    return { action: "fail-turn", reason: `task blocked on missing tool ${tool} and the one full-catalog restart is already used` }
  }
}

export interface PhaseUsage {
  phase: string
  cacheRead: number
  cacheWrite: number
  inputTokens: number
}

/** Per-phase cache accounting for the executor's report (rule 8). */
export function summarizeUsage(events: PhaseUsage[]): { perPhase: (PhaseUsage & { hitRate: number })[]; totals: PhaseUsage & { hitRate: number } } {
  const perPhase = events.map((e) => ({
    ...e,
    hitRate: e.cacheRead + e.cacheWrite > 0 ? Math.round((e.cacheRead / (e.cacheRead + e.cacheWrite)) * 1000) / 1000 : 0,
  }))
  const totals = events.reduce(
    (acc, e) => ({
      phase: "total",
      cacheRead: acc.cacheRead + e.cacheRead,
      cacheWrite: acc.cacheWrite + e.cacheWrite,
      inputTokens: acc.inputTokens + e.inputTokens,
    }),
    { phase: "total", cacheRead: 0, cacheWrite: 0, inputTokens: 0 },
  )
  return {
    perPhase,
    totals: {
      ...totals,
      hitRate: totals.cacheRead + totals.cacheWrite > 0 ? Math.round((totals.cacheRead / (totals.cacheRead + totals.cacheWrite)) * 1000) / 1000 : 0,
    },
  }
}
