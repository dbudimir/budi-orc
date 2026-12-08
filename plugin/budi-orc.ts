// budi-orc plugin entry (OpenCode V2). Wires the host-neutral core to
// the OpenCode adapter. Each turn (subtasks 03+04+05): continuity is
// decided first (deterministic signals, then the Jev continuity
// question, then — on genuine ambiguity — the user is asked via the
// form hold); routing runs the deterministic rules with Jev in shadow
// mode (one Jev call per non-explicit prompt carries route +
// continuity + visual questions; rule decisions win, disagreements are
// logged). Rule/Jev routes switch the session to the tier's pinned
// model from config/models.json.

import { Plugin } from "@opencode/plugin"
import { appendFileSync } from "node:fs"
import { routeTurn } from "./core/turn"
import { beginTask, type SessionState } from "./core/session"
import { OpenRouterJevClient } from "./core/jev"
import { catalogFor, catalogHash, chooseBundle } from "./core/pruning"
import { CostLedger, formatCostLine } from "./core/report"
import { createOpenCodeAdapter } from "./adapters/opencode"
import type { RulesConfig } from "./core/types"

const root = new URL("../", import.meta.url)
const models = await Bun.file(new URL("config/models.json", root)).json()
const rules = (await Bun.file(new URL("config/rules.json", root)).json()) as RulesConfig

const ROUTE_TIER: Record<string, string> = { executor: "workhorse", scout: "scout", planner: "frontier" }

export default Plugin.define({
  id: "budi-orc",
  setup(ctx) {
    const log = (m: string) =>
      appendFileSync(`${ctx.location.directory}/budi-orc.log`, `${new Date().toISOString()} ${m}\n`)
    const adapter = createOpenCodeAdapter(ctx, log)
    const sessions = new Map<string, SessionState>()
    const ledger = new CostLedger()
    adapter.onUsage((u) => {
      ledger.add(u)
      log(formatCostLine(u))
    })
    const jevKey = process.env.OPENROUTER_API_KEY
    const jev = jevKey ? new OpenRouterJevClient(jevKey) : undefined
    log(`budi-orc loaded; jev=${jev ? "live (shadow mode)" : "not configured"}; capabilities ${JSON.stringify(adapter.capabilities)}`)

    adapter.onPrompt(async (p) => {
      const session = sessions.get(p.sessionID)
      const result = await routeTurn({ text: p.text }, session, {
        rules,
        jev,
        log,
        askContinuity: async (brief, suggestion, lean) => {
          const answer = await adapter.holdAndAsk(p.sessionID, {
            question: `Continue the current task ("${brief.slice(0, 80)}") or start a new task?${lean ? ` Jev leans: ${lean}.` : ""} Suggested: ${suggestion}.`,
            options: ["continue", "new-task"],
          })
          return answer === "new-task" ? "new-task" : "continue"
        },
      })

      if (result.continuity) {
        log(`continuity ${result.continuity.outcome} via ${result.continuity.via} (${result.continuity.signal})`)
      }
      if (result.shadowAgreement === false) log(`shadow: jev disagreed with the rule route (rule won)`)
      if (result.jevCostUsd) log(`jev cost $${result.jevCostUsd}`)

      const continuing = result.continuity?.outcome.startsWith("continue")
      if (continuing && session?.activeTask) {
        log(`continuing: ${session.activeTask.agent} · ${session.activeTask.model} · catalog locked (${session.catalogHash})`)
        return { text: p.text }
      }

      // New task (or first prompt): apply the routed tier pin, and lock
      // the phase's tool bundle (06) — chosen once, never re-picked per turn.
      const tier = ROUTE_TIER[result.finalRoute]
      if (tier) {
        const slug = models.tiers[tier].active as string
        log(`route ${result.finalRoute} → tier ${tier} → ${slug}`)
        try {
          await adapter.switchModel(p.sessionID, "openrouter", slug)
        } catch (e) {
          log(`switchModel failed: ${String(e).slice(0, 200)}`)
        }
        const bundleChoice = chooseBundle({
          route: result.finalRoute,
          jevStatus: !jev ? "absent" : result.jevCalled ? "ok" : "error",
          jevAnswer: result.jevAnswers?.answers.bundle,
        })
        log(`bundle ${bundleChoice.bundle} via ${bundleChoice.via} (${bundleChoice.reason})`)
        adapter.restrictTools(p.sessionID, catalogFor(bundleChoice.bundle))
        sessions.set(
          p.sessionID,
          beginTask(session ?? { filesInPlay: [], openLoops: [] }, p.text, tier, result.finalRoute, slug, catalogHash(bundleChoice.bundle)),
        )
      } else {
        log(`route ${result.finalRoute} — no tier pin (explicit or user-selected); dispatching as-is`)
        if (result.decision.kind !== "explicit") {
          sessions.set(p.sessionID, beginTask(session ?? { filesInPlay: [], openLoops: [] }, p.text, "user", result.finalRoute, "user-selected", "catalog:user"))
        }
      }
      return { text: p.text }
    })
  },
})
