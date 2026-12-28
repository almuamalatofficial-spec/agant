#!/usr/bin/env python3
"""Manbalar grafi: tekshiruv natija papkasidan "hujjat -> band -> manba" grafini quradi.

Ma'lumot manbalari (natija papkasida, bo'lmasa — o'tkazib yuboriladi):
  * 09a_topilmalar_qisqa.md — agentlar topilmalari (ID | Band/joy | Turi | Muammo | Daraja | Manba)
  * 09_5_iqtibos*.md        — iqtiboslar tekshiruvi (№ | Agent#topilma | Iqtibos | Holat | Izoh)
  * 09_aaoifi_nazorat.md    — AAOIFI muvofiqlik matritsasi (№ | Hujjat bandi | Standart va band | ...)

Ishlatish:
    python3 ilova/graf.py korxonalar/05_BRB_bank/02_Hisobotlar/.../SOT          # qisqa statistika
    python3 ilova/graf.py [papka] --json graf.json                              # to'liq JSON

Graf faqat hisobotlardagi matndan mexanik ajratiladi: tugun "manba keltirilgan" degani, manba
to'g'ri degani emas. Holat (TASDIQLANDI / NOTO'G'RI / ...) faqat 09_5 jadvalidan olinadi.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹"
S = f"[{SUP}]*"  # yuqori indeks (36¹² kabi)
APOS = re.compile(r"[‘’ʻʼ`´]")
DASH = "[–—-]"

TURLAR = {
    "hujjat": {"nom": "Hujjat", "rang": "#1f3b4d"},
    "band": {"nom": "Hujjat bandi", "rang": "#8aa5b8"},
    "qonun": {"nom": "O'zR qonunlari va kodekslar", "rang": "#2f6fb5"},
    "mb": {"nom": "Markaziy bank nizomlari", "rang": "#7a4fb0"},
    "aaoifi": {"nom": "AAOIFI standartlari", "rang": "#13906f"},
    "ichki": {"nom": "Bank ichki hujjatlari", "rang": "#d9822b"},
    "qaror": {"nom": "Foydalanuvchi qarorlari", "rang": "#b8961e"},
}

HOLAT_TARTIBI = [  # yomonidan yaxshisiga
    "NOTO'G'RI", "TOPILMADI", "MAZMUNI MOS EMAS", "MANBA BAZADA YO'Q", "ESKIRGAN",
    "TEKSHIRILMADI", "QISMAN", "TASDIQLANDI",
]

KODEKS = {"FK": "Fuqarolik kodeksi", "SK": "Soliq kodeksi", "MK": "Mehnat kodeksi",
          "FPK": "Fuqarolik protsessual kodeksi"}

AGENT_PREFIKS = {
    "00": "tasniflovchi", "01": "shariat-moslashtiruvchi", "02": "huquqiy-tekshiruvchi",
    "03": "shariat-auditor", "04": "terminolog", "05": "tuzilma-tekshiruvchi",
    "05_5": "mijoz-himoyasi", "06_1": "soha-risk", "06_2": "soha-komplayens", "06_3": "soha-audit",
    "06_4": "soha-buxgalteriya", "06_5": "soha-gazna", "06_6": "soha-soliq",
    "06_7": "soha-operatsion", "06_8": "soha-garov-sugurta", "06_9": "soha-prudensial",
    "07": "metodolog", "07_2": "hisob-tekshiruvchi", "07_5": "takror-tozalovchi",
    "08": "ichki-normativ-tekshiruvchi", "08_2": "paket-muvofiqligi", "08_5": "mohiyat-tekshiruvchi",
    "08_7": "xalqaro-ekspert", "09": "aaoifi-nazoratchi", "09_5": "iqtibos-tekshiruvchi",
    "09_7": "orinlilik-nazoratchi", "10": "savol-yiguvchi", "10_5": "kengash-xulosachi",
    "11": "yakuniy-muharrir",
}


def norm(s: str) -> str:
    s = APOS.sub("'", s or "")
    s = s.replace("\u00a0", " ").replace("**", "")
    s = re.sub(r"Banklar va bank faoliyati to'g'risidagi Qonun\s*\(O'RQ-580\)", "O'RQ-580", s)
    s = re.sub(r"Bank qonuni(?:ning)?\s*\(O'RQ-580\)", "O'RQ-580", s)
    s = re.sub(r"Bank qonuni(?:ning)?", "O'RQ-580", s)
    s = re.sub(r"Fuqarolik protsessual kodeksi(?:ning)?", "FPK", s)
    s = re.sub(r"Fuqarolik kodeksi(?:ning)?", "FK", s)
    s = re.sub(r"Soliq kodeksi(?:ning)?", "SK", s)
    s = re.sub(r"Mehnat kodeksi(?:ning)?", "MK", s)
    s = re.sub(r"O'RQ\s*[-–]\s*(\d)", r"O'RQ-\1", s)
    return s


BOSH = re.compile(
    r"(?P<kodeks>\b(?:FPK|FK|SK|MK)\b)"
    r"|(?P<orq>\bO'RQ-(?P<orqn>\d+))"
    r"|(?P<eski>\(?(?P<eskin>\b\d{2,4}-(?:XII|XI|XV|IV|II|III|I|V))\b\)?)"
    rf"|(?P<mb>\b(?P<mbn>\d{{3,4}})(?:-(?P<mbt>\d{{1,2}}))?(?:-son)?\s+[Nn]izom\w*)"
    rf"|(?P<mb2>\b(?P<mb2n>\d{{4}})-(?P<mb2t>\d{{1,2}})(?=\s+\d+{S}(?:{DASH}\d+{S})?-band))"
    r"|(?P<aaoifi>\b(?P<std>SS|FAS|GS|AS)\s?-?(?P<stdn>\d{1,3})\b(?!-))"
    r"|(?P<qaror>\b(?P<qb>[A-Z]{2,5})-Q(?P<qn>\d+))"
)

TOKEN = re.compile(rf"(\d+{S}(?:\s*{DASH}\s*\d+{S})?)(-[A-Za-z']+)?")
AAOIFI_TOKEN = re.compile(
    rf"(\d+(?:/\d+)+(?:\s*{DASH}\s*\d+(?:/\d+)+)?)|(\d+\s?\([a-z]\))|(?<![\d/])(\d{{1,2}})(?![\d/-])")


def _segmentlar(qism: str):
    ml = list(BOSH.finditer(qism))
    for i, m in enumerate(ml):
        oxir = ml[i + 1].start() if i + 1 < len(ml) else len(qism)
        seg = qism[m.end():oxir]
        k = re.search(r"\s\(|:|\.\s|\|", seg)
        if k:
            seg = seg[: k.start()]
        yield m, seg[:160]


def _moddalar(seg: str, sufiks: str):
    natija = []
    bor_sufiks = sufiks in seg
    for t in TOKEN.finditer(seg):
        raqam, suf = t.group(1), (t.group(2) or "")
        oldi = seg[: t.start()]
        if suf:
            if suf.lower().startswith("-" + sufiks):
                natija.append(raqam)
            elif suf.lower().startswith(("-son", "-yil")):
                break
            continue
        if not oldi.strip(" ,") or (bor_sufiks and re.search(r"(,|\bva)\s*$", oldi)):
            natija.append(raqam)
    toza = []
    for r in natija:
        r = re.sub(r"\s+", "", r).replace("-", "–").replace("—", "–")
        if r not in toza:
            toza.append(r)
    return toza[:8]


def manbalar(matn: str):
    """Matndan manbalar ro'yxati: [{kalit, yorliq, tur, guruh, ...}]"""
    natija = {}

    def qosh(kalit, yorliq, tur, guruh, **qo):
        if kalit not in natija:
            natija[kalit] = {"kalit": kalit, "yorliq": yorliq, "tur": tur, "guruh": guruh, **qo}

    matn = norm(matn)
    for qism in re.split(r"[;\n]", matn):
        for m, seg in _segmentlar(qism):
            if m.group("kodeks"):
                kod = m.group("kodeks")
                ml = _moddalar(seg, "modda")
                if not ml:
                    qosh(f"{kod}", KODEKS[kod], "qonun", kod, kodeks=kod)
                for r in ml:
                    qosh(f"{kod} {r}", f"{kod} {r}-modda", "qonun", kod, kodeks=kod, modda=r)
            elif m.group("orq") or m.group("eski"):
                q = f"O'RQ-{m.group('orqn')}" if m.group("orq") else m.group("eskin")
                ml = _moddalar(seg, "modda")
                if not ml:
                    qosh(q, q, "qonun", q, qonun=q)
                for r in ml:
                    qosh(f"{q} {r}", f"{q} {r}-modda", "qonun", q, qonun=q, modda=r)
            elif m.group("mb") or m.group("mb2"):
                n = m.group("mbn") or m.group("mb2n")
                ml = _moddalar(seg, "band")
                if not ml:
                    qosh(f"MB {n}", f"{n}-son Nizom", "mb", f"{n}-son Nizom", nizom=n)
                for r in ml:
                    qosh(f"MB {n} {r}", f"{n}-son Nizom {r}-band", "mb", f"{n}-son Nizom",
                         nizom=n, band=r)
            elif m.group("aaoifi"):
                std, n = m.group("std"), int(m.group("stdn"))
                bands = []
                for t in AAOIFI_TOKEN.finditer(seg):
                    b = (t.group(1) or t.group(2) or t.group(3) or "").replace(" ", "")
                    b = b.replace("-", "–").replace("—", "–")
                    if b and b not in bands:
                        bands.append(b)
                g = f"{std} {n}"
                if not bands:
                    qosh(g, g, "aaoifi", g, standart=std, raqam=n)
                for b in bands[:10]:
                    qosh(f"{g} {b}", f"{g} {b}", "aaoifi", g, standart=std, raqam=n, band=b)
            elif m.group("qaror"):
                qb, n1 = m.group("qb"), int(m.group("qn"))
                raqamlar = [n1]
                r = re.match(rf"\s*{DASH}\s*(?:{qb}-)?Q?(\d+)", seg)
                if r and 0 < int(r.group(1)) - n1 <= 30:
                    raqamlar = list(range(n1, int(r.group(1)) + 1))
                for q2 in re.findall(r"(?:,|\bva)\s*Q(\d+)\b", seg):
                    raqamlar.append(int(q2))
                for q in raqamlar:
                    qosh(f"{qb}-Q{q}", f"{qb}-Q{q}", "qaror", f"{qb} qarorlari", bank_kod=qb)
        for d in ichki_hujjatlar(qism):
            qosh(**d)
    return list(natija.values())


ICHKI_SOZ = (r"(?:[Ss]iyosati|[Tt]artibi|[Nn]izomi|[Yy]o'riqnomasi|[Rr]eglamenti|[Mm]etodikasi|"
             r"Metodika|Ustavi?|[Qq]oidalari|[Dd]asturi)")
ICHKI = re.compile(rf"\b{ICHKI_SOZ}\b")
TOXTA = {"va", "hamda", "bilan", "uchun", "ham", "yoki", "bankning", "bank", "amaldagi",
         "ga", "ning", "esa", "asosan", "bo'yicha"}


def ichki_hujjatlar(qism: str):
    """«Omonatlar siyosati 18-band», «Kreditlash Tartibi, 58-band (reestrda № 150)» kabi."""
    for m in ICHKI.finditer(qism):
        oldi = qism[: m.start()]
        sozlar = []
        for s in reversed(re.findall(r"[^\s,;:()|«»\"]+|[,;:()|«»\"]", oldi)[-4:]):
            if not re.fullmatch(r"[A-Za-zА-Яа-яЎўҚқҒғҲҳ'-]+", s) or s.lower() in TOXTA:
                break
            sozlar.insert(0, s)
            if len(sozlar) == 3:
                break
        soz = m.group(0)
        if not sozlar and not soz.lower().startswith(("ustav", "metodika")):
            continue
        nom = " ".join(sozlar + [soz]).strip()
        nom = nom[0].upper() + nom[1:]
        keyin = qism[m.end(): m.end() + 120]
        band = None
        b = re.match(rf"\s*,?\s*(\d+(?:\.\d+)*{S}(?:\s*{DASH}\s*\d+(?:\.\d+)*{S})?)\s*(?:-band|\s?[a-z]\)|«[a-z]»)", keyin)
        if not b and soz.lower().startswith("metodika"):
            b = re.match(r"\s+(\d+(?:\.\d+)+)", keyin)
        if b:
            band = re.sub(r"\s+", "", b.group(1)).replace("-", "–")
        reestr = None
        r = re.search(r"reestr\w*\s+(?:[Rr]aqami\s+)?(?:№\s?)?(\d+)", qism[m.start(): m.end() + 80])
        if not r:
            r = re.search(r"№\s?(\d+)\s*$", oldi[-12:])
        if r:
            reestr = r.group(1)
        if not band and not reestr:
            continue
        kalit = f"ichki:{nom.lower()}" + (f" {band}" if band else "")
        yorliq = nom + (f" {band}-band" if band else "") + (f" (reestr {reestr})" if reestr and not band else "")
        yield {"kalit": kalit, "yorliq": yorliq, "tur": "ichki", "guruh": nom,
               "hujjat_nomi": nom, "band": band, "reestr": reestr}


BAND_RX = re.compile(
    r"(?:(?P<pref>Metodika|Pasport|Shartnoma|SOT|Ilova)\s+)?"
    r"(?P<b>\d+(?:\.\d+)+|\d+-(?:ilova|shakl|bo'lim))")


def bandlar(matn: str):
    natija = []
    for qism in re.split(r";", norm(matn)):
        pref = None
        for m in BAND_RX.finditer(qism):
            if m.group("pref"):
                pref = m.group("pref")
            b = m.group("b")
            if re.fullmatch(r"\d+\.0", b):
                continue
            nom = f"{pref} {b}" if pref and pref != "SOT" else b
            if nom not in natija:
                natija.append(nom)
    return natija[:8]


def jadvallar(matn: str):
    """Markdown jadvallar: [(sarlavha_ustunlari, qatorlar, oldingi_sarlavha)]"""
    qatorlar = matn.splitlines()
    i, natija, bolim = 0, [], ""
    while i < len(qatorlar):
        q = qatorlar[i]
        if q.startswith("#"):
            bolim = q.lstrip("# ").strip()
        if q.strip().startswith("|") and i + 1 < len(qatorlar) and re.match(r"^\s*\|[\s:|-]+\|\s*$", qatorlar[i + 1]):
            sarl = _yachey(q)
            rows = []
            i += 2
            while i < len(qatorlar) and qatorlar[i].strip().startswith("|"):
                rows.append(_yachey(qatorlar[i]))
                i += 1
            natija.append((sarl, rows, bolim))
            continue
        i += 1
    return natija


def _yachey(q: str):
    q = q.strip()
    if q.startswith("|"):
        q = q[1:]
    if q.endswith("|"):
        q = q[:-1]
    return [c.strip() for c in re.split(r"(?<!\\)\|", q)]


def _ustun(sarl, *nomlar):
    for i, s in enumerate(sarl):
        sl = norm(s).lower()
        if any(n in sl for n in nomlar):
            return i
    return None


def _holat(s: str) -> str:
    u = norm(s).upper()
    for h in HOLAT_TARTIBI:
        if h in u:
            if h == "TASDIQLANDI" and "QISMAN" in u:
                return "TASDIQLANDI (QISMAN)"
            return h
    return u.strip() or "—"


def _holat_daraja(h: str) -> int:
    for i, x in enumerate(HOLAT_TARTIBI):
        if h.startswith(x):
            return i
    if "QISMAN" in h:
        return HOLAT_TARTIBI.index("QISMAN")
    return len(HOLAT_TARTIBI)


def _n(s: str) -> str:
    return APOS.sub("", s.lower()).replace("'", "").replace("_", " ")


@lru_cache(maxsize=1)
def _bilim_indeksi():
    fayllar = []
    for dp, dn, fn in os.walk(ROOT / "bilim"):
        dn[:] = sorted(d for d in dn if not d.startswith((".", "_bolaklar")))
        for f in sorted(fn):
            if f.endswith(".md") and f != "README.md":
                fayllar.append((_n(f), (Path(dp) / f).relative_to(ROOT).as_posix()))
    return fayllar


def _qidir(shart):
    for nom, yol in _bilim_indeksi():
        if shart(nom):
            return yol
    return None


def manba_yoli(d: dict, bank: str | None):
    tur = d["tur"]
    try:
        if tur == "aaoifi":
            std, n = d["standart"], d["raqam"]
            p = ROOT / f"bilim/00-umumiy/aaoifi/{std}/{std}-{n:02d}.pdf.md"
            if p.exists():
                return p.relative_to(ROOT).as_posix()
            return _qidir(lambda s: re.match(rf"{std.lower()}-0*{n}\b", s))
        if tur == "mb":
            n = d["nizom"]
            return (_qidir(lambda s: s.startswith(f"mbb {n} ")) or
                    _qidir(lambda s: re.match(rf"{n}(\s|-son|\.)", s)) or
                    _qidir(lambda s: re.search(rf"(^|\D){n}(\D|$)", s) and "nizom" in s))
        if tur == "qonun":
            if d.get("kodeks"):
                kod = d["kodeks"]
                if kod == "FK":
                    qism = "2" if d.get("modda") and int(re.match(r"\d+", d["modda"]).group()) >= 386 else "1"
                    return (_qidir(lambda s: "fuqarolik kodeks" in s and "protsess" not in s and f"{qism}-qism" in s) or
                            _qidir(lambda s: "fuqarolik kodeks" in s and "protsess" not in s and f" {qism}" in s) or
                            _qidir(lambda s: "fuqarolik kodeks" in s and "protsess" not in s))
                nom = _n(KODEKS[kod])
                return _qidir(lambda s: nom in s)
            q = d.get("qonun", "")
            m = re.match(r"O'RQ-(\d+)", q)
            if m:
                n = m.group(1)
                return _qidir(lambda s: re.search(rf"orq[\s-]*{n}(\D|$)", s))
            m = re.match(r"(\d+)-([IVX]+)", q)
            if m:
                return _qidir(lambda s: re.search(rf"(^|\D){m.group(1)}-{m.group(2).lower()}(\W|$)", s))
        if tur == "qaror":
            if bank:
                p = ROOT / f"korxonalar/{bank}/04_Reestr/FOYDALANUVCHI_QARORLARI.md"
                if p.exists():
                    return p.relative_to(ROOT).as_posix()
            p = ROOT / "bilim/00-umumiy/foydalanuvchi_qarorlari.md"
            return p.relative_to(ROOT).as_posix() if p.exists() else None
        if tur == "ichki" and bank:
            if d["hujjat_nomi"].lower().startswith(("metodika", "sot")):
                return None  # paketning o'z hujjati
            sozlar = [w[:max(4, min(8, len(w) - 2))] for w in _n(d["hujjat_nomi"]).split() if len(w) > 3]
            for papka in ("00_Islamic_documents", "00_Conventional_documents"):
                asos = ROOT / "korxonalar" / bank / papka
                if not asos.is_dir():
                    continue
                for dp, dn, fn in os.walk(asos):
                    dn[:] = sorted(x for x in dn if not x.startswith((".", "_bolaklar")))
                    for f in sorted(fn):
                        if f.endswith(".md") and sozlar and all(w in _n(f) for w in sozlar):
                            return (Path(dp) / f).relative_to(ROOT).as_posix()
            p = ROOT / f"korxonalar/{bank}/04_Reestr/hujjatlar_reestri.md"
            if p.exists():
                return p.relative_to(ROOT).as_posix()
    except Exception:
        return None
    return None


def bank_aniqla(papka: Path):
    try:
        qism = papka.resolve().relative_to(ROOT).parts
    except ValueError:
        return None
    if len(qism) > 1 and qism[0] == "korxonalar":
        return qism[1]
    return None


def agent_ismlari():
    """AGENTLAR.md dan texnik nom -> ism (shartli obraz)."""
    ism = {}
    p = ROOT / "AGENTLAR.md"
    if p.exists():
        for sarl, rows, _ in jadvallar(p.read_text(encoding="utf-8")):
            i_ism, i_tex = _ustun(sarl, "ism"), _ustun(sarl, "texnik")
            if i_ism is None or i_tex is None:
                continue
            for r in rows:
                if len(r) > max(i_ism, i_tex) and r[i_tex].strip("` "):
                    ism[r[i_tex].strip("` ").split()[0].strip("`")] = r[i_ism]
    return ism


def graf_qur(papka: Path) -> dict:
    papka = Path(papka)
    bank = bank_aniqla(papka)
    ismlar = agent_ismlari()
    tugunlar: dict[str, dict] = {}
    qirralar: dict[tuple, dict] = {}
    topilmalar: dict[str, dict] = {}
    manba_fayllari = []

    try:
        hujjat_yoli = papka.resolve().relative_to(ROOT).as_posix()
    except ValueError:
        hujjat_yoli = papka.name
    qisqa_nom = papka.name if papka.name not in ("SOT", "Metodika", "Pasport") else f"{papka.parent.name} / {papka.name}"
    tugunlar["hujjat"] = {"id": "hujjat", "yorliq": qisqa_nom, "tur": "hujjat", "yol": hujjat_yoli}

    def qirra(a, b, topilma=None):
        k = (a, b)
        if k not in qirralar:
            qirralar[k] = {"from": a, "to": b, "topilmalar": []}
        if topilma and topilma not in qirralar[k]["topilmalar"]:
            qirralar[k]["topilmalar"].append(topilma)

    def band_tugun(b):
        tid = f"band:{b}"
        if tid not in tugunlar:
            tugunlar[tid] = {"id": tid, "yorliq": b, "tur": "band", "topilmalar": []}
            qirra("hujjat", tid)
        return tid

    def manba_tugun(d):
        tid = "m:" + d["kalit"]
        if tid not in tugunlar:
            t = {"id": tid, "yorliq": d["yorliq"], "tur": d["tur"], "guruh": d["guruh"],
                 "holat": None, "iqtiboslar": [], "keltirgan": [], "yol": manba_yoli(d, bank)}
            if d.get("reestr"):
                t["reestr"] = d["reestr"]
            tugunlar[tid] = t
        return tid

    def keltirgan(tid, top_id):
        t = topilmalar.get(top_id)
        if t and not any(x["id"] == top_id for x in tugunlar[tid]["keltirgan"]):
            tugunlar[tid]["keltirgan"].append(
                {"id": top_id, "agent": t["agent"], "ism": t.get("ism"), "band": t["band"],
                 "daraja": t.get("daraja"), "turi": t.get("turi"), "muammo": t.get("muammo")})

    def ulash(top, ml):
        btl = [band_tugun(b) for b in top["bandlar"]]
        for b in btl:
            if top["id"] not in tugunlar[b]["topilmalar"]:
                tugunlar[b]["topilmalar"].append(top["id"])
        for d in ml:
            mt = manba_tugun(d)
            keltirgan(mt, top["id"])
            for b in btl or ["hujjat"]:
                qirra(b, mt, top["id"])

    def yach(r, i, n=None):
        if i is None or i >= len(r):
            return ""
        return r[i][:n] if n else r[i]

    # 1) 09a_topilmalar_qisqa.md
    p = papka / "09a_topilmalar_qisqa.md"
    if p.exists():
        manba_fayllari.append(p.name)
        for sarl, rows, bolim in jadvallar(p.read_text(encoding="utf-8")):
            i_id, i_band, i_man = _ustun(sarl, "id"), _ustun(sarl, "band"), _ustun(sarl, "manba")
            if i_id is None or i_band is None or i_man is None:
                continue
            i_tur, i_muam, i_dar = _ustun(sarl, "turi"), _ustun(sarl, "muammo"), _ustun(sarl, "daraja")
            m = re.match(r"(\d{2}(?:_\d)?)\s*[—–-]\s*([^(]+?)\s*\(([^)]+)\)", bolim)
            agent = m.group(3).strip() if m else None
            for r in rows:
                if len(r) <= max(i_id, i_band, i_man):
                    continue
                tid = r[i_id].strip()
                pm = re.match(r"(\d{2}(?:_\d)?)#", tid)
                ag = agent or (AGENT_PREFIKS.get(pm.group(1)) if pm else None) or "?"
                top = {"id": tid, "agent": ag, "ism": ismlar.get(ag), "band": r[i_band],
                       "turi": yach(r, i_tur), "muammo": yach(r, i_muam, 400),
                       "daraja": yach(r, i_dar), "manba": r[i_man], "bandlar": bandlar(r[i_band])}
                topilmalar[tid] = top
                ulash(top, manbalar(r[i_man]))

    # 2) 09_aaoifi_nazorat.md — muvofiqlik matritsasi
    p = papka / "09_aaoifi_nazorat.md"
    if p.exists():
        manba_fayllari.append(p.name)
        k = 0
        for sarl, rows, bolim in jadvallar(p.read_text(encoding="utf-8")):
            i_std = _ustun(sarl, "standart")
            i_band = _ustun(sarl, "hujjat bandi", "band")
            if i_std is None or i_band is None or i_std == i_band:
                continue
            i_no, i_tal, i_hol = _ustun(sarl, "№", "#"), _ustun(sarl, "talab"), _ustun(sarl, "holat")
            for r in rows:
                if len(r) <= max(i_std, i_band):
                    continue
                k += 1
                no = yach(r, i_no) or str(k)
                tid = f"09 matritsa {no}"
                top = {"id": tid, "agent": "aaoifi-nazoratchi", "ism": ismlar.get("aaoifi-nazoratchi"),
                       "band": r[i_band][:160], "turi": "matritsa",
                       "muammo": yach(r, i_tal, 300), "daraja": yach(r, i_hol),
                       "manba": r[i_std], "bandlar": bandlar(r[i_band])}
                topilmalar[tid] = top
                ulash(top, manbalar(r[i_std]))

    # 3) 09_5_iqtibos*.md — holat
    statistika = {}
    iqt = sorted(papka.glob("09_5_iqtibos*.md"))
    if iqt:
        p = iqt[0]
        manba_fayllari.append(p.name)
        for sarl, rows, bolim in jadvallar(p.read_text(encoding="utf-8")):
            i_iq, i_hol = _ustun(sarl, "iqtibos"), _ustun(sarl, "holat")
            if i_iq is None or i_hol is None or i_iq == i_hol:
                continue
            i_ag, i_iz, i_no = _ustun(sarl, "agent"), _ustun(sarl, "izoh"), _ustun(sarl, "№", "#")
            for r in rows:
                if len(r) <= max(i_iq, i_hol):
                    continue
                holat = _holat(r[i_hol])
                statistika[holat] = statistika.get(holat, 0) + 1
                ag = yach(r, i_ag)
                rec = {"no": yach(r, i_no), "agentlar": ag, "iqtibos": r[i_iq][:400],
                       "holat": holat, "izoh": yach(r, i_iz, 400)}
                ids = [f"{a}#{b}" for a, b in re.findall(r"(\d{2}(?:_\d)?)#(\d+)", ag)]
                ids += [f"09 matritsa {mm}" for mm in re.findall(r"09\s+matritsa\s+(\d+)", ag)]
                for d in manbalar(r[i_iq]):
                    mt = manba_tugun(d)
                    t = tugunlar[mt]
                    t["iqtiboslar"].append(rec)
                    if t["holat"] is None or _holat_daraja(holat) < _holat_daraja(t["holat"]):
                        t["holat"] = holat
                    ulandi = False
                    for tid in ids:
                        top = topilmalar.get(tid)
                        if not top:
                            continue
                        keltirgan(mt, tid)
                        for b in top["bandlar"]:
                            qirra(band_tugun(b), mt, tid)
                            ulandi = True
                    if not ulandi and not any(q[1] == mt for q in qirralar):
                        qirra("hujjat", mt)

    turlar_soni = {}
    for t in tugunlar.values():
        turlar_soni[t["tur"]] = turlar_soni.get(t["tur"], 0) + 1
        if t["tur"] not in ("hujjat", "band"):
            t["holat"] = t["holat"] or "09_5 da yo'q"
            t["agentlar"] = sorted({k["agent"] for k in t["keltirgan"]})
    return {
        "papka": hujjat_yoli,
        "bank": bank,
        "manba_fayllari": manba_fayllari,
        "turlar": TURLAR,
        "tugunlar": list(tugunlar.values()),
        "qirralar": list(qirralar.values()),
        "topilmalar": topilmalar,
        "statistika": {"turlar": turlar_soni, "holatlar": statistika,
                       "tugunlar": len(tugunlar), "qirralar": len(qirralar)},
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("papka")
    ap.add_argument("--json", help="to'liq grafni shu faylga yozish")
    a = ap.parse_args()
    g = graf_qur(Path(a.papka))
    if a.json:
        Path(a.json).write_text(json.dumps(g, ensure_ascii=False, indent=1), encoding="utf-8")
    s = g["statistika"]
    print(f"Tugunlar: {s['tugunlar']}, qirralar: {s['qirralar']}")
    print("Turlar:", s["turlar"])
    print("09_5 holatlari:", s["holatlar"])
    print("Manba fayli topilgan tugunlar:",
          sum(1 for t in g["tugunlar"] if t.get("yol") and t["tur"] != "hujjat"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
