// OpenRouter key resolution. Order: the OPENROUTER_API_KEY
// environment variable first; then OpenCode's own auth store
// (~/.local/share/opencode/auth.json, where /connect saves provider
// keys) so a user who connected OpenRouter in OpenCode does not have
// to keep the same key in two places. The key is used only for
// OpenRouter calls (chat + the Jev decisions endpoint) and is never
// logged or written anywhere by the plugin.

import { readFileSync } from "node:fs"
import { join } from "node:path"

export interface ResolvedKey {
  key: string
  source: "env" | "opencode-auth-store"
}

type ReadFile = (path: string) => string

export function authStorePaths(env: Record<string, string | undefined>): string[] {
  const paths: string[] = []
  if (env.XDG_DATA_HOME) paths.push(join(env.XDG_DATA_HOME, "opencode", "auth.json"))
  if (env.HOME) paths.push(join(env.HOME, ".local", "share", "opencode", "auth.json"))
  return paths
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
): ResolvedKey | undefined {
  const fromEnv = env.OPENROUTER_API_KEY
  if (fromEnv) return { key: fromEnv, source: "env" }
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
