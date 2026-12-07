// hello-world.ts — subtask 00b smoke-test plugin.
//
// Written against the plugin API that the pinned OpenCode release
// (see ../tools/opencode-version.txt) actually ships: a plugin is an
// async function returning a Hooks object. It registers one hook — the
// `event` hook — and appends a line to hello-world.log in the project
// directory when a session is created.
//
// No imports: OpenCode loads project plugins directly, and this file
// must load with zero installed dependencies.

import { appendFileSync } from "node:fs"
import { join } from "node:path"

export const HelloWorld = async (input) => {
  const logPath = join(input.directory, "hello-world.log")
  const log = (line) => {
    try {
      appendFileSync(logPath, `${new Date().toISOString()} ${line}\n`)
    } catch {
      // Logging must never break a session.
    }
  }

  log(`plugin loaded (project: ${input.directory})`)

  return {
    event: async ({ event }) => {
      if (event.type === "session.created") {
        log(`session created: ${event.properties?.info?.id ?? "unknown id"}`)
      }
    },
  }
}

export default HelloWorld
