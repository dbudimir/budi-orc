import { describe, expect, test } from "bun:test"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { envForcesDisabled, loadEnabled, saveEnabled, settingsFile } from "./settings"

const freshEnv = () => ({ BUDI_ORC_HOME: mkdtempSync(join(tmpdir(), "budi-orc-test-")), HOME: "/home/test" })

describe("decision 31: the on/off switch", () => {
  test("defaults to enabled when no settings file exists", () => {
    expect(loadEnabled(freshEnv())).toBe(true)
  })

  test("saveEnabled round-trips through loadEnabled", () => {
    const env = freshEnv()
    saveEnabled(false, env)
    expect(loadEnabled(env)).toBe(false)
    saveEnabled(true, env)
    expect(loadEnabled(env)).toBe(true)
  })

  test("a corrupt settings file defaults to enabled, never silently off", () => {
    const env = freshEnv()
    writeFileSync(settingsFile(env), "{not json")
    expect(loadEnabled(env)).toBe(true)
  })

  test("BUDI_ORC_DISABLED forces off regardless of the file", () => {
    const env = { ...freshEnv(), BUDI_ORC_DISABLED: "1" }
    saveEnabled(true, env)
    expect(envForcesDisabled(env)).toBe(true)
    expect(loadEnabled(env)).toBe(false)
    expect(envForcesDisabled({ BUDI_ORC_DISABLED: "0" })).toBe(false)
    expect(envForcesDisabled({})).toBe(false)
  })
})
