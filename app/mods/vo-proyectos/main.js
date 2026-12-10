// VO projects: the sidebar's two sections.
//   Proyectos: every space is a two-line row — name and live status on top; branch, uncommitted
//     changes and VO board underneath — so a long name never hides behind icons. Actions (+, ⋯)
//     show on hover; right-click opens the same menu (new agent, branch, board, Finder, rename,
//     hide, remove from Herdr). Open rows list their terminals and agents. Worktrees nest under
//     their repo's main checkout (display only). A filter narrows the list.
//   Agentes: every live agent, the ones waiting for you first, pinned on top; hover to pin or
//     close. The header sums them up and folds the section.
// Hiding is display only and never closes anything; "Quitar de Herdr" closes, after asking.
import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, InputState, Input } from "gpui-base";
import { agents, spaces, panes, machines, run, openOverlay, exec, theme, shared, setAgentOrder, checking, window, notify } from "herdr";
import {
  STATE, DIALOG, kindOf, iconPath, rank, ago, board, placeOf, readHidden, writeHidden, setHidden,
  terminalName, openMenu, closeTerminal, prefs, readContext, contextTip, CONTEXT_WARN, CONTEXT_ALERT,
  MODES, tabMode, resolveModes, pruneModes,
} from "./kit.js";

// How each mode reads in a count: "2 autónomos", "1 en review", "3 con revisión humana".
const MODE_COUNT = {
  auto: (n) => `${n} autónomo${n > 1 ? "s" : ""}`,
  review: (n) => `${n} en review`,
  hitl: (n) => `${n} con revisión humana`,
};

const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };
const PALETTE = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
const LEGACY_ARCHIVE = "vo-proyectos.archived";
const COLLAPSED_KEY = "vo-proyectos.collapsed";
const AGENTS_OPEN_KEY = "vo-proyectos.agentsOpen";
const GIT_MS = 10000;   // uncommitted changes
const CONTEXT_MS = 5000; // context window per agent (hook files)
const CONTEXT_TOLD = "vo-proyectos.contextTold";
const VO_EVERY = 3;     // VO boards every third git round (30 s)
const LISTED = new Set(["blocked", "done", "working"]);
const ICON = (name) => `mods/workspace-chrome/${name}.svg`;

// Drops a status glyph from a live title, keeps a leading bracket or quote.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
const repoName = (common) => {
  if (common.endsWith("/.git")) return base(common.slice(0, -5));
  const own = base(common);
  return own === ".bare" ? base(common.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
};
// The folder a space's repo is asked from: its first terminal's, stable while focus moves.
const firstPlace = (s, ps) => {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder || "";
};

export default class VoProyectos extends View {
  init(_props, cx) {
    this.git = {};      // folder -> { repo, top, name, linked } | null
    this.asked = new Set();
    this.dirty = {};    // top -> uncommitted file count
    this.boards = {};   // top -> VO board | null
    this.round = 0;
    this.ctx = {};      // agent address -> { agent, tokens, window, pct, at }
    this.hover = null;  // id of the row under the pointer (its actions show)
    this.scroll = ScrollHandle.new();
    this.runningScroll = ScrollHandle.new();
    this.archiveOpen = false;
    this.filterOpen = false;
    this.query = "";
    this.filter = InputState.new({ value: "", placeholder: "Filtrar proyectos y agentes" });
    this.filter.on("change", (_e, cx) => { this.query = this.filter.value().trim().toLowerCase(); cx.notify(); });
    this.collapsed = {};
    try { this.collapsed = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "{}") || {}; } catch { this.collapsed = {}; }
    this.agentsOpen = localStorage.getItem(AGENTS_OPEN_KEY) !== "0";
    if (checking()) return;
    this.migrate();
    this.look(cx);
    cx.timer.every(2000, (cx) => this.look(cx));
    // Agent modes: settle the tabs just opened in a mode, and forget closed ones.
    cx.timer.every(1000, () => resolveModes());
    cx.timer.every(30000, () => pruneModes());
    cx.timer.after(1500, (cx) => this.status(cx));
    cx.timer.every(GIT_MS, (cx) => { if (window()?.visible !== false) this.status(cx); });
    cx.timer.every(CONTEXT_MS, (cx) => { if (window()?.visible !== false && prefs().context) this.context(cx); });
    // Agent ages ("4 min") move once a minute.
    cx.timer.every(60000, (cx) => { if (window()?.visible !== false) cx.notify(); });
  }

  // 1.0 kept hidden rows in this mod's localStorage; they now live in `shared` (vo.hidden).
  migrate() {
    let old;
    try { old = JSON.parse(localStorage.getItem(LEGACY_ARCHIVE) ?? "null"); } catch { old = null; }
    if (!old) return;
    const h = readHidden();
    for (const id of old.spaces ?? []) h.spaces.add(id);
    for (const id of old.terminals ?? []) h.terminals.add(id);
    writeHidden(h);
    localStorage.removeItem(LEGACY_ARCHIVE);
  }

  // Which repo each space's folder belongs to, asked once per folder.
  look(cx) {
    const ps = panes();
    for (const s of spaces()) {
      if (s.machine) continue;
      const dir = firstPlace(s, ps);
      if (!dir || this.asked.has(dir)) continue;
      this.asked.add(dir);
      cx.spawn(async (cx) => {
        try {
          const [top, common] = await Promise.all([
            exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd: dir }),
            exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: dir }),
          ]);
          if (top.code === 0 && common.code === 0) {
            const t = top.stdout.replace(/\n$/, ""), c = common.stdout.replace(/\n$/, "");
            this.git[dir] = { repo: c, top: t, name: repoName(c), linked: c !== `${t}/.git` };
          } else this.git[dir] = null;
        } catch { this.git[dir] = null; this.asked.delete(dir); }
        cx.notify();
      });
    }
  }

  // Uncommitted changes per checkout, and the VO board per checkout every third round.
  status(cx) {
    const hidden = readHidden();
    const ps = panes();
    const tops = new Set(spaces().filter((s) => !s.machine && !hidden.spaces.has(s.id))
      .map((s) => this.git[firstPlace(s, ps)]?.top).filter(Boolean));
    // Without the VO workflow (Ajustes de VO) the sidebar never runs vos.
    const withBoards = this.round++ % VO_EVERY === 0 && prefs().workflow;
    cx.spawn(async (cx) => {
      for (const top of tops) {
        try {
          const r = await exec("git", ["status", "--porcelain"], { cwd: top, timeout: 8000 });
          if (r.code === 0) this.dirty[top] = r.stdout.split("\n").filter(Boolean).length;
        } catch {}
        if (withBoards) {
          try { this.boards[top] = await board(top); } catch { this.boards[top] = null; }
        }
      }
      this.prune();
      cx.notify();
    });
  }

  // How full each live agent's context is, from the hook files; one toast when one crosses CONTEXT_ALERT.
  context(cx) {
    const live = agents().filter((a) => a.address);
    cx.spawn(async (cx) => {
      const next = {};
      for (const a of live) {
        const c = await readContext(a.address);
        if (c) next[a.address] = c;
      }
      const changed = JSON.stringify(next) !== JSON.stringify(this.ctx);
      this.ctx = next;
      this.warnContext(live, next);
      if (changed) cx.notify();
    });
  }

  warnContext(live, ctx) {
    let told;
    try { told = new Set(JSON.parse(localStorage.getItem(CONTEXT_TOLD) ?? "[]")); } catch { told = new Set(); }
    const before = told.size;
    for (const a of live) {
      const c = ctx[a.address];
      if (!c || c.pct < CONTEXT_ALERT) continue;
      const key = `${a.address}:${c.session ?? ""}`;
      if (told.has(key)) continue;
      told.add(key);
      const name = terminalName(a);
      notify({ title: `${name} · ${a.space_name || "agente"} ${c.compactAt ? `está al ${Math.round(c.pct)} % de compactar` : `usó ${Math.round(c.pct)} % del contexto`}`, body: contextTip(c), level: "warning", timeout: 10000 });
    }
    if (told.size !== before) localStorage.setItem(CONTEXT_TOLD, JSON.stringify([...told].slice(-60)));
  }

  // "ctx 62%": how full an agent's context is. Dim under CONTEXT_WARN, amber, then red.
  contextTag(t, address) {
    if (!prefs().context) return null;
    const c = this.ctx[address];
    if (!c) return null;
    const pct = Math.round(c.pct);
    const color = pct >= CONTEXT_ALERT ? t.blocked : pct >= CONTEXT_WARN ? "#E8A317" : t.dim;
    return h_flex().id(`vp-ctx-${address}`).flex_none().gap(3).items_center().text_size(10.5)
      .font_medium().text_color(color).tooltip(contextTip(c))
      .child(div().w(16).h(4).rounded(2).bg(t.border).overflow_hidden()
        .child(div().h(4).rounded(2).bg(color).w(`${Math.max(6, Math.min(100, pct))}%`)))
      .child(div().child(`${pct}%`));
  }

  // Forget hidden and collapsed ids whose space or terminal is gone (only once every machine answered).
  prune() {
    const all = spaces();
    if (!all.length || machines().some((m) => m.layout !== "ready")) return;
    const live = new Set(all.map((s) => s.id));
    const terms = new Set(panes().map((p) => p.terminal).filter(Boolean));
    const h = readHidden();
    const before = h.spaces.size + h.terminals.size;
    for (const id of h.spaces) if (!live.has(id)) h.spaces.delete(id);
    for (const id of h.terminals) if (!terms.has(id)) h.terminals.delete(id);
    if (h.spaces.size + h.terminals.size !== before) writeHidden(h);
    const stale = Object.keys(this.collapsed).filter((id) => !live.has(id));
    if (stale.length) {
      for (const id of stale) delete this.collapsed[id];
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(this.collapsed));
    }
  }

  isOpen(s) {
    if (this.query) return true;
    const v = this.collapsed[s.id];
    return v === undefined ? s.active : !v;
  }

  toggle(s, cx) {
    this.collapsed[s.id] = this.isOpen(s);
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(this.collapsed));
    cx.notify();
  }

  add(mode, s) {
    const ps = panes();
    if (s && !s.active) run("space.select", { id: s.id });
    openOverlay({
      mod: "vo-proyecto", kind: "dialog", ...DIALOG[mode],
      props: { mode, space: s?.id, folder: s ? placeOf(s, ps) : ps.find((p) => p.focused)?.cwd },
    });
  }

  focusPane(s, p) {
    if (!s.active) run("space.select", { id: s.id });
    run("tab.select", { id: p.tab });
    run("pane.focus", { pane: p.pane });
  }

  openBoard(s) {
    if (!s.active) run("space.select", { id: s.id });
    run("layout.select", { stack: "panel-body", child: "vo" });
    run("layout.show", { id: "panel" });
  }

  setHover(id, on, cx) {
    if (on && this.hover !== id) { this.hover = id; cx.notify(); }
    else if (!on && this.hover === id) { this.hover = null; cx.notify(); }
  }

  toggleFilter(cx) {
    this.filterOpen = !this.filterOpen;
    if (this.filterOpen) this.filter.focus();
    else { this.filter.set_value(""); this.query = ""; }
    cx.notify();
  }

  // A small square icon button, shown on hover.
  iconButton(t, id, icon, tip, action, color) {
    return div().id(id).size(22).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer()
      .hover((x) => x.bg(t.raised)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
      .child(icon === "more"
        ? div().text_size(14).font_semibold().text_color(color ?? t.muted).child("⋯")
        : svg(icon).size(12).text_color(color ?? t.muted));
  }

  sectionHeader(t, id, label, right, toggle) {
    return h_flex().id(id).h(30).flex_none().pl(16).pr(10).gap(6).items_center()
      .text_size(10.5).font_semibold().text_color(t.dim)
      .when(Boolean(toggle), (el) => el.cursor_pointer().on_click((_e, cx) => toggle(cx)))
      .child(div().flex_none().child(label.toUpperCase()))
      .child(div().flex_1())
      .children(right);
  }

  hiddenSection(t, items) {
    return v_flex().mt(6).pt(6).gap(2).border_t_1().border_color(t.border)
      .child(h_flex().id("vp-hidden-toggle").h(27).px(8).gap(6).items_center().rounded(6).cursor_pointer()
        .hover((x) => x.bg(t.hover)).text_size(11.5).text_color(t.dim)
        .tooltip("Lo oculto sigue abierto y corriendo; sólo no se muestra acá")
        .on_click((_e, cx) => { this.archiveOpen = !this.archiveOpen; cx.notify(); })
        .child(svg(ICON(`chevron-${this.archiveOpen ? "down" : "right"}`)).size(10).text_color(t.dim))
        .child(div().flex_1().child(`Ocultos (${items.length})`))
        .when(this.archiveOpen, (el) => el.child(div().id("vp-restore-all").px(6).rounded(5).text_color(t.accent)
          .hover((x) => x.bg(t.raised)).tooltip("Mostrar todo lo oculto")
          .on_click((_e, cx) => { cx.stop_propagation(); writeHidden({ spaces: new Set(), terminals: new Set() }); cx.notify(); })
          .child("Mostrar todo"))))
      .children(this.archiveOpen ? items.map(({ type, id, label, project }) =>
        h_flex().id(`vp-restore-${type}-${id}`).h(25).pl(23).pr(7).gap(6).items_center().rounded(6).cursor_pointer()
          .hover((x) => x.bg(t.hover)).text_size(11.5).text_color(t.muted)
          .tooltip(project ? `Mostrar ${label} en ${project}` : `Mostrar ${label} en la barra`)
          .on_click((_e, cx) => { setHidden(type, id, false); cx.notify(); })
          .child(div().flex_1().min_w(0).truncate().child(project ? `${label} · ${project}` : label))
          .child(div().flex_none().text_color(t.accent).child("Mostrar"))
      ) : []);
  }

  // Projects in order, worktrees moved under their visible main checkout's row.
  ordered(ps, sp) {
    const list = sp.map((s) => ({ s, g: this.git[firstPlace(s, ps)] ?? null }));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const out = [], placed = new Set();
    for (const r of list) {
      if (nested(r)) continue;
      out.push({ ...r, depth: 0 });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      for (const k of list.filter((k) => nested(k) && k.g.repo === r.g.repo)) out.push({ ...k, depth: 1 });
    }
    return out;
  }

  // Working / waiting / done, with how long. Idle says nothing: a quiet row is an idle one.
  stateTag(t, st, since) {
    if (!st || st === "idle") return null;
    const age = since ? ago(since) : "";
    if (st === "working") {
      return h_flex().flex_none().gap(5).items_center().text_size(11).text_color(t.working)
        .child(svg(ICON("spinner")).size(11).flex_none().text_color(t.working).spin(900))
        .child(div().child(age || STATE.working.label));
    }
    const info = STATE[st];
    const color = t[info.tone];
    return h_flex().flex_none().gap(5).items_center().text_size(11).text_color(color)
      .child(div().size(6).rounded(3).bg(color))
      .child(div().child(age ? `${info.label} · ${age}` : info.label));
  }

  paneIcon(t, p, kind) {
    if (kind) {
      const path = iconPath(kind);
      return kind.tint ? svg(path).size(13).flex_none().text_color(kind.tint) : image(path).size(13).flex_none();
    }
    if (p.program?.icon && !p.program?.shell) {
      return p.program.tint
        ? svg(p.program.icon).size(13).flex_none().text_color(t.dim)
        : image(p.program.icon).size(13).flex_none();
    }
    return svg(ICON("terminal")).size(13).flex_none().text_color(t.dim);
  }

  // "VO ▸1 ✓2": the project's board at a glance; opens the VO panel.
  voChip(t, s, b) {
    const c = b.counts ?? {};
    const parts = [
      c.blocked ? [`⚠${c.blocked}`, t.blocked] : null,
      c["in-progress"] ? [`▸${c["in-progress"]}`, t.working] : null,
      c["ready-for-review"] ? [`✓${c["ready-for-review"]}`, t.done] : null,
      c.todo ? [`○${c.todo}`, t.dim] : null,
    ].filter(Boolean);
    const tip = `Tablero VO · ${c.todo ?? 0} por hacer · ${c["in-progress"] ?? 0} en curso · ${c.blocked ?? 0} bloqueados · ${c["ready-for-review"] ?? 0} para revisar`;
    return h_flex().id(`vp-vo-${s.id}`).h(16).px(5).gap(3).flex_none().items_center().rounded(4)
      .border_1().border_color(t.border).text_size(10).font_semibold().cursor_pointer()
      .hover((x) => x.border_color(t.accent)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); this.openBoard(s); })
      .child(div().text_color(t.accent).child("VO"))
      .children(parts.map(([text, color]) => div().text_color(color).child(text)));
  }

  // The project's agents in one mark: waiting (red count) beats working (spinner + count).
  projectStatus(t, s, live) {
    const waiting = live.filter((a) => a.status === "blocked").length;
    const working = live.filter((a) => a.status === "working").length;
    const done = live.filter((a) => a.status === "done").length;
    if (waiting) {
      return h_flex().id(`vp-st-${s.id}`).h(18).px(6).gap(4).flex_none().items_center().rounded(9).bg(t.blocked)
        .text_size(10.5).font_semibold().text_color("#ffffff")
        .tooltip(`${waiting} agente${waiting > 1 ? "s" : ""} te espera${waiting > 1 ? "n" : ""}`).child(`${waiting} te espera${waiting > 1 ? "n" : ""}`);
    }
    if (working) {
      return h_flex().id(`vp-st-${s.id}`).flex_none().gap(4).items_center().text_size(11).text_color(t.working)
        .tooltip(`${working} agente${working > 1 ? "s" : ""} trabajando`)
        .child(svg(ICON("spinner")).size(11).text_color(t.working).spin(900))
        .when(working > 1, (el) => el.child(div().child(String(working))));
    }
    if (done) {
      return div().id(`vp-st-${s.id}`).size(7).flex_none().rounded(4).bg(t.done)
        .tooltip(`${done} agente${done > 1 ? "s" : ""} terminó`);
    }
    return null;
  }

  // One terminal inside a project card. Agents show their state; idle ones a hollow dot.
  child(t, s, p, agent) {
    const kind = kindOf(p);
    const tab = (s.tabs ?? []).find((x) => x.id === p.tab);
    const name = terminalName(p, kind);
    const on = s.active && p.focused;
    const id = `pane-${p.pane}`;
    const hovered = this.hover === id;
    const extra = tab?.named && ![name, p.program?.name].some((n) => n?.toLowerCase() === tab.name.toLowerCase()) ? tab.name : "";
    const menu = () => openMenu("terminal", { space: s.id, pane: p.pane, terminal: p.terminal, tab: p.tab, name: extra || name });
    const tag = this.stateTag(t, p.status);
    return h_flex().id(`vp-${p.pane}`).h(26).flex_none().items_center().gap(7).pl(8).pr(3).rounded(6).cursor_pointer()
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((x) => x.bg(t.hover)))
      .on_hover((h, cx) => this.setHover(id, h, cx))
      .on_click(() => this.focusPane(s, p))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); menu(); })
      .child(this.paneIcon(t, p, kind))
      .child(h_flex().flex_1().min_w(0).gap(6).items_center().text_size(12.5)
        .child(div().flex_initial().min_w(0).truncate().text_color(on ? t.foreground : t.muted).font_medium().child(name))
        .when(Boolean(this.modeTag(t, p.tab, p.pane)), (el) => el.child(this.modeTag(t, p.tab, p.pane)))
        .when(Boolean(extra), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(extra))))
      .when(!hovered && agent && Boolean(this.contextTag(t, p.terminal)), (el) => el.child(this.contextTag(t, p.terminal)))
      .when(!hovered && Boolean(tag), (el) => el.child(tag))
      .when(!hovered && !tag && agent, (el) => el.child(div().id(`vp-idle-${p.pane}`).size(6).flex_none().mr(4).rounded(3)
        .border_1().border_color(t.dim).tooltip("Sin tarea: espera que le escribas")))
      .when(hovered, (el) => el
        .child(this.iconButton(t, `vp-close-${p.pane}`, ICON("x"), "Cerrar", () => closeTerminal(p.pane, p.terminal, extra || name)))
        .child(this.iconButton(t, `vp-more-${p.pane}`, "more", "Más acciones (o clic derecho)", menu)));
  }

  // A small group title inside a card: "AGENTES 3", and for agents how many run in each mode.
  groupLabel(t, text, count, tabs = null, key = "") {
    return h_flex().h(20).flex_none().pl(8).pr(6).gap(6).items_center().text_size(10).font_semibold().text_color(t.dim)
      .child(div().child(text.toUpperCase()))
      .child(div().opacity(0.7).child(String(count)))
      .when(Boolean(tabs), (el) => el.child(div().flex_1()).children(this.modeCounts(t, tabs, key)));
  }

  // The mode an agent was opened in, as a small colored tag ("Auto", "Review", "HITL").
  modeTag(t, tabId, id) {
    const m = tabMode(tabId);
    if (!m) return null;
    return div().id(`vp-mode-${id}`).flex_none().px(5).rounded(4).border_1().border_color(m.color)
      .text_size(9.5).font_semibold().text_color(m.color).tooltip(`${m.label}: ${m.hint}`).child(m.tag);
  }

  // "● 2 ● 1": agents per mode, in the mode colors, each with its count in words on hover.
  modeCounts(t, tabs, key) {
    return MODES.map((m) => {
      const n = tabs.filter((id) => tabMode(id)?.key === m.key).length;
      if (!n) return null;
      return h_flex().id(`vp-modes-${key}-${m.key}`).flex_none().gap(3).items_center().text_size(10.5).font_medium()
        .text_color(m.color).tooltip(MODE_COUNT[m.key](n))
        .child(div().size(6).rounded(3).bg(m.color))
        .child(div().child(String(n)));
    }).filter(Boolean);
  }

  // One project = one card: header (name, status, actions), a line with branch / changes / VO,
  // then its agents and its plain terminals in two labeled groups. Folded, a one-line summary.
  project(t, r, ps, colors, idx, hidden, live) {
    const { s, g, depth } = r;
    const open = this.isOpen(s);
    const kids = ps.filter((p) => p.terminal && !hidden.has(p.terminal) && (s.tabs ?? []).some((x) => x.id === p.tab)
      && (!this.query || s.name.toLowerCase().includes(this.query) || terminalName(p).toLowerCase().includes(this.query)));
    const isAgent = (p) => Boolean(p.program?.agent || kindOf(p));
    const agentKids = kids.filter(isAgent);
    const shellKids = kids.filter((p) => !isAgent(p));
    const color = colors[s.id] ?? PALETTE[idx % PALETTE.length];
    const fill = color.startsWith("#") ? color : (MARK[color] ?? t[color] ?? t.dim);
    const branch = s.branch ?? "";
    const dirty = g ? this.dirty[g.top] ?? 0 : 0;
    const vo = g && prefs().workflow ? this.boards[g.top] : null;
    const id = `space-${s.id}`;
    const hovered = this.hover === id;
    const mine = live.filter((a) => a.space === s.id);
    const status = this.projectStatus(t, s, mine);
    const mainBranch = branch === "main" || branch === "master";
    const summary = [
      agentKids.length ? `${agentKids.length} agente${agentKids.length > 1 ? "s" : ""}` : "",
      shellKids.length ? `${shellKids.length} terminal${shellKids.length > 1 ? "es" : ""}` : "",
    ].filter(Boolean).join(" · ") || "Sin terminales";

    const header = v_flex().id(`vp-space-${s.id}`).flex_none().gap(3).px(8).py(8).rounded(9).cursor_pointer()
      .when(!s.active, (el) => el.hover((x) => x.bg(t.hover)))
      .on_hover((h, cx) => this.setHover(id, h, cx))
      .on_click(() => run("space.select", { id: s.id }))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openMenu("project", { space: s.id }); })
      .child(h_flex().h(22).items_center().gap(7)
        .child(depth ? svg(ICON("git-branch")).size(12).flex_none().text_color(fill) : div().size(10).flex_none().rounded(5).bg(fill))
        .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold()
          .text_color(s.active ? t.foreground : t.muted).child(s.name))
        .when(!hovered && Boolean(status), (el) => el.child(status))
        .when(hovered, (el) => el
          .child(this.iconButton(t, `vp-add-${s.id}`, ICON("plus"), "Nuevo agente en este proyecto (⌘N)", () => this.add("agente", s)))
          .child(this.iconButton(t, `vp-menu-${s.id}`, "more", "Acciones: rama, tablero, ocultar, quitar… (o clic derecho)",
            () => openMenu("project", { space: s.id }))))
        .child(div().id(`vp-chev-${s.id}`).size(20).flex_none().flex().items_center().justify_center().rounded(5)
          .hover((x) => x.bg(t.raised)).tooltip(open ? "Plegar" : "Desplegar: ver agentes y terminales")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); this.toggle(s, cx); })
          .child(svg(ICON(`chevron-${open ? "down" : "right"}`)).size(11).text_color(t.dim))))
      .child(h_flex().h(17).pl(17).gap(6).items_center().text_size(11).text_color(t.dim)
        .when(Boolean(branch), (el) => el.child(h_flex().id(`vp-branch-${s.id}`).flex_initial().min_w(0).gap(3).items_center()
          .tooltip(`Rama: ${branch}`)
          .child(svg(ICON("branch")).size(10).flex_none().text_color(mainBranch ? t.dim : t.accent))
          .child(div().min_w(0).truncate().text_color(mainBranch ? t.dim : t.muted).child(branch))))
        .when(!branch, (el) => el.child(div().min_w(0).truncate().child(depth ? "worktree" : "sin git")))
        .when(dirty > 0, (el) => el.child(div().id(`vp-dirty-${s.id}`).flex_none().text_color(t.done)
          .tooltip(`${dirty} archivo${dirty > 1 ? "s" : ""} sin commitear`).child(`±${dirty}`)))
        .child(div().flex_1())
        .when(Boolean(vo), (el) => el.child(this.voChip(t, s, vo))))
      .when(!open, (el) => el.child(div().pl(17).text_size(11).text_color(t.dim).child(summary)));

    const body = !open ? null : v_flex().flex_none().px(4).pt(4).pb(6).gap(1).border_t_1().border_color(t.border)
      .when(!kids.length, (el) => el.child(h_flex().id(`vp-empty-${s.id}`).h(26).pl(8).gap(6).items_center().text_size(11.5).text_color(t.dim)
        .child("Sin terminales ·")
        .child(div().id(`vp-empty-add-${s.id}`).text_color(t.accent).cursor_pointer().hover((x) => x.opacity(0.8))
          .on_click(() => this.add("agente", s)).child("abrir un agente"))))
      .when(agentKids.length > 0, (el) => el.child(this.groupLabel(t, "Agentes", agentKids.length, agentKids.map((p) => p.tab), s.id))
        .children(agentKids.map((p) => this.child(t, s, p, true))))
      .when(shellKids.length > 0, (el) => el.child(this.groupLabel(t, "Terminales", shellKids.length).when(agentKids.length > 0, (x) => x.mt(4)))
        .children(shellKids.map((p) => this.child(t, s, p, false))));

    // Every card is white on the gray sidebar; the shown one adds the accent border and a left bar.
    const card = v_flex().flex_1().min_w(0).child(header).when(Boolean(body), (el) => el.child(body));
    return h_flex().id(`vp-card-${s.id}`).flex_none().items_stretch().overflow_hidden().when(depth > 0, (el) => el.ml(14))
      .rounded(10).border_1().border_color(s.active ? t.accent : t.border).bg(t.background)
      .when(s.active, (el) => el.child(div().w(3).flex_none().bg(t.accent)))
      .child(card);
  }

  runningSection(t, entries, spaceById, paneByAddress) {
    const count = (st) => entries.filter((a) => a.status === st).length;
    const waiting = count("blocked"), working = count("working"), done = count("done");
    const summary = [
      waiting ? div().id("vp-sum-waiting").text_color(t.blocked).cursor_pointer().tooltip("Ir al que más espera (⌘J)")
        .on_click((_e, cx) => { cx.stop_propagation(); run("vo-tabs.attention"); }).child(`● ${waiting}`) : null,
      working ? div().id("vp-sum-working").text_color(t.working).tooltip(`${working} trabajando`).child(`◌ ${working}`) : null,
      done ? div().id("vp-sum-done").text_color(t.done).tooltip(`${done} terminaron`).child(`✓ ${done}`) : null,
      ...this.modeCounts(t, entries.map((a) => a.tab), "all"),
    ].filter(Boolean);
    const toggle = (cx) => {
      this.agentsOpen = !this.agentsOpen;
      localStorage.setItem(AGENTS_OPEN_KEY, this.agentsOpen ? "1" : "0");
      cx.notify();
    };
    const head = this.sectionHeader(t, "vp-agents-head", "Agentes", [
      ...summary,
      svg(ICON(`chevron-${this.agentsOpen ? "down" : "right"}`)).size(10).flex_none().text_color(t.dim),
    ], toggle).tooltip(this.agentsOpen ? "Plegar la lista de agentes" : "Mostrar la lista de agentes");
    return v_flex().id("vp-running").flex_none().pt(4).pb(6).border_t(1).border_color(t.border)
      .child(head)
      .when(this.agentsOpen && !entries.length, (el) => el.child(div().px(16).pb(6).text_size(11.5).text_color(t.dim)
        .child("Ningún agente activo. ⌘N abre uno.")))
      .when(this.agentsOpen && entries.length > 0, (el) => el.child(v_flex().h(Math.min(5, entries.length) * 38).px(8).min_h(0)
        .overflow_y_scrollbar().track_scroll(this.runningScroll)
        .children(entries.map((a) => {
          const kind = kindOf(a);
          const name = terminalName(a, kind);
          const space = spaceById.get(a.space);
          const pane = paneByAddress.get(a.address);
          const project = space?.name ?? (a.space_name || "Sin proyecto");
          const live = clean(a.title);
          const doing = live && live.toLowerCase() !== name.toLowerCase() && !/^[~/]/.test(live) && live !== a.address ? live : "";
          const id = `agent-${a.address}`;
          const hovered = this.hover === id;
          return h_flex().id(`vp-running-${a.address}`).h(38).flex_none().gap(8).px(8).items_center()
            .rounded(7).cursor_pointer().hover((el) => el.bg(t.hover))
            .on_hover((h, cx) => this.setHover(id, h, cx))
            .accessibility_label(`${name} · ${project} · ${STATE[a.status].label}`)
            .tooltip(`${name} · ${project}${doing ? ` · ${doing}` : ""}`)
            .on_click(() => {
              if (space && pane) this.focusPane(space, pane);
              else run("agent.focus", { terminal: a.address });
            })
            .on_mouse_down("right", (_e, cx) => {
              cx.stop_propagation();
              if (pane) openMenu("terminal", { space: a.space, pane: pane.pane, terminal: a.address, tab: a.tab, name });
            })
            .child(this.paneIcon(t, a, kind))
            .child(v_flex().flex_1().min_w(0)
              .child(h_flex().gap(4).items_center().min_w(0)
                .when(a.pinned, (el) => el.child(svg(ICON("pin")).size(10).flex_none().text_color(t.accent)))
                .child(div().flex_none().text_size(12).font_medium().text_color(t.foreground).child(name))
                .when(Boolean(this.modeTag(t, a.tab, a.address)), (el) => el.child(this.modeTag(t, a.tab, a.address)))
                .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(`· ${project}`)))
              .when(Boolean(doing), (el) => el.child(div().truncate().text_size(10.5).text_color(t.dim).child(doing))))
            .when(!hovered, (el) => el.child(v_flex().flex_none().items_end().gap(2)
              .child(this.stateTag(t, a.status, a.since))
              .when(Boolean(this.contextTag(t, a.address)), (x) => x.child(this.contextTag(t, a.address)))))
            .when(hovered, (el) => el
              .child(this.iconButton(t, `vp-pin-${a.address}`, ICON(a.pinned ? "pin-off" : "pin"), a.pinned ? "Desfijar" : "Fijar arriba",
                () => run("terminal.pin", { terminal: a.address, pinned: !a.pinned }), a.pinned ? t.accent : undefined))
              .when(Boolean(pane), (el) => el.child(this.iconButton(t, `vp-kill-${a.address}`, ICON("x"), "Cerrar este agente",
                () => closeTerminal(pane.pane, a.address, name)))));
        }))));
  }

  emptyState(t) {
    const tip = (keys, what) => h_flex().gap(8).items_center().text_size(11.5)
      .child(div().w(44).flex_none().font_semibold().text_color(t.accent).child(keys))
      .child(div().text_color(t.muted).child(what));
    return v_flex().mx(8).mt(6).p(14).gap(10).rounded(10).border_1().border_color(t.border).bg(t.background)
      .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Empezá abriendo un proyecto"))
      .child(div().text_size(11.5).text_color(t.dim).child("Un proyecto es una carpeta: Herdr le pone terminales y agentes adentro."))
      .child(h_flex().id("vp-empty-open").h(30).px(12).justify_center().items_center().rounded(8).bg(t.accent)
        .text_color(t.accent_foreground).text_size(12.5).font_semibold().cursor_pointer().hover((x) => x.opacity(0.88))
        .on_click(() => this.add("proyecto", null)).child("Abrir carpeta…"))
      .child(tip("⌘O", "abrir carpeta"))
      .child(tip("⌘N", "nuevo agente"))
      .child(tip("⌘/", "guía y atajos"));
  }

  render() {
    const t = theme();
    const ps = panes();
    const all = spaces();
    const hidden = readHidden();
    const q = this.query;
    const visible = all.filter((s) => !hidden.spaces.has(s.id));
    const matches = (s) => !q || s.name.toLowerCase().includes(q) || (s.branch ?? "").toLowerCase().includes(q)
      || ps.some((p) => (s.tabs ?? []).some((x) => x.id === p.tab) && terminalName(p).toLowerCase().includes(q));
    const rows = this.ordered(ps, visible.filter(matches));
    const tabs = new Map(visible.flatMap((s) => (s.tabs ?? []).map((tab) => [tab.id, s])));
    const hiddenItems = all.filter((s) => hidden.spaces.has(s.id)).map((s) => ({ type: "space", id: s.id, label: s.name }));
    for (const p of ps) {
      if (p.terminal && tabs.has(p.tab) && hidden.terminals.has(p.terminal)) {
        hiddenItems.push({ type: "terminal", id: p.terminal, label: terminalName(p), project: tabs.get(p.tab).name });
      }
    }
    const live = agents().filter((a) => a.address && !hidden.spaces.has(a.space) && !hidden.terminals.has(a.address));
    const active = live.filter((a) => LISTED.has(a.status))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || rank(a.status) - rank(b.status) || (a.since ?? 0) - (b.since ?? 0));
    // ⌘] / ⌘[ walk the agents in this list's order.
    if (!checking()) setAgentOrder(active.map((a) => a.address));
    const spaceById = new Map(visible.map((s) => [s.id, s]));
    const paneByAddress = new Map(ps.filter((p) => p.terminal).map((p) => [p.terminal, p]));
    const colors = shared("space.colors") ?? {};
    const head = this.sectionHeader(t, "vp-projects-head", "Proyectos", [
      div().flex_none().child(String(visible.length)),
      this.iconButton(t, "vp-filter", ICON("search"), "Filtrar proyectos", (cx) => this.toggleFilter(cx), this.filterOpen ? t.accent : t.dim),
      this.iconButton(t, "vp-open", ICON("folder-plus"), "Abrir carpeta como proyecto (⌘O)", () => this.add("proyecto", null), t.dim),
    ]);
    return v_flex().id("vo-proyectos").size_full().min_h(0).bg(t.chrome).text_size(13)
      .child(head)
      .when(this.filterOpen, (el) => el.child(div().px(10).pb(6).flex_none()
        .on_key_down((e, cx) => { if (e.key === "escape") { this.toggleFilter(cx); cx.stop_propagation(); } })
        .child(Input.new(this.filter).h(28).px(8).rounded(7).border_1().border_color(t.input).bg(t.background)
          .text_size(12).text_color(t.foreground))))
      .child(v_flex().flex_1().min_h(0).px(8).pt(2).pb(10).gap(6).overflow_y_scrollbar().track_scroll(this.scroll)
        .when(!all.length, (el) => el.child(this.emptyState(t)))
        .when(Boolean(q) && !rows.length, (el) => el.child(div().px(10).py(6).text_size(11.5).text_color(t.dim).child(`Nada coincide con «${q}».`)))
        .children(rows.map((r, i) => this.project(t, r, ps, colors, i, hidden.terminals, live)))
        .when(hiddenItems.length > 0 && !q, (el) => el.child(this.hiddenSection(t, hiddenItems))))
      .child(this.runningSection(t, active, spaceById, paneByAddress));
  }
}
