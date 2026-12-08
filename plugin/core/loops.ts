// Loop guard manager (subtask 10): every loop in the system — plan-gate
// revisions, visual-loop iterations, executor retries — carries a
// per-task, per-loop counter. At the cap the loop stops and asks the
// user, verbatim in shape: "I have looped N times on X without
// converging — continue or stop?" Continue grants exactly one more
// capped block; Stop ends the task with a stuck report. No loop ever
// auto-extends. Cap-hits and answers are returned for logging.

export type LoopName = "plan-gate" | "visual-loop" | "executor-retry"

export const DEFAULT_CAPS: Record<LoopName, number> = {
  "plan-gate": 3,
  "visual-loop": 3,
  "executor-retry": 3,
}

export interface LoopAsk {
  status: "ask"
  loop: LoopName
  taskKey: string
  rounds: number
  cap: number
  message: string
}

export type LoopAttempt = { status: "ok"; rounds: number; cap: number } | LoopAsk

const LOOP_LABEL: Record<LoopName, string> = {
  "plan-gate": "the plan gate",
  "visual-loop": "the visual loop",
  "executor-retry": "this fix",
}

export class LoopManager {
  private rounds = new Map<string, number>()
  private blocks = new Map<string, number>()
  constructor(private caps: Record<LoopName, number> = DEFAULT_CAPS) {}

  private key(taskKey: string, loop: LoopName): string {
    return `${taskKey}::${loop}`
  }

  /** Record one round. At the cap, returns the ask instead of allowing the round. */
  attempt(taskKey: string, loop: LoopName): LoopAttempt {
    const k = this.key(taskKey, loop)
    const cap = this.caps[loop] * (1 + (this.blocks.get(k) ?? 0))
    const done = this.rounds.get(k) ?? 0
    if (done >= cap) {
      // The blocked round does not consume a round — it never ran.
      return {
        status: "ask",
        loop,
        taskKey,
        rounds: done,
        cap: this.caps[loop],
        message: `I have looped ${done} times on ${LOOP_LABEL[loop]} without converging — continue or stop?`,
      }
    }
    const rounds = done + 1
    this.rounds.set(k, rounds)
    return { status: "ok", rounds, cap: this.caps[loop] }
  }

  /** The user said Continue: grant exactly one more capped block. */
  grantContinue(taskKey: string, loop: LoopName): void {
    const k = this.key(taskKey, loop)
    this.blocks.set(k, (this.blocks.get(k) ?? 0) + 1)
  }

  /** The user said Stop: the stuck report that ends the task. */
  stuckReport(taskKey: string, loop: LoopName, detail: string): string {
    const rounds = this.rounds.get(this.key(taskKey, loop)) ?? 0
    return `Task stopped at the user's request after ${rounds} rounds on ${LOOP_LABEL[loop]} without converging. Stuck on: ${detail}`
  }

  count(taskKey: string, loop: LoopName): number {
    return this.rounds.get(this.key(taskKey, loop)) ?? 0
  }

  reset(taskKey: string, loop?: LoopName): void {
    if (loop) {
      this.rounds.delete(this.key(taskKey, loop))
      this.blocks.delete(this.key(taskKey, loop))
    } else {
      for (const k of [...this.rounds.keys()]) if (k.startsWith(`${taskKey}::`)) this.rounds.delete(k)
      for (const k of [...this.blocks.keys()]) if (k.startsWith(`${taskKey}::`)) this.blocks.delete(k)
    }
  }
}
