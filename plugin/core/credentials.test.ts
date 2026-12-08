import { describe, expect, test } from "bun:test"
import { keyFromAuthStore, keyFromCredentialValue, resolveOpenRouterKey, defaultCredentialDbReader } from "./credentials"
import { mkdtempSync, mkdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const store = JSON.stringify({ openrouter: { type: "api", key: "sk-or-store-key" }, anthropic: { type: "api", key: "sk-ant-x" } })

describe("key resolution (installer feedback #1)", () => {
  test("env var wins over the auth store", () => {
    const r = resolveOpenRouterKey({ OPENROUTER_API_KEY: "sk-or-env-key", HOME: "/h" }, () => store)
    expect(r).toEqual({ key: "sk-or-env-key", source: "env" })
  })

  test("falls back to OpenCode's auth store when no env var", () => {
    const r = resolveOpenRouterKey({ HOME: "/h" }, (p) => {
      if (p === "/h/.local/share/opencode/auth.json") return store
      throw new Error("missing")
    })
    expect(r).toEqual({ key: "sk-or-store-key", source: "opencode-auth-store" })
  })

  test("no key anywhere resolves to undefined (rules-only mode)", () => {
    expect(resolveOpenRouterKey({ HOME: "/h" }, () => { throw new Error("missing") })).toBeUndefined()
  })

  test("malformed stores and non-OpenRouter entries are ignored", () => {
    expect(keyFromAuthStore("not json")).toBeUndefined()
    expect(keyFromAuthStore(JSON.stringify({ anthropic: { key: "sk-ant-x" } }))).toBeUndefined()
    expect(keyFromAuthStore(JSON.stringify({ openrouter: { key: "not-a-key" } }))).toBeUndefined()
  })
})

describe("credential DB (where /connect actually stores keys in 2.4.5)", () => {
  const noFile = () => { throw new Error("missing") }
  test("DB beats legacy auth.json; raw value accepted", () => {
    const r = resolveOpenRouterKey({ HOME: "/h" }, () => store, (p) =>
      p === "/h/.local/share/opencode/opencode.db" ? "sk-or-db-key-raw" : undefined)
    expect(r).toEqual({ key: "sk-or-db-key-raw", source: "opencode-db" })
  })
  test("JSON-shaped credential values are unwrapped", () => {
    expect(keyFromCredentialValue(JSON.stringify({ key: "sk-or-json-key" }))).toBe("sk-or-json-key")
    expect(keyFromCredentialValue(JSON.stringify({ type: "oauth" }))).toBeUndefined()
    expect(keyFromCredentialValue("short")).toBeUndefined()
  })
  test("real sqlite store: writes a credential table and resolves from it", () => {
    const { Database } = require("bun:sqlite")
    const dir = mkdtempSync(join(tmpdir(), "budi-cred-"))
    const path = join(dir, "opencode.db")
    const db = new Database(path)
    db.run("CREATE TABLE credential (id text PRIMARY KEY, integration_id text, label text NOT NULL, value text NOT NULL, connector_id text, method_id text, active integer, time_created integer NOT NULL, time_updated integer NOT NULL)")
    db.run("INSERT INTO credential VALUES ('1','anthropic','k','sk-ant-other',NULL,NULL,1,1,1)")
    db.run("INSERT INTO credential VALUES ('2','openrouter','k',?,NULL,NULL,1,1,2)", [JSON.stringify({ key: "sk-or-from-real-db" })])
    db.close()
    const r = resolveOpenRouterKey({ HOME: "/nonexistent" }, noFile, (p) => defaultCredentialDbReader(p))
    expect(r).toBeUndefined() // HOME points nowhere: paths don't include our temp db
    const r2 = resolveOpenRouterKey({ XDG_DATA_HOME: dir.replace(/\/opencode$/, ""), HOME: "/nonexistent" }, noFile, (p) => defaultCredentialDbReader(p))
    expect(r2).toBeUndefined() // dir layout is <tmp>/opencode.db, paths expect <data>/opencode/opencode.db
    // direct: point the reader at the real file through the real path shape
    const home = mkdtempSync(join(tmpdir(), "budi-home-"))
    mkdirSync(join(home, ".local", "share", "opencode"), { recursive: true })
    require("node:fs").copyFileSync(path, join(home, ".local", "share", "opencode", "opencode.db"))
    const r3 = resolveOpenRouterKey({ HOME: home }, noFile)
    expect(r3).toEqual({ key: "sk-or-from-real-db", source: "opencode-db" })
  })
})
