import { describe, expect, test } from "bun:test"
import { keyFromAuthStore, resolveOpenRouterKey } from "./credentials"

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
