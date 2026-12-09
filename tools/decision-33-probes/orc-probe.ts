// orc-probe — decision 33 feasibility probe P1 (server half), round 2.
//
// Question: can a plugin, from inside its own prompt hook, create a
// session in the same project, pin a model on it, prompt it, read
// the answer back, and clean up — without the user driving?
// The 2.4.5 types say the surface exists (SessionDomain includes
// create / prompt / get / list / remove / wait / interrupt); this
// probe learns the runtime shapes and whether the round trip works.
//
// Round 1 (Dec 9, live) proved create/prompt/wait/remove and the
// shapes, but left two questions this round answers:
//   a) Where does the child's answer TEXT live? (Round 1's
//      "answer-read=prompt return" was a false positive — the prompt
//      return echoes the user message, token included.) This round
//      captures the session.text.* / message.content events.
//   b) Does the model pin stick? Round 1's child read back as
//      Sonnet, not the pinned DeepSeek — router override vs pin
//      semantics. This round reads the child's model right after
//      the pin, before the prompt; run it once normally and once
//      with /orc off to separate the two explanations.
//
// Inert unless a prompt contains the magic string "orc-probe: spawn".
// Everything is logged to ~/.local/share/budi-orc/probe.log.
// See README.md in this directory for install/run/remove.

import { Plugin } from "@opencode/plugin"
import { appendFileSync, mkdirSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const dir = join(homedir(), ".local", "share", "budi-orc")
try {
  mkdirSync(dir, { recursive: true })
} catch {}
const log = (m: string) => {
  try {
    appendFileSync(join(dir, "probe.log"), `${new Date().toISOString()} [server] ${m}\n`)
  } catch {}
}

const shape = (v: any): string =>
  v && typeof v === "object" ? `keys=[${Object.keys(v).slice(0, 24).join(",")}]` : `${typeof v} ${String(v).slice(0, 60)}`
const snippet = (v: any): string => {
  try {
    return JSON.stringify(v)?.slice(0, 400) ?? String(v)
  } catch {
    return String(v).slice(0, 200)
  }
}
const TOKEN = "PROBE-OK-33"
const containsToken = (v: any): boolean => {
  try {
    return (JSON.stringify(v) ?? "").includes(TOKEN)
  } catch {
    return false
  }
}
const idOf = (v: any): string | undefined =>
  v?.data?.id ?? v?.id ?? v?.data?.sessionID ?? v?.sessionID ?? v?.data?.session?.id

export default Plugin.define({
  id: "orc-probe",
  setup(ctx) {
    log(`loaded; project=${ctx.location?.directory}; session domain keys: ${shape(ctx.session)}`)
    void ctx.session.hook("prompt", async (input: any) => {
      const text: string = input.prompt.text ?? ""
      if (!text.includes("orc-probe: spawn")) return
      // Keep the user's turn tiny and predictable; the real work is
      // the background probe.
      input.prompt.text = "Reply with only: probe fired"
      void runSpawnProbe(ctx, input.sessionID).catch((e) =>
        log(`spawn probe crashed: ${String(e).slice(0, 200)}`),
      )
    })
  },
})

async function runSpawnProbe(ctx: any, parentID: string) {
  const t0 = Date.now()
  const el = () => `${Date.now() - t0}ms`
  log(`spawn probe start (parent ${parentID})`)
  let createOk = false
  let promptOk = false
  let answerFound = "NOT FOUND"
  let removeOk = false

  // 1) Create a child session.
  let child: any
  for (const args of [{}, { location: ctx.location }]) {
    try {
      child = await ctx.session.create(args)
      log(`create(${JSON.stringify(Object.keys(args))}) ok at ${el()}: ${shape(child?.data ?? child)} :: ${snippet(child?.data ?? child)}`)
      createOk = true
      break
    } catch (e) {
      log(`create(${JSON.stringify(Object.keys(args))}) failed: ${String(e).slice(0, 180)}`)
    }
  }
  if (!createOk) {
    log("SPAWN PROBE RESULT: create=FAILED — canSpawnSideSession=false")
    return
  }
  const childID = idOf(child)
  log(`child session id: ${childID}`)
  if (!childID) {
    log("SPAWN PROBE RESULT: create returned no readable id — answer in the create snippet above")
    return
  }

  // Watch the child's events — step ends plus the text-bearing types
  // (round 2's answer channel). Accumulate any string payload fields
  // so the child's answer text can be reconstructed and checked.
  const stepEnds: any[] = []
  let capturedText = ""
  const seenTypes = new Set<string>()
  try {
    const stream = await ctx.event.subscribe({
      types: ["session.step.ended", "session.text.delta", "session.text.ended", "session.message.content.updated"],
    })
    void (async () => {
      for await (const event of stream as any) {
        const d = event?.data
        if (d?.sessionID !== childID) continue
        const type = event?.type ?? d?.type ?? "?"
        if (!seenTypes.has(type)) {
          seenTypes.add(type)
          log(`child event ${type} (first): ${shape(d)} :: ${snippet(d)}`)
        }
        if (type === "session.step.ended") {
          stepEnds.push(d)
          log(`child step ended: finish=${d?.finish} ${shape(d)}`)
        }
        for (const key of ["text", "delta", "content", "part"]) {
          if (typeof d?.[key] === "string") capturedText += d[key]
        }
      }
    })()
  } catch (e) {
    log(`event subscribe failed: ${String(e).slice(0, 140)}`)
  }

  // 2) Pin a cheap model on the child (adapter's known-good shape),
  // then read the child back BEFORE prompting: separates "the pin
  // never landed" from "something re-pinned during the turn".
  try {
    await ctx.session.switchModel({
      sessionID: childID,
      model: { id: "deepseek/deepseek-v4.1-flash", providerID: "openrouter" },
    })
    log(`switchModel(child, deepseek-v4.1-flash) ok at ${el()}`)
  } catch (e) {
    log(`switchModel(child) failed: ${String(e).slice(0, 180)}`)
  }
  try {
    const pre: any = await ctx.session.get({ sessionID: childID })
    const m = (pre?.data ?? pre)?.model
    log(`child model after pin, pre-prompt: ${m?.id ?? "?"} (provider ${m?.providerID ?? "?"})`)
  } catch (e) {
    log(`pre-prompt get failed: ${String(e).slice(0, 140)}`)
  }

  // 3) Prompt the child. Try the plausible payload shapes in order.
  const childPrompt = `Reply with exactly this token and nothing else: ${TOKEN}`
  const attempts: Array<[string, any]> = [
    ["{sessionID, text}", { sessionID: childID, text: childPrompt }],
    ["{sessionID, prompt:{text}}", { sessionID: childID, prompt: { text: childPrompt } }],
    ["{sessionID, message:{text}}", { sessionID: childID, message: { text: childPrompt } }],
  ]
  let promptReturn: any
  for (const [name, args] of attempts) {
    try {
      promptReturn = await ctx.session.prompt(args)
      log(`prompt ${name} ok at ${el()}: ${shape(promptReturn?.data ?? promptReturn)} :: ${snippet(promptReturn?.data ?? promptReturn)}`)
      promptOk = true
      // NOTE: the prompt return is the accepted USER message — it
      // echoes the question (token included). It is NOT the answer;
      // round 1's token check here was a false positive.
      break
    } catch (e) {
      log(`prompt ${name} failed: ${String(e).slice(0, 160)}`)
    }
  }
  if (!promptOk) {
    log("SPAWN PROBE RESULT: create=ok prompt=FAILED (shapes above) — spawn is not drivable this way")
    return
  }

  // 4) Wait for completion (experimental wait), with a race timeout.
  try {
    const waited = await Promise.race([
      ctx.session.wait({ sessionID: childID }),
      new Promise((_, rej) => setTimeout(() => rej(new Error("wait timeout 45s")), 45_000)),
    ])
    log(`wait ok at ${el()}: ${shape((waited as any)?.data ?? waited)} :: ${snippet((waited as any)?.data ?? waited)}`)
    if (containsToken(waited)) answerFound = "wait return"
  } catch (e) {
    log(`wait failed/unavailable: ${String(e).slice(0, 160)} (step events so far: ${stepEnds.length})`)
  }

  // 5) Read the child back.
  try {
    const got: any = await ctx.session.get({ sessionID: childID })
    log(`get ok at ${el()}: ${shape(got?.data ?? got)} :: ${snippet(got?.data ?? got)}`)
    if (containsToken(got) && answerFound === "NOT FOUND") answerFound = "get return"
  } catch (e) {
    log(`get failed: ${String(e).slice(0, 160)}`)
  }
  if (answerFound === "NOT FOUND" && stepEnds.some((d) => containsToken(d))) answerFound = "step-ended event"
  if (capturedText.includes(TOKEN)) answerFound = "event text"
  log(`captured child text (${capturedText.length} chars): ${capturedText.slice(0, 200)}`)

  // 6) Clean up.
  try {
    await ctx.session.remove({ sessionID: childID })
    removeOk = true
    log(`remove(child) ok at ${el()}`)
  } catch (e) {
    log(`remove(child) failed: ${String(e).slice(0, 160)}`)
  }

  log(
    `SPAWN PROBE RESULT: create=ok prompt=ok answer-read=${answerFound} remove=${removeOk ? "ok" : "FAILED"} total=${el()}`,
  )
}
