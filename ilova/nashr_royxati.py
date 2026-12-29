#!/usr/bin/env python3
"""Artifactni yangilash uchun fayllar ro'yxati (publish_files ning files argumenti).
Bank fayllari (sayt/fayllar/) kiritilmaydi. Ishlatish:
  python3 ilova/eksport.py && python3 ilova/nashr_royxati.py          # hammasi
  python3 ilova/eksport.py && python3 ilova/nashr_royxati.py --jonli  # jonli.json + jonli_hujjat/*.json (holat yangilanganda)
  python3 ilova/holat.py tugadi <ish> <bosqich> && python3 ilova/nashr_royxati.py --jonli   # to'liq eksportsiz
  python3 ilova/ochiq_eksport.py && python3 ilova/nashr_royxati.py --ochiq          # OCHIQ versiya (ilova/ochiq/)
  python3 ilova/ochiq_eksport.py && python3 ilova/nashr_royxati.py --ochiq --jonli  # ochiq versiyaning jonli fayllari
Eslatma: --jonli rejimida republish «patch» bo'lsin (mode replace emas) — qolgan fayllar saqlanadi."""
import json, sys
from pathlib import Path
S = Path(__file__).resolve().parent / ("ochiq" if "--ochiq" in sys.argv else "sayt")
JH = sorted((S / "jonli_hujjat").glob("*.json")) if (S / "jonli_hujjat").is_dir() else []  # har ish matni
if "--ochiq" in sys.argv and "--jonli" not in sys.argv:
    yol = [S / n for n in ("index.html", "app.js", "mutaxassis.js", "tahrir.js", "fayllar.js", "style.css", "fayllar.css",
                         "jonli_hujjat.js", "jonli_hujjat.css", "agentlar.json", "jonli.json", "tahrirlar.json",
                         "ofis.js", "ofis.css", "vendor/three.min.js")]
    yol += sorted((S / "md").glob("*")) if (S / "md").is_dir() else []
    yol += JH
elif "--jonli" in sys.argv:
    yol = [S / "jonli.json"] + JH
else:
    yol = [p for p in sorted(S.rglob("*")) if p.is_file() and "fayllar" not in p.relative_to(S).parts
           and not p.name.startswith("_")]
print(json.dumps([{"as": p.relative_to(S).as_posix(), "path": str(p)} for p in yol], ensure_ascii=False))
