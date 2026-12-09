// Host adapter interface (decisions 18–19). The core speaks only these
// verbs; each host CLI gets one adapter implementing them. Capability
// flags are explicit: the core checks them and degrades deliberately —
// an adapter must never silently fake a capability it does not have.

export interface PromptEvent {
  sessionID: string
  text: string
  activeFile?: string
  hasImage?: boolean
}

export interface UsageReport {
  sessionID: string
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  cost: number
  /** The model that served the step, when the host reports it. */
  model?: string
}

export type SessionEventKind = "created" | "compacted" | "ended"

export interface HostCapabilities {
  canHold: boolean
  canRestrictToolsMidSession: boolean
  canSwitchModelMidSession: boolean
  canReportCacheTokens: boolean
}

export interface HostAdapter {
  readonly capabilities: HostCapabilities
  /** Register the prompt interceptor. The handler may modify the prompt
   *  text and may await decisions before the turn dispatches. */
  onPrompt(handler: (p: PromptEvent) => Promise<{ text: string }>): void
  /** Hold the current turn and ask the user a multiple-choice question.
   *  Resolves with the chosen value, or undefined on cancel/timeout.
   *  NOTE (field evidence, Dec 7 2026): on OpenCode 2.4.5's TUI these
   *  forms never surfaced for the user — every ask went unanswered to
   *  timeout. Kept for hosts that render forms; user-facing command
   *  output must NOT depend on it (see showReadout). */
  holdAndAsk(sessionID: string, title: string, options: { value: string; label: string }[]): Promise<string | undefined>
  /** Present a readout in the session, immediately and verbatim.
   *  This is the only channel that reliably renders in the 2.4.5
   *  TUI: command return values are discarded (204, no transcript
   *  entry), forms never surfaced, and queued (resume:false)
   *  synthetic notices often never appeared for the user at all
   *  (field reports, Dec 7–8 2026). The adapter therefore wakes
   *  the session with the readout framed as a repeat-verbatim
   *  instruction; the model's reply IS the readout. Costs one
   *  small turn on the session's model — the price of a visible,
   *  system-voiced readout on this host. */
  showReadout(sessionID: string, text: string): Promise<void>
  /** Switch a session's model (provider slug, e.g. openrouter-style id). */
  switchModel(sessionID: string, providerID: string, modelID: string): Promise<void>
  /** Restrict the tool catalog for subsequent dispatches in a session.
   *  `null` restores the full catalog. */
  restrictTools(sessionID: string, allowed: string[] | null): void
  /** Subscribe to per-turn usage reports (incl. cache tokens). */
  onUsage(handler: (u: UsageReport) => void): void
  /** Optional: fires once per completed model turn (the step that
   *  ends the turn, not tool-call steps). Used to run the visual
   *  capture for tasks that decided "capture" (decision 25). */
  onTurnEnd?: (handler: (sessionID: string) => void) => void
  /** Subscribe to session lifecycle events. */
  onSessionEvent(handler: (kind: SessionEventKind, sessionID: string) => void): void
}
