#!/usr/bin/env node
// Local log viewer. Binds to 127.0.0.1 only and reads the central
// log directory (BUDI_ORC_HOME, else ~/.local/share/budi-orc).
//
//   node tools/log-viewer/serve.mjs
//   node tools/log-viewer/serve.mjs --no-open --port=4737

import { createServer } from "node:http"
import { spawn } from "node:child_process"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))

function dataDir() {
  return process.env.BUDI_ORC_HOME ?? join(process.env.HOME ?? "~", ".local", "share", "budi-orc")
}

function readLogs() {
  const dir = dataDir()
  if (!existsSync(dir)) return { dir, files: [] }
  const names = readdirSync(dir).filter((f) => /^budi-orc-\d{4}-\d{2}\.log$/.test(f)).sort()
  const files = names.map((name) => {
    const path = join(dir, name)
    return { name, bytes: statSync(path).size, text: readFileSync(path, "utf8") }
  })
  return { dir, files }
}

const args = process.argv.slice(2)
const noOpen = args.includes("--no-open")
const portFlag = args.find((a) => a.startsWith("--port="))
const port = Number(portFlag ? portFlag.slice("--port=".length) : process.env.PORT ?? 4737)
if (!Number.isFinite(port) || port <= 0) {
  console.error(`bad port: ${portFlag ?? process.env.PORT}`)
  process.exit(1)
}

const types = {
  "/parse.js": "text/javascript; charset=utf-8",
  "/app.js": "text/javascript; charset=utf-8",
}

function page() {
  const html = readFileSync(join(here, "index.html"), "utf8")
  const payload = JSON.stringify(readLogs())
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029")
  return html.replace("<!--LOGS-->", `<script>window.__LOGS__=${payload}</script>`)
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1")
  if (url.pathname === "/api/logs") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" })
    res.end(JSON.stringify(readLogs()))
    return
  }
  if (url.pathname === "/" || url.pathname === "/index.html") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" })
    res.end(page())
    return
  }
  const type = types[url.pathname]
  if (!type) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" })
    res.end("not found")
    return
  }
  res.writeHead(200, { "content-type": type, "cache-control": "no-store" })
  res.end(readFileSync(join(here, url.pathname.slice(1))))
})

server.on("error", (e) => {
  console.error(`could not listen on 127.0.0.1:${port} (${e.message})`)
  process.exit(1)
})

server.listen(port, "127.0.0.1", () => {
  const logs = readLogs()
  const url = `http://127.0.0.1:${port}/`
  console.log("budi-orc log viewer")
  console.log(`  ${url}`)
  console.log(`  ${logs.dir}`)
  if (!logs.files.length) console.log("  no budi-orc-YYYY-MM.log files yet")
  for (const f of logs.files) console.log(`  ${f.name}  ${(f.bytes / 1024).toFixed(1)} KB`)
  if (!noOpen && process.platform === "darwin") spawn("open", [url], { stdio: "ignore", detached: true }).unref()
})
