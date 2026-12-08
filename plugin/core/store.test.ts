import { describe, expect, test } from "bun:test"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { appendCentralLog, dataDir, loadSessions, logFileFor, saveSessions } from "./store"
import type { SessionState } from "./session"

const env = { BUDI_ORC_HOME: mkdtempSync(join(tmpdir(), "budi-orc-test-")), HOME: "/home/test" }

describe("decision 21: central store", () => {
  test("data dir honors the override and the default shape", () => {
    expect(dataDir(env)).toBe(env.BUDI_ORC_HOME)
    expect(dataDir({ HOME: "/home/x" })).toBe("/home/x/.local/share/budi-orc")
  })

  test("log lines from two projects land in ONE monthly file, project-tagged", () => {
    appendCentralLog("route scout → tier scout", "/proj/alpha", env)
    appendCentralLog("route executor → tier workhorse", "/proj/beta", env)
    const content = readFileSync(logFileFor(new Date(), env), "utf8")
    expect(content).toContain("[/proj/alpha] route scout")
    expect(content).toContain("[/proj/beta] route executor")
    expect(logFileFor(new Date(), env)).toMatch(/budi-orc-\d{4}-\d{2}\.log$/)
  })

  test("session state survives a save/load round trip", () => {
    const state: SessionState = {
      activeTask: { id: "t1", brief: "add a dark-mode toggle", status: "in-progress", phase: "executor", agent: "executor", model: "m" },
      catalogHash: "cat-abc",
      filesInPlay: ["src/settings.tsx"],
      openLoops: [],
    }
    saveSessions({ s1: state }, env)
    const loaded = loadSessions(env)
    expect(loaded.s1.activeTask?.brief).toBe("add a dark-mode toggle")
    expect(loaded.s1.catalogHash).toBe("cat-abc")
  })

  test("corrupt state loads as empty (state uncertainty, never a guess)", () => {
    const bad = { BUDI_ORC_HOME: mkdtempSync(join(tmpdir(), "budi-orc-bad-")), HOME: "/h" }
    saveSessions({ s1: { filesInPlay: "not-an-array" } as any }, bad)
    expect(loadSessions(bad)).toEqual({})
  })
})
