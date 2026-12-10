# Changelog

## Unreleased

- **A model per stage.** Each mode starts the agent on the vo-skills model for its stage
  (`vo config models`): Human in the loop and Autónomo on the implement model, Review on the review
  model, so Claude builds on Sonnet and reviews on Opus (Codex and Antigravity likewise). Project
  overrides win; without `vos` the agent keeps its default model. `npm run check` verifies `--model`
  in each CLI's `--help` and that every agent reviews on a different model than it builds.
- **Autónomo runs the multi-model pipeline.** In a VO project, Autónomo opens `vos pipeline <ticket>
  --agent <agent> --worktree --yes` on the next AFK ticket: every stage is a fresh process on that
  agent's stage model. With extra typed instructions it stays one `vo-harness` session. The board's
  Pipeline button also passes the chosen agent.
- **Agent modes.** A new agent starts in one of three modes, as in the VO skills:
  **Human in the loop** (`vo-implement`: builds with you and asks about decisions and doubts, not about each command), **Autónomo**
  (`vo-harness`: pre-authorized for one ticket, stops at ready-for-review, no push/PR/merge) or
  **Review** (`vo-review`: reads the diff and reports). The mode sets the permission flags
  (Claude `--permission-mode`, Review also denies Edit/Write; Codex `--sandbox` and
  `--ask-for-approval`; Antigravity `--mode`) and the first message. ⌥1–3 picks it in the dialog.
- **Human in the loop asks questions, not approvals.** HITL agents launch with the same
  unattended flags as Autónomo (Claude `--permission-mode auto`, Codex `--ask-for-approval never`,
  Antigravity `--mode auto`), and their first message tells them to ask one question at a time
  about unclear requirements and real decisions, and to stop before credentials, production,
  push or destructive actions.
- **Modes in the sidebar.** Each agent shows its mode tag (HITL, Auto, Review); every project card
  and the Agentes section count agents per mode. Board actions open in their mode (Revisar →
  Review, Implementar → HITL, Pipeline → Autónomo). `scripts/check.mjs` checks every mode flag
  against each installed agent's `--help`.
- **Context counts to the compaction.** «ctx %» now runs to the point where the agent compacts
  by itself: 100 % = compacting. Claude reads `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` (env or
  settings.json); Codex reads `model_auto_compact_token_limit`. Without either, it is the share
  of the whole window, as before. The tooltip shows both: «31 % hasta compactar (a los 400k) ·
  124k de 1M tokens (12 % de la ventana)».
- **The real window.** Claude does not send the window size on every hook, and the hook used to
  guess 200k, so 1M-context models read far too full. Now the window is the reported one, or
  inferred: a session past the guessed window, or past its autocompact point without
  compacting, has the 1M window. The state file says where the window came from (`windowSource`).

## 1.4.0

- **Context per agent.** Every Claude and Codex agent shows how full its context window is,
  in its project card and in the Agentes list: a small bar and `62%`, dim, amber from 60 %, red
  from 80 %. The tooltip says the tokens (`124k de 200k`) and what to do: close the phase and
  `/clear` (Codex: `/new`), or `/compact` if you must keep going. One toast per session at 80 %.
- **How.** `app/hooks/vo-context.py` runs from Claude Code's and Codex's own hooks (session
  start, prompt, after each tool, stop), reads the last model response's input tokens from the
  transcript tail and writes `~/.local/state/vo-herdr/context/<terminal>.json`, keyed by
  Herdr's terminal id. Outside Herdr it does nothing; it never fails the agent.
- **Installer.** Adds the hooks for your enabled agents (yours stay; re-installs never
  duplicate them), backs up `~/.claude/settings.json` and `~/.codex/hooks.json`, and
  `--no-context` leaves them out. Codex asks once to trust a new hook (`/hooks`). Uninstall
  removes only vo-herdr's entries.
- **Ajustes de VO** gets a «Contexto de cada agente» switch. Antigravity has no token data to
  read, so it shows none.

## 1.3.0

Your agents, your panels. Someone who only uses Claude no longer sees Codex or Antigravity
anywhere; someone without vo-skills no longer sees a VO board they can't use.

- **Ajustes de VO (⌥⌘,).** A new dialog turns each agent on or off (it says which ones are
  installed), picks the agent for the board and *¿Qué sigo?*, and turns the VO workflow and the
  Límites panel on or off. Changes apply at once in every part of the window. Also in the
  palette, the welcome toast and a button in the ⌘/ guide.
- **`vo.json`.** Preferences live in `~/.config/herdr-app/vo.json` (`agents`, `workflow`,
  `usage`): readable, editable by hand, backed up and restored like the rest.
- **Only installed agents, from the start.** The installer, and Herdr itself when there is no
  `vo.json`, enable only the agents found on your PATH.
- **Installer flags.** `--agents claude[,codex,agy]`, `--no-vo`, `--no-usage`. Re-running the
  installer keeps your choices unless a flag says otherwise; status hooks are installed only for
  the chosen agents.
- **Dialogs show only your agents.** New agent / project lists your agents plus Terminal, with
  ⌘1–N matching; New branch hides the picker when you use one agent and says which one opens.
  A remembered agent you turned off falls back to one you use (it never launches).
- **Tablero** shows only your agents in its picker (none with one agent). With the VO workflow
  off, the board, the presets, ⌥⌘N, the sidebar chips and the menu item go away and `vos` is
  never run.
- **Límites** shows bars only for your agents with usage windows and a cost line for the rest.
  Off (or with no agent that has limits), its tab button disappears and `ccusage` stops running.
- **Checks.** `npm run check` keeps the installer's agent list in step with `kit.js` and makes
  sure every dialog size a mod uses exists.

## 1.2.0

### Projects sidebar

- **One card per project.** Each project is its own white card with space between them; the
  project on screen has the accent border and an accent bar on its left. No more guessing where one project ends.
- **Agents and terminals apart.** An open card lists its agents and its plain terminals under
  their own small titles ("AGENTES 3", "TERMINALES 2"). Idle agents show a hollow dot.
- **Folded cards summarize** what they hold ("3 agentes · 2 terminales"); the fold arrow moved to
  the card's right edge.

## 1.1.0

A workspace you can read at a glance: every part says what it is, actions show where you need
them, and projects can leave Herdr, not only hide.

### Projects sidebar

1. **Two-line project rows.** Name and live status on top; branch, uncommitted changes (`±N`) and
   the VO chip underneath. Long names are no longer cut to "…" by a row of icons.
2. **Actions on hover.** `+` (new agent) and `⋯` (more) appear on the row under the pointer;
   the archive icon no longer repeats on every row.
3. **Project menu** (right-click or `⋯`): new agent, new branch, VO board, open in Finder,
   rename, hide, remove from Herdr. Keyboard: ↑/↓, ↩, Esc.
4. **Remove a project from Herdr** (menu, ⌥⌘⌫ or the palette). A Spanish confirmation says how
   many terminals close and which agents are busy, that files on disk are untouched, and offers
   "Sólo ocultar" instead.
5. **Terminal and agent menu**: go to it, pin, rename its tab, hide, close. Closing asks only
   when the agent is working or waiting for you.
6. **Project status badge**: a red "N te espera" pill, a spinner while agents work, a green dot
   when one finished — visible even with the project folded.
7. **Quieter rows**: idle terminals show no "inactivo" label, and shells read "Terminal", not
   "zsh".
8. **Filter** (search icon in the header): narrows projects and terminals; Esc clears it.
9. **Empty states that guide**: no projects shows "Abrir carpeta…" with the three key
   shortcuts; a project without terminals offers "abrir un agente".
10. **Section headers** ("PROYECTOS", "AGENTES") share one style, with their count and actions
    (filter, open folder). "Mostrar todo" restores every hidden row at once.

### Agents list

11. **Summary and what each agent is doing**: the header sums up `● waiting ◌ working ✓ done`
    (● jumps to the oldest waiting one) and each row shows the agent's live title under its
    name and project.
12. **Pin and close on hover**, no hidden right-click needed; the section folds and remembers it.

### Header, tabs and dialogs

13. **Brand header** buttons with icons ("Agente", "Proyecto"); the tooltip names the project
    the new agent goes to. The logo opens the guide.
14. **Tabs**: the close button shows on any hovered tab, middle-click closes, and inactive tabs
    say their state in the tooltip.
15. **Agent dialog title names the project** ("Nuevo agente en vo-herdr").
16. **Recent folders** in "Abrir proyecto": one click reopens a project, including one you just
    removed from Herdr.

### VO board

17. **Progress bar**: "N de M tickets hechos" with each status in its color.
18. **Tickets grouped by status**, with the done ones folded behind "Mostrar".

### Guide and commands

19. **⌘/ is now the VO guide**: what each part of the window is for (sidebar, agents, tabs,
    panels), then every shortcut with a search box. A welcome toast points to it once.
20. **New commands**: ⌘⇧H hides the project, ⌥⌘⌫ removes it from Herdr; both in the palette and
    the guide.

### Also

- Two new mods: `vo-menu` (context menus) and `vo-confirm` (Spanish confirmations).
- Hidden rows live in `shared` (`vo.hidden`) so the sidebar, menu and router agree; 1.0's
  hidden list is migrated on first start.

## 1.0.0

First release: the VO Herdr setup as an installable repo, plus 20 improvements over the
hand-made version it started from.

### vo-skills integration

1. **VO board panel** (⌘⇧V). The active project's `.vo/` board from `vos status --json`:
   tickets ordered by urgency, status, last gate result and attempts, waiting-on and stop
   reasons, gate metrics. Refreshes when anything under `.vo/` changes (folder watch), with a
   30 s fallback while the window is visible.
2. **One-click workflow from the board.** *Implementar* (agent with vo-implement), *Verificar*
   (`vos verify <ticket>`), *Pipeline* (`vos pipeline <ticket>`), *Siguiente* (the next ready
   ticket), *Revisar diff* (vo-review), *Proponer vo init* for projects without `.vo/` (the
   agent explains and waits for a yes; nothing is initialized by itself). Pick which agent runs
   the actions from the board's header.
3. **VO chip on every project row**: `⚠ blocked ▸ in progress ✓ for review ○ todo`, with a
   tooltip; a click opens that project's board.
4. **Workflow presets and a first instruction** in the new agent / project dialog. The dialog
   detects `.vo/` and offers *¿Qué sigo?*, *Implementar*, *Verificar*, *Revisar* or *Iniciar
   VO*; the agent gets it as its first message.
5. **Branches from tickets**: the branch dialog lists the project's open tickets
   (`feat/<ticket>`) and conventional prefixes, and shows where the worktree will go.
6. **⌥⌘N asks VO what's next** in a new agent tab of the current project.

### Agents

7. **Finished agents are listed** ("listo"), not only working and blocked ones, ordered
   blocked > done > working.
8. **How long**: each agent shows its time in its state (`te espera · 4 min`), updated every
   minute.
9. **Pinning**: right-click an agent to pin it on top (Herdr's `terminal.pin`, shared by every
   Herdr client). ⌘] / ⌘[ follow the list's order.
10. **⌘J goes to the agent that has waited longest** (blocked first, then finished); the list's
    header shows "N te esperan" as a link too.
11. **Dock badge** with the number of agents waiting for you, and a **window title** with the
    project and that number (visible in Mission Control, ⌘-Tab and time trackers).
12. **Antigravity reports its state**: the installer adds Herdr's `antigravity-cli` status
    integration (it was missing, so `agy` never showed working / waiting).
13. **Codex starts with `--no-daemon`** from every VO launcher. A shared Codex daemon makes later
    sessions use the first terminal's identity and stop with it.
14. **Agent tabs follow the agent's live title** instead of a fixed "Claude" / "Codex" name.

### macOS shortcuts

15. **A ⌘ shortcut system** built around the workflow: ⌘N agent, ⌘O project (Finder's Open),
    ⌘⇧B branch, ⌘J attention, ⌘⇧V / ⌘⇧U / ⌘⇧E / ⌘⇧G panels, ⌥⌘1…9 projects, ⌘R / ⌘⇧R rename,
    ⌘K clear, ⌘↑ / ⌘↓ and ⇧PgUp / ⇧PgDn scrollback. In the dialogs: ⌘1–4 pick the agent,
    ⌘↩ creates.
16. **⌘/ shortcuts sheet** (also on the logo), tooltips that name each shortcut, and eight
    **VO:** commands in the palette, all through one router (`vo-tabs`).

### Projects and cleanup

17. **Uncommitted changes per project** (`±N`) next to the branch.
18. **Cleanup**: one "+ Proyecto" (the sidebar header shows the project count instead of a
    second "+"); the tab bar's "+" opens the VO agent dialog (right-click or "Otros
    programas…" for Pi, OpenCode, Cursor…); ctrl-1…9 (Mission Control's), F2 / ⇧F2, ⌘⇧L and ⌘⇧O
    unbound; palette entries in one place; hidden and collapsed rows of closed projects and
    terminals are forgotten automatically.
19. **Limits panel works anywhere**: `ccusage` from PATH (not only Homebrew's), a clear message
    when a source is missing, and one toast per agent and window when usage passes 90 %.
20. **Branch names validated like git does** (`check-ref-format`: no `..`, `@{`, `//`, control
    characters, leading `-`, trailing `.lock`…) with the error in plain words.

### Also

- `app/shared/kit.js`: one source for agents, states, presets, dialog sizes and shortcuts,
  copied into every mod by the installer (Herdr mods cannot import across folders).
- `scripts/check.mjs`: JSON, syntax and import checks; every routed key and palette command is
  handled; the ⌘/ sheet and keys.json list the same shortcuts; `--herdr` runs `herdr-app check`.
- `install.sh` checks before it changes anything, backs up, merges instead of overwriting and
  switches the layout; `uninstall.sh` restores the setup from before the first install.
- The last agent you picked is remembered in every dialog.
- `vos` pipeline terminals show a VO icon (`programs.json`).
