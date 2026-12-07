// Jev via OpenRouter (subtask 05, decision 17). One call per
// non-explicit prompt carries every open question: route, continuity
// (when a session is active), and a visual-capture recommendation.
// Packets are minimized summaries — the last message truncated, the
// active brief, structured signals — never the transcript, never file
// contents. Shadow mode: where a rule decided, Jev's answer is logged
// for agreement measurement and the rule wins.

export interface JevAnswer {
  choice: string
  probabilities: Record<string, number>
  confidence: number
  /** Set for Score questions: a position across the criteria legend (0..n-1). */
  score?: number
}

export interface JevAnswers {
  answers: Record<string, JevAnswer>
  costUsd?: number
  model?: string
}

export interface JevClient {
  decide(state: string, questions: Record<string, unknown>): Promise<JevAnswers>
}

export const ROUTE_CRITERIA: Record<string, string> = {
  executor: "A small, well-specified edit or change with a clear target (executor/workhorse tier)",
  scout: "A pure question or information lookup with no change requested (scout tier)",
  planner: "Design, architecture, planning, or an ambiguous/multi-step task needing a frontier model (planner/frontier tier)",
  "user-selected": "None of the above fits; leave the choice to the user's selected model",
}

export const CONTINUITY_CRITERIA: Record<string, string> = {
  "continue-same-phase": "The prompt continues the active task in its current phase (follow-up, correction, approval, feedback)",
  "continue-next-phase": "The prompt continues the active task but moves it to its next planned phase",
  "new-task": "The prompt starts a new, unrelated task",
}

export interface PacketContext {
  prompt: string
  sessionActive: boolean
  brief?: string
  filesInPlay?: string[]
  taskStatus?: string
  openLoops?: string[]
  ruleRoute?: string
  continuitySignal?: string
  maxPromptChars?: number
}

export function buildPacket(ctx: PacketContext): { state: string; questions: Record<string, unknown> } {
  const max = ctx.maxPromptChars ?? 2000
  const prompt = ctx.prompt.length > max ? ctx.prompt.slice(0, max) + "…[truncated]" : ctx.prompt
  const lines = [`The user typed this prompt into a coding assistant: "${prompt}"`]
  if (ctx.sessionActive) {
    lines.push(`Active task brief: "${ctx.brief ?? ""}" (status: ${ctx.taskStatus ?? "unknown"})`)
    lines.push(`Files in play: ${(ctx.filesInPlay ?? []).join(", ") || "none"}`)
    lines.push(`Open loops: ${(ctx.openLoops ?? []).join("; ") || "none"}`)
  }
  if (ctx.ruleRoute) lines.push(`Deterministic rules routed this to: ${ctx.ruleRoute}`)
  if (ctx.continuitySignal) lines.push(`Continuity signal from rules: ${ctx.continuitySignal}`)

  const questions: Record<string, unknown> = {
    route: {
      type: "choice",
      instructions: "Which route should handle this prompt?",
      criteria: ROUTE_CRITERIA,
    },
    visual: {
      type: "choice",
      instructions: "Would a screenshot/visual capture help the user verify this work?",
      criteria: {
        capture: "The work changes something visual the user would want to see",
        none: "No visual verification is useful for this prompt",
      },
    },
    bundle: {
      type: "choice",
      instructions: "Which tool bundle does this task's phase need?",
      criteria: {
        "files-search": "Read-only investigation: read, search and find files only",
        edit: "File editing with search, no shell access",
        "edit-shell": "File editing plus shell commands and execution",
        web: "Web research: fetch and search the web plus read local files",
        delegation: "Planning/coordination: editing, shell, skills and sub-agents",
        full: "The complete tool catalog, nothing removed",
      },
    },
  }
  if (ctx.sessionActive) {
    questions.continuity = {
      type: "choice",
      instructions: "Is this prompt a continuation of the active task or a new task?",
      criteria: CONTINUITY_CRITERIA,
    }
  }
  return { state: lines.join("\n"), questions }
}

export function parseAnswers(json: any): JevAnswers {
  const answers: Record<string, JevAnswer> = {}
  for (const [k, v] of Object.entries<any>(json?.answers ?? {})) {
    answers[k] = {
      choice: v.choice,
      probabilities: v.probabilities ?? {},
      confidence: v.confidence ?? 0,
      score: typeof v.score === "number" ? v.score : undefined,
    }
  }
  return { answers, costUsd: json?.usage?.cost, model: json?.model }
}

export class OpenRouterJevClient implements JevClient {
  constructor(
    private apiKey: string,
    private timeoutMs = 15000,
    private fetchFn: typeof fetch = fetch,
  ) {}

  async decide(state: string, questions: Record<string, unknown>): Promise<JevAnswers> {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs)
    try {
      const res = await this.fetchFn("https://openrouter.ai/api/alpha/decisions", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({ model: "typesafe/jev-1.14", state, questions }),
      })
      if (!res.ok) throw new Error(`jev http ${res.status}`)
      return parseAnswers(await res.json())
    } finally {
      clearTimeout(timer)
    }
  }
}

/** Top probability of an answer's chosen option. */
export function topProbability(a: JevAnswer): number {
  return a.probabilities[a.choice] ?? a.confidence ?? 0
}
