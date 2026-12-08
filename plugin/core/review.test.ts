import { describe, expect, test } from "bun:test"
import { analyze, buildProposals, clusterDisagreements, parseLog, renderReport, shouldRunByVolume } from "./review"

const P = "[/proj/alpha]"
const jevLine = (route: string, cont: string, contP: number) =>
  `jev answers {"route":{"choice":"${route}","probabilities":{"${route}":0.9},"confidence":0.9},"continuity":{"choice":"${cont}","probabilities":{"new-task":${contP},"continue-same-phase":${1 - contP}},"confidence":0.8},"visual":{"choice":"none","probabilities":{"none":1},"confidence":1},"bundle":{"choice":"edit","probabilities":{"edit":0.9},"confidence":0.9}} cost=0.000030`

// Seeded log: a planted continuity rule bug (the rule suggests
// continue on "scrap that — instead…" prompts; users, when asked,
// correct to new-task, siding with Jev three times), a planted Jev
// error (Jev says continue where the user explicitly said new task),
// and unlabeled route disagreements (no verdict allowed).
const seed = [
  `2026-12-01T10:00:00.000Z ${P} prompt "scrap that — instead, add a light-mode toggle"`,
  `2026-12-01T10:00:01.000Z ${P} ${jevLine("executor", "new-task", 0.85)}`,
  `2026-12-01T10:00:01.100Z ${P} continuity ask: rule suggested continue (task: "add a dark-mode toggle to the settings page")`,
  `2026-12-01T10:00:05.000Z ${P} continuity ask answered: new-task (gold label)`,
  `2026-12-01T10:00:05.100Z ${P} continuity new-task via user (ask)`,
  `2026-12-01T10:01:00.000Z ${P} prompt "scrap that — instead, make the settings page print-friendly"`,
  `2026-12-01T10:01:01.000Z ${P} ${jevLine("planner", "new-task", 0.8)}`,
  `2026-12-01T10:01:01.100Z ${P} continuity ask: rule suggested continue (task: "add a dark-mode toggle to the settings page")`,
  `2026-12-01T10:01:04.000Z ${P} continuity ask answered: new-task (gold label)`,
  `2026-12-01T10:02:00.000Z ${P} prompt "scrap that — instead, put the toggle in the header"`,
  `2026-12-01T10:02:01.000Z ${P} ${jevLine("executor", "new-task", 0.9)}`,
  `2026-12-01T10:02:01.100Z ${P} continuity ask: rule suggested continue (task: "add a dark-mode toggle to the settings page")`,
  `2026-12-01T10:02:03.000Z ${P} continuity ask answered: new-task (gold label)`,
  `2026-12-01T10:03:00.000Z ${P} prompt "new task: migrate the database"`,
  `2026-12-01T10:03:01.000Z ${P} ${jevLine("executor", "continue-same-phase", 0.2)}`,
  `2026-12-01T10:03:01.100Z ${P} continuity new-task via explicit (explicit: user said new task)`,
  `2026-12-01T10:04:00.000Z ${P} prompt "rename getUser to fetchUser in src/api.ts"`,
  `2026-12-01T10:04:01.000Z ${P} ${jevLine("planner", "continue-same-phase", 0.1)}`,
  `2026-12-01T10:04:01.100Z ${P} route executor → tier workhorse → anthropic/claude-sonnet-5.5`,
  `2026-12-01T10:04:02.000Z ${P} cost line: model · in 10 · out 20 · cache read 100 · cache write 0 · $0.001000`,
  `2026-12-01T10:05:00.000Z ${P} prompt "redesign the billing flow"`,
  `2026-12-01T10:05:01.000Z ${P} ${jevLine("planner", "new-task", 0.7)}`,
  `2026-12-01T10:05:01.100Z ${P} route executor → tier workhorse → anthropic/claude-sonnet-5.5`,
].join("\n")

const rules = {
  continuity: { explicitNewTask: ["new task", "different thing", "another thing", "separate task"], explicitContinue: ["same task"] },
  uncertaintyWords: ["maybe"], architectureWords: ["refactor"], scopeWords: ["every"],
}

describe("subtask 14: shadow review", () => {
  const turns = parseLog(seed)
  const stats = analyze(turns)
  const clusters = clusterDisagreements(turns)

  test("parses turns with prompts, jev answers, and gold labels", () => {
    expect(turns.length).toBe(6)
    expect(turns[0].labels.continuity).toBe("new-task")
    expect(turns[0].ruleContinuitySuggestion).toBe("continue")
    expect(stats.jevCostUsd).toBeGreaterThan(0)
  })

  test("clusters match the seed, with verdicts only where labels exist", () => {
    const bug = clusters.find((c) => c.key === "continuity:continue->new-task")
    expect(bug?.count).toBe(3)
    expect(bug?.verdict).toBe("probable-rule-bug")
    const jevErr = clusters.find((c) => c.key === "continuity:new-task->continue")
    expect(jevErr?.verdict).toBe("probable-jev-error")
    const route = clusters.find((c) => c.key === "route:executor->planner")
    expect(route?.count).toBe(2)
    expect(route?.verdict).toBe("unresolvable-from-data")
  })

  test("a proposal is drafted for the rule bug only: diff + fixtures from the logged cases", () => {
    const proposals = buildProposals(clusters, rules)
    expect(proposals.length).toBe(1)
    expect(proposals[0].diff.path).toBe("continuity.explicitNewTask")
    expect(proposals[0].diff.add).toBe("scrap that")
    expect(proposals[0].fixtures.length).toBe(3)
    expect(proposals[0].fixtures[0].expect).toBe("new-task")
  })

  test("an empty log produces an empty report and no proposal (silence, not noise)", () => {
    const empty = parseLog("")
    const report = renderReport(analyze(empty), clusterDisagreements(empty), [])
    expect(report).toContain("None. No proposals.")
    expect(buildProposals([], rules)).toEqual([])
  })

  test("volume trigger fires at ~200 prompts since the last run", () => {
    expect(shouldRunByVolume(450, 200)).toBe(true)
    expect(shouldRunByVolume(399, 200)).toBe(false)
  })
})
