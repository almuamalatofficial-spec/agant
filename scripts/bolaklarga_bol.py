#!/usr/bin/env python3
"""Katta manba matnlarini (AAOIFI standartlari, kodekslar, MB nizomlari) bo'lim/band bo'yicha kichik fayllarga
bo'ladi va mundarija (indeks) yaratadi — agent butun standartni emas, faqat kerakli bo'lakni o'qishi uchun.

    python3 scripts/bolaklarga_bol.py bilim                       # bilim/ dagi barcha katta .md
    python3 scripts/bolaklarga_bol.py bilim/00-umumiy/aaoifi/SS/SS-08.md
    python3 scripts/bolaklarga_bol.py korxonalar/01_Xalq_bank --min-kb 30
    python3 scripts/bolaklarga_bol.py bilim --qayta               # hammasini qaytadan

Natija (manba fayl yonida):
    <papka>/_bolaklar/INDEKS.md                 — papkadagi manbalar ro'yxati (fayl → bo'laklar papkasi → asosiy bo'limlar)
    <papka>/_bolaklar/<fayl>/INDEKS.md          — bo'laklar jadvali: bo'lim sarlavhasi, band/modda oralig'i, qatorlar
    <papka>/_bolaklar/<fayl>/001.md, 002.md …   — bo'laklar (har biri ~12 KB; boshida manba va sarlavhalar zanjiri)

Bo'lish tartibi: Markdown sarlavhalar → "NN-bob" → "NN-modda" → AAOIFI "N/N" → "N/N/N" → "N." bandlar →
xatboshilar. Har bir bo'lak eng yirik mavjud chegaradan kesiladi; kichik qo'shni bo'limlar bitta bo'lakka
yig'iladi. Asl fayl o'zgarmaydi (iqtibosni aniq tekshirish uchun u saqlanadi). Manba o'zgarmagan bo'lsa qayta
bo'linmaydi. `X.pdf.md` yonida toza `X.md` bo'lsa — faqat `X.md` bo'linadi (takror bo'lmasin).
"""
import argparse
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAQSAD = 12_000      # bo'lak hajmi (belgi) — taxminan 3–4 ming token
MAKS = 18_000        # bundan katta bo'lim keyingi darajada bo'linadi
SUP = "¹²³⁴⁵⁶⁷⁸⁹⁰"
OTKAZ = ("_bolaklar", "manba", "eski_matn", "eski_kesilgan", "arxiv")

DARAJALAR = [  # (daraja, naqsh) — kichik raqam = yirikroq chegara
    (None, re.compile(r"^(#{1,6})\s+\S")),                                            # 1–6: Markdown
    (6.5, re.compile(r"^\s*\**\s*\d+\s*-\s*(bob|боб)\b", re.I)),
    (7, re.compile(rf"^\s*\**\s*\d+[{SUP}]*(?:-\d+)?\s*-\s*(modda|модда)\b|^\s*\**\s*(Статья|Article)\s+\d+", re.I)),
    (8, re.compile(r"^\s*\**\s*\d+/\d+\b(?!/)")),                                    # AAOIFI 2/1
    (9, re.compile(r"^\s*\**\s*\d+/\d+/\d+\b")),                                     # AAOIFI 2/1/1
    (10, re.compile(r"^\s*\**\s*\d+(?:\.\d+)*\.\s+\S")),                             # 12. / 3.1.
]
BAND_RX = re.compile(rf"^\s*[#*\s]*(\d+[{SUP}]*(?:-\d+)?\s*-\s*modda|\d+/\d+(?:/\d+)*|\d+(?:\.\d+)*\.)(?=[\s*.])", re.I)
SARLAVHA_RX = re.compile(r"^(#{1,6})\s+(.*\S)")


def rel(p: Path) -> str:
    try:
        return str(p.resolve().relative_to(ROOT))
    except ValueError:
        return str(p)


def daraja(qator: str):
    for d, rx in DARAJALAR:
        m = rx.match(qator)
        if m:
            return len(m.group(1)) if d is None else d
    return None


def hajm(qatorlar, a, b):
    return sum(len(q) + 1 for q in qatorlar[a:b])


def bol(qatorlar, a, b, darajalar, dmin):
    """[a, b) oralig'ini bo'laklar ro'yxatiga ([(a, b), ...]) ajratadi."""
    if hajm(qatorlar, a, b) <= MAKS:
        return [(a, b)]
    mavjud = sorted({darajalar[i] for i in range(a + 1, b) if darajalar[i] is not None and darajalar[i] > dmin})
    if not mavjud:  # chegara yo'q — xatboshilar bo'yicha
        qismlar, bosh = [], a
        for i in range(a + 1, b):
            h = hajm(qatorlar, bosh, i)
            if (h >= MAQSAD and not qatorlar[i - 1].strip()) or h >= MAKS:  # jadvalda bo'sh qator bo'lmaydi
                qismlar.append((bosh, i))
                bosh = i
        qismlar.append((bosh, b))
        return qismlar
    d = mavjud[0]
    kesish = [a] + [i for i in range(a + 1, b) if darajalar[i] == d] + [b]
    natija = []
    for x, y in zip(kesish, kesish[1:]):
        natija += bol(qatorlar, x, y, darajalar, d)
    return natija


def yigish(qatorlar, qismlar):
    """Kichik qo'shni qismlarni MAQSAD gacha birlashtiradi."""
    natija = []
    for x, y in qismlar:
        if natija and hajm(qatorlar, natija[-1][0], y) <= MAQSAD:
            natija[-1] = (natija[-1][0], y)
        else:
            natija.append((x, y))
    return natija


def zanjir(qatorlar, gacha, darajali=False):
    """`gacha` qatorigacha faol bo'lgan Markdown sarlavhalar zanjiri."""
    stek = []
    for q in qatorlar[:gacha]:
        m = SARLAVHA_RX.match(q)
        if m:
            n = len(m.group(1))
            stek = [s for s in stek if s[0] < n] + [(n, m.group(2).strip())]
    return stek if darajali else [s[1] for s in stek]


def qisqa(s, n=90):
    s = re.sub(r"[*_`\[\]]|\(http[^)]*\)", "", s).strip()
    return s if len(s) <= n else s[: n - 1] + "…"


def bandlar(qatorlar, a, b):
    topilgan = []
    for q in qatorlar[a:b]:
        m = BAND_RX.match(q)
        if m:
            topilgan.append(re.sub(r"\s+", "", m.group(1)).rstrip("."))
    if not topilgan:
        return ""
    return topilgan[0] if len(topilgan) == 1 else f"{topilgan[0]} … {topilgan[-1]}"


def slug(nom: str) -> str:
    nom = re.sub(r"\.(pdf|docx?|html?|xlsx?)$", "", nom[:-3] if nom.endswith(".md") else nom, flags=re.I)
    return re.sub(r"[^\w\-]+", "_", nom, flags=re.U).strip("_")[:80] or "fayl"


def bolib_yoz(manba: Path, qayta=False):
    """Bitta faylni bo'ladi. Natija: (bo'laklar papkasi, bo'limlar ro'yxati) yoki None (o'zgarmagan)."""
    papka = manba.parent / "_bolaklar" / slug(manba.name)
    indeks = papka / "INDEKS.md"
    if not qayta and indeks.exists() and indeks.stat().st_mtime >= manba.stat().st_mtime:
        return papka, None
    qatorlar = manba.read_text(encoding="utf-8", errors="replace").splitlines()
    darajalar = [daraja(q) for q in qatorlar]
    qismlar = yigish(qatorlar, bol(qatorlar, 0, len(qatorlar), darajalar, 0))
    if papka.exists():
        shutil.rmtree(papka)
    papka.mkdir(parents=True)
    sarlavha = next((SARLAVHA_RX.match(q).group(2) for q in qatorlar if SARLAVHA_RX.match(q)), manba.stem)
    jadval = [f"# Bo'laklar: {manba.name}\n", f"Sarlavha: {qisqa(sarlavha, 140)}\n",
              f"Manba: `{rel(manba)}` ({len(qatorlar)} qator). Avval shu jadvaldan kerakli bo'limni top, keyin faqat "
              f"o'sha bo'lakni o'qi. Aniq iqtibosni asl faylda qatorlar bo'yicha tekshirish mumkin.\n",
              "| Bo'lak | Bo'lim | Band/modda | Qatorlar | KB |", "|---|---|---|---|---|"]
    for n, (a, b) in enumerate(qismlar, 1):
        z = zanjir(qatorlar, a + 1)
        bosh = f"<!-- manba: {rel(manba)}, qatorlar {a + 1}–{b} -->\n"
        if z and not SARLAVHA_RX.match(qatorlar[a] if a < len(qatorlar) else ""):
            bosh += "<!-- bo'lim: " + " › ".join(qisqa(s, 60) for s in z) + " -->\n"
        (papka / f"{n:03d}.md").write_text(bosh + "\n".join(qatorlar[a:b]) + "\n", encoding="utf-8")
        ichki = [m for m in (SARLAVHA_RX.match(q) for q in qatorlar[a:b]) if m]
        if ichki:  # bo'lak ichida boshlanadigan bo'limlar (ikki yirik darajasi) + ularning ota bo'limi
            eng = min(len(m.group(1)) for m in ichki)
            nomlar = [qisqa(m.group(2), 55) for m in ichki if len(m.group(1)) <= eng + 1][:6]
            ota = [qisqa(t, 40) for d, t in zanjir(qatorlar, a, darajali=True) if d < eng][-1:]
            bolim = " › ".join(ota + ["; ".join(nomlar)])
        else:
            bolim = " › ".join(qisqa(t, 60) for t in z[-2:]) or qisqa(qatorlar[a].strip()) or "—"
        bolim = qisqa(bolim, 160).replace("|", "/")
        jadval.append(f"| [{n:03d}]({n:03d}.md) | {bolim} | {bandlar(qatorlar, a, b)} | {a + 1}–{b} | "
                      f"{hajm(qatorlar, a, b) / 1024:.0f} |")
    indeks.write_text("\n".join(jadval) + "\n", encoding="utf-8")
    return papka, (len(qismlar),)


def nomzodlar(nishon: Path, min_bayt: int):
    fayllar = [nishon] if nishon.is_file() else sorted(nishon.rglob("*.md"))
    for f in fayllar:
        if any(q in f.parts for q in OTKAZ) or f.name in ("INDEKS.md", "README.md"):
            continue
        chegara = min(min_bayt, 12 * 1024) if "aaoifi" in f.parts else min_bayt  # AAOIFI: indeksda hamma standart bo'lsin
        if f.stat().st_size < chegara and not nishon.is_file():
            continue
        if f.name.endswith(".pdf.md") and f.with_name(f.name[:-7] + ".md").exists():
            continue  # toza nusxasi bor
        yield f


def papka_indeksi(papka: Path):
    """<papka>/_bolaklar/INDEKS.md — shu papkadagi bo'lingan manbalar ro'yxati."""
    b = papka / "_bolaklar"
    if not b.is_dir():
        return
    qatorlar = [f"# {rel(papka)} — bo'lingan manbalar\n",
                "Kerakli manbani top → uning `INDEKS.md` sidan bo'limni top → faqat o'sha bo'lakni o'qi. "
                "Qidiruv: `Grep` ni shu `_bolaklar/` papkasida ishlat (natija darhol bo'lak faylini ko'rsatadi).\n",
                "| Manba | Sarlavha | Bo'laklar |", "|---|---|---|"]
    for ind in sorted(b.glob("*/INDEKS.md")):
        matn = ind.read_text(encoding="utf-8").splitlines()
        nom = matn[0].removeprefix("# Bo'laklar: ")
        sarl = next((q.removeprefix("Sarlavha: ") for q in matn if q.startswith("Sarlavha: ")), "")
        soni = sum(1 for q in matn if q.startswith("| ["))
        qatorlar.append(f"| [{nom}]({ind.parent.name}/INDEKS.md) | {sarl.replace('|', '/')} | {soni} |")
    (b / "INDEKS.md").write_text("\n".join(qatorlar) + "\n", encoding="utf-8")


def ishla(nishonlar, min_kb=40, qayta=False, jim=False):
    yangi, papkalar = 0, set()
    for n in nishonlar:
        n = Path(n).resolve()
        if not n.exists():
            print(f"  ! topilmadi: {n}", file=sys.stderr)
            continue
        for f in nomzodlar(n, min_kb * 1024):
            try:
                papka, natija = bolib_yoz(f, qayta)
            except Exception as e:
                print(f"  ! {rel(f)}: {e}", file=sys.stderr)
                continue
            papkalar.add(f.parent)
            if natija:
                yangi += 1
                if not jim:
                    print(f"  ✂ {rel(f)} → {natija[0]} bo'lak", flush=True)
    for p in papkalar:
        papka_indeksi(p)
    print(f"Bo'laklash: {len(papkalar)} papka, {yangi} ta manba yangidan bo'lindi.")
    return yangi


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("nishon", nargs="*", default=[str(ROOT / "bilim")])
    ap.add_argument("--min-kb", type=int, default=40, help="shundan kichik fayllar bo'linmaydi (standart 40)")
    ap.add_argument("--qayta", action="store_true", help="o'zgarmagan fayllarni ham qaytadan bo'lish")
    a = ap.parse_args()
    ishla(a.nishon, a.min_kb, a.qayta)


if __name__ == "__main__":
    main()
