// Visual capture sidecar (subtask 09). Playwright does not run
// natively in Bun, so capture runs as a spawned Node process.
//
// Usage: node capture.mjs <url> <outDir> [--video]
// Writes <outDir>/capture.png and, with --video, <outDir>/capture.webm.
// Requires the `playwright-core` package and a Chromium build
// (PLAYWRIGHT_CHROMIUM_PATH or the default Playwright cache).
import { chromium } from "playwright-core"
import { mkdirSync } from "node:fs"

const [url, outDir, ...rest] = process.argv.slice(2)
if (!url || !outDir) {
  console.error("usage: node capture.mjs <url> <outDir> [--video]")
  process.exit(2)
}
const video = rest.includes("--video")
mkdirSync(outDir, { recursive: true })

const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_PATH ??
  `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`

const browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] })
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  ...(video ? { recordVideo: { dir: outDir, size: { width: 1280, height: 800 } } } : {}),
})
const page = await context.newPage()
await page.goto(url, { waitUntil: "networkidle", timeout: 30000 })
await page.screenshot({ path: `${outDir}/capture.png`, fullPage: true })
await context.close() // flushes the video file
await browser.close()
let videoPath
if (video) {
  // Playwright names the recording page@<hash>.webm; normalize it.
  const { readdirSync, renameSync } = await import("node:fs")
  const found = readdirSync(outDir).find((f) => f.endsWith(".webm"))
  if (found) {
    renameSync(`${outDir}/${found}`, `${outDir}/capture.webm`)
    videoPath = `${outDir}/capture.webm`
  }
}
console.log(JSON.stringify({ ok: true, screenshot: `${outDir}/capture.png`, video: videoPath }))
