import { describe, expect, test } from "bun:test"
import { applyTierPick, formatTierSummary, modelsForTurn, parseOrcArgs, parseTierArg, resolvePoolPick, type ModelsConfig } from "./tiers"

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

describe("decision 32: tier picks land at the next task boundary", () => {
  const picked: ModelsConfig = {
    tiers: { ...models.tiers, frontier: { ...models.tiers.frontier, active: "google/gemini-4-neon" } },
  }
  test("a new-task turn resolves from the live config (the pick lands)", () => {
    expect(modelsForTurn(models, picked, true)).toBe(picked)
    expect(modelsForTurn(models, picked, true).tiers.frontier.active).toBe("google/gemini-4-neon")
  })
  test("continuations and phase advances keep the session snapshot", () => {
    expect(modelsForTurn(models, picked, false)).toBe(models)
    expect(modelsForTurn(models, picked, false).tiers.frontier.active).toBe("anthropic/claude-opus-5.5")
  })
  test("no pick since the snapshot: both choices are the same config", () => {
    expect(modelsForTurn(models, models, true)).toBe(models)
  })
})

describe("decision 23: /orc parsing and pool resolution", () => {
  test("parseOrcArgs covers the subcommand shapes", () => {
    expect(parseOrcArgs("")).toEqual({ kind: "status" })
    expect(parseOrcArgs("/orc")).toEqual({ kind: "status" })
    expect(parseOrcArgs("tier")).toEqual({ kind: "tier-show" })
    expect(parseOrcArgs("tier scout")).toEqual({ kind: "tier-show", tier: "scout" })
    expect(parseOrcArgs("tier scout anthropic/claude-haiku-5.5")).toEqual({ kind: "tier-set", tier: "scout", query: "anthropic/claude-haiku-5.5" })
    expect(parseOrcArgs("tier scout haiku")).toEqual({ kind: "tier-set", tier: "scout", query: "haiku" })
    expect(parseOrcArgs("tier scout claude haiku")).toEqual({ kind: "tier-set", tier: "scout", query: "claude-haiku" })
    expect(parseOrcArgs("off")).toEqual({ kind: "off" })
    expect(parseOrcArgs("/orc off")).toEqual({ kind: "off" })
    expect(parseOrcArgs("on")).toEqual({ kind: "on" })
  })
  test("resolvePoolPick: exact, unique substring, ambiguous, absent", () => {
    expect(resolvePoolPick(models, "scout", "anthropic/claude-haiku-5.5")).toEqual({ ok: true, slug: "anthropic/claude-haiku-5.5" })
    expect(resolvePoolPick(models, "scout", "haiku")).toEqual({ ok: true, slug: "anthropic/claude-haiku-5.5" })
    const amb = resolvePoolPick(models, "scout", "l")
    expect(amb.ok).toBe(false)
    if (!amb.ok) expect(amb.reason).toContain("more than one")
    const absent = resolvePoolPick(models, "scout", "llama")
    expect(absent.ok).toBe(false)
    if (!absent.ok) expect(absent.reason).toContain("not in the scout pool")
  })
  test("a resolved pick applies through applyTierPick", () => {
    const r = resolvePoolPick(models, "scout", "haiku")
    expect(r.ok).toBe(true)
    if (r.ok) {
      const applied = applyTierPick(models, "scout", r.slug)
      expect(applied.ok).toBe(true)
      if (applied.ok) expect(applied.models.tiers.scout.active).toBe("anthropic/claude-haiku-5.5")
    }
  })
})
