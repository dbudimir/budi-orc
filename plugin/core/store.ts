// Central local store (decision 21): one log across all projects and
// persisted session state, under ~/.local/share/budi-orc/ (override
// with BUDI_ORC_HOME). Plain text / JSON, fully local, never uploaded.
// The log rolls monthly: budi-orc-YYYY-MM.log (~850 bytes per turn —
// ~2.5 MB/month at a heavy 100 prompts/day).

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { SessionState } from "./session"

export function dataDir(env: Record<string, string | undefined> = process.env): string {
  return env.BUDI_ORC_HOME ?? join(env.HOME ?? "~", ".local", "share", "budi-orc")
}

export function logFileFor(date: Date, env: Record<string, string | undefined> = process.env): string {
  const ym = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
  return join(dataDir(env), `budi-orc-${ym}.log`)
}

/** Append one line to the central log, tagged with its project. */
export function appendCentralLog(line: string, project: string, env: Record<string, string | undefined> = process.env): void {
  const dir = dataDir(env)
  mkdirSync(dir, { recursive: true })
  appendFileSync(logFileFor(new Date(), env), `${new Date().toISOString()} [${project}] ${line}\n`)
}

function sessionsFile(env: Record<string, string | undefined>): string {
  return join(dataDir(env), "sessions.json")
}

/** Persist all session states. Written on every change (13). */
export function saveSessions(states: Record<string, SessionState>, env: Record<string, string | undefined> = process.env): void {
  const dir = dataDir(env)
  mkdirSync(dir, { recursive: true })
  writeFileSync(sessionsFile(env), JSON.stringify(states, null, 2))
}

/**
 * Load persisted session states. Any failure — missing file, invalid
 * JSON, wrong shape — returns an empty record: state uncertainty is
 * handled by 04's rule (ask, never guess), not by trusting bad data.
 */
export function loadSessions(env: Record<string, string | undefined> = process.env): Record<string, SessionState> {
  const file = sessionsFile(env)
  if (!existsSync(file)) return {}
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"))
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {}
    const out: Record<string, SessionState> = {}
    for (const [k, v] of Object.entries<any>(parsed)) {
      if (v && Array.isArray(v.filesInPlay) && Array.isArray(v.openLoops)) out[k] = v as SessionState
    }
    return out
  } catch {
    return {}
  }
}
