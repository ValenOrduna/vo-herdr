// New VO branch: a branch name and the model to start with. Confirming makes a git worktree
// (through the shipped `worktree` mod) whose first tab runs the chosen agent.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, closeOverlay, openOverlay, theme, spaces, panes } from "herdr";

const MODELS = [
  { key: "claude", name: "Claude", color: "#D97757", argv: ["claude"] },
  { key: "codex", name: "Codex", color: "#10A37F", argv: ["codex"] },
  { key: "agy", name: "Antigravity", color: "#4285F4", argv: ["agy"] },
];

export default class VoBranch extends View {
  init(_props, cx) {
    this.model = "claude";
    this.text = "";
    this.error = "";
    this.input = InputState.new({ value: "", placeholder: "feat/my-change" });
    this.input.on("change", (_e, cx) => { this.text = this.input.value(); this.error = ""; cx.notify(); });
    this.input.on("submit", () => this.submit());
    this.inputFocused = true;
    this.input.on("focus", (_e, cx) => { this.inputFocused = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.inputFocused = false; cx.notify(); });
    this.input.focus();
    cx.timer.after(400, () => this.input.focus());
    this.handle = cx.focus_handle();
  }

  close() {
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }

  submit() {
    const branch = this.text.trim();
    if (!branch) { this.error = "Type a branch name."; return; }
    if (/\s/.test(branch)) { this.error = "Branch names cannot contain spaces."; return; }
    const p = props() ?? {};
    const space = spaces().find((s) => s.id === p.space) ?? spaces().find((s) => s.active);
    const folder = p.folder ?? panes().find((x) => x.focused)?.cwd;
    const model = MODELS.find((m) => m.key === this.model);
    this.close();
    openOverlay({
      mod: "worktree", kind: "dialog", width: 460, height: 280,
      props: { space: space?.id, folder, action: "new", branch, tab: `${model.key} · ${branch}`, argv: model.argv },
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
    return v_flex().id("vo-branch").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .w_full().min_h(0).p(18).bg(t.popover).text_color(t.foreground)
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().child("New VO branch"))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(label("Branch name"))
      .child(Input.new(this.input).h(36).px(10).rounded(9).border_1()
        .border_color(this.inputFocused ? t.accent : t.input).bg(t.background).text_size(12.8).text_color(t.foreground))
      .child(label("Model for the first tab"))
      .child(h_flex().gap(8).children(MODELS.map(model)))
      .when(Boolean(this.error), (el) => el.child(div().pt(8).text_size(11.5).text_color(t.blocked).child(this.error)))
      .child(h_flex().pt(18).gap(8).justify_end()
        .child(button("vb-cancel", "Cancel", false, () => this.close()))
        .child(button("vb-create", "Create worktree", true, (_e, cx) => { this.submit(); cx.notify(); })));
  }
}
