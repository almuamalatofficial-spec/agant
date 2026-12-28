#!/usr/bin/env python3
"""Agent hisobotlaridagi iqtiboslar bilim bazasida BORMI — mexanik tekshiruv (token sarflamaydi).

    python3 scripts/iqtibos_bazada.py [I]/02_*.md [I]/03_*.md ... [I]/09_aaoifi_nazorat.md \\
        --bank 01_Xalq_bank -o [I]/09c_iqtiboslar_avto.md

Iqtiboslarni `iqtiboslarni_ajrat.py` bilan ajratadi va har birini bazadan qidiradi:
  - AAOIFI (SS/FAS/GS/AS 8, band 2/1/1 yoki 23): standart fayli bormi, band shu standartda bormi;
  - qonun/kodeks moddasi: qonun aniqlansa — o'sha faylda modda bormi; qonun ko'rsatilmagan bo'lsa — nomzodlar;
  - O'RQ/PF/PQ/VMQ raqami, MB nizomi (ro'yxat raqami): hujjat bazada bormi;
  - ichki hujjat bandi (Ustav, Siyosat, ...; --bank bilan): bankning shu nomli hujjatida band bormi.

Avto-holat: BAND TOPILDI · BAND TOPILMADI · MANBA BAZADA YO'Q · HUJJAT BOR (band ko'rsatilmagan) ·
QONUN KO'RSATILMAGAN (nomzodlar) · AVTO ANIQLANMADI; iqtibosda sana bo'lsa + SANA MOS / SANA FARQ / SANA TEKSHIRILMADI. Har bir topilgan joy uchun fayl:qator va bo'lak fayli
beriladi — iqtibos-tekshiruvchi faqat o'sha bo'lakni o'qib MAZMUN mosligini tekshiradi.
Mazmunni skript tekshirmaydi: "BAND TOPILDI" — "TASDIQLANDI" degani emas.
"""
import argparse
import re
import sys
from functools import lru_cache
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from iqtiboslarni_ajrat import NAQSH, qatorlar  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
AAOIFI = ROOT / "bilim/00-umumiy/aaoifi"
QONUN = ROOT / "bilim/02-qonunchilik/Obsidian"
QONUN_DIRLAR = [QONUN, ROOT / "bilim/00-umumiy/manba/_drive/O'zbekiston qonunchiligi"]
SUP = str.maketrans("¹²³⁴⁵⁶⁷⁸⁹⁰", "1234567890")
APOS = re.compile(r"[‘’ʻʼ`´]")
KODEKSLAR = [  # (naqsh, fayl nomidagi qism)
    (r"fuqarolik\s+protsessual|\bFPK\b", ["Fuqarolik protsessual"]),
    (r"fuqarolik\s+kodeks|\bFK\b", ["Fuqarolik kodeksi (1-qism)", "Fuqarolik kodeksi (2-qism)"]),
    (r"soliq\s+kodeks|\bSK\b", ["Soliq kodeksi"]),
    (r"mehnat\s+kodeks|\bMK\b", ["Mehnat kodeksi"]),
    (r"ma.muriy\s+javobgarlik|\bMJtK\b", ["Ma'muriy javobgarlik"]),
    (r"konstitutsiya", ["Konstitutsiya"]),
]
ICHKI = ["Ustav", "Siyosat", "Reglament", "Nizom", "Tartib", "Tuzilma", "Yo'riqnoma"]


def rel(p: Path) -> str:
    try:
        return str(p.relative_to(ROOT))
    except ValueError:
        return str(p)


def norm(s: str) -> str:
    return APOS.sub("'", s)


@lru_cache(maxsize=None)
def matn(p: Path):
    return p.read_text(encoding="utf-8", errors="replace").splitlines()


@lru_cache(maxsize=None)
def bolak_jadvali(p: Path):
    """Manba uchun [(boshi, oxiri, bo'lak_fayli)] — bolaklarga_bol.py indeksidan."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from bolaklarga_bol import slug
    ind = p.parent / "_bolaklar" / slug(p.name) / "INDEKS.md"
    if not ind.exists():
        return []
    natija = []
    for q in ind.read_text(encoding="utf-8").splitlines():
        m = re.match(r"\| \[(\d+)\]\(([^)]+)\) \|.*\| (\d+)–(\d+) \| \d+ \|$", q)
        if m:
            natija.append((int(m.group(3)), int(m.group(4)), ind.parent / m.group(2)))
    return natija


def joy(p: Path, qator: int) -> str:
    for a, b, f in bolak_jadvali(p):
        if a <= qator <= b:  # bo'lak faylining o'zi yetarli: uning boshida manba va qatorlar yozilgan
            return f"`{rel(f)}` (q.{qator})"
    return f"`{rel(p)}`:{qator}"


def qidir(p: Path, rx):
    """Birinchi mos qator; bir nechta bo'lsa — mazmunli (uzun) qator afzal: FAS/GS da "8." a'zolar ro'yxatida ham uchraydi."""
    topilgan = [(i, q.strip()) for i, q in enumerate(matn(p), 1)
                if rx.search(q) and not q.lstrip().startswith("|")  # jadval katagi band emas
                and (len(q.strip()) >= 40 or q.lstrip().startswith("#"))]  # qisqa qator — ism/ro'yxat
    if not topilgan:
        return None
    return next((t for t in topilgan if len(t[1]) >= 80), topilgan[0])


def qisqa(s, n=70):
    s = re.sub(r"[#*_`]|\[([^\]]*)\]\([^)]*\)", r"\1", s).strip()
    return s if len(s) <= n else s[: n - 1] + "…"


# ---------- AAOIFI ----------
def aaoifi(k: str):
    m = re.match(r"(SS|FAS|GS|ASIFI|AS)\s*[-№]?\s*(\d+)\W*(.*)", k, re.I)
    if not m:
        return "AVTO ANIQLANMADI", "", ""
    tur, raqam, qoldiq = m.group(1).upper(), int(m.group(2)), m.group(3)
    tur = "AS" if tur == "ASIFI" else tur
    fayl = AAOIFI / tur / f"{tur}-{raqam:02d}.md"
    if not fayl.exists():
        fayl = AAOIFI / tur / f"{tur}-{raqam:02d}.pdf.md"
    if not fayl.exists():
        return "MANBA BAZADA YO'Q", f"`{rel(AAOIFI / tur)}` da {tur}-{raqam:02d} yo'q", ""
    qoldiq = re.sub(r"\(?\b(19|20)\d\d\b\)?", " ", qoldiq)  # "GS 1 (2024)" — tahrir yili, band emas
    band = re.search(r"\d+(?:[/.]\d+)*", qoldiq)
    if not band:
        return "HUJJAT BOR (band ko'rsatilmagan)", f"`{rel(fayl)}`", ""
    b = band.group(0).rstrip(".")
    if "/" in b:
        rx = re.compile(rf"^[\s#*|]*{re.escape(b)}(?![/\d])")
    else:  # FAS/GS paragraf: "23\." yoki "23." yoki "**23**"
        rx = re.compile(rf"^[\s#*|]*{re.escape(b)}(?:\\?\.|\*\*|\s)(?!\d)")
    t = qidir(fayl, rx)
    if t:
        return "BAND TOPILDI", joy(fayl, t[0]), qisqa(t[1])
    return "BAND TOPILMADI", f"`{rel(fayl)}` da {b} yo'q (bo'laklar indeksini ko'r)", ""


# ---------- Qonunlar ----------
@lru_cache(maxsize=None)
def qonun_fayllari():
    return sorted(p for d in QONUN_DIRLAR for p in d.glob("*.md") if p.name != "README.md")


def qonun_top(k: str):
    """Iqtibos matnidan qonun faylini aniqlash: [fayl, ...] yoki None (ko'rsatilmagan)."""
    kn = norm(k)
    for rx, qismlar in KODEKSLAR:
        if re.search(rx, kn, re.I):
            return [p for p in qonun_fayllari() if any(q in norm(p.name) for q in qismlar)]
    m = re.search(r"\b(O'?RQ|PF|PQ|VMQ)\s*-?\s*(\d+)", kn, re.I)
    if m:
        tur = m.group(1).upper().replace("ORQ", "O'RQ")
        sep = " " if tur == "VMQ" else "-"
        return [p for p in qonun_fayllari() if re.search(rf"(^|\s){re.escape(tur)}{sep}{m.group(2)}\b", norm(p.name))]
    m = re.search(r"([\w' ]{4,80}?)\s+to'g'risida(?:gi)?\s+(?:Qonun|qonun)", kn)
    if m:
        sozlar = [s.lower() for s in re.findall(r"\w{4,}", m.group(1)) if s.lower() not in ("respublikasining",)]
        baholar = []
        for p in qonun_fayllari():
            if not p.name.startswith("Qonun"):
                continue
            nom = [w.lower() for w in re.findall(r"\w+", norm(p.name).split(" - ", 1)[-1])]
            b = 0
            for s_ in sozlar:  # aniq so'z — 2, yaqin shakl (Banklar ~ Banki) — 1
                if s_ in nom:
                    b += 2
                elif any(w[:5] == s_[:5] and abs(len(w) - len(s_)) <= 2 for w in nom):
                    b += 1
            if b:
                baholar.append((b, -len(nom), p))
        baholar.sort(reverse=True)
        if baholar and baholar[0][0] >= len(sozlar):
            eng = [x for x in baholar if x[:2] == baholar[0][:2]]
            return [x[2] for x in eng]
        return []  # qonun nomi bor, lekin bazada topilmadi
    return None


def modda_rx(k: str):
    m = re.search(r"(\d+)([¹²³⁴⁵⁶⁷⁸⁹⁰]*)(?:-(\d+))?\s*-?\s*modda", k)
    if not m:
        return None, None
    asos, sup = m.group(1), m.group(2).translate(SUP)
    if sup:
        ust = "".join("¹²³⁴⁵⁶⁷⁸⁹⁰"["1234567890".index(c)] for c in sup)
        alt = rf"{asos}(?:{ust}|-{sup})"
    else:
        alt = rf"{asos}(?![\d¹²³⁴⁵⁶⁷⁸⁹⁰])"
    nom = f"{asos}{m.group(2)}-modda"
    return re.compile(rf"^[\s#*]*{alt}\s*-\s*modda", re.I), nom


def qonun(k: str, kontekst=()):
    rx, nom = modda_rx(k)
    fayllar = qonun_top(k)
    if fayllar is None and rx is not None:  # iqtibosda qonun nomi yo'q — hisobot qatoridan qidirish
        for satr in kontekst:
            f2 = qonun_top(satr)
            if f2:
                for p in f2:
                    t = qidir(p, rx)
                    if t:
                        return "BAND TOPILDI (qonun qator matnidan)", joy(p, t[0]), qisqa(t[1])
    if rx is None:  # faqat hujjat (raqami) keltirilgan
        if fayllar:
            return "HUJJAT BOR (band ko'rsatilmagan)", "; ".join(f"`{rel(p)}`" for p in fayllar), ""
        if fayllar == []:
            return "MANBA BAZADA YO'Q", f"`{rel(QONUN)}` da topilmadi", ""
        return "AVTO ANIQLANMADI", "", ""
    if fayllar == []:
        return "MANBA BAZADA YO'Q", f"`{rel(QONUN)}` da shu qonun topilmadi", ""
    if fayllar:
        for p in fayllar:
            t = qidir(p, rx)
            if t:
                return "BAND TOPILDI", joy(p, t[0]), qisqa(t[1])
        return "BAND TOPILMADI", f"{nom} yo'q: " + "; ".join(f"`{p.name}`" for p in fayllar), ""
    nomzod = []  # qonun ko'rsatilmagan — kodeks va qonunlardan qidirish
    for p in qonun_fayllari():
        if not p.name.startswith(("Kodeks", "Qonun")):
            continue
        t = qidir(p, rx)
        if t:
            nomzod.append(f"{joy(p, t[0])} «{qisqa(t[1], 50)}»")
    if not nomzod:
        return "BAND TOPILMADI", f"{nom} hech bir kodeks/qonunda yo'q", ""
    return "QONUN KO'RSATILMAGAN", f"{len(nomzod)} nomzod: " + "; ".join(nomzod[:3]) + (" …" if len(nomzod) > 3 else ""), ""


def mb_nizom(k: str):
    m = re.search(r"\d{3,4}", k)
    if not m:
        return "AVTO ANIQLANMADI", "", ""
    fayllar = [p for p in qonun_fayllari() if re.match(rf"(MBB|Idoraviy) {m.group(0)}\b", p.name)]
    if fayllar:
        return "HUJJAT BOR (band ko'rsatilmagan)", "; ".join(f"`{rel(p)}`" for p in fayllar), ""
    return "MANBA BAZADA YO'Q", f"ro'yxat raqami {m.group(0)} — `{rel(QONUN)}` da yo'q", ""


# ---------- Sana (rekvizit) tekshiruvi ----------
OYLAR = {"yanvar": 1, "fevral": 2, "mart": 3, "aprel": 4, "may": 5, "iyun": 6, "iyul": 7, "avgust": 8,
         "sentabr": 9, "sentyabr": 9, "oktabr": 10, "oktyabr": 10, "noyabr": 11, "dekabr": 12}
SANA_RX = re.compile(r"(\d{4})-yil\s+(\d{1,2})-([a-z]+)|(\d{1,2})\.(\d{1,2})\.(\d{4})", re.I)


def _sanalar(matn: str):
    natija = set()
    for m in SANA_RX.finditer(norm(matn).lower()):
        if m.group(1):
            oy = OYLAR.get(m.group(3))
            if oy:
                natija.add((int(m.group(1)), oy, int(m.group(2))))
        else:
            natija.add((int(m.group(6)), int(m.group(5)), int(m.group(4))))
    return natija


def sana_tekshir(k: str, natija):
    """Iqtibosda sana bo'lsa, bazadagi hujjat nomi/boshidagi sana bilan solishtiradi (O'RQ-356, 23.10.2013)."""
    holat, joy_, parcha = natija
    sana = _sanalar(k)
    if not sana or not holat.startswith(("HUJJAT BOR", "BAND TOPILDI")):
        return natija
    fayllar = [ROOT / x for x in re.findall(r"`([^`]+\.md)", joy_)]
    raqam = re.search(r"\b(O'?RQ|PF|PQ|VMQ)\s*-?\s*(\d+)", norm(k), re.I)
    if raqam:  # bilim/02-qonunchilik dagi nomida sana bor nusxa (masalan, «... O‘RQ-356 23.10.2013.doc.md»)
        fayllar += [p for p in (ROOT / "bilim/02-qonunchilik").glob(f"*{raqam.group(2)}*.md")]
    bazada = set()
    for p in fayllar:
        try:
            bosh = "\n".join(p.read_text(encoding="utf-8", errors="ignore").splitlines()[:40])
        except OSError:
            continue
        bazada |= _sanalar(p.name + "\n" + bosh)
    if not bazada:
        return holat + " · SANA TEKSHIRILMADI", joy_, parcha
    if sana & bazada:
        return holat + " · SANA MOS", joy_, parcha
    b = sorted(bazada)[0]
    return holat + f" · SANA FARQ (bazada {b[2]:02d}.{b[1]:02d}.{b[0]})", joy_, parcha


# ---------- Ichki hujjatlar ----------
def ichki(k: str, bank):
    if not bank:
        return "AVTO ANIQLANMADI", "--bank berilmagan", ""
    m = re.search(r"(\d+(?:\.\d+)*)\s*-?\s*band", k)
    tur = next((t for t in ICHKI if norm(k).lower().startswith(t.lower()[:5])), None)
    if not (m and tur):
        return "AVTO ANIQLANMADI", "", ""
    b = m.group(1)
    papka = ROOT / "korxonalar" / bank
    fayllar = [p for p in papka.glob("00_*/**/*.md") if tur.lower()[:5] in norm(p.name).lower()
               and "_bolaklar" not in p.parts]
    if not fayllar:
        return "MANBA BAZADA YO'Q", f"`{rel(papka)}` da «{tur}» nomli hujjat yo'q", ""
    rx = re.compile(rf"^[\s#*|]*{re.escape(b)}\\?\.(?!\d)")
    topildi = []
    for p in fayllar:
        t = qidir(p, rx)
        if t:
            topildi.append(f"{joy(p, t[0])} «{qisqa(t[1], 50)}»")
    if topildi:
        holat = "BAND TOPILDI" if len(topildi) == 1 else "BAND TOPILDI (bir nechta hujjatda — qaysi biri?)"
        return holat, "; ".join(topildi[:3]), ""
    return "BAND TOPILMADI", f"{b}-band: " + "; ".join(f"`{p.name}`" for p in fayllar[:3]), ""


TEKSHIRUV = {
    "AAOIFI": lambda k, bank, kon: aaoifi(k),
    "Qonun/kodeks moddasi": lambda k, bank, kon: sana_tekshir(k, qonun(k, kon)),
    "O‘RQ / PF / PQ / VMQ": lambda k, bank, kon: sana_tekshir(k, qonun(k, kon)),
    "MB nizomi (ro'yxat raqami)": lambda k, bank, kon: mb_nizom(k),
    "Ichki hujjat bandi": lambda k, bank, kon: ichki(k, bank),
}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("hisobotlar", nargs="+")
    ap.add_argument("--bank")
    ap.add_argument("-o", "--chiqish")
    a = ap.parse_args()
    guruh = {t: {} for t, _ in NAQSH}
    kontekst = {}
    for f in a.hisobotlar:
        q = Path(f).stem.split("_")
        nom = "_".join(q[:2]) if len(q) > 1 and q[1].isdigit() else (q[0] + "t" if q[1:2] == ["takrorlar"] else q[0])  # 07_takrorlar → 07t
        for raqam, satr in qatorlar(Path(f).read_text(encoding="utf-8")):
            if raqam is None:
                continue
            for tur, rx in NAQSH:
                for m in rx.finditer(satr):
                    k = re.sub(r"\s+", " ", m.group(0)).strip(" ,;.")
                    if len(k) >= 3:
                        guruh[tur].setdefault(k, set()).add(f"{nom}#{raqam}")
                        kontekst.setdefault(k, []).append(satr)
    chiq = ["# Iqtiboslar — bazada mavjudligi (avtomatik)\n",
            "Skript faqat manba va band/modda BORLIGINI tekshiradi. MAZMUN mosligini iqtibos-tekshiruvchi ko'rsatilgan "
            "bo'lakni o'qib tekshiradi. Skript ushlamagan iqtiboslar hisobotlarda qolgan bo'lishi mumkin.\n"]
    stat = {}
    for tur, d in guruh.items():
        if not d:
            continue
        chiq.append(f"\n## {tur} ({len(d)})\n\n| № | Iqtibos | Qayerda | Avto-holat | Joy (fayl:qator → bo'lak) | Manba qatori |"
                    "\n|---|---|---|---|---|---|")
        for i, (k, joylar) in enumerate(d.items(), 1):
            try:
                holat, j, q = TEKSHIRUV[tur](k, a.bank, tuple(kontekst.get(k, ())))
            except Exception as e:  # bitta iqtibos butun ro'yxatni to'xtatmasin
                holat, j, q = "AVTO ANIQLANMADI", f"xato: {e}", ""
            stat[holat.split(" (")[0]] = stat.get(holat.split(" (")[0], 0) + 1
            chiq.append(f"| {i} | {k.replace('|', '/')} | {', '.join(sorted(joylar))} | {holat} | {j.replace('|', '/')} | "
                        f"{q.replace('|', '/')} |")
    chiq.insert(2, "**Statistika:** " + " · ".join(f"{h}: {n}" for h, n in sorted(stat.items())) + "\n")
    natija = "\n".join(chiq) + "\n"
    if a.chiqish:
        Path(a.chiqish).write_text(natija, encoding="utf-8")
        print(f"{sum(stat.values())} ta iqtibos -> {a.chiqish}\n" + " · ".join(f"{h}: {n}" for h, n in sorted(stat.items())))
    else:
        print(natija)


if __name__ == "__main__":
    main()
