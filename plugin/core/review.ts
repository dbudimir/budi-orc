// Shadow review (subtask 14, decision 22): parse the central log,
// measure agreement per question type, cluster disagreements, and
// judge them — but only where a gold label exists. Gold labels are
// the user's actual corrections: answered continuity asks and
// explicit overrides. No label → "unresolvable-from-data", never an
// invented verdict. Proposals are drafted only for probable rule
// bugs, as a config diff + fixtures from the real logged cases.
// Nothing here writes config or applies anything.

export interface JevAnswer {
  choice: string
  probabilities?: Record<string, number>
  confidence?: number
}
export interface TurnRecord {
  timestamp: string
  project: string
  prompt?: string
  jev?: Partial<Record<"route" | "continuity" | "visual" | "bundle", JevAnswer>>
  jevCostUsd?: number
  ruleRoute?: string
  continuityOutcome?: string
  continuityVia?: string
  /** What the rules suggested before a continuity ask (the ask line). */
  ruleContinuitySuggestion?: string
  /** The active task's brief at ask time (fixture reconstruction). */
  ruleTaskBrief?: string
  bundle?: string
  bundleVia?: string
  visualDecision?: string
  /** Gold labels from the user's own corrections. */
  labels: Partial<Record<"continuity" | "visual", string>>
  costUsd: number
}

const LINE = /^(\S+) \[([^\]]+)\] (.*)$/

export function parseLog(text: string): TurnRecord[] {
  const turns: TurnRecord[] = []
  let cur: TurnRecord | undefined
  const push = () => {
    if (cur) turns.push(cur)
    cur = undefined
  }
  for (const raw of text.split("\n")) {
    const m = raw.match(LINE)
    if (!m) continue
    const [, ts, project, body] = m
    if (body.startsWith('prompt "')) {
      push()
      cur = { timestamp: ts, project, prompt: body.slice(8, -1), labels: {}, costUsd: 0 }
      continue
    }
    if (!cur) cur = { timestamp: ts, project, labels: {}, costUsd: 0 }
    if (body.startsWith("jev answers ")) {
      const cost = body.match(/ cost=([\d.]+)$/)
      if (cost && cur.jevCostUsd === undefined) cur.jevCostUsd = parseFloat(cost[1]) || 0
      const json = body.slice("jev answers ".length).replace(/ cost=[\d.]+$/, "")
      try {
        cur.jev = JSON.parse(json)
      } catch {
        /* a truncated line is data loss, not a parse error */
      }
    } else if (body.startsWith("jev cost $")) {
      cur.jevCostUsd = parseFloat(body.slice("jev cost $".length)) || 0
    } else if (body.startsWith("route ")) {
      const r = body.match(/^route (\S+)/)
      if (r) cur.ruleRoute = r[1]
    } else if (body.startsWith("continuing: ")) {
      const r = body.match(/^continuing: (\S+)/)
      if (r && !cur.ruleRoute) cur.ruleRoute = r[1]
    } else if (body.startsWith("continuity ask: rule suggested ")) {
      const r = body.match(/rule suggested (\S+)(?: \(task: "(.*)"\))?$/)
      if (r) {
        cur.ruleContinuitySuggestion = r[1]
        if (r[2]) cur.ruleTaskBrief = r[2]
      }
    } else if (body.startsWith("continuity ask answered: ")) {
      const r = body.match(/answered: (\S+)/)
      if (r) cur.labels.continuity = r[1]
    } else if (body.startsWith("continuity ")) {
      const r = body.match(/^continuity (\S+) via (\S+)/)
      if (r) {
        cur.continuityOutcome = r[1]
        cur.continuityVia = r[2]
        if (r[2] === "explicit") cur.labels.continuity = r[1]
      }
    } else if (body.startsWith("bundle ")) {
      const r = body.match(/^bundle (\S+) via (\S+)/)
      if (r) {
        cur.bundle = r[1]
        cur.bundleVia = r[2]
      }
    } else if (body.startsWith("visual decision: ")) {
      cur.visualDecision = body.slice("visual decision: ".length).trim()
    } else if (body.startsWith("visual ") && body.includes("(user asked)")) {
      const v = body.includes("capture") ? "capture" : "skip"
      cur.visualDecision = v
      cur.labels.visual = v
    } else if (body.startsWith("cost line: ")) {
      const r = body.match(/\$([\d.]+)\s*$/)
      if (r) cur.costUsd += parseFloat(r[1]) || 0
    }
  }
  push()
  return turns
}

export interface TypeStats {
  n: number
  agreed: number
  disagreed: number
  agreementRate: number | null
}
export interface ReviewStats {
  turns: number
  jevCostUsd: number
  sessionCostUsd: number
  byType: Record<string, TypeStats>
  /** Calibration over labeled turns only: Jev's stated probability
   *  for the labeled choice, and how often the label matched Jev. */
  calibration: { labeled: number; jevMatchedLabel: number; meanStatedProb: number | null }
}

function normContinuity(x: string): string {
  return x.startsWith("continue") ? "continue" : x
}

export function analyze(turns: TurnRecord[]): ReviewStats {
  const byType: Record<string, TypeStats> = {}
  const bump = (type: string, agreed: boolean | null) => {
    if (agreed === null) return
    const s = (byType[type] ??= { n: 0, agreed: 0, disagreed: 0, agreementRate: null })
    s.n++
    if (agreed) s.agreed++
    else s.disagreed++
    s.agreementRate = s.n ? s.agreed / s.n : null
  }
  let labeled = 0
  let jevMatchedLabel = 0
  let probSum = 0
  let probN = 0
  for (const t of turns) {
    if (!t.jev) continue
    if (t.jev.route && t.ruleRoute && t.ruleRoute !== "fallback" && t.ruleRoute !== "user-selected") {
      bump("route", t.jev.route.choice === t.ruleRoute)
    }
    if (t.jev.continuity && t.continuityOutcome) {
      bump("continuity", normContinuity(t.jev.continuity.choice) === normContinuity(t.continuityOutcome))
    }
    if (t.jev.visual && t.visualDecision) {
      const jevCap = t.jev.visual.choice === "capture"
      bump("visual", jevCap === (t.visualDecision === "capture"))
    }
    if (t.jev.bundle && t.bundle) {
      bump("bundle", t.jev.bundle.choice === t.bundle && t.bundleVia === "jev")
    }
    const label = t.labels.continuity
    if (label && t.jev.continuity) {
      labeled++
      if (normContinuity(t.jev.continuity.choice) === normContinuity(label)) jevMatchedLabel++
      const p = t.jev.continuity.probabilities?.[label] ?? t.jev.continuity.probabilities?.[t.jev.continuity.choice]
      if (typeof p === "number") {
        probSum += t.jev.continuity.probabilities?.[label] !== undefined ? p : 0
        probN++
      }
    }
  }
  return {
    turns: turns.length,
    jevCostUsd: turns.reduce((a, t) => a + (t.jevCostUsd ?? 0), 0),
    sessionCostUsd: turns.reduce((a, t) => a + t.costUsd, 0),
    byType,
    calibration: { labeled, jevMatchedLabel, meanStatedProb: probN ? probSum / probN : null },
  }
}

export type Verdict = "probable-rule-bug" | "probable-jev-error" | "unresolvable-from-data"
export interface Cluster {
  key: string
  type: string
  ruleChoice: string
  jevChoice: string
  count: number
  prompts: string[]
  /** Active-task briefs recorded at ask time (fixture context). */
  briefs: string[]
  labeledCount: number
  verdict: Verdict
  verdictReason: string
}

export function clusterDisagreements(turns: TurnRecord[]): Cluster[] {
  const map = new Map<string, Cluster & { labelSides: Set<string> }>()
  const add = (type: string, rule: string, jev: string, t: TurnRecord, label?: string) => {
    const key = `${type}:${rule}->${jev}`
    const c = map.get(key) ?? {
      key, type, ruleChoice: rule, jevChoice: jev, count: 0, prompts: [], briefs: [], labeledCount: 0,
      verdict: "unresolvable-from-data" as Verdict, verdictReason: "", labelSides: new Set<string>(),
    }
    c.count++
    if (t.prompt && c.prompts.length < 5) c.prompts.push(t.prompt)
    if (t.ruleTaskBrief && c.briefs.length < 5) c.briefs.push(t.ruleTaskBrief)
    if (label) {
      c.labeledCount++
      c.labelSides.add(label === jev ? "jev" : label === rule ? "rule" : "other")
    }
    map.set(key, c)
  }
  for (const t of turns) {
    if (!t.jev) continue
    if (t.jev.route && t.ruleRoute && t.ruleRoute !== "fallback" && t.ruleRoute !== "user-selected" && t.jev.route.choice !== t.ruleRoute) {
      add("route", t.ruleRoute, t.jev.route.choice, t)
    }
    if (t.jev.continuity && t.labels.continuity && t.ruleContinuitySuggestion) {
      // An asked turn: rule suggested one thing, Jev another, and the
      // user's answer is the gold label that adjudicates between them.
      const rule = normContinuity(t.ruleContinuitySuggestion)
      const jev = normContinuity(t.jev.continuity.choice)
      if (rule !== jev) add("continuity", rule, jev, t, normContinuity(t.labels.continuity))
    } else if (t.jev.continuity && t.continuityOutcome && t.continuityVia === "explicit" && normContinuity(t.jev.continuity.choice) !== normContinuity(t.continuityOutcome)) {
      // The user stated the outcome explicitly; Jev disagreed with the
      // user themselves — a labeled Jev error.
      add("continuity", normContinuity(t.continuityOutcome), normContinuity(t.jev.continuity.choice), t, normContinuity(t.continuityOutcome))
    } else if (t.jev.continuity && t.continuityOutcome && normContinuity(t.jev.continuity.choice) !== normContinuity(t.continuityOutcome)) {
      add("continuity", normContinuity(t.continuityOutcome), normContinuity(t.jev.continuity.choice), t, undefined)
    }
    if (t.jev.visual && t.visualDecision && (t.jev.visual.choice === "capture") !== (t.visualDecision === "capture")) {
      add("visual", t.visualDecision, t.jev.visual.choice, t, t.labels.visual)
    }
    if (t.jev.bundle && t.bundle && !(t.jev.bundle.choice === t.bundle && t.bundleVia === "jev")) {
      add("bundle", t.bundle, t.jev.bundle.choice, t)
    }
  }
  const out: Cluster[] = []
  for (const c of map.values()) {
    if (c.labeledCount === 0) {
      c.verdict = "unresolvable-from-data"
      c.verdictReason = "no gold labels in this cluster — the user's corrections never touched these cases, so no verdict is invented"
    } else if (c.labelSides.has("jev") && !c.labelSides.has("rule")) {
      c.verdict = "probable-rule-bug"
      c.verdictReason = `${c.labeledCount} gold label(s) side with Jev against the rule`
    } else if (c.labelSides.has("rule") && !c.labelSides.has("jev")) {
      c.verdict = "probable-jev-error"
      c.verdictReason = `${c.labeledCount} gold label(s) side with the rule against Jev`
    } else {
      c.verdict = "unresolvable-from-data"
      c.verdictReason = "gold labels conflict inside this cluster"
    }
    const { labelSides, ...rest } = c
    out.push(rest)
  }
  return out.sort((a, b) => b.count - a.count)
}

export interface Proposal {
  clusterKey: string
  kind: "continuity-phrase" | "veto-word"
  diff: { file: string; path: string; add: string }
  fixtures: { prompt: string; expect: string; brief?: string }[]
  rationale: string
}

const STOP = new Set(["the", "a", "an", "to", "of", "in", "on", "for", "and", "or", "it", "this", "that", "with", "is", "are", "be", "i", "we", "you", "my", "our", "please"])

function contentWords(prompt: string): string[] {
  return (prompt.toLowerCase().match(/[a-z][a-z'-]+/g) ?? []).filter((w) => w.length >= 4 && !STOP.has(w))
}

/** Draft fixes for probable-rule-bug clusters. Conservative by
 *  construction: a continuity miss proposes the prompts' shared
 *  opening phrase for the continuity lists; a route miss proposes a
 *  shared content word for the veto lexicon (send such prompts to
 *  Jev — it does not hard-route anywhere). */
export function buildProposals(clusters: Cluster[], rules: any): Proposal[] {
  const proposals: Proposal[] = []
  for (const c of clusters) {
    if (c.verdict !== "probable-rule-bug") continue
    if (c.type === "continuity" && c.jevChoice === "new-task") {
      // Explicit continuity phrases are matched at the prompt's start,
      // so the candidate is the prompts' shared literal opening.
      const openings = c.prompts
        .map((p) => p.toLowerCase().split(/\s+/).slice(0, 2).map((w) => w.replace(/^[^\w']+|[^\w']+$/g, "")).join(" "))
        .filter((x) => x.length > 2)
      const phrase = mostCommon(openings)
      const existing: string[] = rules?.continuity?.explicitNewTask ?? []
      if (phrase && !existing.includes(phrase)) {
        proposals.push({
          clusterKey: c.key,
          kind: "continuity-phrase",
          diff: { file: "config/rules.json", path: "continuity.explicitNewTask", add: phrase },
          fixtures: c.prompts.map((prompt, i) => ({ prompt, expect: "new-task", brief: c.briefs[i] ?? c.briefs[0] })),
          rationale: `${c.count} logged cases where the rule continued and the user corrected to a new task; the shared opening "${phrase}" is not a configured new-task signal`,
        })
      }
    } else if (c.type === "route") {
      const word = sharedWord(c.prompts)
      const vetoLists: string[][] = [
        rules?.uncertaintyWords ?? [],
        rules?.architectureWords ?? [],
        rules?.scopeWords ?? [],
      ]
      if (word && !vetoLists.some((l) => l.includes(word))) {
        proposals.push({
          clusterKey: c.key,
          kind: "veto-word",
          diff: { file: "config/rules.json", path: "architectureWords", add: word },
          fixtures: c.prompts.map((prompt) => ({ prompt, expect: "jev" })),
          rationale: `${c.count} logged cases sharing the word "${word}" where the rule's route was corrected; adding it to the veto lexicon sends such prompts to Jev instead of hard-routing them`,
        })
      }
    }
  }
  return proposals
}

function mostCommon(xs: string[]): string | undefined {
  const counts = new Map<string, number>()
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
}

function sharedWord(prompts: string[]): string | undefined {
  if (!prompts.length) return undefined
  const sets = prompts.map((p) => new Set(contentWords(p)))
  const first = sets[0]
  for (const w of first) {
    if (sets.filter((s) => s.has(w)).length >= Math.ceil(prompts.length * 0.6)) return w
  }
  return undefined
}

/** The report. A log with no disagreements yields the empty report —
 *  a header and the agreement numbers, no clusters, no proposals. */
export function renderReport(stats: ReviewStats, clusters: Cluster[], proposals: Proposal[]): string {
  const lines = [
    `# Shadow review`,
    ``,
    `Turns reviewed: ${stats.turns} · Jev spend: $${stats.jevCostUsd.toFixed(4)} · session cost in log: $${stats.sessionCostUsd.toFixed(4)}`,
    ``,
    `## Agreement by question type`,
    ...Object.entries(stats.byType).map(
      ([k, s]) => `- ${k}: ${s.agreed}/${s.n} agreed (${s.agreementRate === null ? "—" : (s.agreementRate * 100).toFixed(0) + "%"})`,
    ),
    ``,
    `## Jev calibration (labeled turns only)`,
    stats.calibration.labeled
      ? `- ${stats.calibration.labeled} labeled turn(s); Jev matched the user's correction in ${stats.calibration.jevMatchedLabel}; mean stated probability for the labeled choice: ${stats.calibration.meanStatedProb === null ? "—" : stats.calibration.meanStatedProb.toFixed(2)}`
      : `- no labeled turns in this period — calibration cannot be measured, and no verdict below rests on unlabeled data`,
  ]
  if (!clusters.length) {
    lines.push(``, `## Disagreements`, ``, `None. No proposals.`)
    return lines.join("\n") + "\n"
  }
  lines.push(``, `## Disagreement clusters`)
  for (const c of clusters) {
    lines.push(
      ``,
      `### ${c.key} — ${c.count} case(s)`,
      `- verdict: **${c.verdict}** (${c.verdictReason})`,
      ...c.prompts.slice(0, 3).map((p) => `- "${p.slice(0, 120)}"`),
    )
  }
  if (proposals.length) {
    lines.push(``, `## Draft proposals (nothing applied)`)
    for (const p of proposals) {
      lines.push(
        ``,
        `### For ${p.clusterKey}`,
        `- change: add "${p.diff.add}" to \`${p.diff.path}\` in ${p.diff.file}`,
        `- why: ${p.rationale}`,
        `- fixtures: ${p.fixtures.length} logged case(s) must flip; the full core suite must still pass`,
      )
    }
  }
  return lines.join("\n") + "\n"
}

/** Volume trigger (decision 22): run at ~200 logged prompts since the
 *  last review, or weekly — whichever first (the scheduler's job). */
export function shouldRunByVolume(totalPrompts: number, promptsAtLastRun: number, threshold = 200): boolean {
  return totalPrompts - promptsAtLastRun >= threshold
}
