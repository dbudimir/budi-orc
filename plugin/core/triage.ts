// Verification triage (subtask 08): after an edit, choose the
// verification level from the diff's shape — targeted tests, full
// suite, or tests + type-check + lint. Any doubt takes the FULLER
// check. Failure mode: fail-safe — a Jev error means the fullest
// level, never less checking. A non-git tree (no diff) is fullest.

import type { JevAnswer, JevClient } from "./jev"

export const LEVELS = ["targeted", "full", "fullest"] as const
export type Level = (typeof LEVELS)[number]

export interface DiffShape {
  files: string[]
  addedLines: string[]
  removedLines: string[]
  touchesAuth: boolean
  publicApi: boolean
  typoOnly: boolean
}

const CODE_TOKENS = /\b(function|const|let|var|return|if|for|while|import|export|class|=>)\b/

export function diffShape(diff: string): DiffShape {
  const files = [...diff.matchAll(/^diff --git a\/(\S+)/gm)].map((m) => m[1])
  const addedLines = diff.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).map((l) => l.slice(1))
  const removedLines = diff.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---")).map((l) => l.slice(1))
  const all = addedLines.join("\n")
  const touchesAuth = files.some((f) => /auth|session|token|password|login/i.test(f)) || /\b(password|credential|jwt|oauth)\b/i.test(all)
  const publicApi = addedLines.some((l) => /^\s*export\s/.test(l)) || files.some((f) => /(^|\/)(index|api|public)\.[a-z]+$/.test(f))
  const changed = [...addedLines, ...removedLines]
  const typoOnly =
    changed.length > 0 &&
    changed.length <= 6 &&
    changed.every((l) => {
      const t = l.trim()
      return t.startsWith("//") || t.startsWith("*") || t.startsWith("#") || !CODE_TOKENS.test(t)
    })
  return { files, addedLines, removedLines, touchesAuth, publicApi, typoOnly }
}

/** The deterministic floor: triage never goes below this, whatever Jev says. */
export function deterministicFloor(shape: DiffShape | undefined): Level {
  if (!shape || shape.files.length === 0) return "fullest" // no diff to triage from
  if (shape.touchesAuth) return "fullest"
  if (shape.publicApi) return "full"
  if (shape.typoOnly) return "targeted"
  return "full"
}

function higher(a: Level, b: Level): Level {
  return LEVELS[Math.max(LEVELS.indexOf(a), LEVELS.indexOf(b))]
}
function oneUp(l: Level): Level {
  return LEVELS[Math.min(LEVELS.indexOf(l) + 1, LEVELS.length - 1)]
}

export interface TriageResult {
  level: Level
  via: "floor" | "jev" | "fail-safe-fullest"
  reason: string
}

export async function triageVerification(
  diff: string | undefined,
  opts: { jev?: JevClient; gate?: number } = {},
): Promise<TriageResult> {
  const gate = opts.gate ?? 0.6
  const shape = diff ? diffShape(diff) : undefined
  const floor = deterministicFloor(shape)
  if (!opts.jev) return { level: floor, via: "floor", reason: `deterministic floor (${describe(shape)})` }
  if (!shape || shape.files.length === 0)
    return { level: "fullest", via: "fail-safe-fullest", reason: "no diff available — fullest (fail-safe)" }

  let answer: JevAnswer | undefined
  try {
    const res = await opts.jev.decide(
      `A code change touched files: ${shape.files.join(", ")}. Auth-related: ${shape.touchesAuth}. Public API change: ${shape.publicApi}. Changed lines: ${shape.addedLines.length + shape.removedLines.length}.`,
      {
        verification: {
          type: "choice",
          instructions: "How much verification does this change need?",
          criteria: {
            targeted: "Only the tests for the touched area need to run (tiny, low-risk change)",
            full: "The full test suite should run (behavior or API changed)",
            fullest: "Full suite plus type-check and lint (security-sensitive or wide-reaching change)",
          },
        },
      },
    )
    answer = res.answers.verification
  } catch {
    return { level: "fullest", via: "fail-safe-fullest", reason: "jev error — fullest (fail-safe)" }
  }

  if (!answer || !LEVELS.includes(answer.choice as Level)) {
    return { level: "fullest", via: "fail-safe-fullest", reason: "jev answer unusable — fullest (fail-safe)" }
  }
  const p = answer.probabilities[answer.choice] ?? answer.confidence ?? 0
  const jevLevel = answer.choice as Level
  if (p < gate) {
    // Doubt → the fuller check: one level above Jev's pick, never below the floor.
    return { level: higher(floor, oneUp(jevLevel)), via: "jev", reason: `jev low confidence (${p.toFixed(2)}) → fuller check` }
  }
  return { level: higher(floor, jevLevel), via: "jev", reason: `jev picked ${jevLevel} (p=${p.toFixed(2)}), floor ${floor}` }
}

function describe(shape?: DiffShape): string {
  if (!shape || shape.files.length === 0) return "no diff"
  if (shape.touchesAuth) return "auth-touching"
  if (shape.publicApi) return "public API change"
  if (shape.typoOnly) return "typo-only"
  return "ordinary change"
}
