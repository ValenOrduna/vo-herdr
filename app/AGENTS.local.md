# VO workspace (installed by vo-herdr)

This Herdr app runs the VO setup from the `vo-herdr` repo: every project is a space and works
with the vo-skills workflow (`.vo/` specs, tickets, gate evidence). The repo is the source of
truth. Change files there and re-run `./install.sh`; edits made only here are overwritten on the
next install (the installer backs them up to `.vo-herdr-backups/` first).

- Layout `layouts/vo.json` (clone of `main`): Inter / JetBrains Mono, themes paper/graphite,
  amber accent `#F5B94F`. Sidebar: `vo-brand` (logo → shortcuts sheet, + Agente, + Proyecto) and
  `vo-proyectos`. Top bar: `vo-tabs`. Right panel stack: `vo-board`, `vo-usage`, files, changes.
- `vo-tabs` is also the command router: keys.json binds `vo-tabs.<command>` (agent, project,
  branch, next-step, attention, shortcuts, panel-vo, panel-usage, panel-files, panel-changes)
  and its mod.json lists them in the palette. It sets the Dock badge (agents waiting) and the
  window title.
- `vo-proyectos`: projects with VO board chip, uncommitted file count, branch, nested
  worktrees, terminals and agents; reversible hiding (localStorage, pruned when ids are gone);
  agent list (blocked > done > working, pinned first, age; right-click pins) that also sets
  ⌘]/⌘[ order.
- `vo-board`: `vos status --json` for the active project; actions open agent tabs with a VO
  preset as first message, or terminals running `vos verify|pipeline <ticket>`. Agent for the
  actions: shared key `vo.agent`.
- `vo-proyecto` (dialog, modes proyecto/agente) and `vo-branch` (worktree through the shipped
  `worktree` mod) launch Claude, Codex (`--no-daemon`) or Antigravity (`agy`).
- `vo-usage`: Claude/Codex limits from `~/usage-widget/*.json` (read only) and cost from
  `ccusage`; one toast per window reset at 90 %.
- `vo-atajos`: the ⌘/ sheet, from `SHORTCUTS` in the shared `kit.js`.
- `kit.js` in every VO mod is a copy of the repo's `app/shared/kit.js` (mods cannot import
  across folders). Change it in the repo.

Escape hatch: `ctrl-alt-shift-escape` (back to `main`). Full undo: the repo's `uninstall.sh`.
