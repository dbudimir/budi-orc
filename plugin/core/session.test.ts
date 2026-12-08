import { describe, expect, test } from "bun:test"
import { decideContinuity, beginTask, type SessionState } from "./session"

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
