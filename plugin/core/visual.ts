// Visual capture decision (subtask 09): capture is EVIDENCE for the
// user, not an automatic step. Detection is deterministic (UI files /
// renderable change / dev server), the proposal asks unless an
// explicit flag settled it, and Jev may only recommend. The designer
// review loop is a separate, separately-approved step.

export interface VisualContext {
  filesInPlay: string[]
  prompt: string
  hasDevServer: boolean
  route: string
  /** From parseExplicit: true = "with visuals", false = "no visuals". */
  explicit?: boolean
  /** Jev's visual answer (shadow packet): "capture" | "none". */
  jevRecommendation?: string
}

export type VisualDecision =
  | { capture: "no"; applicability: "not-applicable"; reason: string }
  | { capture: "yes"; applicability: "visual"; via: "explicit"; designerLoopSuggested: boolean }
  | { capture: "ask"; applicability: "visual"; recommendCapture: boolean; designerLoopSuggested: boolean; reason: string }

const UI_FILE = /\.(tsx|jsx|vue|svelte|css|scss|less|html|astro)$/i
const UI_WORDS = /\b(page|component|layout|style|styling|button|header|footer|sidebar|modal|theme|dark.mode|ui|ux|render|screen)\b/i
const NON_VISUAL = /\b(cli|library|sdk|api|database|migration|config|workflow|ci)\b/i

export function isVisualTask(ctx: VisualContext): boolean {
  if (ctx.filesInPlay.some((f) => UI_FILE.test(f))) return true
  if (UI_WORDS.test(ctx.prompt) && !NON_VISUAL.test(ctx.prompt)) return true
  return false
}

export function decideVisual(ctx: VisualContext): VisualDecision {
  // Explicit instruction wins, always.
  if (ctx.explicit === false) {
    return { capture: "no", applicability: isVisualTask(ctx) ? "visual" : "not-applicable", reason: "explicit: no visuals" }
  }
  if (!isVisualTask(ctx)) {
    return { capture: "no", applicability: "not-applicable", reason: "no UI/renderable change detected — capture not applicable" }
  }
  const designerRoute = ctx.route === "planner"
  if (ctx.explicit === true) {
    return { capture: "yes", applicability: "visual", via: "explicit", designerLoopSuggested: designerRoute }
  }
  return {
    capture: "ask",
    applicability: "visual",
    // Visual tasks default to suggesting capture; Jev's recommendation
    // can strengthen but the suggestion exists without it.
    recommendCapture: true,
    designerLoopSuggested: designerRoute,
    reason: `visual task${ctx.jevRecommendation === "capture" ? " (jev also recommends capture)" : ""} — ask the user; designer loop ${designerRoute ? "suggested for this route" : "not suggested for this route"}`,
  }
}
