// VO context menu (Spanish), opened by right-click or the "⋯" button on a sidebar row.
// props { kind: "project" | "terminal", target }:
//   project  → target { space }
//   terminal → target { space, pane, terminal, tab, name }
// ↑/↓ move, Enter runs, Esc closes. Destructive items sit last, in red, after a divider.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, openOverlay, theme, spaces, panes, agents, exec } from "herdr";
import { DIALOG, placeOf, setHidden, confirmRemoveProject, closeTerminal, prefs } from "./kit.js";

const ICON = (name) => `mods/workspace-chrome/${name}.svg`;

function projectItems(space) {
  const dialog = (mod, mode) => () => openOverlay({
    mod, kind: "dialog", ...DIALOG[mode],
    props: { mode, space: space.id, folder: placeOf(space, panes()) },
  });
  const show = () => { if (!space.active) run("space.select", { id: space.id }); };
  return [
    { label: "Nuevo agente aquí", keys: "⌘N", icon: "plus", act: () => { show(); dialog("vo-proyecto", "agente")(); } },
    { label: "Nueva rama (worktree)", keys: "⌘⇧B", icon: "git-branch", act: () => { show(); dialog("vo-branch", "rama")(); } },
    // The board only for people who use the VO workflow (Ajustes de VO).
    ...(prefs().workflow ? [{ label: "Abrir tablero VO", keys: "⌘⇧V", icon: "layers", act: () => {
      show(); run("layout.select", { stack: "panel-body", child: "vo" }); run("layout.show", { id: "panel" });
    } }] : []),
    { label: "Abrir en Finder", icon: "folder", act: () => { exec("open", [placeOf(space, panes())]).catch(() => {}); } },
    { label: "Renombrar", keys: "⌘⇧R", icon: "square-pen", act: () => run("space.rename", { id: space.id }) },
    { divider: true },
    { label: "Ocultar de la barra", keys: "⌘⇧H", icon: "archive", hint: "sigue abierto", act: () => setHidden("space", space.id, true) },
    { label: "Quitar de Herdr…", keys: "⌥⌘⌫", icon: "x", danger: true, act: () => confirmRemoveProject(space.id) },
  ];
}

function terminalItems(tg) {
  const a = agents().find((x) => x.address === tg.terminal);
  const items = [
    { label: "Ir a esta terminal", icon: "terminal", act: () => {
      if (tg.space) run("space.select", { id: tg.space });
      if (tg.tab) run("tab.select", { id: tg.tab });
      if (tg.pane) run("pane.focus", { pane: tg.pane });
    } },
  ];
  if (a) items.push({ label: a.pinned ? "Desfijar" : "Fijar arriba en Agentes", icon: a.pinned ? "pin-off" : "pin",
    act: () => run("terminal.pin", { terminal: a.address, pinned: !a.pinned }) });
  if (tg.tab) items.push({ label: "Renombrar pestaña", keys: "⌘R", icon: "square-pen", act: () => run("tab.rename", { id: tg.tab }) });
  items.push(
    { divider: true },
    { label: "Ocultar de la barra", icon: "archive", hint: "sigue corriendo", act: () => setHidden("terminal", tg.terminal, true) },
    { label: "Cerrar terminal…", icon: "x", danger: true, act: () => closeTerminal(tg.pane, tg.terminal, tg.name ?? "la terminal") },
  );
  return items;
}

export default class VoMenu extends View {
  init(_props, cx) {
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  items() {
    const p = props() ?? {};
    if (p.kind === "project") {
      const space = spaces().find((s) => s.id === p.target?.space);
      return space ? projectItems(space) : [];
    }
    return p.target?.pane ? terminalItems(p.target) : [];
  }

  choose(item) {
    if (!item || item.divider) return;
    closeOverlay(props()?.overlay);
    item.act();
  }

  render() {
    const t = theme();
    const list = this.items();
    const real = list.map((it, i) => (it.divider ? null : i)).filter((i) => i !== null);
    if (!real.includes(this.at)) this.at = real[0] ?? 0;
    const p = props() ?? {};
    const space = spaces().find((s) => s.id === p.target?.space);
    const title = p.kind === "project" ? space?.name : p.target?.name;
    const step = (dir) => { const k = real.indexOf(this.at); this.at = real[(k + dir + real.length) % real.length]; };
    return v_flex().id("vo-menu").track_focus(this.handle).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") step(1);
        else if (e.key === "up") step(-1);
        else if (e.key === "enter") this.choose(list[this.at]);
        else if (e.key === "escape") closeOverlay(props()?.overlay);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .when(Boolean(title), (el) => el.child(div().px(8).pt(4).pb(5).text_size(11).font_semibold().text_color(t.dim).truncate().child(title)))
      .children(list.map((it, i) => it.divider
        ? div().mx(7).my(4).h(1).bg(t.border)
        : h_flex().id(`vm-${i}`).h(30).px(8).gap(9).rounded(7).items_center()
          .text_color(it.danger ? t.blocked : t.foreground)
          .when(i === this.at, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .on_hover((on, cx) => { if (on && this.at !== i) { this.at = i; cx.notify(); } })
          .on_click(() => this.choose(it))
          .child(svg(ICON(it.icon)).size(14).flex_none().text_color(it.danger ? t.blocked : t.muted))
          .child(div().flex_1().min_w(0).truncate().child(it.label))
          .when(Boolean(it.hint), (el) => el.child(div().flex_none().text_size(10.5).text_color(t.dim).child(it.hint)))
          .when(Boolean(it.keys), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(it.keys)))));
  }
}
