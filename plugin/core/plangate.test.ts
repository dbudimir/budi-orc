import { describe, expect, test } from "bun:test"
import { assessSpec, gateSpec, normalizeScore } from "./plangate"
import { LoopGuard } from "./loopguard"
import type { JevClient } from "./jev"

const COMPLETE =
  "Add a dark-mode toggle. Files: src/settings.tsx (Toggle component, props {checked: boolean, onChange: (v: boolean) => void}), src/store.ts (persist preference). Verification: run unit tests and type-check."
const GAPPY = "Make the settings page better, maybe add dark mode or something. Just make it nice."

function scoreJev(raw: number, fail = false): JevClient {
  return {
    async decide() {
      if (fail) throw new Error("jev down")
      return { answers: { quality: { choice: "", probabilities: {}, confidence: 0.8, score: raw } } }
    },
  }
}

describe("07 plan gate", () => {
  test("gap detection names the actual missing elements", () => {
    expect(assessSpec(COMPLETE)).toEqual([])
    expect(assessSpec(GAPPY)).toEqual(["no files named", "types not pinned", "no verification steps"])
  })

  test("score normalization maps the legend position to 1–10", () => {
    expect(normalizeScore(2, 3)).toBe(10)
    expect(normalizeScore(0, 3)).toBe(1)
    expect(normalizeScore(1.79, 3)).toBe(9.1) // the live probe's complete-spec score
    expect(normalizeScore(0.25, 3)).toBe(2.1) // the live probe's gappy-spec score
  })

  test("complete spec passes, gappy spec returns with gaps", async () => {
    const guard = new LoopGuard(3)
    const pass = await gateSpec(COMPLETE, { jev: scoreJev(1.79), guard, taskKey: "a" })
    expect(pass.verdict).toBe("pass")
    const ret = await gateSpec(GAPPY, { jev: scoreJev(0.25), guard, taskKey: "b" })
    expect(ret.verdict).toBe("return")
    if (ret.verdict === "return") expect(ret.gaps).toContain("no files named")
  })

  test("revision loop trips the guard at the cap and asks the user", async () => {
    const guard = new LoopGuard(3)
    let last
    for (let i = 0; i < 4; i++) last = await gateSpec(GAPPY, { jev: scoreJev(0.25), guard, taskKey: "loop" })
    expect(last?.verdict).toBe("ask-user")
  })

  test("jev outage passes with a note (fail-open)", async () => {
    const r = await gateSpec(GAPPY, { jev: scoreJev(0, true), guard: new LoopGuard(), taskKey: "c" })
    expect(r.verdict).toBe("pass")
    if (r.verdict === "pass") expect(r.note).toContain("fail-open")
  })

  test("scoped edits skip the gate", async () => {
    const r = await gateSpec(undefined, { jev: scoreJev(0), guard: new LoopGuard(), taskKey: "d", scopedEdit: true })
    expect(r.verdict).toBe("skip")
  })
})
