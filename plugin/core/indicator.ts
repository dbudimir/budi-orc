// TUI footer indicator text: shows budi-orc is loaded and, in a
// session, the tier and model it routed the active task to. The tier
// comes from the persisted session state (sessions.json) the server
// half writes, so the footer and the task reports read the same data.

import type { ActiveTask } from "./session"

/** The indicator's icon; single-width so the footer never misaligns. */
export const ORC_ICON = "⬢"

/** "anthropic/claude-haiku-5.5" -> "claude-haiku-5.5". */
export function shortModel(slug: string): string {
  const i = slug.lastIndexOf("/")
  return i >= 0 ? slug.slice(i + 1) : slug
}

/** The label after the icon for a session's active task (or none). */
export function indicatorLabel(task?: Pick<ActiveTask, "phase" | "model">): string {
  if (!task) return "orc"
  if (task.phase === "user" || task.model === "user-selected") return "orc · manual"
  return `orc · ${task.phase} · ${shortModel(task.model)}`
}
