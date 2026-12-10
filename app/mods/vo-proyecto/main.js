// VO project and agent dialog (Spanish UI by request).
// mode "proyecto": pick a folder and open it as a new space, optionally with an agent in its first tab.
// mode "agente": add another agent tab to the current space (each project can run several agents).
// Both can hand the agent its first message: free text or a VO workflow preset.
// Every agent starts in a mode (Human in the loop, Autónomo, Review): it sets the permission flags and the
// first message, and the sidebar shows it next to the agent (kit.js MODES).
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, closeOverlay, openOverlay, theme, spaces, panes, run, pickFolder, checking, shared, setShared } from "herdr";
import {
  SHELL, PRESETS, presetTask, baseName, tilde, gitRoot, board, placeOf, enabledAgents, prefs,
  MODES, modeByKey, modeTask, launchAgentTab, launchPipelineTab,
} from "./kit.js";

// Only the agents this person uses (Ajustes de VO), plus a plain terminal.
const choices = () => [...enabledAgents(), SHELL];
const LAST = "vo.lastAgent";
const LAST_MODE = "vo.lastMode";
const RECENT = "vo.recentFolders";
const RECENT_MAX = 8;

export default class VoProyecto extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.mode = p.mode === "agente" ? "agente" : "proyecto";
    const last = localStorage.getItem(LAST);
    this.agent = choices().some((a) => a.key === last) ? last : choices()[0].key;
    this.preset = p.preset ?? "libre";
    this.agentMode = modeByKey(p.agentMode ?? localStorage.getItem(LAST_MODE))?.key ?? "hitl";
    this.folder = this.mode === "agente" ? (p.folder || this.spaceFolder()) : "";
    this.error = "";
    this.vo = undefined; // undefined: not asked yet; null: no .vo/; else the board
    this.name = InputState.new({ value: "", placeholder: "Nombre (opcional)" });
    this.name.on("submit", () => this.submit());
    this.task = InputState.new({ value: "", placeholder: "Escribí acá (Enter crea el agente)" });
    this.task.on("submit", () => this.submit());
    this.handle = cx.focus_handle();
    if (checking()) return;
    if (this.mode === "agente") {
      this.task.focus();
      cx.timer.after(300, () => this.task.focus());
      this.inspect(cx);
    }
  }

  // VO presets need the VO workflow on (Ajustes de VO); without it the dialog never runs vos.
  workflow() {
    return prefs().workflow;
  }

  space() {
    const id = props()?.space;
    return spaces().find((s) => s.id === id) ?? spaces().find((s) => s.active);
  }

  spaceFolder() {
    return placeOf(this.space(), panes());
  }

  close() {
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }

  // Is the folder a VO project? Fills this.vo and drops a preset that no longer applies.
  inspect(cx) {
    const folder = this.folder;
    this.vo = undefined;
    if (!this.workflow()) { this.vo = null; this.preset = "libre"; return; }
    cx.spawn(async (cx) => {
      let found = null;
      try { found = await board((await gitRoot(folder)) ?? folder); } catch { found = null; }
      if (folder !== this.folder) return;
      this.vo = found;
      const preset = PRESETS.find((x) => x.key === this.preset);
      if (!preset || !this.usable(preset)) this.preset = "libre";
      cx.notify();
    });
  }

  nextTicket() {
    const rows = this.vo?.rows ?? [];
    const ready = this.vo?.ready?.[0];
    return (typeof ready === "string" ? ready : ready?.id)
      ?? rows.find((r) => r.status === "in-progress")?.id
      ?? rows.find((r) => r.status === "todo")?.id
      ?? null;
  }

  usable(preset) {
    if (preset.key === "libre") return true;
    if (preset.noVo) return this.vo === null;
    if (!this.vo) return false;
    return !preset.needsTicket || Boolean(this.nextTicket());
  }

  choose(cx) {
    cx.spawn(async (cx) => {
      const folder = await pickFolder({ prompt: "Elegí la carpeta del proyecto" });
      if (folder) { this.folder = folder; this.error = ""; this.inspect(cx); }
      cx.notify();
    });
  }

  // The first message for this agent and mode: { task } or { error }.
  firstMessage(agent) {
    if (!agent.argv) return { task: undefined };
    const flow = this.workflow();
    const preset = flow ? PRESETS.find((x) => x.key === this.preset) : null;
    return modeTask(this.agentMode, {
      typed: this.task.value(),
      preset: preset && this.usable(preset) ? preset : null,
      ticket: this.agentMode === "hitl" ? this.nextTicket() : null, // auto picks an AFK ticket itself
      vo: flow && Boolean(this.vo),
    });
  }

  // Opens the agent, then closes the dialog. The launch must be awaited first: it reads the
  // stage model (`vos config models`) before creating the terminal, and Herdr cancels an
  // overlay's pending work when it closes, so closing early meant no terminal at all.
  async submit() {
    if (this.launching) return;
    const list = choices();
    const agent = list.find((a) => a.key === this.agent) ?? list[0];
    if (this.mode === "proyecto" && !this.folder) { this.error = "Elegí una carpeta primero."; return; }
    const { task, error } = this.firstMessage(agent);
    if (error) { this.error = error; return; }
    const mode = agent.argv ? this.agentMode : null; // a plain terminal has no mode
    // Autónomo in a VO project runs the multi-model pipeline. Extra instructions need a
    // conversation, so with typed text it stays one vo-harness session (on the implement model).
    if (mode === "auto" && this.workflow() && this.vo && !this.task.value().trim()) {
      const where = this.mode === "proyecto"
        ? { newSpace: { name: this.name.value().trim() || baseName(this.folder), folder: this.folder }, folder: this.folder }
        : { space: this.space()?.id, folder: this.folder };
      if (!(await this.launch(() => launchPipelineTab({ agent, ticket: null, ...where })))) return;
      if (this.mode === "proyecto") this.remember(this.folder);
      localStorage.setItem(LAST, agent.key);
      localStorage.setItem(LAST_MODE, mode);
      this.close();
      return;
    }
    if (this.mode === "proyecto") {
      const name = this.name.value().trim() || baseName(this.folder);
      if (!(await this.launch(() => launchAgentTab({ agent, mode, task, newSpace: { name, folder: this.folder } })))) return;
      this.remember(this.folder);
    } else {
      if (!(await this.launch(() => launchAgentTab({ agent, mode, task, space: this.space()?.id, folder: this.folder })))) return;
    }
    localStorage.setItem(LAST, agent.key);
    if (mode) localStorage.setItem(LAST_MODE, mode);
    this.close();
  }

  // Runs one launch while the dialog stays open; false (with the error shown) when it failed.
  async launch(start) {
    this.launching = true;
    try {
      await start();
      return true;
    } catch (e) {
      this.error = `No se pudo abrir el agente: ${String(e?.message ?? e).slice(0, 160)}`;
      return false;
    } finally {
      this.launching = false;
    }
  }

  // Recent project folders (newest first), shared with every mod so closed projects come back in a click.
  recents() {
    const list = shared(RECENT);
    return Array.isArray(list) ? list.filter((f) => typeof f === "string") : [];
  }

  remember(folder) {
    setShared(RECENT, [folder, ...this.recents().filter((f) => f !== folder)].slice(0, RECENT_MAX));
  }

  others() {
    this.close();
    openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 });
  }

  key(e, cx) {
    if (e.key === "escape") { this.close(); cx.stop_propagation(); return; }
    if (e.modifiers?.platform && e.key === "enter") { this.submit(); cx.stop_propagation(); return; }
    // ⌘1…4 pick the agent and ⌥1…3 the mode, without leaving the text field.
    const n = Number(e.key);
    if (e.modifiers?.alt && n >= 1 && n <= MODES.length) {
      this.agentMode = MODES[n - 1].key;
      this.error = "";
      cx.stop_propagation();
      cx.notify();
      return;
    }
    const list = choices();
    if (e.modifiers?.platform && n >= 1 && n <= list.length) {
      this.agent = list[n - 1].key;
      cx.stop_propagation();
      cx.notify();
    }
  }

  render(cx) {
    const t = theme();
    const flowOn = this.workflow();
    const project = this.mode === "proyecto";
    const label = (text, hint) => h_flex().pt(14).pb(7).items_center().gap(6).text_size(11.5).text_color(t.dim)
      .child(div().child(text))
      .when(Boolean(hint), (el) => el.child(div().flex_1()).child(div().text_size(10.5).child(hint)));
    const button = (id, text, primary, action) => h_flex().id(id).h(32).px(14).items_center().rounded(8)
      .border_1().border_color(primary ? t.accent : t.input).bg(primary ? t.accent : t.raised)
      .text_color(primary ? t.accent_foreground : t.foreground).text_size(12.5).font_medium().cursor_pointer()
      .hover((s) => s.opacity(0.88)).on_click(action).child(text);
    const agent = (a, i) => {
      const on = this.agent === a.key;
      return h_flex().id(`vp-${a.key}`).flex_1().h(38).items_center().justify_center().gap(7).rounded(9)
        .border_1().border_color(on ? a.color : t.input).bg(on ? a.color : t.raised)
        .text_color(on ? "#ffffff" : t.foreground).text_size(12.5).font_semibold().cursor_pointer()
        .hover((s) => s.opacity(0.88)).tooltip(`${a.name} (⌘${i + 1})`)
        .on_click((_e, cx) => { this.agent = a.key; cx.notify(); })
        .child(div().size(8).rounded(4).bg(on ? "#ffffff" : a.color))
        .child(a.name);
    };
    const chip = (p) => {
      const on = this.preset === p.key;
      const ok = this.usable(p);
      return h_flex().id(`vp-preset-${p.key}`).h(26).px(10).items_center().rounded(13).text_size(11.5)
        .border_1().border_color(on ? t.accent : t.input).bg(on ? t.selected : t.background)
        .text_color(on ? t.foreground : ok ? t.muted : t.dim).opacity(ok ? 1 : 0.5)
        .when(ok, (el) => el.cursor_pointer().hover((s) => s.border_color(t.accent))
          .on_click((_e, cx) => { this.preset = p.key; cx.notify(); }))
        .tooltip(p.task ? presetTask(p, this.nextTicket()) : "Sin instrucción inicial")
        .child(p.label);
    };
    // One mode: name, what it does on hover; the color is the one the sidebar uses for it.
    const modeCard = (m, i) => {
      const on = this.agentMode === m.key;
      return v_flex().id(`vp-mode-${m.key}`).flex_1().min_w(0).h(52).px(10).justify_center().gap(2).rounded(9)
        .border_1().border_color(on ? m.color : t.input).bg(on ? t.selected : t.raised).cursor_pointer()
        .hover((s) => s.border_color(m.color)).tooltip(`${m.hint} (⌥${i + 1})`)
        .on_click((_e, cx) => { this.agentMode = m.key; this.error = ""; cx.notify(); })
        .child(h_flex().gap(6).items_center()
          .child(div().size(8).flex_none().rounded(4).bg(m.color))
          .child(div().text_size(12.5).font_semibold().text_color(on ? t.foreground : t.muted).child(m.label)))
        .child(div().truncate().text_size(10.5).text_color(t.dim).child(m.skill));
    };
    const currentMode = modeByKey(this.agentMode);
    const taskHint = this.agentMode === "auto"
      ? (flowOn && this.vo ? "opcional: toma el próximo ticket AFK" : "obligatoria fuera de un proyecto VO")
      : "opcional";
    const folderRow = h_flex().id("vp-folder").h(36).px(10).gap(8).items_center().rounded(9).border_1()
      .border_color(t.input).bg(t.background).cursor_pointer().hover((s) => s.border_color(t.accent))
      .on_click((_e, cx) => this.choose(cx))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5)
        .text_color(this.folder ? t.foreground : t.dim)
        .child(this.folder ? tilde(this.folder) : "Elegir carpeta…"))
      .child(div().text_size(11.5).text_color(t.accent).child(this.folder ? "Cambiar" : "Buscar"));
    const counts = this.vo?.counts ?? {};
    const flow = this.workflow();
    const list = choices();
    // A remembered agent that was turned off since: show the first one this person uses.
    if (!list.some((a) => a.key === this.agent)) this.agent = list[0].key;
    const voLine = !this.folder || !flow ? ""
      : this.vo === undefined ? "Buscando .vo/…"
      : this.vo === null ? "Sin .vo/ · «Iniciar VO» le pide al agente que proponga vo init"
      : `Proyecto VO · ${counts.todo ?? 0} por hacer · ${counts["in-progress"] ?? 0} en curso · ${counts["ready-for-review"] ?? 0} para revisar`;
    const shell = this.agent === "shell";
    const open = new Set(spaces().map((s) => placeOf(s, panes())));
    const recent = project ? this.recents().filter((f) => !open.has(f)).slice(0, 6) : [];

    return v_flex().id("vo-proyecto").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .size_full().min_h(0).p(18).bg(t.popover).text_color(t.foreground)
      .child(h_flex().items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(15).font_semibold()
          .child(project ? "Abrir proyecto" : this.space() ? `Nuevo agente en ${this.space().name}` : "Nuevo agente"))
        .child(div().text_size(11).text_color(t.dim).child("⌘↩ crear · Esc")))
      .child(label(project ? "Carpeta" : "Carpeta del agente"))
      .child(folderRow)
      .when(project && recent.length > 0, (el) => el
        .child(label("Recientes"))
        .child(h_flex().gap(6).flex_wrap().children(recent.map((f) => {
          const on = this.folder === f;
          return h_flex().id(`vp-recent-${f}`).h(26).px(10).items_center().rounded(13).text_size(11.5)
            .border_1().border_color(on ? t.accent : t.input).bg(on ? t.selected : t.background)
            .text_color(on ? t.foreground : t.muted).cursor_pointer().hover((s) => s.border_color(t.accent))
            .tooltip(tilde(f))
            .on_click((_e, cx) => { this.folder = f; this.error = ""; this.inspect(cx); cx.notify(); })
            .child(baseName(f));
        }))))
      .when(Boolean(voLine), (el) => el.child(div().pt(6).text_size(11).text_color(this.vo ? t.accent : t.dim).child(voLine)))
      .when(project, (el) => el
        .child(label("Nombre"))
        .child(Input.new(this.name).h(36).px(10).rounded(9).border_1().border_color(t.input)
          .bg(t.background).text_size(12.8).text_color(t.foreground)))
      .child(label(project ? "Agente para empezar" : "Agente", `⌘1–${list.length}`))
      .child(h_flex().gap(8).children(list.map(agent)))
      .when(!shell, (el) => el
        .child(label("Modo", "⌥1–3"))
        .child(h_flex().gap(8).children(MODES.map(modeCard)))
        .child(div().pt(6).text_size(11).text_color(t.dim).child(currentMode?.hint ?? ""))
        .when(flow && this.agentMode === "hitl", (el) => el
          .child(label("Flujo VO"))
          .child(h_flex().gap(6).flex_wrap().children(PRESETS.filter((p) => p.key !== "review" && (!p.noVo || this.vo === null)).map(chip)))
          .child(div().pt(8)))
        .when(!flow || this.agentMode !== "hitl", (el) => el.child(label(this.agentMode === "review" ? "En qué fijarse" : this.agentMode === "auto" ? "Tarea" : "Primera instrucción", taskHint)))
        .child(Input.new(this.task).h(36).px(10).rounded(9).border_1().border_color(t.input)
          .bg(t.background).text_size(12.5).text_color(t.foreground)))
      .when(Boolean(this.error), (el) => el.child(div().pt(8).text_size(11.5).text_color(t.blocked).child(this.error)))
      .child(div().flex_1())
      .child(h_flex().pt(16).gap(8).items_center()
        .child(div().id("vp-others").text_size(11.5).text_color(t.dim).cursor_pointer()
          .hover((s) => s.text_color(t.foreground)).tooltip("Pi, OpenCode, Cursor y otros programas")
          .on_click(() => this.others()).child("Otros programas…"))
        .child(div().flex_1())
        .child(button("vp-cancel", "Cancelar", false, () => this.close()))
        .child(button("vp-create", this.launching ? "Abriendo…" : project ? "Crear proyecto" : "Abrir agente", true, (_e, cx) => { this.submit(); cx.notify(); })));
  }
}
