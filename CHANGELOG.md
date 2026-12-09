# Changelog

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
