#!/usr/bin/env python3
"""Ta'rifsiz qisqartmalarni topadi (U51).

Hujjatda «Departament», «Kengash», «Tartib» kabi qisqa nom bosh harf bilan gap o'rtasida ishlatilsa, birinchi uchragan
joydan oldin «(keyingi o'rinlarda – Departament)» ko'rinishidagi ta'rif bo'lishi kerak.

    python3 scripts/qisqartma_tekshir.py hujjat.docx [hujjat2.docx ...] [--json]

Natija: har fayl uchun ta'rifsiz qisqartmalar ro'yxati (so'z, birinchi uchragan joy). Chiqish kodi 0 (ogohlantirish).
"""
import argparse
import json
import re
import sys
from pathlib import Path

# Bo'linma, organ va hujjat qisqartmalari («Bank», «Mijoz» kabi umumiy so'zlar emas)
QISQA = ("Departament", "Boshqarma", "Kengash", "Qo'mita", "Xizmat", "Tartib", "Siyosat", "Nizom", "Metodika", "Reglament")
TARIF = re.compile(r"(?i)\(\s*(?:keyingi\s+o['’ʻ‘]rinlarda|bundan\s+buyon|matnda)\s*[–—-]?\s*[«\"“]?([^)»\"”]{2,60})")


def _apos(s: str) -> str:
    return re.sub("[‘’ʻʼ`´]", "'", s)


def matn_ol(fayl: Path) -> list[str]:
    if fayl.suffix.lower() == ".docx":
        from docx import Document
        d = Document(str(fayl))
        qator = [p.text for p in d.paragraphs]
        for t in d.tables:
            for r in t.rows:
                for c in r.cells:
                    qator += [p.text for p in c.paragraphs]
        return qator
    return fayl.read_text(encoding="utf-8", errors="ignore").splitlines()


def tekshir(fayl: Path):
    qatorlar = [_apos(q) for q in matn_ol(fayl)]
    tariflangan = set()
    natija = []
    for n, q in enumerate(qatorlar, 1):
        for m in TARIF.finditer(q):
            tariflangan.add(m.group(1).strip().strip("«»\"").split()[-1].rstrip(".,;"))
        for soz in QISQA:
            s = _apos(soz)
            # gap boshida emas, bosh harf bilan, keyin yana bosh harfli so'z kelmaydi (to'liq nomning bir qismi emas)
            for m in re.finditer(rf"(?<!-son )(?<![»”\"]gi )(?<!»ning )(?<![Mm]azkur )(?<![Uu]shbu )(?<![Ss]hu )(?<!to'g'risidagi )(?<=[a-z0-9,;:)»] ){re.escape(s)}(?:ning|ga|da|dan|ni|lar\w*)?\b(?!\s+[A-Z«])", q):
                if s == "Xizmat" and re.match(r"\s+[a-z]", q[m.end():]):
                    continue  # «Xizmat vakilligi shartnomasi» — shartnoma nomi
                if s in tariflangan or any(t.startswith(s) for t in tariflangan):
                    continue
                if not any(x["soz"] == s for x in natija):
                    natija.append({"soz": s, "qator": n, "parcha": q[max(0, m.start() - 40): m.end() + 30]})
    return natija


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("fayllar", nargs="+")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    hammasi = {f: tekshir(Path(f)) for f in a.fayllar}
    if a.json:
        print(json.dumps(hammasi, ensure_ascii=False, indent=1))
        return
    for f, r in hammasi.items():
        print(f"## {Path(f).name}: ta'rifsiz qisqartma {len(r)} ta")
        for x in r:
            print(f"- «{x['soz']}» ({x['qator']}-qator): …{x['parcha']}…")
    sys.exit(0)


if __name__ == "__main__":
    main()
