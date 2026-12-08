#!/usr/bin/env bash
# budi-orc plugin installer (OpenCode V2).
#
#   ./install.sh                  install for all projects (global shim)
#   ./install.sh --project <dir>  install into one project only
#   ./install.sh --with-capture   also install the visual-capture deps
#
# The plugin itself stays in this clone; the installer writes a
# one-line shim that re-exports it, so `git pull` in the clone is the
# whole upgrade path and /tier picks keep writing to this clone's
# config/models.json.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PINNED_VERSION="$(cat "${SCRIPT_DIR}/tools/opencode-v2-version.txt" 2>/dev/null || echo "2.4.5")"
MODE="global"
PROJECT_DIR=""
WITH_CAPTURE=0

while [ $# -gt 0 ]; do
  case "$1" in
    --project) MODE="project"; PROJECT_DIR="${2:?--project needs a directory}"; shift 2 ;;
    --with-capture) WITH_CAPTURE=1; shift ;;
    -h|--help) grep '^#' "$0" | head -12; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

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
if [ -z "${OPENROUTER_API_KEY:-}" ]; then
  echo "WARNING: OPENROUTER_API_KEY is not set in this shell."
  echo "OpenCode can store a key via /connect, but the plugin's Jev calls"
  echo "read the key from this environment variable only. For full"
  echo "functionality, use a dedicated OpenRouter key with a monthly"
  echo "limit and export it before launching opencode:"
  echo "  export OPENROUTER_API_KEY=\"sk-or-...\""
else
  echo "ok: OPENROUTER_API_KEY is set (Jev shadow routing can run)"
fi

# --- 3. Write the shim ------------------------------------------------------
if [ "${MODE}" = "project" ]; then
  PLUGIN_DIR="${PROJECT_DIR}/.opencode/plugins"
else
  PLUGIN_DIR="${HOME}/.config/opencode/plugins"
fi
mkdir -p "${PLUGIN_DIR}"
SHIM="${PLUGIN_DIR}/budi-orc.ts"
if [ -e "${SHIM}" ]; then
  cp "${SHIM}" "${SHIM}.backup.$(date +%Y%m%d_%H%M%S)"
  echo "existing shim backed up"
fi
printf 'export { default } from "%s/plugin/budi-orc"\n' "${SCRIPT_DIR}" > "${SHIM}"
echo "ok: shim written to ${SHIM}"
echo "    -> ${SCRIPT_DIR}/plugin/budi-orc"

# --- 4. Optional: visual capture dependencies -------------------------------
if [ "${WITH_CAPTURE}" = "1" ]; then
  echo "installing visual-capture dependencies (playwright-core)..."
  (cd "${SCRIPT_DIR}/tools/capture" && npm install --no-audit --no-fund >/dev/null)
  echo "ok: capture deps installed. The sidecar also needs a Chromium:"
  echo "    a Playwright-managed build (~/.cache/ms-playwright) or"
  echo "    PLAYWRIGHT_CHROMIUM_PATH pointing at a Chrome/Chromium binary."
fi

echo ""
echo "Done. Verify after launching opencode:"
echo "  1. Ask any question in a project; routing should just happen."
echo "  2. Check the central log: ~/.local/share/budi-orc/budi-orc-$(date +%Y-%m).log"
echo "     Look for 'budi-orc loaded; jev=live (shadow mode)' and route lines."
echo "  3. Try /tier to see the model tiers and pools."
