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
}

export function formatCostLine(u: UsageEvent, model?: string): string {
  return (
    `cost line: ${model ?? "model"} · in ${u.input} · out ${u.output} · ` +
    `cache read ${u.cacheRead} · cache write ${u.cacheWrite} · $${u.cost.toFixed(6)}`
  )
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
