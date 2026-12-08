import { describe, expect, test } from "bun:test"
import { deterministicFloor, diffShape, triageVerification } from "./triage"
import type { JevClient } from "./jev"

const TYPO = `diff --git a/src/readme.ts b/src/readme.ts
--- a/src/readme.ts
+++ b/src/readme.ts
@@ -1,2 +1,2 @@
-// teh settings page
+// the settings page
`
const API = `diff --git a/src/api.ts b/src/api.ts
--- a/src/api.ts
+++ b/src/api.ts
@@ -3,3 +3,4 @@
 export function getUser() {}
+export function fetchUser() {}
`
const AUTH = `diff --git a/src/auth/session.ts b/src/auth/session.ts
--- a/src/auth/session.ts
+++ b/src/auth/session.ts
@@ -5,3 +5,3 @@
-const ttl = 3600
+const ttl = 7200
`

function choiceJev(choice: string, p: number, fail = false): JevClient {
  return {
    async decide() {
      if (fail) throw new Error("jev down")
      return { answers: { verification: { choice, probabilities: { [choice]: p }, confidence: p } } }
    },
  }
}

describe("08 verification triage", () => {
  test("fixture diffs map to the expected floor", () => {
    expect(deterministicFloor(diffShape(TYPO))).toBe("targeted")
    expect(deterministicFloor(diffShape(API))).toBe("full")
    expect(deterministicFloor(diffShape(AUTH))).toBe("fullest")
  })

  test("no diff (non-git) → fullest", async () => {
    const r = await triageVerification(undefined, {})
    expect(r.level).toBe("fullest")
  })

  test("jev can raise but never lower the level", async () => {
    const r = await triageVerification(TYPO, { jev: choiceJev("targeted", 0.95) })
    expect(r.level).toBe("targeted")
    const r2 = await triageVerification(API, { jev: choiceJev("targeted", 0.95) })
    expect(r2.level).toBe("full") // floor holds against a lower jev pick
  })

  test("low-confidence jev produces the fuller check", async () => {
    const r = await triageVerification(TYPO, { jev: choiceJev("targeted", 0.3) })
    expect(r.level).toBe("full")
  })

  test("jev outage degrades to the fullest level (fail-safe)", async () => {
    const r = await triageVerification(TYPO, { jev: choiceJev("targeted", 0.9, true) })
    expect(r.level).toBe("fullest")
    expect(r.via).toBe("fail-safe-fullest")
  })
})
