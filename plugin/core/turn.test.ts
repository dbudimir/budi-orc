import { describe, expect, test } from "bun:test"
import { routeTurn } from "./turn"
import type { JevAnswers, JevClient } from "./jev"
import type { SessionState } from "./session"
import type { RulesConfig } from "./types"

const cfg: RulesConfig = await Bun.file(new URL("../../config/rules.json", import.meta.url)).json()

function mockJev(answers: Record<string, { choice: string; p: number }>, opts: { fail?: boolean } = {}): JevClient & { calls: number } {
  const client = {
    calls: 0,
    async decide(): Promise<JevAnswers> {
      client.calls++
      if (opts.fail) throw new Error("simulated jev timeout")
      const out: JevAnswers = { answers: {}, costUsd: 0.0000145 }
      for (const [k, v] of Object.entries(answers)) {
        out.answers[k] = { choice: v.choice, probabilities: { [v.choice]: v.p }, confidence: v.p }
      }
      return out
    },
  }
  return client
}

const session: SessionState = {
  activeTask: { id: "t1", brief: "add a dark-mode toggle to the settings page", status: "in-progress", phase: "executor", agent: "executor", model: "anthropic/claude-sonnet-5.5" },
  catalogHash: "hash-abc",
  filesInPlay: ["src/settings.tsx"],
  openLoops: [],
}

describe("05 shadow mode", () => {
  test("rule route wins over a disagreeing Jev; disagreement is measured", async () => {
    const jev = mockJev({ route: { choice: "planner", p: 0.9 }, visual: { choice: "none", p: 0.9 } })
    const r = await routeTurn({ text: "what does a hash map do?" }, undefined, { rules: cfg, jev })
    expect(r.finalRoute).toBe("scout") // rule wins in shadow mode
    expect(r.shadowAgreement).toBe(false)
    expect(r.jevCalled).toBe(true)
  })

  test("explicit prompts never call Jev", async () => {
    const jev = mockJev({ route: { choice: "scout", p: 1 } })
    const r = await routeTurn({ text: "@scout what is a closure?" }, undefined, { rules: cfg, jev })
    expect(jev.calls).toBe(0)
    expect(r.finalRoute).toBe("scout")
  })

  test("ambiguous prompt (rules → decider) routes via Jev", async () => {
    const jev = mockJev({ route: { choice: "planner", p: 0.92 }, visual: { choice: "none", p: 0.8 } })
    const r = await routeTurn({ text: "the export feature feels off somehow" }, undefined, { rules: cfg, jev })
    expect(r.finalRoute).toBe("planner")
  })

  test("Jev failure falls back to the user-selected model", async () => {
    const jev = mockJev({}, { fail: true })
    const r = await routeTurn({ text: "the export feature feels off somehow" }, undefined, { rules: cfg, jev })
    expect(r.finalRoute).toBe("user-selected")
  })

  test("Jev below the confidence gate also falls back", async () => {
    const jev = mockJev({ route: { choice: "planner", p: 0.4 }, visual: { choice: "none", p: 0.9 } })
    const r = await routeTurn({ text: "the export feature feels off somehow" }, undefined, { rules: cfg, jev })
    expect(r.finalRoute).toBe("user-selected")
  })
})

describe("04+05 continuity through the turn", () => {
  test("deterministic continuation short-circuits routing, catalog hash untouched", async () => {
    const jev = mockJev({ route: { choice: "planner", p: 0.99 } })
    const r = await routeTurn({ text: "make the toggle remember the choice" }, session, { rules: cfg, jev })
    expect(r.continuity?.outcome).toBe("continue-same-phase")
    expect(r.finalRoute).toBe("executor") // the active task's agent — no re-route
    expect(session.catalogHash).toBe("hash-abc")
  })

  test("Jev settles continuity when rules cannot", async () => {
    const jev = mockJev({
      route: { choice: "scout", p: 0.8 },
      continuity: { choice: "new-task", p: 0.88 },
      visual: { choice: "none", p: 0.9 },
    })
    const r = await routeTurn({ text: "hmm what about performance" }, session, { rules: cfg, jev })
    expect(r.continuity?.outcome).toBe("new-task")
    expect(r.continuity?.via).toBe("jev")
  })

  test("low-confidence Jev continuity → the user is asked", async () => {
    const jev = mockJev({
      route: { choice: "scout", p: 0.8 },
      continuity: { choice: "new-task", p: 0.45 },
      visual: { choice: "none", p: 0.9 },
    })
    const r = await routeTurn({ text: "hmm what about performance" }, session, {
      rules: cfg,
      jev,
      askContinuity: async () => "continue",
    })
    expect(r.continuity?.via).toBe("asked")
    expect(r.continuity?.outcome).toBe("continue-same-phase")
  })

  test("Jev down + continuity ambiguity → the user is asked", async () => {
    const jev = mockJev({}, { fail: true })
    const r = await routeTurn({ text: "hmm what about performance" }, session, {
      rules: cfg,
      jev,
      askContinuity: async () => "new-task",
    })
    expect(r.continuity?.via).toBe("asked")
    expect(r.continuity?.outcome).toBe("new-task")
  })
})

describe("decision 24: announce mode", () => {
  test("announce mode records the assumption as announced, never asked", async () => {
    const jev = mockJev({
      route: { choice: "scout", p: 0.8 },
      continuity: { choice: "new-task", p: 0.45 },
      visual: { choice: "none", p: 0.9 },
    })
    const r = await routeTurn({ text: "hmm what about performance" }, session, {
      rules: cfg,
      jev,
      askMode: "announce",
      askContinuity: async (_brief, suggestion) => suggestion,
    })
    expect(r.continuity?.via).toBe("announced")
    expect(r.continuity?.outcome).toBe("continue-same-phase") // in-progress task → suggestion is continue
  })
})

describe("decision 25: weak-reference veto + phase successor", () => {
  const plannerSession: SessionState = {
    activeTask: { id: "t9", brief: "scope out multiple voices for the app menu", status: "in-progress", phase: "frontier", agent: "planner", model: "anthropic/claude-opus-5.5" },
    catalogHash: "hash-p",
    filesInPlay: [],
    openLoops: [],
  }

  test("confident Jev new-task overturns a weak single-word reference", async () => {
    const jev = mockJev({
      route: { choice: "scout", p: 0.8 },
      continuity: { choice: "new-task", p: 0.74 },
      visual: { choice: "none", p: 0.9 },
    })
    const r = await routeTurn({ text: "where is the menu code again" }, plannerSession, { rules: cfg, jev })
    expect(r.continuity?.outcome).toBe("new-task")
    expect(r.continuity?.via).toBe("jev")
  })

  test("unsure Jev leaves the weak reference standing", async () => {
    const jev = mockJev({
      route: { choice: "scout", p: 0.8 },
      continuity: { choice: "new-task", p: 0.5 },
      visual: { choice: "none", p: 0.9 },
    })
    const r = await routeTurn({ text: "where is the menu code again" }, plannerSession, { rules: cfg, jev })
    expect(r.continuity?.outcome).toBe("continue-same-phase")
    expect(r.continuity?.via).toBe("rule")
  })

  test("plan approval routes to the phase successor (executor), task identity kept", async () => {
    const jev = mockJev({
      route: { choice: "planner", p: 0.59 },
      continuity: { choice: "continue-same-phase", p: 0.9 },
      visual: { choice: "none", p: 0.9 },
    })
    const r = await routeTurn({ text: "lets go with your recommendations" }, plannerSession, { rules: cfg, jev })
    expect(r.continuity?.outcome).toBe("continue-next-phase")
    expect(r.finalRoute).toBe("executor")
  })
})

describe("decision 26 step 1: strong-tier veto", () => {
  // Brief/prompt share two content words (settings, toggle) → the
  // reference rule fires at strong strength.
  test("Jev new-task at 0.87 overturns a strong reference", async () => {
    const jev = mockJev({
      route: { choice: "planner", p: 0.8 },
      continuity: { choice: "new-task", p: 0.87 },
      visual: { choice: "none", p: 0.9 },
    })
    const r = await routeTurn({ text: "the settings toggle needs a complete rethink for billing" }, session, { rules: cfg, jev })
    expect(r.continuity?.outcome).toBe("new-task")
    expect(r.continuity?.via).toBe("jev")
  })

  test("Jev new-task at 0.80 does NOT overturn a strong reference (bar is 0.85)", async () => {
    const jev = mockJev({
      route: { choice: "planner", p: 0.8 },
      continuity: { choice: "new-task", p: 0.8 },
      visual: { choice: "none", p: 0.9 },
    })
    const r = await routeTurn({ text: "the settings toggle needs a complete rethink for billing" }, session, { rules: cfg, jev })
    expect(r.continuity?.outcome).toBe("continue-same-phase")
    expect(r.continuity?.via).toBe("rule")
  })

  test("the strong bar is config: jevAuthority.strongOverturn = 0.75 lets 0.80 through", async () => {
    const jev = mockJev({
      route: { choice: "planner", p: 0.8 },
      continuity: { choice: "new-task", p: 0.8 },
      visual: { choice: "none", p: 0.9 },
    })
    const tuned = { ...cfg, jevAuthority: { strongOverturn: 0.75 } }
    const r = await routeTurn({ text: "the settings toggle needs a complete rethink for billing" }, session, { rules: tuned, jev })
    expect(r.continuity?.outcome).toBe("new-task")
  })

  test("a status question is a strong prior too", async () => {
    const jev = mockJev({
      route: { choice: "scout", p: 0.8 },
      continuity: { choice: "new-task", p: 0.9 },
      visual: { choice: "none", p: 0.9 },
    })
    const r = await routeTurn({ text: "did you finish that?" }, session, { rules: cfg, jev })
    expect(r.continuity?.outcome).toBe("new-task") // 0.9 ≥ 0.85 strong bar
  })
})

describe("decision 27: below-bar disagreements are announced", () => {
  test("a strong continue with Jev leaning new-task at 0.44 (the S5 shape) carries the note", async () => {
    const jev = mockJev({
      route: { choice: "planner", p: 0.8 },
      continuity: { choice: "new-task", p: 0.44 },
      visual: { choice: "none", p: 0.9 },
    })
    const r = await routeTurn({ text: "the settings toggle needs a complete rethink for billing" }, session, { rules: cfg, jev })
    expect(r.continuity?.outcome).toBe("continue-same-phase")
    expect(r.continuity?.via).toBe("rule")
    expect(r.continuityNote).toContain("Jev leaned new task (p=0.44)")
    expect(r.continuityNote).toContain('Say "new task" if that\'s wrong')
  })

  test("a weak continue with a below-bar lean (0.5 < 0.7) carries the note too", async () => {
    const jev = mockJev({
      route: { choice: "scout", p: 0.8 },
      continuity: { choice: "new-task", p: 0.5 },
      visual: { choice: "none", p: 0.9 },
    })
    const plannerSession: SessionState = {
      activeTask: { id: "t9", brief: "scope out multiple voices for the app menu", status: "in-progress", phase: "frontier", agent: "planner", model: "anthropic/claude-opus-5.5" },
      catalogHash: "hash-p",
      filesInPlay: [],
      openLoops: [],
    }
    const r = await routeTurn({ text: "where is the menu code again" }, plannerSession, { rules: cfg, jev })
    expect(r.continuity?.outcome).toBe("continue-same-phase")
    expect(r.continuityNote).toContain("p=0.50")
  })

  test("a faint lean (0.2) stays silent, and Jev agreement never notes", async () => {
    const faint = mockJev({
      route: { choice: "planner", p: 0.8 },
      continuity: { choice: "new-task", p: 0.2 },
      visual: { choice: "none", p: 0.9 },
    })
    const r1 = await routeTurn({ text: "the settings toggle needs a complete rethink for billing" }, session, { rules: cfg, jev: faint })
    expect(r1.continuityNote).toBeUndefined()
    const agreeing = mockJev({
      route: { choice: "executor", p: 0.8 },
      continuity: { choice: "continue-same-phase", p: 0.95 },
      visual: { choice: "none", p: 0.9 },
    })
    const r2 = await routeTurn({ text: "the settings toggle is misaligned, fix it" }, session, { rules: cfg, jev: agreeing })
    expect(r2.continuity?.outcome).toBe("continue-same-phase")
    expect(r2.continuityNote).toBeUndefined()
  })

  test("the announce floor is config: jevAuthority.announceFloor", async () => {
    const jev = mockJev({
      route: { choice: "planner", p: 0.8 },
      continuity: { choice: "new-task", p: 0.44 },
      visual: { choice: "none", p: 0.9 },
    })
    const tuned = { ...cfg, jevAuthority: { ...cfg.jevAuthority, announceFloor: 0.5 } }
    const r = await routeTurn({ text: "the settings toggle needs a complete rethink for billing" }, session, { rules: tuned, jev })
    expect(r.continuityNote).toBeUndefined() // 0.44 < tuned floor 0.5
  })
})
