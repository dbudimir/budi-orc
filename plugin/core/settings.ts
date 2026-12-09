// The user's on/off switch for the whole plugin (decision 31):
// persisted in the central store as settings.json, next to
// sessions.json. /orc off writes it; the server half reads it at
// load and the TUI half watches the data dir and re-reads it, so
// the footer follows the switch without a restart. While off, the
// prompt pipeline is a pure pass-through: no routing, no Jev call,
// no model switch, no notes, no catalog lock — plain OpenCode.
//
// BUDI_ORC_DISABLED=1 forces off for a process (scripts, CI)
// regardless of the file; /orc on cannot override it while set,
// and the status readout says so.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { dataDir } from "./store"

export function settingsFile(env: Record<string, string | undefined> = process.env): string {
  return join(dataDir(env), "settings.json")
}

export function envForcesDisabled(env: Record<string, string | undefined> = process.env): boolean {
  const v = (env.BUDI_ORC_DISABLED ?? "").trim().toLowerCase()
  return v === "1" || v === "true" || v === "yes"
}

/**
 * The effective switch state. Missing or unreadable state defaults
 * to enabled: off must be a deliberate, readable choice, never the
 * side effect of a corrupt file.
 */
export function loadEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if (envForcesDisabled(env)) return false
  const file = settingsFile(env)
  if (!existsSync(file)) return true
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"))
    return parsed?.enabled !== false
  } catch {
    return true
  }
}

export function saveEnabled(enabled: boolean, env: Record<string, string | undefined> = process.env): void {
  const dir = dataDir(env)
  mkdirSync(dir, { recursive: true })
  writeFileSync(settingsFile(env), JSON.stringify({ enabled }, null, 2) + "\n")
}
