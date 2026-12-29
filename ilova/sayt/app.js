/* Tekshiruv paneli: arxiv, mutaxassislar, hujjat yuborish (db + assets), navbat va ishlar. */
{
const $ = id => document.getElementById(id);
const tx = s => (s == null ? "" : String(s).replace(/(?<![\w\/-])([Ss])hariatga\s+(mos|muvofiq|zid|nomuvofiq)/g, (m, c, w) => (c === "S" ? "I" : "i") + "slomiy moliya talablariga " + w).replace(/(?<![\w\/-])SHARIAT(?![\w-])/g, "ISLOMIY MOLIYA").replace(/(?<![\w\/-])([Ss])hariat(?![-_])/g, (m, c) => (c === "S" ? "I" : "i") + "slomiy moliya").replace(/(?<![\w\/-])([Ii])slomiy\s+kengash/g, (m, c) => c + "slomiy moliya kengash"));  /* U57 */
const escA = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const esc = s => tx(s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const HOLAT = {kutmoqda: "kutmoqda", ishlayapti: "ishlayapti", tugadi: "tugadi", kerak_emas: "kerak emas", xato: "xato"};
const HOLAT_RANG = {kutmoqda: "var(--k)", ishlayapti: "var(--i)", tugadi: "var(--t)", kerak_emas: "var(--o)", xato: "var(--x)"};
let D = null, hujjatlar = {}, joriy = null, G = null, grafKesh = {}, faolTurlar = null;
let ishlar = {}, navbat = [];

function holatNorm(h) {
  h = String(h || "").toLowerCase();
  if (/ishla|running|jarayon/.test(h)) return "ishlayapti";
  if (/tugadi|tayyor|done|bajarildi/.test(h)) return "tugadi";
  if (/emas|o.tkaz|skip/.test(h)) return "kerak_emas";
  if (/xato|error|bajarilmadi/.test(h)) return "xato";
  return "kutmoqda";
}
function legenda() {
  return Object.keys(HOLAT).map(k => `<span><i style="background:${HOLAT_RANG[k]}"></i>${HOLAT[k]}</span>`).join("");
}

/* ---------------- yuklab olish ---------------- */
let _dl;
function downloads() { return _dl || (_dl = (window.claude && window.claude.use) ? window.claude.use("downloads").catch(() => null) : Promise.resolve(null)); }
async function saqlaBlob(nom, blob) {
  const d = await downloads();
  if (d) {
    try { await d.save({filename: nom, data: blob}); return true; }
    catch (e) { if (e && e.code === "declined") return false; if (e && e.code !== "unavailable") { alert2(e.message || e.code); return false; } }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nom;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  return true;
}
async function saqlaUrl(url, nom) {
  const r = await fetch(url); if (!r.ok) throw new Error("Fayl olinmadi: " + r.status);
  return saqlaBlob(nom, await r.blob());
}
function alert2(m) { const s = $("yholat"); if (s) s.textContent = m; console.warn(m); }

let _zip;
function jszip() {
  return _zip || (_zip = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
    s.onload = () => res(window.JSZip); s.onerror = () => rej(new Error("ZIP kutubxonasi yuklanmadi"));
    document.head.appendChild(s);
  }));
}

/* ---------------- ma'lumot ---------------- */
fetch("data.json").then(r => r.json()).then(d => {
  D = d;
  faolTurlar = new Set(Object.keys(D.turlar).filter(k => k !== "hujjat"));
  $("yangilangan").textContent = `Arxiv ma'lumoti: ${D.yaratilgan} · ${D.agentlar.length} mutaxassis`;
  D.arxiv.forEach(b => b.paketlar.forEach(p => p.mahsulotlar.forEach(mh => mh.hujjatlar.forEach(h => {
    hujjatlar[h.id] = {h, mh, p, b};
  }))));
  daraxt("");
  umumStat();
  mutaxassislar();
  $("bank").innerHTML = D.banklar.map(b => `<option value="${esc(b.nom)}">${esc(b.chiroyli)} (${esc(b.nom)})</option>`).join("");
  marshrut();
}).catch(e => {
  $("yangilangan").textContent = "data.json o'qilmadi: " + e.message;
  $("daraxt").textContent = "Ma'lumot yuklanmadi.";
});

function umumStat() {
  const hj = Object.values(hujjatlar);
  const graf = hj.filter(x => x.h.graf_bor).length;
  const fayl = D.arxiv.reduce((s, b) => s + b.paketlar.reduce((s2, p) => s2 + p.umumiy_fayllar.length + p.mahsulotlar.reduce((s3, m) => s3 + m.fayllar.length, 0), 0), 0);
  const pk = D.arxiv.reduce((s, b) => s + b.paketlar.length, 0);
  $("umumstat").innerHTML = `<div><b>${pk}</b>paket</div><div><b>${hj.length}</b>tekshirilgan hujjat</div><div><b>${graf}</b>manbalar grafi</div><div><b>${fayl}</b>yakuniy fayl</div>`;
}

function daraxt(q) {
  q = (q || "").toLowerCase();
  let html = "";
  D.arxiv.forEach(b => {
    const pk = b.paketlar.slice().sort((x, y) => (y.sana || "").localeCompare(x.sana || ""));
    let ich = "";
    pk.forEach(p => {
      let pich = "";
      p.mahsulotlar.forEach(mh => {
        const hs = mh.hujjatlar.filter(h => !q || (b.chiroyli + p.chiroyli + mh.chiroyli + h.nom).toLowerCase().indexOf(q) >= 0);
        if (!hs.length) return;
        const tugma = h => {
          const t = Object.values(h.holat).filter(x => x === "tugadi").length;
          return `<button class="hj" data-id="${h.id}"><span>${esc(h.nom === mh.chiroyli || mh.chiroyli === "Asosiy hujjat" ? h.nom : h.nom)}</span><em>${t} bosqich</em></button>`;
        };
        if (mh.chiroyli === "Asosiy hujjat" || (hs.length === 1 && hs[0].nom === mh.chiroyli)) pich += hs.map(tugma).join("");
        else pich += `<details ${q ? "open" : ""}><summary>${esc(mh.chiroyli)}</summary>${hs.map(tugma).join("")}</details>`;
      });
      if (pich) ich += `<details ${q ? "open" : ""}><summary>${esc(p.chiroyli)}</summary>${pich}</details>`;
    });
    html += `<details open><summary>${esc(b.chiroyli)}</summary>${ich || '<p class="m">Tekshiruv yo\'q</p>'}</details>`;
  });
  $("daraxt").innerHTML = html;
  belgila();
}
function belgila() {
  document.querySelectorAll(".hj").forEach(b => b.setAttribute("aria-current", b.dataset.id === joriy ? "true" : "false"));
  const b = document.querySelector(`.hj[data-id="${joriy}"]`);
  if (b) { let d = b.closest("details"); while (d) { d.open = true; d = d.parentElement.closest("details"); } }
}
$("daraxt").addEventListener("click", e => { const b = e.target.closest(".hj"); if (b) location.hash = b.dataset.id; });
$("aq").addEventListener("input", e => daraxt(e.target.value));

/* ---------------- hujjat sahifasi ---------------- */
function zanjir(holat, tanlanadi) {
  return `<div class="zanjir">` + D.guruhlar.map(g => {
    const ag = D.agentlar.filter(a => a.guruh === g);
    if (!ag.length) return "";
    return `<div class="bosqich"><h4>${esc(g)}</h4>` + ag.map(a => {
      const h = holat ? holatNorm(holat[a.nom]) : "kutmoqda";
      return `<button class="ag ${holat ? h : "kutmoqda"}" data-a="${escA(a.nom)}" title="${esc(a.ism)} (${esc(a.nom)}): ${holat ? HOLAT[h] : ""}"><b>${esc(a.bosqich)}</b>${esc(a.nom)}</button>`;
    }).join("") + `</div>`;
  }).join("") + `</div>`;
}

const EXT_RANG = {docx: "#2b579a", xlsx: "#217346", pdf: "#b0302a"};
function faylKart(f) {
  const ext = (f.nom.split(".").pop() || "").toLowerCase();
  const hajm = f.hajm ? (f.hajm / 1024).toFixed(0) + " KB" : "";
  return `<div class="fayl"><div class="ext" style="background:${EXT_RANG[ext] || "#607d8b"}">${esc(ext.toUpperCase())}</div><div><div class="n">${esc(f.nom)}</div><div class="m">${esc(f.tur || "")} ${hajm}</div></div><button class="tugma ikk" data-url="${esc(f.url)}" data-nom="${esc(f.nom)}">Yuklab olish</button></div>`;
}

function hujjatOch(id) {
  const x = hujjatlar[id]; if (!x) return;
  joriy = id; belgila();
  const {h, mh, p, b} = x;
  const fayllar = mh.fayllar.concat(p.umumiy_fayllar.map(f => Object.assign({}, f, {tur: (f.tur || "") + " · paket"})));
  const tugadi = Object.values(h.holat).filter(v => v === "tugadi").length;
  const keremas = Object.values(h.holat).filter(v => v === "kerak_emas").length;
  let html = `<div class="m">${esc(b.chiroyli)} · ${esc(p.chiroyli)}${mh.chiroyli !== "Asosiy hujjat" ? " · " + esc(mh.chiroyli) : ""}</div>
    <h2>${esc(h.nom)}</h2><div class="m"><span class="yol">${esc(h.yol)}</span></div>
    <div class="stat"><div><b>${tugadi}</b>bosqich bajarilgan</div><div><b>${keremas}</b>kerak emas</div><div><b>${h.hisobotlar.length}</b>hisobot fayli</div>${h.graf_statistika ? `<div><b>${h.graf_statistika.tugunlar}</b>graf tuguni</div>` : ""}</div>
    <h3>Bosqichlar holati</h3><div class="legenda">${legenda()}</div>${zanjir(h.holat)}
    <p class="m" id="ag-izoh">Mutaxassis ustiga bosing: vazifasi va hisobot fayli.</p>`;
  html += `<h3>Yakuniy fayllar</h3>`;
  if (fayllar.length) html += `<div class="fayllar">${fayllar.map(faylKart).join("")}</div><div style="margin-top:8px"><button class="tugma" id="zip">Hammasini ZIP qilib olish</button></div>`;
  else html += `<p class="m">Bu hujjat uchun yakuniy fayl (Toza Word, kalkulyator, BPMN) hali yo'q.</p>`;
  html += `<h3>Manbalar grafi</h3>`;
  if (h.graf_bor) html += grafHtml();
  else html += `<p class="m">Grafga ma'lumot yo'q: bu papkada 09a, 09_5 yoki 09_aaoifi jadvallari tuzilmagan.</p>`;
  $("hujjat").innerHTML = html;
  $("hujjat").querySelectorAll(".ag").forEach(el => el.onclick = () => agentIzoh(el.dataset.a, h));
  $("hujjat").querySelectorAll(".fayl button").forEach(el => el.onclick = async () => {
    el.disabled = true; try { await saqlaUrl(el.dataset.url, el.dataset.nom); } catch (e) { el.textContent = "Fayl sahifaga qo'shilmagan"; } el.disabled = false;
  });
  const mavjud = new Set();
  if (fayllar.length) Promise.all(fayllar.map(f => fetch(f.url, {method: "HEAD"}).then(r => r.ok, () => false).then(ok => { if (ok) mavjud.add(f.url); }))).then(() => {
    let yoq = 0;
    $("hujjat").querySelectorAll(".fayl button").forEach(b => { if (!mavjud.has(b.dataset.url)) { b.disabled = true; b.textContent = "Faqat papkada"; yoq++; } });
    const z2 = $("zip");
    if (z2 && !mavjud.size) { z2.disabled = true; z2.textContent = "ZIP mavjud emas"; }
    if (z2 && yoq) z2.insertAdjacentHTML("afterend", `<p class="m">${yoq} ta fayl hali sahifaga qo'shilmagan, u hisobot papkasida turadi: <span class="yol">${esc(h.yol.split("/").slice(0, 4).join("/"))}</span></p>`);
  });
  const z = $("zip"); if (z) z.onclick = () => zipOl(z, fayllar.filter(f => mavjud.has(f.url)), `${p.nom}_${mh.nom}`.replace(/[^\w.-]+/g, "_"));
  if (h.graf_bor) grafYukla(id);
  window.scrollTo({top: 0});
}

async function zipOl(btn, fayllar, nom) {
  btn.disabled = true; const eski = btn.textContent; btn.textContent = "Tayyorlanmoqda…";
  try {
    const JSZip = await jszip(); const z = new JSZip();
    for (const f of fayllar) { const r = await fetch(f.url); z.file(f.nom, await r.blob()); }
    await saqlaBlob(nom + ".zip", await z.generateAsync({type: "blob"}));
  } catch (e) { btn.textContent = e.message; setTimeout(() => btn.textContent = eski, 3000); btn.disabled = false; return; }
  btn.textContent = eski; btn.disabled = false;
}

function agentIzoh(nom, h) {
  const a = D.agentlar.find(x => x.nom === nom); if (!a) return;
  const rx = h ? h.hisobotlar : [];
  const holat = h ? HOLAT[holatNorm(h.holat[nom])] : "";
  $("ag-izoh").innerHTML = `<b>${esc(a.ism)}</b> <span class="yol">${esc(a.nom)}</span> · ${esc(a.bosqich)}-bosqich${holat ? " · " + esc(holat) : ""}<br>${esc(a.vazifa || "")}. ${esc(a.tavsif)}` +
    (rx.length ? `<br><span class="m">Papkadagi hisobotlar: ${esc(rx.join(", "))}</span>` : "");
}

/* ---------------- graf ---------------- */
function grafHtml() {
  const t = D.turlar;
  return `<div class="grafquti"><div class="grafbosh" id="chiplar">` +
    Object.keys(t).filter(k => k !== "hujjat").map(k => `<button class="chip" data-t="${k}" aria-pressed="${faolTurlar.has(k)}"><i style="background:${t[k].rang}"></i>${esc(t[k].nom)} <b data-s="${k}"></b></button>`).join("") +
    `<select id="gholat" aria-label="Holat"><option value="">Barcha holatlar</option><option value="muammoli">Muammoli</option><option value="NOTO'G'RI">Noto'g'ri</option><option value="TOPILMADI">Topilmadi</option><option value="TEKSHIRILMADI">Tekshirilmadi</option><option value="TASDIQLANDI">Tasdiqlandi</option></select>
    <input id="gq" type="search" placeholder="Qidirish: FK, SS 8" aria-label="Tugun qidirish">
    <button class="tugma ikk" id="gmos">Moslash</button><button class="tugma ikk" id="gjson">JSON</button><button class="tugma ikk" id="gpng">PNG</button></div>
    <div class="kanvas"><canvas id="gk"></canvas></div><div class="tafsil" id="gt"><p class="m">Tugunni bosing: qaysi mutaxassis keltirgani, iqtibos holati va manba fayli.</p></div></div>`;
}
async function grafYukla(id) {
  let g = grafKesh[id];
  if (!g) {
    try { g = grafKesh[id] = await (await fetch(`graflar/${id}.json`)).json(); }
    catch (e) { $("gt").textContent = "Graf yuklanmadi: " + e.message; return; }
  }
  if (joriy !== id) return;
  G = GrafChizgich($("gk"), {turlar: D.turlar, tanlanganda: t => tugunIzoh(t, g)});
  G.yukla(g);
  Object.entries(g.statistika.turlar).forEach(([k, v]) => { const el = document.querySelector(`[data-s="${k}"]`); if (el) el.textContent = v; });
  const f = () => G.filtr({turlar: faolTurlar, holat: $("gholat").value, qidiruv: $("gq").value});
  f();
  $("chiplar").addEventListener("click", e => {
    const c = e.target.closest(".chip"); if (!c) return;
    const k = c.dataset.t; faolTurlar.has(k) ? faolTurlar.delete(k) : faolTurlar.add(k);
    c.setAttribute("aria-pressed", faolTurlar.has(k)); f();
  });
  $("gholat").onchange = f; $("gq").oninput = f;
  $("gq").onkeydown = e => { if (e.key === "Enter") { const q = e.target.value.toLowerCase(); const t = G.tugunlar().find(t => (t.yorliq || "").toLowerCase().includes(q)); if (t) G.tanla(t.id); } };
  $("gmos").onclick = () => G.moslash();
  $("gpng").onclick = async () => saqlaBlob(`manbalar_grafi_${id}.png`, await G.png());
  $("gjson").onclick = () => saqlaBlob(`manbalar_grafi_${id}.json`, new Blob([JSON.stringify(g, null, 1)], {type: "application/json"}));
  tugunIzoh(G.tugun("hujjat"), g);
}
const HN = {"TASDIQLANDI": "tasdiqlandi", "NOTO'G'RI": "noto'g'ri", "TOPILMADI": "topilmadi", "TEKSHIRILMADI": "tekshirilmadi", "MAZMUNI MOS EMAS": "mazmuni mos emas", "MANBA BAZADA YO'Q": "manba bazada yo'q", "09_5 da yo'q": "iqtibos jadvalida yo'q"};
function hb(h) { return h ? `<span class="belgi" style="background:${holatRangi(h) || "#78909c"}">${esc(HN[h] || h.toLowerCase())}</span>` : ""; }
function ism(a) { const x = D.agentlar.find(y => y.nom === a); return x ? `${esc(x.ism)} (${esc(a)})` : esc(a); }
function tugunIzoh(t, g) {
  const el = $("gt"); if (!t) return;
  const tur = D.turlar[t.tur] || {nom: t.tur, rang: "#607d8b"};
  let h = `<span class="belgi" style="background:${tur.rang}">${esc(tur.nom)}</span>${hb(t.holat)}<div style="font-weight:700;font-size:15px;margin:4px 0">${esc(t.yorliq)}</div>`;
  if (t.tur === "hujjat") {
    const st = g.statistika;
    h += `<div>${st.tugunlar} tugun, ${st.qirralar} bog'lanish</div>`;
    h += Object.keys(st.holatlar || {}).map(k => `<div>${hb(k)} ${st.holatlar[k]}</div>`).join("");
    h += `<h4>Manba jadvallari</h4><div class="m">${esc((g.manba_fayllari || []).join(", "))}</div>`;
  } else if (t.tur === "band") {
    h += `<h4>Topilmalar</h4><div>${esc((t.topilmalar || []).join(", "))}</div><h4>Manbalar</h4>` +
      G.qoshnilar(t.id).filter(x => x.tur !== "hujjat").map(x => `<div>${esc(x.yorliq)} ${hb(x.holat)}</div>`).join("");
  } else {
    if (t.reestr) h += `<div class="m">Reestr raqami: ${esc(t.reestr)}</div>`;
    h += `<h4>Manba fayli</h4>` + (t.yol ? `<span class="yol">${esc(t.yol)}</span>` : `<span class="m">bilim bazasida aniqlanmadi</span>`);
    h += `<h4>Keltirgan mutaxassislar</h4>` + ((t.keltirgan || []).map(k => `<div class="kart"><div>${ism(k.agent)}</div><div class="m">${esc(k.id)} · band ${esc(k.band)} ${k.daraja ? "· " + esc(k.daraja) : ""}</div>${k.muammo ? `<div>${esc(k.muammo)}</div>` : ""}</div>`).join("") || `<div class="m">faqat iqtiboslar jadvalida</div>`);
    if ((t.iqtiboslar || []).length) h += `<h4>Iqtiboslar tekshiruvi (09_5)</h4>` + t.iqtiboslar.map(i => `<div class="kart">${hb(i.holat)}<div>${esc(i.iqtibos)}</div>${i.izoh ? `<div class="m">${esc(i.izoh)}</div>` : ""}</div>`).join("");
    const b = G.qoshnilar(t.id).filter(x => x.tur === "band").map(x => x.yorliq);
    if (b.length) h += `<h4>Hujjat bandlari</h4><div>${esc(b.join(", "))}</div>`;
  }
  el.innerHTML = h;
}

/* ---------------- mutaxassislar ---------------- */
function mutaxassislar() {
  $("legenda2").innerHTML = legenda();
  const id = $("ish-tanla").value;
  const holat = id ? (ishlar[id] || {}).agentlar || {} : null;
  $("mutlar").innerHTML = D.guruhlar.map(g => {
    const ag = D.agentlar.filter(a => a.guruh === g); if (!ag.length) return "";
    return `<h3 class="guruhsar">${esc(g)}</h3><div class="mut">` + ag.map(a => {
      const h = holat ? holatNorm(holat[a.nom]) : "";
      return `<a class="mk ${h}" href="#m-${escA(a.nom)}"><div class="m">${esc(a.bosqich)}-bosqich${h ? " · " + esc(HOLAT[h]) : ""}</div><h4>${esc(a.ism)}</h4><div class="tex">${esc(a.nom)}</div><p>${esc(a.vazifa || a.tavsif)}</p><p class="mk-q">Prompt va manbalar</p></a>`;
    }).join("") + `</div>`;
  }).join("");
}
$("ish-tanla").onchange = mutaxassislar;

/* ---------------- yuborish: db + assets ---------------- */
let _db, _as;
function dbOl() { return _db || (_db = (window.claude && window.claude.use) ? window.claude.use("db").catch(() => null) : Promise.resolve(null)); }
function assetsOl() { return _as || (_as = (window.claude && window.claude.use) ? window.claude.use("assets").catch(() => null) : Promise.resolve(null)); }
let tanlanganFayl = null;
const MAX = 15 * 1024 * 1024, BOLAK = 190000;
function faylTanla(f) {
  if (!f) return;
  const ext = (f.name.split(".").pop() || "").toLowerCase();
  if (!["docx", "doc", "pdf", "md"].includes(ext)) { $("tanlangan").textContent = "Faqat .docx, .doc, .pdf yoki .md"; tanlanganFayl = null; }
  else if (f.size > MAX) { $("tanlangan").textContent = "Fayl 15 MB dan katta"; tanlanganFayl = null; }
  else { tanlanganFayl = f; $("tanlangan").textContent = `${f.name} · ${(f.size / 1024).toFixed(0)} KB`; }
  $("yubor").disabled = !tanlanganFayl;
}
const tz = $("tashlash");
tz.onclick = () => $("fayl").click();
tz.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("fayl").click(); } };
$("fayl").onchange = e => faylTanla(e.target.files[0]);
["dragenter", "dragover"].forEach(ev => tz.addEventListener(ev, e => { e.preventDefault(); tz.classList.add("ustida"); }));
["dragleave", "drop"].forEach(ev => tz.addEventListener(ev, e => { e.preventDefault(); tz.classList.remove("ustida"); }));
tz.addEventListener("drop", e => faylTanla(e.dataTransfer.files[0]));

function bugun() { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; }
function b64(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = () => rej(r.error); r.readAsDataURL(f); }); }
function prog(x) { $("prog").hidden = x == null; $("prog").firstElementChild.style.width = ((x || 0) * 100).toFixed(0) + "%"; }

$("yubor").onclick = async () => {
  const f = tanlanganFayl; if (!f) return;
  const db = await dbOl();
  if (!db) { $("db-ogoh").hidden = false; $("yholat").textContent = "Ma'lumotlar bazasi mavjud emas."; return; }
  $("yubor").disabled = true; prog(0);
  const ext = f.name.split(".").pop().toLowerCase();
  const id = "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const ref = db.collection("navbat").doc(id);
  const yozuv = {fayl_nomi: f.name, bank: $("bank").value, sana: bugun(), holat: "yuklanmoqda", hajm: f.size, turi: ext, izoh: $("izoh").value.slice(0, 1000)};
  try {
    if (ext === "pdf" || ext === "md") {
      $("yholat").textContent = "Fayl yuklanmoqda…";
      const as = await assetsOl();
      if (!as) throw new Error("Fayl yuklash imkoniyati yo'q");
      const tip = ext === "pdf" ? "application/pdf" : "text/markdown";
      const r = await as.upload(new Blob([f], {type: tip}));
      Object.assign(yozuv, {asset_id: r.id, asset_url: r.url, saqlash: "assets", holat: "navbatda"});
      prog(1);
      await ref.set(yozuv);
    } else {
      // Word fayllar assets da qabul qilinmaydi: base64 bo'laklar navbat/<id>/bolaklar/<n> ga yoziladi
      $("yholat").textContent = "Fayl tayyorlanmoqda…";
      const s = await b64(f);
      const n = Math.ceil(s.length / BOLAK);
      Object.assign(yozuv, {saqlash: "db_base64", bolaklar: n});
      await ref.set(yozuv);
      for (let i = 0; i < n; i++) {
        await ref.collection("bolaklar").doc(String(i).padStart(4, "0")).set({i, b64: s.slice(i * BOLAK, (i + 1) * BOLAK)});
        prog((i + 1) / n); $("yholat").textContent = `Yuklanmoqda: ${i + 1} / ${n}`;
      }
      await ref.update({holat: "navbatda"});
    }
    $("yholat").textContent = "Navbatga qo'shildi: " + f.name;
    tanlanganFayl = null; $("tanlangan").textContent = ""; $("fayl").value = ""; $("izoh").value = "";
  } catch (e) {
    $("yholat").textContent = "Xato: " + (e.message || e.code || e);
    try { await ref.update({holat: "xato", xato: String(e.message || e.code || e).slice(0, 300)}); } catch (_) {}
  }
  prog(null); $("yubor").disabled = !tanlanganFayl;
};

/* ---------------- navbat va ishlar ---------------- */
let obuna = false;
async function obunaBol() {
  if (obuna) return; obuna = true;
  const db = await dbOl();
  if (!db) { $("ish-izoh").textContent = "Ma'lumotlar bazasi faqat claude.ai dagi sahifada (tizimga kirgan holda) ishlaydi."; $("db-ogoh").hidden = false; return; }
  const tm = setTimeout(() => { $("ish-izoh").textContent = "Ma'lumotlar bazasiga hali ulanib bo'lmadi, keyinroq yangilanadi."; }, 10000);
  db.collection("navbat").orderBy("sana", "desc").limit(200).onSnapshot(s => {
    if (!s.metadata.fromCache) clearTimeout(tm);
    navbat = s.docs.map(d => Object.assign({id: d.id}, d.data()));
    $("ish-izoh").textContent = "Holat avtomatik yangilanadi.";
    navbatChiz();
  }, e => { clearTimeout(tm); $("ish-izoh").textContent = "Navbatni o'qib bo'lmadi: " + e.code; });
  db.collection("ishlar").limit(200).onSnapshot(s => {
    ishlar = {}; s.docs.forEach(d => ishlar[d.id] = Object.assign({id: d.id}, d.data()));
    ishlarChiz();
  }, e => { $("ishlar-r").textContent = "Ishlarni o'qib bo'lmadi: " + e.code; });
}
const NH = {yuklanmoqda: "yuklanmoqda", navbatda: "navbatda", ishlayapti: "ishlayapti", tugadi: "tugadi", xato: "xato"};
function navbatChiz() {
  if (!navbat.length) { $("navbat-r").innerHTML = `<p class="m">Navbat bo'sh.</p>`; return; }
  $("navbat-r").innerHTML = `<table class="stack"><thead><tr><th>Fayl</th><th>Bank</th><th>Sana</th><th>Holat</th><th>Izoh</th></tr></thead><tbody>` +
    navbat.map(n => `<tr><td>${esc(n.fayl_nomi)}<div class="m">${n.hajm ? (n.hajm / 1024).toFixed(0) + " KB" : ""}</div></td><td>${esc(n.bank)}</td><td>${esc(n.sana)}</td><td><span class="belgi" style="background:${HOLAT_RANG[holatNorm(n.holat)] || "var(--k)"};color:${holatNorm(n.holat) === "kutmoqda" ? "inherit" : "#fff"}">${esc(NH[n.holat] || n.holat)}</span></td><td>${esc(n.izoh || n.xato || "")}</td></tr>`).join("") + `</tbody></table>`;
}
function ishlarChiz() {
  const sel = $("ish-tanla"), eski = sel.value;
  sel.innerHTML = `<option value="">Holatsiz (faqat tavsif)</option>` + Object.values(ishlar).map(i => `<option value="${esc(i.id)}">${esc(i.hujjat || i.id)} (${esc(i.bank || "")})</option>`).join("");
  sel.value = ishlar[eski] ? eski : "";
  mutaxassislar();
  const r = Object.values(ishlar);
  if (!r.length) { $("ishlar-r").innerHTML = `<p class="m">Hozircha ish yo'q. Tekshiruv sessiyasi ishga tushgach, shu yerda ko'rinadi.</p>`; return; }
  $("ishlar-r").innerHTML = r.map(i => {
    const fl = Array.isArray(i.natija_fayllari) ? i.natija_fayllari : [];
    return `<div class="panel" style="margin:10px 0"><div class="m">${esc(i.bank || "")} · ish ${esc(i.ish_id || i.id)}${i.yangilangan ? " · " + esc(i.yangilangan) : ""}</div><h3 style="margin:2px 0 8px">${esc(i.hujjat || "")}</h3>
      <div class="legenda">${legenda()}</div>${zanjir(i.agentlar || {})}
      ${fl.length ? `<h3>Natija fayllari</h3><div class="fayllar">` + fl.map(f => {
        const ob = typeof f === "string" ? {nom: f.split("/").pop(), url: f} : f;
        const url = String(ob.url || "");
        const ok = url.startsWith("/_blob/") || url.startsWith("fayllar/") || url.startsWith("https://");
        return ok ? faylKart({nom: ob.nom || url, url, tur: ob.tur || "natija", hajm: ob.hajm}) : `<div class="fayl"><div class="n">${esc(ob.nom || url)}</div></div>`;
      }).join("") + `</div>` : ""}</div>`;
  }).join("");
  $("ishlar-r").querySelectorAll(".fayl button").forEach(el => el.onclick = async () => {
    el.disabled = true; try { await saqlaUrl(el.dataset.url, el.dataset.nom); } catch (e) { el.textContent = "Fayl sahifaga qo'shilmagan"; } el.disabled = false;
  });
}

/* ---------------- prompt va manbalar (agentlar.json, mutaxassis.js) ---------------- */
let A = null, _A = null, G2 = null;
function agentlarOl() { return _A || (_A = fetch("agentlar.json").then(r => r.json()).then(d => (A = d)).catch(e => { _A = null; throw e; })); }
function agentSahifa(nom) {
  agentlarOl().then(d => {
    Mutaxassis.sahifa($("agent-sahifa"), d, nom, {
      ochish: n => location.hash = "m-" + n,
      manbaOch: id => { location.hash = "boglanish"; setTimeout(() => G2 && G2.tanla(id), 80); },
    });
  }).catch(e => { $("agent-sahifa").textContent = "agentlar.json o'qilmadi: " + e.message; });
}
function boglanish() {
  agentlarOl().then(d => {
    if (!G2) { $("graf2").innerHTML = ""; G2 = Mutaxassis.graf($("graf2"), d, {ochish: n => location.hash = "m-" + n}); }
    else G2.chiz();
  }).catch(e => { $("graf2").textContent = "agentlar.json o'qilmadi: " + e.message; });
}

/* ---------------- marshrut ---------------- */
function korsat(v) {
  ["ofis", "jonli", "arxiv", "mutaxassislar", "agent", "boglanish", "yuborish", "ishlar", "fayllar"].forEach(k => $("v-" + k).hidden = k !== v);
  if (window.Ishxona) { if (v === "ofis") Ishxona.och($("ofis")); else Ishxona.yop(); }
  document.querySelectorAll("nav a[data-v]").forEach(a => a.setAttribute("aria-current", a.dataset.v === v || (v === "agent" && a.dataset.v === "mutaxassislar") ? "page" : "false"));
  if (v === "ishlar" || v === "mutaxassislar" || v === "yuborish") obunaBol();
  if (v === "arxiv" && G) setTimeout(() => G.chiz(), 30);
}
function marshrut() {
  if (!D) return;
  const h = location.hash.slice(1);
  if (hujjatlar[h]) { korsat("arxiv"); if (h !== joriy) hujjatOch(h); }
  else if (h.startsWith("m-") && D.agentlar.some(a => a.nom === h.slice(2))) { korsat("agent"); agentSahifa(h.slice(2)); window.scrollTo({top: 0}); }
  else if (h === "boglanish") { korsat("boglanish"); boglanish(); }
  else if (h === "fayllar") { korsat("fayllar"); window.Fayllar.och(); }
  else if (["ofis", "arxiv", "mutaxassislar", "yuborish", "ishlar"].includes(h)) korsat(h);
  else if (!h) korsat("ofis");
  else { korsat("jonli"); if (window.Jonli) window.Jonli.marshrut(h); }
}
addEventListener("hashchange", marshrut);
}
