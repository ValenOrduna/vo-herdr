# vo-herdr

The VO workspace for the [Herdr](https://herdr.dev) app: a layout, eleven mods, macOS shortcuts and
a live bridge to the vo-skills workflow (specs, tickets, quality
gate, autonomous pipeline). One command installs it; one command takes it back out.

```sh
git clone https://github.com/ValenOrduna/vo-herdr.git
cd vo-herdr
./install.sh
```

Then press **⌘/** in Herdr: the guide explains each part of the window and lists every shortcut.
Right-click any project or agent for its actions.

## What you get

| Part | What it does |
|---|---|
| **Projects sidebar** (`vo-proyectos`) | Every space is a project card (the shown one has the accent border): name and live status (waiting / working / done), then branch, uncommitted changes (`±3`) and VO board chip, then its agents and its terminals in two labeled groups. Folded cards summarize what they hold. Worktrees nest under their repo. Hover shows `+` and `⋯`; right-click opens the project menu (agent, branch, board, Finder, rename, hide, **remove from Herdr**). Filter with the search icon. |
| **Agents list** | Every live agent, waiting ones first, with what it's doing and for how long. The header sums them up (`● ◌ ✓`) and folds. Hover to pin or close. ⌘] / ⌘[ walk this order. |
| **Menus and confirmations** (`vo-menu`, `vo-confirm`) | Spanish context menus for projects and terminals. Removing a project says how many terminals close and which agents are busy; files on disk are never touched, and the folder stays in "Recientes". |
| **VO board** (`vo-board`, ⌘⇧V) | The active project's `.vo/` board: a progress bar, tickets grouped by status (done ones folded), status, last gate (PASS/FAIL/BLOCKED), metrics. One click: an agent implements a ticket, `vos verify` runs the gate, `vos pipeline` runs implement → verify → review unattended, an agent reviews the diff or proposes `vo init`. Updates the moment `.vo/` changes. |
| **New agent / project** (⌘N / ⌘O) | Recent folders in one click; Claude, Codex or Antigravity (or a plain terminal), with a first instruction or a VO preset: *¿Qué sigo?*, *Implementar*, *Verificar*, *Revisar*, *Iniciar VO*. |
| **New branch** (⌘⇧B) | A git worktree with an agent in its first tab. Conventional prefixes, VO tickets as branch names, git-correct validation, destination preview. |
| **Limits** (`vo-usage`, ⌘⇧U) | Claude and Codex 5 h and weekly windows, today's cost per agent, a toast when a window passes 90 %. |
| **Guide** (`vo-atajos`, ⌘/) | What each part of the window is for, then every shortcut with a search box. Also on the logo. |
| **Dock and title** | The Dock badge counts agents waiting for you; the window title says the project and how many wait. |
| **Ajustes de VO** (`vo-ajustes`, ⌥⌘,) | Your agents (on/off, installed or not), the agent for the board, and whether to show the VO workflow and Límites. |

## Context per agent

Claude and Codex agents show how much of their context window they've used (`▬ 62%`): amber at
60 %, red and a toast at 80 %, when it's time to close the phase and `/clear` (the VO state lives
in `.vo/`). A small hook (`app/hooks/vo-context.py`, installed into Claude's and Codex's hooks)
reads the transcript and writes one file per Herdr terminal. `./install.sh --no-context` skips it.
Antigravity exposes no token data.

## Only the agents you use

Use only Claude? Then you only see Claude. On install, vo-herdr enables the agents it finds on
your PATH (`claude`, `codex`, `agy`); change it any time with **⌥⌘,** or at install time:

```sh
./install.sh --agents claude          # only Claude: no Codex or Antigravity buttons anywhere
./install.sh --agents claude,codex    # Claude and Codex
./install.sh --no-vo                  # no vo-skills: hide the board, presets and ⌥⌘N
./install.sh --no-usage               # hide the Límites panel
```

The choice lives in `~/.config/herdr-app/vo.json` and survives re-installs:

```json
{ "agents": ["claude"], "workflow": true, "usage": true }
```

## Shortcuts (macOS)

| | |
|---|---|
| ⌘N | New agent in this project |
| ⌘O | Open a folder as a project |
| ⌘⇧B | New branch (worktree) with an agent |
| ⌥⌘N | Ask VO what's next |
| ⌘⇧H · ⌥⌘⌫ | Hide the project · remove it from Herdr (asks first) |
| ⌘J | Go to the agent waiting for you |
| ⌘] / ⌘[ | Next / previous agent |
| ⌘1…9 | Tab 1…9 |
| ⌥⌘1…9 | Project 1…9 |
| ⌘⇧V · ⌘⇧U · ⌘⇧E · ⌘⇧G | VO board · Limits · Files · Changes |
| ⌘T · ⌘W · ⌘R · ⌘⇧R | New terminal · close tab · rename tab · rename project |
| ⌘D · ⌘⇧D · ⌘⇧↩ · ⌥⌘←→↑↓ | Split right · split down · zoom pane · move between panes |
| ⌘K · ⌘F · ⌘↑ / ⌘↓ | Clear · find · top / bottom of the scrollback |
| ⌘P · ⌘⇧P · ⌘, · ⌘? | Find terminal · command palette · settings · Herdr help |
| ⌥⌘, | Ajustes de VO: your agents and panels |

`ctrl-1…9` go back to the terminal (and to Mission Control). The full list lives in
[`app/keys.json`](app/keys.json); every palette command starts with **VO:**.

## Requirements

- macOS with the [Herdr app](https://herdr.dev) (`herdr-app`). The `herdr` CLI is optional; it
  installs the agent status hooks.
- `python3` (comes with the Xcode command line tools).
- Optional: vo-skills (the `vos` CLI) for the VO board and presets,
  [`ccusage`](https://github.com/ryoppippi/ccusage) for cost, `~/usage-widget/` JSON files for
  limits. Without them the panels say what's missing.

## Install options

```sh
./install.sh --dry-run             # show what would change
./install.sh --keep-keys           # keep your own keys.json
./install.sh --no-integrations     # skip Herdr's agent status hooks
./install.sh --worktrees ~/Code/wt # where new worktrees go
./install.sh --agents claude       # the agents you use (default: the installed ones)
./install.sh --no-vo --no-usage    # hide the VO workflow / the Límites panel
./install.sh --no-context          # no context hooks, no "ctx %" in the sidebar
./uninstall.sh                     # restore your setup from before vo-herdr
./uninstall.sh --list              # list backups
```

The installer checks every mod with `herdr-app check` before touching anything, backs up what
it replaces to `~/.config/herdr-app/.vo-herdr-backups/<time>/`, merges `programs.json` and
`settings.json` instead of overwriting them, keeps your own notes in `AGENTS.local.md`, installs
Herdr's status hooks for the agents you have (Claude, Codex, Antigravity, OpenCode) and switches
the window to the VO layout. `ctrl-alt-shift-escape` always brings back Herdr's default layout.

## Repo layout

```
app/
  layouts/vo.json        the window: sidebar, tab bar, panel stack, theme, fonts
  mods/vo-*/             the eleven mods (GPUI JavaScript, hot-reloaded by Herdr)
  shared/kit.js          what every mod shares: agents, preferences, states, presets, shortcuts, vos access
  keys.json              macOS shortcuts
  programs.json          VO icon for pipeline terminals
  AGENTS.local.md        notes for coding agents working on this Herdr install
  hooks/vo-context.py    Claude/Codex hook: context window per Herdr terminal
scripts/check.mjs        static checks (JSON, syntax, imports, commands ↔ keys ↔ sheet)
install.sh, uninstall.sh
```

Herdr mods can't import across mod folders, so `install.sh` copies `app/shared/kit.js` into each
mod. Change things in this repo, run `npm run check:herdr`, then `./install.sh`.

## Develop

```sh
npm run check         # static checks, no Herdr needed
npm run check:herdr   # plus herdr-app check on every mod
```

See [CHANGELOG.md](CHANGELOG.md) for what changed.

## License

MIT
