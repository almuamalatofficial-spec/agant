/* «Hujjat ustida ish»: bitta mutaxassis bitta vaqtda — qaysi bandni o'qidi, manbani qaysi hujjatdan oldi, nimani yozdi yoki o'zgartirdi.
   Ma'lumot: agentlar.json, jonli.json, jonli_hujjat/<ish_id>.json (ikkala sahifa uchun umumiy kod).
   Bandlar, topilmalar, manbalar haqiqiy; ko'rsatish tezligi ko'rgazmali (agentlarning haqiqiy ish vaqti yozib olinmagan).
   Ishlatish: Ishxona.och(konteyner) — bo'lim ko'rsatilganda; Ishxona.yop() — yashirilganda. */
(() => {
"use strict";
const DARAJA = {KRITIK: "#c62828", YUQORI: "#e65100", "O'RTA": "#b88a00", PAST: "#607d8b"};
const RANGLAR = ["#1a73e8", "#d93025", "#188038", "#a142f4", "#e8710a", "#12a4af", "#c5221f", "#9334e6", "#1e8e3e", "#f29900",
  "#185abc", "#b31412", "#137333", "#8430ce", "#c26401", "#007b83", "#a50e0e", "#681da8", "#0d652d", "#b06000",
  "#4285f4", "#ea4335", "#34a853", "#af5cf7", "#fa903e", "#24c1e0", "#ee675c", "#5bb974", "#c58af9"];
const JAVON = [
  {k: "aaoifi", nom: "AAOIFI standartlari va fatvolar", yol: "bilim/00-umumiy/aaoifi", rang: "#13906f", rx: /AAOIFI|\b(SS|FAS|GS|ASIFI)\s?\d|IIFA|DIR-\d|Shari.?ah standard/i},
  {k: "qonun", nom: "O'zR qonunlari va kodekslar", yol: "bilim/02-qonunchilik", rang: "#2f6fb5", rx: /O.RQ|Qonun|kodeks|\bFK\b|\bSK\b|\bPQ-|\bPF-|modda/i},
  {k: "mb", nom: "Markaziy bank normativlari", yol: "bilim/02-qonunchilik (MB)", rang: "#7a4fb0", rx: /\bMB\b|Markaziy bank|ro.yxat(ga olingan)? ?(raqami)? ?\d|son(li)? nizom/i},
  {k: "ichki", nom: "Bankning ichki hujjatlari", yol: "korxonalar/[BANK]", rang: "#d9822b", rx: /\[BANK\]|Ustav|reestr|siyosati|tartibi?\b|nizomi?\b|IMK qarori|Islomiy moliya kengashi qarori|bandlar?\b/i},
  {k: "qaror", nom: "Foydalanuvchi qarorlari va qoidalar", yol: "CLAUDE.md, FOYDALANUVCHI_QARORLARI", rang: "#b8961e", rx: /CLAUDE|\bU\d{1,2}\b/},
  {k: "metod", nom: "Metodika va nazorat ro'yxatlari", yol: "bilim/07-metodologiya, 00_tasnif", rang: "#64748b", rx: /orinlilik|tasnif|metodika|nazorat ro.yxati|Uslub/i},
  {k: "termin", nom: "Terminologiya", yol: "bilim/04-terminologiya", rang: "#c2410c", rx: /atama|lug.at|terminolog/i},
  {k: "hujjat", nom: "Hujjatning o'z matni", yol: "tekshirilayotgan hujjat", rang: "#5f6368", rx: null}
];
const BOSQ = {oqish: "bandni o'qiyapti", manba: "manbani tekshiryapti", yozish: "topilmani yozyapti", tugadi: "tugatdi"};
const DAV = {oqish: 1.3, manba: 1.8, yozish: 2.6, tanaffus: 0.6};
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const tekis = p => Array.isArray(p) ? p.map(tekis).filter(Boolean).join(" · ") : String(p ?? "");
const alias = n => String(n || "").replace(/^shariat-/, "islomiy-moliya-");
const norm = s => String(s).replace(/[‘’ʻʼ`´]/g, "'").replace(/[«»“”„]/g, '"').replace(/\s+/g, " ").trim();
const kamHarakat = matchMedia("(prefers-reduced-motion: reduce)").matches;

let K, AGL = [], AG = {}, KONV = [], ISH = [], H = null, joriy = null, tayyor = null;
let NAVBAT = [], ai = 0, fi = 0, faza = "oqish", ft = 0, tezlik = 1, pauza = false, ishla = false, raf = 0, oxirgi = 0;
let BANDEL = {}, faolBand = null, chiz = {kerak: false};
const $q = (s, el = K) => el.querySelector(s);

/* ---------------- ma'lumot ---------------- */
function yukla() {
  return tayyor || (tayyor = Promise.all([fetch("agentlar.json").then(r => r.json()), fetch("jonli.json", {cache: "no-store"}).then(r => r.json())])
    .then(([a, j]) => {
      AGL = a.agentlar; KONV = a.konveyer || [];
      AGL.forEach((x, i) => { x._rang = RANGLAR[i % RANGLAR.length]; AG[x.nom] = x; AG[alias(x.nom)] = x; });
      ISH = (j.ishlar || []).filter(i => i.matn !== null);
    }));
}
const agentOl = n => AG[n] || AG[alias(n)];
const bosh = a => (a.ism || a.nom).split(/\s+/).map(s => s[0]).join("").slice(0, 2).toUpperCase();
const ism1 = a => (a.ism || a.nom).split(/\s+/)[0];
function javonlar(manba) {
  const m = String(manba || "").trim(); if (!m) return ["hujjat"];
  const l = JAVON.filter(j => j.rx && j.rx.test(m)).map(j => j.k);
  return (l.length ? l : ["hujjat"]).slice(0, 2);
}
const JV = k => JAVON.find(j => j.k === k);
function tahrirAjrat(t) {
  const m = String(t || "").match(/O.chirildi:\s*[«"“]([\s\S]*?)[»"”]\s*(?:→|->)\s*Kiritildi:\s*[«"“]([\s\S]*?)[»"”](?:\s|$|[.;,])/);
  return m ? {eski: m[1], yangi: m[2]} : null;
}

/* ---------------- navbat: tekshiruvda qatnashgan agentlar, konveyer tartibida ---------------- */
function navbatQur(ish, h) {
  const top = {}, tartib = {};
  (h.bandlar || []).forEach((b, i) => { tartib[b.id] = i; });
  for (const f of h.topilmalar || []) { const a = agentOl(f.agent); if (a) (top[a.nom] = top[a.nom] || []).push(f); }
  const holat = {};
  for (const st of ish.bosqichlar || []) for (const k of st.kartalar || []) { const a = agentOl(k.agent); if (a) holat[a.nom] = {h: k.holat, jami: (k.natija || {}).jami, st: st.sarlavha}; }
  const tart = [];
  for (const st of KONV) for (const n of st.agentlar || []) { const a = agentOl(n); if (a && !tart.includes(a)) tart.push(a); }
  for (const a of AGL) if (!tart.includes(a)) tart.push(a);
  return tart.filter(a => (top[a.nom] || []).length || (holat[a.nom] && holat[a.nom].h === "tugadi"))
    .map(a => ({a, st: holat[a.nom]?.st || "", jami: holat[a.nom]?.jami,
      f: (top[a.nom] || []).slice().sort((x, y) => (tartib[(x.bandlar || [])[0]] ?? 1e9) - (tartib[(y.bandlar || [])[0]] ?? 1e9))
        .map(f => Object.assign(f, {_jv: javonlar(f.manba), _th: f.turi === "TAHRIR" ? tahrirAjrat(f.tavsiya) : null}))}));
}

/* ---------------- qobiq ---------------- */
function qobiq() {
  K.innerHTML = `
  <div class="ix-tepa">
    <label class="ix-tl"><span>Hujjat</span><select class="ix-ish" aria-label="Tekshirilgan hujjat"></select></label>
    <div class="ix-tug">
      <button class="ix-old" type="button" title="Oldingi topilma">◀ Oldingi</button>
      <button class="ix-play" type="button">❚❚ To'xtat</button>
      <button class="ix-kel" type="button" title="Keyingi topilma">Keyingi ▶</button>
      <span class="ix-tez" role="group" aria-label="Tezlik"><button type="button" data-t="0.6" aria-pressed="false">Sekin</button><button type="button" data-t="1" aria-pressed="true">1×</button><button type="button" data-t="2" aria-pressed="false">2×</button><button type="button" data-t="4" aria-pressed="false">4×</button></span>
      <label class="ix-avto"><input type="checkbox" class="ix-navbat" checked> keyingi agentga o'tish</label>
    </div>
  </div>
  <div class="ix-jamoa" role="tablist" aria-label="Mutaxassislar"></div>
  <p class="ix-izoh-m"></p>
  <div class="ix-asosiy">
    <aside class="ix-chap">
      <section class="ix-agent"></section>
      <section class="ix-manba-q"><h4>Manba qayerdan olindi</h4><div class="ix-javonlar"></div></section>
      <section class="ix-jurnal-q"><h4>Ish jurnali</h4><ol class="ix-jurnal"></ol></section>
    </aside>
    <div class="ix-varaq-joy"><div class="ix-ustun-bosh"><span>Hujjat</span><span>Agent yozgan topilmalar</span></div><div class="ix-varaq"><div class="ix-matn"></div><div class="ix-hoshiya"></div></div></div>
    <svg class="ix-chiziqlar" aria-hidden="true"></svg>
  </div>`;
  const sel = $q(".ix-ish");
  sel.innerHTML = ISH.map(i => `<option value="${esc(i.id)}">${esc(i.nom)}${i.bank ? " · " + esc(i.bank) : ""}${i.sana ? " · " + esc(i.sana) : ""}${(i.ishlayapti | 0) > 0 ? " · JONLI" : ""}</option>`).join("");
  sel.addEventListener("change", () => ishOch(sel.value));
  $q(".ix-play").addEventListener("click", () => { pauza = !pauza; tugma(); });
  $q(".ix-kel").addEventListener("click", () => qadam(1));
  $q(".ix-old").addEventListener("click", () => qadam(-1));
  K.querySelectorAll(".ix-tez button").forEach(b => b.addEventListener("click", () => { tezlik = +b.dataset.t; K.querySelectorAll(".ix-tez button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); }));
  $q(".ix-jamoa").addEventListener("click", e => { const b = e.target.closest(".ix-ag"); if (b) agentTanla(+b.dataset.i, 0); });
  $q(".ix-jurnal").addEventListener("click", e => { const b = e.target.closest("li[data-i]"); if (b) fiQoy(+b.dataset.i); });
  $q(".ix-hoshiya").addEventListener("click", e => { const b = e.target.closest(".ix-karta[data-i]"); if (b) fiQoy(+b.dataset.i); });
  $q(".ix-varaq-joy").addEventListener("scroll", () => { chiz.kerak = true; }, {passive: true});
  addEventListener("resize", () => { if (K) joylash(); });
}
function tugma() { $q(".ix-play").textContent = pauza ? "▶ Davom" : "❚❚ To'xtat"; }

/* ---------------- ish ---------------- */
async function ishOch(id) {
  const ish = ISH.find(i => i.id === id) || ISH[0]; if (!ish) return;
  joriy = ish; $q(".ix-ish").value = ish.id;
  $q(".ix-matn").innerHTML = `<p class="ix-m">Hujjat yuklanmoqda…</p>`;
  let h = null;
  try { h = await (await fetch(`jonli_hujjat/${encodeURIComponent(ish.id)}.json?v=${encodeURIComponent((ish.matn || {}).v || "")}`, {cache: "no-store"})).json(); } catch (e) { h = null; }
  if (joriy !== ish) return;
  H = h || {nom: ish.nom, bandlar: [], topilmalar: []};
  H.bmap = Object.fromEntries((H.bandlar || []).map(b => [b.id, b]));
  NAVBAT = navbatQur(ish, H);
  $q(".ix-izoh-m").innerHTML = ((ish.ishlayapti | 0) > 0 ? `<b class="ix-jonli">● JONLI</b> Bu hujjat hozir tekshirilmoqda; tugagan mutaxassislar ko'rsatiladi. ` : "") +
    `Mutaxassislar konveyer tartibida birma-bir ko'rsatiladi. Istalgan mutaxassisni bosib, faqat uning ishini ko'rish mumkin. Bandlar, topilmalar va manbalar haqiqiy; ko'rsatish tezligi ko'rgazmali.`;
  $q(".ix-jamoa").innerHTML = NAVBAT.map((n, i) => `<button type="button" role="tab" class="ix-ag" data-i="${i}" style="--r:${n.a._rang}" title="${esc((n.a.ism || n.a.nom) + " — " + (n.a.vazifa || ""))}">
    <span class="ix-av">${esc(bosh(n.a))}</span><span class="ix-agm"><b>${esc(ism1(n.a))}</b><em>${esc(n.a.vazifa || "")}</em></span><span class="ix-son">${n.f.length}</span></button>`).join("") || `<p class="ix-m">Bu hujjat bo'yicha mutaxassis natijasi yo'q.</p>`;
  matnChiz();
  if (NAVBAT.length) agentTanla(0, 0);
}
function matnChiz() {
  const b0 = (H.bandlar || []);
  $q(".ix-matn").innerHTML = b0.length ? b0.map(b => {
    const m = tekis(b.p), r = b.r && !m.startsWith(b.r) && !m.startsWith(String(b.r).split(" ").pop()) ? `<span class="ix-br">${esc(b.r)}</span> ` : "";
    return `<div class="ix-band${b.h ? " ix-sar" : ""}" data-id="${esc(b.id)}">${r}<span class="ix-bm">${esc(m)}</span></div>`;
  }).join("") + `<div class="ix-band ix-bogsiz-b" data-id="__bogsiz" hidden><span class="ix-bm ix-m">Aniq bandga bog'lanmagan topilmalar</span></div>`
    : `<p class="ix-m">Hujjat matni eksport qilinmagan.</p><div class="ix-band ix-bogsiz-b" data-id="__bogsiz"><span class="ix-bm ix-m">Topilmalar</span></div>`;
  BANDEL = {}; faolBand = null;
  K.querySelectorAll(".ix-band").forEach(b => { BANDEL[b.dataset.id] = b; b._asl = b.querySelector(".ix-bm").textContent; });
}

/* ---------------- agent va qadamlar ---------------- */
const N = () => NAVBAT[ai];
const bandId = f => (f && (f.bandlar || [])[0] && BANDEL[f.bandlar[0]]) ? f.bandlar[0] : "__bogsiz";
const joyQ = f => String(f.joy || "").split(/[;(]/)[0].trim().slice(0, 50) || "hujjat";

function agentTanla(i, f) {
  if (!NAVBAT.length) return;
  ai = Math.max(0, Math.min(NAVBAT.length - 1, i));
  K.querySelectorAll(".ix-ag").forEach((b, j) => { b.setAttribute("aria-selected", String(j === ai)); b.classList.toggle("ix-tanlangan", j === ai); b.classList.toggle("ix-otgan", j < ai); });
  const tb = K.querySelector(".ix-ag.ix-tanlangan"), jm = $q(".ix-jamoa");
  if (tb) jm.scrollTo({left: tb.offsetLeft - jm.clientWidth / 2 + tb.offsetWidth / 2, behavior: kamHarakat ? "auto" : "smooth"});
  const n = N(), a = n.a;
  const ochiq = (a.manbalar || []).filter(m => m.mavjud !== false).map(m => m.yol);
  $q(".ix-agent").innerHTML = `
    <div class="ix-ab"><span class="ix-av ix-av-k" style="--r:${a._rang}">${esc(bosh(a))}</span>
      <div><b>${esc(a.ism || a.nom)}</b><small>${esc(n.st || a.guruh || "")}${a.staj ? " · tajriba " + esc(a.staj) : ""}</small></div></div>
    <p class="ix-vaz">${esc(a.vazifa || "")}</p>
    <details><summary>Ish uslubi va bilim bazasi</summary><p>${esc(String(a.tavsif || "").slice(0, 700))}</p>
      ${ochiq.length ? `<ul class="ix-bbl">${ochiq.slice(0, 12).map(y => `<li><code>${esc(y)}</code></li>`).join("")}</ul>` : ""}</details>
    <div class="ix-prog" style="--r:${a._rang}"><i></i></div><p class="ix-prog-m"></p>`;
  const ishlatilgan = {}; for (const f of n.f) for (const k of f._jv) ishlatilgan[k] = (ishlatilgan[k] || 0) + 1;
  $q(".ix-javonlar").innerHTML = JAVON.filter(j => ishlatilgan[j.k]).map(j => `<div class="ix-javon" data-k="${j.k}" style="--j:${j.rang}">
    <div class="ix-jb"><span class="ix-jik"></span><b>${esc(j.nom)}</b><em title="shu manbadan olingan topilmalar">${ishlatilgan[j.k]}</em></div><code>${esc(j.yol)}</code><div class="ix-joriy"></div></div>`).join("")
    || `<p class="ix-m">Bu mutaxassisning bandlarga bog'langan topilmasi yo'q${n.jami ? ` (hisobotda ${n.jami} ta)` : ""}.</p>`;
  $q(".ix-jurnal").innerHTML = n.f.map((f, i) => `<li data-i="${i}" style="--d:${DARAJA[f.daraja] || "#607d8b"}"><span class="ix-jn">${i + 1}</span><span><b>${esc(joyQ(f))}</b> <i>${esc(f.daraja || "")} · ${esc(f.turi || "")}</i><small>${esc(String(f.manba || "manba ko'rsatilmagan").slice(0, 90))}</small></span></li>`).join("")
    || `<li class="ix-m">Topilma yo'q: hujjatni ko'rib chiqdi.</li>`;
  /* hujjatni asl holiga qaytarish */
  for (const b of Object.values(BANDEL)) { const m = b.querySelector(".ix-bm"); if (m.children.length) m.textContent = b._asl; b.classList.remove("ix-faol", "ix-bor"); }
  if (BANDEL.__bogsiz) BANDEL.__bogsiz.hidden = !n.f.some(f => bandId(f) === "__bogsiz");
  $q(".ix-hoshiya").innerHTML = "";
  for (const f of n.f) BANDEL[bandId(f)]?.classList.add("ix-bor");
  $q(".ix-varaq").style.setProperty("--r", a._rang);
  fiQoy(f || 0);
}

/* 0..i-1 topilmalar yozilgan holat; i-topilma boshidan */
function fiQoy(i) {
  const n = N(); i = Math.max(0, Math.min(n.f.length, i));
  const hos = $q(".ix-hoshiya");
  [...hos.children].forEach(k => { if (+k.dataset.i >= i) k.remove(); });
  for (let j = 0; j < i; j++) karta(j, true);
  for (const b of Object.values(BANDEL)) { const m = b.querySelector(".ix-bm"); if (m.children.length) m.textContent = b._asl; }
  for (let j = 0; j < i; j++) trekla(n.f[j]);
  fi = i; ft = 0; faza = fi >= n.f.length ? "tugadi" : "oqish";
  joylash(); qadamChiz(true);
}
function qadam(d) {
  const n = N(); if (!n) return;
  if (d > 0) { if (fi < n.f.length) fiQoy(fi + 1); else if (ai < NAVBAT.length - 1) agentTanla(ai + 1, 0); }
  else if (faza !== "tugadi" && (faza !== "oqish" || ft > 0.4)) fiQoy(fi);
  else if (fi > 0) fiQoy(fi - 1);
  else if (ai > 0) agentTanla(ai - 1, NAVBAT[ai - 1].f.length);
}

function karta(i, tayyor) {
  const n = N(), f = n.f[i], hos = $q(".ix-hoshiya");
  const bor = hos.querySelector(`[data-i="${i}"]`); if (!f || bor) return bor;
  const th = f._th, d = document.createElement("article");
  d.className = "ix-karta"; d.dataset.i = i; d.dataset.band = bandId(f);
  d.style.setProperty("--r", n.a._rang); d.style.setProperty("--d", DARAJA[f.daraja] || "#607d8b");
  d.innerHTML = `<div class="ix-kb"><span class="ix-jn">${i + 1}</span><span class="ix-dar">${esc(f.daraja || "")}</span><span class="ix-tur">${esc(f.turi || "")}</span><small>${esc(joyQ(f))}</small></div>
    <p class="ix-muammo"></p>
    ${th ? `<p class="ix-diff"><del>${esc(th.eski)}</del> <ins>${esc(th.yangi)}</ins></p>` : f.tavsiya ? `<p class="ix-tav">${esc(String(f.tavsiya).slice(0, 300))}${String(f.tavsiya).length > 300 ? "…" : ""}</p>` : ""}
    <p class="ix-manba"><b>Manba:</b> ${esc(String(f.manba || "manba ko'rsatilmagan, hujjatning o'z bandlari").slice(0, 200))}</p>`;
  d.querySelector(".ix-muammo").textContent = tayyor ? String(f.muammo || "") : "";
  if (!tayyor) d.classList.add("ix-yozilmoqda", "ix-ochiq");
  const keyin = [...hos.children].find(k => +k.dataset.i > i); hos.insertBefore(d, keyin || null);
  return d;
}
function trekla(f) {
  const th = f && f._th; if (!th) return;
  const b = BANDEL[bandId(f)]; if (!b) return;
  const m = b.querySelector(".ix-bm"), e = norm(th.eski); if (e.length < 3) return;
  for (const nd of [...m.childNodes]) if (nd.nodeType === 3) {
    const t = norm(nd.textContent), j = t.indexOf(e); if (j < 0) continue;
    const fr = document.createElement("span");
    fr.innerHTML = esc(t.slice(0, j)) + `<del>${esc(t.slice(j, j + e.length))}</del><ins>${esc(th.yangi)}</ins>` + esc(t.slice(j + e.length));
    nd.replaceWith(...fr.childNodes); return;
  }
}

/* ---------------- joriy qadam ko'rinishi ---------------- */
function qadamChiz(yangi) {
  const n = N(), f = n.f[fi], tug = faza === "tugadi", bid = f && !tug ? bandId(f) : null;
  if (faolBand && faolBand !== bid) BANDEL[faolBand]?.classList.remove("ix-faol");
  if (bid) { BANDEL[bid].classList.add("ix-faol"); BANDEL[bid].dataset.faza = faza; }
  faolBand = bid;
  if (yangi && bid) { const joy = $q(".ix-varaq-joy"); joy.scrollTo({top: Math.max(0, BANDEL[bid].offsetTop - joy.clientHeight * 0.28), behavior: kamHarakat ? "auto" : "smooth"}); }
  let kur = $q(".ix-kur");
  if (!kur) { kur = document.createElement("span"); kur.className = "ix-kur"; kur.innerHTML = "<b></b>"; }
  if (bid) {
    if (kur.parentElement !== BANDEL[bid]) BANDEL[bid].prepend(kur);
    kur.style.setProperty("--r", n.a._rang);
    kur.querySelector("b").textContent = ism1(n.a) + " " + BOSQ[faza];
  } else kur.remove();
  K.querySelectorAll(".ix-javon").forEach(j => {
    const on = f && (faza === "manba" || faza === "yozish") && f._jv.includes(j.dataset.k);
    j.classList.toggle("ix-jfaol", !!on);
    const jr = j.querySelector(".ix-joriy");
    const html = on ? `<div>${faza === "manba" ? '<span class="ix-ayl"></span>' : "✓"}<span>${faza === "manba" ? "Tekshirilmoqda" : "Olindi"}: <b>${esc(String(f.manba || "hujjatning o'z bandlari").slice(0, 110) + (String(f.manba || "").length > 110 ? "…" : ""))}</b></span></div>` : "";
    if (jr._h !== html) { jr.innerHTML = html; jr._h = html; }
  });
  let oz = false;
  K.querySelectorAll(".ix-karta").forEach(k => { const on = +k.dataset.i === fi && !tug; if (k.classList.contains("ix-ochiq") !== on) { k.classList.toggle("ix-ochiq", on); oz = true; } });
  if (oz) joylash();
  K.querySelectorAll(".ix-jurnal li[data-i]").forEach(li => { const i = +li.dataset.i; li.className = i < fi ? "ix-tayyor" : i === fi && !tug ? "ix-hozir" : ""; });
  if (yangi) { const li = $q(".ix-jurnal li.ix-hozir"), jl = $q(".ix-chap"); if (li && jl) { const t = li.offsetTop - jl.clientHeight / 2; if (Math.abs(jl.scrollTop - t) > jl.clientHeight / 3) jl.scrollTo({top: t, behavior: "auto"}); } }
  const qs = {oqish: 1, manba: 2, yozish: 3}[faza] || 0;
  const p = n.f.length ? (Math.min(fi, n.f.length) + qs / 4) / n.f.length : 1;
  $q(".ix-prog i").style.width = (Math.min(1, p) * 100).toFixed(1) + "%";
  $q(".ix-prog-m").innerHTML = tug ? `<b>✓ Tugatdi:</b> ${n.f.length} ta topilma${n.jami && n.jami !== n.f.length ? ` (hisobotda ${n.jami} ta)` : ""}`
    : `<b>${fi + 1} / ${n.f.length}-topilma</b> · ${esc(BOSQ[faza])}`;
  chiz.kerak = true;
}
function joylash() {
  const hos = $q(".ix-hoshiya"); if (!hos || getComputedStyle(hos).position === "static") return;
  let y = 0;
  for (const d of hos.children) { const b = BANDEL[d.dataset.band]; const t = Math.max(b ? b.offsetTop : 0, y); d.style.top = t + "px"; y = t + d.offsetHeight + 10; }
  hos.style.height = y + "px"; chiz.kerak = true;
}
function chiziqlar() {
  chiz.kerak = false;
  const svg = $q(".ix-chiziqlar"), ota = $q(".ix-asosiy"), n = N(), f = n && n.f[fi];
  let h = "";
  if (f && faolBand && (faza === "manba" || faza === "yozish") && getComputedStyle(svg).display !== "none") {
    const o = ota.getBoundingClientRect(), joy = $q(".ix-varaq-joy").getBoundingClientRect(), b = BANDEL[faolBand].getBoundingClientRect();
    const kes = y => Math.min(joy.bottom - o.top - 8, Math.max(joy.top - o.top + 34, y));
    const by = kes(b.top - o.top + Math.min(b.height / 2, 22));
    if (faza === "manba") for (const k of f._jv) {
      const j = $q(`.ix-javon[data-k="${k}"]`); if (!j) continue;
      const jr = j.getBoundingClientRect(), x1 = jr.right - o.left, y1 = Math.max(10, Math.min(o.height - 10, jr.top - o.top + 20)), x2 = b.left - o.left - 6;
      h += `<path d="M${x1},${y1} C${x1 + 70},${y1} ${x2 - 70},${by} ${x2},${by}" stroke="${JV(k).rang}" class="ix-yq"/><circle cx="${x2}" cy="${by}" r="4.5" fill="${JV(k).rang}"/>`;
    }
    const k = faza === "yozish" && $q(`.ix-karta[data-i="${fi}"]`);
    if (k) {
      const kr = k.getBoundingClientRect(), x1 = b.right - o.left + 2, x2 = kr.left - o.left, y2 = kes(kr.top - o.top + 16);
      h += `<path d="M${x1},${by} C${x1 + 28},${by} ${x2 - 28},${y2} ${x2},${y2}" stroke="${n.a._rang}" class="ix-yy"/><circle cx="${x2}" cy="${y2}" r="4.5" fill="${n.a._rang}"/>`;
    }
  }
  if (svg._h !== h) { svg.innerHTML = h; svg._h = h; }
}

/* ---------------- kadr ---------------- */
function kadr(now) {
  if (!ishla) return;
  raf = requestAnimationFrame(kadr);
  const dt = Math.min(0.1, (now - (oxirgi || now)) / 1000); oxirgi = now;
  const n = N();
  if (n && !pauza) {
    ft += dt * tezlik;
    if (faza === "tugadi") {
      if (ft > 2 && ai < NAVBAT.length - 1 && $q(".ix-navbat").checked) agentTanla(ai + 1, 0);
      else if (ft > 2 && (ai >= NAVBAT.length - 1 || !$q(".ix-navbat").checked)) { pauza = true; tugma(); }
    } else if (faza === "oqish" && ft >= DAV.oqish) { faza = "manba"; ft = 0; qadamChiz(); }
    else if (faza === "manba" && ft >= DAV.manba) { faza = "yozish"; ft = 0; karta(fi, false); joylash(); qadamChiz(); }
    else if (faza === "yozish") {
      const f = n.f[fi], k = $q(`.ix-karta[data-i="${fi}"]`), m = String(f.muammo || ""), d = Math.min(3.4, DAV.yozish * (0.6 + m.length / 400));
      const p = Math.min(1, ft / d);
      if (k && k.classList.contains("ix-yozilmoqda")) {
        const el = k.querySelector(".ix-muammo"), t = m.slice(0, Math.ceil(m.length * p));
        if (el.textContent !== t) el.textContent = t;
        if (p >= 1) { k.classList.remove("ix-yozilmoqda"); trekla(f); joylash(); }
      }
      if (p >= 1 && ft >= d + DAV.tanaffus) { fi++; ft = 0; faza = fi >= n.f.length ? "tugadi" : "oqish"; qadamChiz(true); }
    }
  }
  if (chiz.kerak || faza === "manba" || faza === "yozish") chiziqlar();
}

async function och(k) {
  if (!K) {
    K = k; K.innerHTML = `<p class="ix-m">Yuklanmoqda…</p>`;
    try { await yukla(); } catch (e) { K.innerHTML = `<p class="ix-m">Ma'lumot yuklanmadi: ${esc(e.message)}</p>`; K = null; tayyor = null; return; }
    qobiq();
    if (!ISH.length) { $q(".ix-matn").innerHTML = `<p class="ix-m">Hozircha tekshirilgan hujjat yo'q.</p>`; return; }
    const jonli = ISH.find(i => (i.ishlayapti | 0) > 0);
    await ishOch((jonli || ISH[ISH.length - 1]).id);
  }
  if (!ishla) { ishla = true; oxirgi = 0; chiz.kerak = true; raf = requestAnimationFrame(kadr); }
}
function yop() { ishla = false; cancelAnimationFrame(raf); }
window.Ishxona = {och, yop};
})();
