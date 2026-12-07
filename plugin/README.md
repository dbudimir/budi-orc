# plugin/

OpenCode plugins for budi-orc. OpenCode is used as a **CLI** tool; the
desktop app is not part of this project.

## Pinned OpenCode version

The pinned version lives in [`../tools/opencode-version.txt`](../tools/opencode-version.txt)
(currently **1.19.6**). Install it with:

```sh
npm install opencode-ai@1.19.6
./node_modules/.bin/opencode --version   # must print 1.19.6
```

Upgrades are deliberate: bump the version file, then re-run subtask 00
(the feasibility spike checks) and the fixture suites (03, 04) before
using the new version.

## Plugin API on the pinned version

The pinned release's plugin API (`@opencode-ai/plugin` 1.19.6) is the
function-style API: a plugin is an async function
`(input) => Promise<Hooks>` returning hook handlers such as `event`,
`chat.message`, and `experimental.chat.messages.transform`.

The define-style "V2" API from OpenCode's next-generation docs
(`Plugin.define`, `ctx.session.hook(...)`) is **not present in any
stable release** as of Dec 7, 2026 — it exists only in snapshot/next
builds. Per decision 18 (dual-track), subtask 00 (the spike) runs
FIRST against a pinned *exact* V2 snapshot version — snapshots carry
exact version strings, so the pin is reproducible — starting with the
two riskiest demos (intercept-and-await, ask-user hold). If they pass,
the pinned snapshot becomes the build target; if they fail, the build
proceeds on this stable Hooks API. Either way, plugin logic sits
behind a thin adapter layer so the core never touches OpenCode's API
directly. See `../plans/initial-build/00b-opencode-v2-setup.md` and
decision 18 in `../PLAN.md`.

## hello-world.ts

Subtask 00b's smoke test. Copy it into a project's `.opencode/plugin/`
directory, start a session, and it appends lines to `hello-world.log`
in the project directory: one on plugin load, one on `session.created`.
