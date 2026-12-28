#!/usr/bin/env python3
"""Egasi saqlagan tahrirlarni ochiq sahifa bilan birga nashr qilinadigan faylga yozish (ilova/ochiq/tahrirlar.json).

Nima uchun: sahifadagi tahrirlar artifact bazasida (db) saqlanadi va claude.ai ga kirgan har kim ularni ko'radi.
claude.ai ga kirmagan mehmon bazani o'qiy olmaydi — u faqat nashr fayllarini ko'radi. Tahrirlar shu faylga
yozilib qayta nashr qilinsa, ular hammaga (kirmaganlarga ham) ko'rinadi.

Kirish (birortasi):
  - sahifadagi «Tahrirlarni yuklab olish (JSON)» fayli: {"tahrirlar": {id: {...}}}
  - bazadagi "tahrir" to'plami (db_list natijasi): [{"id": ..., "data": {...}}] yoki {id: {...}}

    python3 ilova/tahrirlar_fayl.py tahrirlar.json
    python3 ilova/ochiq_eksport.py --tekshir && python3 ilova/nashr_royxati.py --ochiq   # keyin publish_files

Ochiq versiya maxfiylik tekshiruvi (ochiq_eksport.TAQIQ) dan o'tmagan tahrir yozilmaydi.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ILOVA = Path(__file__).resolve().parent
sys.path.insert(0, str(ILOVA))
import ochiq_eksport as oe  # noqa: E402

CHIQ = ILOVA / "ochiq" / "tahrirlar.json"


def hujjatlar(data) -> dict:
    if isinstance(data, dict):
        for k in ("tahrirlar", "hujjatlar", "documents", "docs"):
            if k in data:
                return hujjatlar(data[k])
        if all(isinstance(v, dict) for v in data.values()):
            return data
    if isinstance(data, list):
        d = {}
        for x in data:
            if not isinstance(x, dict):
                continue
            id_ = x.get("id") or x.get("path", "").split("/")[-1]
            body = x.get("data") if isinstance(x.get("data"), dict) else x
            if id_:
                d[id_] = body
        return d
    raise SystemExit("Kirish fayli tanilmadi")


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    d = hujjatlar(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")))
    chiq, xato = {}, []
    for id_, h in sorted(d.items()):
        if h.get("tur") not in ("agent", "matn") or not isinstance(h.get("maydonlar"), dict):
            continue
        m = {k: v for k, v in h["maydonlar"].items() if v is not None}
        if not m:
            continue
        for k, v in m.items():
            s = " ".join(v) if isinstance(v, list) else str(v)
            for x in oe.TAQIQ.finditer(s):
                xato.append(f"{id_} / {k}: «{s[max(0, x.start() - 30):x.end() + 30]}»")
        chiq[id_] = {"tur": h["tur"], "kalit": h.get("kalit"), "maydonlar": m, "vaqt": h.get("vaqt", "")}
    if xato:
        print("Maxfiylik tekshiruvidan o'tmadi, fayl yozilmadi:\n" + "\n".join("  " + x for x in xato))
        return 1
    CHIQ.write_text(json.dumps({"hujjatlar": chiq}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{CHIQ.relative_to(ILOVA.parent)}: {len(chiq)} ta tahrirlangan joy yozildi")
    return 0


if __name__ == "__main__":
    sys.exit(main())
