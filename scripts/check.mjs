#!/usr/bin/env node
// Static checks for vo-herdr, runnable anywhere with Node 18+ (no Herdr needed):
//   - every JSON file parses
//   - every VO mod has mod.json and main.js, parses as an ES module, and its relative imports exist
//   - every `vo-tabs.<command>` in keys.json and the palette is handled by vo-tabs
//   - every shortcut in the ⌘/ sheet (kit.js SHORTCUTS) is bound in keys.json, and every
//     VO binding in keys.json is listed in the sheet
//   - the layout only uses VO mods that exist here
// With --herdr it also runs `herdr-app check` on each mod, staged with kit.js as install.sh does.
import { readFileSync, readdirSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, cpSync, rmSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const APP = join(ROOT, "app");
const MODS = join(APP, "mods");
const KIT = join(APP, "shared", "kit.js");
const failures = [];
const fail = (msg) => failures.push(msg);
const ok = (msg) => console.log(`  ✓ ${msg}`);

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const json = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch (e) { fail(`${p}: invalid JSON (${e.message})`); return null; } };

console.log("JSON");
const files = walk(ROOT);
for (const p of files.filter((f) => f.endsWith(".json"))) json(p);
ok(`${files.filter((f) => f.endsWith(".json")).length} files parse`);

console.log("Mods");
const mods = readdirSync(MODS).filter((m) => m.startsWith("vo-"));
for (const m of mods) {
  const dir = join(MODS, m);
  for (const need of ["mod.json", "main.js"]) if (!existsSync(join(dir, need))) fail(`${m}: missing ${need}`);
  for (const js of readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    const file = join(dir, js);
    const r = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    if (r.status !== 0) fail(`${m}/${js}: ${r.stderr.trim().split("\n").slice(0, 4).join(" ")}`);
    for (const [, spec] of readFileSync(file, "utf8").matchAll(/from\s+"(\.[^"]+)"/g)) {
      const target = spec === "./kit.js" ? KIT : join(dir, spec);
      if (!existsSync(target)) fail(`${m}/${js}: import ${spec} not found`);
    }
  }
}
ok(`${mods.length} VO mods`);

console.log("Launches from dialogs");
// A dialog that closes itself cancels its pending work, and launchAgentTab/launchPipelineTab are
// async (they read the stage model first): an un-awaited launch never opens the terminal.
for (const m of ["vo-proyecto"]) {
  const src = readFileSync(join(MODS, m, "main.js"), "utf8");
  const bare = [...src.matchAll(/(^|[^\w.])(launchAgentTab|launchPipelineTab)\(/gm)]
    .filter((x) => !/await\s+$|=>\s*$/.test(src.slice(Math.max(0, x.index - 40), x.index + x[1].length)));
  if (bare.length) fail(`${m}: ${bare.length} launch call(s) not awaited before the dialog closes`);
}
ok("dialog launches are awaited");

console.log("Commands and shortcuts");
const router = readFileSync(join(MODS, "vo-tabs", "main.js"), "utf8");
const handled = new Set([...router.matchAll(/case "([a-z-]+)":/g)].map((m) => m[1]));
const keys = json(join(APP, "keys.json")) ?? {};
const bound = { ...keys.global, ...keys.terminal };
const routed = (action) => typeof action === "string" && action.startsWith("vo-tabs.") ? action.slice(8) : null;
for (const [key, action] of Object.entries(bound)) {
  const cmd = routed(action);
  if (cmd && !handled.has(cmd)) fail(`keys.json ${key}: vo-tabs does not handle "${cmd}"`);
}
for (const entry of json(join(MODS, "vo-tabs", "mod.json"))?.palette ?? []) {
  const cmd = routed(entry.command);
  if (cmd && !handled.has(cmd)) fail(`palette "${entry.title}": vo-tabs does not handle "${cmd}"`);
}
const kit = readFileSync(KIT, "utf8");
const sheet = kit.slice(kit.indexOf("export const SHORTCUTS"), kit.indexOf("];", kit.indexOf("export const SHORTCUTS")));
const listed = new Set([...sheet.matchAll(/\["([^"]+)", "/g)].map((m) => m[1]));
for (const key of listed) if (!(key in bound)) fail(`shortcut sheet lists ${key}, keys.json does not bind it`);
for (const [key, action] of Object.entries(keys.global ?? {})) {
  if (routed(action) && !listed.has(key)) fail(`keys.json binds ${key} → ${action}, the shortcut sheet does not list it`);
}
ok(`${listed.size} listed shortcuts, ${handled.size} router commands`);

console.log("Agents");
// install.sh --agents and vo.json accept exactly the agents kit.js can launch.
const kitAgents = [...kit.slice(kit.indexOf("export const AGENTS"), kit.indexOf("];", kit.indexOf("export const AGENTS")))
  .matchAll(/key: "([^"]+)"/g)].map((m) => m[1]);
const known = (readFileSync(join(ROOT, "install.sh"), "utf8").match(/^KNOWN_AGENTS="([^"]*)"/m)?.[1] ?? "").split(/\s+/).filter(Boolean);
if (kitAgents.join(" ") !== known.join(" ")) fail(`install.sh KNOWN_AGENTS (${known.join(" ")}) differs from kit.js AGENTS (${kitAgents.join(" ")})`);
for (const m of mods) {
  const src = readFileSync(join(MODS, m, "main.js"), "utf8");
  for (const [, name] of src.matchAll(/DIALOG\.([a-z]+)/g)) {
    if (!new RegExp(`^\\s+${name}: \\{`, "m").test(kit)) fail(`${m}: DIALOG.${name} is not defined in kit.js`);
  }
}
ok(`agents ${kitAgents.join(", ")} match install.sh; dialog sizes defined`);

console.log("Hooks");
// vo-context.py must compile and, outside Herdr (no HC_TERMINAL_ID), exit 0 without output.
const hook = join(APP, "hooks", "vo-context.py");
const compiled = spawnSync("python3", ["-c", "import ast,sys; ast.parse(open(sys.argv[1]).read())", hook], { encoding: "utf8" });
if (compiled.status !== 0) fail(`vo-context.py: ${compiled.stderr.trim()}`);
const env = { ...process.env };
delete env.HC_TERMINAL_ID;
const quiet = spawnSync("python3", [hook, "claude"], { input: "{}", encoding: "utf8", env });
if (quiet.status !== 0 || quiet.stdout || quiet.stderr) fail("vo-context.py: outside Herdr it must exit 0 silently");
ok("vo-context.py compiles and stays silent outside Herdr");

// Inside Herdr: % up to the autocompact point, and the window inferred when Claude does not send it.
{
  const dir = mkdtempSync(join(tmpdir(), "vo-ctx-"));
  const transcript = join(dir, "t.jsonl");
  const usage = (n) => JSON.stringify({ type: "assistant", message: { usage: { input_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: n - 10 } } });
  writeFileSync(transcript, `${usage(50000)}\n${usage(150000)}\n`);
  const run = (hookJson, extra = {}) => {
    const e = { ...process.env, HOME: dir, HC_TERMINAL_ID: "tx", CLAUDE_CONFIG_DIR: join(dir, "claude"), ...extra };
    delete e.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE;
    Object.assign(e, extra);
    spawnSync("python3", [hook, "claude"], { input: JSON.stringify({ transcript_path: transcript, session_id: "s", ...hookJson }), encoding: "utf8", env: e });
    const out = JSON.parse(readFileSync(join(dir, ".local/state/vo-herdr/context/tx.json"), "utf8"));
    rmSync(join(dir, ".local"), { recursive: true, force: true });
    return out;
  };
  const expect = (name, got, want) => {
    for (const [k, v] of Object.entries(want)) if (got[k] !== v) fail(`vo-context.py ${name}: ${k} is ${got[k]}, expected ${v}`);
  };
  expect("no override, no window", run({}), { window: 200000, windowSource: "guess", pct: 75, compactAt: null });
  expect("override 40, reported 1M", run({ context_window: { context_window_size: 1000000 } }, { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "40" }),
    { window: 1000000, windowSource: "agent", compactAt: 400000, pct: 37.5, windowPct: 15 });
  expect("override 40, past 80k without compacting", run({}, { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "40" }),
    { window: 1000000, windowSource: "inferred", compactAt: 400000, pct: 37.5 });
  expect("override from settings.json", (mkdirSync(join(dir, "claude")), writeFileSync(join(dir, "claude/settings.json"), JSON.stringify({ env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "50" } })), run({ context_window: { context_window_size: 400000 } })),
    { compactAt: 200000, pct: 75 });
  rmSync(dir, { recursive: true, force: true });
  ok("vo-context.py: % up to the autocompact point; real window reported, inferred or guessed");
}

console.log("Agent modes");
// Every mode's flags must exist in the agent's own --help (checked for the agents installed here),
// and every agent and mode must be covered, so a renamed CLI flag fails here, not at launch.
{
  const kitSrc = readFileSync(join(APP, "shared", "kit.js"), "utf8");
  const block = /export const MODE_ARGS = (\{[\s\S]*?\n\});/.exec(kitSrc);
  if (!block) fail("kit.js: MODE_ARGS not found");
  const MODE_ARGS = Function(`return ${block[1]};`)();
  const modes = [...kitSrc.matchAll(/\{ key: "(\w+)", label: "[^"]+", tag:/g)].map((m) => m[1]);
  if (modes.join() !== "hitl,auto,review") fail(`kit.js MODES are ${modes.join()}, expected hitl,auto,review`);
  const bins = { claude: ["claude"], codex: ["codex"], agy: ["agy"] };
  let checked = 0;
  for (const agent of kitAgents) {
    const table = MODE_ARGS[agent];
    if (!table) fail(`MODE_ARGS has no entry for ${agent}`);
    for (const m of modes) if (!Array.isArray(table[m])) fail(`MODE_ARGS.${agent} has no ${m} mode`);
    const help = spawnSync(bins[agent]?.[0] ?? agent, ["--help"], { encoding: "utf8", timeout: 15000 });
    if (help.error) continue; // not installed here
    const text = `${help.stdout}${help.stderr}`;
    for (const m of modes) {
      const args = table[m];
      for (let i = 0; i < args.length; i++) {
        if (!args[i].startsWith("--")) continue;
        if (!text.includes(args[i])) fail(`${agent} ${m}: ${args[i]} is not in \`${agent} --help\``);
        const value = args[i + 1];
        if (value && !value.startsWith("--") && /choices|possible values|\(/i.test(text) && ["--permission-mode", "--sandbox", "--ask-for-approval", "--mode"].includes(args[i])
          && !text.includes(value)) fail(`${agent} ${m}: ${args[i]} ${value} is not a value \`${agent} --help\` lists`);
      }
    }
    if (!text.includes("--model")) fail(`${agent}: --model (stage models) is not in \`${agent} --help\``);
    const taskFlag = new RegExp(`key: "${agent}"[^\\n]*taskFlag: "([^"]+)"`).exec(kitSrc)?.[1];
    if (taskFlag && !text.includes(taskFlag)) fail(`${agent}: taskFlag ${taskFlag} is not in \`${agent} --help\``);
    checked++;
  }
  ok(`modes hitl, auto, review for ${kitAgents.join(", ")}; flags match --help of ${checked} installed agent${checked === 1 ? "" : "s"}`);

  // Stage models: every mode maps to a vo-skills stage and every agent to a vo-skills agent, and
  // with the real vos table each agent reviews on a different model than it builds.
  const obj = (name) => {
    const m = new RegExp(`export const ${name} = (\\{[^}]*\\});`).exec(kitSrc);
    if (!m) fail(`kit.js: ${name} not found`);
    return m ? Function(`return ${m[1]};`)() : {};
  };
  const MODE_STAGE = obj("MODE_STAGE");
  const VO_AGENT = obj("VO_AGENT");
  for (const m of modes) if (!["implement", "review"].includes(MODE_STAGE[m])) fail(`MODE_STAGE.${m} must be implement or review`);
  for (const agent of kitAgents) if (!VO_AGENT[agent]) fail(`VO_AGENT has no entry for ${agent}`);
  const table = spawnSync("vos", ["config", "models", "list", "--json"], { encoding: "utf8", timeout: 15000 });
  if (!table.error && table.status === 0) {
    const stages = JSON.parse(table.stdout).stages;
    const modelOf = (stage, agent) => stages.find((x) => x.stage === stage)?.models?.[VO_AGENT[agent]]?.model;
    for (const agent of kitAgents) {
      if (modelOf("implement", agent) === modelOf("review", agent)) fail(`${agent} builds and reviews on the same model (${modelOf("review", agent)}): vo config models set`);
    }
    ok(`stage models: ${kitAgents.map((a) => `${a} ${modelOf("implement", a)} → ${modelOf("review", a)}`).join(", ")}`);
  } else ok("stage models: modes and agents mapped (vos not installed here)");
}

console.log("Layout");
const layout = json(join(APP, "layouts", "vo.json"));
const used = new Set();
(function visit(n) {
  if (!n) return;
  if (n.content?.mod) used.add(n.content.mod);
  if (n.content?.pane?.header?.content?.mod) used.add(n.content.pane.header.content.mod);
  (n.children ?? []).forEach(visit);
})(layout);
for (const m of used) if (m.startsWith("vo-") && !mods.includes(m)) fail(`layout uses ${m}, which is not in app/mods`);
ok(`layout uses ${[...used].join(", ")}`);

if (process.argv.includes("--herdr")) {
  console.log("herdr-app check");
  const bin = spawnSync("sh", ["-c", "command -v herdr-app || ls ~/.local/bin/herdr-app"], { encoding: "utf8" }).stdout.trim().split("\n")[0];
  if (!bin) fail("herdr-app not found (install Herdr or drop --herdr)");
  else {
    const stage = mkdtempSync(join(tmpdir(), "vo-herdr-check-"));
    try {
      for (const m of mods) {
        const dir = join(stage, m);
        cpSync(join(MODS, m), dir, { recursive: true });
        cpSync(KIT, join(dir, "kit.js"));
        const r = spawnSync(bin, ["check", dir], { encoding: "utf8" });
        if (r.status !== 0) fail(`herdr-app check ${m}: ${(r.stdout + r.stderr).trim()}`);
        else ok(m);
      }
    } finally { rmSync(stage, { recursive: true, force: true }); }
  }
}

if (failures.length) {
  console.error(`\n✗ ${failures.length} problem(s):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("\nAll checks passed.");
