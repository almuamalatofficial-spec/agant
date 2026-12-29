#!/usr/bin/env python3
"""PostToolUse hook: tahrir qilingan .js/.py/.json faylning sintaksisini tekshiradi.
Xato bo'lsa — stderr ga yozadi va 2-kod bilan chiqadi (Claude xatoni ko'radi va tuzatadi)."""
import json, subprocess, sys
from pathlib import Path

try:
    d = json.load(sys.stdin)
except Exception:
    sys.exit(0)
f = (d.get("tool_input") or {}).get("file_path") or (d.get("tool_response") or {}).get("filePath") or ""
p = Path(f)
if not f or not p.is_file():
    sys.exit(0)
xato = ""
if p.suffix == ".js":
    r = subprocess.run(["node", "--check", str(p)], capture_output=True, text=True)
    if r.returncode:
        xato = r.stderr.strip()
elif p.suffix == ".py":
    try:
        compile(p.read_text(encoding="utf-8"), str(p), "exec")
    except (SyntaxError, ValueError) as e:
        xato = f"{type(e).__name__}: {e}"
elif p.suffix == ".json":
    try:
        json.loads(p.read_text(encoding="utf-8"))
    except Exception as e:
        xato = f"JSON xato: {e}"
if xato:
    print(f"Sintaksis xatosi ({p.name}):\n{xato[:1500]}", file=sys.stderr)
    sys.exit(2)
