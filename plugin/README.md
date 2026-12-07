# plugin/

OpenCode plugins for budi-orc. OpenCode is used as a **CLI** tool; the
desktop app is not part of this project.

## Pinned OpenCode versions

Two package lines exist. The **V2 line** (the build target, pending
the subtask-00 spike) is pinned in
[`../tools/opencode-v2-version.txt`](../tools/opencode-v2-version.txt)
(currently **2.4.5**):

```sh
npm install @opencode/cli@2.4.5 @opencode/plugin@2.4.5
```

The **1.x fallback baseline** is pinned in
[`../tools/opencode-version.txt`](../tools/opencode-version.txt)
(currently **1.19.6**):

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

The define-style "V2" API (`Plugin.define`, `ctx.session.hook(...)`)
shipped as the separate `@opencode/cli` / `@opencode/plugin` 2.x line
(2.0.0, Sep 11, 2026; pinned here at 2.4.5 — decision 19). Per
decisions 18–19, subtask 00 (the spike) runs FIRST against pinned
2.4.5, starting with the two riskiest demos (intercept-and-await,
ask-user hold). If they pass, 2.4.5 is the build target; if they fail,
the build proceeds on this stable 1.x Hooks API. Either way, plugin
logic sits behind the host-neutral adapter (see subtask 03) so the
core never touches any host's API directly. See
`../plans/initial-build/00b-opencode-v2-setup.md` and decisions 18–19
in `../PLAN.md`.

## hello-world.ts

Subtask 00b's smoke test. Copy it into a project's `.opencode/plugin/`
directory, start a session, and it appends lines to `hello-world.log`
in the project directory: one on plugin load, one on `session.created`.
