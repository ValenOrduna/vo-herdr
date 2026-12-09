// VO projects: every space is a project row (dot, name, VO board chip, uncommitted changes,
// git branch, "+"), collapsible, with its terminals and agents (program icon, live state).
// Worktree spaces nest under their repo's main checkout (display only; space order is untouched).
// Below: the agents that need you or are working, most urgent first, pinned on top.
// Hiding is display only and never closes anything.
import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { agents, spaces, panes, machines, run, openOverlay, exec, theme, shared, setAgentOrder, checking, window } from "herdr";
import { STATE, DIALOG, kindOf, iconPath, rank, ago, board, placeOf } from "./kit.js";

const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };
const PALETTE = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
const ARCHIVE_KEY = "vo-proyectos.archived";
const COLLAPSED_KEY = "vo-proyectos.collapsed";
const GIT_MS = 10000;   // uncommitted changes
const VO_EVERY = 3;     // VO boards every third git round (30 s)
const LISTED = new Set(["blocked", "done", "working"]);

const ids = (value) => new Set(Array.isArray(value) ? value.filter((id) => typeof id === "string") : []);
function readArchive() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(ARCHIVE_KEY) ?? "{}"); } catch {}
  return { spaces: ids(saved?.spaces), terminals: ids(saved?.terminals) };
}
const writeArchive = (a) => localStorage.setItem(ARCHIVE_KEY, JSON.stringify({ spaces: [...a.spaces], terminals: [...a.terminals] }));

const paneName = (p, kind = kindOf(p)) => kind?.name ?? p.program?.name ?? p.title ?? "Terminal";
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
    this.scroll = ScrollHandle.new();
    this.runningScroll = ScrollHandle.new();
    this.archiveOpen = false;
    this.collapsed = {};
    try { this.collapsed = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "{}") || {}; } catch { this.collapsed = {}; }
    if (checking()) return;
    this.look(cx);
    cx.timer.every(2000, (cx) => this.look(cx));
    cx.timer.after(1500, (cx) => this.status(cx));
    cx.timer.every(GIT_MS, (cx) => { if (window()?.visible !== false) this.status(cx); });
    // Agent ages ("hace 4 min") move once a minute.
    cx.timer.every(60000, (cx) => { if (window()?.visible !== false) cx.notify(); });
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
    const archived = readArchive();
    const ps = panes();
    const tops = new Set(spaces().filter((s) => !s.machine && !archived.spaces.has(s.id))
      .map((s) => this.git[firstPlace(s, ps)]?.top).filter(Boolean));
    const withBoards = this.round++ % VO_EVERY === 0;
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

  // Forget hidden and collapsed ids whose space or terminal is gone (only once every machine answered).
  prune() {
    const all = spaces();
    if (!all.length || machines().some((m) => m.layout !== "ready")) return;
    const live = new Set(all.map((s) => s.id));
    const terms = new Set(panes().map((p) => p.terminal).filter(Boolean));
    const a = readArchive();
    const before = a.spaces.size + a.terminals.size;
    for (const id of a.spaces) if (!live.has(id)) a.spaces.delete(id);
    for (const id of a.terminals) if (!terms.has(id)) a.terminals.delete(id);
    if (a.spaces.size + a.terminals.size !== before) writeArchive(a);
    const stale = Object.keys(this.collapsed).filter((id) => !live.has(id));
    if (stale.length) {
      for (const id of stale) delete this.collapsed[id];
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(this.collapsed));
    }
  }

  isOpen(s) {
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

  changeArchive(type, id, hide, cx) {
    const state = readArchive();
    const set = type === "space" ? state.spaces : state.terminals;
    if (hide) set.add(id);
    else set.delete(id);
    writeArchive(state);
    cx.notify();
  }

  hideButton(t, type, id) {
    const label = type === "space" ? "proyecto" : "agente o terminal";
    return div().id(`vp-hide-${type}-${id}`).size(21).flex_none().flex().items_center().justify_center().rounded(5)
      .cursor_pointer().hover((x) => x.bg(t.raised).text_color(t.foreground))
      .tooltip(`Quitar ${label} de la barra sin cerrarlo`)
      .on_click((_e, cx) => { cx.stop_propagation(); this.changeArchive(type, id, true, cx); })
      .child(svg("mods/workspace-chrome/archive.svg").size(11).text_color(t.dim));
  }

  hiddenSection(t, items) {
    return v_flex().mt(5).pt(5).gap(2).border_t_1().border_color(t.border)
      .child(h_flex().id("vp-hidden-toggle").h(27).px(8).gap(6).items_center().rounded(6).cursor_pointer()
        .hover((x) => x.bg(t.hover)).text_size(11.5).text_color(t.dim)
        .on_click((_e, cx) => { this.archiveOpen = !this.archiveOpen; cx.notify(); })
        .child(svg(`mods/workspace-chrome/chevron-${this.archiveOpen ? "down" : "right"}.svg`).size(10).text_color(t.dim))
        .child(`Ocultos (${items.length})`))
      .children(this.archiveOpen ? items.map(({ type, id, label, project }) =>
        h_flex().id(`vp-restore-${type}-${id}`).h(25).pl(23).pr(7).gap(6).items_center().rounded(6).cursor_pointer()
          .hover((x) => x.bg(t.hover)).text_size(11.5).text_color(t.muted)
          .tooltip(project ? `Mostrar ${label} en ${project}` : `Mostrar ${label} en la barra`)
          .on_click((_e, cx) => this.changeArchive(type, id, false, cx))
          .child(div().flex_1().min_w(0).truncate().child(project ? `${label} · ${project}` : label))
          .child(div().flex_none().text_color(t.dim).child("Mostrar"))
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

  stateTag(t, st, since) {
    const age = since && st !== "idle" ? ago(since) : "";
    if (st === "working") {
      return h_flex().flex_none().gap(5).items_center().text_size(11.5).text_color(t.working)
        .child(svg("mods/workspace-chrome/spinner.svg").size(11).flex_none().text_color(t.working).spin(900))
        .child(div().child(age || STATE.working.label));
    }
    const info = STATE[st] ?? STATE.idle;
    const color = info.tone ? t[info.tone] : t.dim;
    return h_flex().flex_none().gap(5).items_center().text_size(11.5).text_color(color)
      .child(st === "idle" ? div().size(6).rounded(3).border_1().border_color(t.dim) : div().size(6).rounded(3).bg(color))
      .child(div().child(age ? `${info.label} · ${age}` : info.label));
  }

  paneIcon(t, p, kind) {
    if (kind) {
      const path = iconPath(kind);
      return kind.tint ? svg(path).size(13).flex_none().text_color(kind.tint) : image(path).size(13).flex_none();
    }
    if (p.program?.icon) {
      return p.program.tint
        ? svg(p.program.icon).size(13).flex_none().text_color(t.dim)
        : image(p.program.icon).size(13).flex_none();
    }
    return div().size(13).flex_none().flex().items_center().justify_center()
      .child(div().size(7).rounded(4).bg(t.dim).opacity(p.status ? 1 : 0.55));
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
    const tip = `VO · ${c.todo ?? 0} por hacer · ${c["in-progress"] ?? 0} en curso · ${c.blocked ?? 0} bloqueados · ${c["ready-for-review"] ?? 0} para revisar`;
    return h_flex().id(`vp-vo-${s.id}`).h(17).px(5).gap(3).flex_none().items_center().rounded(4)
      .border_1().border_color(t.border).text_size(10).font_semibold().cursor_pointer()
      .hover((x) => x.border_color(t.accent)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); this.openBoard(s); })
      .child(div().text_color(t.accent).child("VO"))
      .children(parts.map(([text, color]) => div().text_color(color).child(text)));
  }

  child(t, s, p, indent) {
    const kind = kindOf(p);
    const tab = (s.tabs ?? []).find((x) => x.id === p.tab);
    const name = paneName(p, kind);
    const on = s.active && p.focused;
    return h_flex().id(`vp-${p.pane}`).h(26).flex_none().items_center().gap(5).pl(indent).pr(4).rounded(7).cursor_pointer()
      .when(on, (el) => el.bg(t.raised))
      .when(!on, (el) => el.hover((x) => x.bg(t.hover)))
      .on_click(() => this.focusPane(s, p))
      .child(this.paneIcon(t, p, kind))
      .child(h_flex().flex_1().min_w(0).gap(6).items_center().text_size(12.5)
        .child(div().flex_initial().min_w(0).truncate().text_color(on ? t.foreground : t.muted).font_medium().child(name))
        .when(Boolean(tab?.named) && ![name, p.program?.name].some((n) => n?.toLowerCase() === tab.name.toLowerCase()),
          (el) => el.child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(tab.name))))
      .when(Boolean(p.status), (el) => el.child(this.stateTag(t, p.status)))
      .child(this.hideButton(t, "terminal", p.terminal));
  }

  project(t, r, ps, colors, idx, archivedTerminals) {
    const { s, g, depth } = r;
    const open = this.isOpen(s);
    const kids = ps.filter((p) => p.terminal && !archivedTerminals.has(p.terminal) && (s.tabs ?? []).some((x) => x.id === p.tab));
    const color = colors[s.id] ?? PALETTE[idx % PALETTE.length];
    const fill = color.startsWith("#") ? color : (MARK[color] ?? t[color] ?? t.dim);
    const branch = s.branch ?? "";
    const dirty = g ? this.dirty[g.top] ?? 0 : 0;
    const vo = g ? this.boards[g.top] : null;
    const left = depth ? 22 : 0;
    const row = h_flex().id(`vp-space-${s.id}`).h(30).flex_none().items_center().gap(7).pl(8 + left).pr(4).rounded(8).cursor_pointer()
      .when(s.active, (el) => el.bg(t.selected))
      .when(!s.active, (el) => el.hover((x) => x.bg(t.hover)))
      .on_click(() => run("space.select", { id: s.id }))
      .child(div().id(`vp-chev-${s.id}`).size(18).flex_none().flex().items_center().justify_center().rounded(5)
        .hover((x) => x.bg(t.hover)).tooltip(open ? "Contraer" : "Expandir")
        .on_click((_e, cx) => { cx.stop_propagation(); this.toggle(s, cx); })
        .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).text_color(t.dim)))
      .child(div().size(9).flex_none().rounded(5).bg(fill))
      .child(div().flex_1().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(s.name))
      // Fixed-width marks only: a long name truncates instead of running under them.
      .when(Boolean(vo), (el) => el.child(this.voChip(t, s, vo)))
      .when(dirty > 0, (el) => el.child(div().id(`vp-dirty-${s.id}`).flex_none().text_size(11).text_color(t.done)
        .tooltip(`${dirty} archivos sin commitear`).child(`±${dirty}`)))
      .when(Boolean(branch), (el) => el.child(div().id(`vp-branch-${s.id}`).flex_none().tooltip(`Rama: ${branch}`)
        .child(svg("mods/workspace-chrome/branch.svg").size(11).text_color(branch === "main" || branch === "master" ? t.dim : t.accent))))
      .child(div().id(`vp-add-${s.id}`).size(22).flex_none().flex().items_center().justify_center().rounded(6)
        .hover((x) => x.bg(t.raised)).tooltip("Agregar agente a este proyecto (⌘N)")
        .on_click((_e, cx) => { cx.stop_propagation(); this.add("agente", s); })
        .child(svg("mods/workspace-chrome/plus.svg").size(12).text_color(t.muted)))
      .child(this.hideButton(t, "space", s.id));
    const kidRows = open
      ? (kids.length
        ? kids.map((p) => this.child(t, s, p, 8 + left + 25))
        : [div().h(24).flex_none().pl(8 + left + 25).flex().items_center().text_size(11.5).text_color(t.dim).child("Sin terminales")])
      : [];
    return [row, ...kidRows];
  }

  runningSection(t, entries, spaceById, paneByAddress) {
    const waiting = entries.filter((a) => a.status === "blocked").length;
    return v_flex().id("vp-running").flex_none().pt(5).pb(6).border_t(1).border_color(t.border)
      .child(h_flex().h(28).px(16).gap(7).items_center().text_size(11.5).font_semibold().text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().child("Agentes"))
        .when(waiting > 0, (el) => el.child(div().id("vp-waiting").flex_none().text_color(t.blocked).cursor_pointer()
          .tooltip("Ir al que te espera (⌘J)").on_click(() => run("agent.focus", { terminal: entries[0].address }))
          .child(`${waiting} te espera${waiting > 1 ? "n" : ""}`)))
        .child(div().flex_none().child(String(entries.length))))
      .when(!entries.length, (el) => el.child(div().px(16).py(5).text_size(11.5).text_color(t.dim).child("Sin agentes activos")))
      .when(entries.length > 0, (el) => el.child(v_flex().h(Math.min(5, entries.length) * 33).px(8).min_h(0)
        .overflow_y_scrollbar().track_scroll(this.runningScroll)
        .children(entries.map((a) => {
          const kind = kindOf(a);
          const title = paneName(a, kind);
          const space = spaceById.get(a.space);
          const pane = paneByAddress.get(a.address);
          const project = space?.name ?? (a.space_name || "Sin proyecto");
          const tab = space?.tabs?.find((item) => item.id === a.tab);
          const subtitle = tab?.named && tab.name !== title ? `${project} · ${tab.name}` : project;
          return h_flex().id(`vp-running-${a.address}`).h(33).flex_none().gap(7).px(8).items_center()
            .rounded(7).cursor_pointer().hover((el) => el.bg(t.hover))
            .accessibility_label(`${title} · ${subtitle} · ${STATE[a.status].label}`)
            .tooltip(`${title} · ${subtitle} · clic derecho: ${a.pinned ? "desfijar" : "fijar arriba"}`)
            .on_click(() => {
              if (space && pane) this.focusPane(space, pane);
              else run("terminal.peek", { terminal: a.address });
            })
            .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); run("terminal.pin", { terminal: a.address, pinned: !a.pinned }); })
            .child(this.paneIcon(t, a, kind))
            .child(v_flex().flex_1().min_w(0)
              .child(h_flex().gap(4).items_center().min_w(0)
                .when(a.pinned, (el) => el.child(div().flex_none().text_size(10).text_color(t.accent).child("●")))
                .child(div().truncate().text_size(12).font_medium().text_color(t.foreground).child(title)))
              .child(div().truncate().text_size(10.5).text_color(t.dim).child(subtitle)))
            .child(this.stateTag(t, a.status, a.since));
        }))));
  }

  render() {
    const t = theme();
    const ps = panes();
    const all = spaces();
    const archived = readArchive();
    const visible = all.filter((s) => !archived.spaces.has(s.id));
    const rows = this.ordered(ps, visible);
    const tabs = new Map(visible.flatMap((s) => (s.tabs ?? []).map((tab) => [tab.id, s])));
    const hidden = all.filter((s) => archived.spaces.has(s.id)).map((s) => ({ type: "space", id: s.id, label: s.name }));
    for (const p of ps) {
      if (p.terminal && tabs.has(p.tab) && archived.terminals.has(p.terminal)) {
        hidden.push({ type: "terminal", id: p.terminal, label: paneName(p), project: tabs.get(p.tab).name });
      }
    }
    const active = agents()
      .filter((a) => a.address && LISTED.has(a.status) && !archived.spaces.has(a.space) && !archived.terminals.has(a.address))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || rank(a.status) - rank(b.status) || (a.since ?? 0) - (b.since ?? 0));
    // ⌘] / ⌘[ walk the agents in this list's order.
    if (!checking()) setAgentOrder(active.map((a) => a.address));
    const spaceById = new Map(visible.map((s) => [s.id, s]));
    const paneByAddress = new Map(ps.filter((p) => p.terminal).map((p) => [p.terminal, p]));
    const colors = shared("space.colors") ?? {};
    return v_flex().id("vo-proyectos").size_full().min_h(0).bg(t.chrome).text_size(13)
      .child(h_flex().h(31).flex_none().pl(16).pr(14).items_center().justify_between().text_size(11.5).font_semibold().text_color(t.dim)
        .child("Proyectos")
        .child(div().child(String(visible.length))))
      .child(v_flex().flex_1().min_h(0).px(8).pb(10).gap(1).overflow_y_scrollbar().track_scroll(this.scroll)
        .children(rows.flatMap((r, i) => this.project(t, r, ps, colors, i, archived.terminals)))
        .when(hidden.length > 0, (el) => el.child(this.hiddenSection(t, hidden))))
      .child(this.runningSection(t, active, spaceById, paneByAddress));
  }
}
