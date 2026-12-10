// VO settings (⌥⌘,): which agents this person uses and which VO parts they want.
// Every change applies at once in every mod (shared "vo.prefs") and is saved to vo.json.
// Someone who only uses Claude turns the others off: no Codex or Antigravity buttons anywhere.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, theme, setShared, checking } from "herdr";
import { AGENTS, prefs, savePrefs, enabledAgents, preferredAgent, installed, tilde, prefsPath } from "./kit.js";

export default class VoAjustes extends View {
  init(_props, cx) {
    this.found = {}; // agent key or "vos" -> installed?
    this.note = "";
    this.handle = cx.focus_handle();
    if (checking()) return;
    this.handle.focus();
    cx.spawn(async (cx) => {
      for (const bin of [...AGENTS.map((a) => a.key), "vos"]) {
        const argv0 = AGENTS.find((a) => a.key === bin)?.argv[0] ?? bin;
        this.found[bin] = await installed(argv0);
      }
      cx.notify();
    });
  }

  close() {
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }

  toggleAgent(key, cx) {
    const on = enabledAgents().map((a) => a.key);
    const next = on.includes(key) ? on.filter((k) => k !== key) : AGENTS.map((a) => a.key).filter((k) => k === key || on.includes(k));
    if (!next.length) { this.note = "Dejá al menos un agente."; cx.notify(); return; }
    this.note = "";
    savePrefs({ agents: next });
    cx.notify();
  }

  render(cx) {
    const t = theme();
    const p = prefs();
    const on = new Set(enabledAgents().map((a) => a.key));
    const label = (text) => div().pt(16).pb(7).text_size(10.5).font_semibold().text_color(t.dim).child(text.toUpperCase());
    const toggle = (id, value) => h_flex().id(id).w(34).h(20).p(2).flex_none().rounded(10)
      .bg(value ? t.accent : t.input).when(value, (el) => el.justify_end())
      .child(div().size(16).rounded(8).bg("#ffffff"));
    const row = (id, dot, title, hint, value, action, warn) => h_flex().id(id).h(44).px(10).gap(10).items_center().rounded(9)
      .border_1().border_color(value ? t.accent : t.input).bg(t.background).cursor_pointer()
      .hover((s) => s.border_color(t.accent)).on_click(action)
      .when(Boolean(dot), (el) => el.child(div().size(9).flex_none().rounded(5).bg(dot)))
      .child(v_flex().flex_1().min_w(0)
        .child(div().text_size(12.8).font_semibold().text_color(t.foreground).child(title))
        .when(Boolean(hint), (el) => el.child(div().truncate().text_size(11).text_color(warn ? t.blocked : t.dim).child(hint))))
      .child(toggle(`${id}-sw`, value));
    const where = (key) => this.found[key] === undefined ? "" : this.found[key] ? "instalado" : "no está en el PATH";
    const agentRow = (a) => row(`va-agent-${a.key}`, a.color, a.name, where(a.key), on.has(a.key),
      (_e, cx) => this.toggleAgent(a.key, cx), this.found[a.key] === false && on.has(a.key));
    const enabled = enabledAgents();
    const preferred = preferredAgent().key;
    const chip = (a) => h_flex().id(`va-pref-${a.key}`).h(26).px(10).gap(6).items_center().rounded(13).text_size(11.5)
      .border_1().border_color(preferred === a.key ? a.color : t.input).bg(preferred === a.key ? t.selected : t.background)
      .text_color(preferred === a.key ? t.foreground : t.muted).cursor_pointer().hover((s) => s.border_color(a.color))
      .on_click((_e, cx) => { setShared("vo.agent", a.key); cx.notify(); })
      .child(div().size(7).rounded(4).bg(a.color)).child(a.name);

    return v_flex().id("vo-ajustes").track_focus(this.handle)
      .on_key_down((e, cx) => { if (e.key === "escape" || e.key === "enter") { this.close(); cx.stop_propagation(); } })
      .size_full().min_h(0).p(20).bg(t.popover).text_color(t.foreground).overflow_y_scrollbar()
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().child("Ajustes de VO"))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(div().pt(4).text_size(11.5).text_color(t.dim).child("Lo que apagues desaparece de diálogos, tablero y Límites."))
      .child(label("Agentes que usás"))
      .child(v_flex().gap(6).children(AGENTS.map(agentRow)))
      .when(Boolean(this.note), (el) => el.child(div().pt(6).text_size(11.5).text_color(t.blocked).child(this.note)))
      .when(enabled.length > 1, (el) => el
        .child(label("Agente del tablero y de ¿Qué sigo?"))
        .child(h_flex().gap(6).flex_wrap().children(enabled.map(chip))))
      .child(label("Partes de VO"))
      .child(v_flex().gap(6)
        .child(row("va-workflow", null, "Flujo VO (vo-skills)",
          this.found.vos === false ? "vos no está instalado: el tablero no va a tener datos" : "Tablero, presets, ⌥⌘N y chips de tickets",
          p.workflow, () => savePrefs({ workflow: !p.workflow }), this.found.vos === false && p.workflow))
        .child(row("va-usage", null, "Límites de uso",
          enabled.some((a) => a.limits) ? "Ventanas de 5 h y semana, costo de hoy" : "Ninguno de tus agentes tiene datos de límites",
          p.usage, () => savePrefs({ usage: !p.usage }), !enabled.some((a) => a.limits) && p.usage))
        .child(row("va-context", null, "Contexto de cada agente",
          "«ctx %» en la barra y un aviso al 80 % (Claude y Codex)",
          p.context, () => savePrefs({ context: !p.context }))))
      .child(div().flex_1().min_h(12))
      .child(h_flex().pt(14).items_center().gap(8)
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(`Se guarda en ${tilde(prefsPath())}`))
        .child(h_flex().id("va-done").h(32).px(14).items_center().rounded(8).bg(t.accent).text_color(t.accent_foreground)
          .text_size(12.5).font_medium().cursor_pointer().hover((s) => s.opacity(0.88)).on_click(() => this.close()).child("Listo")));
  }
}
