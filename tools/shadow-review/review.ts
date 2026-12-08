// Shadow review CLI (subtask 14, decision 22).
//
// Usage:
//   bun tools/shadow-review/review.ts [--log <path>] [--rules <path>]
//       [--out <dir>] [--suite]
//   bun tools/shadow-review/review.ts --check-trigger [--log <path>]
//
// Reads the central log (decision 21) and the current rules config,
// writes a report + draft proposals (config diff + fixtures + a
// verification receipt) to the reviews directory. NOTHING is applied:
// during development a proposal becomes a PR a human merges; in the
// shipped plugin it becomes a local proposal the user approves.
// Promotions out of shadow mode are never proposed as diffs at all.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { analyze, buildProposals, clusterDisagreements, parseLog, renderReport, shouldRunByVolume, type Proposal } from "../../plugin/core/review"
import { dataDir } from "../../plugin/core/store"
import { decideContinuity, type SessionState } from "../../plugin/core/session"
import { classify } from "../../plugin/core/rules"
import type { RulesConfig } from "../../plugin/core/types"

const args = process.argv.slice(2)
const flag = (name: string) => args.includes(name)
const opt = (name: string) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}

const root = new URL("../../", import.meta.url).pathname
const rulesPath = opt("--rules") ?? join(root, "config/rules.json")
const outDir = opt("--out") ?? join(dataDir(), "reviews")

function latestLog(): string | undefined {
  const dir = dataDir()
  if (!existsSync(dir)) return undefined
  const files = readdirSync(dir).filter((f) => /^budi-orc-\d{4}-\d{2}\.log$/.test(f)).sort()
  return files.length ? join(dir, files[files.length - 1]) : undefined
}
const logPath = opt("--log") ?? latestLog()

if (!logPath || !existsSync(logPath)) {
  console.log("shadow review: no central log found — nothing to review")
  process.exit(0)
}

const turns = parseLog(readFileSync(logPath, "utf8"))
const promptCount = turns.filter((t) => t.prompt).length

if (flag("--check-trigger")) {
  const wmPath = join(outDir, ".watermark.json")
  const last = existsSync(wmPath) ? JSON.parse(readFileSync(wmPath, "utf8")).promptsReviewed ?? 0 : 0
  console.log(
    shouldRunByVolume(promptCount, last)
      ? `trigger: ${promptCount - last} prompts since the last review (>= 200) — run the review`
      : `no trigger: ${promptCount - last} prompts since the last review (< 200)`,
  )
  process.exit(0)
}

const rules = JSON.parse(readFileSync(rulesPath, "utf8")) as RulesConfig
const stats = analyze(turns)
const clusters = clusterDisagreements(turns)
const proposals = buildProposals(clusters, rules)

/** Apply a proposal's diff to an in-memory copy of the rules. */
function withDiff(p: Proposal): RulesConfig {
  const copy = JSON.parse(JSON.stringify(rules)) as any
  const parts = p.diff.path.split(".")
  let node = copy
  for (const part of parts.slice(0, -1)) node = node[part]
  const leaf = parts[parts.length - 1]
  node[leaf] = [...(node[leaf] ?? []), p.diff.add]
  return copy as RulesConfig
}

/** The receipt: every fixture must flip under the proposed config,
 *  and must not already hold under the current one. */
function verifyFixtures(p: Proposal): { flipped: number; total: number; detail: string[] } {
  const proposed = withDiff(p)
  const detail: string[] = []
  let flipped = 0
  for (const f of p.fixtures) {
    // Reconstruct the logged situation: the task that was active when
    // the case was recorded (from the ask line), not an invented one.
    const state: SessionState = {
      activeTask: { id: "fixture", brief: f.brief ?? "the previous task", status: "in-progress", phase: "executor", agent: "executor", model: "m" },
      filesInPlay: [],
      openLoops: [],
    }
    let before: string
    let after: string
    if (p.kind === "continuity-phrase") {
      before = decideContinuity(state, f.prompt, (rules as any).continuity).outcome
      after = decideContinuity(state, f.prompt, (proposed as any).continuity).outcome
    } else {
      before = classify({ text: f.prompt }, rules as RulesConfig).kind
      after = classify({ text: f.prompt }, proposed).kind
    }
    const ok = after === f.expect && before !== f.expect
    if (ok) flipped++
    detail.push(`- "${f.prompt.slice(0, 80)}": ${before} → ${after} ${ok ? "(flips)" : "(NO FLIP)"}`)
  }
  return { flipped, total: p.fixtures.length, detail }
}

mkdirSync(join(outDir, "proposals"), { recursive: true })
let report = renderReport(stats, clusters, proposals)

if (proposals.length) {
  report += `\n## Proposal receipts\n`
  for (const p of proposals) {
    const v = verifyFixtures(p)
    let suite = "not run (pass --suite)"
    if (flag("--suite")) {
      const proc = Bun.spawnSync(["bun", "test", "plugin/core/"], { cwd: root })
      suite = proc.exitCode === 0 ? "core suite PASSES" : "core suite FAILS — do not merge"
    }
    const receipt = [
      `fixtures flipped: ${v.flipped}/${v.total}`,
      ...v.detail,
      `suite: ${suite}`,
    ].join("\n")
    report += `\n### ${p.clusterKey}\n${receipt}\n`
    writeFileSync(
      join(outDir, "proposals", `${p.clusterKey.replace(/[^a-z0-9]+/gi, "-")}.md`),
      `# Proposal for ${p.clusterKey}\n\nChange: add "${p.diff.add}" to \`${p.diff.path}\` in ${p.diff.file}\n\nWhy: ${p.rationale}\n\nFixtures (from the logged cases):\n${p.fixtures.map((f) => `- "${f.prompt}" → expect ${f.expect}`).join("\n")}\n\nReceipt:\n${receipt}\n\nNothing is applied automatically. During development this becomes a PR; in the shipped plugin, a local proposal against the user's config.\n`,
    )
  }
}

const stamp = new Date().toISOString().slice(0, 10)
const reportPath = join(outDir, `review-${stamp}.md`)
writeFileSync(reportPath, report)
writeFileSync(join(outDir, ".watermark.json"), JSON.stringify({ promptsReviewed: promptCount, runAt: new Date().toISOString() }, null, 2))
console.log(
  `shadow review: ${stats.turns} turns, ${clusters.length} disagreement cluster(s), ${proposals.length} proposal(s) → ${reportPath}`,
)
