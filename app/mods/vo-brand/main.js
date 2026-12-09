// VO brand header: logo (dark/light variant by theme; click: shortcuts sheet) and the
// "+ Agente" / "+ Proyecto" buttons (Spanish copy by request).
import { View, div, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, spaces, panes, openOverlay } from "herdr";
import { DIALOG, placeOf } from "./kit.js";

const lum = (hex) => {
  const h = String(hex || "#000000").replace("#", "");
  const n = (i) => parseInt(h.slice(i, i + 2), 16) / 255;
  return 0.2126 * n(0) + 0.7152 * n(2) + 0.0722 * n(4);
};

export default class VoBrand extends View {
  init() {
    this.width = 268;
  }

  open(mode) {
    const space = spaces().find((s) => s.active);
    openOverlay({
      mod: "vo-proyecto", kind: "dialog", ...DIALOG[mode],
      props: { mode, space: space?.id, folder: mode === "agente" && space ? placeOf(space, panes()) : undefined },
    });
  }

  render() {
    const t = theme();
    const dark = lum(t.chrome ?? t.background) < 0.5;
    const logo = dark ? "mods/vo-brand/logo-dark.png" : "mods/vo-brand/logo-light.png";
    const narrow = this.width < 160;
    return h_flex().id("vo-brand").size_full().px(narrow ? 0 : 16).items_center().gap(10)
      .when(narrow, (el) => el.justify_center())
      .on_size_change((size, cx) => { if (Math.abs(size.width - this.width) > 1) { this.width = size.width; cx.notify(); } })
      .child(div().id("vo-logo").flex_none().cursor_pointer().tooltip("Atajos de VO (⌘/)")
        .on_click(() => openOverlay({ mod: "vo-atajos", kind: "dialog", width: 760, height: 640 }))
        .child(image(logo).w(narrow ? 36 : 40).h(narrow ? 23 : 25)))
      .when(!narrow, (el) => el
        .child(div().flex_1().min_w(0))
        .child(h_flex().id("vo-new-agent").h(26).px(9).flex_none().items_center().rounded(7)
          .border_1().border_color(t.input).text_color(t.foreground).text_size(12).font_medium().cursor_pointer()
          .hover((s) => s.border_color(t.accent)).tooltip("Abrir otro agente en este proyecto (⌘N)")
          .on_click(() => this.open("agente")).child("+ Agente"))
        .child(h_flex().id("vo-new-project").h(26).px(10).flex_none().items_center().rounded(7)
          .bg(t.accent).text_color(t.accent_foreground).text_size(12).font_semibold().cursor_pointer()
          .hover((s) => s.opacity(0.85)).tooltip("Agregar una carpeta como proyecto (⌘O)")
          .on_click(() => this.open("proyecto")).child("+ Proyecto")));
  }
}
