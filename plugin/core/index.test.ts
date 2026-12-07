// Done-when evidence for subtask 03: explicit intent and rule routes
// make ZERO decider calls; only rule-rejected prompts reach the decider,
// and only with their eligible routes attached.
import { expect, test } from "bun:test"
import { routePrompt } from "./index"
import type { RulesConfig } from "./types"

const cfg: RulesConfig = await Bun.file(new URL("../../config/rules.json", import.meta.url)).json()

function countingDecider() {
  const calls: { eligible: string[] }[] = []
  const fn = async (_ctx: unknown, eligible: string[]) => {
    calls.push({ eligible })
    return { route: eligible[0] ?? "scout" }
  }
  return { fn, calls }
}

test("@agent mention: zero decider calls", async () => {
  const d = countingDecider()
  const r = await routePrompt({ text: "@planner design a caching strategy" }, cfg, d.fn as never)
  expect(r.deciderCalled).toBe(false)
  expect(d.calls.length).toBe(0)
})

test("visual flag on an explicit route: zero decider calls", async () => {
  const d = countingDecider()
  const r = await routePrompt({ text: "@designer mock this up with visuals" }, cfg, d.fn as never)
  expect(r.deciderCalled).toBe(false)
  expect(d.calls.length).toBe(0)
})

test("rule route (small edit): zero decider calls", async () => {
  const d = countingDecider()
  const r = await routePrompt({ text: "rename `getUser` to `fetchUser` in src/api.ts" }, cfg, d.fn as never)
  expect(r.deciderCalled).toBe(false)
  expect(d.calls.length).toBe(0)
})

test("sensitive-file veto: decider consulted once, eligible routes attached", async () => {
  const d = countingDecider()
  const r = await routePrompt({ text: "update the version in package.json to 2.0.0" }, cfg, d.fn as never)
  expect(r.deciderCalled).toBe(true)
  expect(d.calls.length).toBe(1)
  expect(d.calls[0].eligible.length).toBeGreaterThan(0)
  expect(r.decidedRoute).toBeDefined()
})
