# 06-soha/xalqaro — xalqaro islomiy bankchilik amaliyoti (xalqaro-ekspert, 8.7)

Bu papkaga xalqaro manbalar joylanadi: IFSB standartlari (IFSB-1 risk, IFSB-15 kapital, IFSB-17 asosiy prinsiplar va boshqalar), IIFM bosh kelishuvlari (MATP, vakala, muzoraba, Tahawwut), Bazel qo'mitasining islomiy moliyaga oid hujjatlari, regulyatorlarning islomiy darcha bo'yicha qo'llanmalari.
Bazada boshqa joyda mavjudlari: IFSB-10/31 (shariat boshqaruvi), IFSB-12 (likvidlik) — `grep -ril IFSB bilim/` bilan topiladi; Bazel — `bilim/06-soha/risk/manbalar/`.
PDF/DOCX matni yonidagi `.md` faylda (`python3 scripts/bazani_tayyorla.py`).

## pokiston/
Pokiston tajribasi (foydalanuvchi talabi): markaziy bankning islomiy bankchilik qo'llanmalari (an'anaviy banklardagi islomiy filiallar/darchalar, shariat boshqaruvi asoslari, fond boshqaruvi va foyda taqsimoti, mahsulot qo'llanmalari — kamayib boruvchi mushoraka va boshqalar), davlat ijara sukuklari, ribodan voz kechish bo'yicha o'tish rejasi. Fayllar shu papkaga yuklanadi.

## monzer_kahf/
Monzer Kahf (islom iqtisodchisi) qarashlarining bilim bazasi (U54): 00 indeks va qoidalar, 01–11 mavzular, 12 manbalar ([M01]–[M29], ishonch A/B/C). `promptlar/` — asl agent paketidagi tizim prompti, ish promptlari va sinov savollari (ma'lumot uchun). Arab yozuvi transliteratsiyaga almashtirilgan (U18). Baza Kahfning barcha asarlarini qamramaydi; muhim qarordan oldin asl PDF tekshirilsin. Asl PDF'lar mualliflik huquqi bilan himoyalangan — faqat ichki foydalanish uchun.

## nusratxojayev/
Xondamir Nusratxo'jayev (auditor, AAOIFI kengashining sobiq a'zosi) yondashuvining bilim bazasi (U54): `nusratxojayev-islomiy-moliya-bazasi.md` — 0.2 mavzu ko'rsatkichi, 2 fikrlash algoritmi, 3 asosiy qoidalar, 4 holatlar bazasi (154 holat, kodlari M, T, S, I, Q, K, V, B, N, Z), 5 tekshiruv ro'yxatlari, 6 O'zbekiston bozori, 7 fikri o'zgargan joylar, 8 audio javoblar va ochiq savollar. `promptlar/` — asl tizim prompti va sinov savollari. Baza 2026-yil dekabr holatiga; qonun, stavka va litsenziyalar rasmiy manbadan tekshiriladi.

## usmoniy/
Muftiy Muhammad Taqiy Usmoniy fatvolari, moliya kitobi va sukuk maqolasidan olingan hukm va qoidalar (U54): `usmoniy-bilimlar-bazasi.md` — A–L moliya va boshqa bo'limlar, holat belgilari (HUKM, QOIDA, TAVSIYA, SHAXSIY QARASH, DASTLABKI FIKR, IXTILOFLI, ZARURAT, VAQTGA BOG'LIQ, MA'LUMOT), W — qaysi mavzu qaysi kitobda, X — ehtiyot bo'linadigan ma'lumotlar, Y — manbalar va havolalar. Urducha havolalar foiz-kodlangan ko'rinishda (U18), havolalar ishlaydi. `promptlar/` — asl agent prompti. Bandlar qayta bayon qilingan; aniq iqtibos uchun asl matn ochiladi.

## azimov/
Hayotjon Azimov (shariat auditori va maslahatchi) ochiq kasbiy fikrlarining bilim bazasi (U54): `azimov-bilimlar-bazasi.md` — A asoslar, B islomiy darcha va mablag'larni ajratish, C qonunchilik, D shariat nazorati va audit, E ABS, F likvidlik, G mahsulotlar, H ijtimoiy moliya, I tokenizatsiya, J startap, K xalqaro tajriba, X ishlatilmaydigan (xato yoki noaniq) ma'lumotlar. Holat belgilari: FIKR, BAYON, SUBTITR, VAQTGA BOG'LIQ. `promptlar/` — asl agent prompti. Audit va tokenizatsiya bo'yicha fikri kasbiy manfaatiga bog'liq bo'lishi mumkin.

## fatvolar/
Xalqaro fatvolar va fiqh akademiyalari qarorlari (U55): `fatvolar/README.md`, IIFA moliyaviy qarorlari — `fatvolar/iifa/INDEKS.md`.

## Drive nusxasi (tiklash uchun)
`monzer_kahf/`, `nusratxojayev/`, `usmoniy/`, `azimov/` fayllari repoga kirmaydi. Ularning nusxasi Google Drive'da: `Tekshiruv/00_Umumiy/Xalqaro mutaxassislar/` (https://drive.google.com/drive/folders/1JhD0jkEnm3Tf341_o4o20yTWEGiruvIq). U yerda har bir mutaxassisning papkasi bor; `promptlar/` ichidagi fayllar nomi `promptlar - ` bilan boshlanadi. Yangi konteynerda shu papkadan qayta yuklab, nomdagi `promptlar - ` qismini `promptlar/` papkasiga aylantiring (2026-12-29 da yuklangan).
