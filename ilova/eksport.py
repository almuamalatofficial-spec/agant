#!/usr/bin/env python3
"""Tekshiruv paneli uchun statik ma'lumot yig'adi (o'rnatishsiz artifact sahifa uchun).

    python3 ilova/eksport.py                 # ilova/sayt/ ni yangilaydi
    python3 ilova/eksport.py --limit-mb 60   # yuklab olinadigan fayllar chegarasi

Natija (ilova/sayt/):
  data.json                 — mutaxassislar (agentlar), banklar, arxiv (bank -> paket -> mahsulot -> hujjat),
                              har hujjat bo'yicha bosqichlar holati, yuklab olinadigan fayllar ro'yxati
  graflar/<hujjat_id>.json  — har hujjatning manbalar grafi (ilova/graf.py)
  fayllar/<xesh>.<kengaytma> — yuklab olinadigan yakuniy fayllar nusxasi (Toza .docx, Kalkulyator/model .xlsx, BPMN .pdf)
  islomiy-moliya-grafi.html — o'zi yetarli graf fayli (ilova/graf_html.py chaqiriladi)
  jonli.json                — jonli ish konveyeri (bosqichlar holati, ilova/holat.json bilan)
  jonli_hujjat/<ish_id>.json — har ishning asosiy hujjati matni (bandlar) va topilmalar (ilova/jonli_hujjat.py)

Shaxsiy ma'lumot yozilmaydi: telefon, pasport va e-pochta ko'rinishidagi matn qisqartmalardan olib tashlanadi.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import graf  # noqa: E402
import jonli_hujjat as jh  # noqa: E402

ROOT = graf.ROOT
SAYT = Path(__file__).resolve().parent / "sayt"

HISOBOT_RX = re.compile(r"^(0\d|1[01])[A-Za-z0-9_]*\.md$")
MANBA_PAPKA = re.compile(r"^(00_asl|00_asos|_namuna|arxiv|\.)", re.I)

GURUHLAR = [
    (0, 1.9, "Tasnif va moslashtirish"),
    (2, 5.9, "A to'lqin: asosiy ekspertiza"),
    (6, 6.99, "Soha mutaxassislari"),
    (7, 8.99, "Metodologiya, ichki hujjatlar va paket"),
    (9, 9.99, "B: AAOIFI va iqtiboslar nazorati"),
    (10, 10.99, "Savollar va kengash xulosasi"),
    (11, 99, "II qism: yakuniy tahrir"),
]

AGENT_FAYL = {
    "tasniflovchi": r"^00_tasnif",
    "shariat-moslashtiruvchi": r"^01_(islomiy_versiya|ozgarishlar)",
    "huquqiy-tekshiruvchi": r"^02_huquqiy",
    "shariat-auditor": r"^03_",
    "terminolog": r"^(04_|11b_)",
    "tuzilma-tekshiruvchi": r"^05_tuzilma",
    "mijoz-himoyasi": r"^05_5",
    "soha-risk": r"^06_1",
    "soha-komplayens": r"^06_2",
    "soha-audit": r"^06_3",
    "soha-buxgalteriya": r"^06_4",
    "soha-gazna": r"^06_5",
    "soha-soliq": r"^06_6",
    "soha-operatsion": r"^06_7",
    "soha-garov-sugurta": r"^06_8",
    "soha-prudensial": r"^06_9",
    "metodolog": r"^07_metod",
    "hisob-tekshiruvchi": r"^07_2",
    "takror-tozalovchi": r"^07_(5|takror)",
    "ichki-normativ-tekshiruvchi": r"^08_ichki",
    "paket-muvofiqligi": r"^08_2",
    "mohiyat-tekshiruvchi": r"^08_5",
    "xalqaro-ekspert": r"^08_7",
    "aaoifi-nazoratchi": r"^09_aaoifi",
    "iqtibos-tekshiruvchi": r"^09_5",
    "orinlilik-nazoratchi": r"^09_7",
    "savol-yiguvchi": r"^10_[Ss]avollar",
    "kengash-xulosachi": r"^10_5",
    "yakuniy-muharrir": r"^11_",
}

SHAXSIY = [
    (re.compile(r"\+?998[\s\-()]*\d{2}[\s\-()]*\d{3}[\s\-]*\d{2}[\s\-]*\d{2}"), "[telefon]"),
    (re.compile(r"\b[A-Z]{2}\s?\d{7}\b"), "[pasport]"),
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+"), "[e-pochta]"),
]


def toza_matn(s):
    if not isinstance(s, str):
        return s
    for rx, o in SHAXSIY:
        s = rx.sub(o, s)
    return s


def soz_almashtir(s: str) -> str:
    """U57: «shariat» o'rniga «islomiy moliya» (qo'shimchali shakllar va rasmiy nomlarda ham; texnik nomlar o'zgarmaydi)."""
    kat = lambda c: "I" if c == "S" else "i"
    s = re.sub(r"(?<![\w/-])([Ss])hariat-komplayens", lambda m: kat(m.group(1)) + "slomiy moliya komplayensi", s)
    s = re.sub(r"(?<![\w/-])([Ss])hariatga\s+(mos|muvofiq|zid|nomuvofiq)", lambda m: kat(m.group(1)) + "slomiy moliya talablariga " + m.group(2), s)
    s = re.sub(r"(?<![\w/-])SHARIAT(?![\w-])", "ISLOMIY MOLIYA", s)
    s = re.sub(r"(?<![\w/-])([Ss])hariat(?![-_])", lambda m: kat(m.group(1)) + "slomiy moliya", s)
    s = re.sub(r"(?<![\w-])shariy(?![\w-])", "islomiy moliya", s)
    s = re.sub(r"(?<![\w/-])([Ii])slomiy\s+kengash", lambda m: m.group(1) + "slomiy moliya kengash", s)
    return s


def chiroyli(nom: str) -> str:
    nom = re.sub(r"^\d+_", "", nom)
    nom = re.sub(r"_(\d{4}-\d{2}-\d{2})$", r" (\1)", nom)
    return nom.replace("_", " ").strip()


def hid(rel: str) -> str:
    return "h" + hashlib.md5(rel.encode("utf-8")).hexdigest()[:10]


# ---------------------------------------------------------------- agentlar
def agentlar():
    ismlar, bosqich, vazifa = {}, {}, {}
    p = ROOT / "AGENTLAR.md"
    if p.exists():
        for sarl, rows, _ in graf.jadvallar(p.read_text(encoding="utf-8")):
            i_b, i_i, i_t, i_v = (graf._ustun(sarl, "bosqich"), graf._ustun(sarl, "ism"),
                                  graf._ustun(sarl, "texnik"), graf._ustun(sarl, "vazifa"))
            if i_t is None:
                continue
            for r in rows:
                tex = r[i_t].strip("` ").split()[0].strip("`") if r[i_t].strip("` ") else ""
                if not tex:
                    continue
                ismlar[tex] = r[i_i] if i_i is not None else ""
                bosqich[tex] = r[i_b] if i_b is not None else ""
                vazifa[tex] = r[i_v] if i_v is not None else ""
    natija = []
    for f in sorted((ROOT / ".claude/agents").glob("*.md")):
        matn = f.read_text(encoding="utf-8")
        fm = {}
        m = re.match(r"^---\n(.*?)\n---", matn, re.S)
        if m:
            for q in m.group(1).splitlines():
                if ":" in q:
                    k, v = q.split(":", 1)
                    fm[k.strip()] = v.strip()
        nom = fm.get("name", f.stem)
        b = bosqich.get(nom, "")
        bm = re.match(r"\d+(?:\.\d+)?", b.strip())
        tartib = float(bm.group()) if bm else 99.0
        if not bm:
            dm = re.match(r"(\d+(?:\.\d+)?)-bosqich", fm.get("description", ""))
            if dm:
                tartib = float(dm.group(1))
                b = dm.group(1)
        guruh = next((g for a, z, g in GURUHLAR if a <= tartib <= z), "Boshqa")
        natija.append({
            "nom": nom,
            "ism": ismlar.get(nom, ""),
            "bosqich": b or "—",
            "tartib": tartib,
            "guruh": guruh,
            "vazifa": soz_almashtir(vazifa.get(nom, "")),
            "tavsif": soz_almashtir(fm.get("description", ""))[:420],
            "model": fm.get("model", ""),
        })
    natija.sort(key=lambda a: (a["tartib"], a["nom"]))
    return natija


# ---------------------------------------------------------------- arxiv
def tasnif_kerak_emas(papka: Path, chegara: Path):
    p = papka
    while True:
        t = p / "00_tasnif.md"
        if t.exists():
            kerak_emas = set()
            for sarl, rows, _ in graf.jadvallar(t.read_text(encoding="utf-8")):
                i_a, i_k = graf._ustun(sarl, "agent"), graf._ustun(sarl, "kerak")
                if i_a is None or i_k is None:
                    continue
                for r in rows:
                    if len(r) > max(i_a, i_k) and "emas" in r[i_k].lower():
                        kerak_emas.add(r[i_a].strip("` *"))
            return kerak_emas
        if p == chegara or p == p.parent:
            return set()
        p = p.parent


def bosqich_holati(papka: Path, mahsulot: Path, paket: Path, agent_nomlar):
    fayllar = [f.name for f in papka.iterdir() if f.is_file()]
    word = []
    for w in (papka / "06_Word", mahsulot / "06_Word"):
        if w.is_dir():
            word += [f.name for f in w.iterdir() if f.suffix == ".docx"]
    toza = [f for f in fayllar if f.endswith(".docx") and "Toza" in f]
    kerak_emas = tasnif_kerak_emas(papka, paket)
    holat = {}
    for a in agent_nomlar:
        rx = AGENT_FAYL.get(a)
        bor = bool(rx and any(re.match(rx, f) for f in fayllar))
        if a == "yakuniy-muharrir" and (word or toza):
            bor = True
        if bor:
            holat[a] = "tugadi"
        elif a in kerak_emas:
            holat[a] = "kerak_emas"
        else:
            holat[a] = "kutmoqda"
    hisobotlar = sorted(f for f in fayllar if HISOBOT_RX.match(f))
    return holat, hisobotlar


def yakuniy_fayl(rel: Path):
    n = rel.name
    if any(MANBA_PAPKA.match(q) for q in rel.parts):
        return None
    if rel.suffix == ".docx" and "Toza" in n and "Savol" not in n:
        return "Pasport" if re.search(r"pasport", n, re.I) else "Toza hujjat"
    if rel.suffix == ".xlsx" and re.search(r"kalkulyator|model", n, re.I):
        return "Kalkulyator" if re.search(r"kalkulyator", n, re.I) else "Model"
    if rel.suffix == ".pdf" and (re.search(r"BPMN|BP-|VSD", n) or
                                 any(re.search(r"jarayon_sxema|bpmn", q, re.I) for q in rel.parts)):
        return "BPMN sxema"
    return None


def fayllarni_yigish(papka: Path, istisno):
    natija = []
    for dp, dn, fn in os.walk(papka):
        d = Path(dp)
        dn[:] = sorted(x for x in dn if not MANBA_PAPKA.match(x) and (d / x) not in istisno)
        for f in sorted(fn):
            p = d / f
            tur = yakuniy_fayl(p.relative_to(papka))
            if tur:
                natija.append((p, tur))
    return natija


def hujjat_papkalari(papka: Path):
    natija = []
    for dp, dn, fn in os.walk(papka):
        dn[:] = sorted(x for x in dn if not MANBA_PAPKA.match(x) and x != "06_Word")
        if sum(1 for f in fn if HISOBOT_RX.match(f)) >= 2:
            natija.append(Path(dp))
    return natija


def paket_tuz(pk: Path, agent_nomlar):
    sana = re.search(r"(\d{4}-\d{2}-\d{2})$", pk.name)
    paket = {"nom": pk.name, "chiroyli": chiroyli(pk.name), "sana": sana.group(1) if sana else "",
             "mahsulotlar": [], "umumiy_fayllar": []}
    pastki = sorted(x for x in pk.iterdir() if x.is_dir() and not MANBA_PAPKA.match(x.name))
    mahsulot_dirlar = [d for d in pastki if hujjat_papkalari(d)]
    ildiz_hisobot = sum(1 for f in pk.iterdir() if f.is_file() and HISOBOT_RX.match(f.name)) >= 2
    if ildiz_hisobot:
        mahsulot_dirlar.insert(0, pk)
    for md in mahsulot_dirlar:
        hujjatlar = []
        hdirs = [md] if md == pk else hujjat_papkalari(md)
        tartib = {"SOT": 0, "Metodika": 1, "Pasport": 2}
        hdirs.sort(key=lambda x: (tartib.get(x.name, 5), x.name))
        for hd in hdirs:
            rel = hd.relative_to(ROOT).as_posix()
            holat, hisobotlar = bosqich_holati(hd, md, pk, agent_nomlar)
            if hd == pk:
                nom = paket["chiroyli"]
            elif hd == md:
                nom = chiroyli(md.name)
            else:
                nom = chiroyli(hd.name)
            hujjatlar.append({
                "id": hid(rel), "nom": nom, "yol": rel, "holat": holat, "hisobotlar": hisobotlar,
                "graf_bor": (hd / "09a_topilmalar_qisqa.md").exists() or (hd / "09_aaoifi_nazorat.md").exists()
                or bool(list(hd.glob("09_5_iqtibos*.md"))),
                "_papka": hd,
            })
        if md == pk:
            # paket ildizi: faqat ildizdagi fayllar
            fayllar = [(f, t) for f in sorted(pk.iterdir()) if f.is_file()
                       for t in [yakuniy_fayl(f.relative_to(pk))] if t]
        else:
            fayllar = fayllarni_yigish(md, [])
        paket["mahsulotlar"].append({
            "nom": md.name, "chiroyli": chiroyli(md.name) if md != pk else "Asosiy hujjat",
            "hujjatlar": hujjatlar, "fayllar": fayllar,
        })
    for d in pastki:
        if d not in mahsulot_dirlar:
            paket["umumiy_fayllar"] += fayllarni_yigish(d, [])
    return paket


def arxiv(agent_nomlar):
    banklar = []
    for bank_dir in sorted((ROOT / "korxonalar").iterdir()):
        if not bank_dir.is_dir():
            continue
        hb = bank_dir / "02_Hisobotlar"
        bank = {"nom": bank_dir.name, "chiroyli": chiroyli(bank_dir.name), "paketlar": []}
        if hb.is_dir():
            for pk in sorted(hb.iterdir(), key=lambda x: x.name):
                if not pk.is_dir() or MANBA_PAPKA.match(pk.name):
                    continue
                paket = paket_tuz(pk, agent_nomlar)
                if paket["mahsulotlar"] or paket["umumiy_fayllar"]:
                    bank["paketlar"].append(paket)
        banklar.append(bank)
    return banklar



# ---------------------------------------------------------------- jonli ish (konveyer)
HOLAT_JSON = ROOT / "ilova" / "holat.json"
DARAJALAR = ["KRITIK", "YUQORI", "O'RTA", "PAST"]
# (kalit, sarlavha, [(agent, raqam, fayl_regex)])
KONVEYER = [
    ("0", "Tasnif", [("tasniflovchi", "0", r"^00_tasnif")]),
    ("1", "Islomiy moslashtirish", [("shariat-moslashtiruvchi", "1", r"^01_(islomiy_versiya|ozgarishlar)")]),
    ("A", "A to'lqin: asosiy ekspertiza (parallel)", [
        ("huquqiy-tekshiruvchi", "2", r"^02_huquqiy"), ("shariat-auditor", "3", r"^03_"),
        ("terminolog", "4", r"^04_"), ("tuzilma-tekshiruvchi", "5", r"^05_tuzilma"),
        ("mijoz-himoyasi", "5.5", r"^05_5"),
        ("soha-risk", "6.1", r"^06_1"), ("soha-komplayens", "6.2", r"^06_2"), ("soha-audit", "6.3", r"^06_3"),
        ("soha-buxgalteriya", "6.4", r"^06_4"), ("soha-gazna", "6.5", r"^06_5"), ("soha-soliq", "6.6", r"^06_6"),
        ("soha-operatsion", "6.7", r"^06_7"), ("soha-garov-sugurta", "6.8", r"^06_8"), ("soha-prudensial", "6.9", r"^06_9"),
        ("metodolog", "7", r"^07_metod"), ("hisob-tekshiruvchi", "7.2", r"^07_2"),
        ("ichki-normativ-tekshiruvchi", "8", r"^08_ichki"), ("paket-muvofiqligi", "8.2", r"^08_2"),
        ("mohiyat-tekshiruvchi", "8.5", r"^08_5"), ("xalqaro-ekspert", "8.7", r"^08_7"),
    ]),
    ("09a", "Topilmalarni yig'ish", [("yiguvchi-09a", "9a", r"^09a_topilmalar")]),
    ("B", "B to'lqin: AAOIFI, iqtiboslar, o'rinlilik (parallel)", [
        ("aaoifi-nazoratchi", "9", r"^09_aaoifi"), ("iqtibos-tekshiruvchi", "9.5", r"^09_5"),
        ("orinlilik-nazoratchi", "9.7", r"^09_7")]),
    ("10", "Savollar fayli", [("savol-yiguvchi", "10", r"^10_[Ss]avollar")]),
    ("10.5", "Kengash uchun xulosa", [("kengash-xulosachi", "10.5", r"^10_5")]),
    ("11", "Yakuniy tahrir (Word)", [("yakuniy-muharrir", "11", r"^11_")]),
    ("mahsulot", "Mahsulot hujjatlari", [("mahsulot-hujjatlari", "12", None)]),
    ("zip", "Yakuniy to'plam", [("zip-toplam", "ZIP", None)]),
]
# A to'lqinda doim ko'rsatiladiganlar (qolganlari faqat fayli bo'lsa yoki kerak bo'lsa)
A_ASOSIY = {"huquqiy-tekshiruvchi", "shariat-auditor", "terminolog", "mijoz-himoyasi",
            "hisob-tekshiruvchi", "ichki-normativ-tekshiruvchi", "mohiyat-tekshiruvchi"}
QOSHIMCHA = {
    "yiguvchi-09a": ("Topilmalar jadvali", "barcha xulosalarni ixcham jadvalga yig'ish va ziddiyatlarni ajratish"),
    "mahsulot-hujjatlari": ("Mahsulot hujjatlari", "mahsulot pasporti, kalkulyator va jarayon sxemalari"),
    "zip-toplam": ("Yakuniy to'plam", "barcha yakuniy fayllarni bitta ZIP ga jamlash"),
}


def holat_json():
    try:
        d = json.loads(HOLAT_JSON.read_text(encoding="utf-8"))
        return d if isinstance(d, list) else []
    except Exception:
        return []


def _natija(fayl: Path):
    try:
        matn = fayl.read_text(encoding="utf-8")
    except Exception:
        return None
    baho = None
    m = re.search(r"Umumiy baho[:*\s]*\**\s*(MOS EMAS|SHARTLI MOS|MOS)", matn)
    if m:
        baho = m.group(1)
    dar = {d: 0 for d in DARAJALAR}
    top = []
    for sarl, rows, _ in graf.jadvallar(matn):
        i_d = graf._ustun(sarl, "daraja")
        i_m = graf._ustun(sarl, "muammo") or graf._ustun(sarl, "talab")
        if i_d is None:
            continue
        i_b = graf._ustun(sarl, "band")
        i_id = 0
        for r in rows:
            if len(r) <= i_d:
                continue
            d = r[i_d].strip("* ").upper().replace("’", "'").replace("ʻ", "'")
            d = next((x for x in DARAJALAR if d.startswith(x)), None)
            if not d:
                continue
            dar[d] += 1
            if i_m is not None and len(r) > i_m:
                mt = soz_almashtir(toza_matn(r[i_m].replace("**", "")))
                top.append({"id": r[i_id][:20], "band": (r[i_b][:40] if i_b is not None and len(r) > i_b else ""),
                            "daraja": d, "muammo": mt[:200] + ("…" if len(mt) > 200 else "")})
    top.sort(key=lambda t: DARAJALAR.index(t["daraja"]))
    return {"baho": baho, "darajalar": dar, "jami": sum(dar.values()), "topilmalar": top[:4],
            "fayl": soz_almashtir(fayl.name)}


def jonli_ish(b, p, mh, pk: Path, md: Path, ag_map, holatlar):
    dirs = [h["_papka"] for h in mh["hujjatlar"]]
    fayllar = [(d, f) for d in dirs for f in sorted(x.name for x in d.iterdir() if x.is_file())]
    asosiy_id = next((h["id"] for h in mh["hujjatlar"] if h["graf_bor"]), None)
    rel_md = md.relative_to(ROOT).as_posix()
    rels = {rel_md} | {d.relative_to(ROOT).as_posix() for d in dirs}
    faol = [x for x in holatlar if str(x.get("papka", "")).rstrip("/") in rels]
    kerak_emas = set()
    for d in dirs:
        kerak_emas |= tasnif_kerak_emas(d, pk)
    tasnif_bor = any((q / "00_tasnif.md").exists() for q in set(dirs) | {md, pk})
    yakuniy = [t for _, t in (fayllarni_yigish(md, []) if md != pk else [])]
    word = any((q / "06_Word").is_dir() and any(f.suffix == ".docx" and "Toza" in f.name for f in (q / "06_Word").iterdir())
               for q in set(dirs) | {md})
    zip_bor = any(f.suffix == ".zip" for f in md.rglob("*.zip")) if md != pk else False
    bosqichlar, jami, tugadi = [], 0, 0
    keyingi_bor = False
    for kalit, sarlavha, kartalar in KONVEYER:
        kt = []
        for agent, raqam, rx in kartalar:
            topildi = None
            if rx:
                topildi = next((d / f for d, f in fayllar if re.match(rx, f)), None)
            holat = "tugadi" if topildi else "kutmoqda"
            if agent == "tasniflovchi" and tasnif_bor:
                holat = "tugadi"
            if agent == "yakuniy-muharrir" and word:
                holat = "tugadi"
            if agent == "mahsulot-hujjatlari" and any(t in ("Pasport", "Kalkulyator", "BPMN sxema", "Model") for t in yakuniy):
                holat = "tugadi"
            if agent == "zip-toplam" and zip_bor:
                holat = "tugadi"
            if holat != "tugadi" and agent in kerak_emas:
                holat = "kerak_emas"
            f_ = next((x for x in faol if x.get("mutaxassis") == agent or
                       (not x.get("mutaxassis") and str(x.get("bosqich")) in (raqam, kalit))), None)
            boshlandi, belgi = None, {}
            if f_:
                fh = f_.get("holat") or "ishlayapti"
                if fh == "tugadi":
                    holat = "tugadi"
                    belgi = {"tugagan": f_.get("tugagan") or f_.get("vaqt")}
                elif fh == "xato":
                    holat = "xato"
                    belgi = {"xato_vaqt": f_.get("vaqt"), **({"xato": str(f_["izoh"])[:200]} if f_.get("izoh") else {})}
                else:
                    holat = "ishlayapti"
                boshlandi = f_.get("boshlandi")
            if kalit == "A" and agent not in A_ASOSIY and holat in ("kutmoqda", "kerak_emas"):
                continue
            a = ag_map.get(agent)
            ism, vazifa = (a["ism"], a.get("vazifa") or a.get("tavsif", "")) if a else QOSHIMCHA.get(agent, (agent, ""))
            karta = {"agent": agent, "raqam": raqam, "ism": ism, "vazifa": soz_almashtir(vazifa)[:140], "holat": holat}
            if boshlandi:
                karta["boshlandi"] = boshlandi
            karta.update({k: v for k, v in belgi.items() if v})
            if topildi and topildi.suffix == ".md" and agent not in ("yiguvchi-09a",):
                n = _natija(topildi)
                if n:
                    karta["natija"] = n
            if agent == "mahsulot-hujjatlari" and yakuniy:
                karta["fayllar"] = sorted(set(yakuniy))
            kt.append(karta)
            jami += holat != "kerak_emas"
            tugadi += holat == "tugadi"
        bosqichlar.append({"kalit": kalit, "sarlavha": sarlavha, "kartalar": kt})
    # tasnif fayli bo'lmasa-yu keyingi bosqichlar bajarilgan bo'lsa — "fayl yo'q"
    t0 = bosqichlar[0]["kartalar"][0]
    if t0["holat"] == "kutmoqda" and tugadi:
        t0["holat"] = "fayl_yoq"
        jami -= 1
    asosiy_dir = next((h["_papka"] for h in mh["hujjatlar"] if h["graf_bor"]), dirs[0] if dirs else md)
    return {
        "_jh": (asosiy_dir, md, dirs or [md]),
        "matn": {"v": jh.ish_imzosi(asosiy_dir, md, dirs or [md])},
        "id": hid(rel_md), "nom": mh["chiroyli"] if mh["chiroyli"] != "Asosiy hujjat" else p["chiroyli"],
        "paket": p["chiroyli"], "sana": p["sana"], "bank": b["chiroyli"], "papka": rel_md,
        "hujjatlar": [h["nom"] for h in mh["hujjatlar"]], "hujjat_id": asosiy_id,
        "bosqichlar": bosqichlar, "jami": jami, "tugadi": tugadi,
        "ishlayapti": sum(1 for s in bosqichlar for k in s["kartalar"] if k["holat"] == "ishlayapti"),
    }


def jonli_royxat(banklar, ag):
    """Barcha ishlar (mahsulot papkalari) bo'yicha konveyer holati."""
    holatlar, ag_map = holat_json(), {x["nom"]: x for x in ag}
    jonli = []
    for b in banklar:
        for p in b["paketlar"]:
            pk_dir = ROOT / "korxonalar" / b["nom"] / "02_Hisobotlar" / p["nom"]
            for mh in p["mahsulotlar"]:
                md_dir = pk_dir if mh["chiroyli"] == "Asosiy hujjat" else pk_dir / mh["nom"]
                jonli.append(jonli_ish(b, p, mh, pk_dir, md_dir, ag_map, holatlar))
    return jonli, holatlar


def jonli_hujjat_yoz(chiq: Path, jonli, ag, majburiy: bool = False):
    """jonli_hujjat/<ish_id>.json — hujjat matni bandlarga bo'lingan va topilmalar (o'zgarmagani qayta yozilmaydi)."""
    jd = chiq / "jonli_hujjat"
    jd.mkdir(parents=True, exist_ok=True)
    ism = {x["nom"]: x["ism"] for x in ag}
    ism.update({k: v[0] for k, v in QOSHIMCHA.items()})
    ism["orkestrator"] = "Orkestrator"
    bosqich = {a: raqam for _, _, kt in KONVEYER for a, raqam, _ in kt}
    yozildi, bor = 0, set()
    for i in jonli:
        hd, md, dirs = i.pop("_jh")
        f = jd / f"{i['id']}.json"
        bor.add(f.name)
        if not majburiy and f.exists():
            try:
                if json.loads(f.read_text(encoding="utf-8")).get("v") == i["matn"]["v"]:
                    continue
            except Exception:
                pass
        h = jh.hujjat_tuz(hd, md, dirs, AGENT_FAYL, ism, bosqich,
                          matn_fn=lambda s: soz_almashtir(toza_matn(s)), nom=i["nom"])
        h["id"] = i["id"]
        f.write_text(json.dumps(h, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        yozildi += 1
    for eski in jd.glob("*.json"):
        if eski.name not in bor:
            eski.unlink()
    return yozildi


def jonli_json_yoz(chiq: Path, jonli, holatlar, yaratilgan: str):
    for i in jonli:
        i.pop("_jh", None)
    jonli.sort(key=lambda j: (-j["ishlayapti"], -int(j["sana"].replace("-", "") or 0), j["papka"]))
    (chiq / "jonli.json").write_text(json.dumps({
        "yaratilgan": yaratilgan, "ishlar": jonli,
        "ishlayapti": [dict(x, mutaxassis=x.get("mutaxassis", "")) for x in holatlar
                       if (x.get("holat") or "ishlayapti") == "ishlayapti"],
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def jonli_qayta(chiq: Path = SAYT, majburiy: bool = False):
    """Faqat jonli.json va jonli_hujjat/ ni qayta yaratadi (to'liq eksportsiz; holat.py chaqiradi)."""
    ag = agentlar()
    banklar = arxiv([x["nom"] for x in ag])
    jonli, holatlar = jonli_royxat(banklar, ag)
    n = jonli_hujjat_yoz(chiq, jonli, ag, majburiy)
    jonli_json_yoz(chiq, jonli, holatlar, datetime.now().strftime("%Y-%m-%d %H:%M"))
    return len(jonli), n


# ---------------------------------------------------------------- graf (ixcham)
def graf_ixcham(papka: Path):
    g = graf.graf_qur(papka)
    tug = []
    for t in g["tugunlar"]:
        x = {k: t[k] for k in ("id", "yorliq", "tur") if k in t}
        if t["tur"] not in ("hujjat", "band"):
            x.update({"guruh": t.get("guruh"), "holat": t.get("holat"), "yol": t.get("yol"),
                      "agentlar": t.get("agentlar", []), "reestr": t.get("reestr")})
            x["keltirgan"] = [{"id": k["id"], "agent": k["agent"], "band": toza_matn((k.get("band") or "")[:80]),
                               "daraja": (k.get("daraja") or "")[:30], "turi": (k.get("turi") or "")[:20],
                               "muammo": toza_matn((k.get("muammo") or "")[:220])}
                              for k in t.get("keltirgan", [])[:12]]
            x["iqtiboslar"] = [{"iqtibos": toza_matn(i["iqtibos"][:220]), "holat": i["holat"],
                                "izoh": toza_matn(i["izoh"][:220]), "agentlar": i["agentlar"][:60]}
                               for i in t.get("iqtiboslar", [])[:8]]
        elif t["tur"] == "band":
            x["topilmalar"] = t.get("topilmalar", [])[:30]
        tug.append({k: v for k, v in x.items() if v not in (None, [], "")})
    qir = [[q["from"], q["to"], len(q["topilmalar"])] for q in g["qirralar"]]
    return {"tugunlar": tug, "qirralar": qir, "statistika": g["statistika"],
            "manba_fayllari": g["manba_fayllari"]}


# ---------------------------------------------------------------- yig'ish
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--limit-mb", type=float, default=60.0)
    ap.add_argument("--chiqish", default=str(SAYT))
    a = ap.parse_args()
    chiq = Path(a.chiqish)
    (chiq / "graflar").mkdir(parents=True, exist_ok=True)
    if (chiq / "fayllar").exists():
        shutil.rmtree(chiq / "fayllar")
    (chiq / "fayllar").mkdir(parents=True)
    for eski in (chiq / "graflar").glob("*.json"):
        eski.unlink()

    ag = agentlar()
    nomlar = [x["nom"] for x in ag]
    banklar = arxiv(nomlar)

    paketlar = [(b, p) for b in banklar for p in b["paketlar"]]
    paketlar.sort(key=lambda bp: bp[1]["sana"], reverse=True)  # eng yangisi birinchi
    jami, chegara, otkazildi = 0, a.limit_mb * 1024 * 1024, []
    barcha_graflar = {}
    jonli, holatlar = jonli_royxat(banklar, ag)
    for b, p in paketlar:
        guruhlar = [(mh, "fayllar") for mh in p["mahsulotlar"]] + [(p, "umumiy_fayllar")]
        for obj, kalit in guruhlar:
            royxat = []
            for fp, tur in obj[kalit]:
                hajm = fp.stat().st_size
                if jami + hajm > chegara:
                    otkazildi.append(fp.relative_to(ROOT).as_posix())
                    continue
                xesh = hashlib.md5(fp.relative_to(ROOT).as_posix().encode()).hexdigest()[:12]
                url = f"fayllar/{xesh}{fp.suffix.lower()}"
                shutil.copy2(fp, chiq / url)
                jami += hajm
                royxat.append({"nom": fp.name, "tur": tur, "hajm": hajm, "url": url})
            obj[kalit] = royxat
        for mh in p["mahsulotlar"]:
            for h in mh["hujjatlar"]:
                papka = h.pop("_papka")
                if not h["graf_bor"]:
                    continue
                gi = graf_ixcham(papka)
                gi["id"] = h["id"]
                qism = [p["chiroyli"]] + ([mh["chiroyli"]] if mh["chiroyli"] not in ("Asosiy hujjat",) else [])
                if h["nom"] not in qism:
                    qism.append(h["nom"])
                gi["nom"] = " / ".join(qism)
                gi["bank"] = b["nom"]
                (chiq / "graflar" / f"{h['id']}.json").write_text(
                    json.dumps(gi, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
                h["graf_statistika"] = gi["statistika"]
                barcha_graflar[h["id"]] = gi

    data = {
        "yaratilgan": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "turlar": graf.TURLAR,
        "guruhlar": [g for _, _, g in GURUHLAR],
        "agentlar": ag,
        "banklar": [{"nom": b["nom"], "chiroyli": b["chiroyli"]} for b in banklar],
        "arxiv": banklar,
        "fayllar_hajmi": jami,
        "otkazilgan_fayllar": len(otkazildi),
    }
    jh_soni = jonli_hujjat_yoz(chiq, jonli, ag, majburiy=True)
    jonli_json_yoz(chiq, jonli, holatlar, data["yaratilgan"])
    (chiq / "data.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # o'zi yetarli graf fayli — alohida generator (ilova/graf_html.py) yasaydi
    import subprocess
    subprocess.run([sys.executable, str(Path(__file__).resolve().parent / "graf_html.py"),
                    "-o", str(chiq / "islomiy-moliya-grafi.html")], check=False)

    hujjat_soni = sum(len(mh["hujjatlar"]) for _, p in paketlar for mh in p["mahsulotlar"])
    print(f"Agentlar: {len(ag)}; paketlar: {len(paketlar)}; hujjatlar: {hujjat_soni}; graflar: {len(barcha_graflar)}")
    print(f"Yuklab olinadigan fayllar: {sum(1 for _ in (chiq / 'fayllar').iterdir())} ta, "
          f"{jami / 1e6:.2f} MB; chegaradan o'tib qoldirildi: {len(otkazildi)}")
    print(f"Jonli hujjat matnlari (jonli_hujjat/): {jh_soni} ta")
    print(f"data.json: {(chiq / 'data.json').stat().st_size / 1e3:.0f} KB; "
          f"islomiy-moliya-grafi.html: {(chiq / 'islomiy-moliya-grafi.html').stat().st_size / 1e6:.2f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
