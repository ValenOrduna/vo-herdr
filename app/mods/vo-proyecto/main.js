// VO project dialog (Spanish UI by request).
// mode "proyecto": pick a folder and open it as a new space, optionally with an agent in its first tab.
// mode "agente": add another agent tab to the current space (each project can run several agents).
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, closeOverlay, theme, spaces, panes, run, pickFolder } from "herdr";

const AGENTS = [
  { key: "claude", name: "Claude", color: "#D97757", argv: ["claude"] },
  { key: "codex", name: "Codex", color: "#10A37F", argv: ["codex"] },
  { key: "agy", name: "Antigravity", color: "#4285F4", argv: ["agy"] },
  { key: "shell", name: "Terminal", color: "#8A8D93", argv: null },
];

const baseName = (path) => String(path || "").replace(/\/+$/, "").split("/").pop() || "";

export default class VoProyecto extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.mode = p.mode === "agente" ? "agente" : "proyecto";
    this.agent = "claude";
    this.folder = this.mode === "agente" ? (p.folder ?? panes().find((x) => x.focused)?.cwd ?? "") : "";
    this.error = "";
    this.name = InputState.new({ value: "", placeholder: "Nombre (opcional)" });
    this.name.on("submit", () => this.submit());
    this.handle = cx.focus_handle();
  }

  close() {
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }

  choose(cx) {
    cx.spawn(async (cx) => {
      const folder = await pickFolder({ prompt: "Elegí la carpeta del proyecto" });
      if (folder) { this.folder = folder; this.error = ""; }
      cx.notify();
    });
  }

  submit() {
    const agent = AGENTS.find((a) => a.key === this.agent);
    if (this.mode === "proyecto") {
      if (!this.folder) { this.error = "Elegí una carpeta primero."; return; }
      const name = this.name.value().trim() || baseName(this.folder);
      run("space.new", { name, folder: this.folder, tab: agent.name, ...(agent.argv ? { argv: agent.argv } : {}) });
    } else {
      const space = spaces().find((s) => s.id === props()?.space) ?? spaces().find((s) => s.active);
      run("tab.new", { space: space?.id, folder: this.folder || undefined, name: agent.name, ...(agent.argv ? { argv: agent.argv } : {}) });
    }
    this.close();
  }

  render(cx) {
    const t = theme();
    const project = this.mode === "proyecto";
    const label = (text) => div().pt(14).pb(7).text_size(11.5).text_color(t.dim).child(text);
    const button = (id, text, primary, action) => h_flex().id(id).h(32).px(14).items_center().rounded(8)
      .border_1().border_color(primary ? t.accent : t.input).bg(primary ? t.accent : t.raised)
      .text_color(primary ? t.accent_foreground : t.foreground).text_size(12.5).font_medium().cursor_pointer()
      .hover((s) => s.opacity(0.88)).on_click(action).child(text);
    const agent = (a) => {
      const on = this.agent === a.key;
      return h_flex().id(`vp-${a.key}`).flex_1().h(38).items_center().justify_center().gap(7).rounded(9)
        .border_1().border_color(on ? a.color : t.input).bg(on ? a.color : t.raised)
        .text_color(on ? "#ffffff" : t.foreground).text_size(12.5).font_semibold().cursor_pointer()
        .hover((s) => s.opacity(0.88))
        .on_click((_e, cx) => { this.agent = a.key; cx.notify(); })
        .child(div().size(8).rounded(4).bg(on ? "#ffffff" : a.color))
        .child(a.name);
    };
    const folderRow = h_flex().id("vp-folder").h(36).px(10).gap(8).items_center().rounded(9).border_1()
      .border_color(t.input).bg(t.background).cursor_pointer().hover((s) => s.border_color(t.accent))
      .on_click((_e, cx) => this.choose(cx))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5)
        .text_color(this.folder ? t.foreground : t.dim)
        .child(this.folder ? this.folder.replace(/^\/Users\/[^/]+/, "~") : "Elegir carpeta…"))
      .child(div().text_size(11.5).text_color(t.accent).child(this.folder ? "Cambiar" : "Buscar"));

    return v_flex().id("vo-proyecto").track_focus(this.handle)
      .on_key_down((e, cx) => { if (e.key === "escape") { this.close(); cx.stop_propagation(); } })
      .w_full().min_h(0).p(18).bg(t.popover).text_color(t.foreground)
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().child(project ? "Nuevo proyecto" : "Nuevo agente"))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(label(project ? "Carpeta" : "Carpeta del agente"))
      .child(folderRow)
      .when(project, (el) => el
        .child(label("Nombre"))
        .child(Input.new(this.name).h(36).px(10).rounded(9).border_1().border_color(t.input)
          .bg(t.background).text_size(12.8).text_color(t.foreground)))
      .child(label(project ? "Agente para empezar" : "Agente"))
      .child(h_flex().gap(8).children(AGENTS.map(agent)))
      .when(Boolean(this.error), (el) => el.child(div().pt(8).text_size(11.5).text_color(t.blocked).child(this.error)))
      .child(h_flex().pt(18).gap(8).justify_end()
        .child(button("vp-cancel", "Cancelar", false, () => this.close()))
        .child(button("vp-create", project ? "Crear proyecto" : "Abrir agente", true, (_e, cx) => { this.submit(); cx.notify(); })));
  }
}
