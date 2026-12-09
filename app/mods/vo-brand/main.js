// VO brand header: logo (dark/light variant by theme; click: the guide) and the two ways to start
// work — "Agente" (another agent in the shown project) and "Proyecto" (open a folder). Each says
// where it acts in its tooltip. On a folded rail only icons are shown.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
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
    const space = spaces().find((s) => s.active);
    const button = (id, icon, text, tip, primary, action) => h_flex().id(id).h(28).px(narrow ? 0 : 10).gap(6).flex_none()
      .when(narrow, (el) => el.w(28).justify_center())
      .items_center().rounded(8).cursor_pointer().text_size(12).font_semibold()
      .when(primary, (el) => el.bg(t.accent).text_color(t.accent_foreground).hover((s) => s.opacity(0.88)))
      .when(!primary, (el) => el.border_1().border_color(t.input).text_color(t.foreground).hover((s) => s.border_color(t.accent)))
      .tooltip(tip).on_click(action)
      .child(svg(`mods/workspace-chrome/${icon}.svg`).size(13).text_color(primary ? t.accent_foreground : t.muted))
      .when(!narrow, (el) => el.child(text));
    const agent = button("vo-new-agent", "plus", "Agente",
      space ? `Nuevo agente en ${space.name} (⌘N)` : "Nuevo agente (⌘N)", false, () => this.open("agente"));
    const project = button("vo-new-project", "folder-plus", "Proyecto", "Abrir una carpeta como proyecto (⌘O)", true, () => this.open("proyecto"));
    const logoEl = div().id("vo-logo").flex_none().cursor_pointer().tooltip("Guía y atajos de VO (⌘/)")
      .on_click(() => openOverlay({ mod: "vo-atajos", kind: "dialog", ...DIALOG.guide }))
      .child(image(logo).w(narrow ? 36 : 40).h(narrow ? 23 : 25));
    const onSize = (size, cx) => { if (Math.abs(size.width - this.width) > 1) { this.width = size.width; cx.notify(); } };
    if (narrow) {
      return v_flex().id("vo-brand").size_full().items_center().justify_center().gap(6).on_size_change(onSize)
        .child(logoEl);
    }
    return h_flex().id("vo-brand").size_full().px(16).items_center().gap(8).on_size_change(onSize)
      .child(logoEl)
      .child(div().flex_1().min_w(0))
      .child(agent)
      .child(project);
  }
}
