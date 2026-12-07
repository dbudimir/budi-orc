// Tool-catalog pruning (subtask 06): Jev picks a coarse BUNDLE per
// phase — never arbitrary per-tool subsets — and the pick is locked for
// the phase (cache discipline, 11). Protected core tools are always in.
// Failure mode: fail-open — any doubt (Jev error, low confidence, a
// bundle missing a tool the phase requires) means the FULL catalog.

export const ALL_TOOLS = [
  "edit", "execute", "glob", "grep", "question", "read",
  "shell", "skill", "subagent", "webfetch", "websearch", "write",
]

const CORE = ["question", "read"]

export const BUNDLES: Record<string, string[]> = {
  "files-search": [...CORE, "glob", "grep"],
  edit: [...CORE, "edit", "glob", "grep", "write"],
  "edit-shell": [...CORE, "edit", "execute", "glob", "grep", "shell", "write"],
  web: [...CORE, "glob", "grep", "webfetch", "websearch"],
  delegation: [...CORE, "edit", "execute", "glob", "grep", "shell", "skill", "subagent", "write"],
  full: [...ALL_TOOLS],
}

export const BUNDLE_CRITERIA: Record<string, string> = {
  "files-search": "Read-only investigation: read, search and find files only",
  edit: "File editing with search, no shell access",
  "edit-shell": "File editing plus shell commands and execution",
  web: "Web research: fetch and search the web plus read local files",
  delegation: "Planning/coordination: editing, shell, skills and sub-agents",
  full: "The complete tool catalog, nothing removed",
}

const REQUIRED: Record<string, string[]> = {
  scout: ["read", "glob", "grep"],
  executor: ["read", "edit", "write"],
  planner: ["read", "edit", "write", "subagent"],
}

export function defaultBundle(route: string): string {
  return { scout: "files-search", executor: "edit-shell", planner: "delegation" }[route] ?? "full"
}

export function catalogFor(bundle: string): string[] {
  return [...(BUNDLES[bundle] ?? BUNDLES.full)].sort()
}

/** Stable identity of a serialized catalog — the cache prefix hash (11). */
export function catalogHash(bundle: string): string {
  const h = new Bun.CryptoHasher("sha256")
  h.update(catalogFor(bundle).join(","))
  return `cat-${h.digest("hex").slice(0, 12)}`
}

/** Tools a turn used that the bundle does not contain (a failing signal in 06's tests). */
export function missingTools(bundle: string, usedTools: string[]): string[] {
  const have = new Set(catalogFor(bundle))
  return usedTools.filter((t) => !have.has(t))
}

export interface BundleChoice {
  bundle: string
  via: "jev" | "default" | "fail-open-full"
  reason: string
}

export function chooseBundle(opts: {
  route: string
  jevAnswer?: { choice: string; probabilities: Record<string, number>; confidence: number }
  jevStatus: "ok" | "error" | "absent"
  gate?: number
}): BundleChoice {
  const gate = opts.gate ?? 0.6
  if (opts.jevStatus === "error") {
    return { bundle: "full", via: "fail-open-full", reason: "jev error → full catalog (fail-open)" }
  }
  if (opts.jevStatus === "absent") {
    return { bundle: defaultBundle(opts.route), via: "default", reason: "no jev configured → deterministic default bundle" }
  }
  const a = opts.jevAnswer
  if (!a || !BUNDLES[a.choice]) {
    return { bundle: "full", via: "fail-open-full", reason: "jev gave no usable bundle → full catalog" }
  }
  const p = a.probabilities[a.choice] ?? a.confidence ?? 0
  if (p < gate) {
    return { bundle: "full", via: "fail-open-full", reason: `jev bundle confidence ${p.toFixed(2)} below gate → full catalog` }
  }
  const missing = missingTools(a.choice, REQUIRED[opts.route] ?? [])
  if (missing.length > 0) {
    return { bundle: "full", via: "fail-open-full", reason: `jev bundle ${a.choice} lacks required tools (${missing.join(", ")}) → full catalog` }
  }
  return { bundle: a.choice, via: "jev", reason: `jev picked bundle ${a.choice} (p=${p.toFixed(2)})` }
}
