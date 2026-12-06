#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_DIR="${HOME}/.config/opencode"
BACKUP_DIR="${TARGET_DIR}.backup.$(date +%Y%m%d_%H%M%S)"

if [ -d "${TARGET_DIR}" ]; then
  echo "Existing OpenCode config found at ${TARGET_DIR}."
  echo "Backing it up to ${BACKUP_DIR}..."
  cp -R "${TARGET_DIR}" "${BACKUP_DIR}"
fi

mkdir -p "${TARGET_DIR}/agents"
cp "${SCRIPT_DIR}/config/opencode.json" "${TARGET_DIR}/opencode.json"
cp "${SCRIPT_DIR}/config/agents/"*.md "${TARGET_DIR}/agents/"

echo ""
echo "Installed OpenCode config and agents to ${TARGET_DIR}:"
ls -la "${TARGET_DIR}"
ls -la "${TARGET_DIR}/agents"
echo ""
echo "Next steps:"
echo "  1. Run 'opencode' in a project directory."
echo "  2. Run '/connect' -> OpenRouter and paste your API key."
echo "  3. Run '/models' to verify exact OpenRouter model slugs."
