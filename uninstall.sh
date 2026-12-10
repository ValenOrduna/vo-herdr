#!/usr/bin/env bash
# vo-herdr uninstaller: restores the files the last install replaced and goes back to
# Herdr's own `main` layout. Agent status integrations stay (they are Herdr's own; remove
# them with `herdr integration uninstall <agent>` if you want).
#
#   ./uninstall.sh               restore the oldest backup (your setup before vo-herdr)
#   ./uninstall.sh 20261209-031500   restore that backup
#   ./uninstall.sh --list        list backups
set -euo pipefail

case "${VO_LANG:-${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}}" in es*|ES*) ES=1 ;; *) ES=0 ;; esac
m() { if [ "$ES" = 1 ]; then printf '%s' "$1"; else printf '%s' "$2"; fi; }

APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
ROOT="$APP_HOME/.vo-herdr-backups"
[ -d "$ROOT" ] || { echo "$(m "No hay backups de vo-herdr en" "No vo-herdr backups in") ${ROOT/#$HOME/~}: $(m "nada para restaurar." "nothing to restore.")"; exit 1; }
if [ "${1:-}" = "--list" ]; then ls -1 "$ROOT"; exit 0; fi
STAMP="${1:-$(ls -1 "$ROOT" | sort | head -n 1)}"
BACKUP="$ROOT/$STAMP"
[ -d "$BACKUP" ] || { echo "$(m "No hay un backup llamado" "No backup named") $STAMP ($(m mirá see) --list)."; exit 1; }

HERDR_APP="$(command -v herdr-app || echo "$HOME/.local/bin/herdr-app")"
# Test mode (VO_SANDBOX=1) leaves the Herdr you have open alone.
if [ "${VO_SANDBOX:-0}" != 1 ] && [ -x "$HERDR_APP" ] && "$HERDR_APP" status >/dev/null 2>&1; then
  "$HERDR_APP" "do" layout.switch --name main >/dev/null && echo "✓ $(m "de vuelta al layout main" "back to the main layout")"
fi

# Files that existed before come back; files the install created go away.
for f in keys.json programs.json settings.json AGENTS.local.md vo.json layouts/vo.json; do
  if [ -e "$BACKUP/$f" ]; then cp "$BACKUP/$f" "$APP_HOME/$f"; echo "✓ $(m restaurado restored) $f"
  elif [ -e "$APP_HOME/$f" ]; then rm -f "$APP_HOME/$f"; echo "✓ $(m borrado removed) $f"; fi
done
if [ -e "$BACKUP/tui-config.toml" ]; then cp "$BACKUP/tui-config.toml" "$HOME/.config/herdr/config.toml"; echo "✓ $(m restaurado restored) herdr config.toml"; fi

# Context hooks: take out only vo-herdr's entries (your other hooks stay), then the script and its state.
VO_ES="$ES" python3 - <<'VOCTX' || true
import json, os
for path in [os.path.expanduser("~/.claude/settings.json"), os.path.expanduser("~/.codex/hooks.json")]:
    try:
        with open(path) as f: data = json.load(f)
    except (OSError, ValueError): continue
    hooks = data.get("hooks")
    if not isinstance(hooks, dict): continue
    before = json.dumps(hooks)
    for event in list(hooks):
        groups = [dict(g, hooks=[h for h in g.get("hooks", []) if "vo-context.py" not in str(h.get("command", ""))]) for g in hooks[event]]
        hooks[event] = [g for g in groups if g["hooks"]]
        if not hooks[event]: del hooks[event]
    if json.dumps(hooks) != before:
        with open(path + ".tmp", "w") as f: json.dump(data, f, indent=2, ensure_ascii=False); f.write("\n")
        os.replace(path + ".tmp", path)
        print(("✓ quité los hooks de contexto de vo-herdr de " if os.environ.get("VO_ES") == "1" else "✓ removed vo-herdr context hooks from ") + path)
VOCTX
rm -f "$APP_HOME/vo-context.py"
rm -rf "$HOME/.local/state/vo-herdr/context"

# VO mods: put back the ones that existed before, remove the ones the install added.
for mod in "$APP_HOME"/mods/vo-*; do
  [ -d "$mod" ] || continue
  name="$(basename "$mod")"
  rm -rf "$mod"
  if [ -d "$BACKUP/mods/$name" ]; then cp -R "$BACKUP/mods/$name" "$APP_HOME/mods/$name"; echo "✓ $(m restaurado restored) mods/$name"; else echo "✓ $(m borrado removed) mods/$name"; fi
done
echo "$(m "Listo. Los backups quedan en" "Done. Backups are kept in") ${ROOT/#$HOME/~}."
