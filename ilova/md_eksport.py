#!/usr/bin/env python3
"""Saytdagi «Fayllar» bo'limi uchun md fayllar nusxasi (lazy yuklanadi: md/<id>.md + md/royxat.json).

    python3 ilova/md_eksport.py            # ikkala sayt: ilova/ochiq/md/ va ilova/sayt/md/
    python3 ilova/md_eksport.py --ochiq    # faqat ochiq sayt
    python3 ilova/md_eksport.py --sayt     # faqat shaxsiy panel
    python3 ilova/md_eksport.py --royxat   # faqat ro'yxat va hajmni ko'rsatish (hech narsa yozmaydi)

OCHIQ sayt: faqat .claude/agents/*.md, CLAUDE.md, AGENTLAR.md — ochiq_eksport.py dagi maxfiylik almashtirishlari
qatorma-qator qo'llangan nusxa (tahrirlarni_qolla.py shu tartib bilan asl faylga qaytaradi).
SHAXSIY panel: yuqoridagilar ASL matnda + bilimning qo'lda yozilgan md lari + bank foydalanuvchi qarorlari +
hisobotlarning 00_tasnif / 09a_topilmalar_qisqa / 10_savollar / yakuniy xulosa (10_5_*xulosa*, 10_xulosa) fayllari.
Kirmaydi: PDF/DOCX/XLSX dan konvertatsiya (*.pdf.md va h.k.), _bolaklar/, Obsidian/, manba/, aaoifi/.
Ruxsat etilgan yo'llar ro'yxati — ruxsat_etilgan() (tahrirlarni_qolla.py ham shuni ishlatadi).
"""
from __future__ import annotations

import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

ILOVA = Path(__file__).resolve().parent
sys.path.insert(0, str(ILOVA))
import ochiq_eksport as oe  # noqa: E402

ROOT = oe.ROOT
BANK = "korxonalar/05_BRB_bank"
KONV = re.compile(r"\.(pdf|docx?|xlsx?|pptx?|html?|txt|rtf|odt)\.md$", re.I)
CHIQARILADI = {"_bolaklar", "Obsidian", "manba", "aaoifi", "arxiv"}


def _ok(p: Path) -> bool:
    r = p.relative_to(ROOT)
    return p.is_file() and not KONV.search(p.name) and not (CHIQARILADI & set(r.parts))


def ruxsat_etilgan(ochiq: bool = False) -> list[str]:
    """Saytda ochiladigan (va qaytarib yozish mumkin bo'lgan) asl yo'llar, ROOT ga nisbatan."""
    agent = sorted((ROOT / ".claude/agents").glob("*.md")) + [ROOT / "CLAUDE.md", ROOT / "AGENTLAR.md"]
    yol = [p for p in agent if p.exists()]
    if not ochiq:
        b = []
        for d in ("bilim/00-umumiy/hujjat-turlari", "bilim/00-umumiy/aqdlar", "bilim/04-terminologiya"):
            b += sorted((ROOT / d).rglob("*.md"))
        b += [ROOT / "bilim/00-umumiy/foydalanuvchi_qarorlari.md"]
        b += sorted(ROOT.glob("bilim/*/README.md")) + sorted(ROOT.glob("bilim/06-soha/*/**/*.md"))
        b += [ROOT / BANK / "04_Reestr/FOYDALANUVCHI_QARORLARI.md"]
        h = []
        for p in sorted((ROOT / BANK / "02_Hisobotlar").rglob("*.md")):
            if p.name in ("00_tasnif.md", "09a_topilmalar_qisqa.md", "10_savollar.md", "10_xulosa.md") \
                    or re.match(r"10_5_.*xulosa.*\.md$", p.name):
                h.append(p)
        yol += [p for p in dict.fromkeys(b + h) if p.exists() and _ok(p)]
    return [p.relative_to(ROOT).as_posix() for p in yol]


def ochiq_matn(matn: str) -> str:
    """Qatorma-qator maxfiylik almashtirishi (tahrirlarni_qolla.ochiq bilan bir xil)."""
    return "\n".join(oe.maxfiy(oe.sh(q)) for q in matn.split("\n"))


def ochiq_yol(y: str) -> str:
    return oe.sh(y)


def guruh(y: str) -> str:
    if y.startswith(".claude/agents/"):
        return "Agent fayllari"
    if y in ("CLAUDE.md", "AGENTLAR.md"):
        return "Qoidalar"
    if y.startswith("bilim/"):
        return "Bilim bazasi"
    if "/02_Hisobotlar/" in y:
        return "Hisobotlar"
    return "Bank qarorlari"


def fid(y: str) -> str:
    return hashlib.sha1(y.encode()).hexdigest()[:12]


def yoz(papka: Path, ochiq: bool) -> tuple[int, int]:
    md = papka / "md"
    if md.exists():
        shutil.rmtree(md)
    md.mkdir(parents=True)
    royxat = []
    jami = 0
    for y in ruxsat_etilgan(ochiq):
        matn = (ROOT / y).read_text(encoding="utf-8")
        korinish = ochiq_yol(y) if ochiq else y
        if ochiq:
            matn = ochiq_matn(matn)
        i = fid(korinish)
        (md / f"{i}.md").write_text(matn, encoding="utf-8")
        n = len(matn.encode())
        jami += n
        royxat.append({"id": i, "yol": korinish, "guruh": guruh(y), "hajm": n})
    (md / "royxat.json").write_text(json.dumps({"fayllar": royxat}, ensure_ascii=False, indent=0), encoding="utf-8")
    return len(royxat), jami


def main() -> int:
    a = sys.argv[1:]
    if "--royxat" in a:
        for och in (True, False):
            ys = ruxsat_etilgan(och)
            s = sum((ROOT / y).stat().st_size for y in ys)
            print(f"{'ochiq' if och else 'shaxsiy'}: {len(ys)} ta fayl, {s / 1e6:.2f} MB")
        return 0
    if "--sayt" not in a:
        n, s = yoz(oe.OCHIQ, True)
        print(f"ochiq: {n} ta fayl, {s / 1e6:.2f} MB -> ilova/ochiq/md/")
    if "--ochiq" not in a:
        n, s = yoz(oe.SAYT, False)
        print(f"shaxsiy: {n} ta fayl, {s / 1e6:.2f} MB -> ilova/sayt/md/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
