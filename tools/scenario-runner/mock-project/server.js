// Tiny static server for local development: node server.js (port 7700).
import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import { extname, join } from "node:path"

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" }
const root = new URL(".", import.meta.url).pathname

createServer(async (req, res) => {
  const path = req.url === "/" ? "/index.html" : req.url
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "text/plain" })
    res.end(body)
  } catch {
    res.writeHead(404).end("not found")
  }
}).listen(7700, () => console.log("storefront at http://localhost:7700/"))
