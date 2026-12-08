// OpenRouter key resolution. Order:
//   1. the OPENROUTER_API_KEY environment variable
//   2. OpenCode's credential store — in 2.4.5, /connect writes to
//      the `credential` table of ~/.local/share/opencode/opencode.db
//      (sqlite); auth.json is NOT written by this line (verified
//      against the pinned build's data dir and binary, Dec 7, 2026)
//   3. the legacy auth.json (~/.local/share/opencode/auth.json),
//      kept for older installs / migrated setups
// so a user who connected OpenRouter in OpenCode does not have to
// keep the same key in two places. The key is used only for
// OpenRouter calls (chat + the Jev decisions endpoint) and is never
// logged or written anywhere by the plugin.

import { readFileSync } from "node:fs"
import { join } from "node:path"

export interface ResolvedKey {
  key: string
  source: "env" | "opencode-db" | "opencode-auth-store"
}

type ReadFile = (path: string) => string
/** Returns the raw `value` column of the active OpenRouter credential
 *  row in an opencode.db, or undefined. Injectable for tests. */
export type CredentialDbReader = (dbPath: string) => string | undefined

function dataDirs(env: Record<string, string | undefined>): string[] {
  const dirs: string[] = []
  if (env.XDG_DATA_HOME) dirs.push(join(env.XDG_DATA_HOME, "opencode"))
  if (env.HOME) dirs.push(join(env.HOME, ".local", "share", "opencode"))
  return dirs
}

export function authStorePaths(env: Record<string, string | undefined>): string[] {
  return dataDirs(env).map((d) => join(d, "auth.json"))
}

export function credentialDbPaths(env: Record<string, string | undefined>): string[] {
  return dataDirs(env).map((d) => join(d, "opencode.db"))
}

const plausibleKey = (k: unknown): string | undefined =>
  typeof k === "string" && k.length >= 10 && !/\s/.test(k) ? k : undefined

/** The credential row's value may be the raw key or a JSON document
 *  carrying it ({key}/{apiKey}); accept either. */
export function keyFromCredentialValue(value: string | undefined): string | undefined {
  if (!value) return undefined
  const v = value.trim()
  if (v.startsWith("{")) {
    try {
      const j = JSON.parse(v)
      return plausibleKey(j.key ?? j.apiKey ?? j.value)
    } catch {
      return undefined
    }
  }
  return plausibleKey(v)
}

/** Default DB reader: bun:sqlite (the plugin's hosts are Bun-based),
 *  opened read-only. Any failure — no Bun, no DB, no table, locked —
 *  resolves to undefined; key lookup must never break plugin load. */
export const defaultCredentialDbReader: CredentialDbReader = (dbPath) => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Database } = require("bun:sqlite")
    const db = new Database(dbPath, { readonly: true })
    try {
      const row = db
        .query(
          "SELECT value FROM credential WHERE integration_id LIKE 'openrouter%' AND COALESCE(active, 1) != 0 ORDER BY time_updated DESC LIMIT 1",
        )
        .get() as { value?: string } | null
      return row?.value
    } finally {
      db.close()
    }
  } catch {
    return undefined
  }
}

/** Extract the OpenRouter key from an auth.json document, if present.
 *  The entry lives under the "openrouter" provider key, which is the
 *  real validation — no prefix check (key formats change; a stored
 *  provider credential of plausible shape is the key). Never throws. */
export function keyFromAuthStore(jsonText: string): string | undefined {
  try {
    const parsed = JSON.parse(jsonText)
    const entry = parsed?.openrouter
    const key = typeof entry === "string" ? entry : entry?.key
    return typeof key === "string" && key.length >= 10 && !/\s/.test(key) ? key : undefined
  } catch {
    return undefined
  }
}

export function resolveOpenRouterKey(
  env: Record<string, string | undefined> = process.env,
  read: ReadFile = (p) => readFileSync(p, "utf8"),
  readDb: CredentialDbReader = defaultCredentialDbReader,
): ResolvedKey | undefined {
  const fromEnv = env.OPENROUTER_API_KEY
  if (fromEnv) return { key: fromEnv, source: "env" }
  for (const path of credentialDbPaths(env)) {
    const key = keyFromCredentialValue(readDb(path))
    if (key) return { key, source: "opencode-db" }
  }
  for (const path of authStorePaths(env)) {
    try {
      const key = keyFromAuthStore(read(path))
      if (key) return { key, source: "opencode-auth-store" }
    } catch {
      /* missing/unreadable store — keep looking, then give up quietly */
    }
  }
  return undefined
}
