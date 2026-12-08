import { describe, expect, test } from "bun:test"
import { decideVisual, isVisualTask } from "./visual"

describe("09 visual capture decision", () => {
  test("UI files in play make a task visual; CLI work does not", () => {
    expect(isVisualTask({ filesInPlay: ["src/settings.tsx"], prompt: "change it", hasDevServer: true, route: "executor" })).toBe(true)
    expect(isVisualTask({ filesInPlay: ["src/cli.ts"], prompt: "add a flag to the cli", hasDevServer: false, route: "executor" })).toBe(false)
  })

  test("a non-visual task says not applicable", () => {
    const d = decideVisual({ filesInPlay: ["src/api.ts"], prompt: "rename the export in the api", hasDevServer: false, route: "executor" })
    expect(d.capture).toBe("no")
    if (d.capture === "no") expect(d.applicability).toBe("not-applicable")
  })

  test("explicit 'no visuals' produces no capture even for UI work", () => {
    const d = decideVisual({ filesInPlay: ["src/settings.tsx"], prompt: "restyle the settings page, no visuals", hasDevServer: true, route: "executor", explicit: false })
    expect(d.capture).toBe("no")
  })

  test("explicit 'with visuals' captures without asking", () => {
    const d = decideVisual({ filesInPlay: ["src/settings.tsx"], prompt: "restyle the settings page, with visuals", hasDevServer: true, route: "executor", explicit: true })
    expect(d.capture).toBe("yes")
  })

  test("visual task without a flag asks; designer loop suggested only on planner routes", () => {
    const d = decideVisual({ filesInPlay: ["src/settings.tsx"], prompt: "restyle the settings page", hasDevServer: true, route: "executor" })
    expect(d.capture).toBe("ask")
    if (d.capture === "ask") {
      expect(d.recommendCapture).toBe(true)
      expect(d.designerLoopSuggested).toBe(false)
    }
    const p = decideVisual({ filesInPlay: ["src/settings.tsx"], prompt: "redesign the settings page", hasDevServer: true, route: "planner" })
    if (p.capture === "ask") expect(p.designerLoopSuggested).toBe(true)
  })
})
