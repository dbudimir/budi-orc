import { describe, expect, test } from "bun:test"
import { CostLedger, formatCostLine } from "./report"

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
