// budi-orc plugin entry (OpenCode V2). Wires the host-neutral core to
// the OpenCode adapter. Each turn (03+04+05): continuity is decided
// first (deterministic signals, then the Jev continuity question,
// then — on genuine ambiguity — the user is asked via the form hold);
// routing runs the deterministic rules with Jev in shadow mode (one
// Jev call per non-explicit prompt carries route + continuity +
// visual questions; rule decisions win, disagreements are logged).
// Subtask 13 adds: the central log + persisted session state
// (decision 21), the /orc command (decision 23), the visual
// capture ask on new visual tasks (09), and a report file per
// completed task.

import { Plugin } from "@opencode/plugin"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import { join } from "node:path"
import { routeTurn } from "./core/turn"
import { advancePhase, beginTask, type SessionState } from "./core/session"
import { OpenRouterJevClient, topProbability } from "./core/jev"
import { catalogFor, catalogHash, chooseBundle } from "./core/pruning"
import { buildTaskReport, CostLedger, formatCostLine } from "./core/report"
import { decideVisual } from "./core/visual"
import { appendCentralLog, dataDir, loadSessions, saveSessions } from "./core/store"
import { resolveOpenRouterKey } from "./core/credentials"
import { applyTierPick, formatTierDetail, formatTierSummary, modelsForTurn, ORC_USAGE, parseOrcArgs, resolvePoolPick, type ModelsConfig } from "./core/tiers"
import { envForcesDisabled, loadEnabled, saveEnabled } from "./core/settings"
import { createOpenCodeAdapter } from "./adapters/opencode"
import type { RulesConfig } from "./core/types"

const root = new URL("../", import.meta.url)
let models = (await Bun.file(new URL("config/models.json", root)).json()) as ModelsConfig
const rules = (await Bun.file(new URL("config/rules.json", root)).json()) as RulesConfig

const ROUTE_TIER: Record<string, string> = { executor: "workhorse", scout: "scout", planner: "frontier" }

export default Plugin.define({
  id: "budi-orc",
  setup(ctx) {
    const project = ctx.location.directory
    const log = (m: string) => appendCentralLog(m, project)
    const adapter = createOpenCodeAdapter(ctx, log)
    const sessions = new Map<string, SessionState>(Object.entries(loadSessions()))
    // Each session keeps the models snapshot from its first prompt
    // (clean boundary, 11) — refreshed at task boundaries, so an
    // /orc tier pick lands at the session's next task instead of
    // only in brand-new sessions (decision 32).
    const sessionModels = new Map<string, ModelsConfig>()
    const persist = () => {
      try {
        saveSessions(Object.fromEntries(sessions))
      } catch (e) {
        log(`session persist failed: ${String(e).slice(0, 120)}`)
      }
    }
    const ledger = new CostLedger()
    adapter.onUsage((u) => {
      ledger.add(u)
      // Name the serving model on every cost line (decision 32
      // companion): the event's own model when the host reports it,
      // else the session's active task model — never the bare
      // placeholder that forced inferred attribution in harvest #1.
      log(formatCostLine(u, u.model ?? sessions.get(u.sessionID)?.activeTask?.model))
    })

    // --- Visual capture actuator (decision 25) ---
    // Until now "capture" was a decision without an actuator: the
    // plugin decided and announced it, recorded it on the task, and
    // nothing ever ran the sidecar (field report, Dec 8 2026:
    // "screenshots were promised but never taken"). Now: the
    // sidecar's presence is probed at load; a task whose visual
    // decision is "capture" arms a pending capture, and at turn end
    // the sidecar runs against the task's URL. When the sidecar is
    // not installed, capture decisions degrade to skip WITH the
    // reason announced — no empty promises.
    const captureScript = fileURLToPath(new URL("tools/capture/capture.mjs", root))
    const captureAvailable =
      existsSync(captureScript) &&
      existsSync(fileURLToPath(new URL("tools/capture/node_modules/playwright-core/package.json", root)))
    const pendingCapture = new Map<string, { url: string; taskId: string }>()
    const urlOf = (text: string) => text.match(/https?:\/\/[^\s"')\]]+/)?.[0]
    const armCapture = (sessionID: string, st: SessionState | undefined, promptText: string) => {
      const t = st?.activeTask
      if (!t || t.visual !== "capture") return
      const url = urlOf(t.brief) ?? urlOf(promptText)
      if (!url) {
        log(`capture armed for ${t.id} but no URL is known for the task — cannot capture`)
        return
      }
      pendingCapture.set(sessionID, { url, taskId: t.id })
    }
    adapter.onTurnEnd?.((sessionID) => {
      const pending = pendingCapture.get(sessionID)
      if (!pending) return
      pendingCapture.delete(sessionID)
      const outDir = join(dataDir(), "captures", pending.taskId)
      log(`capture running for ${pending.taskId}: ${pending.url} → ${outDir}`)
      try {
        const child = spawn("node", [captureScript, pending.url, outDir], { stdio: ["ignore", "pipe", "pipe"] })
        let err = ""
        child.stderr?.on("data", (d) => (err += String(d)))
        child.on("error", (e) => log(`capture failed for ${pending.taskId}: ${String(e).slice(0, 140)}`))
        child.on("close", (code) => {
          if (code === 0) log(`capture saved for ${pending.taskId}: ${join(outDir, "capture.png")}`)
          else log(`capture failed for ${pending.taskId} (exit ${code}): ${err.trim().split("\n").slice(-2).join(" ").slice(0, 200)}`)
        })
      } catch (e) {
        log(`capture failed for ${pending.taskId}: ${String(e).slice(0, 140)}`)
      }
    })

    // --- Task reports (13 + decision 25): refreshed live each turn
    // for the active task, finalized when the task closes. Before
    // this, an open task had no report at all. ---
    const writeReport = (sessionID: string, st: SessionState, status: string) => {
      const t = st.activeTask
      if (!t) return
      try {
        const dir = join(dataDir(), "reports")
        mkdirSync(dir, { recursive: true })
        writeFileSync(
          join(dir, `${t.id}.md`),
          buildTaskReport({
            brief: t.brief,
            route: t.agent,
            tier: t.phase,
            model: t.model,
            catalogHash: st.catalogHash,
            visual: t.visual,
            costLine: ledger.totalLine(sessionID, t.model) ?? "no usage recorded",
            status,
          }),
        )
        if (status === "closed") log(`task report written for ${t.id}`)
      } catch (e) {
        log(`task report failed: ${String(e).slice(0, 120)}`)
      }
    }
    const resolved = resolveOpenRouterKey()
    const jev = resolved ? new OpenRouterJevClient(resolved.key) : undefined
    // Decision 24: asks default to "announce" (proceed on the
    // suggestion, announce the assumption in the turn) because this
    // host's form UI never renders — a blocking ask is a 60s hang.
    // "form" restores blocking asks for hosts that render them.
    const askMode = rules.askMode ?? "announce"
    // Decision 31: the on/off switch. Read at load; /orc off|on
    // rewrites it and updates this binding, so the switch takes
    // effect on the next prompt without a restart. The TUI half
    // watches the same file, so the footer follows.
    let enabled = loadEnabled()
    log(`budi-orc loaded; state=${enabled ? "on" : "off"}${envForcesDisabled() ? " (forced off by BUDI_ORC_DISABLED)" : ""}; jev=${jev ? `live (shadow mode, key from ${resolved!.source})` : "not configured (no key in env or OpenCode's credential store)"}; askMode=${askMode}; capture=${captureAvailable ? "available" : "not installed"}; sessions restored: ${sessions.size}; capabilities ${JSON.stringify(adapter.capabilities)}`)

    // /orc command (decision 23, superseding the /tier forms of
    // decision 20): form-free. The 2.4.5 TUI never rendered the
    // session forms /tier depended on — every invocation timed out
    // unseen in the field. /orc takes plain arguments and answers
    // through synthetic notices, the one channel the TUI renders.
    const anyCtx = ctx as any
    if (typeof anyCtx.command?.transform === "function") {
      anyCtx.command
        .transform((editor: any) => {
          editor.add({
            name: "orc",
            description: "budi-orc: status and model tiers — /orc · /orc tier <tier> [model]",
            execute: async (inv: any) => {
              const sessionID: string = inv.sessionID
              const argText =
                typeof inv.prompt?.text === "string"
                  ? inv.prompt.text
                  : Array.isArray(inv.prompt?.parts)
                    ? inv.prompt.parts.map((x: any) => x?.text ?? "").join(" ")
                    : ""
              const args = parseOrcArgs(argText)
              const notice = (body: string) => adapter.showReadout(sessionID, body)
              log(`orc command: ${argText.trim().slice(0, 80) || "(bare)"}`)
              if (args.kind === "status") {
                await notice(
                  `budi-orc · status — ${enabled ? "ON" : "OFF"}${envForcesDisabled() ? " (forced off by BUDI_ORC_DISABLED)" : ""}\njev: ${jev ? `live (shadow mode, key from ${resolved!.source})` : "not configured"} · sessions tracked: ${sessions.size}\n${formatTierSummary(models)}\n\n${ORC_USAGE}`,
                )
                return
              }
              if (args.kind === "off") {
                if (envForcesDisabled()) {
                  await notice("budi-orc · already OFF — forced off by BUDI_ORC_DISABLED in this process's environment.")
                  return
                }
                saveEnabled(false)
                enabled = false
                log("orc turned OFF by user (/orc off)")
                await notice("budi-orc · OFF — prompts pass through untouched: no routing, no Jev calls, no model switches. The footer indicator hides while off. /orc on turns it back on.")
                return
              }
              if (args.kind === "on") {
                if (envForcesDisabled()) {
                  await notice("budi-orc · cannot turn on — BUDI_ORC_DISABLED is set in this process's environment. Unset it and restart OpenCode.")
                  return
                }
                saveEnabled(true)
                enabled = true
                log("orc turned ON by user (/orc on)")
                await notice("budi-orc · ON — routing resumes from the next prompt.")
                return
              }
              if (args.kind === "tier-show") {
                await notice(`budi-orc · tiers\n${args.tier ? formatTierDetail(models, args.tier) : `${formatTierSummary(models)}\n\n${ORC_USAGE}`}`)
                return
              }
              // tier-set
              const resolvedPick = resolvePoolPick(models, args.tier, args.query)
              if (!resolvedPick.ok) {
                log(`orc tier set refused: ${resolvedPick.reason}`)
                await notice(`budi-orc · not applied — couldn't set ${args.tier}: ${resolvedPick.reason}`)
                return
              }
              const result = applyTierPick(models, args.tier, resolvedPick.slug)
              if (!result.ok) {
                log(`orc tier set refused: ${result.reason}`)
                await notice(`budi-orc · not applied — couldn't set ${args.tier}: ${result.reason}`)
                return
              }
              models = result.models
              await Bun.write(new URL("config/models.json", root), JSON.stringify(models, null, 2) + "\n")
              log(`tier ${args.tier} active → ${resolvedPick.slug} (written to config/models.json; applies from the next task)`)
              await notice(`budi-orc · done — ${args.tier} active is now ${resolvedPick.slug} (applies from your next task in this session, and to new sessions)`)
            },
          })
        })
        .catch((e: unknown) => log(`command registration failed: ${String(e).slice(0, 160)}`))
    } else {
      log("command domain unavailable in this host — /orc not registered")
    }

    adapter.onPrompt(async (p) => {
      // Decision 31: while off, the pipeline is a pure pass-through —
      // the prompt dispatches exactly as typed, on whatever model the
      // session already has. No route, no Jev spend, no notes, no
      // catalog change, and the prompt text is not even logged.
      if (!enabled) {
        log("prompt passed through (orc off)")
        return { text: p.text }
      }
      log(`prompt "${p.text.slice(0, 160).replace(/"/g, "'")}"`)
      let sessionModelsSnapshot = sessionModels.get(p.sessionID) ?? models
      if (!sessionModels.has(p.sessionID)) sessionModels.set(p.sessionID, models)
      const session = sessions.get(p.sessionID)
      // Assumptions made on the user's behalf this turn (announce
      // mode), prepended to the dispatched prompt so they are
      // visible in the transcript and correctable by reply.
      const notes: string[] = []
      const notedText = () => (notes.length ? `[budi-orc] ${notes.join(" ")}\n\n${p.text}` : p.text)
      const result = await routeTurn({ text: p.text }, session, {
        rules,
        jev,
        log,
        askMode,
        askContinuity: async (brief, suggestion, lean) => {
          if (askMode === "announce") {
            log(`continuity assumed: ${suggestion} (announced${lean ? `; jev leaned ${lean}` : ""})`)
            notes.push(
              suggestion === "continue"
                ? `Continued your current task ("${brief.slice(0, 60)}") — say "new task" if that's wrong.`
                : `Started this as a new task — say "continue" if you meant the previous one.`,
            )
            return suggestion
          }
          log(`continuity ask: rule suggested ${suggestion} (task: "${brief.slice(0, 80).replace(/"/g, "'")}")`)
          const answer = await adapter.holdAndAsk(
            p.sessionID,
            `Continue the current task ("${brief.slice(0, 80)}") or start a new task?${lean ? ` Jev leans: ${lean}.` : ""} Suggested: ${suggestion}.`,
            [
              { value: "continue", label: "continue" },
              { value: "new-task", label: "new-task" },
            ],
          )
          const choice = answer === "new-task" ? "new-task" : "continue"
          log(`continuity ask answered: ${choice} (gold label)`)
          return choice
        },
      })

      // A below-bar Jev disagreement with an upheld rule continue
      // is announced in the prompt (decision 27) — visible and
      // correctable, never a blocking ask.
      if (result.continuityNote) notes.push(result.continuityNote)
      if (result.continuity) {
        log(`continuity ${result.continuity.outcome} via ${result.continuity.via} (${result.continuity.signal})`)
      }
      if (result.shadowAgreement === false) log(`shadow: jev disagreed with the rule route (rule won)`)
      // (No separate "jev cost" line: turn.ts already logs the cost
      // inside the jev answers line — the duplicate made session
      // totals look doubled in the field log, Dec 8 2026.)

      const outcome = result.continuity?.outcome
      if (outcome === "continue-same-phase" && session?.activeTask) {
        log(`continuing: ${session.activeTask.agent} · ${session.activeTask.model} · catalog locked (${session.catalogHash})`)
        armCapture(p.sessionID, session, p.text)
        writeReport(p.sessionID, session, "in progress")
        persist()
        return { text: notedText() }
      }

      // Next phase (decision 25): same task, new phase — the
      // dispatch below re-pins the successor's model and catalog,
      // but the task is NOT closed and no new task begins.
      const advancing = outcome === "continue-next-phase" && !!session?.activeTask
      if (advancing) log(`phase advance: ${session!.activeTask!.agent} → ${result.finalRoute} (task ${session!.activeTask!.id} continues)`)

      // Decision 32: this turn begins a new task (not a continuation,
      // not a phase advance) — refresh the session's models snapshot
      // from the live config BEFORE the tier slug is resolved below,
      // so an /orc tier pick made earlier in this session takes
      // effect now. Mid-task turns keep the snapshot (above).
      const beginsNewTask = outcome !== "continue-same-phase" && !advancing
      if (beginsNewTask && sessionModelsSnapshot !== models) {
        for (const t of Object.keys(models.tiers)) {
          const before = sessionModelsSnapshot.tiers[t]?.active
          const after = models.tiers[t].active
          if (before !== after) log(`tier pick applied at task boundary: ${t} ${before} → ${after}`)
        }
        sessionModelsSnapshot = modelsForTurn(sessionModelsSnapshot, models, true)
        sessionModels.set(p.sessionID, sessionModelsSnapshot)
      }

      // A new task closes the previous one: write its final report.
      if (session?.activeTask && !advancing) writeReport(p.sessionID, session, "closed")

      // New task: visual decision (09) — ask before capturing.
      const vd = decideVisual({
        filesInPlay: session?.filesInPlay ?? [],
        prompt: p.text,
        hasDevServer: false,
        route: result.finalRoute,
        explicit: (result.decision as { visual?: boolean }).visual,
        jevRecommendation: result.visualRecommended ? "capture" : undefined,
      })
      let visual: string | undefined
      if (vd.capture === "yes") visual = "capture"
      else if (vd.capture === "no") visual = vd.applicability === "visual" ? "skip" : undefined
      else if (askMode === "announce") {
        // No blocking consent form on this host (decision 24): a
        // confident Jev visual pick is followed and announced;
        // anything less certain defaults to skip — the outcome the
        // timed-out asks reached anyway. The announcement teaches
        // the override phrases at the moment they matter.
        const jv = result.jevAnswers?.answers.visual
        const jp = jv ? topProbability(jv) : 0
        visual = jv?.choice === "capture" && jp >= 0.6 ? "capture" : "skip"
        log(`visual assumed: ${visual} (announced; jev visual ${jv ? `${jv.choice} p=${jp.toFixed(2)}` : "unavailable"})`)
        notes.push(
          visual === "capture"
            ? `I'll capture the result for you to verify — say "no visuals" if you don't want that.`
            : `Skipped visual capture — say "with visuals" if you want screenshots of the result.`,
        )
      } else {
        const answer = await adapter.holdAndAsk(
          p.sessionID,
          "This looks like visual work. Capture screenshots/video of the result for you to verify? (capture-for-user — no designer loop unless you approve one)",
          [
            { value: "capture", label: "capture" },
            { value: "skip", label: "skip" },
          ],
        )
        visual = answer === "capture" ? "capture" : "skip"
        log(`visual ${visual} (user asked)`)
      }

      // Honesty gate (decision 25): never announce or record a
      // capture the install cannot perform.
      if (visual === "capture" && !captureAvailable) {
        visual = "skip"
        log("visual capture unavailable in this install — degraded to skip (remedy: ./install.sh --with-capture)")
        for (let i = notes.length - 1; i >= 0; i--) if (notes[i].startsWith("I'll capture")) notes.splice(i, 1)
        notes.push(`Capture isn't set up in this install (./install.sh --with-capture) — skipped it.`)
      }

      if (visual) log(`visual decision: ${visual}`)
      // Apply the routed tier pin and lock the phase's bundle (06).
      const tier = ROUTE_TIER[result.finalRoute]
      if (tier) {
        const slug = sessionModelsSnapshot.tiers[tier].active as string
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
        const next = advancing
          ? advancePhase(session!, tier, result.finalRoute, slug, catalogHash(bundleChoice.bundle))
          : beginTask(session ?? { filesInPlay: [], openLoops: [] }, p.text, tier, result.finalRoute, slug, catalogHash(bundleChoice.bundle))
        if (next.activeTask && visual) next.activeTask.visual = visual
        sessions.set(p.sessionID, next)
        armCapture(p.sessionID, next, p.text)
        writeReport(p.sessionID, next, "in progress")
      } else if (advancing) {
        // Successor routes always carry a tier pin; reaching here
        // would mean the successor map changed — degrade to a plain
        // continuation rather than losing the task.
        log(`phase advance degraded: route ${result.finalRoute} has no tier pin — continuing on ${session!.activeTask!.agent}`)
        armCapture(p.sessionID, session, p.text)
        writeReport(p.sessionID, session, "in progress")
      } else {
        log(`route ${result.finalRoute} — no tier pin (explicit or user-selected); dispatching as-is`)
        if (result.decision.kind !== "explicit") {
          const next = beginTask(session ?? { filesInPlay: [], openLoops: [] }, p.text, "user", result.finalRoute, "user-selected", "catalog:user")
          if (next.activeTask && visual) next.activeTask.visual = visual
          sessions.set(p.sessionID, next)
          armCapture(p.sessionID, next, p.text)
          writeReport(p.sessionID, next, "in progress")
        }
      }
      persist()
      return { text: notedText() }
    })
  },
})
