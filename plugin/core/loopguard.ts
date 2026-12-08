// Loop guard (subtask 10's cap, built early because 07 depends on it):
// a named loop may run at most `cap` rounds; beyond that the system
// stops and asks the user instead of looping forever.

export class LoopGuard {
  private counts = new Map<string, number>()
  constructor(private cap = 3) {}

  /** Record one round of loop `key`; returns the round number and whether the cap is now exceeded. */
  attempt(key: string): { count: number; exceeded: boolean } {
    const count = (this.counts.get(key) ?? 0) + 1
    this.counts.set(key, count)
    return { count, exceeded: count > this.cap }
  }

  count(key: string): number {
    return this.counts.get(key) ?? 0
  }

  reset(key: string): void {
    this.counts.delete(key)
  }
}
