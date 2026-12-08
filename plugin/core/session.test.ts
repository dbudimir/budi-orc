import { describe, expect, test } from "bun:test"
import { decideContinuity, beginTask, deriveBrief, type SessionState } from "./session"

const base: SessionState = {
  activeTask: {
    id: "t1",
    brief: "add a dark-mode toggle to the settings page",
    status: "in-progress",
    phase: "executor",
    agent: "executor",
    model: "anthropic/claude-sonnet-5.5",
  },
  catalogHash: "hash-abc",
  filesInPlay: ["src/settings.tsx"],
  openLoops: [],
}

describe("04 worked pairs", () => {
  test("follow-up on the toggle continues, same phase", () => {
    const r = decideContinuity(base, "make the toggle remember the choice")
    expect(r.outcome).toBe("continue-same-phase")
  })

  test("billing page redesign is a new task", () => {
    const r = decideContinuity(base, "now spec out the billing page redesign")
    expect(r.outcome).toBe("new-task")
  })

  test("reference to a reported task's output continues (linked follow-up)", () => {
    const reported: SessionState = { ...base, activeTask: { ...base.activeTask!, status: "reported" } }
    const r = decideContinuity(reported, "the toggle label wraps on mobile, fix that")
    expect(r.outcome).toBe("continue-same-phase")
  })

  test("'yes' after an agent question continues", () => {
    const asked: SessionState = { ...base, openLoops: ["agent asked: apply the migration?"] }
    expect(decideContinuity(asked, "yes").outcome).toBe("continue-same-phase")
  })
})

describe("04 signals", () => {
  test("explicit new task wins", () => {
    expect(decideContinuity(base, "new task: write a changelog").outcome).toBe("new-task")
  })

  test("follow-up verb + file in play continues", () => {
    expect(decideContinuity(base, "tweak the spacing in src/settings.tsx").outcome).toBe("continue-same-phase")
  })

  test("speaks to an open loop", () => {
    const s: SessionState = { ...base, openLoops: ["verification failing on the settings snapshot test"] }
    expect(decideContinuity(s, "the snapshot is still off").outcome).toBe("continue-same-phase")
  })

  test("no signal → jev, with state-dependent suggestion", () => {
    const r = decideContinuity(base, "hmm what about performance")
    expect(r.outcome).toBe("jev")
    expect(r.suggestion).toBe("continue") // task in-progress
    const reported: SessionState = { ...base, activeTask: { ...base.activeTask!, status: "reported" } }
    expect(decideContinuity(reported, "hmm what about performance").suggestion).toBe("new-task")
  })

  test("no active task → new task", () => {
    expect(decideContinuity({ filesInPlay: [], openLoops: [] }, "anything").outcome).toBe("new-task")
  })

  test("beginTask records files named in the brief", () => {
    const s = beginTask({ filesInPlay: [], openLoops: [] }, "fix the crash in src/api.ts", "executor", "executor", "m", "h1")
    expect(s.filesInPlay).toContain("src/api.ts")
    expect(s.catalogHash).toBe("h1")
  })
})

describe("deriveBrief: briefs come from authored lines (S22 finding)", () => {
  const DUMP = [
    "node:internal/modules/cjs/loader:1568",
    "  throw err;",
    "  ^",
    "Error: Cannot find module '/app/test'",
    "    at Module._resolveFilename (node:internal/modules/cjs/loader:1118:27)",
    "    at Module._load (node:internal/modules/cjs/loader:1341:5)",
    "    at Module.executeUserEntryPoint [as runMain] (node:internal/main/run_main_module:33:47)",
    "  code: 'MODULE_NOT_FOUND',",
    "  requireStack: []",
    "Node.js v24.22.1",
    "✖ test (105.039958ms)",
    "ℹ tests 1",
    "ℹ pass 0",
    "ℹ fail 1",
  ].join("\n")

  test("an ordinary prompt is its own brief, unchanged", () => {
    const p = "add a dark-mode toggle to the settings page"
    expect(deriveBrief(p)).toBe(p)
  })

  test("a paste-first prompt's brief is the authored intro, not the dump", () => {
    const p = `the checkout tests are failing and I need to figure out why. here's the output:\n\n${DUMP}`
    const brief = deriveBrief(p)
    expect(brief).toContain("the checkout tests are failing")
    expect(brief).not.toContain("MODULE_NOT_FOUND")
    expect(brief).not.toContain("Module._load")
    expect(brief.length).toBeLessThan(200)
  })

  test("authored lines after the paste survive too", () => {
    const p = `the checkout tests are failing, output below\n\n${DUMP}\n\nwhat is causing this error?`
    const brief = deriveBrief(p)
    expect(brief).toContain("the checkout tests are failing")
    expect(brief).toContain("what is causing this error?")
    expect(brief).not.toContain("requireStack")
  })

  test("fenced code is stripped; surrounding prose is kept", () => {
    const p = "can you fix the total calculation in this function please\n\n```js\nexport function cartTotal(items) {\n  return items.reduce((sum, item) => sum + item.price, 0)\n}\n```"
    const brief = deriveBrief(p)
    expect(brief).toContain("can you fix the total calculation")
    expect(brief).not.toContain("cartTotal(items)")
  })

  test("machine English stays paste: a wrapped warning paragraph is not an authored tail", () => {
    // Regression from the first live S22 verification: node's
    // MODULE_TYPELESS warning wraps into grammatical sentences
    // that pass per-line prose tests. Positionally it follows
    // machine-shaped lines and runs long — it is paste.
    const warning = [
      "(node:5223) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///app/test/cart.test.js is not specified and it doesn't parse as CommonJS.",
      "Reparsing as ES module because module syntax was detected. This incurs a performance overhead.",
      'To eliminate this warning, add "type": "module" to /app/package.json.',
      "(Use `node --trace-warnings ...` to show where the warning was created)",
    ].join("\n")
    const p = `the checkout tests are failing and I need to figure out why. here's the output:\n\n✖ cart total multiplies price by quantity (2.31ms)\nℹ tests 2\nℹ pass 1\nℹ fail 1\n${warning}`
    const brief = deriveBrief(p)
    expect(brief).toContain("the checkout tests are failing")
    expect(brief).not.toContain("Reparsing")
    expect(brief).not.toContain("MODULE_TYPELESS")
  })

  test("an all-paste prompt falls back to a non-empty head", () => {
    const brief = deriveBrief(DUMP)
    expect(brief.length).toBeGreaterThan(0)
    expect(brief.length).toBeLessThanOrEqual(200)
  })

  test("beginTask: brief excludes dump words, files in play still come from the full text", () => {
    const p = `the checkout tests are failing and I need to figure out why. here's the output:\n\n${DUMP}\nfile: test/cart.test.js`
    const s = beginTask({ filesInPlay: [], openLoops: [] }, p, "executor", "executor", "m", "h1")
    expect(s.activeTask!.brief).not.toContain("MODULE_NOT_FOUND")
    expect(s.activeTask!.brief).toContain("checkout tests are failing")
    expect(s.filesInPlay).toContain("test/cart.test.js")
  })
})

describe("continuity phrases are config-tunable (14)", () => {
  test("a phrase added to config takes effect without code changes", () => {
    const tuned = {
      explicitNewTask: ["new task", "different thing", "another thing", "separate task", "scrap that"],
      explicitContinue: ["same task", "same thing", "continue task", "continue with task", "continue the task"],
      bareApprovals: ["yes"],
      followUpVerbs: ["also"],
    }
    expect(decideContinuity(base, "scrap that, start over", tuned).outcome).toBe("new-task")
    expect(decideContinuity(base, "scrap that, start over").outcome).not.toBe("new-task") // default config: not a signal
  })
})

describe("field fixes: approvals and status questions (Dec 7, 2026)", () => {
  const st: SessionState = {
    activeTask: { id: "t9", brief: "remove the tabs from the settings, they are confusing", status: "in-progress", phase: "executor", agent: "executor", model: "m" },
    filesInPlay: [],
    openLoops: [],
  }
  test("combined bare approvals continue without asking", () => {
    for (const p of ["yeah go ahead", "yes do it", "ok sure", "yeah please do it", "go ahead"]) {
      expect(decideContinuity(st, p).outcome).toBe("continue-same-phase")
    }
  })
  test("approval words plus real content are NOT bare approvals", () => {
    const r = decideContinuity(st, "yeah go ahead and change the tab color to red")
    expect(r.signal).not.toBe("bare approval")
  })
  test("status questions about the active task continue", () => {
    expect(decideContinuity(st, "did you make the edit?").outcome).toBe("continue-same-phase")
    expect(decideContinuity(st, "is it done?").outcome).toBe("continue-same-phase")
  })
  test("a request is not a status question", () => {
    const r = decideContinuity(st, "can we put a similar section at the bottom of the preview screen?")
    expect(r.signal).not.toBe("status question about the active task")
  })
})

describe("field fixes (Dec 8, 2026): brief-vocabulary glue", () => {
  const voiceTask: SessionState = {
    activeTask: {
      id: "t-voice",
      brief: "new task.. can we scope out what would be required to give users the option to select multiple voices in the app menu? I'd like to suppoer 3 to 5 voices",
      status: "in-progress",
      phase: "frontier",
      agent: "planner",
      model: "anthropic/claude-opus-5.5",
    },
    catalogHash: "hash-xyz",
    filesInPlay: [],
    openLoops: [],
  }

  test("the logs prompt is not glued by the shared word 'what'", () => {
    const r = decideContinuity(voiceTask, "can you pull the logs from this session espacially as related to budi-orc so we can see what decisions we made")
    expect(r.outcome).toBe("jev") // no rule decides; Jev's new-task verdict applies downstream
  })

  test("'we have clearly moved to a new task' is not glued by the word 'task'", () => {
    const r = decideContinuity(voiceTask, "copy these files to my desktop... im curious why we stayed with opus when we have clearly moved to a new task")
    expect(r.outcome).toBe("jev")
  })

  test("approving the plan advances the phase (planner task)", () => {
    const r = decideContinuity(voiceTask, "lets go with your reccomendatoins and stick with US voices")
    expect(r.outcome).toBe("continue-next-phase")
  })

  test("a bare approval on a planner task also advances the phase", () => {
    expect(decideContinuity(voiceTask, "go ahead").outcome).toBe("continue-next-phase")
  })

  test("a bare approval on an executor task stays same-phase", () => {
    expect(decideContinuity(base, "go ahead").outcome).toBe("continue-same-phase")
  })

  test("single-word reference is marked weak; two-word reference is strong", () => {
    const footer: SessionState = {
      activeTask: { id: "t-f", brief: "make the site footer taller and spread out the icons", status: "in-progress", phase: "workhorse", agent: "executor", model: "m" },
      filesInPlay: [],
      openLoops: [],
    }
    const weak = decideContinuity(footer, "where can i find the footer concepts in our app")
    expect(weak.outcome).toBe("continue-same-phase")
    expect(weak.strength).toBe("weak")
    const strong = decideContinuity(footer, "make the footer taller please")
    expect(strong.outcome).toBe("continue-same-phase")
    expect(strong.strength).toBe("strong")
  })
})
