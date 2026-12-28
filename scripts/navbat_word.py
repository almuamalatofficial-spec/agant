#!/usr/bin/env python3
"""Bankning o'zgartirish navbatidan (04_Reestr/OZGARTIRISH_NAVBATI.md) bankka beriladigan bitta Word jadval yasaydi.

    python3 scripts/navbat_word.py korxonalar/[BANK] -o "korxonalar/[BANK]/03_Yakuniy/... .docx" [--sana 2026-12-28]

1-qism: bankning amaldagi hujjatlariga takliflar — hujjat egasi bo'linma bo'yicha guruhlangan. Egasi bo'linma
bankning hujjatlar reestridan (04_Reestr/hujjatlar_reestri.jsonl, «bolinma» maydoni) hujjat raqami va sanasi bo'yicha
olinadi; topilmasa — «Egasi aniqlanmadi» guruhi, to'q sariq (F4B084) fon bilan (U44).
2-qism: tayyorlanayotgan islomiy hujjatlar va bankda hali yo'q hujjatlar bo'yicha moslashtirishlar (ma'lumot uchun).
Ichki texnik belgilar (03#2, S5, K19, BRB-Q36) Word matniga tushmaydi (CLAUDE.md 10-qoida); «Asos» ustunida faqat
qaysi islomiy hujjat tekshiruvi sabab bo'lgani yoziladi.
"""
import argparse
import json
import re
from pathlib import Path

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt

QISQA_MANBA = [  # navbatdagi qisqartma → islomiy hujjat nomi
    (r"Risk takliflari", "Islomiy bank faoliyati risk hujjatlari"),
    (r"G[‘'ʻ’]azn\.", "G'aznachilik siyosati"),
    (r"\bTM\b", "Banklararo tovar murobahasi"),
    (r"\bBV\b", "Banklararo vakala"),
    (r"Omon\.", "Omonatlar siyosati"),
    (r"\bTS\b", "Tavakkalchiliklarni boshqarish siyosati"),
    (r"\bQard\b", "Qard joriy hisobvarag'i (korporativ)"),
    (r"\bMurobaha\b", "Murobaha (korporativ)"),
    (r"\bIjara\b", "Ijara (korporativ)"),
    (r"Nomuvofiqlik|Risk-appetit|Stress", "Islomiy bank faoliyati risk hujjatlari"),
]
BOLIM_MANBA = {"C": "Moliyalashtirish siyosati", "D": "Korporativ paket (Qard, Murobaha, Ijara)"}
KOD_RX = re.compile(r"\s*\(?\b(?:\d{2}(?:_\d+)?#\w+|S\d{1,3}|K\d{1,3}|BRB-Q\d+|Q\d{1,3}|Z\d)\b\)?")
HOLAT = {"taklif": "Taklif", "inson qarori": "Bank qarori kerak", "ko'chirish": "Taklif", "havola": "Havola qo'shiladi"}


def apos(s):
    return re.sub("[‘’ʻʼ`´]", "'", s)


def navbat_qatorlari(fayl: Path):
    bolim, natija = "A", []
    for q in fayl.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^## ([A-Z])\.", q)
        if m:
            bolim = m.group(1)
            continue
        if re.match(r"^\| \d+ \|", q):
            h = [x.strip() for x in q.strip().strip("|").split("|")]
            if len(h) >= 6:
                natija.append({"bolim": bolim, "n": h[0], "sana": h[1], "hujjat": h[2], "taklif": h[3],
                               "manba": h[4], "holat": h[5]})
    return natija


def reestr(bank: Path):
    f = bank / "04_Reestr/hujjatlar_reestri.jsonl"
    if not f.exists():
        return []
    return [json.loads(x) for x in f.read_text(encoding="utf-8").splitlines() if x.strip()]


def egasi(hujjat: str, R):
    """Hujjat matnidagi №NNN (va sana) bo'yicha reestrdan egasi bo'linma. (bolinma, rasmiy nom) yoki (None, None)."""
    for m in re.finditer(r"№\s*(\d{1,4})(?:\s*\(reestr\s*(\d+)\))?", hujjat):
        raqam = m.group(1)
        sana = re.search(r"(\d{2}\.\d{2}\.\d{4})", hujjat[m.end(): m.end() + 30])
        mos = [x for x in R if x.get("raqami") == raqam and x.get("holat", "amalda") == "amalda"]
        if sana:
            mos = [x for x in mos if x.get("sana") == sana.group(1)] or mos
        if len(mos) == 1 or (mos and len({x["bolinma"] for x in mos}) == 1):
            b = re.sub(r"\s+(direktori|rahbari|boshlig['ʻ’‘]i)$", "", mos[0]["bolinma"].strip())
            return re.sub("[ʻʼ’`´]", "‘", b), mos[0]["nom_lotin"]
    return None, None


def asos(q):
    nomlar = []
    for rx, nom in QISQA_MANBA:
        if re.search(rx, q["manba"]) and nom not in nomlar:
            nomlar.append(nom)
    if not nomlar and q["bolim"] in BOLIM_MANBA:
        nomlar.append(BOLIM_MANBA[q["bolim"]])
    return "; ".join(nomlar) or "Islomiy hujjatlar tekshiruvi"


def tozala(t: str) -> str:
    t = KOD_RX.sub("", t)
    # navbatdagi qator raqamlariga havola (Word'da raqamlash boshqa) — olib tashlanadi
    t = re.sub(r"\s*\(?\b\d+(?:[–-]\d+)?-qator\w*(?: shu)? (?:qarorga|qatordagi qarorga)? ?bog['‘’ʻ]liq\)?\.?", "", t)
    t = re.sub(r"\s*\(\d+-qatordagi qarorga bog['‘’ʻ]liq\)", "", t)
    t = re.sub(r"\s*\(?\d+-taklif \(yuqorida\)\)?", "", t)
    t = re.sub(r"\bIMKX\b", "Islomiy moliya bo'yicha komplayens xizmati", t)
    t = re.sub(r"\bIMK\b", "Islomiy moliya kengashi", t)
    t = re.sub(r"\s+([,;.)])", r"\1", t)
    t = re.sub(r"\(\s*[,;]?\s*\)", "", t)
    return re.sub(r"\s{2,}", " ", t).strip(" ;,")


def _soya(cell, rang):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), rang)
    tcPr.append(shd)


def jadval(doc, qatorlar, ustunlar, kengliklar, belgila=lambda q: None):
    t = doc.add_table(rows=1, cols=len(ustunlar))
    t.style = "Table Grid"
    for i, u in enumerate(ustunlar):
        c = t.rows[0].cells[i]
        c.text = ""
        r = c.paragraphs[0].add_run(u)
        r.bold = True
        _soya(c, "D9E2F3")
    for q in qatorlar:
        cells = t.add_row().cells
        for i, v in enumerate(q["_qiymat"]):
            cells[i].text = v
        rang = belgila(q)
        if rang:
            for c in cells:
                _soya(c, rang)
    t.autofit = False
    grid = t._tbl.tblGrid
    for i, gc in enumerate(grid.findall(qn("w:gridCol"))):
        gc.set(qn("w:w"), str(int(kengliklar[i] * 567)))
    for row in t.rows:
        for i, w in enumerate(kengliklar):
            row.cells[i].width = Cm(w)
    return t


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("bank")
    ap.add_argument("-o", "--chiqish", required=True)
    ap.add_argument("--sana", default="")
    a = ap.parse_args()
    bank = Path(a.bank)
    Q = navbat_qatorlari(bank / "04_Reestr/OZGARTIRISH_NAVBATI.md")
    R = reestr(bank)

    doc = Document()
    st = doc.styles["Normal"]
    st.font.name, st.font.size = "Times New Roman", Pt(11)
    st.element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
    sec = doc.sections[0]
    sec.orientation = WD_ORIENT.LANDSCAPE
    sec.page_width, sec.page_height = sec.page_height, sec.page_width
    for m in ("left_margin", "right_margin", "top_margin", "bottom_margin"):
        setattr(sec, m, Cm(1.8))

    doc.add_heading("Bankning amaldagi ichki hujjatlariga kiritiladigan o'zgartirishlar bo'yicha takliflar", level=1)
    doc.add_paragraph(
        "Islomiy bank faoliyati hujjatlarini tayyorlash jarayonida bankning amaldagi ichki hujjatlariga tegishli "
        "takliflar aniqlandi. Ular islomiy hujjatlar matniga kiritilmadi. Har bir taklifni hujjat egasi bo'linma "
        "ko'rib chiqadi va hujjatni tasdiqlovchi organga kiritadi." + (f" Holat: {a.sana}." if a.sana else ""))

    def loyihami(q):
        return q["bolim"] == "B" or re.search(r"\(loyiha|bankda yo['’‘ʻ]q", q["hujjat"])
    amaldagi = [q for q in Q if not loyihami(q) and "o'zgartirish yo'q" not in apos(q["holat"]).lower()]
    guruh = {}
    for q in amaldagi:
        b, _ = egasi(q["hujjat"], R)
        q["_egasi"] = b
        guruh.setdefault(b or "Egasi aniqlanmadi", []).append(q)
    tartib = sorted(guruh, key=lambda k: (k == "Egasi aniqlanmadi", k))
    doc.add_heading("1. Bankning amaldagi hujjatlari (hujjat egasi bo'linma bo'yicha)", level=2)
    n = 0
    for b in tartib:
        doc.add_heading(b, level=3)
        for q in guruh[b]:
            n += 1
            holat = HOLAT.get(apos(q["holat"]).lower().split(" (")[0], tozala(q["holat"]).capitalize())
            q["_qiymat"] = [str(n), tozala(q["hujjat"]), tozala(q["taklif"]), asos(q), holat]
        for q in guruh[b]:
            q["_yangi"] = q["_qiymat"][0]
        jadval(doc, guruh[b], ["№", "Hujjat", "Taklif", "Asos (islomiy hujjat)", "Holat"], [1.0, 6.0, 12.0, 4.5, 2.5],
               belgila=lambda q: "F4B084" if not q["_egasi"] else None)
    xarita = {q["n"]: q["_yangi"] for q in amaldagi if q["bolim"] == "A" and "_yangi" in q}
    for t in doc.tables:
        for row in t.rows[1:]:
            c = row.cells[2]
            yangi = re.sub(r"\b(\d+)-qator\b(?!lar)", lambda m: f"{xarita[m.group(1)]}-taklif" if m.group(1) in xarita
                           else m.group(0), c.text)
            if yangi != c.text:
                c.text = yangi
    loyiha = [q for q in Q if loyihami(q)]
    if loyiha:
        doc.add_heading("2. Tayyorlanayotgan islomiy hujjatlar va bankda hali yo'q hujjatlar (ma'lumot uchun)", level=2)
        doc.add_paragraph("Bu takliflar hujjat tayyorlanganda yoki tasdiqlanganda hisobga olinadi.")
        for i, q in enumerate(loyiha, 1):
            q["_qiymat"] = [str(i), tozala(q["hujjat"]), tozala(q["taklif"]), asos(q)]
        jadval(doc, loyiha, ["№", "Hujjat", "Taklif", "Asos (islomiy hujjat)"], [1.0, 7.0, 14.0, 4.0])
    doc.save(a.chiqish)
    aniqlanmadi = len(guruh.get("Egasi aniqlanmadi", []))
    print(f"{a.chiqish}: 1-qism {len(amaldagi)} ta taklif, {len(guruh)} guruh (egasi aniqlanmadi: {aniqlanmadi}); "
          f"2-qism {len(loyiha)} ta")


if __name__ == "__main__":
    main()
