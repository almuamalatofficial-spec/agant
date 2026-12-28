#!/usr/bin/env python3
"""Majburiy bosqichlar nazorati: tasniflovchi KERAK degan bosqich bajarilmay keyingi qadamga o'tilmaydi.

    python3 scripts/bosqich_nazorati.py I/ --gacha 10      # ziddiyatlar/savollar oldidan (10 dan oldingi bosqichlar)
    python3 scripts/bosqich_nazorati.py I/ --gacha 11      # yakuniy-muharrir oldidan

Natija: har bir KERAK bosqich — BAJARILDI / YO'Q / O'TKAZILDI (foydalanuvchi qarori bilan).
Chiqish kodi 1 — kamida bitta KERAK bosqich natijasi yo'q va foydalanuvchi uni o'tkazib yuborishga rozilik bermagan.

    python3 scripts/bosqich_nazorati.py I/ --toza          # Toza fayl, ZIP va Drive oldidan (BRB-Q46)
    python3 scripts/bosqich_nazorati.py --paket PAKET/     # paketdagi har bir mahsulot/hujjat papkasi

Natija fayllari ish papkasi ichida rekursiv qidiriladi (masalan, I/SOT/02_huquqiy.md, I/Metodika/...).
--toza: tasnif nima desa ham 00_tasnif.md (0-bosqich) va 05_tuzilma.md (5-bosqich) MAJBURIY (+ ta'rifsiz qisqartma ogohlantirishi, U51), hamda
`scripts/nom_tekshir.py` I/06_Word/*Toza*.docx uchun toza chiqishi shart (belgilanmagan TOPILMADI/VARIANT yo'q).
--paket: 00_tasnif.md yoki 06_Word bor har bir papka --toza tartibida (+ KERAK bosqichlar, --gacha bilan) tekshiriladi.

Bosqichni o'tkazib yuborish faqat foydalanuvchining yozma qarori bilan: I/NN_qarorlar.md ga qator
    BOSQICH_OTKAZILDI: 9 | sabab: AAOIFI matni bazada yo'q | foydalanuvchi roziligi: 2026-11-23
Orkestrator bunday qatorni o'zi qaror qilib yozmaydi — faqat foydalanuvchi aniq aytgandan keyin.
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ILDIZ = Path(__file__).resolve().parent.parent

# bosqich -> natija fayli naqshlari (kamida bittasi bo'lishi kerak)
NATIJA = {
    "0": ["00_tasnif.md"],
    "1": ["01_ozgarishlar.md"],
    "2": ["02_huquqiy.md"],
    "3": ["03_shariat_audit.md"],
    "4": ["04_terminologiya.md"],
    "5": ["05_tuzilma.md"],
    "5.5": ["05_5_mijoz_himoyasi.md"],
    "6.1": ["06_1_*.md"], "6.2": ["06_2_*.md"], "6.3": ["06_3_*.md"], "6.4": ["06_4_*.md"],
    "6.5": ["06_5_*.md"], "6.6": ["06_6_*.md"], "6.7": ["06_7_*.md"], "6.8": ["06_8_*.md"], "6.9": ["06_9_*.md"],
    "7": ["07_metodologiya.md"],
    "7.2": ["07_2_hisob*.md"],
    "7.5": ["07_takrorlar.md"],
    "8": ["08_ichki_normativ.md"],
    "8.2": ["08_2_paket*.md"],
    "8.5": ["08_5_mohiyat.md"],
    "8.7": ["08_7_xalqaro.md"],
    "9": ["09_aaoifi_nazorat.md"],
    "9.5": ["09_5_iqtiboslar.md", "09_5_iqtibos*.md"],
    "9.7": ["09_7_orinlilik.md"],
    "10": ["10_savollar.json"],
    "10.1": ["10_1_tavsiyalar.json"],  # U53: savollarga tavsiya (IMK/Yurist/Bank) — 10 KERAK bo'lsa majburiy
    "10.5": ["10_5_kengash_xulosasi.md"],
    "11": ["11_tahrirlar.json"],
    "11.5": ["11b_til_nazorati.md"],
}

AGENT_BOSQICH = {
    "tasniflovchi": "0", "shariat-moslashtiruvchi": "1", "huquqiy-tekshiruvchi": "2", "shariat-auditor": "3",
    "terminolog": "4", "tuzilma-tekshiruvchi": "5", "mijoz-himoyasi": "5.5",
    "soha-risk": "6.1", "soha-komplayens": "6.2", "soha-audit": "6.3", "soha-buxgalteriya": "6.4",
    "soha-gazna": "6.5", "soha-soliq": "6.6", "soha-operatsion": "6.7", "soha-garov-sugurta": "6.8",
    "soha-prudensial": "6.9", "metodolog": "7", "hisob-tekshiruvchi": "7.2", "takror-tozalovchi": "7.5",
    "ichki-normativ-tekshiruvchi": "8", "paket-muvofiqligi": "8.2", "mohiyat-tekshiruvchi": "8.5", "xalqaro-ekspert": "8.7",
    "aaoifi-nazoratchi": "9", "iqtibos-tekshiruvchi": "9.5", "orinlilik-nazoratchi": "9.7", "savol-yiguvchi": "10", "kengash-xulosachi": "10.5",
    "yakuniy-muharrir": "11",
}


def kerakli(tasnif: Path):
    """Tasnif jadvalidan KERAK bosqichlar. Bosqich raqami bo'lmasa — agent nomidan aniqlanadi."""
    out = {}
    for q in tasnif.read_text(encoding="utf-8").splitlines():
        if not q.strip().startswith("|"):
            continue
        c = [x.strip() for x in q.strip().strip("|").split("|")]
        holat = next((x for x in c if re.fullmatch(r"(?i)kerak( emas)?", x)), None)
        if not holat or holat.lower() != "kerak":
            continue
        agent = next((x for x in c if x.strip("` *") in AGENT_BOSQICH), None)
        b = next((x for x in c if re.fullmatch(r"\d+(?:\.\d+)?", x)), None)
        if agent:
            b = b or AGENT_BOSQICH[agent.strip("` *")]
        if b:
            out[b] = (agent or "").strip("` *")
    if "10" in out:  # U53: savollar bo'lsa, tavsiyalar ham majburiy
        out.setdefault("10.1", "xalqaro-ekspert / huquqiy-tekshiruvchi / ichki-normativ-tekshiruvchi")
    return list(out.items())


def _rglob(I: Path, naqsh: str):
    """Ish papkasi ichida rekursiv qidiruv (asl manbalar papkalari — 00_asl* — hisobga olinmaydi)."""
    return sorted(f for f in I.rglob(naqsh) if not any(q.startswith("00_asl") for q in f.relative_to(I).parts[:-1]))


def otkazilganlar(I: Path):
    d = {}
    for f in [I / "NN_qarorlar.md"] + [x for x in _rglob(I, "NN_qarorlar.md") if x != I / "NN_qarorlar.md"]:
        if not f.exists():
            continue
        for q in f.read_text(encoding="utf-8").splitlines():
            m = re.search(r"BOSQICH_OTKAZILDI:\s*([\d.]+)\s*\|(.*)", q)
            if m:
                d.setdefault(m.group(1), m.group(2).strip())
    return d


def aaoifi_holati():
    """AAOIFI standartlari matni bazada bormi (mundarija emas, standart matni)."""
    p = ILDIZ / "bilim/00-umumiy/aaoifi"
    standart = [f for f in p.rglob("*.md") if re.match(r"(SS|FAS|GS|AS|ES)-\d+", f.stem)]
    return len(standart)


def kalit(b):
    return tuple(int(x) for x in b.split("."))


def tasnif_fayli(I: Path):
    f = I / "00_tasnif.md"
    if f.exists():
        return f
    bor = _rglob(I, "00_tasnif.md")
    return bor[0] if bor else None


def bank_papkasi(I: Path):
    for q in [I.resolve()] + list(I.resolve().parents):
        if q.parent.name == "korxonalar":
            return q
    return None


def kerak_tekshir(I: Path, tasnif: Path, gacha, otk):
    """[(bosqich, agent, holat, izoh)], xato soni."""
    qatorlar, xato = [], 0
    for b, agent in sorted(kerakli(tasnif), key=lambda x: kalit(x[0])):
        if gacha is not None and kalit(b) >= gacha:
            continue
        naqsh = NATIJA.get(b, [])
        bor = sorted({f.relative_to(I).as_posix() for n in naqsh for f in _rglob(I, n)})
        if bor:
            holat, izoh = "BAJARILDI", ", ".join(bor[:3])
        elif b in otk:
            holat, izoh = "O'TKAZILDI", otk[b]
        else:
            holat, izoh = "YO'Q", "natija fayli yo'q: " + ", ".join(naqsh)
            if b == "9" and aaoifi_holati() == 0:
                izoh += " — AAOIFI standartlari matni bilim bazasida yo'q (bilim/00-umumiy/aaoifi/README.md): foydalanuvchiga ayt"
            xato += 1
        qatorlar.append((b, agent, holat, izoh))
    return qatorlar, xato


def toza_tekshir(I: Path, otk, bank=None):
    """--toza: 0 va 5 bosqich majburiy + Toza docx nomlari. [(tekshiruv, holat, izoh)], xato soni."""
    qatorlar, xato = [], 0
    for b, nom in (("0", "00_tasnif.md"), ("5", "05_tuzilma.md")):
        bor = [f.relative_to(I).as_posix() for f in _rglob(I, nom)]
        if bor:
            qatorlar.append((f"{b}-bosqich ({nom})", "BAJARILDI", ", ".join(bor[:3])))
        elif b in otk:
            qatorlar.append((f"{b}-bosqich ({nom})", "O'TKAZILDI", otk[b]))
        else:
            qatorlar.append((f"{b}-bosqich ({nom})", "YO'Q", "majburiy (paket va qisqartirilgan tartibda ham)"))
            xato += 1
    toza = sorted((I / "06_Word").glob("*Toza*.docx")) if (I / "06_Word").is_dir() else []
    bank = bank or bank_papkasi(I)
    if not toza:
        qatorlar.append(("Nomlar (nom_tekshir)", "—", "06_Word/*Toza*.docx yo'q"))
    elif bank is None or not (Path(bank) / "04_Reestr/bolinmalar.json").exists():
        qatorlar.append(("Nomlar (nom_tekshir)", "YO'Q",
                         f"bolinmalar.json yo'q — avval: python3 scripts/bolinmalar.py {bank or '[BANK]'}"))
        xato += 1
    else:
        r = subprocess.run([sys.executable, str(ILDIZ / "scripts/nom_tekshir.py"), *map(str, toza), "--bank", str(bank),
                            "--json"], capture_output=True, text=True)
        try:
            d = json.loads(r.stdout)
            muammo = [(Path(f).name, q["nom"], q["holat"]) for f, qs in d["fayllar"].items() for q in qs
                      if q["holat"] != "MOS" and not q["belgilangan"].startswith("ha")]
        except (ValueError, KeyError):
            muammo = None
        if muammo is None:
            qatorlar.append(("Nomlar (nom_tekshir)", "XATO", (r.stderr or "nom_tekshir ishlamadi").strip()[-200:]))
            xato += 1
        elif muammo:
            namuna = "; ".join(f"{n} ({h})" for _, n, h in muammo[:4])
            qatorlar.append(("Nomlar (nom_tekshir)", "MUAMMO",
                             f"{len(toza)} ta Toza fayl, {len(muammo)} ta belgilanmagan nom: {namuna}"
                             + (" …" if len(muammo) > 4 else "")))
            xato += 1
        else:
            qatorlar.append(("Nomlar (nom_tekshir)", "TOZA", f"{len(toza)} ta Toza fayl"))
    if toza:  # U51: ta'rifsiz qisqartma — ogohlantirish (bloklamaydi)
        r = subprocess.run([sys.executable, str(ILDIZ / "scripts/qisqartma_tekshir.py"), *map(str, toza), "--json"],
                           capture_output=True, text=True)
        try:
            q = [(Path(f).name, x["soz"]) for f, xs in json.loads(r.stdout).items() for x in xs]
            qatorlar.append(("Qisqartma ta'rifi (qisqartma_tekshir)", "OGOHLANTIRISH" if q else "TOZA",
                             "; ".join(f"{s} ({n[:40]})" for n, s in q[:4]) + (" …" if len(q) > 4 else "") if q else
                             "ta'rifsiz qisqartma yo'q"))
        except ValueError:
            qatorlar.append(("Qisqartma ta'rifi (qisqartma_tekshir)", "XATO", (r.stderr or "")[-200:]))
    return qatorlar, xato


def paket_papkalari(P: Path):
    out = []
    for d in sorted([P] + [x for x in P.rglob("*") if x.is_dir()]):
        if any(q.startswith("00_asl") for q in d.relative_to(P).parts):
            continue
        if (d / "00_tasnif.md").exists() or (d / "06_Word").is_dir():
            if not any(o in d.parents for o in out):
                out.append(d)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ish_papkasi", nargs="?")
    ap.add_argument("--gacha", default=None, help="shu raqamdan OLDINGI bosqichlarni tekshir")
    ap.add_argument("--toza", action="store_true", help="Toza fayl/ZIP/Drive oldidan: 00 va 05 majburiy + nom_tekshir")
    ap.add_argument("--paket", help="paket papkasi: har bir mahsulot/hujjat papkasini --toza tartibida tekshirish")
    ap.add_argument("--bank", help="korxonalar/[BANK] (berilmasa yo'ldan aniqlanadi)")
    a = ap.parse_args()

    if a.paket:
        P = Path(a.paket)
        gacha = kalit(a.gacha) if a.gacha else None
        print(f"# Paket nazorati: {P.name} (--toza{' --gacha ' + a.gacha if a.gacha else ''})\n")
        print("| Papka | 0 tasnif | 5 tuzilma | KERAK bosqichlar | Nomlar (Toza docx) | Natija |")
        print("|---|---|---|---|---|---|")
        jami, tafsilot = 0, []
        for I in paket_papkalari(P):
            otk = otkazilganlar(I)
            tq, tx = toza_tekshir(I, otk, a.bank)
            tasnif = tasnif_fayli(I)
            if tasnif:
                kq, kx = kerak_tekshir(I, tasnif, gacha, otk)
                yoq = [b for b, _, h, _ in kq if h == "YO'Q"]
                ktxt = (f"{sum(1 for x in kq if x[2] == 'BAJARILDI')} bajarildi, "
                        f"{sum(1 for x in kq if x[2] == chr(79) + chr(39) + 'TKAZILDI')} o'tkazildi"
                        + (f", YO'Q: {', '.join(yoq)}" if yoq else ""))
            else:
                kq, kx, ktxt = [], 0, "tasnif yo'q"
            x = tx + kx
            jami += x
            nomi = I.relative_to(P).as_posix() or "."
            print(f"| {nomi} | {tq[0][1]} | {tq[1][1]} | {ktxt} | {tq[2][1]}: {tq[2][2]} | {'⛔' if x else '✅'} |")
            if x:
                tafsilot.append((nomi, [q for q in kq if q[2] == "YO'Q"],
                                 [q for q in tq if q[1] not in ("BAJARILDI", "O'TKAZILDI", "TOZA", "—")]))
        print()
        for nomi, kq, tq in tafsilot:
            print(f"- **{nomi}**: " + "; ".join([f"{b} ({ag}) — {iz}" for b, ag, _, iz in kq]
                                                 + [f"{n} — {h}: {iz}" for n, h, iz in tq]))
        print()
        if jami:
            print(f"⛔ {jami} ta muammo. Toza fayl, ZIP va Drive'ga yuklash TO'XTATILADI: yetishmagan bosqichni bajar yoki "
                  f"foydalanuvchi roziligini NN_qarorlar.md ga yoz; nomlarni bolinmalar.md bo'yicha tuzat yoki F4B084 bilan belgila.")
            sys.exit(1)
        print("✅ Paketdagi barcha papkalar tayyor.")
        return

    if not a.ish_papkasi:
        ap.error("ish_papkasi yoki --paket kerak")
    I = Path(a.ish_papkasi)
    otk = otkazilganlar(I)
    if a.toza:
        tq, tx = toza_tekshir(I, otk, a.bank)
        tasnif = tasnif_fayli(I)
        kq, kx = kerak_tekshir(I, tasnif, kalit(a.gacha), otk) if (tasnif and a.gacha) else ([], 0)
        print(f"# Toza oldidan nazorat: {I.name}\n")
        print("| Tekshiruv | Holat | Izoh |\n|---|---|---|")
        for n, h, iz in tq:
            print(f"| {n} | {h} | {iz} |")
        for b, ag, h, iz in kq:
            print(f"| {b} {ag} | {h} | {iz} |")
        print()
        if tx + kx:
            print(f"⛔ {tx + kx} ta muammo. Toza fayl berilmaydi, ZIP yig'ilmaydi, Drive'ga yuklanmaydi.")
            sys.exit(1)
        print("✅ Toza fayl, ZIP va Drive uchun to'siq yo'q.")
        return

    tasnif = tasnif_fayli(I)
    if tasnif is None:
        print("YO'Q: 00_tasnif.md — avval tasniflovchi ishga tushirilsin")
        sys.exit(1)
    gacha_str = a.gacha or "99"
    kq, xato = kerak_tekshir(I, tasnif, kalit(gacha_str), otk)
    print(f"# Bosqichlar nazorati: {I.name} (--gacha {gacha_str})\n")
    print("| Bosqich | Agent | Holat | Izoh |\n|---|---|---|---|")
    for b, agent, holat, izoh in kq:
        print(f"| {b} | {agent} | {holat} | {izoh} |")
    print()
    if xato:
        print(f"⛔ {xato} ta KERAK bosqich bajarilmagan. Keyingi qadamga o'tilmaydi: ularni bajar yoki foydalanuvchidan "
              f"o'tkazib yuborishga rozilik ol va I/NN_qarorlar.md ga 'BOSQICH_OTKAZILDI: N | sabab | rozilik sanasi' yoz.")
        sys.exit(1)
    print("✅ Barcha KERAK bosqichlar bajarilgan yoki foydalanuvchi roziligi bilan o'tkazilgan.")


if __name__ == "__main__":
    main()
