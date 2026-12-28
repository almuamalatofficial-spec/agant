#!/usr/bin/env python3
"""Barcha tekshirilgan hujjatlar uchun bitta o'zi yetarli graf HTML faylini yasaydi.
Ishlatish: python3 ilova/graf_html.py [-o ilova/sayt/islomiy-moliya-grafi.html]"""
import argparse, json, re, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import graf

ROOT = graf.ROOT

def nomlash(papka: Path):
    rel = papka.relative_to(ROOT / "korxonalar")
    q = rel.parts
    bank = q[0]
    paket = q[2] if len(q) > 2 else ""
    mahsulot = "/".join(q[3:]) if len(q) > 3 else ""
    return bank, paket, mahsulot

def qisqa(s, n=260):
    s = s or ""
    return s if len(s) <= n else s[:n] + "…"

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("-o", default=str(ROOT / "ilova/sayt/islomiy-moliya-grafi.html"))
    a = ap.parse_args()
    hujjatlar = []
    for f in sorted((ROOT / "korxonalar").glob("*/02_Hisobotlar/**/09a_topilmalar_qisqa.md")):
        papka = f.parent
        try:
            g = graf_qur = graf.graf_qur(papka)
        except Exception as e:
            print("xato:", papka, e); continue
        bank, paket, mahsulot = nomlash(papka)
        tug = []
        for t in g["tugunlar"]:
            d = {k: t.get(k) for k in ("id", "yorliq", "tur", "holat", "yol", "guruh") if t.get(k)}
            if t.get("iqtiboslar"):
                d["iq"] = [{"a": i.get("agentlar", ""), "t": qisqa(i.get("iqtibos"), 200), "h": i.get("holat", ""), "z": qisqa(i.get("izoh"), 200)} for i in t["iqtiboslar"]]
            if t.get("keltirgan"):
                d["k"] = [{"id": k.get("id"), "ism": k.get("ism", ""), "ag": k.get("agent", ""), "b": qisqa(k.get("band"), 80), "d": k.get("daraja", ""), "m": qisqa(k.get("muammo"))} for k in t["keltirgan"]]
            if t.get("topilmalar"):
                d["tp"] = t["topilmalar"]
            tug.append(d)
        top = {k: {"ism": v.get("ism", ""), "ag": v.get("agent", ""), "b": qisqa(v.get("band"), 80), "d": v.get("daraja", ""), "tu": v.get("turi", ""), "m": qisqa(v.get("muammo"))} for k, v in g["topilmalar"].items()}
        hujjatlar.append({"bank": bank, "paket": paket, "mahsulot": mahsulot, "yol": str(papka.relative_to(ROOT)),
                          "tugunlar": tug, "qirralar": [[e["from"], e["to"]] for e in g["qirralar"]],
                          "topilmalar": top, "stat": g["statistika"]})
        print(f"{paket}/{mahsulot}: {g['statistika']['tugunlar']} tugun")
    data = {"turlar": graf.TURLAR, "hujjatlar": hujjatlar}
    shablon = (Path(__file__).parent / "graf_shablon.html").read_text(encoding="utf-8")
    js = json.dumps(data, ensure_ascii=False)
    js = re.sub(r"[Ss]hariat[ -]auditor", "islomiy moliya auditori", js)
    js = re.sub(r"[Ss]hariat[ -]moslashtiruvchi", "moslashtiruvchi", js)
    js = re.sub(r"\bShariat", "Islomiy moliya", js); js = re.sub(r"\bshariat", "islomiy moliya", js)
    html = shablon.replace("/*__DATA__*/null", js.replace("</", "<\\/"))
    Path(a.o).write_text(html, encoding="utf-8")
    print("Yozildi:", a.o, round(len(html.encode()) / 1024), "KB")

if __name__ == "__main__":
    main()
