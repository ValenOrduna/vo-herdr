# vo-herdr

The VO workspace for the [Herdr](https://herdr.dev) app: a layout, eight mods, macOS shortcuts and
a live bridge to the vo-skills workflow (specs, tickets, quality
gate, autonomous pipeline). One command installs it; one command takes it back out.

```sh
git clone https://github.com/ValenOrduna/vo-herdr.git
cd vo-herdr
./install.sh
```

Then press **⌘/** in Herdr to see every shortcut.

## What you get

| Part | What it does |
|---|---|
| **Projects sidebar** (`vo-proyectos`) | Every space is a project: VO board chip (`⚠ blocked ▸ in progress ✓ review ○ todo`), uncommitted changes (`±3`), branch, worktrees nested under their repo, every terminal and agent with live state. Hide rows without closing anything. |
| **Agents list** | Agents that wait for you, finished or are working, most urgent first, with how long (`te espera · 4 min`). Right-click pins one on top. ⌘] / ⌘[ walk this order. |
| **VO board** (`vo-board`, ⌘⇧V) | The active project's `.vo/` board: tickets, status, last gate (PASS/FAIL/BLOCKED), metrics. One click: an agent implements a ticket, `vos verify` runs the gate, `vos pipeline` runs implement → verify → review unattended, an agent reviews the diff or proposes `vo init`. Updates the moment `.vo/` changes. |
| **New agent / project** (⌘N / ⌘O) | Claude, Codex or Antigravity (or a plain terminal), with a first instruction or a VO preset: *¿Qué sigo?*, *Implementar*, *Verificar*, *Revisar*, *Iniciar VO*. |
| **New branch** (⌘⇧B) | A git worktree with an agent in its first tab. Conventional prefixes, VO tickets as branch names, git-correct validation, destination preview. |
| **Limits** (`vo-usage`, ⌘⇧U) | Claude and Codex 5 h and weekly windows, today's cost per agent, a toast when a window passes 90 %. |
| **Shortcuts sheet** (`vo-atajos`, ⌘/) | Every shortcut, grouped. Also on the logo. |
| **Dock and title** | The Dock badge counts agents waiting for you; the window title says the project and how many wait. |

## Shortcuts (macOS)

| | |
|---|---|
| ⌘N | New agent in this project |
| ⌘O | Open a folder as a project |
| ⌘⇧B | New branch (worktree) with an agent |
| ⌥⌘N | Ask VO what's next |
| ⌘J | Go to the agent waiting for you |
| ⌘] / ⌘[ | Next / previous agent |
| ⌘1…9 | Tab 1…9 |
| ⌥⌘1…9 | Project 1…9 |
| ⌘⇧V · ⌘⇧U · ⌘⇧E · ⌘⇧G | VO board · Limits · Files · Changes |
| ⌘T · ⌘W · ⌘R · ⌘⇧R | New terminal · close tab · rename tab · rename project |
| ⌘D · ⌘⇧D · ⌘⇧↩ · ⌥⌘←→↑↓ | Split right · split down · zoom pane · move between panes |
| ⌘K · ⌘F · ⌘↑ / ⌘↓ | Clear · find · top / bottom of the scrollback |
| ⌘P · ⌘⇧P · ⌘, · ⌘? | Find terminal · command palette · settings · Herdr help |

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
  mods/vo-*/             the eight mods (GPUI JavaScript, hot-reloaded by Herdr)
  shared/kit.js          what every mod shares: agents, states, presets, shortcuts, vos access
  keys.json              macOS shortcuts
  programs.json          VO icon for pipeline terminals
  AGENTS.local.md        notes for coding agents working on this Herdr install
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
