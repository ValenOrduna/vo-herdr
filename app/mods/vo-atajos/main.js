// VO shortcuts sheet (⌘/): every macOS shortcut of the VO setup, grouped, from kit.js's
// SHORTCUTS (the same list scripts/check.mjs compares with keys.json).
import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, closeOverlay, theme } from "herdr";
import { SHORTCUTS } from "./kit.js";

export default class VoAtajos extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  close() {
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }

  render() {
    const t = theme();
    const row = ([, keys, what]) => h_flex().w_full().h(24).gap(10).items_center()
      .child(div().w(78).flex_none().text_size(12).font_semibold().text_color(t.accent).child(keys))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(what));
    const group = (g) => v_flex().w_full().gap(1).pb(12)
      .child(div().pb(4).text_size(11).font_semibold().text_color(t.dim).child(g.group.toUpperCase()))
      .children(g.items.map(row));
    const half = Math.ceil(SHORTCUTS.length / 2);
    return v_flex().id("vo-atajos").track_focus(this.handle)
      .on_key_down((e, cx) => { if (e.key === "escape" || (e.modifiers?.platform && e.key === "/")) { this.close(); cx.stop_propagation(); } })
      .size_full().min_h(0).p(20).bg(t.popover).text_color(t.foreground)
      .child(h_flex().pb(14).items_center()
        .child(div().flex_1().text_size(15).font_semibold().child("Atajos de VO"))
        .child(div().text_size(11).text_color(t.dim).child("⌘/ o Esc para cerrar")))
      .child(h_flex().flex_1().min_h(0).gap(24).items_start().overflow_y_scrollbar()
        .child(v_flex().flex_1().min_w(0).children(SHORTCUTS.slice(0, half).map(group)))
        .child(v_flex().flex_1().min_w(0).children(SHORTCUTS.slice(half).map(group))))
      .child(div().pt(8).text_size(11).text_color(t.dim)
        .child("Rescate: ctrl-alt-shift-esc vuelve al layout original de Herdr. Todo está en keys.json."));
  }
}
