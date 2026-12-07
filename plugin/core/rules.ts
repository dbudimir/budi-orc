// Deterministic routing rules (subtask 03). Implements the checklist in
// plans/initial-build/03-routing-plugin-rules.md exactly: a prompt takes a
// rule-based route only if every required check passes and no veto fires.
// Anything else is handed to the decider (Jev, subtask 05) with the list of
// vetoes / failed checks attached for logging and tuning.

import type { Decision, PromptContext, RouteOption, RulesConfig } from "./types"

const FILE_RE = /(?:[\w.-]+\/)*[\w.-]+\.[a-z]{1,5}\b/
const BACKTICK_RE = /`([^`]+)`/
const QUESTION_START_RE =
  /^(what|where|when|who|why|how|is|are|does|do|can|could|show me|list|explain|tell me)\b/i
const DIAGNOSTIC_RE = /\bwhy\b.*\b(fail|fails|failing|error|broken|crash|wrong|not working)\b/i
const FOLLOWUP_RE = /\b(and then|then fix|and fix|after that)\b/i

export function parseExplicit(text: string): { agent?: string; visual?: boolean; rest: string } {
  let visual: boolean | undefined
  let rest = text
  if (/\bno visuals?\b/i.test(text)) visual = false
  else if (/\bwith visuals?\b/i.test(text)) visual = true
  rest = rest.replace(/\b(with|no) visuals?\b/gi, "").trim()
  const m = rest.match(/@([a-z0-9_-]+)/i)
  const agent = m?.[1]
  if (agent) rest = rest.replace(m![0], "").trim()
  return { agent, visual, rest }
}

function findTarget(ctx: PromptContext): string | undefined {
  const bt = ctx.text.match(BACKTICK_RE)?.[1]
  if (bt) return bt
  const f = ctx.text.match(FILE_RE)?.[0]
  if (f) return f
  return ctx.activeFile
}

function verbsIn(text: string, verbs: string[]): string[] {
  const lower = ` ${text.toLowerCase()} `
  return verbs.filter((v) => lower.includes(` ${v} `) || lower.includes(` ${v}`))
}

function wordHits(text: string, words: string[]): string[] {
  const lower = text.toLowerCase()
  return words.filter((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower))
}

export function featuresOf(ctx: PromptContext, decisionKind: string) {
  return {
    needs_tools: decisionKind !== "question",
    needs_vision: Boolean(ctx.hasImage) || /\b(image|screenshot|visual|diagram)\b/i.test(ctx.text),
    contextTokens: ctx.contextTokens ?? 0,
  }
}

export function eligibleRoutes(
  routes: RouteOption[],
  features: { needs_tools: boolean; needs_vision: boolean; contextTokens: number },
): RouteOption[] {
  return routes.filter((r) => {
    const c = r.constraints ?? {}
    if (c.needs_tools && !features.needs_tools) return false
    if (c.needs_vision && !features.needs_vision) return false
    if (c.min_context_tokens && features.contextTokens < c.min_context_tokens) return false
    return true
  })
}

export const DEFAULT_ROUTES: RouteOption[] = [
  { name: "executor", tier: "workhorse", constraints: { needs_tools: true } },
  { name: "scout", tier: "scout", constraints: {} },
  { name: "planner", tier: "frontier", constraints: {} },
]

export function classify(ctx: PromptContext, cfg: RulesConfig, routes: RouteOption[] = DEFAULT_ROUTES): Decision {
  const { agent, visual, rest } = parseExplicit(ctx.text)
  if (agent) {
    return { kind: "explicit", agent, visual, reason: `@${agent} mention — explicit intent bypasses the decider` }
  }
  const text = rest || ctx.text
  const c: PromptContext = { ...ctx, text }
  const target = findTarget(c)
  const lower = text.toLowerCase()

  // --- Vetoes that force the decider regardless of route ---
  const vetoes: string[] = []
  const uncertainty = wordHits(text, cfg.uncertaintyWords)
  if (uncertainty.length) vetoes.push(`uncertainty words: ${uncertainty.join(", ")}`)
  const arch = wordHits(text, cfg.architectureWords)
  if (arch.length) vetoes.push(`architecture/design words: ${arch.join(", ")}`)
  const scope = wordHits(text, cfg.scopeWords)
  // "all" only counts as a scope word when it quantifies a target ("all files", "all usages")
  const scopeHits = scope.filter((w) => w !== "all" || /\ball\s+\w+/i.test(text))
  if (scopeHits.length) vetoes.push(`scope words: ${scopeHits.join(", ")}`)
  if (target && cfg.sensitiveFilePatterns.some((p) => target.toLowerCase().includes(p))) {
    vetoes.push(`sensitive file target: ${target}`)
  }
  const isQuestion = text.trim().endsWith("?") || QUESTION_START_RE.test(text.trim())
  if (/\bbug\b/i.test(text) && !target && !isQuestion) vetoes.push("bug described without a concrete target")
  if (vetoes.length) {
    return {
      kind: "jev", vetoes, failedChecks: [],
      eligibleRoutes: eligibleRoutes(routes, featuresOf(c, "edit")).map((r) => r.name),
      visual, reason: `vetoed from rule routing: ${vetoes[0]}`,
    }
  }

  // --- Route B: pure question -> scout ---
  if (isQuestion) {
    const editVerbs = verbsIn(text, cfg.verbs)
    if (DIAGNOSTIC_RE.test(text)) {
      return { kind: "jev", vetoes: ["diagnostic question implying a fix"], failedChecks: [],
        eligibleRoutes: eligibleRoutes(routes, featuresOf(c, "question")).map((r) => r.name),
        visual, reason: "diagnostic questions are ambiguous by design" }
    }
    if (editVerbs.length || FOLLOWUP_RE.test(text)) {
      return { kind: "jev", vetoes: [], failedChecks: ["question carries an edit verb or follow-up action clause"],
        eligibleRoutes: eligibleRoutes(routes, featuresOf(c, "question")).map((r) => r.name),
        visual, reason: "not a pure question" }
    }
    return { kind: "route", route: "scout", tier: "scout",
      checks: ["question form", "no edit verb", "no follow-up action clause"],
      visual, reason: "pure question → scout" }
  }

  // --- Route A: obvious small edit -> executor ---
  const checks: string[] = []
  const failed: string[] = []
  if (target) checks.push(`concrete target: ${target}`)
  else failed.push("no concrete target (no file path, backticked symbol, or active file)")

  const found = verbsIn(text, cfg.verbs)
  if (found.length) checks.push(`verb in lexicon: ${found.join(", ")}`)
  else failed.push("no verb from the lexicon")

  const secondAction = /\b(and then|then|also)\b/i.test(text) && verbsIn(text.replace(/\b(and then|then|also)\b/i, " "), cfg.verbs).length >= 1 && found.length >= 1 && /\b(and then|then|also)\s+\w*\s*(rename|change|remove|delete|add|bump|update|move|replace)/i.test(text)
  if (secondAction) failed.push("more than one action (second verb after a conjunction)")
  else checks.push("single action")

  const needsValue = found.some((v) => ["rename", "change", "replace", "update", "bump"].includes(v))
  if (needsValue) {
    const raw = text.match(/\bto\s+(`[^`]+`|[\w.-]+)/i)?.[1]?.replace(/`/g, "") ?? text.match(/\bwith\s+`([^`]+)`/i)?.[1]
    const placeholder = raw !== undefined && /^(something|anything|better|nicer|whatever|stuff|things)$/i.test(raw)
    if (raw !== undefined && !placeholder) checks.push("new value supplied")
    else failed.push("edit needs a new name/value and none is supplied (a placeholder like 'something better' needs judgment)")
  }

  if (/\b(create|delete|remove)\s+(the\s+)?(file|directory|folder)\b/i.test(text)) {
    failed.push("file creation/deletion is out of scope for the fast path")
  } else checks.push("no file creation/deletion")

  const bt = text.match(BACKTICK_RE)?.[1]
  if (found.includes("rename") && bt && ctx.refCounts && ctx.refCounts[bt] !== undefined) {
    if (ctx.refCounts[bt] > cfg.ceilings.maxRenameRefs) {
      failed.push(`rename target has ${ctx.refCounts[bt]} references (ceiling ${cfg.ceilings.maxRenameRefs}) — that is a refactor`)
    } else checks.push(`rename references within ceiling (${ctx.refCounts[bt]} ≤ ${cfg.ceilings.maxRenameRefs})`)
  }
  void lower

  if (!failed.length) {
    return { kind: "route", route: "executor", tier: "workhorse", checks, visual,
      reason: "obvious small edit → executor" }
  }
  return { kind: "jev", vetoes: [], failedChecks: failed,
    eligibleRoutes: eligibleRoutes(routes, featuresOf(c, "edit")).map((r) => r.name),
    visual, reason: `failed Route A checks: ${failed[0]}` }
}
