/* «Hujjat ustida ish»: agentlar haqiqiy hujjat ustida rangli kursor bo'lib ishlaydi (ikkala sahifa uchun umumiy kod).
   Ma'lumot: agentlar.json, jonli.json, jonli_hujjat/<ish_id>.json.
   Bandlar, topilmalar va bosqichlar haqiqiy; ko'rsatish tezligi ko'rgazmali (agentlarning haqiqiy ish vaqti yozib olinmagan).
   Ishlatish: Ishxona.och(konteyner) — bo'lim ko'rsatilganda; Ishxona.yop() — yashirilganda. */
(() => {
"use strict";
const DARAJA = {KRITIK: "#c62828", YUQORI: "#e65100", "O'RTA": "#b88a00", PAST: "#607d8b"};
const RANGLAR = ["#1a73e8", "#d93025", "#188038", "#a142f4", "#e8710a", "#12a4af", "#c5221f", "#9334e6", "#1e8e3e", "#f29900",
  "#185abc", "#b31412", "#137333", "#8430ce", "#c26401", "#007b83", "#a50e0e", "#681da8", "#0d652d", "#b06000",
  "#4285f4", "#ea4335", "#34a853", "#af5cf7", "#fa903e", "#24c1e0", "#ee675c", "#5bb974", "#c58af9"];
const HOLAT = {kutadi: "navbatda", oqiyapti: "o'qiyapti", qidiryapti: "manba qidiryapti", yozyapti: "yozyapti", tugadi: "tugatdi", kerak_emas: "kerak emas", jonli: "hozir ishlayapti"};
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const tekis = p => Array.isArray(p) ? p.map(tekis).filter(Boolean).join(" · ") : String(p ?? "");
const alias = n => String(n || "").replace(/^shariat-/, "islomiy-moliya-");
const norm = s => String(s).replace(/[‘’ʻʼ`´]/g, "'").replace(/[«»“”„]/g, '"').replace(/\s+/g, " ").trim();
const JAVON = [
  {k: "aaoifi", nom: "AAOIFI standartlari va fatvolar", yol: "bilim/00-umumiy/aaoifi", rang: "#13906f", rx: /AAOIFI|\b(SS|FAS|GS|ASIFI)\s?\d|IIFA|DIR-\d|Shari.?ah standard/i},
  {k: "qonun", nom: "O'zR qonunlari va kodekslar", yol: "bilim/02-qonunchilik", rang: "#2f6fb5", rx: /O.RQ|Qonun|kodeks|\bFK\b|\bSK\b|\bPQ-|\bPF-|modda/i},
  {k: "mb", nom: "Markaziy bank normativlari", yol: "bilim/02-qonunchilik (MB)", rang: "#7a4fb0", rx: /\bMB\b|Markaziy bank|ro.yxat(ga olingan)? ?(raqami)? ?\d|son(li)? nizom/i},
  {k: "ichki", nom: "Bankning ichki hujjatlari", yol: "korxonalar/[BANK]", rang: "#d9822b", rx: /\[BANK\]|Ustav|reestr|siyosati|tartibi?\b|nizomi?\b|IMK qarori|Islomiy moliya kengashi qarori|bandlar?\b/i},
  {k: "qaror", nom: "Foydalanuvchi qarorlari va qoidalar", yol: "CLAUDE.md, FOYDALANUVCHI_QARORLARI", rang: "#b8961e", rx: /CLAUDE|\bU\d{1,2}\b|qaror(lar)?i? \(U/i},
  {k: "metod", nom: "Metodika va nazorat ro'yxatlari", yol: "bilim/07-metodologiya, 00_tasnif", rang: "#64748b", rx: /orinlilik|tasnif|metodika|nazorat ro.yxati|Uslub/i},
  {k: "termin", nom: "Terminologiya", yol: "bilim/04-terminologiya", rang: "#c2410c", rx: /atama|lug.at|terminolog/i},
  {k: "hujjat", nom: "Hujjatning o'z matni", yol: "tekshirilayotgan hujjat", rang: "#5f6368", rx: null}
];
function javonlar(manba) {
  const m = String(manba || "").trim(); if (!m) return ["hujjat"];
  const l = JAVON.filter(j => j.rx && j.rx.test(m)).map(j => j.k);
  return (l.length ? l : ["hujjat"]).slice(0, 2);
}
const kamHarakat = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $q = (s, el = K) => el.querySelector(s);

let K, AGL = [], AG = {}, KONV = [], ISH = [], H = null, J = [], joriy = null, tayyor = null;
let fok = null, pin = null, A = {}, vaqt = 0, tezlik = 1, pauza = false, evI = 0, ishla = false, raf = 0, oxirgi = 0, joylashKerak = false;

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
function tahrirAjrat(t) {
  const m = String(t || "").match(/O.chirildi:\s*[«"“]([\s\S]*?)[»"”]\s*(?:→|->)\s*Kiritildi:\s*[«"“]([\s\S]*?)[»"”](?:\s|$|[.;,])/);
  return m ? {eski: m[1], yangi: m[2]} : null;
}

/* ---------------- jadval: haqiqiy natijalardan ---------------- */
function jadvalQur(ish, h) {
  const ev = [], top = {}, tartib = {};
  (h.bandlar || []).forEach((b, i) => { tartib[b.id] = i; });
  for (const f of h.topilmalar || []) { const a = agentOl(f.agent); if (a) (top[a.nom] = top[a.nom] || []).push(f); }
  for (const k in top) top[k].sort((x, y) => (tartib[(x.bandlar || [])[0]] ?? 1e9) - (tartib[(y.bandlar || [])[0]] ?? 1e9));
  const ids = (h.bandlar || []).filter(b => !b.h).map(b => b.id);
  let T = 0.3;
  ev.bosqichlar = [];
  for (const st of ish.bosqichlar || []) {
    const kart = st.kartalar || [];
    for (const k of kart) if (agentOl(k.agent) && k.holat === "kerak_emas") ev.push({t: 0, k: "kerak_emas", a: agentOl(k.agent).nom});
    const ishchi = kart.filter(k => agentOl(k.agent) && (k.holat === "tugadi" || (top[agentOl(k.agent).nom] || []).length));
    const jonli = kart.filter(k => agentOl(k.agent) && k.holat === "ishlayapti");
    const jarayon = kart.filter(k => !agentOl(k.agent) && k.holat === "tugadi");
    if (!ishchi.length && !jonli.length && !jarayon.length) continue;
    ev.push({t: T, k: "bosqich", nom: st.sarlavha}); ev.bosqichlar.push({t: T, nom: st.sarlavha});
    let uz = 1.5;
    ishchi.forEach((k, ki) => {
      const a = agentOl(k.agent).nom, fl = top[a] || [];
      let t = T + ki * 0.25;
      ev.push({t, k: "boshla", a});
      const n = Math.min(5, ids.length);
      for (let i = 0; i < n; i++) ev.push({t: t + i * 0.5, k: "band", a, b: ids[Math.min(ids.length - 1, Math.floor(i * ids.length / n) + ki % 3)]});
      t += n * 0.5 + 0.2;
      fl.forEach((f, i) => {
        const tolik = i < 5, d = tolik ? Math.min(3.2, 1.2 + String(f.muammo || "").length / 140) : 0.3;
        ev.push({t, k: "band", a, b: (f.bandlar || [])[0] || null});
        const q = tolik ? 1.5 : 0.25;
        ev.push({t: t + 0.4, k: "qidir", a, f, d: q});
        ev.push({t: t + 0.4 + q, k: "yoz", a, f, d});
        t += 0.4 + q + d + (tolik ? 0.5 : 0.1);
      });
      ev.push({t, k: "tugadi", a, n: fl.length, jami: (k.natija || {}).jami});
      uz = Math.max(uz, t - T);
    });
    for (const k of jarayon) ev.push({t: T + 0.5, k: "jarayon", nom: st.sarlavha});
    for (const k of jonli) ev.push({t: T, k: "jonli", a: agentOl(k.agent).nom});
    T += uz + 0.8;
  }
  ev.sort((x, y) => x.t - y.t); ev.oxir = T;
  return ev;
}

/* ---------------- chizish ---------------- */
function qobiq() {
  K.innerHTML = `
  <div class="ix-tepa">
    <label class="ix-tl"><span>Hujjat</span><select class="ix-ish" aria-label="Tekshirilgan hujjat"></select></label>
    <div class="ix-tug">
      <button class="ix-play" type="button">❚❚ To'xtat</button>
      <button class="ix-qayta" type="button">↺ Qayta</button>
      <span class="ix-tez" role="group" aria-label="Tezlik"><button type="button" data-t="1" aria-pressed="true">1×</button><button type="button" data-t="2" aria-pressed="false">2×</button><button type="button" data-t="4" aria-pressed="false">4×</button></span>
      <label class="ix-avto"><input type="checkbox" checked> faol joyni kuzatish</label>
    </div>
  </div>
  <div class="ix-holat">
    <div class="ix-hozir" aria-live="polite"></div>
    <div class="ix-sanoq"></div>
  </div>
  <div class="ix-chiziq" title="Bosib kerakli joyga o'ting"><i></i><div class="ix-belgilar"></div></div>
  <p class="ix-izoh-m"></p>
  <div class="ix-jamoa" aria-label="Mutaxassislar"></div>
  <div class="ix-asosiy">
    <aside class="ix-baza" aria-label="Bilim bazasi"><div class="ix-bs">Bilim bazasi: agent manbani shu yerdan qidiradi</div><div class="ix-javonlar"></div></aside>
    <div class="ix-varaq-joy"><div class="ix-ustun-bosh"><span>Hujjat: agent o'qiyotgan band</span><span>Hoshiya: agent yozgan topilma</span></div><div class="ix-varaq"><div class="ix-matn"></div><div class="ix-hoshiya"></div></div></div>
    <svg class="ix-chiziqlar" aria-hidden="true"></svg>
  </div>`;
  $q(".ix-javonlar").innerHTML = JAVON.map(j => `<div class="ix-javon" data-k="${j.k}" style="--j:${j.rang}"><div class="ix-jb"><span class="ix-jik"></span><b>${esc(j.nom)}</b><em>0</em></div><code>${esc(j.yol)}</code><div class="ix-qidiruv"></div><ul class="ix-topildi"></ul></div>`).join("");
  const sel = $q(".ix-ish");
  sel.innerHTML = ISH.map(i => `<option value="${esc(i.id)}">${esc(i.nom)}${i.bank ? " · " + esc(i.bank) : ""}${i.sana ? " · " + esc(i.sana) : ""}${(i.ishlayapti | 0) > 0 ? " · JONLI" : ""}</option>`).join("");
  sel.addEventListener("change", () => ishOch(sel.value));
  $q(".ix-play").addEventListener("click", () => { if (evI >= J.length) qidir(0); pauza = !pauza; tugma(); });
  $q(".ix-qayta").addEventListener("click", () => { qidir(0); pauza = false; tugma(); });
  K.querySelectorAll(".ix-tez button").forEach(b => b.addEventListener("click", () => { tezlik = +b.dataset.t; K.querySelectorAll(".ix-tez button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); }));
  const ch = $q(".ix-chiziq");
  ch.addEventListener("click", e => { const r = ch.getBoundingClientRect(); qidir(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * J.oxir); });
  $q(".ix-jamoa").addEventListener("click", e => {
    const r = e.target.closest(".ix-ag"); if (!r) return;
    pin = pin === r.dataset.a ? null : r.dataset.a; if (pin) fok = pin; hammasiniYangila();
    const s = A[r.dataset.a], b = s && s.band && $q(`.ix-band[data-id="${CSS.escape(s.band)}"]`);
    if (b) b.scrollIntoView({block: "center", behavior: kamHarakat ? "auto" : "smooth"});
  });
  addEventListener("resize", () => { joylashKerak = true; });
}
function tugma() { $q(".ix-play").textContent = pauza ? "▶ Davom" : "❚❚ To'xtat"; }

function jamoaChiz(ish) {
  const qatnashadi = new Set();
  for (const st of ish.bosqichlar || []) for (const k of st.kartalar || []) { const a = agentOl(k.agent); if (a && k.holat !== "kerak_emas") qatnashadi.add(a.nom); }
  const html = [];
  for (const st of KONV) {
    const ag = (st.agentlar || []).map(agentOl).filter(a => a && qatnashadi.has(a.nom));
    if (!ag.length) continue;
    html.push(`<div class="ix-guruh"><div class="ix-gs">${esc(st.sarlavha.replace(/\s*\(.*$/, ""))}</div><div class="ix-gl">` + ag.map(a => `
      <button type="button" class="ix-ag" data-a="${esc(a.nom)}" data-h="kutadi" style="--r:${a._rang}" title="${esc((a.ism || a.nom) + " — " + (a.vazifa || ""))}">
        <span class="ix-av">${esc(bosh(a))}</span>
        <span class="ix-agm"><b>${esc(ism1(a))}</b><em class="ix-agh">navbatda</em></span>
      </button>`).join("") + `</div></div>`);
  }
  const yoq = AGL.length - qatnashadi.size;
  if (yoq > 0) html.push(`<p class="ix-yoq">yana ${yoq} ta mutaxassis bu hujjat uchun kerak emas edi</p>`);
  $q(".ix-jamoa").innerHTML = html.join("");
}

function matnChiz() {
  const bandlar = H.bandlar || [];
  $q(".ix-matn").innerHTML = (bandlar.length ? bandlar.map(b => {
    const m = tekis(b.p);
    return `<div class="ix-band${b.h ? " ix-sar" : ""}" data-id="${esc(b.id)}"><div class="ix-kursorlar"></div>${b.r && !m.startsWith(b.r) && !m.startsWith(String(b.r).split(" ").pop()) ? `<span class="ix-br">${esc(b.r)}</span> ` : ""}<span class="ix-bm">${esc(m)}</span></div>`;
  }).join("") : `<p class="ix-m">Bu ish uchun hujjat matni eksport qilinmagan.</p>`) + `<div class="ix-band ix-bogsiz-b" data-id="__bogsiz" hidden><div class="ix-kursorlar"></div><span class="ix-bm ix-m">Aniq bandga bog'lanmagan topilmalar</span></div>`;
  $q(".ix-hoshiya").innerHTML = "";
}

/* ---------------- ish ---------------- */
async function ishOch(id) {
  const ish = ISH.find(i => i.id === id) || ISH[0]; if (!ish) return;
  joriy = ish; $q(".ix-ish").value = ish.id;
  $q(".ix-matn").innerHTML = `<p class="ix-m">Hujjat yuklanmoqda…</p>`; $q(".ix-hoshiya").innerHTML = "";
  let h = null;
  try { h = await (await fetch(`jonli_hujjat/${encodeURIComponent(ish.id)}.json?v=${encodeURIComponent((ish.matn || {}).v || "")}`, {cache: "no-store"})).json(); } catch (e) { h = null; }
  if (joriy !== ish) return;
  H = h || {nom: ish.nom, bandlar: [], topilmalar: []};
  H.bmap = Object.fromEntries((H.bandlar || []).map(b => [b.id, b]));
  J = jadvalQur(ish, H);
  jamoaChiz(ish); matnChiz();
  $q(".ix-belgilar").innerHTML = J.bosqichlar.map(b => `<span style="left:${(b.t / J.oxir * 100).toFixed(2)}%" title="${esc(b.nom)}"></span>`).join("");
  $q(".ix-izoh-m").innerHTML = (ish.ishlayapti | 0) > 0
    ? `<b class="ix-jonli">● JONLI</b> Bu hujjat hozir tekshirilmoqda: tugagan bosqichlar qayta ko'rsatiladi, ishlayotgan mutaxassislar belgilangan.`
    : `Yozib olingan tekshiruv: bandlar, topilmalar va bosqichlar haqiqiy. Mutaxassislarning haqiqiy ish vaqti yozib olinmagan, shuning uchun ko'rsatish tezligi ko'rgazmali.`;
  qidir(0); pauza = false; tugma();
}
function tozala() {
  A = {};
  for (const a of AGL) A[a.nom] = {a, holat: "kutadi", band: null, f: null, n: 0, yoz: [], kart: null};
  K.querySelectorAll(".ix-band").forEach(b => { b.classList.remove("ix-faol"); b.querySelector(".ix-kursorlar").innerHTML = ""; b.style.removeProperty("--r"); });
  K.querySelectorAll(".ix-bm[data-asl]").forEach(m => { m.textContent = m.dataset.asl; m.removeAttribute("data-asl"); });
  $q(".ix-hoshiya").innerHTML = ""; $q(".ix-hozir").innerHTML = ""; $q(".ix-bogsiz-b") && ($q(".ix-bogsiz-b").hidden = true);
  K.querySelectorAll(".ix-javon").forEach(j => { j.classList.remove("ix-jfaol"); j.querySelector("em").textContent = "0"; j.querySelector(".ix-qidiruv").innerHTML = ""; j.querySelector(".ix-topildi").innerHTML = ""; j._n = 0; });
  evI = 0; vaqt = 0; fok = null;
}
function qidir(t) {
  tozala();
  while (evI < J.length && J[evI].t <= t) { qolla(J[evI], true); evI++; }
  for (const s of Object.values(A)) if (s.kart && s.kartTugmadi) { kartaYakun(s, true); }
  vaqt = t; hammasiniYangila(); joylash();
}

/* ---------------- hodisalar ---------------- */
function qolla(e, jim) {
  const s = e.a && A[e.a];
  switch (e.k) {
    case "kerak_emas": if (s) s.holat = "kerak_emas"; break;
    case "bosqich": if (!jim) hozir(`<b>${esc(e.nom)}</b> bosqichi boshlandi`); break;
    case "boshla": s.holat = "oqiyapti"; if (!jim) hozir(`<b style="color:${s.a._rang}">${esc(s.a.ism)}</b> hujjatni o'qiyapti`); break;
    case "band": if (s.kartTugmadi) kartaYakun(s, jim); s.jv = null; s.band = e.b; s.holat = "oqiyapti"; s.f = null; break;
    case "qidir": s.holat = "qidiryapti"; s.f = e.f; s.jv = javonlar(e.f.manba); s.q0 = e.t; s.qD = e.d;
      if (!jim) hozir(`<b style="color:${s.a._rang}">${esc(s.a.ism)}</b> ${esc(joyQisqa(e.f))} uchun manba qidirmoqda: <b>${esc(s.jv.map(k => JAVON.find(j => j.k === k).nom).join(", "))}</b>`);
      break;
    case "yoz": topildi(s, e.f, jim); s.holat = "yozyapti"; s.f = e.f; s.fT0 = e.t; s.fD = e.d; karta(s, e.f, jim); if (!jim) hozir(`<b style="color:${s.a._rang}">${esc(s.a.ism)}</b> ${esc(joyQisqa(e.f))} bo'yicha <b style="color:${DARAJA[e.f.daraja] || "#555"}">${esc(e.f.daraja || "")}</b> ${e.f.turi === "TAHRIR" ? "tahrir kiritmoqda" : "izoh yozmoqda"}`); break;
    case "tugadi": if (s.kartTugmadi) kartaYakun(s, jim); s.jv = null; s.holat = "tugadi"; s.band = null; s.f = null; s.n = e.n; s.jami = e.jami;
      if (!jim) hozir(`<b style="color:${s.a._rang}">${esc(s.a.ism)}</b> tugatdi: ${e.n ? e.n + " ta topilma" : e.jami ? e.jami + " ta topilma (hisobotda)" : "bandlarga bog'langan topilma yo'q"}`); break;
    case "jarayon": if (!jim) hozir(`${esc(e.nom)}: bajarildi`); break;
    case "jonli": s.holat = "jonli"; break;
  }
  if (s && (e.k === "qidir" || e.k === "yoz") && !pin) fok = e.a;
  if (pin && s && e.a === pin && e.k === "tugadi") pin = null;
  if (!jim) { hammasiniYangila(); if ((e.k === "band" || e.k === "yoz" || e.k === "qidir") && e.a === (pin || fok)) kuzat(s); }
}
const joyQisqa = f => String(f.joy || "").split(/[;(]/)[0].trim().slice(0, 60);
function topildi(s, f, jim) {
  const jv = javonlar(f.manba), m = String(f.manba || "").trim();
  for (const k of jv) {
    const j = $q(`.ix-javon[data-k="${k}"]`); if (!j) continue;
    j._n = (j._n || 0) + 1; j.querySelector("em").textContent = j._n;
    const li = document.createElement("li"); li.style.setProperty("--r", s.a._rang);
    li.innerHTML = `<span class="ix-av">${esc(bosh(s.a))}</span><span>${esc(m ? m.slice(0, 110) : "hujjatning o'z bandlari solishtirildi")}</span>`;
    const ul = j.querySelector(".ix-topildi"); ul.prepend(li); while (ul.children.length > 3) ul.lastChild.remove();
  }
}
function hozir(html) { $q(".ix-hozir").innerHTML = html; }

function karta(s, f, jim) {
  const bid = (f.bandlar || [])[0] && H.bmap[f.bandlar[0]] ? f.bandlar[0] : "__bogsiz";
  if (bid === "__bogsiz") $q(".ix-bogsiz-b").hidden = false;
  const r = DARAJA[f.daraja] || "#607d8b", th = f.turi === "TAHRIR" ? tahrirAjrat(f.tavsiya) : null;
  const d = document.createElement("article");
  d.className = "ix-karta"; d.dataset.band = bid; d.style.setProperty("--r", s.a._rang); d.style.setProperty("--d", r);
  d.innerHTML = `<header><span class="ix-av">${esc(bosh(s.a))}</span><span><b>${esc(s.a.ism)}</b><small>${esc(f.joy || "")}</small></span></header>
    <div class="ix-yorliq"><span class="ix-dar">${esc(f.daraja || "")}</span><span class="ix-tur">${esc(f.turi || "")}</span></div>
    <p class="ix-muammo"></p>
    ${th ? `<p class="ix-diff"><del>${esc(th.eski)}</del> <ins>${esc(th.yangi)}</ins></p>` : f.tavsiya ? `<p class="ix-tav">${esc(String(f.tavsiya).slice(0, 320))}${String(f.tavsiya).length > 320 ? "…" : ""}</p>` : ""}
    ${f.manba ? `<p class="ix-manba">Manba: ${esc(String(f.manba).slice(0, 180))}</p>` : ""}`;
  d._f = f; d._th = th; d._matn = String(f.muammo || "");
  $q(".ix-hoshiya").append(d);
  s.kart = d; s.kartTugmadi = true;
  if (jim) kartaYakun(s, true); else d.classList.add("ix-yozilmoqda");
  joylashKerak = true;
}
function kartaYakun(s, jim) {
  const d = s.kart; if (!d) return;
  d.querySelector(".ix-muammo").textContent = d._matn; d.classList.remove("ix-yozilmoqda");
  s.kartTugmadi = false; s.yoz.push(d._f);
  if (d._th) trekla(d.dataset.band, d._th, s.a._rang);
  joylashKerak = true;
}
/* TAHRIR matnda topilsa — Track Changes ko'rinishida */
function trekla(bid, th, rang) {
  const m = $q(`.ix-band[data-id="${CSS.escape(bid)}"] .ix-bm`); if (!m) return;
  const asl = m.dataset.asl ?? m.textContent, joriyM = m.textContent;
  const e = norm(th.eski); if (e.length < 3) return;
  if (norm(joriyM).indexOf(e) < 0) return;
  if (m.dataset.asl == null) m.dataset.asl = asl;
  for (const n of [...m.childNodes]) if (n.nodeType === 3) {
    const t = norm(n.textContent), j = t.indexOf(e); if (j < 0) continue;
    const fr = document.createElement("span");
    fr.innerHTML = esc(t.slice(0, j)) + `<del style="--r:${rang}">${esc(t.slice(j, j + e.length))}</del><ins style="--r:${rang}">${esc(th.yangi)}</ins>` + esc(t.slice(j + e.length));
    n.replaceWith(...fr.childNodes); return;
  }
}

/* ---------------- ko'rinishni yangilash ---------------- */
function hammasiniYangila() {
  /* jamoa */
  for (const s of Object.values(A)) {
    const r = K.querySelector(`.ix-ag[data-a="${CSS.escape(s.a.nom)}"]`); if (!r) continue;
    r.dataset.h = s.holat; r.classList.toggle("ix-fok", s.a.nom === (pin || fok)); r.classList.toggle("ix-pin", s.a.nom === pin);
    const br = s.band && H.bmap[s.band]?.r;
    r.querySelector(".ix-agh").textContent = HOLAT[s.holat] + ((s.holat === "oqiyapti" || s.holat === "yozyapti" || s.holat === "qidiryapti" || s.holat === "qidiryapti") && br ? " · " + br + "-band" : "") + (s.holat === "tugadi" ? (s.n ? " · " + s.n + " topilma" : s.jami ? " · " + s.jami + " (hisobotda)" : "") : "") + (s.holat === "yozyapti" || s.holat === "tugadi" ? "" : (s.yoz.length ? " · " + s.yoz.length : ""));
  }
  /* kursorlar */
  const bandda = {};
  for (const s of Object.values(A)) if (s.band && (s.holat === "oqiyapti" || s.holat === "yozyapti" || s.holat === "qidiryapti" || s.holat === "qidiryapti")) (bandda[s.band] = bandda[s.band] || []).push(s);
  for (const s of Object.values(A)) if (s.holat === "yozyapti" && !s.band) (bandda.__bogsiz = bandda.__bogsiz || []).push(s);
  K.querySelectorAll(".ix-band").forEach(b => {
    const l = bandda[b.dataset.id] || [], c = b.querySelector(".ix-kursorlar");
    const k = l.map(s => s.a.nom + s.holat).join() + "|" + (pin || fok);
    if (c._k === k) return; c._k = k;
    b.classList.toggle("ix-faol", l.length > 0);
    if (l.length) b.style.setProperty("--r", l[l.length - 1].a._rang); else b.style.removeProperty("--r");
    c.innerHTML = l.map((s, i) => `<span class="ix-kur${s.holat === "yozyapti" ? " ix-yoz" : ""}${s.a.nom === (pin || fok) ? " ix-kfok" : ""}" style="--r:${s.a._rang};--i:${i}"><i></i><b>${esc(ism1(s.a))}${s.holat === "yozyapti" ? " ✎ yozyapti" : s.holat === "qidiryapti" ? " ⌕ manba" : ""}</b></span>`).join("");
  });
  /* sanoq */
  const san = {KRITIK: 0, YUQORI: 0, "O'RTA": 0, PAST: 0}; let tah = 0, iz = 0;
  for (const s of Object.values(A)) for (const f of s.yoz) { san[f.daraja] = (san[f.daraja] || 0) + 1; f.turi === "TAHRIR" ? tah++ : iz++; }
  const ish = Object.values(A).filter(s => s.holat === "oqiyapti" || s.holat === "yozyapti" || s.holat === "qidiryapti").length;
  const tug = Object.values(A).filter(s => s.holat === "tugadi").length;
  $q(".ix-sanoq").innerHTML = Object.entries(san).map(([k, v]) => `<span style="--d:${DARAJA[k]}"><b>${v}</b>${k}</span>`).join("") +
    `<span class="ix-s2"><b>${tah}</b>tahrir</span><span class="ix-s2"><b>${iz}</b>izoh</span><span class="ix-s2"><b>${ish}</b>ishlayapti</span><span class="ix-s2"><b>${tug}</b>tugatdi</span>`;
}
function kuzat(s) {
  if (!s || !$q(".ix-avto input").checked) return;
  const b = $q(`.ix-band[data-id="${CSS.escape(s.band || "__bogsiz")}"]`), joy = $q(".ix-varaq-joy");
  if (!b) return;
  const t = b.offsetTop - joy.clientHeight * 0.3;
  if (Math.abs(joy.scrollTop - t) > joy.clientHeight * 0.25) joy.scrollTo({top: t, behavior: kamHarakat ? "auto" : "smooth"});
}
/* hoshiyadagi kartalarni o'z bandi qarshisiga, ustma-ust tushmasdan joylash */
function joylash() {
  joylashKerak = false;
  const hos = $q(".ix-hoshiya"); if (!hos || getComputedStyle(hos).position === "static") return;
  let y = 0;
  const kartalar = [...hos.children].map(d => { const b = $q(`.ix-band[data-id="${CSS.escape(d.dataset.band)}"]`); return {d, top: b ? b.offsetTop : 0}; })
    .sort((a, b) => a.top - b.top);
  for (const {d, top} of kartalar) { const t = Math.max(top, y); d.style.transform = `translateY(${t}px)`; y = t + d.offsetHeight + 8; }
  hos.style.height = y + "px";
}

function javonYangila() {
  const faol = {};
  for (const s of Object.values(A)) if (s.holat === "qidiryapti" && s.jv) for (const k of s.jv) (faol[k] = faol[k] || []).push(s);
  K.querySelectorAll(".ix-javon").forEach(j => {
    const l = faol[j.dataset.k] || [], key = l.map(s => s.a.nom + (s.f && s.f.id)).join();
    j.classList.toggle("ix-jfaol", l.length > 0);
    if (j._k === key) return; j._k = key;
    j.querySelector(".ix-qidiruv").innerHTML = l.map(s => `<div style="--r:${s.a._rang}"><span class="ix-av">${esc(bosh(s.a))}</span><span><b>${esc(ism1(s.a))}</b> qidirmoqda: <i>${esc(String(s.f.manba || "hujjat bandlari").slice(0, 90))}</i></span></div>`).join("");
  });
}
/* chiziqlar: javon -> band (qidiruv), band -> izoh (yozish) */
function chiziqlar() {
  const svg = $q(".ix-chiziqlar"), ota = $q(".ix-asosiy"); if (!svg || !ota) return;
  const o = ota.getBoundingClientRect(), joy = $q(".ix-varaq-joy").getBoundingClientRect();
  const kes = y => Math.min(joy.bottom - o.top - 10, Math.max(joy.top - o.top + 30, y));
  const yol = [];
  for (const s of Object.values(A)) {
    if (s.holat !== "qidiryapti" && s.holat !== "yozyapti") continue;
    if (s.a.nom !== (pin || fok)) continue;
    const b = $q(`.ix-band[data-id="${CSS.escape(s.band || "__bogsiz")}"]`); if (!b) continue;
    const br = b.getBoundingClientRect(), by = kes(br.top - o.top + Math.min(br.height / 2, 24));
    if (s.holat === "qidiryapti" && s.jv) for (const k of s.jv) {
      const j = $q(`.ix-javon[data-k="${k}"]`); if (!j) continue;
      const jr = j.getBoundingClientRect(); if (jr.width === 0) continue;
      const x1 = jr.right - o.left, y1 = jr.top - o.top + 18, x2 = br.left - o.left - 16;
      yol.push(`<path d="M${x1},${y1} C${x1 + 80},${y1} ${x2 - 80},${by} ${x2},${by}" stroke="${s.a._rang}" class="ix-yq"/><circle cx="${x2}" cy="${by}" r="4" fill="${s.a._rang}"/>`);
    }
    if (s.holat === "yozyapti" && s.kart) {
      const kr = s.kart.getBoundingClientRect(); if (kr.width === 0) continue;
      const x1 = br.right - o.left + 4, x2 = kr.left - o.left, y2 = kes(kr.top - o.top + 18);
      yol.push(`<path d="M${x1},${by} C${x1 + 30},${by} ${x2 - 30},${y2} ${x2},${y2}" stroke="${s.a._rang}" class="ix-yy"/><circle cx="${x2}" cy="${y2}" r="4" fill="${s.a._rang}"/>`);
    }
  }
  const h = yol.join("");
  if (svg._h !== h) { svg.innerHTML = h; svg._h = h; }
}

/* ---------------- kadr ---------------- */
function kadr(now) {
  if (!ishla) return;
  raf = requestAnimationFrame(kadr);
  const dt = Math.min(0.1, (now - (oxirgi || now)) / 1000); oxirgi = now;
  if (!pauza && H) {
    vaqt += dt * tezlik;
    while (evI < J.length && J[evI].t <= vaqt) { qolla(J[evI], false); evI++; }
    for (const s of Object.values(A)) if (s.kartTugmadi && s.kart) {
      const p = Math.min(1, (vaqt - s.fT0) / s.fD), m = s.kart._matn;
      s.kart.querySelector(".ix-muammo").textContent = m.slice(0, Math.max(1, Math.floor(m.length * p)));
      if (p >= 1) kartaYakun(s, false);
    }
    if (evI >= J.length && vaqt > J.oxir + 1) { pauza = true; tugma(); hozir("Tekshiruv to'liq ko'rsatildi. «Qayta» tugmasi bilan boshidan ko'rish mumkin."); }
  }
  if (joylashKerak) joylash();
  javonYangila(); chiziqlar();
  $q(".ix-chiziq i").style.width = (J.oxir ? Math.min(100, vaqt / J.oxir * 100) : 0).toFixed(2) + "%";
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
  if (!ishla) { ishla = true; oxirgi = 0; joylashKerak = true; raf = requestAnimationFrame(kadr); }
}
function yop() { ishla = false; cancelAnimationFrame(raf); }
window.Ishxona = {och, yop};
})();
