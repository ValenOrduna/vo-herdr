// VO board ("Tablero"): the active project's vo-skills board, read with `vos status --json`.
// Tickets with status and last gate result, the next ready ticket, and one-click workflow:
// an agent implements, `vos verify` runs the gate, `vos pipeline` runs it unattended.
// Without .vo/ it offers to have an agent propose `vo init` (it never runs it by itself).
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, run, theme, setShared, window, checking, watchFolder } from "herdr";
import { PRESETS, VO_AGENT, baseName, gitRoot, board, placeOf, enabledAgents, preferredAgent, prefs, modeTask, launchAgentTab } from "./kit.js";

const POLL_MS = 30000;
const ORDER = ["blocked", "in-progress", "todo", "ready-for-review", "done"];
const LABEL = { "todo": "por hacer", "in-progress": "en curso", "blocked": "bloqueado", "ready-for-review": "para revisar", "done": "hecho" };

export default class VoBoard extends View {
  init(_props, cx) {
    this.place = "";    // folder the board was asked for
    this.root = null;   // its git root
    this.board = undefined; // undefined: loading; null: no .vo/
    this.error = "";
    this.loading = false;
    this.showDone = false;
    this.scroll = ScrollHandle.new();
    if (checking()) return;
    cx.timer.every(POLL_MS, (cx) => { if (window()?.visible !== false && this.root && prefs().workflow) this.refresh(cx); });
  }

  close() { this.watch?.cancel(); }

  agent() { return preferredAgent(); }

  // Re-read when the shown project changes.
  follow(cx) {
    const space = spaces().find((s) => s.active);
    const place = space ? placeOf(space, panes()) : "";
    if (place === this.place || checking() || !prefs().workflow) return;
    this.place = place;
    this.board = undefined;
    cx.spawn(async (cx) => {
      const root = (await gitRoot(place)) ?? (place || null);
      if (place !== this.place) return;
      if (root !== this.root) { this.root = root; this.watchVo(root, cx); }
      this.refresh(cx);
    });
  }

  // Refresh as soon as anything under .vo/ changes (a ticket moves, a gate writes evidence).
  watchVo(root, cx) {
    this.watch?.cancel();
    this.watch = null;
    if (!root) return;
    cx.spawn(async (cx) => {
      for (;;) {
        let changed;
        try { this.watch = watchFolder(`${root}/.vo`); changed = await this.watch; } catch { return; }
        if (root !== this.root || !changed.length) return;
        this.refresh(cx);
      }
    });
  }

  refresh(cx) {
    if (this.loading || !this.root) return;
    const root = this.root;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      let found, error = "";
      try { found = await board(root); } catch (e) { found = this.board ?? null; error = String(e?.message ?? e).slice(0, 120); }
      this.loading = false;
      if (root !== this.root) { cx.notify(); return; }
      this.board = found;
      this.error = error;
      cx.notify();
    });
  }

  space() { return spaces().find((s) => s.active); }

  // Board actions start agents in their mode: «Revisar» a Review agent, the rest Human in the loop.
  launchAgent(presetKey, ticket) {
    const preset = PRESETS.find((p) => p.key === presetKey);
    const mode = presetKey === "review" ? "review" : "hitl";
    const { task } = mode === "review" ? modeTask("review", { ticket, vo: true }) : modeTask("hitl", { preset, ticket });
    launchAgentTab({ agent: this.agent(), mode, task, space: this.space()?.id, folder: this.root ?? undefined });
  }

  // vos commands; `vos pipeline` runs the agents unattended, so its tab counts as Autónomo.
  launchVos(args, name) {
    const mode = args[0] === "pipeline" ? "auto" : null;
    launchAgentTab({ agent: { key: "vos", name, argv: ["vos", ...args] }, mode, space: this.space()?.id, folder: this.root ?? undefined, name });
  }

  render(cx) {
    this.follow(cx);
    const t = theme();
    const tone = { "todo": t.dim, "in-progress": t.working, "blocked": t.blocked, "ready-for-review": t.done, "done": t.idle ?? t.muted };
    const gateColor = (g) => (g === "PASS" ? t.done : g === "FAIL" ? t.blocked : g ? t.working : t.dim);
    const small = (id, text, tip, action, primary = false) => h_flex().id(id).h(24).px(8).flex_none().items_center().rounded(6)
      .border_1().border_color(primary ? t.accent : t.input).bg(primary ? t.accent : t.raised)
      .text_color(primary ? t.accent_foreground : t.foreground).text_size(11.5).font_medium().cursor_pointer()
      .hover((s) => s.opacity(0.85)).tooltip(tip).on_click(action).child(text);
    // Only the agents this person uses; with one there is nothing to pick.
    const mine = enabledAgents();
    const picker = mine.length < 2 ? div() : h_flex().gap(4).flex_none().children(mine.map((a) => {
      const on = this.agent().key === a.key;
      return div().id(`vb-agent-${a.key}`).size(14).rounded(7).flex_none().cursor_pointer()
        .bg(a.color).opacity(on ? 1 : 0.35).border_2().border_color(on ? t.foreground : t.chrome)
        .tooltip(`Usar ${a.name} para las acciones`).on_click(() => setShared("vo.agent", a.key));
    }));
    const head = h_flex().h(34).flex_none().px(14).gap(8).items_center().border_b_1().border_color(t.border)
      .child(svg("mods/vo-brand/vo.svg").size(14).text_color(t.accent))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_semibold().child(this.root ? baseName(this.root) : "Tablero VO"))
      .child(picker)
      .child(div().id("vb-refresh").h(22).px(6).flex().items_center().rounded(5).text_size(11).cursor_pointer()
        .text_color(this.loading ? t.accent : t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("Actualizar").on_click((_e, cx) => this.refresh(cx)).child(this.loading ? "…" : "↻"));
    const shell = v_flex().id("vo-board").size_full().min_h(0).bg(t.background).text_color(t.foreground).child(head);
    const note = (text, color = t.dim) => div().px(14).pt(12).text_size(12).text_color(color).child(text);

    if (!prefs().workflow) return shell.child(note("El flujo VO está apagado. Lo activás en Ajustes de VO (⌥⌘,)."));
    if (!this.place) return shell.child(note("Abrí un proyecto para ver su tablero."));
    if (this.board === undefined) return shell.child(note("Leyendo .vo/…"));
    if (this.board === null) {
      return shell
        .child(note(this.error || "Este proyecto todavía no usa VO (no tiene .vo/)."))
        .child(div().px(14).pt(6).text_size(11.5).text_color(t.dim)
          .child("vo init crea .vo/ (specs, tickets, evidencia), AGENTS.md y FEATURES.md."))
        .child(h_flex().px(14).pt(12).child(small("vb-init", "Proponer vo init", "Un agente explica qué crea y espera tu sí", () => this.launchAgent("init"), true)));
    }

    const b = this.board;
    const c = b.counts ?? {};
    const rows = [...(b.rows ?? [])].sort((x, y) => ORDER.indexOf(x.status) - ORDER.indexOf(y.status));
    const readyFirst = b.ready?.[0];
    const next = typeof readyFirst === "string" ? readyFirst : readyFirst?.id;
    const m = b.metrics ?? {};
    const countChip = (key) => h_flex().gap(4).items_center().text_size(11)
      .child(div().size(7).rounded(4).bg(tone[key]))
      .child(div().text_color(t.muted).child(`${c[key] ?? 0} ${LABEL[key]}`));
    const ticket = (r) => v_flex().id(`vb-t-${r.id}`).flex_none().px(10).py(7).gap(4).rounded(8)
      .hover((s) => s.bg(t.hover))
      .child(h_flex().gap(7).items_center()
        .child(div().size(8).flex_none().rounded(4).bg(tone[r.status] ?? t.dim))
        .child(div().flex_none().text_size(11.5).font_semibold().text_color(t.muted).child(r.id))
        .child(div().flex_1())
        .when(Boolean(r.gate), (el) => el.child(div().flex_none().px(5).rounded(4).border_1().border_color(gateColor(r.gate))
          .text_size(10).font_semibold().text_color(gateColor(r.gate)).tooltip(`Último gate: ${r.gate} · ${r.attempts ?? 0} intentos`).child(r.gate))))
      .child(div().text_size(12).text_color(t.foreground).child(r.title ?? ""))
      .child(h_flex().gap(6).items_center().text_size(10.5).text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().child(
          r.stop ? `detenido: ${r.stop}` : r.waitingOn?.length ? `espera a ${r.waitingOn.join(", ")}` : LABEL[r.status] ?? r.status))
        // To build: implement or run it unattended. For review: a review, and the gate again.
        .when(r.status === "ready-for-review", (el) => el
          .child(small(`vb-rev-${r.id}`, "Revisar", `${this.agent().name} con vo-review`, () => this.launchAgent("review", r.id))))
        .when(r.status !== "done" && r.status !== "ready-for-review", (el) => el
          .child(small(`vb-impl-${r.id}`, "Implementar", `${this.agent().name} con vo-implement`, () => this.launchAgent("implement", r.id))))
        .when(r.status !== "done", (el) => el
          .child(small(`vb-verify-${r.id}`, "Verificar", "vos verify: corre el gate y guarda evidencia", () => this.launchVos(["verify", r.id], `verify · ${r.id}`))))
        .when(r.status !== "done" && r.status !== "ready-for-review", (el) => el
          .child(small(`vb-pipe-${r.id}`, "Pipeline", `vos pipeline en ${this.agent().name}: implement → verify → review, cada etapa con su modelo`, () => this.launchVos(["pipeline", r.id, ...(VO_AGENT[this.agent()?.key] ? ["--agent", VO_AGENT[this.agent().key]] : [])], `pipeline · ${r.id}`)))));

    // Progress: done tickets out of all, the rest drawn in their status color.
    const total = rows.length;
    const doneCount = rows.filter((r) => r.status === "done").length;
    const pct = total ? Math.round((doneCount / total) * 100) : 0;
    const bar = h_flex().h(6).w_full().rounded(3).overflow_hidden().bg(t.border)
      .children(["done", "ready-for-review", "in-progress", "blocked"].filter((k) => c[k]).map((k) =>
        div().h(6).bg(tone[k]).w(`${(c[k] / Math.max(1, total)) * 100}%`)));
    const groups = ORDER.map((status) => ({ status, items: rows.filter((r) => r.status === status) })).filter((g) => g.items.length);
    const groupHead = (g) => h_flex().id(`vb-g-${g.status}`).h(26).flex_none().px(10).mt(4).gap(6).items_center()
      .text_size(10.5).font_semibold().text_color(t.dim)
      .when(g.status === "done", (el) => el.cursor_pointer().rounded(6).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { this.showDone = !this.showDone; cx.notify(); }))
      .child(div().size(7).rounded(4).bg(tone[g.status]))
      .child(div().child(`${LABEL[g.status].toUpperCase()} · ${g.items.length}`))
      .when(g.status === "done", (el) => el.child(div().flex_1()).child(div().text_color(t.accent).child(this.showDone ? "Ocultar" : "Mostrar")));
    const listed = groups.flatMap((g) => [groupHead(g), ...(g.status === "done" && !this.showDone ? [] : g.items.map(ticket))]);

    return shell
      .when(total > 0, (el) => el.child(v_flex().px(14).pt(10).gap(5)
        .child(h_flex().text_size(11).text_color(t.muted)
          .child(div().flex_1().child(`${doneCount} de ${total} tickets hechos`))
          .child(div().font_semibold().text_color(t.foreground).child(`${pct}%`)))
        .child(bar)))
      .child(h_flex().px(14).pt(8).gap(10).flex_wrap().children(ORDER.filter((k) => c[k]).map(countChip)))
      .when(Boolean(this.error), (el) => el.child(note(this.error, t.blocked)))
      .child(h_flex().px(14).pt(10).gap(6)
        .child(small("vb-next", next ? `Siguiente: ${next}` : "¿Qué sigo?", next ? `${this.agent().name} implementa ${next}` : "El agente lee .vo/ y propone el paso",
          () => (next ? this.launchAgent("implement", next) : this.launchAgent("next")), true))
        .child(small("vb-review", "Revisar diff", "vo-review sobre el diff actual", () => this.launchAgent("review"))))
      .child(v_flex().flex_1().min_h(0).mt(8).px(4).pb(8).gap(2).overflow_y_scrollbar().track_scroll(this.scroll)
        .when(!rows.length, (el) => el.child(note("Sin tickets todavía. Pedile a un agente vo-spec y vo-tickets.")))
        .children(listed))
      .child(div().flex_none().px(14).py(7).border_t_1().border_color(t.border).text_size(10.5).text_color(t.dim)
        .child(`Gate PASS ${m.gatePass ?? 0}/${m.runsWithEvidence ?? 0} · ${m.firstAttemptPass ?? 0} al primer intento${m.runsWithoutRetro?.length ? ` · ${m.runsWithoutRetro.length} sin retro` : ""}`));
  }
}
