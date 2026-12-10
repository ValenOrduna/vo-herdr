// New VO branch: a branch name (typed, from a conventional prefix or from a VO ticket) and the
// agent to start with. Confirming makes a git worktree through the shipped `worktree` mod,
// whose first tab runs the chosen agent.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, closeOverlay, openOverlay, theme, spaces, panes, settings, checking } from "herdr";
import { branchError, baseName, gitRoot, board, placeOf, enabledAgents, agentByKey, prefs } from "./kit.js";

const PREFIXES = ["feat/", "fix/", "chore/", "refactor/", "docs/"];
const OPEN = new Set(["todo", "in-progress", "blocked"]);
const LAST = "vo.lastAgent";

export default class VoBranch extends View {
  init(_props, cx) {
    const last = localStorage.getItem(LAST);
    this.model = agentByKey(last).key;
    this.text = "";
    this.error = "";
    this.repo = "";
    this.tickets = [];
    this.input = InputState.new({ value: "", placeholder: "feat/mi-cambio" });
    this.input.on("change", (_e, cx) => { this.text = this.input.value(); this.error = ""; cx.notify(); });
    this.input.on("submit", () => this.submit());
    this.inputFocused = true;
    this.input.on("focus", (_e, cx) => { this.inputFocused = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.inputFocused = false; cx.notify(); });
    this.handle = cx.focus_handle();
    if (checking()) return;
    this.input.focus();
    cx.timer.after(400, () => this.input.focus());
    this.inspect(cx);
  }

  space() {
    const p = props() ?? {};
    return spaces().find((s) => s.id === p.space) ?? spaces().find((s) => s.active);
  }

  folder() {
    return props()?.folder || placeOf(this.space(), panes());
  }

  // The repo name (for the destination hint) and its open VO tickets.
  inspect(cx) {
    cx.spawn(async (cx) => {
      const root = await gitRoot(this.folder());
      this.repo = root ? baseName(root) : "";
      if (!root) this.error = "Esta carpeta no está en un repo git.";
      try {
        const b = prefs().workflow ? await board(root) : null;
        this.tickets = (b?.rows ?? []).filter((r) => OPEN.has(r.status)).slice(0, 4);
      } catch { this.tickets = []; }
      cx.notify();
    });
  }

  close() {
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }

  setText(value, cx) {
    this.input.set_value(value);
    this.text = value;
    this.error = "";
    this.input.focus();
    cx.notify();
  }

  submit() {
    const branch = this.text.trim();
    this.error = branchError(branch);
    if (this.error) return;
    const space = this.space();
    const model = agentByKey(this.model);
    localStorage.setItem(LAST, model.key);
    this.close();
    openOverlay({
      mod: "worktree", kind: "dialog", width: 460, height: 280,
      props: { space: space?.id, folder: this.folder(), action: "new", branch, tab: `${model.name} · ${branch}`, argv: model.argv },
    });
  }

  key(e, cx) {
    if (e.key === "escape") { this.close(); cx.stop_propagation(); }
  }

  render(cx) {
    const t = theme();
    const label = (text) => div().pt(14).pb(7).text_size(11.5).text_color(t.dim).child(text);
    const button = (id, text, primary, action) => h_flex().id(id).h(32).px(14).items_center().rounded(8)
      .border_1().border_color(primary ? t.accent : t.input).bg(primary ? t.accent : t.raised)
      .text_color(primary ? t.accent_foreground : t.foreground).text_size(12.5).font_medium().cursor_pointer()
      .hover((s) => s.opacity(0.88)).on_click(action).child(text);
    const chip = (id, text, tip, action) => h_flex().id(id).h(24).px(9).items_center().rounded(12)
      .border_1().border_color(t.input).bg(t.background).text_size(11.5).text_color(t.muted).cursor_pointer()
      .hover((s) => s.border_color(t.accent).text_color(t.foreground)).tooltip(tip).on_click(action).child(text);
    const model = (m) => {
      const on = this.model === m.key;
      return h_flex().id(`vb-${m.key}`).flex_1().h(38).items_center().justify_center().gap(8).rounded(9)
        .border_1().border_color(on ? m.color : t.input).bg(on ? m.color : t.raised)
        .text_color(on ? "#ffffff" : t.foreground).text_size(13).font_semibold().cursor_pointer()
        .hover((s) => s.opacity(0.88))
        .on_click((_e, cx) => { this.model = m.key; cx.notify(); })
        .child(div().size(8).rounded(4).bg(on ? "#ffffff" : m.color))
        .child(m.name);
    };
    const name = this.text.trim();
    const dir = settings()?.worktrees?.directory ?? "~/.herdr/worktrees";
    const where = this.repo && name && !branchError(name) ? `→ ${dir}/${this.repo}/${name.replace(/\//g, "-")}` : "";
    const rest = this.text.replace(/^[a-z]+\//, "");
    const models = enabledAgents();
    const only = models.length === 1 ? models[0] : null;
    return v_flex().id("vo-branch").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .size_full().min_h(0).p(18).bg(t.popover).text_color(t.foreground)
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().child("Nueva rama VO"))
        .child(div().text_size(11).text_color(t.dim).child("↩ crear · Esc")))
      .child(label(this.repo ? `Rama nueva en ${this.repo}` : "Nombre de la rama"))
      .child(Input.new(this.input).h(36).px(10).rounded(9).border_1()
        .border_color(this.inputFocused ? t.accent : t.input).bg(t.background).text_size(12.8).text_color(t.foreground))
      .child(h_flex().pt(8).gap(6).flex_wrap()
        .children(PREFIXES.map((p) => chip(`vb-prefix-${p}`, p, `Empezar con ${p}`, (_e, cx) => this.setText(p + rest, cx))))
        .children(this.tickets.map((r) => chip(`vb-ticket-${r.id}`, r.id, r.title, (_e, cx) => this.setText(`feat/${r.id}`, cx)))))
      .when(Boolean(where), (el) => el.child(div().pt(8).text_size(11).text_color(t.dim).truncate().child(where)))
      // One agent: nothing to choose, just say which one opens.
      .when(Boolean(only), (el) => el.child(h_flex().pt(14).gap(7).items_center().text_size(11.5).text_color(t.dim)
        .child(div().size(8).rounded(4).bg(only.color)).child(`La primera pestaña abre ${only.name}.`)))
      .when(!only, (el) => el
        .child(label("Agente de la primera pestaña"))
        .child(h_flex().gap(8).children(models.map(model))))
      .when(Boolean(this.error), (el) => el.child(div().pt(8).text_size(11.5).text_color(t.blocked).child(this.error)))
      .child(div().flex_1())
      .child(h_flex().pt(16).gap(8).justify_end()
        .child(button("vb-cancel", "Cancelar", false, () => this.close()))
        .child(button("vb-create", "Crear worktree", true, (_e, cx) => { this.submit(); cx.notify(); })));
  }
}
