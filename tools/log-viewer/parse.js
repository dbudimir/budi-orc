// Parser for the central budi-orc log (plugin/core/store.ts).
// Each entry is `ISO-time [project] message`, and the message may
// contain newlines. Loaded as a classic script (file://) and by bun.

globalThis.BudiLog = (() => {
  function parseLog(text, fileName = "log") {
    text = String(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n")
    const re = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z) \[([^\]]+)\] /gm
    const matches = [...text.matchAll(re)]
    const entries = []
    const push = (ts, project, msg, n) => {
      msg = msg.replace(/\s+$/, "")
      const kind = kindOf(msg)
      entries.push({
        id: `${fileName}:${n}`,
        ts,
        project,
        projectName: projectName(project),
        msg,
        kind,
        file: fileName,
        cost: kind === "cost" ? parseCost(msg) : null,
        jev: kind === "jev" ? parseJev(msg) : null,
        prompt: kind === "prompt" ? parsePrompt(msg) : null,
        route: kind === "route" ? parseRoute(msg) : null,
        continuity: kind === "continuity" ? parseContinuity(msg) : null,
        shadow: kind === "shadow" ? parseShadow(msg) : null,
        loaded: kind === "loaded" ? parseLoaded(msg) : null,
        bundle: kind === "bundle" ? parseBundle(msg) : null,
        visual: kind === "visual" ? parseVisual(msg) : null,
      })
    }
    if (!matches.length) {
      const trimmed = text.trim()
      if (trimmed) push("", "", trimmed, 0)
      return entries
    }
    if (matches[0].index > 0) {
      const pre = text.slice(0, matches[0].index).trim()
      if (pre) push("", "", pre, 0)
    }
    matches.forEach((m, i) => {
      const start = m.index + m[0].length
      const end = i + 1 < matches.length ? matches[i + 1].index : text.length
      push(m[1], m[2], text.slice(start, end), i + 1)
    })
    entries.sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : a.id < b.id ? -1 : 1))
    return entries
  }

  function kindOf(msg) {
    const line = msg.split("\n")[0]
    if (line.startsWith("budi-orc loaded")) return "loaded"
    if (line.startsWith("prompt ")) return "prompt"
    if (line.startsWith("cost line:")) return "cost"
    if (line.startsWith("SHADOW DISAGREEMENT") || line.startsWith("shadow:")) return "shadow"
    if (line.startsWith("route ")) return "route"
    if (line.startsWith("continuity ")) return "continuity"
    if (line.startsWith("jev ")) return "jev"
    if (line.startsWith("visual ")) return "visual"
    if (line.startsWith("bundle ")) return "bundle"
    if (line.startsWith("continuing:")) return "continuing"
    if (line.startsWith("holdAndAsk")) return "timeout"
    if (line.startsWith("orc ") || line.startsWith("tier ") || line.startsWith("command ")) return "command"
    if (line.startsWith("task report")) return "report"
    if (/\bfailed\b|FAILED|refused/i.test(line)) return "error"
    return "other"
  }

  function num(msg, re) {
    const m = msg.match(re)
    return m ? Number(m[1]) : 0
  }

  function parseCost(msg) {
    const model = msg.match(/^cost line: ([^·]+?) ·/)
    return {
      model: model ? model[1].trim() : "model",
      input: num(msg, /\bin (\d+)/),
      output: num(msg, /\bout (\d+)/),
      cacheRead: num(msg, /cache read (\d+)/),
      cacheWrite: num(msg, /cache write (\d+)/),
      usd: num(msg, /\$([0-9.]+)/),
    }
  }

  function parseJev(msg) {
    const costLine = msg.match(/^jev cost \$([0-9.]+)/)
    if (costLine) return { usd: Number(costLine[1]), answers: null, failed: null }
    const failed = msg.match(/^jev FAILED \(([^)]*)\)/)
    if (failed) return { usd: 0, answers: null, failed: failed[1] }
    const answers = msg.match(/^jev answers (\{[\s\S]*\}) cost=([0-9.]+|\?)/)
    if (!answers) return { usd: 0, answers: null, failed: null }
    let parsed = null
    try {
      parsed = JSON.parse(answers[1])
    } catch {
      parsed = null
    }
    return { usd: answers[2] === "?" ? 0 : Number(answers[2]), answers: parsed, failed: null }
  }

  function parsePrompt(msg) {
    if (!msg.startsWith('prompt "')) return msg.slice("prompt ".length)
    let body = msg.slice('prompt "'.length)
    if (body.endsWith('"')) body = body.slice(0, -1)
    return body
  }

  function parseRoute(msg) {
    const line = msg.split("\n")[0]
    let m = line.match(/^route fallback (?:→|->) (.+)$/)
    if (m) return { fallback: true, name: "user-selected", tier: null, model: null, detail: m[1] }
    m = line.match(/^route (\S+) (?:→|->) tier (\S+) (?:→|->) (\S+)$/)
    if (m) return { fallback: false, name: m[1], tier: m[2], model: m[3], detail: null }
    m = line.match(/^route (\S+) (?:—|--) (.+)$/)
    if (m) return { fallback: false, name: m[1], tier: null, model: null, detail: m[2] }
    return { fallback: false, name: line.slice("route ".length), tier: null, model: null, detail: null }
  }

  function parseContinuity(msg) {
    const line = msg.split("\n")[0]
    let m = line.match(/^continuity (continue-same-phase|continue-next-phase|new-task) via (\S+) \((.*)\)\s*$/)
    if (m) return { outcome: m[1], via: m[2], signal: m[3], asked: false, assumed: false, answer: null }
    m = line.match(/^continuity ask answered: (\S+)/)
    if (m) return { outcome: null, via: "asked", signal: line, asked: true, assumed: false, answer: m[1] }
    m = line.match(/^continuity assumed: (\S+)/)
    if (m) return { outcome: null, via: "announced", signal: line, asked: false, assumed: true, answer: m[1] }
    if (line.startsWith("continuity ask:")) return { outcome: null, via: "ask", signal: line, asked: true, assumed: false, answer: null }
    if (line.startsWith("continuity tuning case:")) return { outcome: null, via: "tuning", signal: line, asked: true, assumed: false, answer: null }
    return { outcome: null, via: null, signal: line, asked: false, assumed: false, answer: null }
  }

  function parseShadow(msg) {
    const m = msg.match(/^SHADOW DISAGREEMENT: rule=(\S+) jev=(\S+) p=([0-9.]+)/)
    if (m) return { rule: m[1], jev: m[2], p: Number(m[3]), note: null }
    return { rule: null, jev: null, p: null, note: msg }
  }

  function parseLoaded(msg) {
    const jev = msg.match(/jev=([^;]+)/)
    const sessions = msg.match(/sessions restored: (\d+)/)
    const ask = msg.match(/askMode=([^;]+)/)
    return {
      jev: jev ? jev[1].trim() : null,
      sessions: sessions ? Number(sessions[1]) : null,
      askMode: ask ? ask[1].trim() : null,
    }
  }

  function parseBundle(msg) {
    const m = msg.match(/^bundle (\S+) via (\S+)/)
    return m ? { name: m[1], via: m[2] } : { name: msg.slice("bundle ".length), via: null }
  }

  function parseVisual(msg) {
    let m = msg.match(/^visual decision: (\S+)/)
    if (m) return { value: m[1], how: "decision" }
    m = msg.match(/^visual assumed: (\S+)/)
    if (m) return { value: m[1], how: "assumed" }
    m = msg.match(/^visual (\S+)/)
    if (m) return { value: m[1], how: "choice" }
    return { value: msg, how: "choice" }
  }

  function projectName(project) {
    const parts = String(project).split("/").filter(Boolean)
    return parts[parts.length - 1] || project || "(unknown)"
  }

  function groupTurns(entries) {
    const sorted = [...entries].sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : a.id < b.id ? -1 : 1))
    const byProject = new Map()
    for (const e of sorted) {
      const key = e.project || "(unknown)"
      if (!byProject.has(key)) byProject.set(key, [])
      byProject.get(key).push(e)
    }
    const turns = []
    for (const list of byProject.values()) {
      let current = null
      for (const e of list) {
        const starts = e.kind === "prompt" || e.kind === "loaded" || e.kind === "command" || !current
        if (starts && current) turns.push(current)
        if (starts) {
          current = {
            id: e.id,
            project: e.project,
            projectName: e.projectName,
            start: e.ts,
            kind: e.kind === "prompt" ? "prompt" : "marker",
            prompt: e.prompt,
            loaded: e.loaded,
            entries: [e],
          }
        } else {
          current.entries.push(e)
        }
      }
      if (current) turns.push(current)
    }
    turns.sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : 0))
    return turns
  }

  function summarizeTurn(turn) {
    const costs = turn.entries.filter((e) => e.cost)
    const jevCostLines = turn.entries.filter((e) => e.msg.startsWith("jev cost $") && e.jev)
    const jevAnswerLines = turn.entries.filter((e) => e.jev && e.jev.answers)
    const add = (xs, f) => xs.reduce((s, e) => s + f(e), 0)
    const routeEntry = [...turn.entries].reverse().find((e) => e.route && !e.route.fallback) || [...turn.entries].reverse().find((e) => e.route)
    const cont = [...turn.entries].reverse().find((e) => e.continuity && e.continuity.outcome)
    const bundle = [...turn.entries].reverse().find((e) => e.bundle)
    const visual = [...turn.entries].reverse().find((e) => e.visual && e.visual.how === "decision") || [...turn.entries].reverse().find((e) => e.visual)
    const jev = jevAnswerLines.length ? jevAnswerLines[jevAnswerLines.length - 1].jev : null
    return {
      steps: costs.length,
      modelUsd: add(costs, (e) => e.cost.usd),
      input: add(costs, (e) => e.cost.input),
      output: add(costs, (e) => e.cost.output),
      cacheRead: add(costs, (e) => e.cost.cacheRead),
      cacheWrite: add(costs, (e) => e.cost.cacheWrite),
      jevUsd: jevCostLines.length ? add(jevCostLines, (e) => e.jev.usd) : add(jevAnswerLines, (e) => e.jev.usd),
      route: routeEntry ? routeEntry.route : null,
      continuity: cont ? cont.continuity : null,
      bundle: bundle ? bundle.bundle : null,
      visual: visual ? visual.visual : null,
      jev,
      shadow: turn.entries.some((e) => e.kind === "shadow"),
      timeout: turn.entries.some((e) => e.kind === "timeout"),
      error: turn.entries.some((e) => e.kind === "error"),
      report: turn.entries.some((e) => e.kind === "report"),
    }
  }

  function collectStats(entries) {
    const costs = entries.filter((e) => e.cost)
    const jevCostLines = entries.filter((e) => e.msg.startsWith("jev cost $") && e.jev)
    const jevAnswerLines = entries.filter((e) => e.jev && e.jev.answers)
    const add = (xs, f) => xs.reduce((s, e) => s + f(e), 0)
    const byProject = new Map()
    for (const e of entries) {
      const key = e.project || "(unknown)"
      if (!byProject.has(key)) byProject.set(key, { project: key, projectName: e.projectName || key, entries: 0, prompts: 0, modelUsd: 0 })
      const row = byProject.get(key)
      row.entries++
      if (e.kind === "prompt") row.prompts++
      if (e.cost) row.modelUsd += e.cost.usd
    }
    return {
      entries: entries.length,
      prompts: entries.filter((e) => e.kind === "prompt").length,
      disagreements: entries.filter((e) => e.kind === "shadow").length,
      timeouts: entries.filter((e) => e.kind === "timeout").length,
      loads: entries.filter((e) => e.kind === "loaded").length,
      errors: entries.filter((e) => e.kind === "error").length,
      steps: costs.length,
      modelUsd: add(costs, (e) => e.cost.usd),
      jevUsd: jevCostLines.length ? add(jevCostLines, (e) => e.jev.usd) : add(jevAnswerLines, (e) => e.jev.usd),
      input: add(costs, (e) => e.cost.input),
      output: add(costs, (e) => e.cost.output),
      cacheRead: add(costs, (e) => e.cost.cacheRead),
      cacheWrite: add(costs, (e) => e.cost.cacheWrite),
      projects: [...byProject.values()].sort((a, b) => b.modelUsd - a.modelUsd || b.prompts - a.prompts),
    }
  }

  return { parseLog, groupTurns, summarizeTurn, collectStats }
})()
