// VO projects: every space is a project row (dot, name, git branch, "+"), collapsible,
// Terminals/agents show their program icon and live state. Hiding is display only.
// Worktree spaces nest under their repo's main checkout (display only; space order is untouched).
import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { agents, spaces, panes, run, openOverlay, exec, theme, shared, setAgentOrder, checking } from "herdr";

const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };
const PALETTE = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
const KINDS = [
  { re: /claude/, name: "Claude", icon: "claude" },
  { re: /codex/, name: "Codex", icon: "codex" },
  { re: /\bagy\b|antigravity/, name: "Antigravity", icon: "gemini", tint: "#4285F4" },
  { re: /gemini/, name: "Gemini", icon: "gemini", tint: "#4285F4" },
];
const ARCHIVE_KEY = "vo-proyectos.archived";
const archiveIds = (value) => new Set(Array.isArray(value) ? value.filter((id) => typeof id === "string") : []);

function readArchive() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(ARCHIVE_KEY) ?? "{}"); } catch {}
  return { spaces: archiveIds(saved?.spaces), terminals: archiveIds(saved?.terminals) };
}
const STATE = {
  working: { label: "trabajando", tone: "working" },
  blocked: { label: "te espera", tone: "blocked" },
  done: { label: "listo", tone: "done" },
  idle: { label: "inactivo", tone: null },
};

const kindOf = (p) => {
  const hay = `${p.program?.key ?? ""} ${p.program?.name ?? ""} ${p.app ?? ""}`.toLowerCase();
  return KINDS.find((k) => k.re.test(hay)) ?? null;
};
const paneName = (p, kind = kindOf(p)) => kind?.name ?? p.program?.name ?? p.title ?? "Terminal";
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
const repoName = (common) => {
  if (common.endsWith("/.git")) return base(common.slice(0, -5));
  const own = base(common);
  return own === ".bare" ? base(common.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
};
const placeOf = (s, ps) => {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder || "";
};

export default class VoProyectos extends View {
  init(_props, cx) {
    this.git = {};      // folder -> { repo, linked } | null
    this.asked = new Set();
    this.scroll = ScrollHandle.new();
    this.runningScroll = ScrollHandle.new();
    this.archiveOpen = false;
    this.collapsed = {}; // space id -> true (collapsed) / false (expanded), explicit user choice
    try { this.collapsed = JSON.parse(localStorage.getItem("vo-proyectos.collapsed") ?? "{}") || {}; } catch { this.collapsed = {}; }
    if (checking()) return;
    this.look(cx);
    cx.timer.every(2000, (cx) => this.look(cx));
  }

  // Which repo each space's folder belongs to, asked once per folder.
  look(cx) {
    const ps = panes();
    for (const s of spaces()) {
      if (s.machine) continue;
      const dir = placeOf(s, ps);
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
            this.git[dir] = { repo: c, name: repoName(c), linked: c !== `${t}/.git` };
          } else this.git[dir] = null;
        } catch { this.git[dir] = null; this.asked.delete(dir); }
        cx.notify();
      });
    }
  }

  isOpen(s) {
    const v = this.collapsed[s.id];
    return v === undefined ? s.active : !v;
  }

  toggle(s, cx) {
    this.collapsed[s.id] = this.isOpen(s);
    localStorage.setItem("vo-proyectos.collapsed", JSON.stringify(this.collapsed));
    cx.notify();
  }

  add(mode, s) {
    const ps = panes();
    openOverlay({
      mod: "vo-proyecto", kind: "dialog", width: 520, height: mode === "proyecto" ? 350 : 270,
      props: { mode, space: s?.id, folder: s ? (s.folder || placeOf(s, ps)) : ps.find((p) => p.focused)?.cwd },
    });
  }

  focusPane(s, p) {
    if (!s.active) run("space.select", { id: s.id });
    run("tab.select", { id: p.tab });
    run("pane.focus", { pane: p.pane });
  }

  changeArchive(type, id, hide, cx) {
    const state = readArchive();
    const ids = type === "space" ? state.spaces : state.terminals;
    if (hide) ids.add(id);
    else ids.delete(id);
    localStorage.setItem(ARCHIVE_KEY, JSON.stringify({ spaces: [...state.spaces], terminals: [...state.terminals] }));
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
    const list = sp.map((s) => ({ s, g: this.git[placeOf(s, ps)] ?? null }));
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

  stateTag(t, st) {
    if (st === "working") {
      return h_flex().flex_none().gap(5).items_center().text_size(11.5).text_color(t.working)
        .child(svg("mods/workspace-chrome/spinner.svg").size(11).flex_none().text_color(t.working).spin(900))
        .child(div().child(STATE.working.label));
    }
    const info = STATE[st] ?? STATE.idle;
    const color = info.tone ? t[info.tone] : t.dim;
    return h_flex().flex_none().gap(5).items_center().text_size(11.5).text_color(color)
      .child(st === "idle" ? div().size(6).rounded(3).border_1().border_color(t.dim) : div().size(6).rounded(3).bg(color))
      .child(div().child(info.label));
  }

  paneIcon(t, p, kind) {
    if (kind) {
      const path = `icons/${kind.icon}.svg`;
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
        .when(Boolean(tab?.named) && ![name, p.program?.name].some((n) => n?.toLowerCase() === tab.name.toLowerCase()), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(tab.name))))
      .when(Boolean(p.status), (el) => el.child(this.stateTag(t, p.status)))
      .child(this.hideButton(t, "terminal", p.terminal));
  }

  project(t, r, ps, colors, idx, archivedTerminals) {
    const { s, g, depth } = r;
    const open = this.isOpen(s);
    const kids = ps.filter((p) => p.terminal && !archivedTerminals.has(p.terminal) && (s.tabs ?? []).some((x) => x.id === p.tab));
    const color = colors[s.id] ?? PALETTE[idx % PALETTE.length];
    const fill = color.startsWith("#") ? color : (MARK[color] ?? t[color] ?? t.dim);
    const branch = s.branch && s.branch !== "main" && s.branch !== "master" ? s.branch : (s.branch ?? "");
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
      .child(div().flex_initial().min_w(40).truncate().text_size(13).font_semibold().text_color(t.foreground).child(s.name))
      .child(h_flex().flex_1().min_w(0).justify_end().items_center().gap(4).text_size(11.5).text_color(t.dim)
        .when(Boolean(branch), (el) => el.child(svg("mods/workspace-chrome/branch.svg").size(11).flex_none().text_color(t.dim)))
        .when(Boolean(branch), (el) => el.child(div().min_w(0).truncate().child(branch))))
      .child(div().id(`vp-add-${s.id}`).size(22).flex_none().flex().items_center().justify_center().rounded(6)
        .hover((x) => x.bg(t.raised)).tooltip("Agregar agente a este proyecto")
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
    return v_flex().id("vp-running").flex_none().pt(5).pb(6).border_t(1).border_color(t.border)
      .child(h_flex().h(28).px(16).gap(7).items_center().text_size(11.5).font_semibold().text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().child("Agentes activos"))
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
            .accessibility_label(`${title} · ${subtitle} · ${STATE[a.status].label}`).tooltip(`${title} · ${subtitle}`)
            .on_click(() => {
              if (space && pane) this.focusPane(space, pane);
              else run("terminal.peek", { terminal: a.address });
            })
            .child(this.paneIcon(t, a, kind))
            .child(v_flex().flex_1().min_w(0)
              .child(div().truncate().text_size(12).font_medium().text_color(t.foreground).child(title))
              .child(div().truncate().text_size(10.5).text_color(t.dim).child(subtitle)))
            .child(this.stateTag(t, a.status));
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
    const agentOrder = [];
    for (const p of ps) {
      if (!p.terminal || !tabs.has(p.tab)) continue;
      if (archived.terminals.has(p.terminal)) {
        hidden.push({ type: "terminal", id: p.terminal, label: paneName(p), project: tabs.get(p.tab).name });
      } else if (p.status) agentOrder.push(p.terminal);
    }
    setAgentOrder(agentOrder);
    const active = agents()
      .filter((agent) => agent.address && (agent.status === "working" || agent.status === "blocked")
        && !archived.spaces.has(agent.space) && !archived.terminals.has(agent.address))
      .sort((a, b) => Number(b.status === "blocked") - Number(a.status === "blocked"));
    const spaceById = new Map(visible.map((s) => [s.id, s]));
    const paneByAddress = new Map(ps.filter((p) => p.terminal).map((p) => [p.terminal, p]));
    const colors = shared("space.colors") ?? {};
    return v_flex().id("vo-proyectos").size_full().min_h(0).bg(t.chrome).text_size(13)
      .child(h_flex().h(31).flex_none().pl(16).pr(10).items_center().justify_between().text_size(11.5).font_semibold().text_color(t.dim)
        .child("Proyectos")
        .child(div().id("vp-new").size(26).flex_none().flex().items_center().justify_center().rounded(6)
          .hover((x) => x.bg(t.hover).text_color(t.foreground)).tooltip("Agregar una carpeta como proyecto")
          .on_click(() => this.add("proyecto", null)).child(svg("mods/workspace-chrome/plus.svg").size(14))))
      .child(v_flex().flex_1().min_h(0).px(8).pb(10).gap(1).overflow_y_scrollbar().track_scroll(this.scroll)
        .children(rows.flatMap((r, i) => this.project(t, r, ps, colors, i, archived.terminals)))
        .when(hidden.length > 0, (el) => el.child(this.hiddenSection(t, hidden))))
      .child(this.runningSection(t, active, spaceById, paneByAddress));
  }
}
