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
  const turnEndHandlers: ((sessionID: string) => void)[] = []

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

    async showReadout(sessionID, text) {
      // The channel search, settled by three field rounds (Dec 7–8
      // 2026): command return values are discarded (204); session
      // forms never render in the TUI; a plain waking synthetic
      // gets answered like a prompt (essays over the readout); a
      // queued synthetic (resume: false) often never appears at
      // all. What works: a waking synthetic framed as a
      // repeat-verbatim instruction — the model's reply is the
      // readout itself, word for word (verified live on the
      // pinned build). The plugin context has no toast/UI surface
      // (probed: ctx keys contain no toast/attention/ui).
      try {
        await ctx.session.synthetic({
          sessionID,
          text: `Automated budi-orc readout. Repeat the following back word for word as your entire reply — no commentary, no preamble, no summary:\n---\n${text}\n---`,
        })
      } catch (e) {
        log(`showReadout failed: ${String(e).slice(0, 120)}`)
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
          // A step ending with finish "stop" ends the model turn —
          // fire turn-end handlers (visual capture) for it. Tool-call
          // steps end with other finish values and are not turn ends.
          // (Probed on the pinned build, Dec 8 2026: no session.idle
          // event arrives on this stream; finish:"stop" does.)
          if (event?.data?.finish === "stop" && event?.data?.sessionID) {
            for (const h of turnEndHandlers) {
              try { h(event.data.sessionID) } catch { /* a capture hook must never break usage */ }
            }
          }
          const u = event?.data?.usage ?? event?.data?.tokens
          if (!u) continue
          // The serving model, when the event carries it (string
          // slug, or a {providerID, id} pair). Absent on some event
          // shapes — the caller falls back to the task's model.
          const rawModel = event.data.model ?? event.data.modelID
          const model =
            typeof rawModel === "string"
              ? rawModel
              : rawModel?.id
                ? rawModel.providerID
                  ? `${rawModel.providerID}/${rawModel.id}`
                  : rawModel.id
                : undefined
          handler({
            sessionID: event.data.sessionID,
            input: u.input ?? 0,
            output: u.output ?? 0,
            cacheRead: u.cache?.read ?? 0,
            cacheWrite: u.cache?.write ?? 0,
            cost: event.data.cost ?? 0,
            model,
          })
        }
      })()
    },

    onTurnEnd(handler) {
      turnEndHandlers.push(handler)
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
