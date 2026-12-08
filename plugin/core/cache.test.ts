import { describe, expect, test } from "bun:test"
import { CatalogState, DecisionCache, canApplyChange, prefixHash, serializeCatalog, summarizeUsage } from "./cache"

describe("11 cache discipline", () => {
  test("canonical serialization is order-independent and byte-stable", () => {
    expect(serializeCatalog(["write", "read", "edit"])).toBe(serializeCatalog(["edit", "read", "write"]))
    expect(prefixHash(["read", "edit"])).toBe(prefixHash(["edit", "read"]))
    expect(prefixHash(["read", "edit"])).not.toBe(prefixHash(["read", "edit", "shell"]))
  })

  test("changes apply only at clean boundaries", () => {
    for (const e of ["new-session", "phase-change", "post-compact", "explicit-swap"] as const) {
      expect(canApplyChange(e).allowed).toBe(true)
    }
    expect(canApplyChange("mid-phase").allowed).toBe(false)
  })

  test("decisions are cached per session + agent + route", () => {
    const dc = new DecisionCache()
    dc.set("s1", "executor", "executor", "edit-shell")
    expect(dc.get("s1", "executor", "executor")).toBe("edit-shell")
    expect(dc.get("s1", "executor", "scout")).toBeUndefined()
    expect(dc.get("s2", "executor", "executor")).toBeUndefined()
  })

  test("missing tool: widen at boundary, one full restart if blocked, then fail", () => {
    const cs = new CatalogState()
    expect(cs.onMissingTool("webfetch", false).action).toBe("widen-at-boundary")
    expect(cs.widenAtNextBoundary).toBe(true)
    expect(cs.onMissingTool("webfetch", true).action).toBe("restart-phase-full")
    expect(cs.onMissingTool("webfetch", true).action).toBe("fail-turn")
  })

  test("per-phase usage summary computes hit rates", () => {
    const s = summarizeUsage([
      { phase: "scout", cacheRead: 5000, cacheWrite: 1000, inputTokens: 6000 },
      { phase: "executor", cacheRead: 5800, cacheWrite: 200, inputTokens: 6000 },
    ])
    expect(s.perPhase[0].hitRate).toBe(0.833)
    expect(s.totals.cacheRead).toBe(10800)
    expect(s.totals.hitRate).toBe(0.9)
  })
})
