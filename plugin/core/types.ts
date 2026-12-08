// Core routing types for budi-orc. Pure logic — no host imports here.

export interface PromptContext {
  text: string
  /** File currently active in the editor, if the host provides it. */
  activeFile?: string
  /** Reference counts for symbols named in the prompt, if the host counted them. */
  refCounts?: Record<string, number>
  /** True when the prompt carries an image attachment. */
  hasImage?: boolean
  /** Estimated context size the prompt needs, in tokens. */
  contextTokens?: number
}

export interface RouteConstraints {
  needs_tools?: boolean
  needs_vision?: boolean
  min_context_tokens?: number
}

export interface RouteOption {
  name: string
  tier: "scout" | "workhorse" | "frontier"
  constraints?: RouteConstraints
}

export type Decision =
  | {
      kind: "explicit"
      agent: string
      visual?: boolean
      reason: string
    }
  | {
      kind: "route"
      route: "executor" | "scout"
      tier: "workhorse" | "scout"
      checks: string[]
      visual?: boolean
      reason: string
    }
  | {
      kind: "jev"
      vetoes: string[]
      failedChecks: string[]
      eligibleRoutes: string[]
      visual?: boolean
      reason: string
    }

export interface ContinuityConfig {
  explicitNewTask: string[]
  explicitContinue: string[]
  bareApprovals: string[]
  followUpVerbs: string[]
  /** Prompt-start phrases that approve a plan and advance the task
   *  to its next phase (planner → executor). Planner tasks only. */
  phaseAdvance?: string[]
}

export interface RulesConfig {
  /** How user questions are resolved when a decision is genuinely
   *  ambiguous (decision 24): "announce" (default) proceeds on the
   *  system's suggestion and announces the assumption in the turn —
   *  no blocking question, because on the primary host the question
   *  UI never renders; "form" restores the blocking ask for hosts
   *  whose clients render forms. */
  askMode?: "announce" | "form"
  /** Decision 26: the Jev confidence required to overturn a
   *  rule-decided continuity continue, by rule strength. Tuning is
   *  a config edit, never a code release. */
  jevAuthority?: { weakOverturn?: number; strongOverturn?: number; announceFloor?: number }
  continuity?: ContinuityConfig
  verbs: string[]
  uncertaintyWords: string[]
  architectureWords: string[]
  scopeWords: string[]
  sensitiveFilePatterns: string[]
  ceilings: { maxDiffLines: number; maxRenameRefs: number }
}
