#!/usr/bin/env python3
"""vo-herdr context hook: how full each agent's context window is, for the Herdr sidebar.

Claude Code and Codex run it from their hooks (installed by vo-herdr's install.sh):
    python3 ~/.config/herdr-app/vo-context.py claude|codex   < hook JSON on stdin

It reads the session transcript the hook names, takes the last model response's input side
(the context the next turn starts from) and writes
    ~/.local/state/vo-herdr/context/<terminal>.json
    { "agent", "tokens", "window", "windowSource", "windowPct", "compactAt", "compactPct",
      "pct", "peak", "at", "session" }
`pct` is how close the agent is to compacting: 100 = the point where it compacts by itself
(Claude: CLAUDE_AUTOCOMPACT_PCT_OVERRIDE; Codex: model_auto_compact_token_limit), else the
whole window. `windowPct` is the share of the model's window.
keyed by the Herdr terminal (HC_TERMINAL_ID), the same id Herdr's agents() calls `address`.
Outside Herdr it does nothing. It never fails the agent: every error exits 0, silently.
"""
import json
import os
import re
import sys
import time

TAIL = 2 * 1024 * 1024  # the last usage is near the end: never read a whole long transcript
STATE = os.path.join(os.path.expanduser("~"), ".local", "state", "vo-herdr", "context")


def tail_lines(path):
    with open(path, "rb") as f:
        f.seek(0, os.SEEK_END)
        size = f.tell()
        f.seek(max(0, size - TAIL))
        data = f.read()
    lines = data.decode("utf-8", "replace").splitlines()
    return lines[1:] if size > TAIL else lines  # the first line of a tail is cut


def claude(lines, hook):
    """Last main-thread response: uncached + cache-written + cache-read input tokens."""
    model = str(hook.get("model") or "")
    window = (hook.get("context_window") or {}).get("context_window_size")
    for line in reversed(lines):
        if '"compact_boundary"' in line:
            return 0, window, model  # compacted after the last response: nearly empty again
        if '"usage"' not in line or '"assistant"' not in line:
            continue
        try:
            entry = json.loads(line)
        except ValueError:
            continue
        msg = entry.get("message") or {}
        if entry.get("type") != "assistant" or entry.get("isSidechain") or not msg.get("usage"):
            continue
        u = msg["usage"]
        tokens = sum(int(u.get(k) or 0) for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"))
        return tokens, window, model or str(msg.get("model") or "")
    return 0, window, model


def codex(lines, _hook):
    """Last token_count event: the last turn's tokens against the model's window."""
    for line in reversed(lines):
        if '"token_count"' not in line:
            continue
        try:
            info = (json.loads(line).get("payload") or {}).get("info") or {}
        except ValueError:
            continue
        last = info.get("last_token_usage") or {}
        if last:
            return int(last.get("total_tokens") or 0), info.get("model_context_window"), ""
    return 0, None, ""


def compact_boundary_peak(lines):
    """The largest context a compaction in this tail started from: proof of how big the window is."""
    peak = 0
    for line in lines:
        if '"preTokens"' in line and '"compact_boundary"' in line:
            m = re.search(r'"preTokens":\s*(\d+)', line)
            if m:
                peak = max(peak, int(m.group(1)))
    return peak


def pct_setting(value):
    try:
        v = float(value)
    except (TypeError, ValueError):
        return None
    return v if 0 < v <= 100 else None


def claude_compact_pct():
    """CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: the hook inherits Claude's env; else read it from settings.json."""
    v = pct_setting(os.environ.get("CLAUDE_AUTOCOMPACT_PCT_OVERRIDE"))
    if v:
        return v
    base = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(os.path.expanduser("~"), ".claude")
    for name in ("settings.local.json", "settings.json"):
        try:
            with open(os.path.join(base, name)) as f:
                v = pct_setting(((json.load(f) or {}).get("env") or {}).get("CLAUDE_AUTOCOMPACT_PCT_OVERRIDE"))
        except (OSError, ValueError, AttributeError):
            continue
        if v:
            return v
    return None


def codex_compact_tokens():
    """model_auto_compact_token_limit from Codex's config.toml (a top-level key), if set."""
    base = os.environ.get("CODEX_HOME") or os.path.join(os.path.expanduser("~"), ".codex")
    try:
        with open(os.path.join(base, "config.toml")) as f:
            for line in f:
                if line.lstrip().startswith("["):
                    break  # past the top-level keys
                m = re.match(r"\s*model_auto_compact_token_limit\s*=\s*(\d+)", line)
                if m:
                    return int(m.group(1))
    except OSError:
        pass
    return None


def main():
    agent = sys.argv[1] if len(sys.argv) > 1 else ""
    terminal = os.environ.get("HC_TERMINAL_ID", "")
    if agent not in ("claude", "codex") or not terminal or "/" in terminal:
        return
    try:
        hook = json.load(sys.stdin)
    except ValueError:
        return
    if hook.get("agent_id"):
        return  # a subagent's hook: its context is not the terminal's
    path = hook.get("transcript_path") or ""
    lines = tail_lines(path) if path and os.path.isfile(path) else []
    tokens, window, model = (claude if agent == "claude" else codex)(lines, hook)
    target = os.path.join(STATE, f"{terminal}.json")
    session = hook.get("session_id")
    prev = {}
    try:
        with open(target) as f:
            prev = json.load(f)
        if prev.get("session") != session:
            prev = {}
    except (OSError, ValueError):
        prev = {}
    # The biggest context this session has had: the window can never be smaller than that.
    peak = max(tokens, int(prev.get("peak") or 0), compact_boundary_peak(lines) if agent == "claude" else 0)
    source = "agent"
    if not window and prev.get("windowSource") in ("agent", "inferred", "peak"):
        # Claude sends the window size on some events only: keep the last one known for sure.
        window, source = prev.get("window"), prev["windowSource"]
    if not window:
        window, source = (1_000_000 if "[1m]" in model else 200_000), "guess"
    if int(window) < peak:
        window, source = 1_000_000 if peak <= 1_000_000 else peak, "peak"  # proven bigger than reported
    window = int(window)
    compact_pct = claude_compact_pct() if agent == "claude" else None
    if source == "guess" and compact_pct and peak > window * compact_pct / 100 * 1.05:
        # Past the autocompact point of the guessed window without compacting: the window is bigger.
        window, source = 1_000_000, "inferred"
    compact_at = round(window * compact_pct / 100) if compact_pct else None
    if agent == "codex":
        limit = codex_compact_tokens()
        if limit and limit < window:
            compact_at, compact_pct = limit, round(100.0 * limit / window, 1)
    limit = compact_at or window
    out = {
        "agent": agent,
        "tokens": tokens,
        "window": window,
        "windowSource": source,
        "windowPct": round(min(100.0, 100.0 * tokens / window), 1),
        "compactAt": compact_at,
        "compactPct": compact_pct,
        "pct": round(min(100.0, 100.0 * tokens / limit), 1),
        "peak": peak,
        "at": int(time.time() * 1000),
        "session": session,
    }
    os.makedirs(STATE, exist_ok=True)
    tmp = f"{target}.{os.getpid()}.tmp"
    with open(tmp, "w") as f:
        json.dump(out, f)
    os.replace(tmp, target)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
