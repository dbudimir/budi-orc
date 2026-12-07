// Fixture tests for the deterministic rules (subtask 03 done-when:
// unit tests only — no Jev, no live models). Fixtures are the worked
// examples from subtask 03's spec plus edge cases derived from the
// checklist. Run: bun test plugin/core/
import { describe, expect, test } from "bun:test"
import { classify } from "./rules"
import type { RulesConfig } from "./types"

const cfg: RulesConfig = await Bun.file(new URL("../../config/rules.json", import.meta.url)).json()

const route = (text: string, extra: object = {}) => classify({ text, ...extra }, cfg)

describe("Route A — obvious small edit → executor", () => {
  test("rename with target and new value", () => {
    const d = route("rename `getUser` to `fetchUser` in src/api.ts")
    expect(d.kind).toBe("route")
    if (d.kind === "route") expect(d.route).toBe("executor")
  })
  test("bump a version in a file", () => {
    const d = route("bump the timeout in src/config.ts to 3001")
    expect(d.kind).toBe("route")
  })
  test("active file counts as a target", () => {
    const d = route("remove the unused import", { activeFile: "src/app.ts" })
    expect(d.kind).toBe("route")
  })
  test("rename within the reference ceiling", () => {
    const d = route("rename `getUser` to `fetchUser`", { refCounts: { getUser: 3 } })
    expect(d.kind).toBe("route")
  })
})

describe("Route A failures → decider", () => {
  test("rename to a placeholder ('something better') fails — needs judgment", () => {
    const d = route("rename `getUser` to something better in src/api.ts")
    expect(d.kind).toBe("jev")
    if (d.kind === "jev") expect(d.failedChecks.join(" ")).toContain("placeholder")
  })
  test("rename with no value at all → jev", () => {
    const d = route("rename `getUser` in src/api.ts")
    expect(d.kind).toBe("jev")
  })
  test("no target → jev", () => {
    const d = route("update the value to 42")
    expect(d.kind).toBe("jev")
  })
  test("two actions joined by 'and then' → jev", () => {
    const d = route("rename `getUser` to `fetchUser` in src/api.ts and then update the docs")
    expect(d.kind).toBe("jev")
  })
  test("rename over the reference ceiling → jev (refactor, not edit)", () => {
    const d = route("rename `getUser` to `fetchUser`", { refCounts: { getUser: 42 } })
    expect(d.kind).toBe("jev")
    if (d.kind === "jev") expect(d.failedChecks.join(" ")).toContain("references")
  })
  test("file creation → jev", () => {
    const d = route("create the file src/new.ts and add an import")
    expect(d.kind).toBe("jev")
  })
})

describe("vetoes → decider", () => {
  test("sensitive file: package.json edit routes via Jev", () => {
    const d = route("update the version in package.json to 2.0.0")
    expect(d.kind).toBe("jev")
    if (d.kind === "jev") expect(d.vetoes.join(" ")).toContain("sensitive file")
  })
  test("uncertainty words veto", () => {
    const d = route("maybe rename `getUser` to `fetchUser` in src/api.ts")
    expect(d.kind).toBe("jev")
    if (d.kind === "jev") expect(d.vetoes.join(" ")).toContain("uncertainty")
  })
  test("architecture words veto", () => {
    const d = route("refactor the auth module in src/auth.ts")
    expect(d.kind).toBe("jev")
  })
  test("scope words veto", () => {
    const d = route("rename `getUser` to `fetchUser` everywhere")
    expect(d.kind).toBe("jev")
  })
  test("bug without a concrete target vetoes", () => {
    const d = route("fix the login bug")
    expect(d.kind).toBe("jev")
    if (d.kind === "jev") expect(d.vetoes.join(" ")).toContain("bug")
  })
})

describe("Route B — pure question → scout", () => {
  test("what-does question", () => {
    const d = route("what does the session hook do in src/plugin.ts?")
    expect(d.kind).toBe("route")
    if (d.kind === "route") expect(d.route).toBe("scout")
  })
  test("where-is question", () => {
    const d = route("where is the config loaded?")
    expect(d.kind).toBe("route")
    if (d.kind === "route") expect(d.route).toBe("scout")
  })
  test("diagnostic question implying a fix → jev", () => {
    const d = route("why does login fail?")
    expect(d.kind).toBe("jev")
    if (d.kind === "jev") expect(d.vetoes.join(" ")).toContain("diagnostic")
  })
  test("question with a follow-up fix → jev", () => {
    const d = route("what does getUser do, and then fix it?")
    expect(d.kind).toBe("jev")
  })
})

describe("explicit intent — zero decider involvement", () => {
  test("@agent mention routes explicitly", () => {
    const d = route("@planner design a caching strategy for the API")
    expect(d.kind).toBe("explicit")
    if (d.kind === "explicit") expect(d.agent).toBe("planner")
  })
  test("visual flag is parsed and carried", () => {
    const d = route("@designer mock this up with visuals")
    expect(d.kind).toBe("explicit")
    if (d.kind === "explicit") expect(d.visual).toBe(true)
  })
  test("no-visuals flag on a rule route is carried, not routed by", () => {
    const d = route("rename `getUser` to `fetchUser` in src/api.ts, no visuals")
    expect(d.kind).toBe("route")
    if (d.kind === "route") expect(d.visual).toBe(false)
  })
})
