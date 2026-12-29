/* Jonli ish: konveyer sxemasi, "Hozir ishlayapti" lentasi, bosqich natijasi. Manba: jonli.json */
(function () {
const $ = id => document.getElementById(id);
const tx = s => (s == null ? "" : String(s).replace(/(?<![\w\/-])([Ss])hariatga\s+(mos|muvofiq|zid|nomuvofiq)/g, (m, c, w) => (c === "S" ? "I" : "i") + "slomiy moliya talablariga " + w).replace(/(?<![\w\/-])SHARIAT(?![\w-])/g, "ISLOMIY MOLIYA").replace(/(?<![\w\/-])([Ss])hariat(?![-_])/g, (m, c) => (c === "S" ? "I" : "i") + "slomiy moliya").replace(/(?<![\w\/-])([Ii])slomiy\s+kengash/g, (m, c) => c + "slomiy moliya kengash"));  /* U57 */
const esc = s => tx(s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const NOM = {tugadi: "bajarildi", ishlayapti: "ishlayapti", kutmoqda: "kutilmoqda", kerak_emas: "kerak emas", fayl_yoq: "hisobot fayli yo'q", xato: "xatolik"};
const IKON = {tugadi: "✓", ishlayapti: "", kutmoqda: "", kerak_emas: "–", fayl_yoq: "?", xato: "!"};
const RANG = {tugadi: "var(--t)", ishlayapti: "var(--i)", kutmoqda: "var(--k)", kerak_emas: "var(--o)", xato: "var(--x)"};
// jonli.json qayta o'qish oralig'i (soniya); sinovda ?jonli_s=2 bilan qisqartiriladi
const SEK = Math.max(1, +(new URLSearchParams(location.search).get("jonli_s")) || 30);
const DR = {"KRITIK": "#b71c1c", "YUQORI": "#e65100", "O'RTA": "#b8961e", "PAST": "#78909c"};
const BAHO = {"MOS": "var(--t)", "SHARTLI MOS": "#b8961e", "MOS EMAS": "var(--x)"};
let J = null, joriy = null, tanlangan = null, JKALIT = "";
const JH = window.JonliHujjat && $("jl-hujjat") ? window.JonliHujjat($("jl-hujjat")) : null;
window.__jonliHujjat = JH;

function davomiylik(iso) {
  const t = Date.parse(iso); if (!t) return "";
  let m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return "hozirgina";
  if (m < 60) return m + " daqiqadan beri";
  const s = Math.floor(m / 60); m %= 60;
  if (s < 48) return s + " soat " + (m ? m + " daqiqa" : "") + "dan beri";
  return Math.floor(s / 24) + " kundan beri";
}
function vaqtMatn(iso) {
  const d = new Date(iso); if (isNaN(d)) return "";
  const p = n => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

const kalit = d => JSON.stringify([d.ishlar, d.ishlayapti]);
fetch("jonli.json", {cache: "no-store"}).then(r => r.json()).then(d => {
  J = d; JKALIT = kalit(d);
  $("jl-legenda").innerHTML = ["tugadi", "ishlayapti", "kutmoqda", "kerak_emas", "xato"].map(k =>
    `<span><i style="width:12px;height:12px;border-radius:50%;display:inline-block;background:${RANG[k]}"></i>${NOM[k]}</span>`).join("");
  ishlarChiz();
  marshrut(location.hash.slice(1));
  setInterval(qaytaOqi, SEK * 1000);
}).catch(e => { $("jl-konveyer").textContent = "jonli.json o'qilmadi: " + e.message; });

/* jonli.json ni qayta o'qish: o'zgarmagan bo'lsa faqat vaqt matni yangilanadi; o'zgargan bo'lsa tanlangan ish va karta saqlanib qayta chiziladi */
let oqilmoqda = false;
function qaytaOqi() {
  if (oqilmoqda) return;
  oqilmoqda = true;
  fetch("jonli.json", {cache: "no-store"}).then(r => r.json()).then(d => {
    const k = kalit(d);
    if (k === JKALIT) { J.yaratilgan = d.yaratilgan; yangila(); return; }
    J = d; JKALIT = k;
    const id = joriy && joriy.id;
    const bosilgan = document.querySelector(".jk[aria-pressed=true]");
    const sc = $("jl-ishlar").scrollLeft;
    ishlarChiz();
    $("jl-ishlar").scrollLeft = sc;
    if (id && J.ishlar.some(x => x.id === id)) { tanlangan = bosilgan ? bosilgan.dataset.a : null; ochish(id, true); }
    else if (!id) marshrut(location.hash.slice(1));
    yangila();
  }).catch(() => {}).finally(() => { oqilmoqda = false; });
}

function yangila() {
  if (!J) return;
  lentaChiz();
  document.querySelectorAll(".jk .vaqt[data-t]").forEach(el => el.textContent = davomiylik(el.dataset.t));
  $("jl-vaqt").textContent = vaqtIzoh();
}
function vaqtIzoh() {
  const n = J.ishlar.reduce((s, j) => s + j.ishlayapti, 0);
  return `Holat: ${J.yaratilgan} · hozir ${n} ta bosqich ishlayapti · ${J.ishlar.length} ta hujjat · har ${SEK} soniyada yangilanadi`;
}

function ishlarChiz() {
  $("jl-vaqt").textContent = vaqtIzoh();
  $("jl-ishlar").innerHTML = J.ishlar.map(j => {
    const f = j.jami ? Math.round(j.tugadi / j.jami * 100) : 0;
    return `<button class="jl-ish" role="tab" data-id="${j.id}" aria-selected="false">${j.ishlayapti ? '<span class="faol" title="ishlayapti"></span>' : ""}
      <div class="p">${esc(j.paket)}</div><b>${esc(j.nom)}</b>
      <div class="bar"><i style="width:${f}%"></i></div>
      <div class="q"><span>${j.tugadi} / ${j.jami} bosqich</span><span>${j.ishlayapti ? "ishlayapti" : f === 100 ? "tayyor" : f + "%"}</span></div></button>`;
  }).join("");
  lentaChiz();
}
$("jl-ishlar").addEventListener("click", e => { const b = e.target.closest(".jl-ish"); if (b) location.hash = "j" + b.dataset.id; });

function lentaChiz() {
  const r = [];
  J.ishlar.forEach(j => j.bosqichlar.forEach(s => s.kartalar.forEach(k => { if (k.holat === "ishlayapti") r.push({j, k, s}); })));
  r.sort((a, b) => (Date.parse(a.k.boshlandi) || 0) - (Date.parse(b.k.boshlandi) || 0));
  $("jl-lenta").innerHTML = r.length ? r.map(({j, k, s}) =>
    `<div class="jl-lq" data-id="${j.id}" data-a="${k.agent}"><span class="dot"></span>
      <div><b>${esc(k.ism)}</b>${k.ism === s.sarlavha ? "" : ` <span class="m">${esc(s.sarlavha)}</span>`}<div class="m">${esc(j.paket)} · ${esc(j.nom)} — ${esc(k.vazifa)}</div></div>
      <span class="vq">${k.boshlandi ? esc(vaqtMatn(k.boshlandi)) + " · " + esc(davomiylik(k.boshlandi)) : ""}</span></div>`).join("")
    : `<p class="m">Hozir faol bosqich yo'q.</p>`;
}
$("jl-lenta").addEventListener("click", e => {
  const q = e.target.closest(".jl-lq"); if (!q) return;
  tanlangan = q.dataset.a; location.hash = "j" + q.dataset.id;
  if (joriy && joriy.id === q.dataset.id) kartaTanla(q.dataset.a);
});

function ochish(id, jim) {
  const j = J.ishlar.find(x => x.id === id) || J.ishlar[0]; if (!j) return;
  joriy = j;
  document.querySelectorAll(".jl-ish").forEach(b => b.setAttribute("aria-selected", b.dataset.id === j.id));
  const b = document.querySelector(`.jl-ish[data-id="${j.id}"]`);
  if (!jim && b && b.scrollIntoView) b.scrollIntoView({block: "nearest", inline: "nearest"});
  if (JH) JH.yukla(j);
  let h = `<div class="m">${esc(j.bank)} · ${esc(j.paket)}</div><h2 style="margin-bottom:2px">${esc(j.nom)}</h2>
    <div class="m" style="margin-bottom:14px">Hujjatlar: ${esc(j.hujjatlar.join(", "))}${j.hujjat_id ? ` · <a href="#${j.hujjat_id}">manbalar grafi va fayllar</a>` : ""}</div>`;
  const qism = [];
  j.bosqichlar.forEach((s, i) => {
    if (!s.kartalar.length) return;
    const hol = s.kartalar.map(k => k.holat);
    const sHol = hol.includes("ishlayapti") ? "ishlayapti" : hol.every(x => x === "tugadi" || x === "kerak_emas" || x === "fayl_yoq") ? "tugadi" : "kutmoqda";
    qism.push({s, sHol});
  });
  qism.forEach(({s, sHol}, i) => {
    if (i > 0) {
      const old = qism[i - 1].sHol;
      const cls = sHol === "ishlayapti" ? "faol" : (old === "tugadi" && sHol !== "kutmoqda") ? "tugadi" : old === "tugadi" ? "" : "";
      h += `<div class="oqim ${sHol === "tugadi" ? "tugadi" : cls}" aria-hidden="true"><i></i></div>`;
    }
    const tolqin = s.kartalar.length > 1;
    const bajar = s.kartalar.filter(k => k.holat === "tugadi").length;
    h += `<div class="jl-qator ${tolqin ? "tolqin" : ""}"><div class="nom">${esc(s.sarlavha)}${tolqin ? `<small>${bajar} / ${s.kartalar.length} bajarildi</small>` : ""}</div><div class="jl-kartalar">` +
      s.kartalar.map(k => karta(k)).join("") + `</div></div>`;
  });
  $("jl-konveyer").innerHTML = h;
  const bor = j.bosqichlar.flatMap(s => s.kartalar);
  const def = (tanlangan && bor.find(k => k.agent === tanlangan)) || bor.find(k => k.holat === "ishlayapti") || bor.filter(k => k.holat === "tugadi").pop() || bor[0];
  tanlangan = null;
  if (def) kartaTanla(def.agent);
}

function karta(k) {
  const n = k.natija;
  const sanoq = n && n.jami ? `<div class="s">` + Object.entries(n.darajalar).filter(([, v]) => v).map(([d, v]) => `<span style="background:${DR[d]}">${v} ${esc(d.toLowerCase())}</span>`).join("") + `</div>` : "";
  const vaqt = k.holat === "ishlayapti" && k.boshlandi ? `<div class="vaqt" data-t="${esc(k.boshlandi)}">${esc(davomiylik(k.boshlandi))}</div>` : "";
  return `<button class="jk ${k.holat}" data-a="${k.agent}" aria-pressed="false" title="${esc(NOM[k.holat])}">
    <span class="ik" aria-hidden="true">${IKON[k.holat] || ""}</span>
    <span class="r">${esc(k.raqam)}-bosqich · ${esc(NOM[k.holat])}</span>
    <span class="i">${esc(k.ism)}</span>
    <span class="v">${esc(k.vazifa)}</span>${vaqt}${sanoq}</button>`;
}
$("jl-konveyer").addEventListener("click", e => { const b = e.target.closest(".jk"); if (b) kartaTanla(b.dataset.a); });

function kartaTanla(agent) {
  const j = joriy; if (!j) return;
  let k = null, s = null;
  j.bosqichlar.forEach(x => x.kartalar.forEach(y => { if (y.agent === agent) { k = y; s = x; } }));
  if (!k) return;
  document.querySelectorAll(".jk").forEach(b => b.setAttribute("aria-pressed", b.dataset.a === agent));
  let h = `<div class="m">${esc(s.sarlavha)} · ${esc(k.raqam)}-bosqich</div><h3 style="margin:2px 0">${esc(k.ism)}</h3>
    <div class="m"><span class="yol">${esc(k.agent)}</span></div><p style="margin:8px 0">${esc(k.vazifa)}</p>
    <div><span class="belgi" style="background:${RANG[k.holat] || "var(--k)"};${k.holat === "kutmoqda" || k.holat === "kerak_emas" ? "color:var(--ink)" : ""}">${esc(NOM[k.holat])}</span>
    ${k.boshlandi ? `<span class="m">${esc(vaqtMatn(k.boshlandi))} dan, ${esc(davomiylik(k.boshlandi))}</span>` : ""}</div>`;
  const n = k.natija;
  if (n) {
    h += `<h4 style="margin:16px 0 6px">Natija</h4>` + (n.baho ? `<span class="jt-baho" style="background:${BAHO[n.baho] || "#607d8b"}">${esc(n.baho)}</span>` : `<span class="m">Umumiy baho hisobotda ko'rsatilmagan</span>`);
    h += `<div class="jt-dar">` + Object.entries(n.darajalar).map(([d, v]) => `<div style="border-top:3px solid ${DR[d]}"><b>${v}</b>${esc(d.toLowerCase())}</div>`).join("") + `</div>`;
    h += `<div class="m">Jami topilmalar: ${n.jami} · hisobot: <span class="yol">${esc(n.fayl)}</span></div>`;
    if (n.topilmalar.length) h += `<h4 style="margin:14px 0 4px">Asosiy topilmalar</h4>` + n.topilmalar.map(t =>
      `<div class="jt-top" style="border-left-color:${DR[t.daraja]}"><div class="m">${esc(t.daraja.toLowerCase())}${t.band ? " · band " + esc(t.band) : ""}</div>${esc(t.muammo)}</div>`).join("");
  } else if (k.holat === "tugadi") {
    h += `<p class="m" style="margin-top:14px">${k.fayllar ? "Tayyor fayllar: " + esc(k.fayllar.join(", ")) : "Bosqich bajarilgan. Bu bosqich topilmalar jadvalini chiqarmaydi."}</p>`;
  } else if (k.holat === "ishlayapti") {
    h += `<p class="m" style="margin-top:14px">Mutaxassis hozir shu bosqich ustida ishlayapti. Natija tayyor bo'lgach shu yerda va pastdagi hujjat matnida chiqadi (holat har ${SEK} soniyada tekshiriladi).</p>`;
  } else if (k.holat === "xato") {
    h += `<p class="m" style="margin-top:14px">Bosqich xatolik bilan to'xtadi${k.xato_vaqt ? " (" + esc(vaqtMatn(k.xato_vaqt)) + ")" : ""}${k.xato ? ": " + esc(k.xato) : "."}</p>`;
  } else if (k.holat === "fayl_yoq") {
    h += `<p class="m" style="margin-top:14px">Keyingi bosqichlar bajarilgan, lekin bu bosqichning hisobot fayli hujjat papkasida topilmadi (paket darajasida bajarilgan bo'lishi mumkin).</p>`;
  } else if (k.holat === "kerak_emas") {
    h += `<p class="m" style="margin-top:14px">Tasnif bo'yicha bu hujjat uchun kerak emas.</p>`;
  } else {
    h += `<p class="m" style="margin-top:14px">Navbatda: oldingi bosqichlar tugashini kutmoqda.</p>`;
  }
  if (j.hujjat_id) h += `<div style="margin-top:16px;display:flex;gap:8px;flex-wrap:wrap"><a class="tugma" style="text-decoration:none;display:inline-flex;align-items:center" href="#${j.hujjat_id}">Manbalar grafi</a><a class="tugma ikk" style="text-decoration:none;display:inline-flex;align-items:center" href="islomiy-moliya-grafi.html">Barcha graflar (alohida fayl)</a></div>`;
  $("jl-tafsil").innerHTML = h;
}

function marshrut(h) {
  if (!J) return;
  const id = h && h[0] === "j" && h !== "jonli" ? h.slice(1) : null;
  if (id || !joriy) ochish(id || (J.ishlar[0] && J.ishlar[0].id));
}
window.Jonli = {marshrut};
})();
