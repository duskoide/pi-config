#!/usr/bin/env bash
# Set up the lean Inkling pi profile in ~/.pi/profiles/inkling from this folder.
#
# Tracked here: settings.template.json (written out as settings.json with this machine's paths),
# APPEND_SYSTEM.md, extensions/auto-check.ts, pi-inkling.
# Machine-local (created, never committed): links to the main setup's auth.json,
# models.json, advisor.json, pi-vcc-config.json and ~/.pi/web-search.json; a private ruff in ruff-venv;
# the pi-inkling launcher in ~/.local/bin.
set -euo pipefail

SRC="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
DEST="${HOME}/.pi/profiles/inkling"
# The main agent dir: pi-config's install.sh exports it. Run from inside pi-inkling, PI_CODING_AGENT_DIR is this
# profile itself, so fall back to the default instead of linking the profile to itself.
MAIN="${PI_CODING_AGENT_DIR:-${HOME}/.pi/agent}"
[[ "$(readlink -f -- "$MAIN" 2>/dev/null || echo "$MAIN")" == "$(readlink -f -- "$DEST" 2>/dev/null || echo "$DEST")" ]] && MAIN="${HOME}/.pi/agent"
PI_HOME="${PI_HOME_DIR:-${HOME}/.pi}"
BIN="${HOME}/.local/bin"
SKIP_EXTERNAL="${PI_CONFIG_SKIP_EXTERNAL_INSTALLS:-0}"

log() { printf 'inkling-profile: %s\n' "$*"; }

link() {  # link SOURCE DEST, moving a different existing file aside
  local source="$1" destination="$2"
  mkdir -p "$(dirname -- "$destination")"
  if [[ -L "$destination" && "$(readlink -f -- "$destination")" == "$(readlink -f -- "$source")" ]]; then
    return
  fi
  if [[ -e "$destination" || -L "$destination" ]]; then
    mv -- "$destination" "${destination}.pre-link.$(date +%Y%m%d%H%M%S)"
    log "moved existing ${destination} aside"
  fi
  ln -s -- "$source" "$destination"
  log "linked ${destination}"
}

REPO="$(cd -- "$SRC/../../.." && pwd -P)"     # pi-config's root

# settings.json is generated from the template with this machine's paths. It is a real file, not a link, so pi's
# own writes (changelog versions, settings changed from inside pi-inkling) stay here; on a rerun the template's keys
# are written again and every other key is kept.
mkdir -p "$DEST"
if [[ -L "$DEST/settings.json" ]]; then          # an earlier install linked it to the repo: keep its content
  cp --remove-destination -- "$(readlink -f -- "$DEST/settings.json")" "$DEST/settings.json"
fi
AGENT_DIR="$MAIN" REPO_DIR="$REPO" node - "$SRC/settings.template.json" "$DEST/settings.json" <<'NODE'
const fs = require("node:fs");
const [template, out] = process.argv.slice(2);
const text = fs.readFileSync(template, "utf8")
  .replaceAll("{{AGENT_DIR}}", process.env.AGENT_DIR)
  .replaceAll("{{REPO_DIR}}", process.env.REPO_DIR);
const wanted = JSON.parse(text);
let existing = {};
try { existing = JSON.parse(fs.readFileSync(out, "utf8")); } catch {}
fs.writeFileSync(out, JSON.stringify({ ...existing, ...wanted }, null, 2) + "\n");
NODE
log "wrote ${DEST}/settings.json"

# Tracked files.
link "$SRC/APPEND_SYSTEM.md" "$DEST/APPEND_SYSTEM.md"
link "$SRC/extensions/auto-check.ts" "$DEST/extensions/auto-check.ts"
chmod +x "$SRC/pi-inkling"
link "$SRC/pi-inkling" "$BIN/pi-inkling"

# Shared with the main pi setup.
for f in auth.json models.json advisor.json pi-vcc-config.json; do
  if [[ -e "$MAIN/$f" ]]; then link "$MAIN/$f" "$DEST/$f"; fi
done
if [[ -e "$PI_HOME/web-search.json" ]]; then link "$PI_HOME/web-search.json" "$DEST/web-search.json"; fi

# Private ruff for auto-check (Python checks are skipped without it, unless ruff is on PATH).
if [[ "$SKIP_EXTERNAL" == "1" ]]; then
  log "skipping the ruff install (test mode)"
elif ! command -v python3 >/dev/null 2>&1; then
  log "warning: python3 not found, so no private ruff; auto-check skips Python files unless ruff is on PATH"
elif [[ ! -x "$DEST/ruff-venv/bin/ruff" ]]; then
  python3 -m venv "$DEST/ruff-venv"
  "$DEST/ruff-venv/bin/pip" install -q ruff
  log "installed $("$DEST/ruff-venv/bin/ruff" --version)"
fi

log "done: start it with pi-inkling"
