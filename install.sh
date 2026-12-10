#!/usr/bin/env bash
# vo-herdr installer: puts the VO workspace into the Herdr app (~/.config/herdr-app).
# Safe to re-run. Everything it replaces is backed up first; ./uninstall.sh restores it.
#
#   ./install.sh                 install (or update) everything
#   ./install.sh --dry-run       show what would change, touch nothing
#   ./install.sh --keep-keys     leave your keys.json alone
#   ./install.sh --no-integrations   do not install Herdr's agent status hooks
#   ./install.sh --worktrees DIR     where new worktrees go (default: keep yours, else ~/Desktop/worktrees)
#   ./install.sh --agents claude     the agents you use: claude, codex, agy (default: the installed ones)
#   ./install.sh --no-vo             hide the VO workflow (board, presets) if you don't use vo-skills
#   ./install.sh --no-usage          hide the Límites panel
#   ./install.sh --no-context        no context-window hooks (Claude/Codex) and no "ctx %" in the sidebar
# Later changes: ⌥⌘, in Herdr (Ajustes de VO), or edit ~/.config/herdr-app/vo.json.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
TUI_CONFIG="$HOME/.config/herdr/config.toml"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$APP_HOME/.vo-herdr-backups/$STAMP"
DRY=0 KEEP_KEYS=0 INTEGRATIONS=1 WORKTREES="" AGENTS="" WORKFLOW="" USAGE="" CONTEXT=""
KNOWN_AGENTS="claude codex agy"

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=1 ;;
    --keep-keys) KEEP_KEYS=1 ;;
    --no-integrations) INTEGRATIONS=0 ;;
    --worktrees) WORKTREES="${2:?--worktrees needs a folder}"; shift ;;
    --agents) AGENTS="$(printf '%s' "${2:?--agents needs a list, e.g. claude,codex}" | tr ',' ' ')"; shift ;;
    --no-vo) WORKFLOW=false ;;
    --no-usage) USAGE=false ;;
    --no-context) CONTEXT=false ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

say() { printf '%s\n' "$*"; }
step() { printf '\n\033[1m%s\033[0m\n' "$*"; }
run() { if [ "$DRY" = 1 ]; then say "  would: $*"; else "$@"; fi; }

find_bin() {
  command -v "$1" 2>/dev/null && return 0
  for d in "$HOME/.local/bin" /opt/homebrew/bin /usr/local/bin; do [ -x "$d/$1" ] && { echo "$d/$1"; return 0; }; done
  return 1
}

step "1/8 Requirements"
[ "$(uname -s)" = "Darwin" ] || say "  ! vo-herdr is tuned for macOS (⌘ shortcuts); continuing anyway."
HERDR_APP="$(find_bin herdr-app || true)"
if [ -z "$HERDR_APP" ]; then
  say "  ✗ herdr-app not found. Install the Herdr app first: https://herdr.dev"
  exit 1
fi
command -v python3 >/dev/null || { say "  ✗ python3 is needed to merge JSON settings (xcode-select --install)."; exit 1; }
HERDR_TUI="$(find_bin herdr || true)"
say "  ✓ herdr-app $("$HERDR_APP" --version 2>/dev/null | awk '{print $2}') at $HERDR_APP"
for tool in vos ccusage; do
  if find_bin "$tool" >/dev/null; then say "  ✓ $tool"; else say "  · $tool not found (optional: $( [ $tool = vos ] && echo 'VO board needs vo-skills' || echo 'Límites shows cost with ccusage'))"; fi
done
# The agents this person uses: --agents, else every known agent installed here.
for a in $AGENTS; do
  case " $KNOWN_AGENTS " in *" $a "*) ;; *) say "  ✗ unknown agent '$a' (use: ${KNOWN_AGENTS// /, })"; exit 2 ;; esac
done
DETECTED=""
for a in $KNOWN_AGENTS; do if find_bin "$a" >/dev/null; then DETECTED="$DETECTED $a"; fi; done
DETECTED="${DETECTED# }"
say "  ✓ agents found: ${DETECTED:-none}"
HAS_VOS=false; if find_bin vos >/dev/null; then HAS_VOS=true; fi

step "2/8 Stage and check the mods"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/mods"
for mod in "$REPO"/app/mods/vo-*; do
  name="$(basename "$mod")"
  cp -R "$mod" "$STAGE/mods/$name"
  cp "$REPO/app/shared/kit.js" "$STAGE/mods/$name/kit.js"
  if "$HERDR_APP" check "$STAGE/mods/$name" >/dev/null 2>"$STAGE/err"; then
    say "  ✓ $name"
  else
    say "  ✗ $name failed herdr-app check; nothing was changed:"; sed 's/^/    /' "$STAGE/err"; exit 1
  fi
done

step "3/8 Back up what will change → ${BACKUP/#$HOME/~}"
if [ "$DRY" = 0 ]; then
  mkdir -p "$BACKUP/mods" "$BACKUP/layouts"
  for f in keys.json programs.json settings.json AGENTS.local.md vo.json layouts/vo.json; do
    if [ -e "$APP_HOME/$f" ]; then cp "$APP_HOME/$f" "$BACKUP/$f"; fi
  done
  for mod in "$APP_HOME"/mods/vo-*; do if [ -d "$mod" ]; then cp -R "$mod" "$BACKUP/mods/"; fi; done
  if [ -e "$TUI_CONFIG" ]; then cp "$TUI_CONFIG" "$BACKUP/tui-config.toml"; fi
  if [ -e "$HOME/.claude/settings.json" ]; then cp "$HOME/.claude/settings.json" "$BACKUP/claude-settings.json"; fi
  if [ -e "$HOME/.codex/hooks.json" ]; then cp "$HOME/.codex/hooks.json" "$BACKUP/codex-hooks.json"; fi
  say "  ✓ saved"
else
  say "  would back up keys, programs, settings, vo.json, AGENTS.local.md, layouts/vo.json and mods/vo-*"
fi

step "4/8 Mods and layout"
run mkdir -p "$APP_HOME/mods" "$APP_HOME/layouts"
for mod in "$STAGE"/mods/vo-*; do
  name="$(basename "$mod")"
  # Herdr writes gpui-kit.d.ts and jsconfig.json into mod folders: keep those, replace the rest.
  # Built next to mods/ (Herdr would load anything inside it), then moved in at once.
  next="$APP_HOME/.vo-herdr-next-$name"
  run rm -rf "$next"
  run cp -R "$mod" "$next"
  for keep in gpui-kit.d.ts jsconfig.json; do
    if [ -e "$APP_HOME/mods/$name/$keep" ]; then run cp "$APP_HOME/mods/$name/$keep" "$next/$keep"; fi
  done
  run rm -rf "$APP_HOME/mods/$name"
  run mv "$next" "$APP_HOME/mods/$name"
  say "  ✓ mods/$name"
done
run cp "$REPO/app/layouts/vo.json" "$APP_HOME/layouts/vo.json"
say "  ✓ layouts/vo.json"

step "5/8 Keys, programs, settings and notes"
if [ "$KEEP_KEYS" = 1 ]; then
  say "  · keys.json kept (--keep-keys). The VO shortcuts are in app/keys.json."
else
  run cp "$REPO/app/keys.json" "$APP_HOME/keys.json"
  say "  ✓ keys.json (macOS shortcuts; ⌘/ shows them all)"
fi
[ "$DRY" = 1 ] || VO_REPO="$REPO" VO_APP="$APP_HOME" VO_WT="$WORKTREES" VO_TUI="$TUI_CONFIG" \
  VO_AGENTS="$AGENTS" VO_DETECTED="$DETECTED" VO_WORKFLOW="$WORKFLOW" VO_HAS_VOS="$HAS_VOS" VO_USAGE="$USAGE" VO_CONTEXT="$CONTEXT" python3 - <<'PY'
import json, os, re

repo, app, wt, tui = os.environ["VO_REPO"], os.environ["VO_APP"], os.environ["VO_WT"], os.environ["VO_TUI"]

def load(path, default):
    try:
        with open(path) as f: return json.load(f)
    except FileNotFoundError: return default

def save(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w") as f: json.dump(data, f, indent=2, ensure_ascii=False); f.write("\n")
    os.replace(tmp, path)

# programs.json: add or update VO's entries, keep everything else.
programs = load(f"{app}/programs.json", {})
programs.setdefault("programs", {}).update(load(f"{repo}/app/programs.json", {}).get("programs", {}))
save(f"{app}/programs.json", programs)
print("  ✓ programs.json (VO pipeline terminals get the VO icon)")

# settings.json: only the worktree folder, and only when asked or unset.
settings = load(f"{app}/settings.json", {})
current = settings.get("worktrees", {}).get("directory")
directory = wt or current or "~/Desktop/worktrees"
settings.setdefault("worktrees", {})["directory"] = directory
save(f"{app}/settings.json", settings)
print(f"  ✓ settings.json worktrees → {directory}")

# vo.json: the agents and VO parts this person uses. An existing file is theirs (⌥⌘, edits it):
# only flags given now change it. A new one starts from the agents installed here.
prefs_path = f"{app}/vo.json"
existing = load(prefs_path, None)
prefs = existing if isinstance(existing, dict) else {}
chosen = os.environ["VO_AGENTS"].split() or (None if existing else os.environ["VO_DETECTED"].split())
if chosen: prefs["agents"] = chosen
prefs.setdefault("agents", ["claude", "codex", "agy"])
if os.environ["VO_USAGE"] == "false": prefs["usage"] = False
prefs.setdefault("usage", True)
if os.environ["VO_CONTEXT"] == "false": prefs["context"] = False
prefs.setdefault("context", True)
if os.environ["VO_WORKFLOW"] == "false": prefs["workflow"] = False
prefs.setdefault("workflow", os.environ["VO_HAS_VOS"] == "true")
save(prefs_path, prefs)
print(f"  ✓ vo.json agents → {', '.join(prefs['agents'])} · VO workflow {'on' if prefs['workflow'] else 'off'} · Límites {'on' if prefs['usage'] else 'off'} · context {'on' if prefs['context'] else 'off'} (⌥⌘, changes it)")

# Context hooks: Claude and Codex report how full each terminal's context is (vo-context.py).
# Our entries are found by the script's path, so re-installs replace them and uninstall removes them.
import shutil
hook_script = f"{app}/vo-context.py"
shutil.copyfile(f"{repo}/app/hooks/vo-context.py", hook_script)
EVENTS = ["SessionStart", "UserPromptSubmit", "PostToolUse", "Stop"]
FILES = {"claude": os.path.expanduser("~/.claude/settings.json"), "codex": os.path.expanduser("~/.codex/hooks.json")}
for agent, path in FILES.items():
    if not os.path.isdir(os.path.dirname(path)):
        continue
    data = load(path, {})
    hooks = data.get("hooks") if isinstance(data.get("hooks"), dict) else {}
    for event in list(hooks):
        groups = [dict(g, hooks=[h for h in g.get("hooks", []) if "vo-context.py" not in str(h.get("command", ""))]) for g in hooks[event]]
        hooks[event] = [g for g in groups if g["hooks"]]
        if not hooks[event]: del hooks[event]
    want = prefs["context"] and agent in prefs["agents"]
    if want:
        for event in EVENTS:
            hooks.setdefault(event, []).append({"hooks": [{"type": "command", "command": f"python3 '{hook_script}' {agent}", "timeout": 5}]})
    if hooks or "hooks" in data:
        data["hooks"] = hooks
        save(path, data)
    note = " (Codex asks you to trust it once: /hooks)" if want and agent == "codex" else ""
    print(f"  {'✓' if want else '·'} {agent} context hook {'installed' if want else 'not installed'}{note}")

# AGENTS.local.md: one managed block, the person's own notes stay.
start, end = "<!-- vo-herdr:start -->", "<!-- vo-herdr:end -->"
block = open(f"{repo}/app/AGENTS.local.md").read().strip()
path = f"{app}/AGENTS.local.md"
text = open(path).read() if os.path.exists(path) else ""
managed = f"{start}\n{block}\n{end}"
text = re.sub(re.escape(start) + r".*?" + re.escape(end), lambda _: managed, text, flags=re.S) if start in text else (managed + ("\n\n" + text.strip() if text.strip() else "")) + "\n"
open(path, "w").write(text)
print("  ✓ AGENTS.local.md (VO block; your own notes kept)")

# Herdr TUI: same worktree folder, no onboarding prompt.
if os.path.isdir(os.path.dirname(tui)):
    toml = open(tui).read() if os.path.exists(tui) else ""
    if not re.search(r"^\s*onboarding\s*=", toml, re.M):
        toml = "onboarding = false\n" + toml
    if not re.search(r"^\[worktrees\]", toml, re.M):
        toml = toml.rstrip() + f'\n\n[worktrees]\ndirectory = "{directory}"\n'
    open(tui, "w").write(toml)
    print("  ✓ herdr TUI config.toml (same worktree folder)")
PY

step "6/8 Agent status integrations"
if [ "$INTEGRATIONS" = 0 ] || [ -z "$HERDR_TUI" ]; then
  say "  · skipped$( [ -z "$HERDR_TUI" ] && echo ' (herdr CLI not found)')"
else
  # target:command — only for agents installed here and, with --agents, only the chosen ones.
  for pair in claude:claude codex:codex antigravity-cli:agy opencode:opencode; do
    target="${pair%%:*}" cmd="${pair##*:}"
    command -v "$cmd" >/dev/null 2>&1 || continue
    if [ -n "$AGENTS" ] && [ "$cmd" != opencode ]; then case " $AGENTS " in *" $cmd "*) ;; *) continue ;; esac; fi
    state="$("$HERDR_TUI" integration status 2>/dev/null | awk -v t="$target:" '$1==t {print $2}')"
    if [ "$state" = "current" ]; then say "  ✓ $target"; continue; fi
    if run "$HERDR_TUI" integration install "$target" >/dev/null 2>&1; then say "  ✓ $target installed"; else say "  ! $target: herdr integration install failed"; fi
  done
fi

step "7/8 Switch to the VO layout"
if [ "$DRY" = 0 ] && "$HERDR_APP" status >/dev/null 2>&1; then
  "$HERDR_APP" "do" layout.switch --name vo >/dev/null && say "  ✓ Herdr now shows the VO layout"
  errors="$("$HERDR_APP" status 2>/dev/null | python3 -c 'import json,sys; print("\n".join(map(str, json.load(sys.stdin).get("errors", []))))' || true)"
  if [ -n "$errors" ]; then say "  ! Herdr reports:"; printf '%s\n' "$errors" | sed 's/^/    /'; fi
else
  say "  · Herdr is not running: open it and press ⌘⇧P → \"Switch layout\" → VO (or run: herdr-app do layout.switch --name vo)"
fi

step "8/8 Done"
say "  ⌘/ shows every shortcut · ⌘N new agent · ⌘O open project · ⌘⇧V VO board · ⌘J agent waiting for you"
say "  ⌥⌘, picks your agents and panels (Ajustes de VO)"
say "  Undo: $REPO/uninstall.sh   (backup: ${BACKUP/#$HOME/~})"
