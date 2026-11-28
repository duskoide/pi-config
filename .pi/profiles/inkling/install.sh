#!/usr/bin/env bash
# Set up the lean Inkling pi profile in ~/.pi/profiles/inkling from this folder.
#
# Tracked here: settings.json, APPEND_SYSTEM.md, extensions/auto-check.ts, pi-inkling.
# Machine-local (created, never committed): links to the main setup's auth.json,
# models.json, advisor.json, pi-vcc-config.json and ~/.pi/web-search.json; a private ruff in ruff-venv;
# the pi-inkling launcher in ~/.local/bin.
set -euo pipefail

SRC="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
DEST="${HOME}/.pi/profiles/inkling"
MAIN="${HOME}/.pi/agent"
BIN="${HOME}/.local/bin"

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

# Tracked files.
link "$SRC/settings.json" "$DEST/settings.json"
link "$SRC/APPEND_SYSTEM.md" "$DEST/APPEND_SYSTEM.md"
link "$SRC/extensions/auto-check.ts" "$DEST/extensions/auto-check.ts"
chmod +x "$SRC/pi-inkling"
link "$SRC/pi-inkling" "$BIN/pi-inkling"

# Shared with the main pi setup.
for f in auth.json models.json advisor.json pi-vcc-config.json; do
  [[ -e "$MAIN/$f" ]] && link "$MAIN/$f" "$DEST/$f"
done
[[ -e "${HOME}/.pi/web-search.json" ]] && link "${HOME}/.pi/web-search.json" "$DEST/web-search.json"

# Private ruff for auto-check (Python checks are skipped without it, unless ruff is on PATH).
if [[ ! -x "$DEST/ruff-venv/bin/ruff" ]]; then
  python3 -m venv "$DEST/ruff-venv"
  "$DEST/ruff-venv/bin/pip" install -q ruff
  log "installed $("$DEST/ruff-venv/bin/ruff" --version)"
fi

log "done: start it with pi-inkling"
