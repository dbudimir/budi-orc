// Turn orchestrator (03 + 04 + 05): continuity first, then routing,
// with at most ONE Jev call per non-explicit prompt carrying every open
// question. Shadow mode: a rule decision always wins; Jev's differing
// answer is logged as a disagreement. Jev failure never blocks: route
// falls back to the user-selected model, continuity falls back to
// asking the user.

import { classify } from "./rules"
import { DEFAULT_ROUTES } from "./rules"
import type { Decision, PromptContext, RouteOption, RulesConfig } from "./types"
import { decideContinuity, askSuggestion, type ContinuityOutcome, type SessionState } from "./session"
import { buildPacket, topProbability, type JevAnswers, type JevClient } from "./jev"

/** Phase successors for continue-next-phase (decision 25). */
export const PHASE_SUCCESSOR: Record<string, string> = {
  planner: "executor",
  scout: "planner",
}

export interface TurnDeps {
  rules: RulesConfig
  routes?: RouteOption[]
  jev?: JevClient
  /** Host ask-user primitive (04): resolves the user's choice. In
   *  announce mode (decision 24) the host resolves WITHOUT asking —
   *  it returns the suggestion and announces the assumption — so
   *  the result is recorded as "announced", never as a gold label. */
  askContinuity?: (taskBrief: string, suggestion: "continue" | "new-task", lean?: string) => Promise<"continue" | "new-task">
  askMode?: "announce" | "form"
  log?: (line: string) => void
  /** Below this top-probability, a Jev answer does not decide. */
  confidenceGate?: number
}

export interface TurnResult {
  continuity?: { outcome: ContinuityOutcome; signal: string; via: "explicit" | "rule" | "jev" | "asked" | "announced" | "lean" }
  decision: Decision
  /** Final route after shadow resolution / Jev / fallback. */
  finalRoute: string
  jevCalled: boolean
  jevCostUsd?: number
  jevAnswers?: JevAnswers
  shadowAgreement?: boolean
  visualRecommended: boolean
  /** Announce-mode note for a below-bar Jev disagreement with a
   *  marked rule continue (decision 27): the entry prepends it to
   *  the dispatched prompt so the upheld-but-contested decision is
   *  visible in the transcript and correctable by reply. */
  continuityNote?: string
}

export async function routeTurn(
  ctx: PromptContext,
  session: SessionState | undefined,
  deps: TurnDeps,
): Promise<TurnResult> {
  const routes = deps.routes ?? DEFAULT_ROUTES
  const gate = deps.confidenceGate ?? 0.6
  const log = deps.log ?? (() => {})
  const decision = classify(ctx, deps.rules, routes)
  const explicit = decision.kind === "explicit"

  // --- Continuity (04), before routing ---
  let continuity: TurnResult["continuity"]
  let contResult = session?.activeTask ? decideContinuity(session, ctx.text, deps.rules.continuity) : undefined
  // A strength-marked rule continue (decision 26) is held until Jev
  // has spoken: a confident Jev new-task verdict overturns it, at
  // the strength's threshold. Unmarked outcomes (explicit signals,
  // approvals) are overwhelming and finalize immediately.
  const pendingPrior = contResult?.strength ? contResult : undefined
  if (contResult && !pendingPrior && contResult.outcome !== "jev" && contResult.outcome !== "ask") {
    continuity = {
      outcome: contResult.outcome as ContinuityOutcome,
      signal: contResult.signal,
      via: contResult.signal.startsWith("explicit") ? "explicit" : "rule",
    }
  }

  // --- One Jev call for everything still open (05) ---
  let answers: JevAnswers | undefined
  let jevError: string | undefined
  const needJev = !explicit && !!deps.jev && (decision.kind === "jev" || !continuity || !!session?.activeTask)
  if (needJev && deps.jev) {
    const packet = buildPacket({
      prompt: ctx.text,
      sessionActive: !!session?.activeTask,
      brief: session?.activeTask?.brief,
      filesInPlay: session?.filesInPlay,
      taskStatus: session?.activeTask?.status,
      openLoops: session?.openLoops,
      ruleRoute: decision.kind === "route" ? decision.route : undefined,
      continuitySignal: contResult?.signal,
    })
    try {
      answers = await deps.jev.decide(packet.state, packet.questions)
      log(`jev answers ${JSON.stringify(answers.answers)} cost=${answers.costUsd ?? "?"}`)
    } catch (e) {
      jevError = String(e)
      log(`jev FAILED (${jevError}) — falling back per 05 failure vocabulary`)
    }
  }

  // --- Graded veto (decisions 25 + 26) ---
  let continuityNote: string | undefined
  if (!continuity && pendingPrior) {
    const ja = answers?.answers.continuity
    const threshold =
      pendingPrior.strength === "strong"
        ? (deps.rules.jevAuthority?.strongOverturn ?? 0.85)
        : (deps.rules.jevAuthority?.weakOverturn ?? 0.7)
    const jp = ja ? topProbability(ja) : 0
    if (ja && ja.choice === "new-task" && jp >= threshold) {
      continuity = { outcome: "new-task", signal: `jev overturned ${pendingPrior.strength} rule (${pendingPrior.signal})`, via: "jev" }
      log(`${pendingPrior.strength!.toUpperCase()} RULE OVERTURNED: ${pendingPrior.signal}; jev=new-task p=${jp} ≥ ${threshold}`)
    } else {
      // A below-bar Jev disagreement is review evidence — and, at
      // or over the announce floor, it is also surfaced to the user
      // (decision 27): the rule is upheld, but the contested call
      // rides the prompt as a note instead of living only in the
      // log. The floor sits below the confidence gate on purpose:
      // the S5 field shape (Jev plurality new-task at p=0.44
      // against a strong continue) previously vanished entirely —
      // not overturned, not logged, not announced.
      const floor = deps.rules.jevAuthority?.announceFloor ?? 0.35
      if (ja && ja.choice === "new-task" && jp >= floor) {
        log(`jev disagreed with ${pendingPrior.strength} rule (new-task p=${jp} below the ${threshold} overturn bar) — rule upheld, announced`)
        continuityNote =
          `Continuing your current task ("${(session?.activeTask?.brief ?? "").slice(0, 60)}") — ` +
          `Jev leaned new task (p=${jp.toFixed(2)}), not strongly enough to split it. Say "new task" if that's wrong.`
      }
      continuity = { outcome: "continue-same-phase", signal: pendingPrior.signal, via: "rule" }
    }
  }

  // --- Resolve continuity from Jev / ask ---
  if (!continuity && contResult && !pendingPrior) {
    const ja = answers?.answers.continuity
    if (ja && topProbability(ja) >= gate) {
      continuity = { outcome: ja.choice as ContinuityOutcome, signal: `jev continuity p=${topProbability(ja)}`, via: "jev" }
    } else if (deps.askContinuity && session?.activeTask) {
      const suggestion = askSuggestion(session)
      const lean = ja ? `${ja.choice} (p=${topProbability(ja).toFixed(2)})` : undefined
      const choice = await deps.askContinuity(session.activeTask.brief, suggestion, lean)
      const announced = deps.askMode === "announce"
      continuity = {
        outcome: choice === "continue" ? "continue-same-phase" : "new-task",
        signal: `${announced ? "announced assumption" : "asked user"} (suggestion: ${suggestion}${jevError ? ", jev down" : ""})`,
        via: announced ? "announced" : "asked",
      }
      // Only a real user answer is a tuning case / gold label. An
      // announced assumption is the system proceeding on its own
      // suggestion — the entry logs it (with the Jev lean); it must
      // never be mistaken for user ground truth (decision 24).
      if (!announced) log(`continuity tuning case: asked → ${choice}; prompt="${ctx.text.slice(0, 120)}"`)
    } else {
      const suggestion = askSuggestion(session!)
      continuity = {
        outcome: suggestion === "continue" ? "continue-same-phase" : "new-task",
        signal: "no ask primitive available — state-dependent lean applied",
        via: "lean",
      }
    }
  }

  // Continue in the same phase short-circuits routing entirely (04):
  // same agent, same model, same locked catalog.
  if (continuity?.outcome === "continue-same-phase") {
    return {
      continuity,
      decision,
      finalRoute: session!.activeTask!.agent,
      jevCalled: !!answers,
      jevCostUsd: answers?.costUsd,
      jevAnswers: answers,
      visualRecommended: answers?.answers.visual?.choice === "capture",
      continuityNote,
    }
  }

  // Next phase (decision 25): the task continues but its work moves
  // to the phase successor — planner → executor, scout → planner —
  // chosen deterministically (an approval prompt carries no routing
  // content for rules or Jev to read). No successor (executor) →
  // degrade to same-phase behavior. The entry actuates the switch:
  // new model, new locked catalog, same task identity.
  if (continuity?.outcome === "continue-next-phase") {
    const successor = PHASE_SUCCESSOR[session!.activeTask!.agent]
    return {
      continuity,
      decision,
      finalRoute: successor ?? session!.activeTask!.agent,
      jevCalled: !!answers,
      jevCostUsd: answers?.costUsd,
      jevAnswers: answers,
      visualRecommended: answers?.answers.visual?.choice === "capture",
    }
  }

  // --- Routing with shadow resolution (05) ---
  let finalRoute: string
  let shadowAgreement: boolean | undefined
  const jevRoute = answers?.answers.route
  if (decision.kind === "explicit") {
    finalRoute = decision.agent
  } else if (decision.kind === "route") {
    finalRoute = decision.route // shadow mode: the rule wins
    if (jevRoute) {
      shadowAgreement = jevRoute.choice === decision.route
      if (!shadowAgreement) log(`SHADOW DISAGREEMENT: rule=${decision.route} jev=${jevRoute.choice} p=${topProbability(jevRoute)}`)
    }
  } else {
    // Rules sent it to the decider: Jev routes, behind its gate.
    if (jevRoute && topProbability(jevRoute) >= gate) {
      finalRoute = jevRoute.choice
    } else {
      finalRoute = "user-selected" // fallback orchestrator (03/05)
      log(`route fallback → user-selected (${jevError ?? "jev below confidence gate"})`)
    }
  }

  return {
    continuity,
    decision,
    finalRoute,
    jevCalled: !!answers,
    jevCostUsd: answers?.costUsd,
    jevAnswers: answers,
    shadowAgreement,
    visualRecommended: answers?.answers.visual?.choice === "capture",
    continuityNote,
  }
}
