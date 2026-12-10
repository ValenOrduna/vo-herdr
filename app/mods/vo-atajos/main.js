// VO guide (⌘/): what each part of the window is for (kit.js GUIDE), then every macOS shortcut,
// grouped and searchable (kit.js SHORTCUTS, the same list scripts/check.mjs compares with keys.json).
import { View, div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { props, closeOverlay, openOverlay, theme, checking } from "herdr";
import { SHORTCUTS, GUIDE, DIALOG } from "./kit.js";

export default class VoAtajos extends View {
  init(_props, cx) {
    this.query = "";
    this.search = InputState.new({ value: "", placeholder: "Buscar un atajo: rama, panel, agente…" });
    this.search.on("change", (_e, cx) => { this.query = this.search.value().trim().toLowerCase(); cx.notify(); });
    this.handle = cx.focus_handle();
    if (checking()) return;
    this.search.focus();
    cx.timer.after(300, () => this.search.focus());
  }

  close() {
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }

  render() {
    const t = theme();
    const q = this.query;
    const row = ([, keys, what]) => h_flex().w_full().h(24).gap(10).items_center()
      .child(div().w(78).flex_none().text_size(12).font_semibold().text_color(t.accent).child(keys))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(what));
    const groups = SHORTCUTS.map((g) => ({
      group: g.group,
      items: q ? g.items.filter(([, keys, what]) => `${keys} ${what} ${g.group}`.toLowerCase().includes(q)) : g.items,
    })).filter((g) => g.items.length);
    const group = (g) => v_flex().w_full().gap(1).pb(12)
      .child(div().pb(4).text_size(10.5).font_semibold().text_color(t.dim).child(g.group.toUpperCase()))
      .children(g.items.map(row));
    const half = Math.ceil(groups.length / 2);
    const part = ([title, text], i) => v_flex().flex_1().min_w(0).p(10).gap(4).rounded(9).border_1().border_color(t.border).bg(t.background)
      .child(h_flex().gap(6).items_center()
        .child(div().size(18).flex_none().rounded(9).bg(t.accent).flex().items_center().justify_center()
          .text_size(10.5).font_semibold().text_color(t.accent_foreground).child(String(i + 1)))
        .child(div().text_size(12).font_semibold().child(title)))
      .child(div().text_size(11.5).text_color(t.muted).child(text));
    return v_flex().id("vo-atajos").track_focus(this.handle)
      .on_key_down((e, cx) => { if (e.key === "escape" || (e.modifiers?.platform && e.key === "/")) { this.close(); cx.stop_propagation(); } })
      .size_full().min_h(0).p(20).bg(t.popover).text_color(t.foreground)
      .child(h_flex().pb(12).items_center()
        .child(div().flex_1().text_size(16).font_semibold().child("Guía de VO"))
        // Settings live one click away from the guide: the place people look first.
        .child(h_flex().id("va-open-settings").h(26).px(10).mr(10).items_center().rounded(7).border_1().border_color(t.input)
          .text_size(11.5).text_color(t.foreground).cursor_pointer().hover((s) => s.border_color(t.accent))
          .tooltip("Elegí tus agentes y qué paneles ver")
          .on_click(() => { this.close(); openOverlay({ mod: "vo-ajustes", kind: "dialog", ...DIALOG.ajustes }); })
          .child("Ajustes ⌥⌘,"))
        .child(div().text_size(11).text_color(t.dim).child("⌘/ o Esc para cerrar")))
      .when(!q, (el) => el
        .child(div().pb(6).text_size(10.5).font_semibold().text_color(t.dim).child("CÓMO ESTÁ ORGANIZADA LA VENTANA"))
        .child(h_flex().gap(8).pb(8).items_start().children(GUIDE.slice(0, 2).map((g, i) => part(g, i))))
        .child(h_flex().gap(8).pb(14).items_start().children(GUIDE.slice(2).map((g, i) => part(g, i + 2)))))
      .child(Input.new(this.search).h(32).px(10).mb(12).rounded(8).border_1().border_color(t.input).bg(t.background)
        .text_size(12.5).text_color(t.foreground))
      .child(h_flex().flex_1().min_h(0).gap(24).items_start().overflow_y_scrollbar()
        .when(!groups.length, (el) => el.child(div().text_size(12).text_color(t.dim).child(`Ningún atajo coincide con «${q}».`)))
        .child(v_flex().flex_1().min_w(0).children(groups.slice(0, half).map(group)))
        .child(v_flex().flex_1().min_w(0).children(groups.slice(half).map(group))))
      .child(div().pt(8).text_size(11).text_color(t.dim)
        .child("Clic derecho en cualquier proyecto o agente muestra sus acciones. Rescate: ctrl-alt-shift-esc vuelve al layout de Herdr."));
  }
}
