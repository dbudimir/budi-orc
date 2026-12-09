// Report cost line (subtask 12 — the one build item there): every
// completed turn contributes a one-line token + cost note, so sessions
// can be matched to tasks and Jev's decisions audited against savings.

export interface UsageEvent {
  sessionID: string
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  cost: number
  /** The model that served the step, when known (decision 32
   *  companion: cost lines must name it — the harvest analysis had
   *  to infer attribution because they did not). */
  model?: string
}

export function formatCostLine(u: UsageEvent, model?: string): string {
  return (
    `cost line: ${model ?? "model"} · in ${u.input} · out ${u.output} · ` +
    `cache read ${u.cacheRead} · cache write ${u.cacheWrite} · $${u.cost.toFixed(6)}`
  )
}

/** Assemble a completed task's report (13): route chain, decisions,
 *  visual outcome, and the session cost ledger at close. */
export function buildTaskReport(input: {
  brief: string
  route: string
  tier: string
  model: string
  catalogHash?: string
  visual?: string
  costLine: string
  shadowNote?: string
  /** "in progress" for the live report refreshed each turn
   *  (decision 25); "closed" when the task ends. */
  status?: string
}): string {
  const lines = [
    `# Task report`,
    ``,
    ...(input.status ? [`- **Status:** ${input.status}`, ``] : []),
    `- **Task:** ${input.brief}`,
    `- **Route:** ${input.route} → tier ${input.tier} → ${input.model}`,
    `- **Tool catalog:** ${input.catalogHash ?? "unrestricted"}`,
    `- **Visual capture:** ${input.visual ?? "not decided"}`,
    `- **Cost (session ledger at close):** ${input.costLine}`,
  ]
  if (input.shadowNote) lines.push(`- **Shadow mode:** ${input.shadowNote}`)
  return lines.join("\n") + "\n"
}

/** Accumulates usage events per session for the task report. */
export class CostLedger {
  private bySession = new Map<string, UsageEvent & { steps: number }>()
  add(u: UsageEvent): void {
    const cur = this.bySession.get(u.sessionID) ?? { ...u, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, steps: 0 }
    cur.input += u.input
    cur.output += u.output
    cur.cacheRead += u.cacheRead
    cur.cacheWrite += u.cacheWrite
    cur.cost += u.cost
    cur.steps++
    this.bySession.set(u.sessionID, cur)
  }
  total(sessionID: string): (UsageEvent & { steps: number }) | undefined {
    return this.bySession.get(sessionID)
  }
  totalLine(sessionID: string, model?: string): string | undefined {
    const t = this.bySession.get(sessionID)
    return t ? `${formatCostLine(t, model)} · steps ${t.steps} (session total)` : undefined
  }
}
