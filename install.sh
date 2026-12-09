#!/usr/bin/env bash
# budi-orc plugin installer (OpenCode V2).
#
#   ./install.sh                  install for all projects (global shim)
#   ./install.sh --project <dir>  install into one project only
#   ./install.sh --with-capture   also install the visual-capture deps
#   ./install.sh --check          verify an existing install, change nothing
#
# The plugin itself stays in this clone; the installer writes a
# one-line shim that re-exports it, so `git pull` in the clone is the
# whole upgrade path and /orc tier picks keep writing to this clone's
# config/models.json.
#
# Re-running is safe: an identical shim is left untouched, and a
# changed one is backed up OUTSIDE the plugins directory (under
# ~/.local/share/budi-orc/installer-backups/) so the loader never
# sees backup files. Note the shim embeds this clone's absolute
# path — a project shim is machine-local; do not commit it to a
# shared repo.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PINNED_VERSION="$(cat "${SCRIPT_DIR}/tools/opencode-v2-version.txt" 2>/dev/null || echo "2.4.5")"
MODE="global"
PROJECT_DIR=""
WITH_CAPTURE=0
CHECK=0

while [ $# -gt 0 ]; do
  case "$1" in
    --project) MODE="project"; PROJECT_DIR="${2:?--project needs a directory}"; shift 2 ;;
    --with-capture) WITH_CAPTURE=1; shift ;;
    --check) CHECK=1; shift ;;
    -h|--help) grep '^#' "$0" | head -22; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

if [ "${MODE}" = "project" ]; then
  PLUGIN_DIR="${PROJECT_DIR}/.opencode/plugins"
else
  PLUGIN_DIR="${HOME}/.config/opencode/plugins"
fi
SHIM="${PLUGIN_DIR}/budi-orc.ts"
EXPECTED_SHIM="export { default } from \"${SCRIPT_DIR}/plugin/budi-orc\""
# The TUI part (footer indicator) loads from a plugin directory whose
# tui.tsx is the entry; a single-file shim has no TUI entry.
TUI_DIR="${PLUGIN_DIR}/budi-orc-tui"
TUI_SHIM="${TUI_DIR}/tui.tsx"
EXPECTED_TUI_SHIM="export { default } from \"${SCRIPT_DIR}/plugin/tui/budi-orc-tui\""

browser_path() {
  local c
  for c in \
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    "/Applications/Chromium.app/Contents/MacOS/Chromium" \
    "$(command -v chromium 2>/dev/null || true)" \
    "$(command -v chromium-browser 2>/dev/null || true)" \
    "$(command -v google-chrome 2>/dev/null || true)"; do
    [ -n "$c" ] && [ -x "$c" ] && { echo "$c"; return 0; }
  done
  if ls "${HOME}/.cache/ms-playwright/" 2>/dev/null | grep -q "^chromium"; then
    echo "playwright cache (~/.cache/ms-playwright)"; return 0
  fi
  [ -n "${PLAYWRIGHT_CHROMIUM_PATH:-}" ] && { echo "${PLAYWRIGHT_CHROMIUM_PATH}"; return 0; }
  return 1
}

stored_key() {
  # Where /connect keeps keys in OpenCode 2.4.5: the credential table
  # of opencode.db (sqlite). auth.json is the legacy location.
  local dir="${XDG_DATA_HOME:-${HOME}/.local/share}/opencode"
  if [ -f "${dir}/opencode.db" ] && command -v sqlite3 >/dev/null 2>&1; then
    local n
    n="$(sqlite3 -readonly "${dir}/opencode.db" "SELECT COUNT(*) FROM credential WHERE integration_id LIKE 'openrouter%' AND COALESCE(active,1) != 0" 2>/dev/null || echo 0)"
    [ "${n}" != "0" ] && [ -n "${n}" ] && return 0
  fi
  [ -f "${dir}/auth.json" ] && grep -q '"openrouter"' "${dir}/auth.json"
}

echo "budi-orc installer (plugin for OpenCode V2, pinned ${PINNED_VERSION})"
echo ""

# --- 1. OpenCode V2 check -------------------------------------------------
if ! command -v opencode >/dev/null 2>&1; then
  echo "ERROR: 'opencode' not found on PATH." >&2
  echo "Install the V2 CLI:  npm i -g @opencode/cli@${PINNED_VERSION}" >&2
  exit 1
fi
OC_VERSION="$(opencode --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1 || true)"
case "${OC_VERSION}" in
  2.*) echo "ok: OpenCode ${OC_VERSION} (V2 line)" ;;
  *)
    echo "WARNING: OpenCode version '${OC_VERSION:-unknown}' is not on the V2 line." >&2
    echo "The plugin targets the V2 plugin API (pinned ${PINNED_VERSION}) and will not load on 1.x." >&2
    echo "Install the pinned V2 CLI:  npm i -g @opencode/cli@${PINNED_VERSION}" >&2
    exit 1
    ;;
esac

# --- 2. OpenRouter key check ----------------------------------------------
# The plugin resolves the key in this order: OPENROUTER_API_KEY, then
# OpenCode's credential store (the credential table of
# ~/.local/share/opencode/opencode.db, where /connect writes in
# 2.4.5; legacy auth.json also honored). Either route is enough.
if [ -n "${OPENROUTER_API_KEY:-}" ]; then
  echo "ok: OPENROUTER_API_KEY is set (Jev shadow routing can run)"
elif stored_key; then
  echo "ok: no env key, but OpenCode has an OpenRouter key stored (/connect) — the plugin will use it"
else
  echo "WARNING: no OpenRouter key found (env var unset, nothing stored by /connect)."
  echo "Add one either way:"
  echo "  - run /connect inside opencode and choose OpenRouter, or"
  echo "  - export OPENROUTER_API_KEY=\"sk-or-...\" before launching opencode."
  echo "A dedicated key with a monthly limit is recommended either way."
fi

# --- --check mode: report and exit -----------------------------------------
if [ "${CHECK}" = "1" ]; then
  echo ""
  echo "check:"
  if [ -f "${SHIM}" ] && [ "$(cat "${SHIM}")" = "${EXPECTED_SHIM}" ]; then
    echo "  ok: shim present and current (${SHIM})"
  elif [ -f "${SHIM}" ]; then
    echo "  STALE: shim exists but does not match this clone — re-run the installer"
  else
    echo "  MISSING: no shim at ${SHIM} — run the installer first"
  fi
  if [ -f "${TUI_SHIM}" ] && [ "$(cat "${TUI_SHIM}")" = "${EXPECTED_TUI_SHIM}" ]; then
    echo "  ok: TUI indicator shim present and current (${TUI_SHIM})"
  elif [ -f "${TUI_SHIM}" ]; then
    echo "  STALE: TUI indicator shim exists but does not match this clone — re-run the installer"
  else
    echo "  MISSING: no TUI indicator shim at ${TUI_SHIM} — re-run the installer"
  fi
  if [ -d "${SCRIPT_DIR}/tools/capture/node_modules/playwright-core" ]; then
    echo "  ok: capture deps installed"
  else
    echo "  note: capture deps not installed (only needed for visual capture; --with-capture)"
  fi
  if B="$(browser_path)"; then
    echo "  ok: browser for capture: ${B}"
  else
    echo "  note: no Chromium/Chrome found for capture (install Chrome, or: npx playwright-core install chromium)"
  fi
  exit 0
fi

# --- 3. Write the shim ------------------------------------------------------
mkdir -p "${PLUGIN_DIR}"
if [ -f "${SHIM}" ] && [ "$(cat "${SHIM}")" = "${EXPECTED_SHIM}" ]; then
  echo "ok: shim already current at ${SHIM} (no backup needed)"
else
  if [ -e "${SHIM}" ]; then
    BACKUP_DIR="${HOME}/.local/share/budi-orc/installer-backups"
    mkdir -p "${BACKUP_DIR}"
    cp "${SHIM}" "${BACKUP_DIR}/$(basename "${PLUGIN_DIR}")-budi-orc.ts.backup.$(date +%Y%m%d_%H%M%S)"
    echo "existing shim backed up to ${BACKUP_DIR} (outside the plugins dir)"
  fi
  printf '%s\n' "${EXPECTED_SHIM}" > "${SHIM}"
  echo "ok: shim written to ${SHIM}"
fi
echo "    -> ${SCRIPT_DIR}/plugin/budi-orc"

mkdir -p "${TUI_DIR}"
if [ -f "${TUI_SHIM}" ] && [ "$(cat "${TUI_SHIM}")" = "${EXPECTED_TUI_SHIM}" ]; then
  echo "ok: TUI indicator shim already current at ${TUI_SHIM} (no backup needed)"
else
  if [ -e "${TUI_SHIM}" ]; then
    BACKUP_DIR="${HOME}/.local/share/budi-orc/installer-backups"
    mkdir -p "${BACKUP_DIR}"
    cp "${TUI_SHIM}" "${BACKUP_DIR}/$(basename "${PLUGIN_DIR}")-budi-orc-tui.tsx.backup.$(date +%Y%m%d_%H%M%S)"
    echo "existing TUI shim backed up to ${BACKUP_DIR} (outside the plugins dir)"
  fi
  printf '%s\n' "${EXPECTED_TUI_SHIM}" > "${TUI_SHIM}"
  echo "ok: TUI indicator shim written to ${TUI_SHIM}"
fi
echo "    -> ${SCRIPT_DIR}/plugin/tui/budi-orc-tui (footer shows '⬢ orc')"

# --- 4. Optional: visual capture dependencies -------------------------------
if [ "${WITH_CAPTURE}" = "1" ]; then
  echo "installing visual-capture dependencies (playwright-core)..."
  (cd "${SCRIPT_DIR}/tools/capture" && npm install --no-audit --no-fund >/dev/null)
  echo "ok: capture deps installed"
  if B="$(browser_path)"; then
    echo "ok: browser for capture: ${B}"
  else
    echo "WARNING: capture deps installed but NO browser was found." >&2
    echo "Capture will fail until one exists. Either:" >&2
    echo "  - install Google Chrome (the sidecar finds it automatically), or" >&2
    echo "  - (cd tools/capture && npx playwright-core install chromium), or" >&2
    echo "  - set PLAYWRIGHT_CHROMIUM_PATH to a Chrome/Chromium binary." >&2
  fi
fi

echo ""
echo "Done. Verify any time with:  ./install.sh --check"
echo "After launching opencode, check the central log:"
echo "  ~/.local/share/budi-orc/budi-orc-$(date +%Y-%m).log"
echo "Look for 'budi-orc loaded; jev=live (shadow mode)' and route lines."
echo "Try /orc in opencode for status and model tiers."
