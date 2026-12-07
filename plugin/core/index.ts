// Core orchestrator: classify, then consult the decider only when the
// rules say so. The decider is injected — subtask 05 plugs Jev in here;
// the fallback orchestrator and circuit breaker also live behind this
// seam (05). Explicit intent and rule routes NEVER touch the decider.

import { classify } from "./rules"
import type { Decision, PromptContext, RouteOption, RulesConfig } from "./types"
import { DEFAULT_ROUTES } from "./rules"

export type Decider = (ctx: PromptContext, eligible: string[], note: string) => Promise<{ route: string }>

export interface RoutedDecision {
  decision: Decision
  /** Set only when the decider was consulted. */
  decidedRoute?: string
  deciderCalled: boolean
}

export async function routePrompt(
  ctx: PromptContext,
  cfg: RulesConfig,
  decider: Decider,
  routes: RouteOption[] = DEFAULT_ROUTES,
): Promise<RoutedDecision> {
  const decision = classify(ctx, cfg, routes)
  if (decision.kind !== "jev") {
    return { decision, deciderCalled: false }
  }
  const { route } = await decider(ctx, decision.eligibleRoutes, decision.reason)
  return { decision, decidedRoute: route, deciderCalled: true }
}
