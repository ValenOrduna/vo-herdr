// VO confirmation (Spanish): asks before something that ends terminals, and says what happens
// and what does not (files on disk are never touched). Props:
//   { title, detail (text or lines), danger, yes: { label, command: { name, args } }, alt?: { label, hide: { type, id } } }
// Enter confirms, Esc cancels.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, theme } from "herdr";
import { setHidden } from "./kit.js";

export default class VoConfirm extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  close() { closeOverlay(props()?.overlay); }

  yes() {
    const p = props() ?? {};
    this.close();
    if (p.yes?.command) run(p.yes.command.name, p.yes.command.args ?? {});
  }

  alt() {
    const h = props()?.alt?.hide;
    this.close();
    if (h) setHidden(h.type, h.id, true);
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const red = t.blocked ?? "#E5484D";
    // One sentence per line: short lines read at a glance and never depend on wrapping.
    const lines = Array.isArray(p.detail) ? p.detail : String(p.detail ?? "").split(/(?<=\.)\s+/).filter(Boolean);
    const button = (id, label, kind, action) => h_flex().id(id).h(32).px(14).items_center().rounded(8).border_1()
      .border_color(kind === "danger" ? red : t.input).bg(kind === "danger" ? red : t.raised)
      .text_color(kind === "danger" ? "#ffffff" : t.foreground).text_size(12.5).font_medium().cursor_pointer()
      .hover((s) => s.opacity(0.88)).on_click(action).child(label);
    return v_flex().id("vo-confirm").track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "enter") this.yes();
        else if (e.key === "escape") this.close();
        else return;
        cx.stop_propagation();
      })
      .size_full().min_h(0).p(20).gap(12).bg(t.popover).text_color(t.foreground)
      .child(h_flex().gap(10).items_center()
        .when(Boolean(p.danger), (el) => el.child(div().size(28).flex_none().rounded(14).bg(t.raised).flex().items_center().justify_center()
          .child(svg("mods/workspace-chrome/x.svg").size(14).text_color(red))))
        .child(div().flex_1().min_w(0).text_size(15).font_semibold().child(p.title ?? "¿Seguro?"))
        .child(div().flex_none().text_size(11).text_color(t.dim).child("Esc")))
      .child(v_flex().w_full().min_w(0).gap(4).text_size(12.5).text_color(t.muted)
        .children(lines.map((line) => div().w_full().min_w(0).child(line))))
      .child(div().flex_1().min_h(0))
      .child(h_flex().gap(8).items_center()
        .when(Boolean(p.alt), (el) => el.child(button("vc-alt", p.alt.label, "plain", () => this.alt())))
        .child(div().flex_1())
        .child(button("vc-no", "Cancelar", "plain", () => this.close()))
        .child(button("vc-yes", `${p.yes?.label ?? "Confirmar"} ↩`, p.danger ? "danger" : "plain", () => this.yes())));
  }
}
