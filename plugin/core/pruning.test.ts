import { describe, expect, test } from "bun:test"
import { catalogFor, catalogHash, chooseBundle, missingTools } from "./pruning"

describe("06 pruning", () => {
  test("pruned catalog contains every tool the fixture turns used", () => {
    // Fixture turns and the tools each actually used (from the spike sessions).
    const turns: { route: string; used: string[] }[] = [
      { route: "scout", used: ["read", "grep", "glob"] },
      { route: "executor", used: ["read", "edit", "write", "shell"] },
      { route: "planner", used: ["read", "edit", "write", "subagent", "shell"] },
    ]
    for (const t of turns) {
      const c = chooseBundle({ route: t.route, jevStatus: "absent" })
      expect(missingTools(c.bundle, t.used)).toEqual([])
    }
  })

  test("prefix hash is stable for a bundle and differs across bundles", () => {
    expect(catalogHash("edit-shell")).toBe(catalogHash("edit-shell"))
    expect(catalogHash("edit-shell")).not.toBe(catalogHash("files-search"))
    expect(catalogFor("edit-shell")).toEqual([...catalogFor("edit-shell")].sort())
  })

  test("protected core is in every bundle", () => {
    for (const b of ["files-search", "edit", "edit-shell", "web", "delegation", "full"]) {
      expect(catalogFor(b)).toContain("read")
      expect(catalogFor(b)).toContain("question")
    }
  })

  test("jev outage degrades to the full catalog (fail-open)", () => {
    const c = chooseBundle({ route: "executor", jevStatus: "error" })
    expect(c.bundle).toBe("full")
    expect(c.via).toBe("fail-open-full")
  })

  test("jev pick that lacks required tools escalates to full", () => {
    const c = chooseBundle({
      route: "executor",
      jevStatus: "ok",
      jevAnswer: { choice: "files-search", probabilities: { "files-search": 0.95 }, confidence: 0.95 },
    })
    expect(c.bundle).toBe("full") // executor needs edit/write
  })

  test("confident, valid jev pick prunes", () => {
    const c = chooseBundle({
      route: "scout",
      jevStatus: "ok",
      jevAnswer: { choice: "files-search", probabilities: { "files-search": 0.9 }, confidence: 0.9 },
    })
    expect(c.bundle).toBe("files-search")
    expect(c.via).toBe("jev")
    expect(catalogFor(c.bundle).length).toBeLessThan(catalogFor("full").length)
  })
})
