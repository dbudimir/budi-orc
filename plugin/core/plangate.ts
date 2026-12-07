// Plan quality gate (subtask 07): before the executor burns tokens on
// a spec, Jev Scores it (1–10) and code checks the structural elements
// — files named, types pinned, verification steps present. A low score
// returns the spec to its author with the gaps listed. Scoped edits
// skip the gate. Failure mode: fail-open — a Jev error passes the spec
// with a note, never blocks. The revision loop is capped by the loop
// guard (10); at the cap the user is asked.

import type { JevClient } from "./jev"
import { LoopGuard } from "./loopguard"

export const SCORE_CRITERIA = [
  "1 = unusable: no files named, no types pinned, no verification steps",
  "5 = partial: some elements present but material gaps remain",
  "10 = fully specified: files named, types pinned, verification steps present",
]

export const PASS_SCORE = 7

export function assessSpec(spec: string): string[] {
  const gaps: string[] = []
  if (!/[\w./-]+\.[a-z]{1,5}\b/.test(spec)) gaps.push("no files named")
  if (!/(interface\s|type\s+\w+\s*=|:\s*(boolean|string|number|void|Promise)|\{\s*\w+:)/.test(spec))
    gaps.push("types not pinned")
  if (!/\b(test|tests|verify|verification|check|run|lint|type-?check)\b/i.test(spec))
    gaps.push("no verification steps")
  return gaps
}

/** Jev Score answers are a position across the criteria legend (0..n-1); normalize to 1–10. */
export function normalizeScore(raw: number, criteriaCount: number): number {
  const norm = Math.min(1, Math.max(0, raw / (criteriaCount - 1)))
  return Math.round((1 + 9 * norm) * 10) / 10
}

export type GateVerdict =
  | { verdict: "skip"; reason: string }
  | { verdict: "pass"; score?: number; gaps: string[]; note?: string }
  | { verdict: "return"; score: number; gaps: string[]; round: number }
  | { verdict: "ask-user"; score: number; gaps: string[]; reason: string }

export async function gateSpec(
  spec: string | undefined,
  opts: { jev?: JevClient; guard: LoopGuard; taskKey: string; scopedEdit?: boolean },
): Promise<GateVerdict> {
  if (opts.scopedEdit || !spec) return { verdict: "skip", reason: "scoped edit / no spec — gate skipped" }
  const gaps = assessSpec(spec)
  if (!opts.jev) return { verdict: "pass", gaps, note: "jev not configured — passed with note (fail-open)" }

  let score: number
  try {
    const res = await opts.jev.decide(
      `A planner wrote this spec for a coding task: "${spec.slice(0, 2000)}"`,
      {
        quality: {
          type: "score",
          instructions: "Score this spec's completeness for an executor: files named, types pinned, verification steps present.",
          criteria: SCORE_CRITERIA,
        },
      },
    )
    const raw = (res.answers.quality as any)?.score
    if (typeof raw !== "number") return { verdict: "pass", gaps, note: "jev score unparsable — passed with note (fail-open)" }
    score = normalizeScore(raw, SCORE_CRITERIA.length)
  } catch {
    return { verdict: "pass", gaps, note: "jev error — passed with note (fail-open)" }
  }

  if (score >= PASS_SCORE) return { verdict: "pass", score, gaps }
  const { count, exceeded } = opts.guard.attempt(opts.taskKey)
  if (exceeded) {
    return { verdict: "ask-user", score, gaps, reason: `spec returned ${count - 1} times already — loop guard cap reached` }
  }
  return { verdict: "return", score, gaps, round: count }
}
