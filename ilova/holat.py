#!/usr/bin/env python3
"""Jonli ish holatini belgilash (ilova/holat.json) va faqat jonli fayllarni qayta yaratish.

    python3 ilova/holat.py boshla  <ish_papkasi> <bosqich>   # bosqich ishlayapti (vaqt belgisi bilan)
    python3 ilova/holat.py tugadi  <ish_papkasi> <bosqich>   # bosqich tugadi
    python3 ilova/holat.py xato    <ish_papkasi> <bosqich> [--izoh "sabab"]
    python3 ilova/holat.py tozala  <ish_papkasi>             # shu ishning barcha belgilarini olib tashlash
    python3 ilova/holat.py royxat                            # holat.json dagi belgilar

<ish_papkasi> — loyiha ildiziga nisbatan yoki to'liq yo'l (mahsulot papkasi yoki uning SOT/Metodika papkasi).
<bosqich> — mutaxassis texnik nomi (huquqiy-tekshiruvchi, shariat-auditor, ...) yoki bosqich raqami/kaliti
(2, 3, 5.5, 9a, A, 10, 11 ...).

Keyin qayta yoziladi (to'liq eksportsiz, odatda 1–4 soniya):
  ilova/sayt/jonli.json, ilova/sayt/jonli_hujjat/*.json (faqat o'zgargan ishlar),
  ilova/ochiq/jonli.json, ilova/ochiq/jonli_hujjat/*.json (maxfiylik filtri bilan).
--yozma: holat.json ni yangilaydi, jonli fayllarni qayta yaratmaydi.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
import time
from datetime import datetime
from pathlib import Path

ILOVA = Path(__file__).resolve().parent
sys.path.insert(0, str(ILOVA))
import eksport  # noqa: E402

ROOT = eksport.ROOT
HOLAT = eksport.HOLAT_JSON


def vaqt() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def papka_norm(s: str) -> str:
    p = Path(s)
    p = (p if p.is_absolute() else (Path.cwd() / p if (Path.cwd() / p).exists() else ROOT / p)).resolve()
    if not p.is_dir():
        raise SystemExit(f"Papka topilmadi: {s}")
    try:
        return p.relative_to(ROOT).as_posix()
    except ValueError:
        raise SystemExit(f"Papka loyiha ichida emas: {p}")


def bosqich_norm(s: str):
    """(mutaxassis, bosqich): agent nomi bo'lsa mutaxassis, aks holda bosqich raqami/kaliti."""
    agentlar = {a for _, _, kt in eksport.KONVEYER for a, _, _ in kt}
    s = s.strip()
    alias = s.replace("islomiy-moliya", "shariat")
    if s in agentlar:
        return s, ""
    if alias in agentlar:
        return alias, ""
    raqamlar = {r: a for _, _, kt in eksport.KONVEYER for a, r, _ in kt}
    kalitlar = {k for k, _, _ in eksport.KONVEYER}
    if s in raqamlar and s not in kalitlar:
        return raqamlar[s], ""  # bitta mutaxassisli raqam: aniq karta
    if s in kalitlar or s in raqamlar:
        return "", s
    raise SystemExit(f"Noma'lum bosqich: {s}. Mutaxassis nomi yoki bosqich raqamini bering "
                     f"(masalan: huquqiy-tekshiruvchi, 2, 9a, A, 10, 11).")


def oqi() -> list:
    return eksport.holat_json()


def yoz(d: list):
    HOLAT.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(HOLAT.parent), prefix=".holat_", suffix=".json")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
        f.write("\n")
    os.replace(tmp, HOLAT)


def mos(x: dict, papka: str, mut: str, bosq: str) -> bool:
    return (str(x.get("papka", "")).rstrip("/") == papka and
            (x.get("mutaxassis") or "") == mut and (str(x.get("bosqich") or "") == bosq))


def qayta_yarat() -> str:
    t0 = time.time()
    n_ish, n_jh = eksport.jonli_qayta(eksport.SAYT)
    import ochiq_eksport
    jl, n_ojh = ochiq_eksport.jonli_ochiq_yoz()
    return (f"jonli.json qayta yaratildi: {n_ish} ta ish; hujjat matni yangilandi: sayt {n_jh}, ochiq {n_ojh}; "
            f"{time.time() - t0:.1f} s")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("amal", choices=["boshla", "tugadi", "xato", "tozala", "royxat"])
    ap.add_argument("papka", nargs="?")
    ap.add_argument("bosqich", nargs="?")
    ap.add_argument("--izoh", default="")
    ap.add_argument("--yozma", action="store_true", help="faqat holat.json (jonli fayllar qayta yaratilmaydi)")
    a = ap.parse_args()
    d = oqi()
    if a.amal == "royxat":
        for x in d:
            print(json.dumps(x, ensure_ascii=False))
        print(f"Jami: {len(d)}")
        return 0
    if not a.papka:
        ap.error("ish papkasi kerak")
    papka = papka_norm(a.papka)
    if a.amal == "tozala":
        qoldi = [x for x in d if str(x.get("papka", "")).rstrip("/") != papka]
        print(f"Olib tashlandi: {len(d) - len(qoldi)} ta belgi ({papka})")
        d = qoldi
    else:
        if not a.bosqich:
            ap.error("bosqich kerak")
        mut, bosq = bosqich_norm(a.bosqich)
        eski = next((x for x in d if mos(x, papka, mut, bosq)), None)
        d = [x for x in d if not mos(x, papka, mut, bosq)]
        yangi = {"papka": papka, "mutaxassis": mut, "bosqich": bosq}
        t = vaqt()
        if a.amal == "boshla":
            yangi.update({"holat": "ishlayapti", "boshlandi": t})
        else:
            yangi.update({"holat": "tugadi" if a.amal == "tugadi" else "xato", "vaqt": t,
                          "boshlandi": (eski or {}).get("boshlandi")})
            if a.amal == "tugadi":
                yangi["tugagan"] = t
            if a.izoh:
                yangi["izoh"] = a.izoh
        d.append({k: v for k, v in yangi.items() if v not in (None, "")} | {"mutaxassis": mut})
        print(f"{papka}: {mut or 'bosqich ' + bosq} — {yangi['holat']} ({t})")
    yoz(d)
    if not a.yozma:
        print(qayta_yarat())
    return 0


if __name__ == "__main__":
    sys.exit(main())
