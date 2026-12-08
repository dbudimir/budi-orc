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
  /** Strength of a rule-decided continue (decision 26): turn.ts
   *  lets a confident Jev new-task verdict overturn it, at a
   *  threshold that rises with strength (weak ≥ 0.7, strong ≥
   *  0.85 by default; both config, rules.json → jevAuthority).
   *  Unmarked outcomes (explicit signals, approvals) are
   *  overwhelming and never overturned. */
  strength?: "weak" | "strong"
}

const STOPWORDS = new Set([
  "the", "a", "an", "to", "of", "in", "on", "for", "and", "or", "with",
  "that", "this", "it", "is", "are", "be", "page", "app", "thing",
  "stuff", "feature", "function", "code", "file", "make", "add",
  // Function words and generic verbs (field fix, Dec 8 2026): a task
  // brief is a full sentence, so its ordinary English — "what",
  // "task", "would", "like", "give", "users" — must never count as
  // a reference to the task. A session stayed glued to a planning
  // task for two prompts on the strength of the shared word "what".
  "what", "would", "like", "from", "made", "task", "want", "need",
  "could", "should", "have", "just", "some", "more", "does", "there",
  "when", "where", "which", "your", "users", "user", "then", "than",
  "them", "they", "been", "were", "will", "about", "into", "over",
  "after", "before", "because", "while", "very", "really", "much",
  "many", "each", "other", "same", "give", "given", "lets", "going",
  "one", "all", "any", "now", "see", "way", "work", "well", "back",
  "also", "even", "still", "much", "such", "only", "over", "per",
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
  phaseAdvance: ["go with", "lets go with", "let's go with", "proceed with", "proceed", "implement it", "build it"],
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

  // 1b. Plan approval advances the phase (decision 25): on a
  // PLANNER task, an approval — a phase-advance phrase ("lets go
  // with your recommendations", "proceed") or a bare approval —
  // means "build the plan", not "keep planning". Before this, the
  // outcome existed only as a Jev option and even then changed
  // nothing: implementation ran on the frontier planner model.
  const isApproval = wholePromptAny(cfg.bareApprovals).test(t) || isBareApproval(t, cfg.bareApprovals)
  if (task.agent === "planner" && (isApproval || (cfg.phaseAdvance?.length && startsWithAny(cfg.phaseAdvance).test(t))))
    return { outcome: "continue-next-phase", signal: "plan approved → next phase" }

  // 2a. Bare approvals continue (esp. answers to an agent question),
  // including natural combinations of approval phrases.
  if (isApproval)
    return { outcome: "continue-same-phase", signal: "bare approval" }

  // 2a-ii. Status questions about the active task continue.
  if (STATUS_QUESTION.test(t) && namedFiles(t).length === 0)
    return { outcome: "continue-same-phase", signal: "status question about the active task", strength: "strong" }

  const briefWords = new Set(contentWords(task.brief))
  const promptWords = contentWords(t)
  const overlap = promptWords.filter((w) => briefWords.has(w))
  const files = namedFiles(t)
  const filesOutside = files.filter((f) => !state.filesInPlay.includes(f))
  const novelWords = promptWords.filter((w) => !briefWords.has(w))
  const hasNewGoal =
    ACTION_VERBS.test(t) && novelWords.length >= 2 && overlap.length === 0 && filesOutside.length === files.length

  // Match strength (field fix, Dec 8 2026; generalized by decision
  // 26): the catastrophic glue cases ("what", "task") are stopwords
  // now and never reach here. A SINGLE shared content word is a
  // weak reference; ≥2 shared words, or a shared word naming a
  // file in play, is strong. Either way the continue is marked —
  // turn.ts applies the Jev veto at the strength's threshold.
  const fileWords = new Set(
    [...state.filesInPlay, ...namedFiles(task.brief)].flatMap((f) => contentWords(f.replace(/\.[a-z0-9]+$/i, ""))),
  )
  const weakReference = overlap.length === 1 && !fileWords.has(overlap[0])

  // 2b. References the active task's output, no new goal → continue.
  // (Also covers the reported-task case: a linked follow-up reopens it.)
  if (overlap.length > 0 && !hasNewGoal)
    return {
      outcome: "continue-same-phase",
      signal: `references active task (${overlap.join(", ")})`,
      strength: weakReference ? "weak" : "strong",
    }

  // 2c. Every named file is in play + a follow-up verb → continue.
  if (files.length > 0 && filesOutside.length === 0 && containsAnyWord(cfg.followUpVerbs).test(t))
    return { outcome: "continue-same-phase", signal: "follow-up verb, files in play", strength: "strong" }

  // 2d. Follow-up verb with no new target at all → continue.
  if (containsAnyWord(cfg.followUpVerbs).test(t) && files.length === 0 && !hasNewGoal)
    return { outcome: "continue-same-phase", signal: "follow-up verb, no new target", strength: "weak" }

  // 2e. Speaks to an open loop → continue.
  if (state.openLoops.length > 0) {
    const loopWords = new Set(state.openLoops.flatMap((l) => contentWords(l)))
    if (promptWords.some((w) => loopWords.has(w)))
      return { outcome: "continue-same-phase", signal: "speaks to an open loop", strength: "strong" }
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

/** Is this line plausibly authored prose (vs machine output)?
 *  Prose: reasonably short, several real words, mostly letters.
 *  Stack frames, test-runner markers, JSON and log lines fail it. */
function isProseLine(line: string): boolean {
  const t = line.trim()
  if (!t || t.length > 300) return false
  // Machine shapes first: stack frames are full of alphabetic
  // tokens and pass a naive word test, so reject them (and
  // call-site coordinates, error banners, runner glyphs) by form.
  if (/^\s*at\s/.test(line)) return false
  if (/:\d+:\d+/.test(t)) return false
  if (/^\S+:\d+$/.test(t)) return false // path:line with no spaces (dump header lines)
  if (/^error:/i.test(t)) return false
  if (/^[ℹ✖✔⚠]/.test(t)) return false
  const words = t.match(/[A-Za-z][A-Za-z'-]*/g) ?? []
  if (words.length < 3) return false
  const letters = words.join("").length
  return letters >= t.replace(/\s/g, "").length * 0.45
}

/** Derive a task brief from the user's AUTHORED lines (Dec 8,
 *  2026 — the S22 finding). A paste-first prompt (an incident
 *  report, a stack dump) otherwise makes the brief the paste
 *  verbatim, and continuity then matches on machine boilerplate
 *  (node, module, package, json…) instead of the user's words:
 *  dumps resemble each other, so the wrong things glue and the
 *  right things split.
 *
 *  The paste is found POSITIONALLY, not line-by-line: machines
 *  write English too — node wraps its warnings into grammatical
 *  paragraphs that pass any per-line prose test, and the
 *  paragraph can precede the structured output in the stream
 *  (both failure shapes seen in live S22 verification). So the
 *  paste is anchored on the machine-shaped cluster and expanded
 *  over prose lines contiguous with it — only a blank line
 *  marks where the user's own writing resumes — and the
 *  authored blocks outside are capped at ~240 chars each.
 *  Fenced blocks
 *  are stripped first. The FULL prompt still goes to the model
 *  untouched, and named files are still extracted from the full
 *  text (a dump's file paths genuinely are in play). Prompts
 *  with no paste are returned unchanged; an all-paste prompt
 *  falls back to its head. */
export function deriveBrief(text: string): string {
  const noFences = text.replace(/```[\s\S]*?(```|$)/g, "\n")
  const hadFences = noFences !== text
  const lines = noFences.split("\n")
  const prose = lines.map(isProseLine)
  const machine = lines.map((l, i) => l.trim() !== "" && !prose[i])
  // The machine cluster: first machine-shaped line with ≥2 more
  // in the next four lines, and the symmetric last one.
  let start = -1
  let end = -1
  for (let i = 0; i < lines.length; i++) {
    if (machine[i] && machine.slice(i + 1, i + 5).filter(Boolean).length >= 2) {
      start = i
      break
    }
  }
  for (let i = lines.length - 1; i >= 0; i--) {
    if (machine[i] && machine.slice(Math.max(0, i - 4), i).filter(Boolean).length >= 2) {
      end = i + 1
      break
    }
  }
  if (start === -1 || end === -1) {
    // No paste body detected: unchanged, unless fences were
    // stripped — then keep the prose that surrounded them.
    if (!hadFences) return text
    const kept = lines.filter((_, i) => prose[i]).join(" ").replace(/\s+/g, " ").trim()
    return kept || text.slice(0, 200).trim()
  }
  // Expand the paste over prose lines CONTIGUOUS with the
  // cluster (no blank line between): machine output begins and
  // ends with prose-shaped text (the wrapped warning paragraph
  // precedes the structured output in the stream), and only a
  // blank line marks where the user's own writing resumes.
  while (start > 0 && prose[start - 1]) start--
  while (end < lines.length && prose[end]) end++
  // What remains outside is authored — but keep the brief brief:
  // each outside block (lead-in, tail) is capped at ~240 chars
  // of whole lines.
  const cappedBlock = (idxs: number[]): string[] => {
    const out: string[] = []
    let chars = 0
    for (const i of idxs) {
      if (!prose[i]) continue
      chars += lines[i].trim().length
      if (chars > 240 && out.length > 0) break
      out.push(lines[i].trim())
    }
    return out
  }
  const lead = cappedBlock(lines.map((_, i) => i).filter((i) => i < start))
  const tail = cappedBlock(lines.map((_, i) => i).filter((i) => i >= end))
  const kept = [...lead, ...tail].join(" ").replace(/\s+/g, " ").trim()
  return kept || text.slice(0, 200).trim()
}

export function beginTask(state: SessionState, brief: string, phase: string, agent: string, model: string, catalogHash: string): SessionState {
  return {
    ...state,
    activeTask: { id: `task-${Date.now()}`, brief: deriveBrief(brief), status: "in-progress", phase, agent, model },
    catalogHash,
    filesInPlay: [...new Set([...state.filesInPlay, ...namedFiles(brief)])],
  }
}

/** Advance the SAME task to its next phase (decision 25): identity,
 *  brief and status are preserved; agent, model, phase and the
 *  locked catalog move to the new phase's. A phase boundary is a
 *  clean boundary, so the catalog change does not break cache
 *  discipline. */
export function advancePhase(state: SessionState, phase: string, agent: string, model: string, catalogHash: string): SessionState {
  if (!state.activeTask) return state
  return {
    ...state,
    activeTask: { ...state.activeTask, phase, agent, model },
    catalogHash,
  }
}
