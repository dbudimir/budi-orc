// budi-orc plugin entry (OpenCode V2). Wires the host-neutral core to
// the OpenCode adapter: every prompt is classified by the deterministic
// rules; rule routes switch the session to the tier's pinned model from
// config/models.json; decider-bound prompts are logged (the Jev decider
// plugs into routePrompt in subtask 05 — until then they dispatch on
// the user's selected model, which is the designed fallback).

import { Plugin } from "@opencode/plugin"
import { appendFileSync } from "node:fs"
import { routePrompt } from "./core/index"
import { createOpenCodeAdapter } from "./adapters/opencode"
import type { RulesConfig } from "./core/types"

const root = new URL("../", import.meta.url)
const models = await Bun.file(new URL("config/models.json", root)).json()
const rules = (await Bun.file(new URL("config/rules.json", root)).json()) as RulesConfig

function splitSlug(slug: string): { providerID: string; modelID: string } {
  // Config slugs are OpenRouter slugs ("vendor/model"); in OpenCode the
  // provider is always "openrouter" and the model id is the full slug.
  return { providerID: "openrouter", modelID: slug }
}

export default Plugin.define({
  id: "budi-orc",
  setup(ctx) {
    const log = (m: string) =>
      appendFileSync(`${ctx.location.directory}/budi-orc.log`, `${new Date().toISOString()} ${m}\n`)
    const adapter = createOpenCodeAdapter(ctx, log)
    log(`budi-orc loaded; capabilities ${JSON.stringify(adapter.capabilities)}`)

    adapter.onPrompt(async (p) => {
      const result = await routePrompt(
        { text: p.text },
        rules,
        async (_ctx, eligible, note) => {
          // Subtask 05 replaces this stub with the real Jev decider.
          log(`DECIDER (stub — Jev lands in 05): ${note}; eligible: ${eligible.join(", ")}`)
          return { route: "user-selected" }
        },
      )
      const d = result.decision
      if (d.kind === "route") {
        const slug = models.tiers[d.tier].active as string
        const { providerID, modelID } = splitSlug(slug)
        log(`route ${d.route} → tier ${d.tier} → ${slug} (${d.reason})`)
        try {
          await adapter.switchModel(p.sessionID, providerID, modelID)
        } catch (e) {
          log(`switchModel failed: ${String(e).slice(0, 200)}`)
        }
      } else if (d.kind === "explicit") {
        log(`explicit @${d.agent}${d.visual !== undefined ? ` visual=${d.visual}` : ""} — no decider, no tier switch`)
      } else {
        log(`decider-bound: ${d.reason} — dispatching on user-selected model (fallback)`)
      }
      return { text: p.text }
    })
  },
})
