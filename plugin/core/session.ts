// Session continuity (subtask 04): is this prompt a continuation of the
// active task, or a new task? Decided BEFORE routing. Explicit user
// signals win; strong deterministic signals decide in code; the rest go
// to the Jev continuity question (same call as routing, subtask 05);
// genuine ambiguity asks the user — there is no silent default.

export type TaskStatus = "in-progress" | "awaiting-user" | "reported"

export interface ActiveTask {
  id: string
  brief: string
  status: TaskStatus
  phase: string
  agent: string
  model: string
  /** Visual capture decision for this task (09): "capture" | "skip". */
  visual?: string
}

export interface SessionState {
  activeTask?: ActiveTask
  /** Serialized tool catalog identity for the active phase (cache prefix). */
  catalogHash?: string
  filesInPlay: string[]
  openLoops: string[]
}

export type ContinuityOutcome =
  | "continue-same-phase"
  | "continue-next-phase"
  | "new-task"

export interface ContinuityResult {
  outcome: ContinuityOutcome | "jev" | "ask"
  signal: string
  /** When outcome is "ask": the state-dependent suggestion. */
  suggestion?: "continue" | "new-task"
}

const STOPWORDS = new Set([
  "the", "a", "an", "to", "of", "in", "on", "for", "and", "or", "with",
  "that", "this", "it", "is", "are", "be", "page", "app", "thing",
  "stuff", "feature", "function", "code", "file", "make", "add",
])

export function contentWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z0-9-]*/g) ?? []).filter(
    (w) => w.length >= 4 && !STOPWORDS.has(w),
  )
}

export function namedFiles(text: string): string[] {
  return text.match(/[\w./-]+\.[a-z]{1,5}\b/g) ?? []
}

const ACTION_VERBS = /\b(spec|build|create|write|design|implement|add|make|develop|plan)\b/i

// Continuity phrases are CONFIG (config/rules.json -> continuity), so
// the shadow-review automation (14) can tune them like every other
// rule. These defaults mirror rules.json and apply only when no config
// is supplied.
import type { ContinuityConfig } from "./types"

export const DEFAULT_CONTINUITY: ContinuityConfig = {
  explicitNewTask: ["new task", "different thing", "another thing", "separate task"],
  explicitContinue: ["same task", "same thing", "continue task", "continue with task", "continue the task"],
  bareApprovals: ["yes", "yeah", "yep", "ok", "okay", "sure", "go ahead", "do it", "please do", "ship it", "approved", "lgtm"],
  followUpVerbs: ["also", "tweak", "undo", "revert", "retry", "again", "instead", "adjust", "polish"],
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const startsWithAny = (phrases: string[]) => new RegExp(`^(${phrases.map(esc).join("|")})\\b`, "i")
const wholePromptAny = (phrases: string[]) => new RegExp(`^(${phrases.map(esc).join("|")})[.! ]*$`, "i")

/**
 * Bare approvals also arrive combined — "yeah go ahead", "yes do it",
 * "ok sure" — which a whole-prompt match against single phrases
 * misses (field report: "yeah go ahead" fell through to a continuity
 * ask and hung a session for the full ask timeout). A prompt counts
 * as a bare approval when every token in it comes from the approval
 * phrases' vocabulary. Any content word ("yeah but change the
 * color") disqualifies it.
 */
export function isBareApproval(text: string, phrases: string[]): boolean {
  const vocab = new Set(phrases.flatMap((p) => p.toLowerCase().split(/\s+/)))
  const tokens = text
    .toLowerCase()
    .replace(/[.!?,;:]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
  return tokens.length > 0 && tokens.every((tok) => vocab.has(tok))
}

/** Status questions about the active task ("did you make the edit?",
 *  "is it done?") are follow-ups, not new goals — they ask about the
 *  task's state and name no new target. */
const STATUS_QUESTION = /^(did|do|does|is|are|was|were|have|has|what happened|why did|why is)\b/i
const containsAnyWord = (words: string[]) => new RegExp(`\\b(${words.map(esc).join("|")})\\b`, "i")

export function decideContinuity(state: SessionState, text: string, cfg: ContinuityConfig = DEFAULT_CONTINUITY): ContinuityResult {
  const task = state.activeTask
  if (!task) return { outcome: "new-task", signal: "no active task" }
  const t = text.trim()

  // 1. Explicit user signals win, always.
  if (startsWithAny(cfg.explicitNewTask).test(t))
    return { outcome: "new-task", signal: "explicit: user said new task" }
  if (startsWithAny(cfg.explicitContinue).test(t))
    return { outcome: "continue-same-phase", signal: "explicit: user said same task" }

  // 2a. Bare approvals continue (esp. answers to an agent question),
  // including natural combinations of approval phrases.
  if (wholePromptAny(cfg.bareApprovals).test(t) || isBareApproval(t, cfg.bareApprovals))
    return { outcome: "continue-same-phase", signal: "bare approval" }

  // 2a-ii. Status questions about the active task continue.
  if (STATUS_QUESTION.test(t) && namedFiles(t).length === 0)
    return { outcome: "continue-same-phase", signal: "status question about the active task" }

  const briefWords = new Set(contentWords(task.brief))
  const promptWords = contentWords(t)
  const overlap = promptWords.filter((w) => briefWords.has(w))
  const files = namedFiles(t)
  const filesOutside = files.filter((f) => !state.filesInPlay.includes(f))
  const novelWords = promptWords.filter((w) => !briefWords.has(w))
  const hasNewGoal =
    ACTION_VERBS.test(t) && novelWords.length >= 2 && overlap.length === 0 && filesOutside.length === files.length

  // 2b. References the active task's output, no new goal → continue.
  // (Also covers the reported-task case: a linked follow-up reopens it.)
  if (overlap.length > 0 && !hasNewGoal)
    return { outcome: "continue-same-phase", signal: `references active task (${overlap.join(", ")})` }

  // 2c. Every named file is in play + a follow-up verb → continue.
  if (files.length > 0 && filesOutside.length === 0 && containsAnyWord(cfg.followUpVerbs).test(t))
    return { outcome: "continue-same-phase", signal: "follow-up verb, files in play" }

  // 2d. Follow-up verb with no new target at all → continue.
  if (containsAnyWord(cfg.followUpVerbs).test(t) && files.length === 0 && !hasNewGoal)
    return { outcome: "continue-same-phase", signal: "follow-up verb, no new target" }

  // 2e. Speaks to an open loop → continue.
  if (state.openLoops.length > 0) {
    const loopWords = new Set(state.openLoops.flatMap((l) => contentWords(l)))
    if (promptWords.some((w) => loopWords.has(w)))
      return { outcome: "continue-same-phase", signal: "speaks to an open loop" }
  }

  // 2f. New goal: action verb + novel content + nothing in play → new task.
  if (hasNewGoal)
    return { outcome: "new-task", signal: "new goal object, no overlap with active brief" }

  // 3/4. No strong signal → Jev; if Jev can't settle it → ask the user.
  return {
    outcome: "jev",
    signal: "no strong deterministic signal",
    suggestion: task.status === "reported" ? "new-task" : "continue",
  }
}

/** The lean shown when the user must be asked (04 item 4). */
export function askSuggestion(state: SessionState): "continue" | "new-task" {
  return state.activeTask?.status === "reported" ? "new-task" : "continue"
}

export function beginTask(state: SessionState, brief: string, phase: string, agent: string, model: string, catalogHash: string): SessionState {
  return {
    ...state,
    activeTask: { id: `task-${Date.now()}`, brief, status: "in-progress", phase, agent, model },
    catalogHash,
    filesInPlay: [...new Set([...state.filesInPlay, ...namedFiles(brief)])],
  }
}
