// OpenCode V2 adapter (pinned @opencode/cli 2.4.5). Translates the
// host-neutral adapter verbs onto the V2 plugin API:
//   onPrompt      -> ctx.session.hook("prompt")   (awaited pre-dispatch)
//   holdAndAsk    -> ctx.session.form             (native session forms)
//   switchModel   -> ctx.session.switchModel
//   restrictTools -> ctx.session.hook("context")  (mutable catalog)
//   sessionEvents -> ctx.event.subscribe
// Verified live in subtask 00's spike (demos a–e).

import type { HostAdapter, PromptEvent } from "../core/adapter"

type Ctx = any // @opencode/plugin Context (Promise flavor)

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function createOpenCodeAdapter(ctx: Ctx, log: (m: string) => void): HostAdapter {
  const allowedTools = new Map<string, string[] | null>()

  return {
    capabilities: {
      canHold: true,
      canRestrictToolsMidSession: true,
      canSwitchModelMidSession: true,
      canReportCacheTokens: true,
    },

    onPrompt(handler) {
      void ctx.session.hook("prompt", async (input: any) => {
        const out = await handler({
          sessionID: input.sessionID,
          text: input.prompt.text ?? "",
        })
        if (out.text !== input.prompt.text) input.prompt.text = out.text
      })
      // Tool restriction lives in the context hook: it runs per dispatch
      // with the mutable catalog (spike demo c).
      void ctx.session.hook("context", async (input: any) => {
        const allowed = allowedTools.get(input.sessionID)
        if (!allowed) return
        for (const name of Object.keys(input.tools)) {
          if (!allowed.includes(name)) delete input.tools[name]
        }
      })
    },

    async holdAndAsk(sessionID, title, options) {
      const form: any = await ctx.session.form.create({
        sessionID,
        title,
        fields: [{ key: "answer", type: "string", title, options }],
      })
      const t0 = Date.now()
      // 60s, not 300s: an ask the user never sees (or steps away from)
      // must not freeze the session for five minutes. On timeout the
      // caller falls back to its suggestion/default. (Field report,
      // Dec 7 2026: a missed continuity ask hung a session the full
      // 300s and the follow-up prompt queued behind it.)
      while (Date.now() - t0 < 60_000) {
        const detail: any = await ctx.session.form.get({ sessionID, formID: form.id })
        const st = detail?.state ?? detail
        if (st?.status === "answered") return st.answer?.answer as string
        if (st?.status === "cancelled") return undefined
        await sleep(1000)
      }
      log(`holdAndAsk timed out for session ${sessionID}`)
      return undefined
    },

    async showNotice(sessionID, text) {
      // Synthetic messages are the one command-output channel the
      // 2.4.5 TUI actually renders (verified live, Dec 7 2026:
      // command return values are discarded with a 204 and no
      // transcript entry; session forms never surfaced at all).
      // resume: false is essential: without it the notice wakes the
      // session and the model answers it like a prompt — paragraphs
      // of confirmation fluff over a simple readout (field report).
      // Queued, the notice lands in the transcript as its own entry
      // at the next wake and the model treats it as background.
      try {
        await ctx.session.synthetic({ sessionID, text, resume: false })
      } catch (e) {
        log(`showNotice failed: ${String(e).slice(0, 120)}`)
      }
    },

    async switchModel(sessionID, providerID, modelID) {
      await ctx.session.switchModel({ sessionID, model: { id: modelID, providerID } })
    },

    restrictTools(sessionID, allowed) {
      allowedTools.set(sessionID, allowed)
    },

    onUsage(handler) {
      // V2's event.subscribe returns an AsyncIterable — there is no
      // handler-callback form. (Found live in subtask 12: the callback
      // form silently never fires.)
      void (async () => {
        const stream = await ctx.event.subscribe({ types: ["session.step.ended"] })
        for await (const event of stream as AsyncIterable<any>) {
          const u = event?.data?.usage ?? event?.data?.tokens
          if (!u) continue
          handler({
            sessionID: event.data.sessionID,
            input: u.input ?? 0,
            output: u.output ?? 0,
            cacheRead: u.cache?.read ?? 0,
            cacheWrite: u.cache?.write ?? 0,
            cost: event.data.cost ?? 0,
          })
        }
      })()
    },

    onSessionEvent(handler) {
      void (async () => {
        const stream = await ctx.event.subscribe({ types: ["session.created", "session.compacted", "session.deleted"] })
        for await (const event of stream as AsyncIterable<any>) {
          const kind =
            event.type === "session.created" ? "created"
            : event.type === "session.compacted" ? "compacted" : "ended"
          handler(kind, event?.data?.sessionID ?? event?.data?.id ?? "")
        }
      })()
    },
  }
}
