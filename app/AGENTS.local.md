# VO workspace (installed by vo-herdr)

This Herdr app runs the VO setup from the `vo-herdr` repo: every project is a space and works
with the vo-skills workflow (`.vo/` specs, tickets, gate evidence). The repo is the source of
truth. Change files there and re-run `./install.sh`; edits made only here are overwritten on the
next install (the installer backs them up to `.vo-herdr-backups/` first).

- Layout `layouts/vo.json` (clone of `main`): Inter / JetBrains Mono, themes paper/graphite,
  amber accent `#F5B94F`. Sidebar: `vo-brand` (logo → shortcuts sheet, + Agente, + Proyecto) and
  `vo-proyectos`. Top bar: `vo-tabs`. Overlays: `vo-menu` (context menus), `vo-confirm`. Right panel stack: `vo-board`, `vo-usage`, files, changes.
- `vo-tabs` is also the command router: keys.json binds `vo-tabs.<command>` (agent, project,
  branch, next-step, attention, shortcuts, settings, hide-project, remove-project, panel-vo, panel-usage,
  panel-files, panel-changes)
  and its mod.json lists them in the palette. It sets the Dock badge (agents waiting) and the
  window title.
- `vo-proyectos`: two-line project rows (status; branch, uncommitted count, VO chip), nested
  worktrees, terminals and agents, hover actions, filter; reversible hiding (`shared` key
  `vo.hidden`, pruned when ids are gone); "Quitar de Herdr" = `space.close` after `vo-confirm`;
  agent list (blocked > done > working, pinned first, age; right-click pins) that also sets
  ⌘]/⌘[ order.
- `vo-board`: `vos status --json` for the active project; actions open agent tabs with a VO
  preset as first message, or terminals running `vos verify|pipeline <ticket>`. Agent for the
  actions: shared key `vo.agent`.
- `vo-proyecto` (dialog, modes proyecto/agente) and `vo-branch` (worktree through the shipped
  `worktree` mod) launch Claude, Codex (`--no-daemon`) or Antigravity (`agy`).
- `vo-usage`: Claude/Codex limits from `~/usage-widget/*.json` (read only) and cost from
  `ccusage`; one toast per window reset at 90 %.
- `vo-atajos`: the ⌘/ guide, from `GUIDE` and `SHORTCUTS` in the shared `kit.js`.
- Recent project folders: `shared` key `vo.recentFolders` (newest first, 8 at most).
- Preferences: `vo.json` here (`agents`, `workflow`, `usage`) is the source of truth; `shared`
  key `vo.prefs` is its live copy (`kit.js` `prefs()`, `enabledAgents()`, `savePrefs()`).
  `vo-ajustes` (⌥⌘,, `vo-tabs.settings`) edits both. Every agent picker, the board, Límites and
  the presets read `enabledAgents()`; never list `AGENTS` directly in UI.
- Context per agent: `vo-context.py` here runs from Claude's (`~/.claude/settings.json`) and
  Codex's (`~/.codex/hooks.json`) hooks and writes `~/.local/state/vo-herdr/context/<address>.json`
  (address = `HC_TERMINAL_ID`). `vo-proyectos` reads them every 5 s (`kit.js` `readContext`).
- `kit.js` in every VO mod is a copy of the repo's `app/shared/kit.js` (mods cannot import
  across folders). Change it in the repo.

Escape hatch: `ctrl-alt-shift-escape` (back to `main`). Full undo: the repo's `uninstall.sh`.
