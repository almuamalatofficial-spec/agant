#!/usr/bin/env python3
"""Agent hisobotlaridan faqat topilmalar jadvallarini yig'ib, bitta ixcham fayl yasaydi — keyingi bosqich agentlari
(9 aaoifi, 9.5 iqtibos, 9.7 o'rinlilik, ziddiyatlar, 10 savollar, 10.5 kengash) har bir hisobotni to'liq o'qimasin.

    python3 scripts/topilmalar_jadvali.py [I]/02_*.md [I]/03_*.md ... [I]/08_*.md -o [I]/09a_topilmalar.md
    python3 scripts/topilmalar_jadvali.py [I]/0[2-9]*.md --qisqa -o [I]/09a_topilmalar_qisqa.md
    python3 scripts/topilmalar_jadvali.py [I]/0[2-8]*.md --tur "TAHRIR,KO'CHIRISH" -o [I]/09a_tahrirlar.md

To'liq rejim: har bir hisobotdan sarlavha, "Umumiy baho" qatori, topilmalar jadvallari (Muammo/Tavsiya/Javob/VETO/
E'tiroz/Hukm ustunli), bank izohlariga javoblar va "Aniqlanmagan savollar"/"savol" bo'limlari. Matnli tushuntirishlar,
umumiy xulosa va takroriy izohlar tushib qoladi. Har bir qatorga ID qo'shiladi: `02#5` (hisobot#topilma).
Qisqa rejim (--qisqa): faqat ID, Band, Turi, Daraja, Muammo (qisqartirilgan) va Manba — iqtibos va kengash uchun.

Ixcham fayl — asosiy kirish. To'liq hisobot faqat aniq topilmaning tafsiloti kerak bo'lganda o'qiladi
(Grep bilan o'sha qator, butun fayl emas).
"""
import argparse
import re
from pathlib import Path

JADVAL_KALIT = ("muammo", "tavsiya", "javob", "veto", "e'tiroz", "e’tiroz", "hukm", "topilma", "holat")
SAVOL_KALIT = ("aniqlanmagan", "savol", "aniqlanmadi")
QISQA_USTUN = ("#", "№", "id", "band", "joy", "turi", "daraja", "muammo", "manba", "asos", "hukm", "holat")
MUAMMO_MAKS = 180
# «Band/joy» aniq bo'lishi shart (jonli hujjat va yakuniy-muharrir topilmani shu joyga bog'laydi)
NOANIQ_JOY = re.compile(r"(?i)^\s*(|—|-|–|turli|umuman|umumiy|butun hujjat|hujjat bo['’ʻ‘]yicha|bir nechta joy\w*|"
                        r"hamma joyda|matn bo['’ʻ‘]yicha|n/?a)\s*$")
NOANIQLAR = []


def kod(f: Path) -> str:
    q = f.stem.split("_")
    return "_".join(q[:2]) if len(q) > 1 and q[1].isdigit() else (q[0] + "t" if q[1:2] == ["takrorlar"] else q[0])  # 07_metodologiya va 07_takrorlar IDlari to'qnashmasin


def hujayralar(q: str):
    return [h.strip() for h in q.strip().strip("|").split("|")]


def apos(t: str) -> str:
    """Apostrof shakllarini birxillashtiradi (KO‘CHIRISH, KO’CHIRISH, KOʻCHIRISH → KO'CHIRISH)."""
    return re.sub("[‘’ʻʼ`´]", "'", t)


def ajrat(matn: str, k: str, qisqa: bool, turlar=None):
    qatorlar = matn.splitlines()
    chiq, i, savol_bolimi = [], 0, False
    for q in qatorlar[:12]:
        if q.startswith("## ") and not chiq:
            chiq.append(f"## {k} — {q[3:].strip()}")
        if re.search(r"umumiy baho|iqtiboslar ishonchliligi", q, re.I):
            chiq.append(q.strip())
            break
    if not chiq:
        chiq.append(f"## {k}")
    while i < len(qatorlar):
        q = qatorlar[i]
        if re.match(r"^#{2,4}\s", q):
            savol_bolimi = any(s in q.lower() for s in SAVOL_KALIT)
            if savol_bolimi and not qisqa:
                chiq.append(f"\n**{q.lstrip('#').strip()}**")
            i += 1
            continue
        if q.strip().startswith("|") and i + 1 < len(qatorlar) and re.match(r"^\s*\|[\s:|-]+\|\s*$", qatorlar[i + 1]):
            sarlavha = hujayralar(q)
            past = [h.lower() for h in sarlavha]
            j = i + 2
            satrlar = []
            while j < len(qatorlar) and qatorlar[j].strip().startswith("|"):
                satrlar.append(hujayralar(qatorlar[j]))
                j += 1
            if any(any(kk in h for kk in JADVAL_KALIT) for h in past) or (savol_bolimi and not qisqa):
                chiq.append("")
                if qisqa:
                    tanlov = [n for n, h in enumerate(past) if any(h.startswith(u) or u == h for u in QISQA_USTUN)]
                    if not any("muammo" in past[n] for n in tanlov):
                        tanlov += [n for n, h in enumerate(past) if "muammo" in h]
                    sarlavha = [sarlavha[n] for n in tanlov]
                    satrlar = [[s[n] if n < len(s) else "" for n in tanlov] for s in satrlar]
                bosh_ustun = sarlavha[0].strip().lower() if sarlavha else ""
                raqamli = bosh_ustun in ("#", "№", "n", "id")
                chiq.append("| ID | " + " | ".join(sarlavha[1:] if raqamli else sarlavha) + " |")
                chiq.append("|" + "---|" * (len(sarlavha) if not raqamli else len(sarlavha)))
                tur_i = next((n for n, h in enumerate(sarlavha) if h.strip().lower() == "turi"), None)
                for s in satrlar:
                    if turlar and tur_i is not None and tur_i < len(s) and \
                            not any(t in apos(s[tur_i]).upper() for t in turlar):
                        continue
                    if qisqa:
                        s = [h if len(h) <= MUAMMO_MAKS else h[: MUAMMO_MAKS - 1] + "…" for h in s]
                    band_i = next((n for n, h in enumerate(sarlavha) if re.match(r"(?i)\s*(band|joy)", h)), None)
                    if band_i is not None and band_i < len(s) and NOANIQ_JOY.match(s[band_i].strip("* ")):
                        NOANIQLAR.append(f"{k}#{s[0] if raqamli and s else '?'}")
                    if raqamli:
                        chiq.append(f"| {k}#{s[0] if s else '?'} | " + " | ".join(s[1:]) + " |")
                    else:
                        chiq.append(f"| {k}#? | " + " | ".join(s) + " |")
            i = j
            continue
        if savol_bolimi and not qisqa and q.strip() and not q.startswith("#"):
            chiq.append(q.rstrip())
        i += 1
    return "\n".join(chiq)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("hisobotlar", nargs="+")
    ap.add_argument("--qisqa", action="store_true")
    ap.add_argument("--tur", help="faqat shu turdagi topilmalar, masalan: TAHRIR,KO'CHIRISH (Turi ustuni bo'lmagan jadvallar to'liq qoladi)")
    ap.add_argument("-o", "--chiqish", required=True)
    a = ap.parse_args()
    fayllar = [Path(f) for f in a.hisobotlar if Path(f).suffix == ".md" and Path(f).resolve() != Path(a.chiqish).resolve()
               and not re.search(r"_xom|09a_|09c_|^01_|^00", Path(f).name)]
    bosh = ["# Topilmalar — ixcham jadval" + (" (qisqa)" if a.qisqa else "") + (f" — faqat {a.tur}" if a.tur else ""), "",
            "Manba: " + ", ".join(f"`{f.name}`" for f in fayllar) + ".",
            "ID = hisobot#topilma. Tafsilot kerak bo'lsa — to'liq hisobotdan faqat o'sha qatorni Grep bilan o'qi.", ""]
    turlar = [apos(t.strip()).upper() for t in a.tur.split(",")] if a.tur else None
    qism = [ajrat(f.read_text(encoding="utf-8"), kod(f), a.qisqa, turlar) for f in fayllar]
    natija = "\n".join(bosh) + "\n\n".join(qism) + "\n"
    if NOANIQLAR:
        natija += ("\n## Joyi aniq ko'rsatilmagan topilmalar\n\n" + ", ".join(NOANIQLAR) +
                   "\n\nOrkestrator: shu topilmalar uchun agentdan aniq joy (band, jadval qatori, bob yoki iqtibos) so'ralsin. "
                   "Bir nechta joy bo'lsa, har biri alohida qatorda.\n")
        print(f"DIQQAT: {len(NOANIQLAR)} ta topilmaning «Band/joy» ustuni aniq emas: {', '.join(NOANIQLAR[:15])}")
    Path(a.chiqish).write_text(natija, encoding="utf-8")
    jami = sum(f.stat().st_size for f in fayllar)
    print(f"{len(fayllar)} hisobot, {jami // 1024} KB → {a.chiqish} ({len(natija.encode()) // 1024} KB)")


if __name__ == "__main__":
    main()
