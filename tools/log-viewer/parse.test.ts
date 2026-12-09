import { describe, expect, test } from "bun:test"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import "./parse.js"

const { parseLog, groupTurns, summarizeTurn, collectStats } = globalThis.BudiLog

const sample = `2026-12-08T03:34:53.823Z [/Users/dbudi/code/ear-shot] budi-orc loaded; jev=not configured; sessions restored: 0; capabilities {"canHold":true}
2026-12-08T03:35:39.167Z [/Users/dbudi/code/ear-shot] prompt "line one
line two"
2026-12-08T03:35:39.168Z [/Users/dbudi/code/ear-shot] route fallback → user-selected (jev below confidence gate)
2026-12-08T03:35:39.169Z [/Users/dbudi/code/ear-shot] route user-selected — no tier pin (explicit or user-selected); dispatching as-is
2026-12-08T03:35:41.223Z [/Users/dbudi/code/ear-shot] cost line: model · in 4 · out 291 · cache read 7528 · cache write 181 · $0.004123
2026-12-08T04:22:47.670Z [/proj/beta] prompt "second project"
2026-12-08T04:22:47.671Z [/proj/beta] jev answers {"route":{"choice":"executor","probabilities":{"executor":0.88,"scout":0.12},"confidence":0.84},"visual":{"choice":"none","confidence":0.5}} cost=0.000036666
2026-12-08T04:22:47.672Z [/proj/beta] jev cost $0.000036666
2026-12-08T04:22:47.673Z [/proj/beta] SHADOW DISAGREEMENT: rule=scout jev=executor p=0.88
2026-12-08T04:22:47.674Z [/proj/beta] route executor → tier workhorse → anthropic/claude-sonnet
2026-12-08T04:22:47.675Z [/proj/beta] continuity continue-same-phase via rule (references active task (budi-orc))
2026-12-08T04:22:47.676Z [/proj/beta] cost line: model · in 2 · out 10 · cache read 1 · cache write 1 · $0.010000
2026-12-08T04:22:47.677Z [/proj/beta] jev FAILED (timeout) — falling back per 05 failure vocabulary
`

describe("log parser", () => {
  test("multiline prompts stay one entry, and projects stay apart", () => {
    const entries = parseLog(sample, "fixture.log")
    expect(entries).toHaveLength(13)
    const prompt = entries.find((e) => e.prompt)
    expect(prompt.prompt).toBe("line one\nline two")
    expect(entries.some((e) => /\n\d{4}-\d{2}-\d{2}T/.test(e.msg))).toBe(false)
    expect(new Set(entries.map((e) => e.projectName))).toEqual(new Set(["ear-shot", "beta"]))
  })

  test("cost, jev, shadow, and continuity fields parse", () => {
    const entries = parseLog(sample, "fixture.log")
    const cost = entries.find((e) => e.cost)
    expect(cost.cost).toMatchObject({ input: 4, output: 291, cacheRead: 7528, cacheWrite: 181, usd: 0.004123 })
    const jev = entries.find((e) => e.jev?.answers)
    expect(jev.jev.answers.route.choice).toBe("executor")
    expect(jev.jev.usd).toBeCloseTo(0.000036666, 10)
    const shadow = entries.find((e) => e.kind === "shadow")
    expect(shadow.shadow).toMatchObject({ rule: "scout", jev: "executor", p: 0.88 })
    const cont = entries.find((e) => e.continuity?.outcome)
    expect(cont.continuity.outcome).toBe("continue-same-phase")
    expect(cont.continuity.via).toBe("rule")
    expect(cont.continuity.signal).toBe("references active task (budi-orc)")
    expect(entries.find((e) => e.jev?.failed).jev.failed).toBe("timeout")
  })

  test("turns group per project and jev spend is counted once", () => {
    const entries = parseLog(sample, "fixture.log")
    const turns = groupTurns(entries)
    expect(turns.reduce((n, t) => n + t.entries.length, 0)).toBe(entries.length)
    const beta = turns.find((t) => t.projectName === "beta")
    const summary = summarizeTurn(beta)
    expect(summary.route).toMatchObject({ name: "executor", tier: "workhorse", model: "anthropic/claude-sonnet" })
    expect(summary.shadow).toBe(true)
    expect(summary.modelUsd).toBeCloseTo(0.01, 8)
    expect(summary.jevUsd).toBeCloseTo(0.000036666, 10)
    const stats = collectStats(entries)
    expect(stats.prompts).toBe(2)
    expect(stats.disagreements).toBe(1)
    expect(stats.modelUsd).toBeCloseTo(0.014123, 8)
    expect(stats.jevUsd).toBeCloseTo(0.000036666, 10)
    expect(stats.projects.map((p) => p.projectName)).toEqual(["beta", "ear-shot"])
  })

  test("an /orc command is its own turn, not part of the previous prompt", () => {
    const text = `2026-12-08T04:00:00.000Z [/p] prompt "do the thing"
2026-12-08T04:01:00.000Z [/p] route executor → tier workhorse → anthropic/claude-sonnet
2026-12-08T04:02:00.000Z [/p] orc command: tier scout haiku
`
    const turns = groupTurns(parseLog(text, "c.log"))
    expect(turns).toHaveLength(2)
    expect(turns[0].entries[0].kind).toBe("command")
    expect(turns[1].entries.map((e) => e.kind)).toEqual(["prompt", "route"])
  })

  test("the local monthly log parses cleanly when it is present", () => {
    const dir = join(process.env.HOME ?? "", ".local", "share", "budi-orc")
    if (!existsSync(dir)) return
    const files = readdirSync(dir).filter((f) => /^budi-orc-\d{4}-\d{2}\.log$/.test(f))
    if (!files.length) return
    const entries = files.flatMap((f) => parseLog(readFileSync(join(dir, f), "utf8"), f))
    expect(entries.length).toBeGreaterThan(50)
    expect(entries.every((e) => e.ts.endsWith("Z"))).toBe(true)
    expect(entries.some((e) => /\n\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z \[/.test(e.msg))).toBe(false)
    expect(groupTurns(entries).reduce((n, t) => n + t.entries.length, 0)).toBe(entries.length)
    const other = entries.filter((e) => e.kind === "other")
    expect(other.map((e) => e.msg.split("\n")[0].slice(0, 80))).toEqual([])
    const stats = collectStats(entries)
    expect(stats.modelUsd).toBeGreaterThan(0)
    expect(stats.jevUsd).toBeLessThan(stats.modelUsd)
  })
})
