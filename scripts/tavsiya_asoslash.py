#!/usr/bin/env python3
"""10.1-bosqich: savollarga tavsiya — kimga qarab asos manbasi (U53).

  IMK    -> xalqaro-ekspert: fatvolar (bazadagi fatvo va qarorlar, AAOIFI standartlarining shariy asoslar ilovasi)
            va xalqaro islomiy banklar tajribasi (IFSB, Fors ko'rfazi, Malayziya, Pokiston amaliyoti)
  Yurist -> huquqiy-tekshiruvchi: O'zbekiston qonunchiligi + bankning ichki hujjatlari
  Bank   -> ichki-normativ-tekshiruvchi: FAQAT bankning ichki hujjatlari (Ustav, siyosatlar, tartiblar,
            reestr, IMK va Boshqaruv qarorlari, FOYDALANUVCHI_QARORLARI) — Muallif, Boshqaruv, Komplaens,
            Risk, Buxgalteriya, G'azna va boshqa bank bo'linmalariga savollar

1) Vazifalarni ajratish (savol-yiguvchidan keyin):
   python3 scripts/tavsiya_asoslash.py ajrat I/10_savollar.json
   -> I/10_1_vazifa_IMK.json, I/10_1_vazifa_Yurist.json, I/10_1_vazifa_Bank.json (bo'sh guruh uchun fayl yo'q)

2) Agentlar javobini birlashtirish:
   python3 scripts/tavsiya_asoslash.py birlashtir I/10_savollar.json I/10_1_tavsiyalar.json
   10_1_tavsiyalar.json: [{"id": "S3", "yonalish": "IMK|Yurist|Bank", "variant": "A",
                           "tavsiya": "A variant: ...", "asos": "manba nomi, band/modda (bazadagi)"}]
   Asosi topilmasa: "tavsiya": "Tavsiya yo'q — asos topilmadi", "asos": "kerak: [qaysi manba]".
   Natija: 10_savollar.json da har savolga "tavsiyalar" (ro'yxat) va "tavsiya" (Word katagi uchun matn) yoziladi.
   Chiqish kodi 1 — biror savolning kerakli yo'nalishi bo'yicha tavsiyasi yoki asosi yo'q.

3) Tekshirish (10.5 va NN-2 oldidan):
   python3 scripts/tavsiya_asoslash.py tekshir I/10_savollar.json
"""
import json
import re
import sys
from pathlib import Path

AGENT = {"IMK": "xalqaro-ekspert", "Yurist": "huquqiy-tekshiruvchi", "Bank": "ichki-normativ-tekshiruvchi"}
YORLIQ = {  # Word katagidagi yorliq (insoniy, texnik belgisiz)
    "IMK": "Xalqaro amaliyot va fatvolar asosida",
    "Yurist": "Qonunchilik va bank hujjatlari asosida",
    "Bank": "Bank hujjatlari asosida",
}
TARTIB = ("IMK", "Yurist", "Bank")
TAVSIYA_YOQ = re.compile(r"(?i)^\s*tavsiya\s+yo'?q|^\s*tavsiya\s+yo‘q")


def yonalishlar(kimga: str):
    """Savolning 'kimga' maydonidan yo'nalishlar: IMK, Yurist, qolgan barcha bo'linmalar — Bank."""
    qismlar = [q.strip() for q in re.split(r"[,;/+]|\bva\b", kimga or "") if q.strip()]
    out = []
    for q in qismlar or ["Bank"]:
        ql = q.lower()
        if "imk" in ql or "shariat" in ql or ("kengash" in ql and "islom" in ql):
            y = "IMK"
        elif "yurist" in ql or "yuridik" in ql or "huquq" in ql:
            y = "Yurist"
        else:
            y = "Bank"
        if y not in out:
            out.append(y)
    return sorted(out, key=TARTIB.index)


def yukla(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def saqla(p, d):
    Path(p).write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def ajrat(savollar_yol):
    p = Path(savollar_yol)
    d = yukla(p)
    guruh = {y: [] for y in TARTIB}
    for s in d["savollar"]:
        for y in yonalishlar(s.get("kimga", "")):
            guruh[y].append({k: s.get(k) for k in ("id", "kimga", "bosqich", "band", "savol", "kontekst",
                                                    "variantlar", "bog'liq_topilmalar") if s.get(k) is not None})
    for y in TARTIB:
        f = p.parent / f"10_1_vazifa_{y}.json"
        if guruh[y]:
            saqla(f, {"yonalish": y, "agent": AGENT[y], "hujjat": d.get("hujjat"), "bank": d.get("bank"),
                      "savollar": guruh[y]})
            print(f"{y:6} -> {AGENT[y]:28} {len(guruh[y]):3} ta savol: {f}")
        elif f.exists():
            f.unlink()
    print("Har bir agent javobini I/10_1_tavsiyalar.json ga yig'ing, so'ng: "
          f"python3 scripts/tavsiya_asoslash.py birlashtir {savollar_yol} {p.parent / '10_1_tavsiyalar.json'}")


def katak_matni(tavsiyalar):
    qator = []
    for t in sorted(tavsiyalar, key=lambda x: TARTIB.index(x["yonalish"])):
        matn = t.get("tavsiya", "").strip()
        asos = t.get("asos", "").strip()
        bitta = len(tavsiyalar) == 1
        qator.append((matn if bitta else f"{YORLIQ[t['yonalish']]}: {matn}") + (f"\nAsos: {asos}" if asos else ""))
    return "\n\n".join(qator)


def muammolar(d):
    xato = []
    for s in d["savollar"]:
        bor = {t.get("yonalish"): t for t in s.get("tavsiyalar", []) or []}
        for y in yonalishlar(s.get("kimga", "")):
            t = bor.get(y)
            if not t or not (t.get("tavsiya") or "").strip():
                xato.append(f"{s.get('id')}: {y} tavsiyasi yo'q ({AGENT[y]})")
            elif not (t.get("asos") or "").strip():
                xato.append(f"{s.get('id')}: {y} tavsiyasining asosi yozilmagan")
    return xato


def birlashtir(savollar_yol, tavsiyalar_yol):
    d = yukla(savollar_yol)
    tv = yukla(tavsiyalar_yol)
    tv = tv.get("tavsiyalar", tv) if isinstance(tv, dict) else tv
    idlar = {s.get("id") for s in d["savollar"]}
    boglangan = {}
    for t in tv:
        if t.get("yonalish") not in AGENT:
            print(f"OGOHLANTIRISH: {t.get('id')} — noma'lum yo'nalish {t.get('yonalish')!r} (IMK|Yurist|Bank)")
            continue
        if t.get("id") not in idlar:
            print(f"OGOHLANTIRISH: {t.get('id')} — savollar ro'yxatida yo'q")
            continue
        boglangan.setdefault(t["id"], {})[t["yonalish"]] = t
    for s in d["savollar"]:
        kerak = yonalishlar(s.get("kimga", ""))
        s["tavsiyalar"] = [boglangan[s["id"]][y] for y in kerak if y in boglangan.get(s["id"], {})]
        if s["tavsiyalar"]:
            s["tavsiya"] = katak_matni(s["tavsiyalar"])
    saqla(savollar_yol, d)
    xato = muammolar(d)
    yoq = sum(1 for s in d["savollar"] for t in s.get("tavsiyalar", []) if TAVSIYA_YOQ.match(t.get("tavsiya", "")))
    print(f"{len(d['savollar'])} ta savol; {sum(len(s.get('tavsiyalar', [])) for s in d['savollar'])} ta tavsiya "
          f"biriktirildi; asos topilmagani: {yoq}")
    if xato:
        print("⛔ Tavsiyasi yoki asosi yetishmaydi:\n  " + "\n  ".join(xato))
        sys.exit(1)
    print("✅ Har bir savolga kerakli yo'nalish bo'yicha tavsiya va asos bor. Endi Word: "
          f"python3 scripts/word_vositalari.py savollar {savollar_yol} \"[I]/[hujjat] – Savollar ([sana]).docx\"")


def tekshir(savollar_yol):
    xato = muammolar(yukla(savollar_yol))
    if xato:
        print("⛔ 10.1-bosqich tugallanmagan:\n  " + "\n  ".join(xato))
        sys.exit(1)
    print("✅ 10.1: barcha savollarda tavsiya va asos bor")


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("ajrat", "birlashtir", "tekshir"):
        print(__doc__)
        sys.exit(2)
    {"ajrat": lambda: ajrat(sys.argv[2]),
     "birlashtir": lambda: birlashtir(sys.argv[2], sys.argv[3]),
     "tekshir": lambda: tekshir(sys.argv[2])}[sys.argv[1]]()
