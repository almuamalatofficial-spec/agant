#!/usr/bin/env python3
"""Ochiq sahifada egasi saqlagan tahrirlarni loyiha fayllariga ko'chirish.

Ikki turdagi kirish:
1) Sahifadagi «Tahrirlarni yuklab olish (JSON)» fayli (ochiq saytdagi tahrirlash rejimi):
  - agent prompti (prompt)      -> .claude/agents/<agent>.md body
  - tavsif, model                -> .claude/agents/<agent>.md frontmatter (description, model)
  - umumiy qoidalar (qoidalar)  -> CLAUDE.md «## Barcha agentlar uchun umumiy qoidalar» bo'limi
  - ism, soha, vazifa, bosqich, bog'langan manbalar, sahifa matnlari -> faqat hisobotda (qo'lda ko'chiriladi)

2) «Fayllar» bo'limidan Google Drive'dagi «Sayt_tahrirlari» papkasiga saqlangan .md fayllar (yoki yuklab olingan
   papka). Fayl nomi: asl yo'l, «/» o'rniga «__», oxirida sana-vaqt: bilim__04-terminologiya__glossariy__2026-12-28_113000.md
   Ochiq saytdan saqlanganlari «__ochiq» bilan tugaydi va maxfiylik almashtirishlari bo'lgan matn sifatida qatorma-qator
   qo'llanadi; shaxsiy paneldan saqlangani asl matn, to'liq almashtiriladi. Bir faylning bir nechta nusxasi bo'lsa,
   eng oxirgisi olinadi. Faqat md_eksport.ruxsat_etilgan() ro'yxatidagi yo'llarga yoziladi (boshqa yo'l rad etiladi).

    python3 ilova/tahrirlarni_qolla.py tahrirlar.json                  # --quruq (standart): faqat farqni ko'rsatadi
    python3 ilova/tahrirlarni_qolla.py tahrirlar.json --yoz            # fayllarga yozadi
    python3 ilova/tahrirlarni_qolla.py ~/Downloads/Sayt_tahrirlari/    # papka yoki bir nechta .md fayl

Ochiq sahifadagi matn asl fayldan farq qiladi (bank nomi -> [BANK], «shariat» -> «islomiy moliya» va h.k.).
Shuning uchun matn butunlay almashtirilmaydi: asl faylning har bir qatori ochiq versiyadagi ko'rinishiga
o'girilib, tahrirlangan matn bilan solishtiriladi; o'zgarmagan qatorlar asl holicha qoladi, faqat egasi
o'zgartirgan qatorlar yangi matn bilan almashadi. O'zgargan qatorda [BANK], [muallif] kabi almashtirish
belgisi bo'lsa, ogohlantirish chiqadi — u qatorni yozishdan oldin qo'lda tekshiring.
"""
from __future__ import annotations

import argparse
import difflib
import json
import re
import sys
from pathlib import Path

ILOVA = Path(__file__).resolve().parent
sys.path.insert(0, str(ILOVA))
import ochiq_eksport as oe  # noqa: E402
import md_eksport  # noqa: E402

ROOT = oe.ROOT
BELGILAR = re.compile(r"\[(BANK|muallif|ism|qaror)\]|\(arabcha atama\)|islomiy[ -_]moliya", re.I)


def ochiq(s: str) -> str:
    """Asl matn qatorining ochiq sahifadagi ko'rinishi (ochiq_eksport.py bilan bir xil almashtirish)."""
    return oe.maxfiy(oe.sh(s))


def agent_fayllari() -> dict[str, Path]:
    d = {}
    for f in sorted(oe.AGENTS.glob("*.md")):
        m = re.match(r"^---\n(.*?)\n---", f.read_text(encoding="utf-8"), re.S)
        nom = f.stem
        if m:
            for q in m.group(1).splitlines():
                if q.startswith("name:"):
                    nom = q.split(":", 1)[1].strip()
        d[oe.sh(nom)] = f
        d[nom] = f
    return d


def qatorma_qator(asl: str, yangi: str, joy: str, ogoh: list[str]) -> str:
    """asl (haqiqiy matn) ga faqat ochiq versiyada o'zgartirilgan qatorlarni ko'chiradi."""
    aq = asl.split("\n")
    bq = [ochiq(x) for x in aq]
    yq = yangi.split("\n")
    if ochiq(asl) != "\n".join(bq):
        ogoh.append(f"{joy}: ochiq versiya qatorlar bo'yicha aniq tiklanmadi (ko'p qatorli almashtirish) — farqni ko'zdan kechiring")
    natija = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, bq, yq, autojunk=False).get_opcodes():
        if op == "equal":
            natija.extend(aq[i1:i2])
            continue
        for k, q in enumerate(yq[j1:j2]):
            if BELGILAR.search(q):
                ogoh.append(f"{joy}: o'zgargan qatorda ochiq versiya belgisi bor: «{q.strip()[:120]}»")
        natija.extend(yq[j1:j2])
    return "\n".join(natija)


def frontmatter_qoy(fm: str, kalit: str, qiymat: str) -> str:
    qiymat = qiymat.replace("\n", " ").strip()
    if re.search(rf"^{kalit}:", fm, re.M):
        return re.sub(rf"^{kalit}:.*$", lambda m: f"{kalit}: {qiymat}", fm, count=1, flags=re.M)
    return fm + f"\n{kalit}: {qiymat}"


DRIVE_NOM = re.compile(r"^(?P<y>.+?)__(?P<t>\d{4}-\d{2}-\d{2}_\d{4,6})(?P<o>__ochiq)?(?:\s*\(\d+\))?\.md$")


def drive_fayllar(kirish: list[Path]) -> list[Path]:
    natija = []
    for k in kirish:
        if k.is_dir():
            natija += sorted(x for x in k.iterdir() if x.is_file() and x.suffix.lower() == ".md")
        elif k.is_file() and k.suffix.lower() == ".md":
            natija.append(k)
    return natija


def drive_qolla(fayllar: list[Path], yoz: bool) -> int:
    """Drive'dan olingan md fayllarni ruxsat etilgan asl yo'llarga qaytaradi."""
    asl_yollar = md_eksport.ruxsat_etilgan(ochiq=False)
    xarita = {y[:-3].replace("/", "__") if y.endswith(".md") else y.replace("/", "__"): y for y in asl_yollar}
    xarita_ochiq = {}
    for y in md_eksport.ruxsat_etilgan(ochiq=True):
        k = md_eksport.ochiq_yol(y)
        xarita_ochiq[(k[:-3] if k.endswith(".md") else k).replace("/", "__")] = y
    tanlangan: dict[str, tuple[str, bool, Path]] = {}
    ogoh, rad = [], []
    for f in fayllar:
        m = DRIVE_NOM.match(f.name)
        if not m:
            rad.append(f"{f.name}: nomi «yo'l__sana_vaqt.md» shaklida emas")
            continue
        ochiq = bool(m.group("o"))
        y = (xarita_ochiq if ochiq else xarita).get(m.group("y"))
        if not y:
            rad.append(f"{f.name}: ruxsat etilgan fayllar ro'yxatida yo'q — o'tkazib yuborildi")
            continue
        p = (ROOT / y).resolve()
        if ROOT.resolve() not in p.parents or not p.is_file():
            rad.append(f"{f.name}: yo'l loyiha ichida emas — rad etildi")
            continue
        if y in tanlangan:
            ogoh.append(f"{y}: bir nechta nusxa bor, eng oxirgisi olindi")
            if tanlangan[y][0] >= m.group("t"):
                continue
        tanlangan[y] = (m.group("t"), ochiq, f)
    soni = 0
    for y, (t, ochiq, f) in sorted(tanlangan.items()):
        p = ROOT / y
        eski = p.read_text(encoding="utf-8")
        yangi_matn = f.read_text(encoding="utf-8").replace("\r\n", "\n")
        yangi = qatorma_qator(eski, yangi_matn, y, ogoh) if ochiq else yangi_matn
        if yangi == eski:
            print(f"{y}: o'zgarish yo'q ({f.name})")
            continue
        soni += 1
        sys.stdout.writelines(difflib.unified_diff(eski.splitlines(True), yangi.splitlines(True), f"a/{y}", f"b/{y} ({f.name})"))
        if yoz:
            p.write_text(yangi, encoding="utf-8")
    print(f"\n{'Yozildi' if yoz else 'Quruq rejim (hech narsa yozilmadi)'}: {soni} ta fayl" + ("" if yoz or not soni else " — yozish uchun --yoz"))
    if rad:
        print("\nRad etildi:\n" + "\n".join("  - " + x for x in rad))
    if ogoh:
        print("\nOgohlantirishlar:\n" + "\n".join("  - " + x for x in ogoh))
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("fayl", nargs="+", help="tahrirlar JSON, yoki Drive'dan olingan .md fayllar / papka")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--quruq", action="store_true", help="faqat farqni ko'rsatish (standart)")
    g.add_argument("--yoz", action="store_true", help="fayllarga yozish")
    a = ap.parse_args()
    kirish = [Path(x).expanduser() for x in a.fayl]
    if not (len(kirish) == 1 and kirish[0].suffix.lower() == ".json"):
        md = drive_fayllar(kirish)
        if not md:
            print("Kirishda .md fayl topilmadi")
            return 2
        return drive_qolla(md, a.yoz)
    data = json.loads(kirish[0].read_text(encoding="utf-8"))
    tahrirlar = data.get("tahrirlar") or data.get("hujjatlar") or {}
    fayllar = agent_fayllari()
    ozgar: dict[Path, tuple[str, str]] = {}   # fayl -> (eski, yangi)
    ogoh: list[str] = []
    qolda: list[str] = []

    def joriy(p: Path) -> str:
        return ozgar[p][1] if p in ozgar else p.read_text(encoding="utf-8")

    for id_, h in sorted(tahrirlar.items()):
        tur, kalit, m = h.get("tur"), h.get("kalit"), {k: v for k, v in (h.get("maydonlar") or {}).items() if v is not None}
        if not m:
            continue
        if tur == "agent":
            p = fayllar.get(kalit)
            if not p:
                ogoh.append(f"agent «{kalit}»: .claude/agents/ da fayli topilmadi")
                continue
            matn = joriy(p)
            fmm = re.match(r"^---\n(.*?)\n---\n?", matn, re.S)
            fm, body = (fmm.group(1), matn[fmm.end():]) if fmm else ("", matn)
            if "prompt" in m:
                bosh = body[:len(body) - len(body.lstrip())]
                oxir = body[len(body.rstrip()):]
                body = bosh + qatorma_qator(body.strip(), m["prompt"].strip(), f"{kalit} prompt", ogoh) + oxir
            for maydon, fk in (("tavsif", "description"), ("model", "model")):
                if maydon in m:
                    eski = re.search(rf"^{fk}:\s*(.*)$", fm, re.M)
                    if eski and ochiq(eski.group(1).strip()) == m[maydon].strip():
                        continue
                    if BELGILAR.search(m[maydon]):
                        ogoh.append(f"{kalit} {fk}: yangi qiymatda ochiq versiya belgisi bor — tekshiring")
                    fm = frontmatter_qoy(fm, fk, m[maydon])
            yangi = (f"---\n{fm}\n---\n" if fmm else "") + body
            if yangi != matn:
                ozgar[p] = (ozgar[p][0] if p in ozgar else matn, yangi)
            for maydon in ("ism", "soha", "vazifa", "bosqich"):
                if maydon in m:
                    qolda.append(f"{kalit}: {maydon} -> «{m[maydon]}» (AGENTLAR.md / ilova/eksport.py da qo'lda)")
            if "manbalar" in m:
                asl = set((h.get("asl") or {}).get("manbalar") or [])
                yangi_m = set(m["manbalar"])
                if asl:
                    for y in sorted(yangi_m - asl):
                        qolda.append(f"{kalit}: manba qo'shildi «{y}» — promptning «Sening bilim bazang» bo'limiga qo'shing")
                    for y in sorted(asl - yangi_m):
                        qolda.append(f"{kalit}: manba olib tashlandi «{y}» — promptdan olib tashlang")
                else:
                    qolda.append(f"{kalit}: manbalar ro'yxati: {', '.join(m['manbalar'])}")
        elif tur == "matn" and kalit == "qoidalar":
            p = ROOT / "CLAUDE.md"
            cl = joriy(p)
            i = cl.find("## Barcha agentlar uchun umumiy qoidalar")
            if i < 0:
                ogoh.append("CLAUDE.md: umumiy qoidalar bo'limi topilmadi")
                continue
            bolim = cl[i:]
            oxir = bolim[len(bolim.rstrip()):]
            yangi = cl[:i] + qatorma_qator(bolim.rstrip(), m["matn"].rstrip(), "CLAUDE.md qoidalar", ogoh) + oxir
            if yangi != cl:
                ozgar[p] = (ozgar[p][0] if p in ozgar else cl, yangi)
        elif tur == "matn":
            qolda.append(f"sahifa matni «{kalit}» -> «{m.get('matn', '')[:120]}» (sahifaga: ilova/tahrirlar_fayl.py)")

    for p, (eski, yangi) in ozgar.items():
        rel = p.relative_to(ROOT).as_posix()
        sys.stdout.writelines(difflib.unified_diff(eski.splitlines(True), yangi.splitlines(True), f"a/{rel}", f"b/{rel}"))
        if a.yoz:
            p.write_text(yangi, encoding="utf-8")
    print(f"\n{'Yozildi' if a.yoz else 'Quruq rejim (hech narsa yozilmadi)'}: {len(ozgar)} ta fayl"
          + ("" if a.yoz or not ozgar else " — yozish uchun --yoz"))
    if ogoh:
        print("\nOgohlantirishlar:\n" + "\n".join("  - " + x for x in ogoh))
    if qolda:
        print("\nQo'lda ko'chiriladi:\n" + "\n".join("  - " + x for x in qolda))
    return 0


if __name__ == "__main__":
    sys.exit(main())
