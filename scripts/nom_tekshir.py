#!/usr/bin/env python3
"""Hujjatdagi bo'linma va lavozim nomlarini bankning ro'yxati (04_Reestr/bolinmalar.json) bilan solishtirish.

    python3 scripts/nom_tekshir.py FAYL_yoki_PAPKA --bank korxonalar/05_BRB_bank [--json] [--md CHIQISH.md]

Formatlar: .docx (paragraflar, jadvallar, kolontitullar; o'chirilgan matn hisobga olinmaydi), .md, .xlsx
(hujayralar va izohlar), .bpmn (name atributlari), .pdf (pdftotext). Papka berilsa — ichidagi shu turdagi
barcha fayllar (rekursiv).

Holat:
  MOS        — ro'yxatdagi rasmiy nom (apostrof, katta-kichik harf, qo'shimcha farqi hisobga olinmaydi);
  VARIANT    — ro'yxatdagi boshqa yozilish (→ rasmiy shakl ko'rsatiladi);
  ESKIRGAN   — ro'yxatda faqat eski hujjatdagi nom sifatida turibdi (almashtirish tasdiqlansin);
  TOPILMADI  — bankning hech bir hujjatida yo'q nom (eng yaqin rasmiy nom — faqat taklif).
Belgilangan — .docx da shu nom ustida sariq/to'q sariq highlight yoki soya (FFE699, F4B084, FFFF00, yellow) bormi;
.xlsx da hujayra rangi. Boshqa formatlarda belgilab bo'lmaydi ("—").

Chiqish kodi 1 — kamida bitta belgilanmagan TOPILMADI, VARIANT yoki ESKIRGAN bor (BRB-Q46, U44).
"""
import argparse
import difflib
import json
import re
import subprocess
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bolinmalar import RX_KALIT, SOZ, TO_XTA, apos, lotin, norm  # noqa: E402

BELGI_RANGLAR = {"FFE699", "F4B084", "FFFF00", "FFC000", "YELLOW", "DARKYELLOW"}
FORMATLAR = {".docx", ".md", ".xlsx", ".bpmn", ".pdf"}
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

# davlat organlari va boshqa tashqi tashkilotlar (bankning bo'linmasi emas) — tekshirilmaydi
TASHQI = re.compile(
    r"(?i)markaziy bank|markaziy islomiy|vazirlig|vazirlar mahkamasi|prezident|hukumat|davlat\b|soliq qo'mita|"
    r"bazel|aaoifi|ifsb|basel|bojxona|adliya|\bsud\b|notarial|kadastr|inspeksiya|agentlig|palata|universitet|"
    r"kredit[- ]axborot\w*|yo'l harakati|oliy majlis|senat|prokuratura|ichki ishlar|statistika|antimonopol|raqobat qo'mita|birja|kliring")
SHOVQIN = re.compile(r"(?i)\b(mijoz\w*|takaful\w*|kafolat\w*|sug'urta\w*|yetkazib|bitim\w*|shartnoma\w*|aktiv\w*|"
                     r"mahsulot\w*|to'lov\w*|bank xizmat\w*|masofaviy|onlayn|sms|pochta|kuryer|pulli|hech qanday|"
                     r"metodika\w*|kelishuv\w*|siyosat\w*|sxema\w*|ushbu|mazkur|tartib\w*|nizom\w*|qoldiq\w*|"
                     r"jadval\w*|ilova\w*|hujjat\w*|faqat|bergan|asosida|ishonchnoma\w*|\bega\b|\bmbx\b|"
                     r"islomiy bank faoliyati bo'lim\w*)")  # MBX — xizmat; «Islomiy bank faoliyati bo'limi» — hujjat bo'limi
YAKKA = {"departament", "departamenti", "qo'mita", "qo'mitasi", "kengash", "kengashi", "boshqarma", "boshqarmasi",
         "bo'lim", "bo'limi", "xizmat", "xizmati", "markaz", "markazi", "komissiya", "komissiyasi", "guruh", "guruhi"}
LAVOZIM_UMUMIY = {"direktori", "direktor", "boshlig'i", "raisi", "rais", "kotibi", "kotib", "rahbari", "o'rinbosari",
                  "menejeri", "menejer", "a'zosi", "a'zolari"}

RX_QOSHIMCHA = re.compile(r"\s+((?:direktor|boshlig'|rais|kotib|rahbar|a'zo)\w*(?:\s+o'rinbosar\w*)?)", re.I)
RX_RAQAM = re.compile(r"(?:^|\s)(?:\d[\w.-]*|[IVXL]{1,5})(?:\s|$)")

# so'z asoslari: oxirgi so'z qo'shimchasi bilan kelishi mumkin
ASOSLAR = ["departament", "boshqarma", "bo'lim", "xizmat", "markaz", "qo'mita", "kengash", "komissiya", "guruh",
           "apparat", "nazorat", "direktor", "boshlig'", "rais", "kotib", "menejer", "rahbar", "o'rinbosar",
           "buxgalter", "hisobchi", "yig'ilish", "boshqaruv", "ofis"]


def _asos(w):
    for a in ASOSLAR:
        if w.startswith(a):
            return a
    return None


def _soz_rx(w, oxirgi):
    a = _asos(w)
    if oxirgi and a:
        return re.escape(a).replace("'", "'?") + r"\w*"
    if w in ("boshqaruv", "boshqaruvi"):
        return r"boshqaruvi?\b"
    if w in ("raisi", "raisining"):
        return r"rais(?:i|ining)\b"
    return re.escape(w).replace("'", "'?") + r"\b"


def yengil_rx(shakl):
    """Rasmiy/variant shaklni matnda topish: apostrof, harf kattaligi, qo'shtirnoq va oxirgi qo'shimcha erkin."""
    s = apos(lotin(shakl)).lower()
    s = re.sub(r"[«»\"“”„]", " ", s)
    sozlar = re.findall(r"[\w'()\-]+", s)
    if not sozlar:
        return None
    qism = [_soz_rx(w, i == len(sozlar) - 1) for i, w in enumerate(sozlar)]
    return re.compile(r"(?<![\w'])" + r"[\s«»\"“”„,]+".join(qism), re.I)


def royxat(bank: Path):
    f = bank / "04_Reestr/bolinmalar.json"
    if not f.exists():
        sys.exit(f"{f} yo'q — avval: python3 scripts/bolinmalar.py {bank}")
    d = json.loads(f.read_text(encoding="utf-8"))
    yozuvlar = d["yozuvlar"]
    shakllar = []  # (rx, uzunlik, holat, rasmiy)
    kuchli = {}
    for y in yozuvlar:
        if y.get("eskirgan"):
            holat, rasmiy = "ESKIRGAN", y.get("almashtirish") or "almashtirish tasdiqlansin"
        else:
            holat, rasmiy = "MOS", y["nom"]
        teng = [y["nom"]] + y.get("teng_shakllar", [])
        for i, s in enumerate(teng + y.get("variantlar", [])):
            rx = yengil_rx(s)
            if rx is None:
                continue
            h = holat if (i < len(teng) or holat == "ESKIRGAN") else "VARIANT"
            shakllar.append((rx, len(s), h, rasmiy if h != "MOS" else y["nom"]))
            if i >= len(teng):
                kuchli.setdefault(norm(s), (y["nom"], holat, rasmiy))
    rasmiy_nomlar = [y["nom"] for y in yozuvlar if not y.get("eskirgan")]
    return shakllar, kuchli, rasmiy_nomlar


# --- Matn bo'laklari (joy, matn, belgi funksiyasi) ------------------------------------------------
def _rang(rpr):
    if rpr is None:
        return None
    h = rpr.find(W + "highlight")
    if h is not None and (h.get(W + "val") or "").upper() in BELGI_RANGLAR:
        return h.get(W + "val")
    s = rpr.find(W + "shd")
    if s is not None and (s.get(W + "fill") or "").upper() in BELGI_RANGLAR:
        return s.get(W + "fill").upper()
    return None


def docx_bolaklar(f: Path):
    from lxml import etree
    with zipfile.ZipFile(f) as z:
        qismlar = [n for n in z.namelist() if re.match(r"word/(document|header\d*|footer\d*|footnotes)\.xml$", n)]
        for qn in sorted(qismlar):
            root = etree.fromstring(z.read(qn))
            for pi, p in enumerate(root.iter(W + "p")):
                runlar, matn, pos = [], [], 0
                for r in p.iter(W + "r"):
                    # faqat shu paragrafning o'z runlari; o'chirilgan matn hisobga olinmaydi
                    ota = r.getparent()
                    while ota is not None and ota.tag != W + "p":
                        if ota.tag == W + "del":
                            break
                        ota = ota.getparent()
                    if ota is not p:
                        continue
                    t = "".join((x.text or "") if x.tag == W + "t" else " "
                                for x in r if x.tag in (W + "t", W + "tab"))
                    if not t:
                        continue
                    runlar.append((pos, pos + len(t), _rang(r.find(W + "rPr"))))
                    matn.append(t)
                    pos += len(t)
                if not matn:
                    continue
                hujayra = None
                ota = p.getparent()
                while ota is not None:
                    if ota.tag == W + "tc":
                        tcpr = ota.find(W + "tcPr")
                        hujayra = _rang(tcpr)
                        break
                    ota = ota.getparent()

                def belgi(a, b, runlar=runlar, hujayra=hujayra):
                    for s, e, rang in runlar:
                        if s < b and e > a and rang:
                            return rang
                    return hujayra
                joy = ("" if qn == "word/document.xml" else qn.split("/")[1][:-4] + ", ") + f"paragraf {pi + 1}"
                yield joy, "".join(matn), belgi


def xlsx_bolaklar(f: Path):
    import openpyxl
    wb = openpyxl.load_workbook(f, data_only=True)
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for c in row:
                rang = None
                try:
                    rgb = (c.fill.fgColor.rgb or "") if c.fill and c.fill.fill_type else ""
                    if isinstance(rgb, str) and rgb[-6:].upper() in BELGI_RANGLAR:
                        rang = rgb[-6:].upper()
                except AttributeError:
                    pass
                if isinstance(c.value, str) and c.value.strip():
                    yield f"{ws.title}!{c.coordinate}", c.value, (lambda a, b, r=rang: r)
                if c.comment is not None:
                    yield f"{ws.title}!{c.coordinate} (izoh)", c.comment.text, (lambda a, b: None)


def bpmn_bolaklar(f: Path):
    from lxml import etree
    root = etree.parse(str(f)).getroot()
    for el in root.iter():
        n = el.get("name") if isinstance(el.tag, str) else None
        if n and n.strip():
            yield f"{etree.QName(el).localname} {el.get('id', '')}", n, (lambda a, b: None)


def pdf_bolaklar(f: Path):
    try:
        out = subprocess.run(["pdftotext", "-q", str(f), "-"], capture_output=True, text=True, timeout=120).stdout
    except (OSError, subprocess.SubprocessError):
        return
    for i, sahifa in enumerate(out.split("\f"), 1):
        if sahifa.strip():
            yield f"sahifa {i}", re.sub(r"\s+", " ", sahifa), (lambda a, b: None)


def md_bolaklar(f: Path):
    for i, q in enumerate(f.read_text(encoding="utf-8", errors="ignore").splitlines(), 1):
        if q.strip():
            yield f"qator {i}", q, (lambda a, b: None)


BOLAKCHI = {".docx": docx_bolaklar, ".xlsx": xlsx_bolaklar, ".bpmn": bpmn_bolaklar, ".pdf": pdf_bolaklar,
            ".md": md_bolaklar}


# --- Solishtirish ---------------------------------------------------------------------------------
def nomzod_spanlar(matn):
    """Kalit so'z atrofidagi nomzod nomlar: (boshlanish, oxir, nom)."""
    for m in RX_KALIT.finditer(matn):
        bosh_oyna = max(0, m.start() - 160)
        old = matn[bosh_oyna:m.start()]
        kesim = re.split(r"[.,;:!?()\n|«»\"“”/]|\s[–—-]\s|\byoki\b", old)
        old_s = kesim[-1]
        ofset = bosh_oyna + len(old) - len(old_s)
        sozlar = [(x.start() + ofset, x.group(0)) for x in re.finditer(SOZ, old_s)][-8:]
        if m.group(1)[0].isupper():
            continue  # kalit so'zning o'zi bosh harfli ("Menejer", "Departament") — ta'rif atamasi
        bosh = None
        for i in range(len(sozlar) - 1, -1, -1):  # kalitga eng yaqin bosh harfli so'z
            w = sozlar[i][1]
            if w[0].isupper() and not w.startswith("(") and (w.lower() not in TO_XTA or w.lower() == "bank"):
                bosh = i
                break
        if bosh is None:
            continue
        yield sozlar[bosh][0], m.end(), matn[sozlar[bosh][0]:m.end()], [w for _, w in sozlar[bosh:]] + [m.group(1)]


def tekshir_matn(matn, shakllar, kuchli, rasmiy_nomlar):
    matn = apos(lotin(matn))
    topilgan = []
    for rx, uz, holat, rasmiy in shakllar:
        for m in rx.finditer(matn):
            a, b, r = m.start(), m.end(), rasmiy
            q = RX_QOSHIMCHA.match(matn, b)  # "… departamenti direktori" — lavozim bo'linma nomi bilan
            if q:
                b = q.end()
                r = f"{rasmiy} {q.group(1).lower()}" if holat == "VARIANT" else rasmiy
            topilgan.append((a, b, matn[a:b], holat, r))
    topilgan.sort(key=lambda x: (-(x[1] - x[0]), x[0]))
    tanlangan = []
    for t in topilgan:
        if all(t[1] <= s[0] or t[0] >= s[1] for s in tanlangan):
            tanlangan.append(t)
    natija = list(tanlangan)
    for a, b, nom, sozlar in nomzod_spanlar(matn):
        kalit_bosh = b - len(sozlar[-1])
        if any(s[0] <= kalit_bosh < s[1] for s in tanlangan):
            continue
        if TASHQI.search(nom):
            continue
        oxirgi = sozlar[-1].lower()
        if SHOVQIN.search(nom):
            continue
        if re.search(r"lar(i|ning|iga|ida|idan)?$", oxirgi):
            continue  # ko'plik ("biznes departamentlari") — umumiy ibora, nom emas
        if RX_RAQAM.search(" " + nom + " "):
            continue  # "3-bo'lim", "IV bo'lim" — hujjat bo'limi
        if oxirgi.startswith("o'rinbosar") and not (len(sozlar) > 1 and re.match(
                r"(?i)(rais|rahbar|boshlig|direktor)", sozlar[-2])):
            continue
        # qo'shimcha so'zlarsiz yakka kalit ("Departament", "Qo'mita kotibi") — ta'rif atamasi
        mazmun = [w for w in sozlar if w.lower() not in TO_XTA and w.lower() not in YAKKA
                  and w.lower() not in LAVOZIM_UMUMIY]
        if not mazmun:
            continue
        holat, rasmiy = None, None
        for i in range(len(sozlar)):  # eng uzun qo'shimchadan qisqasiga
            k = norm(" ".join(sozlar[i:]))
            if k in kuchli:
                r_nom, r_holat, r_rasmiy = kuchli[k]
                holat = "ESKIRGAN" if r_holat == "ESKIRGAN" else "VARIANT"
                rasmiy = r_rasmiy if r_holat == "ESKIRGAN" else r_nom
                a = b - len(" ".join(sozlar[i:]))  # taxminiy boshlanish
                nom = matn[max(a, 0):b]
                break
        if holat is None:
            holat = "TOPILMADI"
            yaqin = difflib.get_close_matches(norm(nom), [norm(x) for x in rasmiy_nomlar], n=1, cutoff=0.6)
            rasmiy = next((x for x in rasmiy_nomlar if yaqin and norm(x) == yaqin[0]), "")
        natija.append((a, b, nom.strip(), holat, rasmiy))
    return natija


def guruh_kaliti(nom):
    """Bir nomning turli qo'shimchali shakllari bitta qatorga yig'iladi."""
    w = norm(nom).split()
    if w:
        w[-1] = _asos(w[-1]) or w[-1]
    return " ".join(w)


def tekshir_fayl(f: Path, shakllar, kuchli, rasmiy_nomlar):
    agg = defaultdict(lambda: {"soni": 0, "belgilangan": 0, "ranglar": set(), "joylar": []})
    bolakchi = BOLAKCHI.get(f.suffix.lower())
    if not bolakchi:
        return []
    belgilash_mumkin = f.suffix.lower() in (".docx", ".xlsx")
    for joy, matn, belgi in bolakchi(f):
        for a, b, nom, holat, rasmiy in tekshir_matn(matn, shakllar, kuchli, rasmiy_nomlar):
            k = (rasmiy if holat == "MOS" else guruh_kaliti(nom), holat, rasmiy)
            e = agg[k]
            e.setdefault("nom", re.sub(r"\s+", " ", nom) if holat != "MOS" else rasmiy)
            e["soni"] += 1
            r = belgi(a, b) if belgilash_mumkin else None
            if r:
                e["belgilangan"] += 1
                e["ranglar"].add(str(r))
            if len(e["joylar"]) < 3:
                e["joylar"].append(joy)
    out = []
    for (_, holat, rasmiy), e in agg.items():
        nom = e["nom"]
        if not belgilash_mumkin:
            bel = "—"
        elif e["belgilangan"] == 0:
            bel = "yo'q"
        elif e["belgilangan"] == e["soni"]:
            bel = "ha (" + ", ".join(sorted(e["ranglar"])) + ")"
        else:
            bel = f"qisman {e['belgilangan']}/{e['soni']} (" + ", ".join(sorted(e["ranglar"])) + ")"
        out.append({"fayl": str(f), "nom": nom, "holat": holat, "rasmiy": rasmiy if holat != "MOS" else "",
                    "soni": e["soni"], "belgilangan": bel, "joylar": e["joylar"]})
    tartib = {"TOPILMADI": 0, "ESKIRGAN": 1, "VARIANT": 2, "MOS": 3}
    out.sort(key=lambda x: (tartib[x["holat"]], x["nom"].lower()))
    return out


def muammoli(q):
    return q["holat"] != "MOS" and not q["belgilangan"].startswith("ha")


def fayllar_royxati(yollar):
    for y in yollar:
        p = Path(y)
        if p.is_dir():
            for f in sorted(p.rglob("*")):
                if f.suffix.lower() in FORMATLAR and f.is_file() and not f.name.startswith("~$"):
                    yield f
        elif p.is_file():
            yield p


def md_hisobot(natijalar, sarlavha=None, ildiz=None):
    L = []
    if sarlavha:
        L += [f"# {sarlavha}", ""]
    for f, qs in natijalar.items():
        nomi = Path(f).relative_to(ildiz).as_posix() if ildiz and Path(f).is_relative_to(ildiz) else f
        m = [q for q in qs if q["holat"] != "MOS"]
        L.append(f"### {nomi}")
        L.append(f"Jami nom: {sum(q['soni'] for q in qs)} · MOS: {sum(1 for q in qs if q['holat'] == 'MOS')} · "
                 f"VARIANT: {sum(1 for q in qs if q['holat'] == 'VARIANT')} · ESKIRGAN: "
                 f"{sum(1 for q in qs if q['holat'] == 'ESKIRGAN')} · TOPILMADI: "
                 f"{sum(1 for q in qs if q['holat'] == 'TOPILMADI')} · belgilanmagan muammo: {sum(1 for q in qs if muammoli(q))}")
        L.append("")
        if m:
            L.append("| Topilgan nom | Holat | Rasmiy shakl / eng yaqin nom (taklif) | Soni | Belgilangan | Joy |")
            L.append("|---|---|---|---|---|---|")
            for q in m:
                L.append(f"| {q['nom']} | {q['holat']} | {q['rasmiy']} | {q['soni']} | {q['belgilangan']} | {'; '.join(q['joylar'])} |")
            L.append("")
        mos = sorted({q["nom"] for q in qs if q["holat"] == "MOS"}, key=str.lower)
        if mos:
            L.append("MOS: " + "; ".join(mos))
            L.append("")
    return "\n".join(L)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("yollar", nargs="+", help="fayl(lar) yoki papka(lar)")
    ap.add_argument("--bank", required=True, help="korxonalar/[BANK]")
    ap.add_argument("--json", action="store_true", help="natijani JSON ko'rinishida chiqarish")
    ap.add_argument("--md", help="Markdown hisobotni shu faylga yozish")
    ap.add_argument("--hammasi", action="store_true", help="MOS qatorlarini ham jadvalda ko'rsatish (JSON da doim bor)")
    a = ap.parse_args()
    shakllar, kuchli, rasmiy_nomlar = royxat(Path(a.bank))
    natijalar = {}
    for f in fayllar_royxati(a.yollar):
        natijalar[str(f)] = tekshir_fayl(f, shakllar, kuchli, rasmiy_nomlar)
    xato = sum(1 for qs in natijalar.values() for q in qs if muammoli(q))
    if a.json:
        print(json.dumps({"fayllar": natijalar, "belgilanmagan_muammo": xato}, ensure_ascii=False, indent=1))
    else:
        matn = md_hisobot(natijalar)
        if a.md:
            Path(a.md).write_text(matn, encoding="utf-8")
        else:
            print(matn)
        print(f"{'⛔' if xato else '✅'} Fayllar: {len(natijalar)}; belgilanmagan TOPILMADI/VARIANT/ESKIRGAN: {xato}",
              file=sys.stderr)
    sys.exit(1 if xato else 0)


if __name__ == "__main__":
    main()
