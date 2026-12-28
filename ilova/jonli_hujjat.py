#!/usr/bin/env python3
"""«Jonli ish» uchun hujjat matni va topilmalar (har ish uchun alohida json).

    python3 ilova/jonli_hujjat.py <ish_papkasi>          # bitta ish: bandlar va topilmalar soni (hech narsa yozmaydi)
    python3 ilova/jonli_hujjat.py <ish_papkasi> --json   # natija json ko'rinishida

Eksportni eksport.py (jonli_yoz) va holat.py chaqiradi: natija ilova/sayt/jonli_hujjat/<ish_id>.json,
ochiq versiya — ochiq_eksport.py (filtrlangan nusxa ilova/ochiq/jonli_hujjat/<ochiq_id>.json).

Matn manbasi (tartib bo'yicha):
  1) 06_Word (yoki hujjat papkasi) dagi «Toza» .docx: SOT / Tartib ustun, Pasport, Metodika, shakllar emas;
  2) ishchi matn: <hujjat>/01_islomiy_versiya.md yoki 03_Tartib.md.
Topilmalar: hujjat papkasidagi agent hisobotlari (CLAUDE.md 7-qoida jadvallari), to'liq hisobot bo'lmagan
agentlar uchun 09a_topilmalar_qisqa.md bo'limlari, 10_ziddiyatlar.md (ziddiyat va VETO qatorlari).
Har topilma «Band/joy» dagi raqam orqali bandga bog'lanadi; bog'lanmaganlari — umumiy topilmalar.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

ILOVA = Path(__file__).resolve().parent
sys.path.insert(0, str(ILOVA))
import graf  # noqa: E402

ROOT = graf.ROOT
DARAJALAR = ["KRITIK", "YUQORI", "O'RTA", "PAST"]
VERSIYA = "jh4"  # format yoki tahlil qoidasi o'zgarsa oshiriladi (kesh yangilanadi)

TOZA_ISTISNO = re.compile(r"(?i)savol|pasport|metodika|jarayon|shakl|kelishuv|platforma|kalkulyator|xulosa")


# ------------------------------------------------------------------ manba tanlash
def _toza_docxlar(papkalar):
    natija = []
    for q in papkalar:
        for d in (q / "06_Word", q):
            if d.is_dir():
                for f in sorted(d.iterdir()):
                    if f.suffix == ".docx" and "Toza" in f.name and not f.name.startswith("~") and f not in natija:
                        natija.append(f)
    return natija


def asosiy_manba(hujjat_dir: Path, mahsulot_dir: Path):
    """(fayl, tur) — tur: 'docx' yoki 'md'; topilmasa (None, None)."""
    papkalar = [hujjat_dir] + ([mahsulot_dir] if mahsulot_dir != hujjat_dir else [])
    nomzod = _toza_docxlar(papkalar)
    if nomzod:
        for rx in (r"\bSOT\b", r"(?i)\bTartib"):
            x = [f for f in nomzod if re.search(rx, f.name)]
            if x:
                return x[0], "docx"
        x = [f for f in nomzod if not TOZA_ISTISNO.search(f.name)]
        if len(x) >= 1 and hujjat_dir.name not in ("Metodika", "Pasport"):
            return x[0], "docx"
    for q in papkalar:
        for n in ("01_islomiy_versiya.md", "03_Tartib.md"):
            if (q / n).exists():
                return q / n, "md"
    return None, None


# ------------------------------------------------------------------ matnni bandlarga bo'lish
RIM = re.compile(r"^([IVXLC]{1,6})\.\s+\S")
NUQTALI = re.compile(r"^(\d{1,3}(?:\.\d{1,3})+)\.?\s+\S")
BUTUN = re.compile(r"^(\d{1,3})[.)]\s+\S")
SARLAVHA_RAQAM = re.compile(r"^(\d{1,3})-(bob|§|ilova|bo['’ʻ]lim|qism|shakl)\b", re.I)
SLAYD = re.compile(r"^#*\s*(Slayd\s+\d+)\b", re.I)
KICHIK = re.compile(r"^([a-zʻ’'])\)\s+\S")


def _toza(s: str) -> str:
    s = s.replace("\\_", "_").replace("\\*", "*").replace("\\|", "|")
    s = re.sub(r"\*\*|__", "", s)
    s = re.sub(r"(?<![\w*])\*(?!\s)([^*]+?)\*(?!\w)", r"\1", s)
    return s.replace("\u00a0", " ").strip()


def _docx_bloklar(fayl: Path):
    """[(tur, matn|qatorlar, uslub)] hujjat tartibida (paragraf va jadvallar)."""
    import docx  # python-docx
    from docx.table import Table
    from docx.text.paragraph import Paragraph
    d = docx.Document(str(fayl))
    for el in d.element.body.iterchildren():
        tag = el.tag.rsplit("}", 1)[-1]
        if tag == "p":
            p = Paragraph(el, d)
            t = p.text.strip()
            if t:
                uslub = (p.style.name if p.style is not None else "") or ""
                qalin = bool(p.runs) and all((r.bold or False) for r in p.runs if r.text.strip())
                yield ("p", t, ("h1" if uslub.lower().startswith(("heading 1", "title")) else
                                "h2" if uslub.lower().startswith("heading") else "q" if qalin else ""))
        elif tag == "tbl":
            qatorlar = []
            for r in Table(el, d).rows:
                kor, xujayra = set(), []
                for c in r.cells:
                    if id(c._tc) in kor:
                        continue
                    kor.add(id(c._tc))
                    xujayra.append(re.sub(r"\s*\n\s*", " ", c.text.strip()))
                if any(xujayra):
                    qatorlar.append(xujayra)
            if qatorlar:
                yield ("t", qatorlar, "")


def _md_bloklar(fayl: Path):
    qatorlar = fayl.read_text(encoding="utf-8", errors="ignore").splitlines()
    i = 0
    while i < len(qatorlar):
        q = qatorlar[i].rstrip()
        if q.strip().startswith("|"):
            jadval = []
            while i < len(qatorlar) and qatorlar[i].strip().startswith("|"):
                if not re.match(r"^\s*\|[\s:|-]+\|\s*$", qatorlar[i]):
                    x = [_toza(c) for c in graf._yachey(qatorlar[i])]
                    if any(x):
                        jadval.append(x)
                i += 1
            if jadval:
                yield ("t", jadval, "")
            continue
        i += 1
        s = q.strip()
        if not s or re.fullmatch(r"-{3,}|\*{3,}|_{3,}", s):
            continue
        m = re.match(r"^(#{1,6})\s+(.*)", s)
        if m:
            yield ("p", _toza(m.group(2)), "h1" if len(m.group(1)) <= 2 else "h2")
            continue
        qalin = bool(re.fullmatch(r"\*\*[^*].*\*\*", s))
        s = re.sub(r"^[-*•]\s+", "• ", s)
        yield ("p", _toza(s), "q" if qalin else "")


def bandlarga_bol(fayl: Path, tur: str):
    """Bandlar ro'yxati: {r: raqam, h: 0/1/2, p: [matn | [[jadval qatorlari]]]}."""
    bloklar = _docx_bloklar(fayl) if tur == "docx" else _md_bloklar(fayl)
    bandlar = [{"r": "", "h": 0, "p": []}]
    oxirgi_asosiy = ""  # kichik bandlar (a), b)) qaysi raqamga tegishli
    for t, matn, uslub in bloklar:
        joriy = bandlar[-1]
        if t == "t":
            joriy["p"].append(matn)
            continue
        r, h = None, 0
        m = SLAYD.match(matn)
        if m:
            r, h = m.group(1).title(), 1
        elif (m := SARLAVHA_RAQAM.match(matn)):
            r, h = f"{m.group(1)}-{m.group(2).lower().replace('’', chr(39)).replace('ʻ', chr(39))}", 1
        elif (m := RIM.match(matn)) and len(matn) < 160:
            r, h = m.group(1), 1
        elif (m := NUQTALI.match(matn)):
            r = m.group(1)
            qisqa = len(matn) < 140 and not matn.rstrip().endswith((".", ":", ";"))
            h = 1 if uslub == "h1" else 2 if (uslub in ("h2", "q") or qisqa) else 0
        elif (m := BUTUN.match(matn)) and int(m.group(1)) <= 400:
            r = m.group(1)
            qisqa = len(matn) < 120 and not matn.rstrip().endswith((".", ":", ";"))
            h = 1 if uslub == "h1" else 2 if (uslub in ("h2", "q") and qisqa) else 0
        elif (m := KICHIK.match(matn)) and oxirgi_asosiy:
            r, h = f"{oxirgi_asosiy} {m.group(1).replace('’', chr(39)).replace('ʻ', chr(39))})", 0
        elif uslub in ("h1", "h2") and len(matn) < 160:
            bandlar.append({"r": "", "h": 1 if uslub == "h1" else 2, "p": [matn]})
            continue
        if r is None:
            joriy["p"].append(matn)
            continue
        if not KICHIK.match(matn):
            oxirgi_asosiy = r if not SLAYD.match(matn) else ""
        bandlar.append({"r": r, "h": h, "p": [matn]})
    if not bandlar[0]["p"]:
        bandlar.pop(0)
    for n, b in enumerate(bandlar):
        b["id"] = f"b{n}"
    return bandlar


def _asosiy_qism(bandlar):
    """Raqam takrorlansa (qaror + tartib, ilovalar) — eng ko'p bandli qism ustun turadi."""
    qism, joriy, oldingi = {}, 0, None
    for b in bandlar:
        r = b["r"]
        if not r:
            continue
        bosh = r.split(".")[0].split(" ")[0]
        if bosh.isdigit():
            if oldingi is not None and int(bosh) < oldingi and int(bosh) <= 1:
                joriy += 1
            oldingi = int(bosh)
        qism[b["id"]] = joriy
    hisob = {}
    for v in qism.values():
        hisob[v] = hisob.get(v, 0) + 1
    asosiy = max(hisob, key=hisob.get) if hisob else 0
    return qism, asosiy


def raqam_xaritasi(bandlar):
    qism, asosiy = _asosiy_qism(bandlar)
    xarita = {}
    for b in bandlar:
        r = b["r"]
        if not r:
            continue
        k = _rk(r)
        if k not in xarita or (qism.get(b["id"]) == asosiy and qism.get(xarita[k]) != asosiy):
            xarita[k] = b["id"]
    return xarita


def _rk(r: str) -> str:
    return re.sub(r"\s+", " ", r.lower().replace("’", "'").replace("ʻ", "'").replace("‘", "'")).strip()


# ------------------------------------------------------------------ topilmalarni bandlarga bog'lash
BOSHQA_HUJJAT = re.compile(r"(?i)siyosat|tartibi\b|nizom|qonun|kodeks|modda|standart|reglament|yo['’ʻ]riqnoma|"
                           r"\b(SS|FAS|GS|AS|MS|FK|SK|O['’ʻ]RQ|PQ|PF|VMQ)\b|bilim/|\.md\b|-son\b")
TOKEN_NUQTALI = re.compile(r"(?<![\d.,/])(\d{1,3}(?:\.\d{1,3})+)(?![\d/])(?:\s*\(?([a-z])\))?")
TOKEN_BUTUN = re.compile(r"(?<![\w.,/№#-])(\d{1,3})(?:\s*[–—-]\s*(\d{1,3}))?(?:-band\w*)?(?:\s*\(?([a-z])\)|([a-z])(?=[\s,;.]|$))?(?![\w./¹²³⁴⁵⁶⁷⁸⁹⁰%-]|,\d)")
TOKEN_SARLAVHA = re.compile(r"(?i)(\d{1,3})-(bob|§|ilova|bo['’ʻ‘]lim|shakl)|(slayd\s*\d+)|(?:(\d{1,3})\s*([,–—-])\s*)?(\d{1,3})-slayd")


def bog_raqamlar(joy: str, xarita: dict, tekis: bool, faqat_nuqtali: bool = False):
    """«Band/joy» matnidan hujjatdagi band id lari."""
    if not joy:
        return []
    s = graf.norm(joy) if hasattr(graf, "norm") else joy
    s = re.sub(r"\([^)]*\)", lambda m: "" if BOSHQA_HUJJAT.search(m.group(0)) else m.group(0), s)
    natija = []

    def qosh(r):
        k = _rk(r)
        while k:
            if k in xarita:
                if xarita[k] not in natija:
                    natija.append(xarita[k])
                return
            if " " in k:
                k = k.rsplit(" ", 1)[0]
            elif "." in k:
                k = k.rsplit(".", 1)[0]
            else:
                return

    for seg in re.split(r"[;\n]", s):
        if BOSHQA_HUJJAT.search(seg) and not re.search(r"\bSOT\b|\bTartib\b(?!i)", seg):
            continue
        for m in TOKEN_SARLAVHA.finditer(seg):
            if m.group(6):
                a, b = int(m.group(4) or m.group(6)), int(m.group(6))
                for x in range(a, b + 1) if m.group(5) != "," and 0 <= b - a <= 12 else (a, b):
                    qosh(f"Slayd {x}")
            else:
                qosh(re.sub(r"(?i)slayd\s*", "Slayd ", m.group(3)) if m.group(3) else f"{m.group(1)}-{m.group(2)}")
        topildi = False
        for m in TOKEN_NUQTALI.finditer(seg):
            topildi = True
            qosh(m.group(1) + (f" {m.group(2)})" if m.group(2) else ""))
        if tekis and not faqat_nuqtali and not topildi:
            seg2 = TOKEN_SARLAVHA.sub(" ", seg)
            for m in TOKEN_BUTUN.finditer(seg2):
                a, b, harf = m.group(1), m.group(2), m.group(3) or m.group(4)
                if b and 0 < int(b) - int(a) <= 12:
                    for x in range(int(a), int(b) + 1):
                        qosh(str(x))
                else:
                    qosh(a + (f" {harf})" if harf else ""))
                    if b:
                        qosh(b)
    return natija[:12]


# ------------------------------------------------------------------ raqamsiz joylar: bob, talab kodi, jadval, varaq, iqtibos
TOKEN_RIM_BOB = re.compile(r"\b([IVXLC]{1,6})\s*(?:[–—-]\s*([IVXLC]{1,6})\s*)?bob")
TOKEN_KOD = re.compile(r"\b([A-Z]{2,4}(?:-[A-Z]{2,4})?-\d{1,3})\b")
TOKEN_JADVAL = re.compile(r"(?i)\b(\d{1,3})-jadval")
TOKEN_IQTIBOS = re.compile(r"[«\"“„]([^»\"”“]{6,80})[»\"”“]")
VARAQLAR = (("kelishuv varag", "kelishuv varag"), ("titul", None), ("tasdiqlash varag", "tasdiq"))
_RIM = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100}


def _rim_son(r: str) -> int:
    n = 0
    for i, c in enumerate(r):
        v = _RIM[c]
        n += -v if i + 1 < len(r) and _RIM[r[i + 1]] > v else v
    return n


def _band_matni(b) -> str:
    qism = []
    for x in b["p"]:
        if isinstance(x, list):
            qism += [" ".join(q) for q in x]
        else:
            qism.append(x)
    return _rk(" ".join(qism))


def bog_matn(joy: str, bandlar, xarita: dict):
    """Raqamli bog'lash natija bermasa: rim bob, talab kodi (XT-11), N-jadval, kelishuv varag'i/titul, iqtibos."""
    if not joy or not bandlar:
        return []
    natija = []

    def qosh(i):
        if i and i not in natija:
            natija.append(i)

    matnlar = [(b["id"], _band_matni(b)) for b in bandlar]
    rimlar = {_rim_son(b["r"]): b["id"] for b in bandlar if b["r"] and re.fullmatch(r"[IVXLC]{1,6}", b["r"])}
    for m in TOKEN_RIM_BOB.finditer(joy):
        a = _rim_son(m.group(1))
        b = _rim_son(m.group(2)) if m.group(2) else a
        for n in range(a, b + 1) if 0 <= b - a <= 12 else (a,):
            qosh(rimlar.get(n))
    kodlar = [m.group(1) for m in TOKEN_KOD.finditer(joy)]
    for kod in kodlar:
        k = _rk(kod)
        rx = re.compile(r"(?<![\w-])" + re.escape(k) + r"(?![\w-])")
        for i, t in matnlar:
            if rx.search(t):
                qosh(i)
                break
    for m in TOKEN_JADVAL.finditer(joy):
        rx = re.compile(r"(?<!\d)" + m.group(1) + r"-jadval")
        for i, t in matnlar:
            if rx.search(t):
                qosh(i)
                break
    j = _rk(joy)
    for kalit, izla in VARAQLAR:
        if kalit in j:
            if izla is None:
                qosh(bandlar[0]["id"])
                continue
            topdi = [i for i, t in matnlar if izla in t]
            qosh(topdi[-1] if topdi else None)
    if not natija:
        for m in TOKEN_IQTIBOS.finditer(joy):
            q = _rk(m.group(1)).strip(" .,;")
            if len(q) < 6:
                continue
            for i, t in matnlar:
                if q in t:
                    qosh(i)
                    break
    return natija[:12]


# ------------------------------------------------------------------ hisobotlardan topilmalar
def _daraja(s: str):
    d = (s or "").strip("* ").upper().replace("’", "'").replace("ʻ", "'").replace("‘", "'").replace("`", "'")
    return next((x for x in DARAJALAR if d.startswith(x)), None)


def _turi(s: str) -> str:
    u = (s or "").upper().replace("’", "'").replace("ʻ", "'").replace("‘", "'").replace("**", "")
    for t in ("TAHRIR", "IZOH", "KO'CHIRISH"):
        if t in u:
            return t
    return re.sub(r"\s+", " ", u).strip()[:20] or "IZOH"


QUOTE_O = "\"“«„'"
QUOTE_Y = "\"”»“'"


def tahrir_ajrat(tavsiya: str):
    """«O'chirildi: "X" → Kiritildi: "Y". Asos ...» -> (X, Y, asos) yoki None."""
    if not tavsiya:
        return None
    t = tavsiya.replace("**", "")
    if len(re.findall(r"O['’ʻ‘]chirildi:", t)) > 1:
        return None
    m = re.search(r"O['’ʻ‘]chirildi:\s*(.*?)\s*(?:→|->|=>)\s*Kiritildi:\s*(.*)$", t, re.S)
    if not m:
        m2 = re.search(r"(?:^|[.;:]\s+)Kiritildi:\s*(.*)$", t, re.S)
        if not m2:
            return None
        ochir, keyin = "", m2.group(1)
    else:
        ochir, keyin = m.group(1), m.group(2)
    ochir = ochir.strip()
    if len(ochir) >= 2 and ochir[0] in QUOTE_O and ochir[-1] in QUOTE_Y:
        ochir = ochir[1:-1]
    k = re.match(r"\s*[\"“«„](.*?)[\"”»“]\s*[.;]?\s*((?:Asos|Sabab|\(|—|–|-|Izoh)[\s\S]*|)$", keyin, re.S)
    if not k:
        k = re.match(r"\s*[\"“«](.*?)[\"”»“]\s*(?:[.;]\s+|$)([\s\S]*)$", keyin, re.S)
    if k:
        kirit, asos = k.group(1), k.group(2)
    else:
        kirit, asos = keyin.strip(), ""
    asos = re.sub(r"^(Asos|Sabab)\s*:\s*", "", asos.strip(" .;—–-"))
    return ochir.strip(), kirit.strip(), asos.strip()


def _prefiks(fayl: str) -> str:
    m = re.match(r"^(\d{2}[a-z]?(?:_\d+(?=[_.]))?)", fayl)
    return m.group(1) if m else fayl.split(".")[0]


def _agent(fayl: str, agent_fayl: dict):
    for a, rx in agent_fayl.items():
        if re.match(rx, fayl):
            return a
    return None


def jadval_topilmalari(matn: str, prefiks: str, agent: str | None, fayl: str, ism_map: dict, matn_fn):
    natija = []
    bolim_agent = agent
    for sarl, rows, bolim in graf.jadvallar(matn):
        i_d = graf._ustun(sarl, "daraja")
        i_m = graf._ustun(sarl, "muammo") or graf._ustun(sarl, "talab")
        if i_d is None or i_m is None:
            continue
        i_b = graf._ustun(sarl, "band", "joy")
        i_t = graf._ustun(sarl, "turi")
        i_mb = graf._ustun(sarl, "manba")
        i_tv = graf._ustun(sarl, "tavsiya")
        pr, ag = prefiks, agent
        if fayl.startswith("09a"):  # 09a: bo'lim sarlavhasi «## 07_2 — Ism (agent) xulosasi»
            mm = re.match(r"^(\d{2}[a-z]?(?:_\d+)?)\b.*?\(([a-z0-9-]+)\)", bolim or "")
            if not mm:
                continue
            pr, ag = mm.group(1), mm.group(2)
            bolim_agent = ag
        for r in rows:
            if len(r) <= max(i_d, i_m):
                continue
            d = _daraja(r[i_d])
            if not d:
                continue
            rid = r[0].strip("* ") if sarl and sarl[0].strip() in ("#", "№", "ID", "Id") else ""
            if "#" in rid:
                tid = rid
            else:
                tid = f"{pr}#{rid or len(natija) + 1}"
            x = {"id": tid[:24], "agent": ag or bolim_agent or "", "fayl": fayl, "daraja": d,
                 "turi": _turi(r[i_t]) if i_t is not None and len(r) > i_t else "IZOH",
                 "joy": matn_fn(r[i_b])[:160] if i_b is not None and len(r) > i_b else "",
                 "muammo": matn_fn(r[i_m].replace("<br>", " "))[:1500]}
            if i_mb is not None and len(r) > i_mb and r[i_mb].strip():
                x["manba"] = matn_fn(r[i_mb])[:500]
            if i_tv is not None and len(r) > i_tv and r[i_tv].strip():
                tv = matn_fn(r[i_tv].replace("<br>", " "))
                x["tavsiya"] = tv[:1500]
                if x["turi"] == "TAHRIR":
                    t = tahrir_ajrat(tv)
                    if t:
                        x["ochir"], x["kirit"], x["asos"] = (t[0][:1200], t[1][:1200], t[2][:500])
            a = ism_map.get(x["agent"])
            x["ism"] = a or x["agent"]
            natija.append(x)
    return natija


ZID_QATOR = re.compile(r"^\s*[-*•]?\s*\**(Z\d+)\**\b\s*(.*)$")
VETO_QATOR = re.compile(r"^\s*[-*•]\s*\**(\d{2}[a-z]?(?:_\d+)?#[A-Z]?\d+)\**\s*(\([^)]*\))?\s*:\s*(.*)$")
TOP_ID = re.compile(r"\b(\d{2}[a-z]?(?:_\d+)?#[A-Z]?\d+)\b")


def ziddiyat_topilmalari(matn: str, fayl: str, matn_fn):
    natija, veto = [], False
    for q in matn.splitlines():
        s = q.strip()
        if re.match(r"(?i)^#*\s*\**VETO", s):
            veto = True
            continue
        if s.startswith("#") or re.match(r"^\d+\)\s", s):
            veto = bool(re.search(r"(?i)veto", s)) and not re.search(r"(?i)ziddiyat", s)
        m = ZID_QATOR.match(q)
        if m and not s.startswith("|"):
            matn_ = m.group(2).lstrip("—–-: ").strip()
            natija.append({"id": f"10#{m.group(1)}", "agent": "orkestrator", "fayl": fayl,
                           "daraja": _daraja(matn_.split(" ")[0]) or "", "turi": "ZIDDIYAT",
                           "joy": "", "muammo": matn_fn(matn_)[:1500], "_matn": matn_})
            continue
        m = VETO_QATOR.match(q) if veto else None
        if m:
            natija.append({"id": f"10#V-{m.group(1)}", "agent": "orkestrator", "fayl": fayl, "daraja": "",
                           "turi": "VETO", "joy": "", "muammo": matn_fn(f"{m.group(1)}: {m.group(3)}")[:1500],
                           "_matn": m.group(1)})
    # jadvalli ziddiyat fayllari: Band ustuni bor, Daraja yo'q (raqobatlashuvchi takliflar va h.k.)
    for sarl, rows, bolim in graf.jadvallar(matn):
        i_b = graf._ustun(sarl, "band")
        if i_b is None or graf._ustun(sarl, "daraja") is not None:
            continue
        for n, r in enumerate(rows, 1):
            if len(r) <= i_b:
                continue
            boshqa = [f"{sarl[i]}: {r[i]}" for i in range(len(r)) if i not in (0, i_b) and i < len(sarl) and r[i].strip()]
            if not boshqa:
                continue
            natija.append({"id": f"10#{(bolim or 'J')[:1]}{n}", "agent": "orkestrator", "fayl": fayl, "daraja": "",
                           "turi": "ZIDDIYAT", "joy": matn_fn(r[i_b])[:160],
                           "muammo": matn_fn(" · ".join(boshqa))[:1500], "_matn": " ".join(r)})
    return natija


# ------------------------------------------------------------------ yig'ish
def imzo(manba: Path | None, fayllar) -> str:
    h = hashlib.md5(VERSIYA.encode())
    for f in ([manba] if manba else []) + sorted(fayllar):
        try:
            st = f.stat()
            h.update(f"{f}|{st.st_mtime_ns}|{st.st_size}".encode())
        except OSError:
            pass
    return h.hexdigest()[:12]


def manba_fayllari(hujjat_dir: Path, barcha_dirlar):
    """Topilma manbasi bo'ladigan fayllar: [(fayl, tur)] tur: 'hisobot' | '09a' | 'ziddiyat'."""
    natija = []
    rx = re.compile(r"^(0[2-9]|1[01])[A-Za-z0-9_]*\.md$")
    for f in sorted(hujjat_dir.iterdir()):
        if not f.is_file():
            continue
        n = f.name
        if n.startswith("10_ziddiyat"):
            natija.append((f, "ziddiyat"))
        elif n.startswith("09a_topilmalar"):
            natija.append((f, "09a"))
        elif rx.match(n) and not re.match(r"^(09a|09c|10|11)", n):
            natija.append((f, "hisobot"))
    return natija


def hujjat_tuz(hujjat_dir: Path, mahsulot_dir: Path, barcha_dirlar, agent_fayl: dict, ism_map: dict,
               bosqich_map: dict, matn_fn=lambda s: s, nom: str = ""):
    """Bitta ish uchun {manba, bandlar, topilmalar, umumiy} lug'ati."""
    manba, tur = asosiy_manba(hujjat_dir, mahsulot_dir)
    fayllar = manba_fayllari(hujjat_dir, barcha_dirlar)
    bandlar = bandlarga_bol(manba, tur) if manba else []
    for b in bandlar:
        b["p"] = [[[matn_fn(c) for c in q] for q in x] if isinstance(x, list) else matn_fn(x) for x in b["p"]]
    xarita = raqam_xaritasi(bandlar)
    raqamli = [b for b in bandlar if b["r"]]
    tekis = bool(raqamli) and sum(1 for b in raqamli if "." in b["r"]) < len(raqamli) / 3
    # to'liq hisobotlari bor prefikslar (09a dagi takrorni tashlash uchun) — barcha hujjat papkalari bo'yicha
    toliq = set()
    for d in barcha_dirlar:
        for f in d.iterdir():
            if f.is_file() and re.match(r"^(0[2-9])[A-Za-z0-9_]*\.md$", f.name) and not f.name.startswith(("09a", "09c")):
                toliq.add(_prefiks(f.name))
    topilmalar = []
    for f, t in fayllar:
        try:
            matn = f.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        if t == "hisobot":
            topilmalar += jadval_topilmalari(matn, _prefiks(f.name), _agent(f.name, agent_fayl), f.name, ism_map, matn_fn)
        elif t == "09a":
            for x in jadval_topilmalari(matn, "09a", None, f.name, ism_map, matn_fn):
                if x["id"].split("#")[0] not in toliq:
                    topilmalar.append(x)
        else:
            topilmalar += ziddiyat_topilmalari(matn, f.name, matn_fn)
    # bandlarga bog'lash
    by_id = {}
    for x in topilmalar:
        if x["turi"] in ("ZIDDIYAT", "VETO") and not x.get("joy"):
            continue
        x["bandlar"] = bog_raqamlar(x.get("joy", ""), xarita, tekis) or bog_matn(x.get("joy", ""), bandlar, xarita)
        by_id.setdefault(x["id"], x)
    for x in topilmalar:
        if x["turi"] in ("ZIDDIYAT", "VETO") and not x.get("joy"):
            bl = []
            for ref in TOP_ID.findall(x.get("_matn", "")):
                for b in by_id.get(ref, {}).get("bandlar", []):
                    if b not in bl:
                        bl.append(b)
            for b in bog_raqamlar(x.get("_matn", ""), xarita, tekis, faqat_nuqtali=True):
                if b not in bl:
                    bl.append(b)
            x["bandlar"] = bl[:12]
        if not x.get("bandlar"):
            x["bandlar"] = bog_matn(x.get("joy", ""), bandlar, xarita)
        x.pop("_matn", None)
        x["ism"] = ism_map.get(x["agent"], x.get("ism") or x["agent"])
        x["bosqich"] = bosqich_map.get(x["agent"], "10" if x["agent"] == "orkestrator" else "")
    # id takrorlanmasin
    korildi = {}
    for x in topilmalar:
        if x["id"] in korildi:
            korildi[x["id"]] += 1
            x["id"] = f"{x['id']}~{korildi[x['id']]}"
        else:
            korildi[x["id"]] = 0
    topilmalar.sort(key=lambda x: (DARAJALAR.index(x["daraja"]) if x["daraja"] in DARAJALAR else 9))
    bogsiz = sum(1 for x in topilmalar if not x["bandlar"])
    return {
        "manba": {"nom": matn_fn(manba.name) if manba else "", "tur": tur or "",
                  "papka": matn_fn(hujjat_dir.name)},
        "nom": nom,
        "bandlar": bandlar,
        "topilmalar": topilmalar,
        "bogsiz": bogsiz,
        "fayllar": [matn_fn(f.name) for f, _ in fayllar],
        "v": imzo(manba, [f for f, _ in fayllar]),
    }


def ish_imzosi(hujjat_dir: Path, mahsulot_dir: Path, barcha_dirlar) -> str:
    manba, _ = asosiy_manba(hujjat_dir, mahsulot_dir)
    return imzo(manba, [f for f, _ in manba_fayllari(hujjat_dir, barcha_dirlar)])


def main():
    import argparse
    import eksport
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("papka")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    p = Path(a.papka)
    p = p if p.is_absolute() else (ROOT / p)
    dirs = eksport.hujjat_papkalari(p) or [p]
    tartib = {"SOT": 0, "Metodika": 1, "Pasport": 2}
    dirs.sort(key=lambda x: (tartib.get(x.name, 5), x.name))
    ism = {x["nom"]: x["ism"] for x in eksport.agentlar()}
    bm = {ag: raqam for _, _, kt in eksport.KONVEYER for ag, raqam, _ in kt}
    h = hujjat_tuz(dirs[0], p, dirs, eksport.AGENT_FAYL, ism, bm, eksport.toza_matn)
    if a.json:
        print(json.dumps(h, ensure_ascii=False, indent=1))
        return 0
    print(f"Manba: {h['manba']['nom']} ({h['manba']['tur']}); bandlar: {len(h['bandlar'])}; "
          f"raqamli: {sum(1 for b in h['bandlar'] if b['r'])}; topilmalar: {len(h['topilmalar'])}; bog'lanmagan: {h['bogsiz']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
