// VO limits ("Límites"): 5 h and weekly usage windows for Claude and Codex, read from the
// usage widget's JSON files (read only), plus today's cost per agent. Antigravity has no limit data.
// Both sources are optional: ~/usage-widget/*.json for limits, `ccusage` (on PATH) for cost.
// A window crossing 90 % posts one toast per reset.
import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, theme, window, checking, home, readTextFile, notify } from "herdr";
import { enabledAgents, usageOn } from "./kit.js";

const CCUSAGE = ["ccusage", "/opt/homebrew/bin/ccusage", "/usr/local/bin/ccusage"];
const ALERT_AT = 90;
const ALERTED = "vo-usage.alerted";
// The agents this person uses (Ajustes de VO): the ones with usage windows get bars, the rest a cost line.
const withLimits = () => enabledAgents().filter((a) => a.limits);
const withoutLimits = () => enabledAgents().filter((a) => !a.limits);
const AMBER = "#E8A317";
const RED = "#E5484D";
const POLL_MS = 60000;

const today = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
};
const money = (n) => `$${(n ?? 0).toFixed(2)}`;
// Unix seconds (number) or ISO string -> ms since the epoch.
const ms = (v) => (v == null ? null : typeof v === "number" ? v * 1000 : Date.parse(v));
// "3 h 23 min", "4 d 2 h", "45 min"
const span = (msLeft) => {
  const min = Math.max(0, Math.round(msLeft / 60000));
  if (min >= 1440) return `${Math.floor(min / 1440)} d ${Math.floor((min % 1440) / 60)} h`;
  if (min >= 60) return `${Math.floor(min / 60)} h ${min % 60} min`;
  return `${min} min`;
};
const ago = (at) => {
  if (!at) return "";
  const min = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (min < 1) return "actualizado ahora";
  if (min < 60) return `actualizado hace ${min} min`;
  if (min < 1440) return `actualizado hace ${Math.floor(min / 60)} h`;
  return `actualizado hace ${Math.floor(min / 1440)} d`;
};
const readJson = async (name) => {
  const path = `${home()}/usage-widget/${name}`;
  let text = null;
  try { text = await readTextFile(path); } catch {}
  if (text == null) {
    const r = await exec("/bin/cat", [path]);
    if (r.code !== 0) throw new Error(`falta ~/usage-widget/${name}`);
    text = r.stdout;
  }
  return JSON.parse(text);
};
const ccusage = async () => {
  let r = null;
  for (const bin of CCUSAGE) {
    try { r = await exec(bin, ["daily", "--json", "--by-agent", "--since", today()], { timeout: 90000 }); break; } catch {}
  }
  if (!r || r.code !== 0) throw new Error("ccusage no está instalado");
  const out = {};
  for (const row of JSON.parse(r.stdout).daily ?? []) {
    for (const a of row.agents ?? []) {
      const k = String(a.agent).toLowerCase();
      out[k] = (out[k] ?? 0) + (a.totalCost ?? 0);
    }
  }
  return out;
};

// One agent's windows from either source; times in ms since the epoch.
const norm = (o) => ({
  asOf: ms(o.asOf),
  w5: { pct: o.pct5h, reset: ms(o.reset5h) },
  wk: { pct: o.pctWeek, reset: ms(o.resetWeek) },
  cost: o.todayCostUSD,
});

export default class VoUsage extends View {
  init(_props, cx) {
    this.limits = {}; // key -> normalized windows
    this.costs = {};  // ccusage cost per agent (fallback, and Antigravity)
    this.error = "";
    this.loading = false;
    if (checking()) return;
    // Turned off in Ajustes de VO: no ccusage runs and no toasts.
    cx.timer.after(1500, (cx) => { if (usageOn()) this.refresh(cx); });
    cx.timer.every(POLL_MS, (cx) => { if (window()?.visible !== false && usageOn()) this.refresh(cx); });
  }

  refresh(cx) {
    if (this.loading) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const [live, usage, costs] = await Promise.allSettled([readJson("claude-rate-limits.json"), readJson("usage.json"), ccusage()]);
      const limits = {};
      const errors = [];
      if (usage.status === "fulfilled") {
        for (const a of withLimits()) if (usage.value?.[a.key]) limits[a.key] = norm(usage.value[a.key]);
      } else errors.push(usage.reason);
      if (live.status === "fulfilled" && withLimits().some((a) => a.key === "claude")) {
        const l = norm(live.value);
        const cur = limits.claude;
        if (!cur || (l.asOf ?? 0) > (cur.asOf ?? 0)) limits.claude = { ...l, cost: cur?.cost };
      } else errors.push(live.reason);
      this.limits = limits;
      if (costs.status === "fulfilled") this.costs = costs.value;
      this.error = Object.keys(limits).length ? "" : String(errors[0]?.message ?? "sin datos").slice(0, 80);
      this.alert(limits);
      this.loading = false;
      cx.notify();
    });
  }

  // One toast per agent, window and reset when usage crosses ALERT_AT.
  alert(limits) {
    let seen;
    try { seen = new Set(JSON.parse(localStorage.getItem(ALERTED) ?? "[]")); } catch { seen = new Set(); }
    const before = seen.size;
    for (const a of withLimits()) {
      const d = limits[a.key];
      if (!d) continue;
      for (const [label, w] of [["5 h", d.w5], ["semana", d.wk]]) {
        if (w.pct == null || w.reset == null || w.reset <= Date.now() || w.pct < ALERT_AT) continue;
        const key = `${a.key}:${label}:${w.reset}`;
        if (seen.has(key)) continue;
        seen.add(key);
        notify({ title: `${a.name} al ${Math.round(w.pct)} % (${label})`, body: `Reinicia en ${span(w.reset - Date.now())}.`, level: "warning", timeout: 8000 });
      }
    }
    if (seen.size !== before) localStorage.setItem(ALERTED, JSON.stringify([...seen].slice(-40)));
  }

  // One window: label, reset text, percent used, bar.
  windowRow(t, a, label, w) {
    const left = w.reset == null ? null : w.reset - Date.now();
    const stale = w.pct == null || left == null || left <= 0;
    const pct = stale ? 0 : Math.max(0, Math.min(100, Math.round(w.pct)));
    const fill = pct >= 90 ? RED : pct >= 70 ? AMBER : a.color;
    return v_flex().gap(3).flex_none()
      .child(h_flex().items_center().gap(6).text_size(11.5)
        .child(div().flex_none().w(52).font_medium().text_color(t.foreground).child(label))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(stale ? "sin datos recientes" : `reinicia en ${span(left)}`))
        .child(div().flex_none().font_semibold().text_color(stale ? t.dim : pct >= 70 ? fill : t.foreground).child(`${pct}%`)))
      .child(div().h(5).w_full().rounded(3).bg(t.border).overflow_hidden()
        .child(div().h(5).rounded(3).bg(fill).w(`${pct}%`).when(pct === 0, (el) => el.opacity(0))));
  }

  agent(t, a) {
    const d = this.limits[a.key];
    const cost = d?.cost ?? this.costs[a.usage];
    return v_flex().gap(7).flex_none().pb(6)
      .child(h_flex().h(20).items_center().gap(8)
        .child(div().size(9).flex_none().rounded(5).bg(a.color))
        .child(div().flex_none().text_size(13).font_semibold().text_color(t.foreground).child(a.name))
        .child(div().flex_1())
        .child(div().flex_none().text_size(12).font_medium().text_color(t.muted).child(cost != null ? `${money(cost)} hoy` : "")))
      .child(div().text_size(11).text_color(t.dim).mt(-4).child(d ? ago(d.asOf) : "sin datos"))
      .when(Boolean(d), (el) => el.child(this.windowRow(t, a, "5 h", d.w5)).child(this.windowRow(t, a, "Semana", d.wk)));
  }

  render() {
    const t = theme();
    return v_flex().id("vo-usage").size_full().px(16).py(10).gap(6).bg(t.background).overflow_hidden()
      .child(h_flex().id("u-head").h(22).flex_none().items_center().gap(8)
        .child(div().flex_1().text_size(11.5).font_semibold().text_color(t.dim).child("Límites"))
        .child(h_flex().id("u-refresh").h(20).px(7).items_center().rounded(5).text_size(11).cursor_pointer()
          .text_color(this.loading ? t.accent : t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Actualizar").on_click((_e, cx) => this.refresh(cx)).child(this.loading ? "Actualizando" : "Actualizar")))
      .when(Boolean(this.error), (el) => el.child(div().text_size(11.5).text_color(t.blocked).child(this.error)))
      .children(withLimits().map((a) => this.agent(t, a)))
      .children(withoutLimits().map((a) => h_flex().h(22).flex_none().items_center().gap(8).text_size(11.5).text_color(t.dim)
        .child(div().size(9).flex_none().rounded(5).bg(a.color).opacity(0.5))
        .child(div().flex_1().min_w(0).truncate().child(`${a.name} · sin datos de límite`))
        .when(this.costs[a.usage] > 0, (el) => el.child(div().flex_none().child(money(this.costs[a.usage]))))));
  }
}
