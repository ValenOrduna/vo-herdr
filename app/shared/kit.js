// vo-kit: what every VO mod shares (agents, states, shortcuts, VO board access, helpers).
// Herdr mods cannot import across mod folders, so install.sh copies this file into each
// mods/vo-*/ folder as ./kit.js. Edit it here, in app/shared/kit.js, never in a mod.
import { exec, home, run, shared, setShared, openOverlay, spaces, panes, agents } from "herdr";

// The agents VO launches. Codex runs with --no-daemon: a shared Codex daemon would make
// later sessions use the first terminal's identity and stop with it.
export const AGENTS = [
  { key: "claude", name: "Claude", color: "#D97757", argv: ["claude"] },
  { key: "codex", name: "Codex", color: "#10A37F", argv: ["codex", "--no-daemon"] },
  { key: "agy", name: "Antigravity", color: "#4285F4", argv: ["agy"] },
];
export const SHELL = { key: "shell", name: "Terminal", color: "#8A8D93", argv: null };
export const agentByKey = (key) => AGENTS.find((a) => a.key === key) ?? AGENTS[0];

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
  proyecto: { width: 560, height: 560 },
  agente: { width: 540, height: 440 },
  rama: { width: 500, height: 430 },
  confirm: { width: 460, height: 250 },
  guide: { width: 820, height: 680 },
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
    ["cmd-,", "⌘,", "Ajustes"],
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
  const height = kind === "project" ? 372 : 236;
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
  ["Barra lateral · Agentes", "Todos los agentes vivos, primero los que te esperan. Pasá el mouse para fijar o cerrar. ⌘J va al que más espera."],
  ["Pestañas (arriba)", "Las terminales del proyecto activo. El punto rojo te espera, el verde terminó, el círculo trabaja. Clic del medio o × cierra."],
  ["Paneles (arriba a la derecha)", "VO: tickets y gate del proyecto (⌘⇧V). Límites: uso de Claude y Codex (⌘⇧U). Archivos (⌘⇧E). Cambios de git (⌘⇧G)."],
];
