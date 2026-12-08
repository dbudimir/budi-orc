import { describe, expect, test } from "bun:test"
import { buildTaskReport, CostLedger, formatCostLine } from "./report"

describe("12 cost line", () => {
  test("formats a one-line token + cost note", () => {
    const line = formatCostLine(
      { sessionID: "s1", input: 120, output: 450, cacheRead: 5860, cacheWrite: 0, cost: 0.00061 },
      "anthropic/claude-haiku-4.5",
    )
    expect(line).toContain("in 120")
    expect(line).toContain("cache read 5860")
    expect(line).toContain("$0.000610")
  })

  test("the ledger accumulates a session total across steps", () => {
    const l = new CostLedger()
    l.add({ sessionID: "s1", input: 10, output: 20, cacheRead: 100, cacheWrite: 50, cost: 0.001 })
    l.add({ sessionID: "s1", input: 5, output: 7, cacheRead: 200, cacheWrite: 0, cost: 0.0005 })
    const t = l.total("s1")!
    expect(t.steps).toBe(2)
    expect(t.cost).toBeCloseTo(0.0015)
    expect(l.totalLine("s1")).toContain("session total")
  })
})

describe("buildTaskReport (13)", () => {
  test("report carries route chain, catalog, visual outcome, and cost", () => {
    const r = buildTaskReport({
      brief: "add a dark-mode toggle to the settings page",
      route: "executor", tier: "workhorse", model: "anthropic/claude-sonnet-5.5",
      catalogHash: "cat-abc", visual: "capture",
      costLine: "cost line: model · in 100 · out 50 · cache read 10 · cache write 0 · $0.001000 · steps 2 (session total)",
    })
    expect(r).toContain("add a dark-mode toggle")
    expect(r).toContain("executor → tier workhorse → anthropic/claude-sonnet-5.5")
    expect(r).toContain("Visual capture:** capture")
    expect(r).toContain("$0.001000")
  })
})
