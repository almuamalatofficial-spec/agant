#!/usr/bin/env python3
"""AI mutaxassislar (agentlar) haqida ma'lumot: promptlar, bog'langan manbalar, konveyer.

    python3 ilova/ochiq_eksport.py            # ilova/ochiq/ (ochiq versiya) + ilova/sayt/ (shaxsiy panel)
    python3 ilova/ochiq_eksport.py --tekshir  # faqat ochiq fayllarni maxfiylik bo'yicha tekshirish

Natija:
  ilova/ochiq/agentlar.json   — OCHIQ versiya: bank nomlari, bank papkalari, shaxsiy ma'lumot va
                                foydalanuvchi qarorlari mazmuni olib tashlangan
  ilova/ochiq/jonli.json      — OCHIQ versiya: bosqich holati (fayllar va bank nomisiz)
  ilova/ochiq/jonli_hujjat/   — OCHIQ versiya: hujjat matni va topilmalar (bank nomi, kishi ismi, ichki hujjat
                                raqamlari, «shariat» filtrlangan; manba — ilova/sayt/jonli_hujjat/)
  ilova/ochiq/almashtirishlar.txt — ochiq versiyada nima almashtirilgani (nashr qilinmaydi)
  ilova/sayt/agentlar.json    — shaxsiy panel uchun (bank nomlari almashtirilmaydi)
  ilova/sayt/mutaxassis.js    — ilova/ochiq/mutaxassis.js nusxasi (ikkala sahifa uchun umumiy kod)

Ikkala versiyada ham interfeysda «shariat» so'zi «islomiy moliya» ga almashtiriladi
(texnik agent nomlari va papka nomlarida ham: shariat-auditor -> islomiy-moliya-auditor).
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path

ILOVA = Path(__file__).resolve().parent
sys.path.insert(0, str(ILOVA))
import graf  # noqa: E402
import eksport  # noqa: E402

ROOT = graf.ROOT
AGENTS = ROOT / ".claude" / "agents"
OCHIQ = ILOVA / "ochiq"
SAYT = ILOVA / "sayt"

# ------------------------------------------------------------------ matn almashtirish
def sh(s: str) -> str:
    """«shariat» -> «islomiy moliya» (texnik nomlarda: islomiy-moliya / islomiy_moliya)."""
    if not isinstance(s, str):
        return s
    s = re.sub(r"[Ss]har['’ʼ]?iy", lambda m: "Islomiy" if m.group()[0] == "S" else "islomiy", s)

    def r(m):
        w = m.group(0)
        a, b = s_[m.start() - 1:m.start()], s_[m.end():m.end() + 1]
        sep = "-" if "-" in (a, b) else "_" if "_" in (a, b) else " "
        base = "islomiy" + sep + "moliya"
        if w.isupper():
            return base.upper()
        return base[0].upper() + base[1:] if w[0].isupper() else base
    s_ = s
    return re.sub(r"(?i)shariat", r, s)


BANK_RX = [
    (re.compile(r"\b\d{2}_[A-Za-z]+_bank\b"), "[BANK]"),
    (re.compile(r"(?i)(?<![A-Za-z])xalq(?![A-Za-z])(?:[\s_]*bank(?:i(?:ning|ga|da|dan)?|ning)?(?![A-Za-z]))?"), "[BANK]"),
    # bo'linma nomidagi bank brendi: «BRB Islamic» Islomiy bank departamenti -> Islomiy bank departamenti
    (re.compile(r"«\s*BRB[\s_-]*Islamic\s*»\s*(?=Islomiy)|(?i:\bBRB[\s_-]*Islamic\b\s*(?=Islomiy))"), ""),
    (re.compile(r"«?\s*(?i:\bBRB[\s_-]*Islamic\b)\s*»?"), "[BANK] "),
    (re.compile(r"(?i)(?<![A-Za-z])BRB(?![A-Za-z])(?:[\s_]*bank(?:i(?:ning|ga|da|dan)?|ning)?(?![A-Za-z]))?"), "[BANK]"),
    (re.compile(r"(?<![A-Za-z])BRB(?=(?:da|dan|ga|ning|ni|dagi|niki)(?![A-Za-z]))"), "[BANK]"),
    (re.compile(r"(?i)biznesni\s+rivojlantirish\s+bank[a-z']*"), "[BANK]"),
    (re.compile(r"(?<![A-Za-z])AAB(?![A-Za-z])"), "[BANK]"),
    (re.compile(r"(?i)asia\s+alliance(?:[\s_]*bank(?:i(?:ning|ga|da|dan)?|ning)?(?![A-Za-z]))?"), "[BANK]"),
    (re.compile(r"(?<![A-Za-z])[A-Z][a-z'’]+bank(?![a-z])"), "[BANK]"),  # Aloqabank, Kapitalbank ...
    (re.compile(r"(?i)\b(milliy|davr|poytaxt|garant|anor|ipak yo'li|turon|asaka|hamkor|agro|trast|infin|octo|tenge|universal|qishloq qurilish|sanoatqurilish|mikrokredit)\s*bank\w*"), "[BANK]"),
    (re.compile(r"(?<![A-Za-z])(SQB|NBU|TBC|KDB)(?![A-Za-z])"), "[BANK]"),
    (re.compile(r"(?i)(?<![A-Za-z])fido(?![A-Za-z])"), ""),
    (re.compile(r"Aisha\s+Rakhimova|Rakhimova"), "[muallif]"),
    (re.compile(r"(?<![A-Za-z])Diyorbek(?![A-Za-z])"), "[ism]"),
    (re.compile(r"(?<![A-Za-z])(XB|BRB)-Q?\d+"), "[qaror]"),
    (re.compile(r"\+?998[\s\-()]*\d{2}[\s\-()]*\d{3}[\s\-]*\d{2}[\s\-]*\d{2}"), ""),
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+"), ""),
]
# BANK_RX dan keyin qo'llanadi (ochiq versiya maxfiylik tekshiruvi natijasi)
KEYIN_RX = [
    (re.compile(r"«?دراسات المعايير الشرعية»?"), "«islomiy moliya standartlarini asoslash tadqiqotlari»"),
    (re.compile(r"[\u0600-\u06FF][\u0600-\u06FF\s]*[\u0600-\u06FF]|[\u0600-\u06FF]"), "(arabcha atama)"),
    (re.compile(r"\(masalan, \[BANK\]\S*\s+\d+-son Tartib: Arial 12\)"),
     "(masalan, bankning ichki hujjatlarni rasmiylashtirish tartibida belgilangan shrift)"),
    (re.compile(r"(\[BANK\]\S*)\s+\d+-son\b\s*"), r"\1 "),
    (re.compile(r"\*\*Al Muamalat lug['’]atlari\*\*"), "**Atamalar lug'atlari**"),
    (re.compile(r"Al Muamalat lug(['’])atlari"), r"atamalar lug\1atlari"),
    (re.compile(r"--muallif\s+\"Al Muamalat AI\""), '--muallif "[muallif]"'),
    (re.compile(r"Al\s+Muamalat(\s+AI)?"), "[muallif]"),  # «fiqh al-muamalat» atamasi tegilmaydi
    (re.compile(r"IslFin shartnomalar\b"), "Islomiy moliya shartnomalari"),
    (re.compile(r"(?i)islfin"), "Islomiy moliya"),
    (re.compile(r"bilim/02-qonunchilik/Obsidian/?"), "bilim/02-qonunchilik/"),
]
ALMASHTIRISH_LOG: list[tuple[str, str, str]] = []


def maxfiy(s: str, joy: str = "") -> str:
    """Ochiq versiya uchun: bank nomlari, kontragent, qaror raqami, telefon, e-pochta."""
    if not isinstance(s, str):
        return s
    for rx, o in BANK_RX:
        def f(m, o=o):
            ALMASHTIRISH_LOG.append((joy, m.group(0), o or "(olib tashlandi)"))
            return o
        s = rx.sub(f, s)
    s = re.sub(r"\[BANK\](\s*\[BANK\])+", "[BANK]", s)
    for rx, o in KEYIN_RX:
        def g(m, o=o, rx=rx):
            ALMASHTIRISH_LOG.append((joy, m.group(0), m.expand(o)))
            return m.expand(o)
        s = rx.sub(g, s)
    return re.sub(r"  +", " ", s)


# ------------------------------------------------------------------ manbalar
TURLAR = {
    "aaoifi": {"nom": "AAOIFI standartlari", "rang": "#13906f"},
    "qonun": {"nom": "O'zR qonunlari va kodekslar", "rang": "#2f6fb5"},
    "mb": {"nom": "Markaziy bank nizomlari", "rang": "#7a4fb0"},
    "soha": {"nom": "Soha manbalari", "rang": "#3d8fa8"},
    "termin": {"nom": "Terminologiya", "rang": "#c2410c"},
    "metod": {"nom": "Metodika va nazorat ro'yxatlari", "rang": "#64748b"},
    "ichki": {"nom": "Bank ichki hujjatlari [BANK]", "rang": "#d9822b"},
    "qaror": {"nom": "Foydalanuvchi qarorlari", "rang": "#b8961e"},
}
BANK_PAPKALAR = [d for d in sorted((ROOT / "korxonalar").iterdir()) if d.is_dir()]
YOL_RX = re.compile(r"(?:bilim|korxonalar)/[^\s`,;)\"*»]+")
BANK_ICHKI = re.compile(r"`(0\d_[A-Za-z_]+/|hujjatlar_reestri\.md|ICHKI_HUJJAT_TALABLARI\.md|FOYDALANUVCHI_QARORLARI\.md)`")


def yol_norm(y: str) -> str | None:
    y = y.rstrip(".:'’").replace("…", "...")
    if "..." in y and not re.search(r"\.\.\.[A-Z]", y):
        y = y.split("...")[0]
    y = re.sub(r"\.\.\.\w+$", "", y)
    y = y.replace("/*/manbalar/", "/")
    y = re.sub(r"/\[(?!BANK\])[^\]]*\](\.md|/.*)?$", "/", y)  # [aqd].md, [SS|FAS|..]/_bolaklar/INDEKS.md
    y = re.sub(r"/_bolaklar.*$", "/", y)
    y = y.rstrip("/")
    if re.fullmatch(r"bilim/\d\d-?", y) or y in ("bilim", "korxonalar"):
        return None
    return y


def tugun_kalit(y: str) -> str:
    q = y.split("/")
    if re.search(r"(?i)foydalanuvchi_qarorlari", y) or "mb_talablari" in y:
        return y
    if q[0] == "bilim":
        if len(q) >= 3 and q[1] in ("00-umumiy", "06-soha"):
            return "/".join(q[:3])
        return "/".join(q[:2])
    return "/".join(q[:3])


def tugun_tur(k: str) -> str:
    if re.search(r"(?i)foydalanuvchi_qarorlari", k):
        return "qaror"
    if "mb_talablari" in k:
        return "mb"
    if k.startswith("korxonalar/"):
        return "ichki"
    if "aaoifi" in k:
        return "aaoifi"
    if k.startswith("bilim/02-"):
        return "qonun"
    if k.startswith("bilim/04-"):
        return "termin"
    if k.startswith("bilim/06-soha"):
        return "soha"
    return "metod"


def haqiqiy(y: str) -> list[Path]:
    """[BANK] ni haqiqiy bank papkalariga yoyadi."""
    if "[BANK]" in y:
        return [b / y.split("[BANK]/", 1)[1] if "[BANK]/" in y else b for b in BANK_PAPKALAR]
    return [ROOT / y]


def fayl_soni(p: Path) -> int:
    if p.is_file():
        return 1
    return sum(1 for f in p.rglob("*") if f.is_file() and "_bolaklar" not in f.parts and not f.name.startswith("."))


def birinchi_jumla(p: Path) -> str:
    f = None
    if p.is_dir():
        for n in ("README.md", "INDEKS.md", "ROYXAT.md"):
            if (p / n).exists():
                f = p / n
                break
    elif p.suffix == ".md":
        f = p
    if not f:
        return ""
    try:
        qatorlar = f.read_text(encoding="utf-8", errors="ignore").splitlines()[:60]
    except Exception:
        return ""
    for q in qatorlar:
        q = q.strip()
        if not q or q.startswith(("#", "|", "---", "```", "<")):
            continue
        q = re.sub(r"\*\*|`|(?<!\w)_|_(?!\w)", "", q).lstrip("-• ").strip()
        if q.startswith("Shu agent uchun qo'shimcha manbalar"):
            return "Soha agenti uchun qo'shimcha manbalar papkasi (PDF, DOCX matnlari va ROYXAT.md)."
        if len(q) < 12:
            continue
        return q[:240] + ("…" if len(q) > 240 else "")
    return ""


NOMLAR = {
    "bilim/00-umumiy/aaoifi": "AAOIFI standartlari (SS, FAS, GS, AS)",
    "bilim/09-aaoifi-nazorat": "AAOIFI talqinlari va IMK pozitsiyalari",
    "bilim/02-qonunchilik": "O'zR qonunlari, kodekslar, MB nizomlari",
    "bilim/00-umumiy/hujjat-turlari/mb_talablari.md": "MB talablari: ichki qoidalar va moliyalashtirish siyosati",
    "bilim/06-soha": "Soha manbalari (barcha sohalar)",
    "bilim/06-soha/audit": "Soha: ichki audit", "bilim/06-soha/buxgalteriya": "Soha: buxgalteriya hisobi",
    "bilim/06-soha/gazna": "Soha: g'aznachilik", "bilim/06-soha/komplayens": "Soha: komplayens va AML",
    "bilim/06-soha/mijoz": "Soha: mijoz huquqlari", "bilim/06-soha/operatsion": "Soha: operatsion jarayonlar",
    "bilim/06-soha/risk": "Soha: risk boshqaruvi", "bilim/06-soha/soliq": "Soha: soliq",
    "bilim/06-soha/gazna": "Soha: g'aznachilik", "bilim/06-soha/prudensial": "Soha: prudensial nazorat",
    "bilim/06-soha/xalqaro": "Xalqaro amaliyot (IFSB, IIFM)",
    "bilim/04-terminologiya": "Terminologiya: glossariy va atamalar standarti",
    "bilim/00-umumiy/aqdlar": "Aqdlar bo'yicha nazorat ro'yxatlari",
    "bilim/00-umumiy/hujjat-turlari": "Hujjat turlari va o'rinlilik matritsasi",
    "bilim/01-moslashtirish": "Islomiy moslashtirish namunalari",
    "bilim/03-shariat-audit": "Islomiy moliya audit metodikasi",
    "bilim/05-tuzilma": "Tashkiliy tuzilma va vakolatlar",
    "bilim/07-metodologiya": "Ichki hujjat yozish metodologiyasi",
    "bilim/08-ichki-normativ": "Ichki normativ hujjatlar bazasi",
    "bilim/00-umumiy/foydalanuvchi_qarorlari.md": "Umumiy foydalanuvchi qarorlari",
    "korxonalar/[BANK]": "[BANK] papkasi (umumiy)",
    "korxonalar/[BANK]/00_Conventional_documents": "[BANK] amaldagi ichki hujjatlari",
    "korxonalar/[BANK]/00_Islamic_documents": "[BANK] islomiy moliya hujjatlari",
    "korxonalar/[BANK]/00_IMK_qarorlari": "[BANK] IMK qarorlari",
    "korxonalar/[BANK]/01_Kiruvchi": "[BANK] tekshirishga kelgan hujjatlar",
    "korxonalar/[BANK]/03_Yakuniy": "[BANK] yakuniy hujjatlar",
    "korxonalar/[BANK]/04_Reestr": "[BANK] ichki hujjatlar reestri",
    "korxonalar/[BANK]/04_Reestr/FOYDALANUVCHI_QARORLARI.md": "[BANK] bo'yicha foydalanuvchi qarorlari",
}
SOHA_TAVSIF = "Soha agentlari uchun manbalar: risk, komplayens, audit, buxgalteriya, g'azna, soliq, operatsion, mijoz, xalqaro; har birida lex.uz matnlari va ROYXAT.md."
QAROR_TAVSIF = "Foydalanuvchi (inson) bergan qarorlar jadvali: bir marta javob berilgan savol keyingi hujjatlarda qayta so'ralmaydi."
ICHKI_TAVSIF = {
    "00_Conventional_documents": "Bankning amaldagi ichki hujjatlari: Ustav, nizomlar, siyosatlar, tartiblar.",
    "00_Islamic_documents": "Bankning islomiy moliya hujjatlari: IMK reglamenti, fatvolar, islomiy siyosatlar.",
    "04_Reestr": "Bankning rasmiy ichki hujjatlar reestri va ichki hujjatlarga talablar.",
    "01_Kiruvchi": "Tekshirishga kelgan hujjatlar.",
    "03_Yakuniy": "Tahrirlangan hujjat va yakuniy xulosa.",
    "00_IMK_qarorlari": "Islomiy moliya kengashi (IMK) qarorlari.",
    "": "Har bir bankning o'z papkasi: faqat tekshirilayotgan hujjat tegishli bo'lgan bank hujjatlari ishlatiladi.",
}


# ------------------------------------------------------------------ konveyer (fayllar)
I_RX = re.compile(r"(?:\[I\]|(?<![\w/])I)/([0-9]{2}[0-9A-Za-z_.…*\-]*)")
BARE_RX = re.compile(r"`(\d{2}[a-z]?_[A-Za-z0-9_]+\.(?:md|json|docx|py))`")
ICHKI_ISHLAR = {  # agent bo'lmagan ishlab chiqaruvchilar
    r"^00[b-e]_": "tayyorlov",
    r"^09[ac]_": "yiguvchi-09a",
    r"^10_ziddiyat": "orkestrator",
    r"^12": "orkestrator",
    r"^13_": "yakuniy-muharrir",
}
QOSHIMCHA = {
    "tayyorlov": ("Oldindan tayyorlov (skriptlar)", "reestr solishtirish, bank izohlari, hujjat nomlari"),
    "yiguvchi-09a": ("Topilmalarni yig'ish (9a)", "barcha xulosalarni ixcham jadvalga yig'ish, iqtiboslarni avtomatik tekshirish"),
    "orkestrator": ("Orkestrator", "zanjirni boshqaradi, ziddiyatlarni ustunlik qoidalari bilan hal qiladi"),
}


CHIQISH_STANDART = {  # promptda chiqish fayli nomi yozilmagan agentlar (orkestrator beradigan nom)
    "shariat-moslashtiruvchi": ["01_islomiy_versiya.md", "01_ozgarishlar.md"],
    "soha-risk": ["06_1_risk.md"], "soha-audit": ["06_3_audit.md"], "soha-gazna": ["06_5_gazna.md"],
    "takror-tozalovchi": ["07_takrorlar.md"],
}
TARTIB: dict[str, float] = {}


INKOR_RX = re.compile(r"(?i)o['’]?qima|berilmaydi|o['’]qilmaydi")


def fayl_havolalari(body: str):
    """[(fayl, inkor)] — inkor: «(`[I]/01_ozgarishlar.md`) ... O'QIMA» kabi, o'qish taqiqlangan havola."""
    natija = []
    for qator in body.splitlines():
        for jumla in re.split(r"(?<=[.!?])\s+(?=[A-Z\u0410-\u042f*])", qator):
            for rx in (I_RX, BARE_RX):
                for m in rx.finditer(jumla):
                    n = INKOR_RX.search(jumla, m.end())
                    oraliq = jumla[m.end():n.start()] if n else ""
                    inkor = bool(n) and ")" in oraliq and "(" not in oraliq and len(oraliq) < 60
                    natija.append((m.group(1), inkor))
    return natija


def ishlab_chiqaruvchilar(fayl: str) -> list[str]:
    """'06_*.md' kabi umumiy shablon — shu bosqich raqamidagi barcha agentlar."""
    m = re.match(r"^(\d{2})_?\*", fayl)
    if m:
        n = int(m.group(1))
        return [a for a, t in TARTIB.items() if int(t) == n]
    a = ishlab_chiqaruvchi(fayl)
    return [a] if a else []


def ishlab_chiqaruvchi(fayl: str) -> str | None:
    for a, rx in eksport.AGENT_FAYL.items():
        if re.match(rx, fayl):
            return a
    for rx, a in ICHKI_ISHLAR.items():
        if re.match(rx, fayl):
            return a
    return None


KONVEYER = [
    ("0", "Tasnif", "Hujjat turi, aqdlari va qaysi mutaxassislar kerakligi aniqlanadi.", ["tasniflovchi"]),
    ("1", "Islomiy moslashtirish", "An'anaviy hujjat bo'lsa, islomiy versiyasi tayyorlanadi.", ["shariat-moslashtiruvchi"]),
    ("A", "A to'lqin: asosiy ekspertiza", "Tanlangan mutaxassislar hujjatni parallel, har biri o'z sohasi bo'yicha tekshiradi.",
     ["huquqiy-tekshiruvchi", "shariat-auditor", "terminolog", "tuzilma-tekshiruvchi", "mijoz-himoyasi",
      "soha-risk", "soha-komplayens", "soha-audit", "soha-buxgalteriya", "soha-gazna", "soha-soliq",
      "soha-operatsion", "soha-garov-sugurta", "soha-prudensial", "metodolog", "hisob-tekshiruvchi",
      "takror-tozalovchi", "ichki-normativ-tekshiruvchi", "paket-muvofiqligi", "mohiyat-tekshiruvchi", "xalqaro-ekspert"]),
    ("9a", "Topilmalarni yig'ish", "Barcha xulosalar ixcham jadvalga yig'iladi, takror va ziddiyatlar ajratiladi.", ["yiguvchi-09a"]),
    ("B", "B to'lqin: nazorat", "AAOIFI muvofiqligi, har bir iqtibosning manba matni bilan solishtirilishi va o'rinlilik.",
     ["aaoifi-nazoratchi", "iqtibos-tekshiruvchi", "orinlilik-nazoratchi"]),
    ("10", "Savollar fayli", "Inson hal qiladigan savollar bitta faylga yig'iladi.", ["savol-yiguvchi"]),
    ("10.5", "Kengash uchun xulosa", "Islomiy moliya kengashi (IMK) uchun qisqa xulosa.", ["kengash-xulosachi"]),
    ("11", "Yakuniy tahrir", "Javoblardan keyin tahrirlar Word hujjatga kiritiladi, toza nusxa tayyorlanadi.", ["yakuniy-muharrir"]),
    ("mahsulot", "Mahsulot hujjatlari", "Mahsulot pasporti, kalkulyator va jarayon sxemalari.", ["mahsulot-hujjatlari"]),
]
QOSHIMCHA["zip-toplam"] = ("Yakuniy to'plam", "barcha yakuniy fayllarni bitta ZIP ga jamlash")
QOSHIMCHA["mahsulot-hujjatlari"] = ("Mahsulot hujjatlari", "mahsulot pasporti, kalkulyator va jarayon sxemalari")


# ------------------------------------------------------------------ agentlar
def agentlar_jadvali():
    d = {}
    p = ROOT / "AGENTLAR.md"
    for sarl, rows, _ in graf.jadvallar(p.read_text(encoding="utf-8")):
        i_t = graf._ustun(sarl, "texnik")
        if i_t is None:
            continue
        i_s, i_so = graf._ustun(sarl, "staj"), graf._ustun(sarl, "tajriba")
        for r in rows:
            tex = r[i_t].strip("` ").split()[0].strip("`") if r[i_t].strip("` ") else ""
            if tex:
                d[tex] = {"staj": r[i_s] if i_s is not None else "", "soha": r[i_so] if i_so is not None else ""}
    return d


def yig(ochiq: bool):
    T = (lambda s, joy="": maxfiy(sh(s), joy)) if ochiq else (lambda s, joy="": sh(s))
    asos = {a["nom"]: a for a in eksport.agentlar()}
    TARTIB.update({k: v["tartib"] for k, v in asos.items()})
    N = sh if ochiq else (lambda x: x)
    qoshimcha = agentlar_jadvali()
    manbalar: dict[str, dict] = {}
    agentlar = []
    fayl_qirra = defaultdict(set)  # (ishlab_chiqaruvchi, o'quvchi) -> fayllar
    for f in sorted(AGENTS.glob("*.md")):
        matn = f.read_text(encoding="utf-8")
        m = re.match(r"^---\n(.*?)\n---\n?", matn, re.S)
        fm = {}
        if m:
            for q in m.group(1).splitlines():
                if ":" in q:
                    k, v = q.split(":", 1)
                    fm[k.strip()] = v.strip()
        body = matn[m.end():] if m else matn
        nom = fm.get("name", f.stem)
        a = asos.get(nom, {})
        # manbalar
        yollar = []
        for y in YOL_RX.findall(body):
            n = yol_norm(y)
            if n and n not in yollar:
                yollar.append(n)
        for t in BANK_ICHKI.findall(body):
            n = ("korxonalar/[BANK]/04_Reestr/" + t) if t.endswith(".md") else ("korxonalar/[BANK]/" + t.rstrip("/"))
            if n not in yollar:
                yollar.append(n)
        ag_manba = []
        for y in yollar:
            k = tugun_kalit(y)
            if k not in manbalar:
                manbalar[k] = {"id": k, "agentlar": []}
            if N(nom) not in manbalar[k]["agentlar"]:
                manbalar[k]["agentlar"].append(N(nom))
            pp = haqiqiy(y)
            ag_manba.append({"yol": y, "tugun": k, "mavjud": any(p.exists() for p in pp)})
        # kirish / chiqish fayllari
        fayllar = []
        oqimaydi = []
        for x, inkor in fayl_havolalari(body):
            x = x.rstrip(".,:;)")
            if not x or x.endswith(("…", "_")):
                continue
            if inkor:
                if x not in oqimaydi:
                    oqimaydi.append(x)
            elif x not in fayllar:
                fayllar.append(x)
        chiqish, kirish = [], []
        for x in fayllar:
            ichlar = ishlab_chiqaruvchilar(x)
            (chiqish if ichlar == [nom] else kirish).append(x)
            for ich in ichlar:
                if ich != nom:
                    fayl_qirra[(ich, nom)].add(x)
        for x in CHIQISH_STANDART.get(nom, []):
            if x not in chiqish:
                chiqish.append(x)
        tools = [t.strip() for t in fm.get("tools", "").split(",") if t.strip()]
        joy = f"agent {nom}"
        agentlar.append({
            "nom": N(nom),
            "korinish": sh(nom),
            "ism": a.get("ism", ""),
            "staj": qoshimcha.get(nom, {}).get("staj", ""),
            "soha": T(qoshimcha.get(nom, {}).get("soha", ""), joy),
            "bosqich": a.get("bosqich", ""),
            "tartib": a.get("tartib", 99),
            "guruh": a.get("guruh", ""),
            "vazifa": T(a.get("vazifa", ""), joy),
            "tavsif": T(fm.get("description", ""), joy),
            "asboblar": tools,
            "model": fm.get("model", ""),
            "prompt": T(body.strip(), joy),
            "manbalar": [dict(x, yol=T(x["yol"]), tugun=T(x["tugun"])) for x in ag_manba],
            "kirish": [T(x) for x in kirish],
            "chiqish": [T(x) for x in chiqish],
            "oqimaydi": [T(x) for x in oqimaydi if x not in fayllar],
        })
    agentlar.sort(key=lambda x: (x["tartib"], x["nom"]))
    nomlar = {x["nom"] for x in agentlar}
    # manba tugunlari tavsifi
    royxat = []
    for k, mt in manbalar.items():
        tur = tugun_tur(k)
        pp = haqiqiy(k)
        bor = [p for p in pp if p.exists()]
        x = {"id": T(k), "yol": T(k), "tur": tur, "agentlar": mt["agentlar"], "mavjud": bool(bor)}
        x["turi"] = "fayl" if (bor and bor[0].is_file()) or re.search(r"\.\w{2,4}$", k) else "papka"
        if tur == "qaror":
            x["tavsif"] = QAROR_TAVSIF
        elif tur == "ichki" and ochiq:
            q = k.split("/")
            x["tavsif"] = ICHKI_TAVSIF.get(q[2] if len(q) > 2 else "", ICHKI_TAVSIF[""])
        else:
            x["tavsif"] = T(next((d for d in (birinchi_jumla(p) for p in bor) if d), ""), "manba " + k)
            if not x["tavsif"] and tur == "ichki":
                q = k.split("/")
                x["tavsif"] = ICHKI_TAVSIF.get(q[2] if len(q) > 2 else "", "")
            x["fayllar_soni"] = sum(fayl_soni(p) for p in bor)
            if tur == "ichki" and not ochiq:
                x["banklar"] = {p.relative_to(ROOT / "korxonalar").parts[0]: fayl_soni(p) for p in bor}
        x["nom"] = T(NOMLAR.get(k) or k.replace("korxonalar/[BANK]", "[BANK]").replace("bilim/", ""))
        if k == "bilim/06-soha" and not x["tavsif"]:
            x["tavsif"] = SOHA_TAVSIF
        royxat.append(x)
    tartib = list(TURLAR)
    royxat.sort(key=lambda x: (tartib.index(x["tur"]), x["id"]))
    # konveyer qirralari
    qirralar = [{"dan": N(a), "ga": N(b), "fayllar": sorted(T(f) for f in fs)}
                for (a, b), fs in sorted(fayl_qirra.items())]
    qosh = {k: {"ism": v[0], "vazifa": v[1]} for k, v in QOSHIMCHA.items()}
    konveyer = [{"kalit": k, "sarlavha": s, "tavsif": t, "agentlar": [N(x) for x in ag if N(x) in nomlar or x in qosh]}
                for k, s, t, ag in KONVEYER]
    # umumiy qoidalar
    cl = (ROOT / "CLAUDE.md").read_text(encoding="utf-8")
    i = cl.find("## Barcha agentlar uchun umumiy qoidalar")
    qoidalar = T(cl[i:] if i >= 0 else cl, "CLAUDE.md")
    return {
        "yaratilgan": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "turlar": TURLAR,
        "konveyer": konveyer,
        "qoshimcha": qosh,
        "agentlar": agentlar,
        "manbalar": royxat,
        "qirralar": qirralar,
        "qoidalar": qoidalar,
    }


# ------------------------------------------------------------------ jonli (ochiq)
def jonli_ochiq(ag_nomlar):
    p = SAYT / "jonli.json"
    if not p.exists():
        return {"ishlar": []}
    j = json.loads(p.read_text(encoding="utf-8"))

    def toza_nom(s):
        s = maxfiy(sh(s or ""), "jonli")
        s = re.sub(r"\s*\(\d{4}-\d{2}-\d{2}\)", "", s)
        s = s.replace("[BANK]", "").replace("[qaror]", "")
        return re.sub(r"\s+", " ", s).strip(" -—")

    ishlar = []
    for n_, i in enumerate(j.get("ishlar", []), 1):
        paket, nom = toza_nom(i.get("paket")), toza_nom(i.get("nom"))
        bosq = []
        for b in i.get("bosqichlar", []):
            kt = [{"agent": sh(k["agent"]), "raqam": k.get("raqam", ""), "holat": k.get("holat", "kutmoqda"),
                   **{x: k[x] for x in ("boshlandi", "tugagan", "xato_vaqt") if k.get(x)}}
                  for k in b.get("kartalar", [])]
            bosq.append({"kalit": b["kalit"], "sarlavha": sh(b["sarlavha"]), "kartalar": kt})
        ishlar.append({
            "id": ochiq_id(i["id"]), "nom": paket if nom == paket or not nom else f"{paket} — {nom}",
            **({"matn": {"v": i["matn"].get("v", "")}} if i.get("matn") else {}),
            "hujjatlar": [toza_nom(h) for h in i.get("hujjatlar", []) if toza_nom(h) and toza_nom(h) not in (paket, nom)],
            "sana": i.get("sana", ""), "jami": i.get("jami", 0), "tugadi": i.get("tugadi", 0),
            "ishlayapti": i.get("ishlayapti", 0), "bosqichlar": bosq,
        })
    return {"yaratilgan": j.get("yaratilgan", ""), "ishlar": ishlar}


# ------------------------------------------------------------------ jonli hujjat (ochiq): matn va topilmalar
def _reestr_raqamlari():
    """Banklarning ichki hujjatlar reestridagi raqamlar (ochiq matnda ichki hujjat raqami ko'rsatilmaydi)."""
    r = set()
    for f in sorted((ROOT / "korxonalar").glob("*/04_Reestr/hujjatlar_reestri.md")):
        for sarl, rows, _ in graf.jadvallar(f.read_text(encoding="utf-8", errors="ignore")):
            i = graf._ustun(sarl, "raqam")
            if i is None:
                continue
            for q in rows:
                if len(q) > i and re.fullmatch(r"\d{1,4}(?:/\d+)?", q[i].strip()):
                    r.add(q[i].strip())
    return r


ICHKI_TUR = r"(?:[Tt]artib|[Nn]izom|[Ss]iyosat|[Yy]o['’ʻ‘]riqnoma|[Rr]eglament|[Qq]oida|[Bb]uyruq|[Qq]o['’ʻ‘]llanma|[Mm]etodika|[Pp]rotokol|[Ss]tandart)\w*"
ISM_RX = re.compile(  # Familiya I.O. / I.O. Familiya / F.I.Sh. to'liq (o'zbekcha familiya qo'shimchalari)
    r"(?<![\w\[])(?:[A-Z][a-z'’ʻ]+(?:ov|ova|yev|yeva|ev|eva|iy|aya|in|ina)\s+[A-Z]\.\s?[A-Z]\.?"
    r"|[A-Z]\.\s?[A-Z]\.\s?[A-Z][a-z'’ʻ]+(?:ov|ova|yev|yeva|ev|eva)"
    r"|[A-Z][a-z'’ʻ]+(?:ov|ova|yev|yeva)\s+[A-Z][a-z'’ʻ]+\s+[A-Z][a-z'’ʻ]+(?:ovich|evich|ovna|evna|o['’ʻ‘]g['’ʻ‘]li|qizi))(?![\w])")


def hujjat_maxfiy_qoidalari():
    raq = sorted(_reestr_raqamlari(), key=len, reverse=True)
    if not raq:
        return []
    R = "(?:" + "|".join(re.escape(x) for x in raq) + ")"
    R2 = "(?:" + "|".join(re.escape(x) for x in raq if len(x) >= 2) + ")"
    return [
        (re.compile(rf"\s*\((?:[Rr]aqami?|№)\s*{R}\)"), ""),                          # (Raqami 151), (№115)
        (re.compile(rf"\s*\({R}-son\)"), ""),                                           # (203-son)
        (re.compile(rf"([Ss]iyosati|[Tt]artibi|[Nn]izomi|qoidalari|[Mm]etodikasi)\s*\({R2}\)"), r"\1"),  # Kredit siyosati (131)
        (re.compile(rf"(?<![Nn]avbat )№\s?{R}(?![\d/–—-])\s*(?:-son\w*\s*)?"), ""),        # №150 Tartib, №205
        (re.compile(rf"(?<![\w.-]){R}-son(?:li)?\s+(?={ICHKI_TUR})"), ""),               # 203-son Tartib
        (re.compile(rf"[Rr]aqami\s+{R}(?![\d/])"), "raqami ko'rsatilmagan"),
        (re.compile(r"([Rr]eestr)(?:da|ning)?\s*,?\s*№\s?\d+(?:\s*,\s*№\s?\d+)*"), r"\1"),  # reestr №64 (qator)
        (re.compile(r"\bTZ\s*№\s?\d+"), "TZ"),                                          # TZ №671
    ]


_HM: list | None = None


def hujjat_maxfiy(s: str, agent_ismlari=frozenset(), joy: str = "jonli_hujjat") -> str:
    """Hujjat matni va topilmalar uchun: maxfiy(sh()) + ichki hujjat raqamlari + kishi ismlari."""
    global _HM
    if not isinstance(s, str) or not s:
        return s
    if _HM is None:
        _HM = hujjat_maxfiy_qoidalari()
    s = maxfiy(sh(s), joy)
    for rx, o in _HM:
        def f(m, o=o):
            y = m.expand(o)
            ALMASHTIRISH_LOG.append((joy, m.group(0), y or "(olib tashlandi)"))
            return y
        s = rx.sub(f, s)

    def ism(m):
        if m.group(0) in agent_ismlari:
            return m.group(0)
        ALMASHTIRISH_LOG.append((joy, m.group(0), "[ism]"))
        return "[ism]"
    s = ISM_RX.sub(ism, s)
    s = s.replace("[BANK] [BANK]", "[BANK]")
    s = re.sub(r",\s*\)", ")", s)
    s = re.sub(r"(^|[(\[])\s*[,;]\s*", r"\1", s)
    return re.sub(r"(?<=\S)  +", " ", s)


MATN_KALIT = {"p", "muammo", "manba", "tavsiya", "ochir", "kirit", "asos", "joy", "nom", "papka"}


def jonli_hujjat_ochiq(d: dict, oid: str, agent_ismlari) -> dict:
    T = lambda s: hujjat_maxfiy(s, agent_ismlari)  # noqa: E731

    def yur(x):
        if isinstance(x, str):
            return T(x)
        if isinstance(x, list):
            return [yur(y) for y in x]
        return x
    bandlar = [{**b, "p": yur(b["p"])} for b in d.get("bandlar", [])]
    top = []
    for t in d.get("topilmalar", []):
        x = {k: (yur(v) if k in MATN_KALIT else v) for k, v in t.items()}
        x["agent"] = sh(t.get("agent", ""))
        x["fayl"] = T(t.get("fayl", ""))
        top.append(x)
    return {"id": oid, "v": d.get("v", ""), "nom": T(d.get("nom", "")),
            "manba": {"nom": T(d.get("manba", {}).get("nom", "")), "tur": d.get("manba", {}).get("tur", ""),
                      "papka": T(d.get("manba", {}).get("papka", ""))},
            "bandlar": bandlar, "topilmalar": top, "bogsiz": d.get("bogsiz", 0),
            "fayllar": [T(f) for f in d.get("fayllar", [])]}


def ochiq_id(sayt_id: str) -> str:
    import hashlib
    return "o" + hashlib.md5(("ochiq:" + sayt_id).encode()).hexdigest()[:10]


def jonli_hujjat_ochiq_yoz(j: dict, majburiy: bool = False) -> int:
    """ilova/sayt/jonli_hujjat/<id>.json -> ilova/ochiq/jonli_hujjat/<ochiq_id>.json (filtrlangan)."""
    jd, od = SAYT / "jonli_hujjat", OCHIQ / "jonli_hujjat"
    od.mkdir(parents=True, exist_ok=True)
    try:
        ag = json.loads((OCHIQ / "agentlar.json").read_text(encoding="utf-8"))["agentlar"]
        ismlar = frozenset(a["ism"] for a in ag if a.get("ism"))
    except Exception:
        ismlar = frozenset(a["ism"] for a in eksport.agentlar() if a.get("ism"))
    yozildi, bor = 0, set()
    for i in j.get("ishlar", []):
        oid = ochiq_id(i["id"])
        src, dst = jd / f"{i['id']}.json", od / f"{oid}.json"
        if not src.exists():
            continue
        bor.add(dst.name)
        v = (i.get("matn") or {}).get("v", "")
        if not majburiy and dst.exists():
            try:
                if json.loads(dst.read_text(encoding="utf-8")).get("v") == v:
                    continue
            except Exception:
                pass
        d = jonli_hujjat_ochiq(json.loads(src.read_text(encoding="utf-8")), oid, ismlar)
        dst.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        yozildi += 1
    for eski in od.glob("*.json"):
        if eski.name not in bor:
            eski.unlink()
    return yozildi


def jonli_ochiq_yoz(majburiy: bool = False):
    """ochiq/jonli.json va ochiq/jonli_hujjat/ (holat.py ham chaqiradi)."""
    jl = jonli_ochiq(None)
    (OCHIQ / "jonli.json").write_text(json.dumps(jl, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    p = SAYT / "jonli.json"
    n = jonli_hujjat_ochiq_yoz(json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}, majburiy)
    return jl, n


# ------------------------------------------------------------------ tekshiruv
TAQIQ = re.compile(r"(?i)xalq(?!aro)|brb|biznesni rivojlantirish|aab|asia alliance|@|\+998|shariat"
                   r"|[\u0600-\u06FF]|(?-i:Al\s+Muamalat)|islfin|\[BANK\]\S*\s+\d+-son|02-qonunchilik/Obsidian")


def tekshir(papka: Path) -> list[str]:
    xato = []
    fayllar = sorted(papka.iterdir())
    for ich in ("md", "jonli_hujjat"):
        if (papka / ich).is_dir():
            fayllar += sorted((papka / ich).iterdir())
    for f in fayllar:
        if f.suffix not in (".json", ".js", ".html", ".css", ".md"):
            continue
        if not f.is_file():
            continue
        for n, q in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            for m in TAQIQ.finditer(q):
                w = m.group(0)
                if w == "@" and f.suffix == ".css" and re.match(r"@(media|keyframes|font-face|supports)", q[m.start():]):
                    continue
                if w == "@" and "fonts.googleapis.com/css2?family=" in q and re.match(r"@[\d;]+&", q[m.start():]):
                    continue
                xato.append(f"{f.relative_to(papka)}:{n}: «{q[max(0, m.start() - 30):m.end() + 30]}»")
    return xato


def shubhali(papka: Path) -> list[str]:
    """Taqiqlanmagan, lekin qo'lda ko'rib chiqilishi kerak bo'lgan joylar (jonli_hujjat): kishi ismiga
    o'xshash so'zlar, «№ raqam», «-son» bilan ichki hujjat, bank brendiga o'xshash lotin so'zlar."""
    rx = [
        ("ism", re.compile(r"\b[A-Z][a-z'’ʻ]{2,}\s+[A-Z][a-z'’ʻ]{2,}(?:ov|ova|yev|yeva)\b"
                           r"|\b[A-Z][a-z'’ʻ]{2,}(?:evich|ovich|ovna|evna)\b|\b[A-Z]\.\s?[A-Z]\.\s?[A-Z][a-z]{3,}")),
        ("raqam", re.compile(r"№\s?\d+")),
        ("ichki hujjat raqami", re.compile(rf"\b\d{{1,3}}-son(?:li)?\s+{ICHKI_TUR}")),
        ("brend", re.compile(r"\b[A-Z][a-z]+bank\b|\b[A-Z]{2,6}[\s-]+(?:Islamic|Bank)\b|\bBank\s+[A-Z]{2,6}\b")),
    ]
    try:
        ag = json.loads((papka / "agentlar.json").read_text(encoding="utf-8"))["agentlar"]
        ismlar = {a.get("ism") or "" for a in ag} | {w for a in ag for w in (a.get("ism") or "").split()}
    except Exception:
        ismlar = set()
    topildi: dict[tuple, int] = defaultdict(int)
    for f in sorted((papka / "jonli_hujjat").glob("*.json")) if (papka / "jonli_hujjat").is_dir() else []:
        matn = f.read_text(encoding="utf-8")
        for tur, r in rx:
            for m in r.finditer(matn):
                w = m.group(0)
                if tur == "ism" and w in ismlar:
                    continue
                topildi[(tur, w)] += 1
    return [f"{t}: «{w}» — {n} marta" for (t, w), n in sorted(topildi.items(), key=lambda x: (x[0][0], -x[1]))]


MUT_IZOH_OCHIQ = "   Ochiq sahifa uchun kod. Ma'lumot: agentlar.json"
MUT_IZOH_SAYT = "   Ochiq versiya (ilova/ochiq) va shaxsiy panel (ilova/sayt) uchun umumiy kod. Ma'lumot: agentlar.json"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--tekshir", action="store_true")
    ap.add_argument("--shubhali", action="store_true", help="jonli_hujjat da qo'lda ko'riladigan joylar ro'yxati")
    a = ap.parse_args()
    if a.tekshir or a.shubhali:
        x = tekshir(OCHIQ)
        print("\n".join(x) if x else "Ochiq fayllarda taqiqlangan so'z topilmadi.")
        if a.shubhali:
            sh_ = shubhali(OCHIQ)
            print(f"Shubhali (taqiqlanmagan, qo'lda ko'ring): {len(sh_)} ta" + ("\n  " + "\n  ".join(sh_) if sh_ else ""))
        return 1 if x else 0
    OCHIQ.mkdir(exist_ok=True)
    mj = OCHIQ / "mutaxassis.js"
    if mj.exists():
        q = mj.read_text(encoding="utf-8").split("\n")
        if len(q) > 1 and q[1] != MUT_IZOH_OCHIQ:
            q[1] = MUT_IZOH_OCHIQ
            mj.write_text("\n".join(q), encoding="utf-8")
    shaxsiy = yig(ochiq=False)
    (SAYT / "agentlar.json").write_text(json.dumps(shaxsiy, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    ALMASHTIRISH_LOG.clear()
    ochiq = yig(ochiq=True)
    (OCHIQ / "agentlar.json").write_text(json.dumps(ochiq, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    jl, jh_soni = jonli_ochiq_yoz(majburiy=True)
    if (OCHIQ / "mutaxassis.js").exists():
        # ochiq nusxa 2-qatori «Ochiq sahifa uchun kod»; shaxsiy panel nusxasida asl izoh qoladi
        q = (OCHIQ / "mutaxassis.js").read_text(encoding="utf-8").split("\n")
        if len(q) > 1:
            q[1] = MUT_IZOH_SAYT
        (SAYT / "mutaxassis.js").write_text("\n".join(q), encoding="utf-8")
    for n in ("fayllar.js", "fayllar.css", "jonli_hujjat.js", "jonli_hujjat.css", "ofis.js", "ofis.css", "vendor/three.min.js"):  # umumiy kod ikkala saytda bir xil
        if (OCHIQ / n).exists():
            shutil.copy2(OCHIQ / n, SAYT / n)
    log = defaultdict(int)
    for joy, eski, yangi in ALMASHTIRISH_LOG:
        log[(joy, eski, yangi)] += 1
    (OCHIQ.parent / "ochiq_almashtirishlar.txt").write_text(
        "\n".join(f"{j}\t«{e}» -> {y}\t{n} marta" for (j, e, y), n in sorted(log.items())) + "\n", encoding="utf-8")
    print(f"Agentlar: {len(ochiq['agentlar'])}; manba tugunlari: {len(ochiq['manbalar'])}; "
          f"konveyer bog'lanishlari: {len(ochiq['qirralar'])}; jonli ishlar: {len(jl['ishlar'])}; "
          f"jonli hujjat matnlari: {jh_soni}")
    print(f"Ochiq versiyada almashtirishlar: {len(ALMASHTIRISH_LOG)} (ilova/ochiq_almashtirishlar.txt)")
    x = tekshir(OCHIQ)
    print("Maxfiylik tekshiruvi: " + ("toza" if not x else f"{len(x)} ta muammo:\n" + "\n".join(x[:30])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
