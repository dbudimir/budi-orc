import { describe, expect, test } from "bun:test"
import { buildPacket, parseAnswers, topProbability } from "./jev"

describe("05 packet building", () => {
  test("packet is minimized: truncated prompt, no transcript fields", () => {
    const long = "x".repeat(5000)
    const { state, questions } = buildPacket({ prompt: long, sessionActive: false })
    expect(state).toContain("[truncated]")
    expect(state.length).toBeLessThan(2300)
    expect(Object.keys(questions)).toEqual(["route", "visual", "bundle"])
  })

  test("active session adds the continuity question and brief", () => {
    const { state, questions } = buildPacket({
      prompt: "and the other one?",
      sessionActive: true,
      brief: "add a dark-mode toggle",
      filesInPlay: ["src/settings.tsx"],
      taskStatus: "in-progress",
    })
    expect(questions.continuity).toBeDefined()
    expect(state).toContain("dark-mode toggle")
    expect(state).toContain("src/settings.tsx")
  })
})

describe("05 answer parsing", () => {
  test("parses the live OpenRouter decisions shape", () => {
    const a = parseAnswers({
      model: "typesafe/jev-1.14-20261014",
      answers: { route: { type: "choice", choice: "scout", probabilities: { scout: 0.9, executor: 0.1 }, confidence: 0.95 } },
      usage: { cost: 0.0000145 },
    })
    expect(a.answers.route.choice).toBe("scout")
    expect(topProbability(a.answers.route)).toBe(0.9)
    expect(a.costUsd).toBe(0.0000145)
  })
})
