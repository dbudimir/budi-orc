import { describe, expect, test } from "bun:test"
import { applyTierPick, formatTierSummary, parseTierArg, type ModelsConfig } from "./tiers"

const models: ModelsConfig = {
  tiers: {
    scout: { active: "deepseek/deepseek-v4.1-flash", pool: ["anthropic/claude-haiku-5.5", "openai/gpt-6-luna"] },
    workhorse: { active: "anthropic/claude-sonnet-5.5", pool: ["openai/gpt-6.2-sol"] },
    frontier: { active: "anthropic/claude-opus-5.5", pool: ["google/gemini-4-neon"] },
  },
}

describe("decision 20: /tier logic", () => {
  test("summary shows active + pool per tier", () => {
    const s = formatTierSummary(models)
    expect(s).toContain("scout: active deepseek/deepseek-v4.1-flash")
    expect(s).toContain("pool anthropic/claude-haiku-5.5, openai/gpt-6-luna")
  })

  test("arg parsing finds a tier name or nothing", () => {
    expect(parseTierArg("scout")).toBe("scout")
    expect(parseTierArg("please use Workhorse")).toBe("workhorse")
    expect(parseTierArg("")).toBeUndefined()
  })

  test("a pool pick applies; a non-pool pick is refused with the reason", () => {
    const ok = applyTierPick(models, "scout", "anthropic/claude-haiku-5.5")
    expect(ok.ok).toBe(true)
    if (ok.ok) expect(ok.models.tiers.scout.active).toBe("anthropic/claude-haiku-5.5")
    const bad = applyTierPick(models, "scout", "openai/gpt-6.2-astra")
    expect(bad.ok).toBe(false)
    if (!bad.ok) expect(bad.reason).toContain("not in the scout pool")
    // original config untouched
    expect(models.tiers.scout.active).toBe("deepseek/deepseek-v4.1-flash")
  })
})
