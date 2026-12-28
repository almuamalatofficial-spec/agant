#!/usr/bin/env python3
"""Bankning bo'linma va lavozim nomlari ro'yxati (BRB-Q46; har bank uchun umumiy).

    python3 scripts/bolinmalar.py korxonalar/05_BRB_bank            # nomzodlar + ro'yxatni yangilash
    python3 scripts/bolinmalar.py korxonalar/05_BRB_bank --nomzodlar # faqat nomzodlar faylini yozish

Ikki bosqich:
1. NOMZODLAR (avtomatik). Bankning o'z hujjatlaridan (00_Conventional_documents/**/*.md,
   00_Islamic_documents/*.md, 04_Reestr/hujjatlar_reestri.jsonl "bolinma" ustuni) bo'linma va
   lavozim nomlari naqsh bilan yig'iladi → 04_Reestr/bolinmalar_nomzodlar.json (xom material,
   shovqin bor). Boshqa bank papkasi o'qilmaydi.
2. RO'YXAT (ko'rib chiqilgan). 04_Reestr/bolinmalar.json — inson/agent tozalagan yakuniy ro'yxat
   (rasmiy nom, turi, tarkibida, variantlar, islomiy, izoh). Skript har bir yozuv uchun manbalarni
   (fayl + reestr sanasi + holat) qayta topib to'ldiradi va 04_Reestr/bolinmalar.md ni yozadi.
   Matnda topilmagan yozuv "manba topilmadi" deb belgilanadi (U43: o'zidan to'qilmaydi).

Rasmiy shakl tanlash qoidasi (BRB-Q46): yozilishi farq qilsa — eng yangi amaldagi hujjatdagi shakl;
islomiy bo'linmalar — islomiy tuzilma 1-variant va islomiy departament nizomi loyihasidan.
"""
import argparse
import json
import re
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

ILDIZ = Path(__file__).resolve().parent.parent

# --- Normallashtirish -------------------------------------------------------------------------
_KIR = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "yo", "ж": "j", "з": "z", "и": "i",
    "й": "y", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t",
    "у": "u", "ф": "f", "х": "x", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sh", "ъ": "'", "ы": "i", "ь": "",
    "э": "e", "ю": "yu", "я": "ya", "ў": "o'", "қ": "q", "ғ": "g'", "ҳ": "h",
}
APOS = "ʻ‘'’`ʼ´ʹ′"
RX_APOS = re.compile("[" + re.escape(APOS) + "]")


def lotin(s: str) -> str:
    """O'zbek kirill → lotin (taxminiy, faqat solishtirish uchun)."""
    out = []
    for ch in s:
        lo = ch.lower()
        if lo in _KIR:
            t = _KIR[lo]
            out.append(t.capitalize() if ch != lo and t else t)
        else:
            out.append(ch)
    return "".join(out)


def apos(s: str) -> str:
    return RX_APOS.sub("'", s)


# yozilish variantlari (solishtirishda bir xillashtiriladi)
_VARIANT = [
    (r"komplaens", "komplayens"), (r"compliance", "komplayens"), (r"investrlar", "investorlar"),
    (r"resurslarni boshqarish", "resurslarini boshqarish"), (r"\bdepartamenti\b", "departament"),
    (r"\bdepartamentining\b", "departament"), (r"\bboshqarmasi\b", "boshqarma"), (r"\bbo'limi\b", "bo'lim"),
    (r"\bxizmati\b", "xizmat"), (r"\bmarkazi\b", "markaz"), (r"\bqo'mitasi\b", "qo'mita"),
    (r"\bkengashi\b", "kengash"), (r"\bkomissiyasi\b", "komissiya"), (r"\bnazorati\b", "nazorat"),
    (r"\bmenejmenti\b", "menejment"), (r"\bdirektori\b", "direktor"), (r"\braisi\b", "rais"),
    (r"\bo'rinbosari\b", "o'rinbosar"), (r"\bmenejeri\b", "menejer"), (r"\bkotibi\b", "kotib"),
    (r"\bboshqaruvi\b", "boshqaruv"), (r"\bislamic\b", "islamic"),
]


def norm(s: str) -> str:
    """Solishtirish kaliti: lotin, apostrof, kichik harf, qo'shtirnoqsiz, variantlar bir xil."""
    s = apos(lotin(s)).lower()
    s = re.sub(r"[«»\"“”„]", "", s)
    s = re.sub(r"[‐-―]", "-", s)
    s = re.sub(r"\s+", " ", s).strip(" .,;:-")
    for a, b in _VARIANT:
        s = re.sub(a, b, s)
    return s


# --- Naqshlar ---------------------------------------------------------------------------------
BOLINMA_KALIT = {
    "departament": r"departament(?:i|ining|iga|ida|idan|lari)?",
    "boshqarma": r"boshqarma(?:si|sining|siga|sida|sidan|lari)?",
    "bo'lim": r"bo'lim(?:i|ining|iga|ida|idan)?",
    "xizmat": r"xizmat(?:i|ining|iga|ida|idan)",
    "markaz": r"markaz(?:i|ining|iga|ida|idan)",
    "qo'mita": r"qo'mita(?:si|sining|siga|sida|sidan)?",
    "kengash": r"kengash(?:i|ining|iga|ida|idan)",
    "komissiya": r"komissiya(?:si|sining|siga|sida|sidan)",
    "guruh": r"guruh(?:i|ining|iga|ida)",
    "apparat": r"apparat(?:i|ining|iga)",
}
LAVOZIM_KALIT = (r"(?:direktor(?:i|ining|iga)?|boshlig'i|boshlig'ining|bosh menejer(?:i)?|menejer(?:i)?|"
                 r"rais(?:i|ining|iga)?|o'rinbosar(?:i|lari|ining)?|bosh mutaxassis(?:i)?|bosh buxgalter(?:i)?|"
                 r"bosh hisobchi(?:si)?|kotib(?:i|ining)?)")
SOZ = r"[A-Za-zÀ-ž'\-]+|\([A-Z]{2,5}\)"
TO_XTA = {"bank", "bankning", "bankda", "bankka", "bankdan", "mazkur", "ushbu", "tegishli", "vakolatli", "va",
          "yoki", "hamda", "bilan", "uchun", "bo'yicha", "tomonidan", "orqali", "keyin", "agar", "shu", "har",
          "bir", "barcha", "boshqa", "o'z", "ham", "esa", "bu", "deb", "the", "of", "ning", "nomidan"}
RX_KALIT = re.compile(r"\b(" + "|".join(BOLINMA_KALIT.values()) + r"|" + LAVOZIM_KALIT + r")\b", re.I)


def kalit_turi(soz: str) -> str:
    s = soz.lower()
    for t, rx in BOLINMA_KALIT.items():
        if re.fullmatch(rx, s):
            return t
    return "lavozim"


def nomzodlar_matndan(matn: str):
    """Matndan (nom, turi) nomzodlari: kalit so'zdan oldingi 1–8 so'z, bosh harfdan boshlab."""
    matn = apos(lotin(matn))
    matn = re.sub(r"<[^>]+>", " ", matn)
    for m in RX_KALIT.finditer(matn):
        old = matn[max(0, m.start() - 160):m.start()]
        old = re.split(r"[.;:!?\n|«»\"“”]|\s[–—-]\s", old)[-1]
        sozlar = re.findall(SOZ, old)[-8:]
        # bosh harfli birinchi so'zdan boshlaymiz (to'xtash so'zlarisiz)
        bosh = None
        for i, w in enumerate(sozlar):
            if w[0].isupper() and w.lower() not in TO_XTA:
                bosh = i
                break
        if bosh is None:
            continue
        nom = " ".join(sozlar[bosh:] + [m.group(1)])
        yield re.sub(r"\s+", " ", nom).strip(), kalit_turi(m.group(1).split()[-1])


# --- Manba fayllari va sanalar ------------------------------------------------------------------
def reestr_qatorlari(bank: Path):
    """hujjatlar_reestri.md: № → {raqami, sana, holat, bolinma, nom}."""
    f = bank / "04_Reestr/hujjatlar_reestri.md"
    d = {}
    if not f.exists():
        return d
    for q in f.read_text(encoding="utf-8").splitlines():
        c = [x.strip() for x in q.strip().strip("|").split("|")]
        if len(c) >= 8 and c[0].isdigit():
            d[c[0]] = {"nom": c[1], "raqami": c[3], "sana": c[4], "holat": c[6], "bolinma": c[7]}
    return d


def islomiy_hujjatlar(bank: Path):
    f = bank / "04_Reestr/islomiy_hujjatlar.jsonl"
    d = {}
    if f.exists():
        for q in f.read_text(encoding="utf-8").splitlines():
            if q.strip():
                j = json.loads(q)
                d[Path(j.get("manba", "")).name] = j
    return d


def _iso(sana: str) -> str:
    m = re.match(r"(\d{2})\.(\d{2})\.(\d{4})", sana or "")
    if m:
        return f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})", sana or "")
    return m.group(0) if m else ""


def manba_fayllari(bank: Path):
    """[(yo'l, nisbiy nom, sana ISO, holat, islomiy)] — faqat shu bank papkasidan."""
    rq = reestr_qatorlari(bank)
    isl = islomiy_hujjatlar(bank)
    out = []
    for f in sorted((bank / "00_Conventional_documents").rglob("*.md")):
        nom = f.relative_to(bank).as_posix()
        m = re.match(r"(\d+)(?:-(\d+))?_", f.name)
        sana, holat = "", "reestr bilan bog'lanmagan"
        if m and m.group(1).lstrip("0") in rq:
            r = rq[m.group(1).lstrip("0")]
            sana, holat = _iso(r["sana"]), r["holat"] + f" (reestr №{m.group(1).lstrip('0')}, raqami {r['raqami']})"
            if m.group(2):  # o'zgartirish fayli
                fs = _iso(f.name)
                sana = fs or sana
                holat = "o'zgartirish, " + holat
        if not sana:
            sana = _iso(f.name)
        out.append((f, nom, sana, holat, False))
    for f in sorted((bank / "00_Islamic_documents").glob("*.md")):
        nom = f.relative_to(bank).as_posix()
        j = isl.get(f.name[:-3]) or isl.get(f.name)
        sana = _iso((j or {}).get("sana", "")) or _iso(f.name)
        holat = "loyiha (islomiy hujjat, bank tasdiqlamagan)"
        if "tuzilma" in f.name.lower():
            holat = "loyiha (islomiy tuzilma 1-variant, BRB-Q3)"
        out.append((f, nom, sana, holat, True))
    return out, rq


def matn(f: Path) -> str:
    try:
        return f.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return ""


# --- 1-bosqich: nomzodlar ----------------------------------------------------------------------
def nomzodlarni_yig(bank: Path):
    fayllar, rq = manba_fayllari(bank)
    nz = defaultdict(lambda: {"shakllar": defaultdict(int), "turi": "", "manbalar": set(), "soni": 0})
    for f, nom, sana, holat, isl in fayllar:
        for n, t in nomzodlar_matndan(matn(f)):
            k = norm(n)
            if len(k) < 6:
                continue
            e = nz[k]
            e["shakllar"][n] += 1
            e["turi"] = t
            e["manbalar"].add(nom)
            e["soni"] += 1
    for no, r in rq.items():
        for b in re.split(r",\s*", r["bolinma"]):
            if not b:
                continue
            k = norm(b)
            e = nz[k]
            e["shakllar"][b] += 1
            e["turi"] = e["turi"] or kalit_turi(b.split()[-1])
            e["manbalar"].add(f"04_Reestr/hujjatlar_reestri.md №{no}")
            e["soni"] += 1
    out = []
    for k, e in nz.items():
        out.append({"kalit": k, "turi": e["turi"], "soni": e["soni"],
                    "shakllar": dict(sorted(e["shakllar"].items(), key=lambda x: -x[1])),
                    "manbalar": sorted(e["manbalar"])})
    out.sort(key=lambda x: (-x["soni"], x["kalit"]))
    return out


# --- 2-bosqich: ko'rib chiqilgan ro'yxat --------------------------------------------------------
def _qidir_rx(shakl: str):
    """Shaklni matnda qidirish uchun regex: apostrof/qo'shimcha/variant farqlariga chidamli."""
    k = norm(shakl)
    qism = []
    for w in k.split():
        w = re.escape(w).replace("'", "'?")
        w = w.replace("komplayens", "kompla(?:y)?ens")
        qism.append(w + r"\w*")
    return re.compile(r"\b" + r"[\s«»\"“”-]+".join(qism), re.I)


def manbalarni_top(yozuv, fayllar, rq, kesh):
    shakllar = [yozuv["nom"]] + yozuv.get("variantlar", [])
    rxlar = [_qidir_rx(s) for s in shakllar]
    topildi = []
    for f, nom, sana, holat, isl in fayllar:
        t = kesh.setdefault(nom, norm_matn(matn(f)))
        n = sum(len(rx.findall(t)) for rx in rxlar)
        if n:
            topildi.append({"fayl": nom, "sana": sana, "holat": holat, "soni": n})
    for no, r in rq.items():
        for ustun, izoh in (("bolinma", "javobgar bo'linma"), ("nom", "hujjat nomi")):
            if any(rx.search(norm_matn(r[ustun])) for rx in rxlar):
                topildi.append({"fayl": f"04_Reestr/hujjatlar_reestri.md №{no} ({izoh})",
                                "sana": _iso(r["sana"]), "holat": r["holat"], "soni": 1})
    topildi.sort(key=lambda x: x["sana"], reverse=True)
    return topildi


def norm_matn(t: str) -> str:
    t = apos(lotin(t))
    t = re.sub(r"<[^>]+>", " ", t)
    t = t.replace("komplaens", "komplayens").replace("Komplaens", "Komplayens")
    return re.sub(r"\s+", " ", t)


TUR_TARTIB = ["organ", "kengash", "qo'mita", "komissiya", "departament", "boshqarma", "bo'lim", "xizmat",
              "markaz", "guruh", "lavozim"]


def royxat_md(bank: Path, yozuvlar):
    isl = [y for y in yozuvlar if y.get("islomiy") == "ha" and y["turi"] != "lavozim"]
    umm = [y for y in yozuvlar if y.get("islomiy") != "ha" and y["turi"] != "lavozim"]
    lav = [y for y in yozuvlar if y["turi"] == "lavozim"]
    L = [f"# {bank.name}: bo'linma va lavozim nomlari ro'yxati",
         "",
         f"> Yaratildi: `python3 scripts/bolinmalar.py {bank.relative_to(ILDIZ).as_posix()}` ({date.today().isoformat()}). "
         "Ko'rib chiqilgan ro'yxat manbasi — `bolinmalar.json`; avtomatik nomzodlar — `bolinmalar_nomzodlar.json`.",
         "> Qoida (BRB-Q46, U44): islomiy bo'linmalar — islomiy tuzilma 1-variant (BRB-Q3) va «BRB Islamic» departamenti "
         "nizomi loyihasi (BRB-Q9, BRB-Q25); qolganlari — bankning o'z ichki hujjatlari va reestrning «javobgar bo'linma» "
         "ustuni. Yozilishi farq qilsa — eng yangi amaldagi hujjat shakli. Ro'yxatda yo'q nom hujjatga faqat taklif "
         "sifatida yoziladi va to'q sariq (F4B084) bilan belgilanadi. Boshqa bank hujjatidan nom olinmaydi.",
         "> Bankning tasdiqlangan to'liq tashkiliy tuzilmasi bazada yo'q: ro'yxat faqat hujjatlarda uchragan nomlardan iborat; "
         "«Tarkibida» ustuni faqat matnda aniq yozilgan bo'lsa to'ldirilgan.",
         "",
         f"Jami: {len(yozuvlar)} (islomiy bo'linma/organ — {len(isl)}, umumiy bo'linma/organ — {len(umm)}, lavozim — {len(lav)})",
         ""]

    def jadval(sarlavha, ys):
        L.append(f"## {sarlavha} ({len(ys)})\n")
        L.append("| # | Rasmiy nom | Turi | Tarkibida | Variantlar | Manba(lar) (fayl, sana) | Islomiy | Izoh |")
        L.append("|---|---|---|---|---|---|---|---|")
        for i, y in enumerate(sorted(ys, key=lambda y: (TUR_TARTIB.index(y["turi"]) if y["turi"] in TUR_TARTIB else 99, y["nom"])), 1):
            mb = y.get("manbalar", [])
            mtxt = "; ".join(f"{m['fayl']} ({m['sana'] or 'sana yo\'q'})" for m in mb[:4])
            if len(mb) > 4:
                mtxt += f"; yana {len(mb) - 4} ta"
            if not mb:
                mtxt = "**manba topilmadi — tekshirilsin**"
            L.append(f"| {i} | {y['nom']} | {y['turi']} | {y.get('tarkibida', '')} | {', '.join(y.get('variantlar', []))} | "
                     f"{mtxt} | {y.get('islomiy', 'yo\'q')} | {y.get('izoh', '')} |")
        L.append("")

    jadval("Islomiy bo'linmalar va organlar", isl)
    jadval("Umumiy bo'linmalar va organlar", umm)
    jadval("Lavozimlar", lav)
    return "\n".join(L)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("bank", help="korxonalar/[BANK] papkasi")
    ap.add_argument("--nomzodlar", action="store_true", help="faqat bolinmalar_nomzodlar.json ni yoz")
    a = ap.parse_args()
    bank = Path(a.bank).resolve()
    if not (bank / "04_Reestr").is_dir():
        sys.exit(f"04_Reestr papkasi yo'q: {bank}")
    nz = nomzodlarni_yig(bank)
    fnz = bank / "04_Reestr/bolinmalar_nomzodlar.json"
    fnz.write_text(json.dumps(nz, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Nomzodlar: {len(nz)} → {fnz.relative_to(ILDIZ)}")
    if a.nomzodlar:
        return
    fj = bank / "04_Reestr/bolinmalar.json"
    if not fj.exists():
        print(f"⚠ {fj.relative_to(ILDIZ)} yo'q. Nomzodlarni ko'rib chiqib, yakuniy ro'yxatni shu faylga yozing "
              "(maydonlar: nom, turi, tarkibida, variantlar, islomiy, izoh), so'ng skriptni qayta ishga tushiring.")
        sys.exit(1)
    d = json.loads(fj.read_text(encoding="utf-8"))
    yozuvlar = d["yozuvlar"] if isinstance(d, dict) else d
    fayllar, rq = manba_fayllari(bank)
    kesh = {}
    topilmagan = []
    for y in yozuvlar:
        y["manbalar"] = manbalarni_top(y, fayllar, rq, kesh)
        if not y["manbalar"]:
            topilmagan.append(y["nom"])
    out = {"bank": bank.name, "yangilandi": date.today().isoformat(),
           "qoida": "BRB-Q46: faqat shu bank hujjatlaridan; ro'yxatda yo'q nom — F4B084", "yozuvlar": yozuvlar}
    fj.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    fmd = bank / "04_Reestr/bolinmalar.md"
    fmd.write_text(royxat_md(bank, yozuvlar), encoding="utf-8")
    print(f"Ro'yxat: {len(yozuvlar)} yozuv → {fmd.relative_to(ILDIZ)}, {fj.relative_to(ILDIZ)}")
    if topilmagan:
        print("⚠ Matnda manbasi topilmagan yozuvlar:", "; ".join(topilmagan))


if __name__ == "__main__":
    main()
