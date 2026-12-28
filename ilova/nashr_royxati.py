#!/usr/bin/env python3
"""Artifactni yangilash uchun fayllar ro'yxati (publish_files ning files argumenti).
Bank fayllari (sayt/fayllar/) kiritilmaydi. Ishlatish:
  python3 ilova/eksport.py && python3 ilova/nashr_royxati.py          # hammasi
  python3 ilova/eksport.py && python3 ilova/nashr_royxati.py --jonli  # faqat jonli.json (holat yangilanganda)
  python3 ilova/ochiq_eksport.py && python3 ilova/nashr_royxati.py --ochiq          # OCHIQ versiya (ilova/ochiq/)
  python3 ilova/ochiq_eksport.py && python3 ilova/nashr_royxati.py --ochiq --jonli  # ochiq versiyaning jonli.json"""
import json, sys
from pathlib import Path
S = Path(__file__).resolve().parent / ("ochiq" if "--ochiq" in sys.argv else "sayt")
if "--ochiq" in sys.argv and "--jonli" not in sys.argv:
    yol = [S / n for n in ("index.html", "app.js", "mutaxassis.js", "tahrir.js", "fayllar.js", "style.css", "fayllar.css",
                         "agentlar.json", "jonli.json", "tahrirlar.json")]
    yol += sorted((S / "md").glob("*")) if (S / "md").is_dir() else []
elif "--jonli" in sys.argv:
    yol = [S / "jonli.json"]
else:
    yol = [p for p in sorted(S.rglob("*")) if p.is_file() and "fayllar" not in p.relative_to(S).parts
           and not p.name.startswith("_")]
print(json.dumps([{"as": p.relative_to(S).as_posix(), "path": str(p)} for p in yol], ensure_ascii=False))
