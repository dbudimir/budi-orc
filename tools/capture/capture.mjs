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

// Browser resolution order: explicit env override → the newest
// Playwright-managed Chromium in the cache → a system browser
// (macOS Chrome/Chromium apps, Linux chromium/google-chrome) →
// playwright-core's own default. A missing browser is reported with
// the remedy, not a stack trace.
import { existsSync, readdirSync } from "node:fs"

function findBrowser() {
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) return process.env.PLAYWRIGHT_CHROMIUM_PATH
  const cache = `${process.env.HOME}/.cache/ms-playwright`
  if (existsSync(cache)) {
    const builds = readdirSync(cache)
      .filter((d) => d.startsWith("chromium"))
      .sort()
      .reverse()
    for (const build of builds) {
      for (const sub of [`${build}/chrome-headless-shell-linux64/chrome-headless-shell`, `${build}/chrome-linux/chrome`, `${build}/chrome-mac/Chromium.app/Contents/MacOS/Chromium`]) {
        const p = `${cache}/${sub}`
        if (existsSync(p)) return p
      }
    }
  }
  const system = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ]
  return system.find((p) => existsSync(p))
}

const executablePath = findBrowser()
let browser
try {
  browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] })
} catch (e) {
  console.error(
    "capture: no usable Chromium found. Install one with `npx playwright-core install chromium`, " +
      "install Google Chrome, or set PLAYWRIGHT_CHROMIUM_PATH to a Chrome/Chromium binary.",
  )
  process.exit(1)
}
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
