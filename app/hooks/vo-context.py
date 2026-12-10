#!/usr/bin/env python3
"""vo-herdr context hook: how full each agent's context window is, for the Herdr sidebar.

Claude Code and Codex run it from their hooks (installed by vo-herdr's install.sh):
    python3 ~/.config/herdr-app/vo-context.py claude|codex   < hook JSON on stdin

It reads the session transcript the hook names, takes the last model response's input side
(the context the next turn starts from) and writes
    ~/.local/state/vo-herdr/context/<terminal>.json
    { "agent", "tokens", "window", "pct", "at", "session" }
keyed by the Herdr terminal (HC_TERMINAL_ID), the same id Herdr's agents() calls `address`.
Outside Herdr it does nothing. It never fails the agent: every error exits 0, silently.
"""
import json
import os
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
    if not window:
        # Claude sends the window size only on tool and stop events: keep the one this session
        # last reported, else guess from the model, and never below what is already used.
        try:
            with open(target) as f:
                prev = json.load(f)
            if prev.get("session") == hook.get("session_id"):
                window = prev.get("window")
        except (OSError, ValueError):
            pass
    if not window:
        window = 1_000_000 if "[1m]" in model or tokens > 200_000 else 200_000
    out = {
        "agent": agent,
        "tokens": tokens,
        "window": int(window),
        "pct": round(min(100.0, 100.0 * tokens / int(window)), 1),
        "at": int(time.time() * 1000),
        "session": hook.get("session_id"),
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
