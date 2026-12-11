// vo-kit: what every VO mod shares (agents, states, shortcuts, VO board access, helpers).
// Herdr mods cannot import across mod folders, so install.sh copies this file into each
// mods/vo-*/ folder as ./kit.js. Edit it here, in app/shared/kit.js, never in a mod.
import { exec, home, appHome, run, shared, setShared, openOverlay, spaces, panes, agents, readTextFile, writeTextFile, notify } from "herdr";

// Every agent VO knows how to launch. Codex runs with --no-daemon: a shared Codex daemon would
// make later sessions use the first terminal's identity and stop with it. `limits`: the Límites
// panel has usage windows for it. `usage`: its key in ccusage's per-agent cost. `taskFlag`: the
// flag that carries the first message, for an agent that rejects it as a bare argument (Herdr's
// default): `agy "text"` exits with "unexpected argument" and leaves only the shell.
export const AGENTS = [
  { key: "claude", name: "Claude", color: "#D97757", argv: ["claude"], limits: true, usage: "claude" },
  { key: "codex", name: "Codex", color: "#10A37F", argv: ["codex", "--no-daemon"], limits: true, usage: "codex" },
  { key: "agy", name: "Antigravity", color: "#4285F4", argv: ["agy"], limits: false, usage: "antigravity", taskFlag: "--prompt-interactive" },
];
export const SHELL = { key: "shell", name: "Terminal", color: "#8A8D93", argv: null };

// ---------------------------------------------------------------------------------------------
// Preferences: which agents this person uses and which VO parts they want. The file
// `<appHome>/vo.json` is the source of truth (the installer writes it, people may edit it,
// the ⌥⌘, dialog saves it); `shared("vo.prefs")` is its live copy every mod reads.
//   { "agents": ["claude"], "workflow": true, "usage": true, "context": true }
export const PREFS_KEY = "vo.prefs";
const PREFS_SEED = "vo.prefs.file"; // the file text last applied, so a hand edit is picked up once
export const prefsPath = () => `${appHome()}/vo.json`;

export function normalizePrefs(v) {
  const keys = Array.isArray(v?.agents) ? v.agents.filter((k) => AGENTS.some((a) => a.key === k)) : null;
  return {
    agents: keys && keys.length ? [...new Set(keys)] : null, // null: every agent
    workflow: v?.workflow !== false, // VO board, presets, ⌥⌘N, board chips (needs vo-skills)
    usage: v?.usage !== false,       // Límites panel
    context: v?.context !== false,   // "ctx %" per agent in the sidebar (hooks: app/hooks/vo-context.py)
  };
}
export const prefs = () => normalizePrefs(shared(PREFS_KEY));

// The agents this person uses, in AGENTS order. Never empty.
export function enabledAgents() {
  const keys = prefs().agents;
  const list = keys ? AGENTS.filter((a) => keys.includes(a.key)) : AGENTS;
  return list.length ? list : [AGENTS[0]];
}
// A known key among the enabled agents, else the first enabled one: a disabled agent never launches.
export const agentByKey = (key) => enabledAgents().find((a) => a.key === key) ?? enabledAgents()[0];
// The agent for the board's actions and "¿Qué sigo?".
export const preferredAgent = () => agentByKey(shared("vo.agent"));
// Límites makes sense only with an agent that has usage windows.
export const usageOn = () => prefs().usage && enabledAgents().some((a) => a.limits);

const prefsText = (p) => `${JSON.stringify({ agents: p.agents ?? AGENTS.map((a) => a.key), workflow: p.workflow, usage: p.usage, context: p.context }, null, 2)}\n`;

// Saves preferences: live at once, then to vo.json (a failed write keeps the live copy).
export async function savePrefs(patch) {
  const next = normalizePrefs({ ...prefs(), ...patch });
  setShared(PREFS_KEY, next);
  const text = prefsText(next);
  setShared(PREFS_SEED, text);
  try {
    const current = await readTextFile(prefsPath());
    if (current !== text) await writeTextFile(prefsPath(), text, current);
  } catch {}
  return next;
}

// Is a program on this person's PATH? (exec runs with their real environment.)
export async function installed(bin) {
  try { return (await exec("/bin/sh", ["-c", `command -v ${bin}`], { timeout: 5000 })).code === 0; }
  catch { return false; }
}

// ---------------------------------------------------------------------------------------------
// Context window per agent terminal, written by the Claude/Codex hooks (app/hooks/vo-context.py)
// to ~/.local/state/vo-herdr/context/<address>.json: { agent, tokens, window, windowPct, compactAt, pct, at }.
// `pct` runs to the point where the agent compacts by itself (100 = compacting), else to the full window.
export const contextPath = (address) => `${home()}/.local/state/vo-herdr/context/${address}.json`;
export const CONTEXT_WARN = 60;  // amber: finish the phase soon
export const CONTEXT_ALERT = 80; // red and one toast: clear or compact now
export async function readContext(address) {
  try {
    const text = await readTextFile(contextPath(address));
    const c = text ? JSON.parse(text) : null;
    return c && typeof c.pct === "number" ? c : null;
  } catch { return null; }
}
const kTokens = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n ?? 0));
const kWindow = (n) => (n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : kTokens(n));
// "Contexto: 31 % hasta compactar (a los 400k) · 124k de 1M tokens (12 % de la ventana)", plus what to do.
export function contextTip(c) {
  const used = `${kTokens(c.tokens)} de ${kWindow(c.window)} tokens`;
  const what = c.compactAt
    ? `Contexto: ${Math.round(c.pct)} % hasta compactar (a los ${kTokens(c.compactAt)}) · ${used} (${Math.round(c.windowPct ?? c.pct)} % de la ventana)`
    : `Contexto: ${used} (${Math.round(c.pct)} %)`;
  const clear = c.agent === "codex" ? "/new" : "/clear";
  if (c.pct >= CONTEXT_ALERT) return `${what}. Terminá la fase y hacé ${clear}, o /compact si tenés que seguir.`;
  if (c.pct >= CONTEXT_WARN) return `${what}. Buen momento para cerrar la fase; el estado vive en .vo/.`;
  return what;
}

// Startup: apply vo.json when it changed since last time; with no file and no saved choice,
// enable only the agents installed here, so nobody sees buttons for tools they don't have.
export async function loadPrefs() {
  let text = null;
  try { text = await readTextFile(prefsPath()); } catch {}
  if (text != null) {
    if (text === shared(PREFS_SEED)) return;
    try { setShared(PREFS_KEY, normalizePrefs(JSON.parse(text))); setShared(PREFS_SEED, text); } catch {}
    return;
  }
  if (shared(PREFS_KEY)) { await savePrefs({}); return; }
  const found = [];
  for (const a of AGENTS) if (await installed(a.argv[0])) found.push(a.key);
  await savePrefs({ agents: found.length ? found : null, workflow: await installed("vos") });
}

// How a running terminal is recognized, for icons and names.
export const KINDS = [
  { re: /claude/, name: "Claude", icon: "claude" },
  { re: /codex/, name: "Codex", icon: "codex" },
  { re: /\bagy\b|antigravity/, name: "Antigravity", icon: "gemini", tint: "#4285F4" },
  { re: /gemini/, name: "Gemini", icon: "gemini", tint: "#4285F4" },
  { re: /\bvos?\b|vos\.mjs/, name: "VO", icon: "vo", tint: "#F5B94F" },
];
export const kindOf = (p) => {
  const hay = `${p.program?.key ?? ""} ${p.program?.name ?? ""} ${p.app ?? ""}`.toLowerCase();
  return KINDS.find((k) => k.re.test(hay)) ?? null;
};
export const iconPath = (kind) => (kind.icon === "vo" ? "mods/vo-brand/vo.svg" : `icons/${kind.icon}.svg`);

// Agent states, most urgent first.
export const STATE = {
  blocked: { label: "te espera", tone: "blocked", rank: 0 },
  done: { label: "listo", tone: "done", rank: 1 },
  working: { label: "trabajando", tone: "working", rank: 2 },
  idle: { label: "inactivo", tone: null, rank: 3 },
};
export const rank = (status) => STATE[status]?.rank ?? 9;

// Dialog sizes, so every caller opens the same dialog at the same size.
export const DIALOG = {
  proyecto: { width: 580, height: 660 },
  agente: { width: 560, height: 540 },
  rama: { width: 500, height: 430 },
  confirm: { width: 460, height: 250 },
  guide: { width: 820, height: 680 },
  ajustes: { width: 520, height: 580 },
};

// Workflow presets: the first message an agent gets. {ticket} is filled in when known.
export const PRESETS = [
  { key: "libre", label: "Libre", task: "" },
  { key: "next", label: "¿Qué sigo?", task: "Use the vo skill: read .vo/ and tell me the next step for this project." },
  { key: "implement", label: "Implementar", task: "Use vo-implement to build ticket {ticket}.", needsTicket: true },
  { key: "verify", label: "Verificar", task: "Use vo-verify on ticket {ticket} and report PASS, FAIL or BLOCKED.", needsTicket: true },
  { key: "review", label: "Revisar", task: "Use vo-review on the current diff (Spec, Standards, Safety) for {ticket}." },
  { key: "init", label: "Iniciar VO", task: "This project has no .vo/ yet. Use the vo skill: explain what `vo init` creates and wait for my yes.", noVo: true },
];
export const presetTask = (preset, ticket) => preset.task
  .replace(" for {ticket}", ticket ? ` for ticket ${ticket}` : "")
  .replace("{ticket}", ticket ?? "the next todo ticket");

// ---------------------------------------------------------------------------------------------
// Agent modes: how much a new agent may do on its own, as in the VO skills.
//   hitl   → vo-implement: human in the loop; builds with you and asks about decisions and doubts,
//            not about each command (commands run with the agent's own safety checks).
//   auto   → in a VO project, `vos pipeline`: implement → verify → review unattended, each stage a
//            fresh process on its own model; otherwise vo-harness in one session. Stops at ready-for-review.
//   review → vo-review: reads the diff and reports; file edits are blocked where the agent allows it.
// The mode is fixed at launch (the permission flags go on the agent's command line), so a tab
// keeps the mode it was opened with. `vo.modes` maps tab id → { mode, agent, at }.
export const MODES = [
  { key: "hitl", label: "Human in the loop", tag: "HITL", color: "#2F9E6E", skill: "vo-implement",
    hint: "Construye con vos: te pregunta lo que no entiende y las decisiones, no cada comando." },
  { key: "auto", label: "Autónomo", tag: "Auto", color: "#8B5CF6", skill: "vo-harness",
    hint: "Le das la tarea y trabaja solo: arma su spec y sus tickets, implementa, verifica y revisa. Frena en «para revisar»: sin push, PR ni merge." },
  { key: "review", label: "Review", tag: "Review", color: "#0EA5E9", skill: "vo-review",
    hint: "Revisa el diff en Spec, Standards y Safety. Solo lee: no edita archivos." },
];
export const modeByKey = (key) => MODES.find((m) => m.key === key) ?? null;

// Permission flags per agent and mode. Claude: --permission-mode (auto runs without asking, with
// its safety checks); review also denies the editing tools. Codex: sandbox + approval policy.
// HITL uses the same unattended flags as auto: the human is in the loop for questions and
// decisions (HITL_RULES in the first message), not for approving each command.
// Antigravity: --mode. An agent missing here launches without flags in every mode.
export const MODE_ARGS = {
  claude: {
    hitl: ["--permission-mode", "auto"],
    auto: ["--permission-mode", "auto"],
    review: ["--permission-mode", "auto", "--disallowed-tools", "Edit Write NotebookEdit"],
  },
  codex: {
    hitl: ["--sandbox", "workspace-write", "--ask-for-approval", "never"],
    auto: ["--sandbox", "workspace-write", "--ask-for-approval", "never"],
    review: ["--sandbox", "read-only", "--ask-for-approval", "never"],
  },
  agy: {
    hitl: ["--mode", "auto"],
    auto: ["--mode", "auto"],
    review: ["--mode", "plan"],
  },
};
export const modeArgv = (agent, mode) => (agent?.argv ? [...agent.argv, ...(MODE_ARGS[agent.key]?.[mode] ?? [])] : null);

// Stage models: each mode starts on the model vo-skills sets for its stage and agent
// (`vo config models`): Human in the loop and Autónomo build (implement), Review reviews. So Claude
// builds on Sonnet and reviews on Opus, and Codex and Antigravity likewise with their own models.
// Read from `vos config models list --json` in the project folder, so project overrides win.
// Without vos, or when it fails, the agent starts on its own default model.
export const MODE_STAGE = { hitl: "implement", auto: "implement", review: "review" };
export const VO_AGENT = { claude: "claude", codex: "codex", agy: "antigravity" };
export function stageModel(table, agentKey, mode) {
  const stage = MODE_STAGE[mode];
  const model = (table?.stages ?? []).find((s) => s.stage === stage)?.models?.[VO_AGENT[agentKey]]?.model;
  return typeof model === "string" && model && model !== "inherit" ? model : null;
}
const MODEL_TTL_MS = 60000;
const modelTables = new Map(); // folder → { at, table }
async function modelTable(folder) {
  const hit = modelTables.get(folder);
  if (hit && Date.now() - hit.at < MODEL_TTL_MS) return hit.table;
  let table = null;
  try { table = JSON.parse(await vos(["config", "models", "list", "--json"], folder || undefined, 8000)); } catch { table = null; }
  modelTables.set(folder, { at: Date.now(), table });
  return table;
}
export async function modeModel(agentKey, mode, folder) {
  if (!MODE_STAGE[mode] || !VO_AGENT[agentKey] || !prefs().workflow) return null;
  return stageModel(await modelTable(folder || ""), agentKey, mode);
}

// What a Human in the loop agent asks the person, and what it does not.
export const HITL_RULES = "Human in the loop: do not ask me to approve commands or file edits; run them yourself. "
  + "Ask me, one question at a time, when something is unclear, when a requirement is ambiguous, "
  + "or when a decision has real tradeoffs (design, scope, naming, behavior). "
  + "Stop and ask before credentials, production actions, pushing, or anything destructive or hard to undo.";

/**
 * The first message for an agent in a mode, or { error } when the mode cannot start.
 *   typed: what the person wrote; preset: a PRESETS entry (Human in the loop only); ticket: a known ticket;
 *   vo: true when the folder has .vo/ and the VO workflow is on.
 */
export function modeTask(mode, { typed = "", preset = null, ticket = null, vo = false } = {}) {
  typed = typed.trim();
  if (mode === "auto") {
    const rules = "Stop at ready-for-review: no push, PR or merge. Stop and ask only for credentials, production actions or a BLOCKED gate.";
    if (!typed) return { error: "Un agente autónomo necesita una tarea: escribila abajo y arranca solo." };
    if (vo) {
      return { task: `You are fully autonomous and pre-authorized for this run: never ask me questions or for confirmation. Do not read or pick up existing tickets (no vo next); this task is your only input.\n`
        + `Do it end to end yourself: 1) write the spec (vo-spec), 2) split it into your own tracer-bullet tickets (vo-tickets, mode AFK), 3) implement each with vo-harness on an isolated branch, with vo-verify and vo-review. ${rules}\nTask: ${typed}` };
    }
    return { task: `Work on this task autonomously until it is done, without asking me to confirm each step. Check your work with the project's tests. ${rules}\nTask: ${typed}` };
  }
  if (mode === "review") {
    const base = vo || ticket
      ? `Use vo-review on the current diff (Spec, Standards, Safety)${ticket ? ` for ticket ${ticket}` : ""}.`
      : "Review the current git diff on three separate axes: Spec, Standards and Safety. Cite file and line for every finding.";
    return { task: `${base} This session is read-only: report findings, do not edit files.${typed ? `\nFocus: ${typed}` : ""}` };
  }
  const base = typed || (preset?.task ? presetTask(preset, ticket) : "");
  return { task: base ? `${base}\n${HITL_RULES}` : undefined };
}

// Tab ids per space, to find the tab a command just opened.
const tabIds = () => new Set(spaces().flatMap((s) => (s.tabs ?? []).map((t) => t.id)));
export const MODES_KEY = "vo.modes";
const PENDING_KEY = "vo.modes.pending";
export const tabModes = () => {
  const v = shared(MODES_KEY);
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
};
export const tabMode = (tabId) => modeByKey(tabModes()[tabId]?.mode);

/**
 * Opens an agent in a mode: a new tab in `space`, or a new space when `newSpace` is given
 * ({ name, folder }). Records the new tab's mode; when the tab is not there yet, leaves a
 * pending claim that resolveModes() settles (the sidebar calls it on its timer).
 */
export async function launchAgentTab({ agent, mode, task, space, folder, name, newSpace, argv: fixed = null }) {
  let argv = fixed ?? (mode ? modeArgv(agent, mode) : agent.argv);
  if (!fixed && argv && mode) {
    const where = folder || newSpace?.folder || placeOf(spaces().find((s) => s.id === space), panes());
    const model = await modeModel(agent.key, mode, where);
    if (model) argv = [...argv, "--model", model];
  }
  if (argv && task && agent.taskFlag) { argv = [...argv, agent.taskFlag, task]; task = undefined; }
  const before = [...tabIds()];
  const launch = argv ? { argv, ...(task ? { task } : {}) } : {};
  if (newSpace) run("space.new", { name: newSpace.name, folder: newSpace.folder, tab: agent.name, ...launch });
  else run("tab.new", { space, folder: folder || undefined, ...(name ? { name } : {}), ...launch });
  if (!mode) return;
  const pending = Array.isArray(shared(PENDING_KEY)) ? shared(PENDING_KEY) : [];
  setShared(PENDING_KEY, [...pending, { before, space: newSpace ? null : space ?? null, mode, agent: agent.key, at: Date.now() }]);
  resolveModes();
}

/**
 * Autónomo in a VO project: a tab running `vos pipeline <ticket> --agent <agent>`, so every stage
 * is a fresh process on this agent's model for it (Claude: Sonnet implements, Opus reviews).
 * Choosing Autónomo is the human approval, so it passes --yes; --worktree keeps the work on its
 * own branch. Without a ticket it takes the next AFK one. Problems show as a notification.
 */
export async function launchPipelineTab({ agent, ticket, space, folder, newSpace }) {
  const warn = (title) => notify({ title, level: "warning", timeout: 6000 });
  const voAgent = VO_AGENT[agent?.key];
  if (!voAgent) return warn("El pipeline necesita Claude, Codex o Antigravity.");
  let id = ticket;
  if (!id) {
    let next = null;
    try { next = JSON.parse(await vos(["next", "--afk", "--json"], folder || newSpace?.folder || undefined)); }
    catch (e) { return warn(`No pude leer el próximo ticket: ${String(e?.message ?? e).slice(0, 120)}`); }
    id = next?.id;
    if (!id) return warn(`Sin ticket para el pipeline: ${next?.reason ?? "no hay tickets AFK"}.`);
  }
  const argv = ["vos", "pipeline", id, "--agent", voAgent, "--worktree", "--yes"];
  await launchAgentTab({ agent, mode: "auto", argv, space, folder, newSpace, name: `${agent.name} · pipeline ${id}` });
}

/** Gives each pending claim the newest tab that appeared after it (in its space, if it named one). */
export function resolveModes() {
  const pending = Array.isArray(shared(PENDING_KEY)) ? shared(PENDING_KEY) : [];
  if (!pending.length) return;
  const modes = { ...tabModes() };
  const left = [];
  for (const claim of pending) {
    const was = new Set(claim.before);
    const fresh = spaces()
      .filter((s) => !claim.space || s.id === claim.space)
      .flatMap((s) => (s.tabs ?? []).map((t) => t.id))
      .filter((id) => !was.has(id) && !modes[id]);
    if (fresh.length) modes[fresh[fresh.length - 1]] = { mode: claim.mode, agent: claim.agent, at: claim.at };
    else if (Date.now() - claim.at < 30000) left.push(claim); // give the app a moment; then drop it
  }
  setShared(MODES_KEY, modes);
  setShared(PENDING_KEY, left);
}

/** Forgets the modes of tabs that are gone (only when the app reports spaces at all). */
export function pruneModes() {
  const all = spaces();
  if (!all.length) return;
  const live = tabIds();
  const modes = tabModes();
  const kept = Object.fromEntries(Object.entries(modes).filter(([id]) => live.has(id)));
  if (Object.keys(kept).length !== Object.keys(modes).length) setShared(MODES_KEY, kept);
}

// macOS shortcuts. keys.json binds them; scripts/check.mjs keeps both in step.
export const SHORTCUTS = [
  { group: "Agentes y proyectos", items: [
    ["cmd-n", "⌘N", "Nuevo agente en el proyecto"],
    ["cmd-o", "⌘O", "Abrir carpeta como proyecto"],
    ["cmd-shift-b", "⌘⇧B", "Nueva rama (worktree) con agente"],
    ["cmd-alt-n", "⌥⌘N", "Preguntarle a VO qué sigue"],
    ["cmd-shift-h", "⌘⇧H", "Ocultar el proyecto de la barra"],
    ["cmd-alt-backspace", "⌥⌘⌫", "Quitar el proyecto de Herdr"],
    ["cmd-j", "⌘J", "Ir al agente que te espera"],
    ["cmd-]", "⌘]", "Agente siguiente"],
    ["cmd-[", "⌘[", "Agente anterior"],
    ["cmd-t", "⌘T", "Nueva terminal"],
  ] },
  { group: "Navegación", items: [
    ["cmd-1", "⌘1…9", "Ir a la pestaña 1…9"],
    ["cmd-alt-1", "⌥⌘1…9", "Ir al proyecto 1…9"],
    ["cmd-shift-]", "⌘⇧]", "Pestaña siguiente"],
    ["cmd-shift-[", "⌘⇧[", "Pestaña anterior"],
    ["cmd-alt-]", "⌥⌘]", "Proyecto siguiente"],
    ["cmd-alt-[", "⌥⌘[", "Proyecto anterior"],
    ["cmd-p", "⌘P", "Buscar terminales"],
    ["cmd-shift-p", "⌘⇧P", "Paleta de comandos"],
  ] },
  { group: "Paneles", items: [
    ["cmd-shift-v", "⌘⇧V", "Tablero VO"],
    ["cmd-shift-u", "⌘⇧U", "Límites de uso"],
    ["cmd-shift-e", "⌘⇧E", "Archivos"],
    ["cmd-shift-g", "⌘⇧G", "Cambios (git)"],
    ["cmd-b", "⌘B", "Mostrar u ocultar la barra lateral"],
  ] },
  { group: "Divisiones", items: [
    ["cmd-d", "⌘D", "Dividir a la derecha"],
    ["cmd-shift-d", "⌘⇧D", "Dividir hacia abajo"],
    ["cmd-shift-enter", "⌘⇧↩", "Maximizar el panel"],
    ["cmd-alt-left", "⌥⌘←→↑↓", "Moverse entre paneles"],
    ["cmd-shift-w", "⌘⇧W", "Cerrar el panel"],
  ] },
  { group: "Ventana", items: [
    ["cmd-r", "⌘R", "Renombrar pestaña"],
    ["cmd-shift-r", "⌘⇧R", "Renombrar proyecto"],
    ["cmd-w", "⌘W", "Cerrar pestaña"],
    ["cmd-/", "⌘/", "Guía y atajos de VO"],
    ["cmd-shift-/", "⌘?", "Ayuda de Herdr"],
    ["cmd-alt-,", "⌥⌘,", "Ajustes de VO: agentes y paneles"],
    ["cmd-,", "⌘,", "Ajustes de Herdr"],
  ] },
  { group: "Terminal", items: [
    ["cmd-k", "⌘K", "Limpiar la pantalla"],
    ["cmd-f", "⌘F", "Buscar en la terminal"],
    ["cmd-up", "⌘↑ ⌘↓", "Ir al principio o al final"],
    ["cmd-left", "⌘← ⌘→", "Inicio o fin de línea"],
    ["alt-left", "⌥← ⌥→", "Palabra anterior o siguiente"],
  ] },
];

// "ahora", "4 min", "2 h", "3 d" since an epoch-ms time.
export const ago = (at, now = Date.now()) => {
  if (!at) return "";
  const min = Math.max(0, Math.floor((now - at) / 60000));
  if (min < 1) return "ahora";
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h`;
  return `${Math.floor(min / 1440)} d`;
};

export const baseName = (path) => String(path || "").replace(/\/+$/, "").split("/").pop() || "";
export const tilde = (path) => {
  const h = home();
  return h && String(path || "").startsWith(h) ? `~${path.slice(h.length)}` : String(path || "");
};

// Git rules for a branch name (git check-ref-format), in Spanish for the dialog.
export function branchError(name) {
  if (!name) return "Escribí un nombre de rama.";
  if (/\s/.test(name)) return "Sin espacios: usá guiones.";
  if (/[~^:?*[\\\x00-\x1f\x7f]/.test(name)) return "No puede tener ~ ^ : ? * [ ni \\.";
  if (name.includes("..") || name.includes("@{") || name.includes("//")) return "No puede tener '..', '@{' ni '//'.";
  if (/^[-/.]|[/.]$|\.lock$|\/\./.test(name)) return "No puede empezar con - / . ni terminar en / . o .lock.";
  if (name === "@") return "'@' no es un nombre válido.";
  return "";
}

// The vo CLI (vo-skills). `vo` is often a shell function, so call the `vos` binary.
const VOS = ["vos", "/opt/homebrew/bin/vos", "/usr/local/bin/vos"];
export async function vos(args, cwd, timeout = 20000) {
  let last = null;
  for (const bin of VOS) {
    try {
      const r = await exec(bin, args, { cwd, timeout });
      if (r.code === 0) return r.stdout;
      last = new Error((r.stderr || r.stdout || `vos ${args[0]} failed`).trim().split("\n").pop());
      break; // the binary ran and failed: another path would fail the same way
    } catch (e) { last = e; }
  }
  throw last ?? new Error("vos not found");
}

// The repo root of a folder, or null when it is not in git.
export async function gitRoot(dir) {
  if (!dir) return null;
  try {
    const r = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: dir, timeout: 5000 });
    return r.code === 0 ? r.stdout.trim() : null;
  } catch { return null; }
}

// The VO board of a project: null when it has no .vo/.
export async function board(root) {
  if (!root) return null;
  try {
    const probe = await exec("/bin/test", ["-d", `${root}/.vo`], { timeout: 3000 });
    if (probe.code !== 0) return null;
  } catch { return null; }
  return JSON.parse(await vos(["status", "--json"], root));
}

// Where new terminals of a space start: its focused pane's folder, else its own folder.
export function placeOf(space, panes) {
  const tabs = new Set((space?.tabs ?? []).map((t) => t.id));
  const own = panes.filter((p) => tabs.has(p.tab) && p.cwd);
  return (own.find((p) => p.focused) ?? own[0])?.cwd || space?.folder || "";
}

// ---------------------------------------------------------------------------------------------
// Hidden rows of the sidebar (display only: hiding never closes anything). Kept in `shared` so
// the sidebar, the context menu and the router all see the same list.
export const HIDDEN_KEY = "vo.hidden";
const idSet = (v) => new Set(Array.isArray(v) ? v.filter((id) => typeof id === "string") : []);
export function readHidden() {
  const v = shared(HIDDEN_KEY);
  return { spaces: idSet(v?.spaces), terminals: idSet(v?.terminals) };
}
export function writeHidden(h) {
  setShared(HIDDEN_KEY, { spaces: [...h.spaces], terminals: [...h.terminals] });
}
export function setHidden(type, id, hide) {
  const h = readHidden();
  const set = type === "space" ? h.spaces : h.terminals;
  if (hide) set.add(id); else set.delete(id);
  writeHidden(h);
}

// A terminal's display name: the agent it runs, its program, else "Terminal" (never "zsh").
const SHELLS = /^(zsh|bash|fish|sh|nu|pwsh|powershell|cmd|tcsh|ksh|dash)$/i;
export function terminalName(p, kind = kindOf(p)) {
  if (kind) return kind.name;
  const prog = p.program?.name;
  if (prog && !SHELLS.test(prog) && !p.program?.shell) return prog;
  return "Terminal";
}

// Context menu for a project row or a terminal/agent row (mods/vo-menu).
export function openMenu(kind, target) {
  // The project menu loses its board item when the VO workflow is off.
  const height = kind === "project" ? (prefs().workflow ? 372 : 342) : 236;
  openOverlay({ mod: "vo-menu", kind: "popup", at: "pointer", width: 250, height, props: { kind, target } });
}

// What a project holds right now, for the confirmation text.
export function spaceLoad(space) {
  const tabs = new Set((space?.tabs ?? []).map((t) => t.id));
  const terms = panes().filter((p) => tabs.has(p.tab) && p.terminal);
  const live = agents().filter((a) => a.space === space?.id);
  return {
    terminals: terms.length,
    working: live.filter((a) => a.status === "working").length,
    waiting: live.filter((a) => a.status === "blocked").length,
  };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// "Quitar de Herdr": closes the space and its terminals; the folder on disk stays as it is.
export function confirmRemoveProject(spaceId) {
  const space = spaces().find((s) => s.id === spaceId) ?? spaces().find((s) => s.active);
  if (!space) return;
  const load = spaceLoad(space);
  // Keep its folder among the recent ones, so ⌘O brings it back in one click.
  const folder = placeOf(space, panes());
  const recent = Array.isArray(shared("vo.recentFolders")) ? shared("vo.recentFolders") : [];
  if (folder) setShared("vo.recentFolders", [folder, ...recent.filter((f) => f !== folder)].slice(0, 8));
  const busy = [
    load.working ? plural(load.working, "agente trabajando", "agentes trabajando") : "",
    load.waiting ? plural(load.waiting, "agente esperándote", "agentes esperándote") : "",
  ].filter(Boolean).join(" y ");
  openOverlay({
    mod: "vo-confirm", kind: "dialog", ...DIALOG.confirm,
    props: {
      title: `¿Quitar «${space.name}» de Herdr?`,
      detail: [
        `${load.terminals === 1 ? "Se cierra" : "Se cierran"} ${plural(load.terminals, "terminal", "terminales")}${busy ? ` (${busy})` : ""}.`,
        "La carpeta y tus archivos no se tocan.",
        "La volvés a abrir con ⌘O, en «Recientes».",
      ],
      danger: true,
      yes: { label: "Quitar de Herdr", command: { name: "space.close", args: { id: space.id, confirmed: true } } },
      alt: { label: "Sólo ocultar", hide: { type: "space", id: space.id } },
    },
  });
}

// Closing one terminal: asks only when an agent is busy or waiting in it.
export function closeTerminal(pane, terminal, name) {
  const a = agents().find((x) => x.address === terminal);
  const busy = a && (a.status === "working" || a.status === "blocked");
  if (!busy) { run("pane.close", { pane }); return; }
  openOverlay({
    mod: "vo-confirm", kind: "dialog", ...DIALOG.confirm,
    props: {
      title: `¿Cerrar ${name}?`,
      detail: a.status === "working"
        ? ["Este agente está trabajando.", "Si lo cerrás, se corta lo que está haciendo."]
        : ["Este agente te está esperando.", "Si lo cerrás, se pierde la conversación abierta."],
      danger: true,
      yes: { label: "Cerrar", command: { name: "pane.close", args: { pane } } },
    },
  });
}

// The window, part by part, for the guide (⌘/).
export const GUIDE = [
  ["Barra lateral · Proyectos", "Cada tarjeta es un proyecto (una carpeta); la del borde amarillo es la que estás viendo. Adentro: sus agentes y sus terminales, por separado. Flecha: plegar. Clic derecho o ⋯: acciones (agente, rama, tablero, ocultar, quitar de Herdr)."],
  ["Barra lateral · Agentes", "Todos los agentes vivos, primero los que te esperan. La barrita con % es cuánto contexto usó (Claude y Codex): ámbar al 60 %, rojo y aviso al 80 %. ⌘J va al que más espera."],
  ["Pestañas (arriba)", "Las terminales del proyecto activo. El punto rojo te espera, el verde terminó, el círculo trabaja. Clic del medio o × cierra."],
  ["Paneles (arriba a la derecha)", "VO: tickets y gate del proyecto (⌘⇧V). Límites: uso de Claude y Codex (⌘⇧U). Archivos (⌘⇧E). Cambios de git (⌘⇧G). ¿Usás sólo un agente o no usás VO? ⌥⌘, elige qué se muestra."],
];
