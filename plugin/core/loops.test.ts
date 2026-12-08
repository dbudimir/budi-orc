import { describe, expect, test } from "bun:test"
import { LoopManager } from "./loops"

describe("10 loop guard", () => {
  test("a non-converging loop hits the cap and asks, verbatim in shape", () => {
    const lm = new LoopManager()
    expect(lm.attempt("t1", "plan-gate").status).toBe("ok")
    expect(lm.attempt("t1", "plan-gate").status).toBe("ok")
    expect(lm.attempt("t1", "plan-gate").status).toBe("ok")
    const ask = lm.attempt("t1", "plan-gate")
    expect(ask.status).toBe("ask")
    if (ask.status === "ask") {
      expect(ask.message).toBe("I have looped 3 times on the plan gate without converging — continue or stop?")
    }
  })

  test("continue grants exactly one more capped block, then asks again", () => {
    const lm = new LoopManager()
    for (let i = 0; i < 4; i++) lm.attempt("t1", "visual-loop")
    lm.grantContinue("t1", "visual-loop")
    expect(lm.attempt("t1", "visual-loop").status).toBe("ok")
    expect(lm.attempt("t1", "visual-loop").status).toBe("ok")
    expect(lm.attempt("t1", "visual-loop").status).toBe("ok")
    expect(lm.attempt("t1", "visual-loop").status).toBe("ask") // second block exhausted
  })

  test("stop ends the task with a stuck report", () => {
    const lm = new LoopManager()
    lm.attempt("t1", "executor-retry")
    const report = lm.stuckReport("t1", "executor-retry", "the snapshot test keeps failing")
    expect(report).toContain("stopped at the user's request")
    expect(report).toContain("the snapshot test keeps failing")
  })

  test("counters are per-task and per-loop", () => {
    const lm = new LoopManager()
    for (let i = 0; i < 3; i++) lm.attempt("t1", "plan-gate")
    expect(lm.attempt("t1", "visual-loop").status).toBe("ok") // different loop, fresh rounds
    expect(lm.attempt("t2", "plan-gate").status).toBe("ok") // different task, fresh rounds
    expect(lm.attempt("t1", "plan-gate").status).toBe("ask") // the original counter is at its cap
  })
})
