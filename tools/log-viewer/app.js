const { parseLog, groupTurns, summarizeTurn, collectStats } = globalThis.BudiLog

const KIND_LABEL = {
  loaded: "load",
  prompt: "prompt",
  cost: "cost",
  route: "route",
  continuity: "continuity",
  jev: "jev",
  shadow: "shadow",
  visual: "visual",
  bundle: "bundle",
  continuing: "continue",
  timeout: "timeout",
  command: "command",
  report: "report",
  error: "error",
  other: "other",
}

const OUTCOME = {
  "continue-same-phase": "continue",
  "continue-next-phase": "next phase",
  "new-task": "new task",
}

const state = {
  source: "",
  dir: "",
  canLive: false,
  files: [],
  fileObjs: [],
  entries: [],
  view: viewFromHash(),
  q: "",
  projects: new Set(),
  hiddenKinds: new Set(["cost"]),
  flag: "",
  open: new Set(),
  openLines: new Set(),
}

const els = {
  source: document.getElementById("source"),
  aside: document.getElementById("aside"),
  main: document.getElementById("main"),
  q: document.getElementById("q"),
  file: document.getElementById("file"),
  drop: document.getElementById("drop"),
}

function viewFromHash() {
  const h = location.hash.replace("#", "")
  return h === "overview" || h === "lines" || h === "turns" ? h : "turns"
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
}

function money(n) {
  if (!Number.isFinite(n) || n === 0) return "$0"
  if (n >= 1) return "$" + n.toFixed(2)
  if (n >= 0.01) return "$" + n.toFixed(4)
  return "$" + n.toFixed(6)
}

function compact(n) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M"
  if (n >= 10_000) return Math.round(n / 1000) + "k"
  if (n >= 1000) return (n / 1000).toFixed(1) + "k"
  return String(n)
}

function clock(ts) {
  if (!ts) return ""
  return new Date(ts).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" })
}

function dayLabel(ts) {
  if (!ts) return ""
  return new Date(ts).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })
}

function oneLine(s) {
  return String(s ?? "").replace(/\s+/g, " ").trim()
}

function domId(id) {
  return "t-" + encodeURIComponent(id)
}

function projectFiltered() {
  if (!state.projects.size) return state.entries
  return state.entries.filter((e) => state.projects.has(e.project))
}

function matchesQuery(text) {
  if (!state.q) return true
  return text.toLowerCase().includes(state.q.trim().toLowerCase())
}

function visibleTurns() {
  const turns = groupTurns(projectFiltered())
  return turns.filter((turn) => {
    const summary = summarizeTurn(turn)
    if (state.flag === "shadow" && !summary.shadow) return false
    if (state.flag === "timeout" && !summary.timeout) return false
    if (state.flag === "error" && !summary.error) return false
    if (state.flag === "capture" && summary.visual?.value !== "capture") return false
    if (!state.q) return true
    if (matchesQuery(turn.prompt || "")) return true
    return turn.entries.some((e) => matchesQuery(e.msg))
  })
}

function visibleLines() {
  return projectFiltered().filter((e) => {
    if (state.hiddenKinds.has(e.kind)) return false
    return matchesQuery(e.msg) || matchesQuery(e.projectName)
  }).slice().reverse()
}

function applyFiles() {
  const all = []
  for (const f of state.files) all.push(...parseLog(f.text, f.name))
  all.sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : a.id < b.id ? -1 : 1))
  state.entries = all
  if (state.open.size === 0) {
    const first = groupTurns(all).find((t) => t.kind === "prompt")
    if (first) state.open.add(first.id)
  }
  render()
}

function ingest(files, source) {
  state.files = files
  state.source = source
  applyFiles()
}

async function loadLive() {
  const res = await fetch("/api/logs", { cache: "no-store" })
  if (!res.ok) throw new Error(String(res.status))
  const data = await res.json()
  state.dir = data.dir || ""
  state.canLive = true
  state.fileObjs = []
  ingest(data.files || [], "live")
}

async function readChosen(list) {
  const objs = [...list]
  const files = await Promise.all(objs.map(async (f) => ({ name: f.name, text: await f.text() })))
  state.fileObjs = objs
  ingest(files, "files")
}

function routeShort(route) {
  if (!route) return ""
  if (route.tier && route.model) return `${route.name} → ${route.tier} → ${route.model.split("/").pop()}`
  if (route.fallback) return "fallback · user-selected"
  return route.name
}

function contShort(c) {
  if (!c?.outcome) return ""
  const name = OUTCOME[c.outcome] || c.outcome
  return c.via ? `${name} · ${c.via}` : name
}

function loadedTitle(loaded) {
  if (!loaded) return "Plugin loaded"
  const jev = loaded.jev?.startsWith("live") ? "jev live" : loaded.jev?.includes("not") ? "jev off" : loaded.jev || "loaded"
  const sessions = loaded.sessions == null ? "" : ` · ${loaded.sessions} sessions`
  const ask = loaded.askMode ? ` · ask ${loaded.askMode}` : ""
  return `Reloaded · ${jev}${sessions}${ask}`
}

function turnTitle(turn) {
  if (turn.kind === "prompt") return oneLine(turn.prompt) || "(empty prompt)"
  if (turn.loaded) return loadedTitle(turn.loaded)
  const cmd = turn.entries.find((e) => e.kind === "command")
  if (cmd) return oneLine(cmd.msg)
  return "Earlier lines"
}

function turnClass(turn, summary) {
  const bits = ["turn"]
  if (turn.kind !== "prompt") bits.push("marker")
  if (summary.shadow) bits.push("shadow")
  else if (summary.route) bits.push(summary.route.name)
  if (state.open.has(turn.id)) bits.push("open")
  return bits.join(" ")
}

function chips(summary) {
  const bits = []
  if (summary.shadow) bits.push('<span class="chip">disagreement</span>')
  if (summary.timeout) bits.push('<span class="chip">timeout</span>')
  if (summary.error) bits.push('<span class="chip">error</span>')
  if (summary.visual?.value === "capture") bits.push('<span class="chip quiet">capture</span>')
  if (summary.report) bits.push('<span class="chip quiet">report</span>')
  return bits.length ? `<div class="chips">${bits.join("")}</div>` : ""
}

function metaLine(summary) {
  const parts = []
  if (summary.shadow && summary.jev?.answers?.route && summary.route) {
    const p = summary.jev.answers.route.confidence
    const conf = typeof p === "number" ? ` ${p.toFixed(2)}` : ""
    parts.push(`rule ${summary.route.name} · jev ${summary.jev.answers.route.choice}${conf}`)
  } else if (summary.route) {
    parts.push(routeShort(summary.route))
  }
  const cont = contShort(summary.continuity)
  if (cont) parts.push(cont)
  if (summary.bundle) parts.push(`bundle ${summary.bundle.name}`)
  if (summary.steps) parts.push(`${summary.steps} ${summary.steps === 1 ? "step" : "steps"}`)
  if (summary.modelUsd) parts.push(money(summary.modelUsd))
  if (summary.jevUsd) parts.push(`jev ${money(summary.jevUsd)}`)
  return parts.join(" · ")
}

function formatAnswers(answers) {
  const items = ["route", "continuity", "visual", "bundle"].flatMap((key) => {
    const q = answers[key]
    if (!q || !q.choice) return []
    const conf = typeof q.confidence === "number" ? ` ${q.confidence.toFixed(2)}` : ""
    const probs = q.probabilities
      ? Object.entries(q.probabilities).map(([k, v]) => `${k} ${Number(v).toFixed(2)}`).join(" · ")
      : ""
    return [`<li title="${esc(probs)}"><span class="dim">${esc(key)}</span> <b>${esc(q.choice)}</b><span class="dim">${esc(conf)}</span></li>`]
  })
  return items.length ? `<ul class="jev">${items.join("")}</ul>` : ""
}

function costTable(entries) {
  const rows = entries.filter((e) => e.cost)
  if (!rows.length) return ""
  const total = rows.reduce(
    (s, e) => ({
      input: s.input + e.cost.input,
      output: s.output + e.cost.output,
      cacheRead: s.cacheRead + e.cost.cacheRead,
      cacheWrite: s.cacheWrite + e.cost.cacheWrite,
      usd: s.usd + e.cost.usd,
    }),
    { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0 },
  )
  const body = rows
    .map(
      (e) => `<tr>
        <td class="when">${esc(clock(e.ts))}</td>
        <td>${compact(e.cost.input)}</td>
        <td>${compact(e.cost.output)}</td>
        <td>${compact(e.cost.cacheRead)}</td>
        <td>${compact(e.cost.cacheWrite)}</td>
        <td>${money(e.cost.usd)}</td>
      </tr>`,
    )
    .join("")
  return `<table class="cost-table">
    <thead><tr><th class="when">step</th><th>in</th><th>out</th><th>cache read</th><th>cache write</th><th>$</th></tr></thead>
    <tbody>${body}</tbody>
    <tfoot><tr><td class="when">${rows.length}</td><td>${compact(total.input)}</td><td>${compact(total.output)}</td><td>${compact(total.cacheRead)}</td><td>${compact(total.cacheWrite)}</td><td>${money(total.usd)}</td></tr></tfoot>
  </table>`
}

function lineRow(e, cls) {
  let body
  if (e.kind === "jev" && e.jev?.answers) body = formatAnswers(e.jev.answers)
  else body = `<p class="msg">${esc(e.msg)}</p>`
  const open = state.openLines.has(e.id) ? " open" : ""
  return `<div class="${cls}${open}" data-line="${esc(e.id)}">
    <span class="when">${esc(clock(e.ts))}</span>
    <span class="kind ${esc(e.kind)}">${esc(KIND_LABEL[e.kind] || e.kind)}</span>
    ${body}
  </div>`
}

function turnBody(turn) {
  const hasAnswers = turn.entries.some((e) => e.jev?.answers)
  const rows = turn.entries.filter((e) => {
    if (e.kind === "cost" || e.kind === "prompt") return false
    if (e.kind === "command" && e === turn.entries[0]) return false
    if (hasAnswers && e.msg.startsWith("jev cost $")) return false
    return true
  })
  return `<div class="turn-body">${rows.map((e) => lineRow(e, "line")).join("")}${costTable(turn.entries)}</div>`
}

function renderTurns(turns) {
  if (!turns.length) {
    return `<p class="result-count">No turns match.</p>`
  }
  let html = `<p class="result-count">${turns.length} ${turns.length === 1 ? "turn" : "turns"}</p>`
  let lastDay = ""
  for (const turn of turns) {
    const day = dayLabel(turn.start)
    if (day && day !== lastDay) {
      html += `<h2 class="day">${esc(day)}</h2>`
      lastDay = day
    }
    const summary = summarizeTurn(turn)
    const open = state.open.has(turn.id)
    const title = esc(turnTitle(turn))
    const meta = metaLine(summary)
    html += `<article class="${turnClass(turn, summary)}" id="${domId(turn.id)}">
      <div class="turn-head" role="button" tabindex="0" data-toggle="${esc(turn.id)}" aria-expanded="${open}">
        <div><span class="when">${esc(clock(turn.start))}</span><span class="who" title="${esc(turn.project)}">${esc(turn.projectName)}</span></div>
        <p class="title">${title}</p>
        ${meta ? `<p class="meta">${esc(meta)}</p>` : ""}
        ${chips(summary)}
      </div>
      ${open ? turnBody(turn) : ""}
    </article>`
  }
  return html
}

function renderLines(lines, hiddenCost) {
  const hidden = hiddenCost ? ` · cost lines hidden` : ""
  if (!lines.length) return `<p class="result-count">No lines match${hidden}.</p>`
  const shown = lines.slice(0, 400)
  const more = lines.length > shown.length ? ` · showing ${shown.length} of ${lines.length}` : ""
  return `<p class="result-count">${lines.length} lines${hidden}${more}</p><div class="lines">${shown.map((e) => lineRow(e, "line")).join("")}</div>`
}

function hourly(entries) {
  const map = new Map()
  for (const e of entries) {
    if (!e.ts) continue
    const d = new Date(e.ts)
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}`
    if (!map.has(key)) map.set(key, { t: new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()), usd: 0, prompts: 0 })
    const row = map.get(key)
    if (e.cost) row.usd += e.cost.usd
    if (e.kind === "prompt") row.prompts++
  }
  return [...map.values()].sort((a, b) => a.t - b.t)
}

function renderOverview(entries) {
  const stats = collectStats(entries)
  const hours = hourly(entries)
  const max = Math.max(...hours.map((h) => h.usd), 0)
  const scalePrompts = max === 0
  const maxP = Math.max(...hours.map((h) => h.prompts), 1)
  const bars = hours
    .map((h) => {
      const pct = scalePrompts ? (h.prompts / maxP) * 100 : max ? (h.usd / max) * 100 : 0
      const label = h.t.toLocaleTimeString(undefined, { hour: "numeric" })
      return `<div class="hour" title="${esc(money(h.usd))} · ${h.prompts} prompts"><div class="bar" style="height:${Math.max(pct, 2)}%"></div><span>${esc(label)}</span></div>`
    })
    .join("")
  const turns = groupTurns(entries)
  const notes = []
  for (const turn of turns) {
    for (const e of turn.entries) {
      if (e.kind === "shadow" || e.kind === "timeout" || e.kind === "error") notes.push({ turn, entry: e })
    }
  }
  notes.sort((a, b) => (a.entry.ts < b.entry.ts ? 1 : -1))
  const noteHtml = notes
    .slice(0, 12)
    .map(({ turn, entry }) => {
      const about = turn.prompt ? oneLine(turn.prompt) : turnTitle(turn)
      return `<button type="button" class="notable" data-goto="${esc(turn.id)}">
        <span class="when">${esc(clock(entry.ts))}</span>
        <span class="kind ${esc(entry.kind)}">${esc(KIND_LABEL[entry.kind] || entry.kind)}</span>
        <span class="msg">${esc(oneLine(entry.kind === "shadow" && entry.shadow?.rule ? `rule ${entry.shadow.rule} · jev ${entry.shadow.jev}` : about))}</span>
      </button>`
    })
    .join("")
  return `<p class="kicker">Model spend</p><h2 class="section-title">${money(stats.modelUsd)}</h2>
    <div class="tokenrow">
      <div><span>in</span>${compact(stats.input)}</div>
      <div><span>out</span>${compact(stats.output)}</div>
      <div><span>cache read</span>${compact(stats.cacheRead)}</div>
      <div><span>cache write</span>${compact(stats.cacheWrite)}</div>
      <div><span>jev</span>${money(stats.jevUsd)}</div>
      <div><span>steps</span>${stats.steps}</div>
    </div>
    ${bars ? `<p class="kicker">Spend by hour</p><div class="hours">${bars}</div>` : ""}
    ${noteHtml ? `<p class="kicker">Timeouts, disagreements, errors</p>${noteHtml}` : `<p class="dim">No timeouts, disagreements, or errors in this view.</p>`}`
}

function renderMain() {
  const y = window.scrollY
  const focusId = document.activeElement?.dataset?.toggle || document.activeElement?.dataset?.line
  const entries = projectFiltered()
  if (!state.entries.length) els.main.innerHTML = emptyState()
  else if (state.view === "overview") els.main.innerHTML = renderOverview(entries)
  else if (state.view === "lines") els.main.innerHTML = renderLines(visibleLines(), state.hiddenKinds.has("cost"))
  else els.main.innerHTML = renderTurns(visibleTurns())
  window.scrollTo(0, y)
  if (focusId) document.querySelector(`[data-toggle="${CSS.escape(focusId)}"], [data-line="${CSS.escape(focusId)}"]`)?.focus()
}

function emptyState() {
  const where = state.dir ? esc(state.dir) : "~/.local/share/budi-orc"
  if (state.source === "live") {
    return `<div class="empty"><h2>No log files yet.</h2><p>The viewer is watching <span class="code">${where}</span>. A file named budi-orc-YYYY-MM.log appears after the plugin handles a prompt. Reload once it does.</p></div>`
  }
  return `<div class="empty">
    <h2>Read the local log.</h2>
    <p>Monthly logs live in one folder, one file for every project. This page can load them two ways.</p>
    <code class="code">node tools/log-viewer/serve.mjs</code>
    <p>That serves this page on localhost and reads <span class="code">${where}</span>. Or drop <span class="code">budi-orc-YYYY-MM.log</span> here — several months at once is fine. Nothing is uploaded.</p>
  </div>`
}

function renderAside() {
  if (!state.entries.length) {
    els.aside.innerHTML = ""
    return
  }
  const stats = collectStats(projectFiltered())
  const projects = collectStats(state.entries).projects
  const projectPills = projects
    .map((p) => {
      const on = state.projects.size === 0 || state.projects.has(p.project)
      return `<button type="button" class="pill${on && state.projects.size ? " on" : ""}" data-project="${esc(p.project)}" title="${esc(p.project)}">${esc(p.projectName)} · ${p.prompts}</button>`
    })
    .join("")
  const flag = (id, label, n) =>
    `<button type="button" class="stat${state.flag === id ? " on" : ""}" data-flag="${id}" ${n ? "" : "disabled"}><span class="num">${n}</span><span>${label}</span></button>`
  let filters = ""
  if (state.view === "lines") {
    const kinds = [...new Set(state.entries.map((e) => e.kind))]
    filters = `<p class="kicker">Lines</p><div class="pillrow">${kinds
      .map((k) => `<button type="button" class="pill${state.hiddenKinds.has(k) ? "" : " on"}" data-kind="${esc(k)}">${esc(KIND_LABEL[k] || k)}</button>`)
      .join("")}</div>`
  } else {
    filters = `<p class="kicker">Only</p><div class="pillrow">
      ${["shadow", "timeout", "error", "capture"]
        .map((id) => `<button type="button" class="pill${state.flag === id ? " on" : ""}" data-flag="${id}">${id === "shadow" ? "disagreement" : id}</button>`)
        .join("")}
    </div>`
  }
  const back = state.source === "files" && state.canLive ? `<p class="kicker">Source</p><button type="button" class="ghost" id="back-live">Back to live log</button>` : ""
  els.aside.innerHTML = `<div class="statgrid">
      <div class="stat"><span class="num">${money(stats.modelUsd)}</span><span>model</span></div>
      <div class="stat"><span class="num">${money(stats.jevUsd)}</span><span>jev</span></div>
      ${flag("prompt", "prompts", stats.prompts)}
      <div class="stat"><span class="num">${stats.steps}</span><span>steps</span></div>
      ${flag("shadow", "disagreements", stats.disagreements)}
      ${flag("timeout", "timeouts", stats.timeouts)}
    </div>
    <p class="kicker">Projects</p>
    <div class="pillrow">${projectPills}</div>
    ${filters}
    ${back}`
}

function renderChrome() {
  const stats = state.entries.length ? collectStats(projectFiltered()) : null
  document.title = stats ? `budi-orc log · ${money(stats.modelUsd)}` : "budi-orc log"
  if (!stats) {
    els.source.textContent = state.dir || "Drop a budi-orc-YYYY-MM.log file, or run the viewer server."
  } else if (state.source === "live") {
    els.source.textContent = `${stats.entries} lines · ${stats.prompts} prompts · ${state.dir}`
  } else {
    els.source.textContent = `${stats.entries} lines · ${state.files.map((f) => f.name).join(", ")}`
  }
  for (const b of document.querySelectorAll("[data-view]")) {
    b.setAttribute("aria-selected", b.dataset.view === state.view ? "true" : "false")
  }
}

function render() {
  const y = window.scrollY
  renderChrome()
  renderAside()
  renderMain()
  window.scrollTo(0, y)
}

function toggleProject(project) {
  const all = collectStats(state.entries).projects.map((p) => p.project)
  if (state.projects.size === 0) state.projects = new Set([project])
  else if (state.projects.has(project)) {
    state.projects.delete(project)
  } else {
    state.projects.add(project)
    if (state.projects.size === all.length) state.projects.clear()
  }
  render()
}

function show(view) {
  state.view = view
  if (location.hash !== "#" + view) history.replaceState(null, "", "#" + view)
  render()
}

function toggleFlag(flag) {
  if (flag === "prompt") state.flag = ""
  else state.flag = state.flag === flag ? "" : flag
  show("turns")
}

document.body.addEventListener("click", (e) => {
  const view = e.target.closest("[data-view]")
  if (view) {
    location.hash = view.dataset.view
    return
  }
  const project = e.target.closest("[data-project]")
  if (project) {
    toggleProject(project.dataset.project)
    return
  }
  const flag = e.target.closest("[data-flag]")
  if (flag) {
    toggleFlag(flag.dataset.flag)
    return
  }
  const kind = e.target.closest("[data-kind]")
  if (kind) {
    const k = kind.dataset.kind
    if (state.hiddenKinds.has(k)) state.hiddenKinds.delete(k)
    else state.hiddenKinds.add(k)
    render()
    return
  }
  const goto = e.target.closest("[data-goto]")
  if (goto) {
    state.open.add(goto.dataset.goto)
    show("turns")
    document.getElementById(domId(goto.dataset.goto))?.scrollIntoView({ block: "center" })
    return
  }
  if (e.target.closest("#back-live")) {
    loadLive().catch(() => render())
    return
  }
  const line = e.target.closest("[data-line]")
  if (line && e.target.closest(".lines")) {
    const id = line.dataset.line
    if (state.openLines.has(id)) state.openLines.delete(id)
    else state.openLines.add(id)
    renderMain()
    return
  }
  const toggle = e.target.closest("[data-toggle]")
  if (toggle) {
    const id = toggle.dataset.toggle
    if (state.open.has(id)) state.open.delete(id)
    else state.open.add(id)
    renderMain()
  }
})

document.body.addEventListener("keydown", (e) => {
  const toggle = e.target.closest("[data-toggle]")
  if (toggle && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault()
    toggle.click()
  }
  if (e.key === "/" && document.activeElement !== els.q) {
    e.preventDefault()
    els.q.focus()
  }
  if (e.key === "Escape" && document.activeElement === els.q) {
    els.q.value = ""
    state.q = ""
    els.q.blur()
    renderMain()
  }
})

els.q.addEventListener("input", () => {
  state.q = els.q.value
  if (state.q && state.view === "overview") {
    location.hash = "turns"
    return
  }
  renderMain()
})

document.getElementById("reload").addEventListener("click", async () => {
  if (state.source === "files" && state.fileObjs.length) {
    await readChosen(state.fileObjs)
    return
  }
  try {
    await loadLive()
  } catch {
    render()
  }
})

document.getElementById("open-files").addEventListener("click", () => els.file.click())
els.file.addEventListener("change", () => {
  if (els.file.files?.length) readChosen(els.file.files)
})

let dragDepth = 0
document.addEventListener("dragenter", (e) => {
  if (![...e.dataTransfer.types].includes("Files")) return
  dragDepth++
  els.drop.hidden = false
})
document.addEventListener("dragleave", () => {
  dragDepth = Math.max(0, dragDepth - 1)
  if (!dragDepth) els.drop.hidden = true
})
document.addEventListener("dragover", (e) => e.preventDefault())
document.addEventListener("drop", (e) => {
  e.preventDefault()
  dragDepth = 0
  els.drop.hidden = true
  const files = [...e.dataTransfer.files].filter((f) => f.name.endsWith(".log") || f.type.startsWith("text") || !f.type)
  if (files.length) readChosen(files)
})

window.addEventListener("hashchange", () => {
  const next = viewFromHash()
  if (next === state.view) return
  state.view = next
  render()
})

if (window.__LOGS__) {
  state.dir = window.__LOGS__.dir || ""
  state.canLive = true
  ingest(window.__LOGS__.files || [], "live")
} else {
  loadLive().catch(() => render())
}
