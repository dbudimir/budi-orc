import { describe, expect, test } from "bun:test"
import { indicatorLabel, ORC_ICON, shortModel } from "./indicator"

describe("TUI footer indicator", () => {
  test("drops the provider prefix from a model slug", () => {
    expect(shortModel("anthropic/claude-haiku-5.5")).toBe("claude-haiku-5.5")
    expect(shortModel("bare-model")).toBe("bare-model")
  })

  test("the icon is a single character", () => {
    expect([...ORC_ICON].length).toBe(1)
  })

  test("no active task shows the bare label", () => {
    expect(indicatorLabel()).toBe("orc")
  })

  test("a routed task shows tier and model", () => {
    expect(indicatorLabel({ phase: "scout", model: "deepseek/deepseek-v4.1-flash" })).toBe("orc · scout · deepseek-v4.1-flash")
  })

  test("a user-selected model shows manual", () => {
    expect(indicatorLabel({ phase: "user", model: "user-selected" })).toBe("orc · manual")
  })
})
