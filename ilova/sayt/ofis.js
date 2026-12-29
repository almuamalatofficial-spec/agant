/* 3D ofis: agentlar stollarda haqiqiy hujjat ustida ishlaydi (ikkala sahifa uchun umumiy kod).
   Ma'lumot: agentlar.json, jonli.json, jonli_hujjat/<ish_id>.json. three.js: vendor/three.min.js.
   Topilmalar, bandlar va bosqich holati haqiqiy; ko'rsatish tezligi ko'rgazmali (vaqt shkalasi yozib olinmagan).
   Ishlatish: Ofis.och(konteyner) — bo'lim ko'rsatilganda; Ofis.yop() — yashirilganda. */
(() => {
"use strict";
const DARAJA = {KRITIK: "#d32f2f", YUQORI: "#ef6c00", "O'RTA": "#f9a825", PAST: "#78909c"};
const GURUH_RANG = ["#1f6f8b", "#2e7d32", "#8e24aa", "#c77700", "#00838f", "#5d4037", "#3949ab", "#ad1457"];
const TERI = ["#f1c7a5", "#e0ac86", "#c98f6b", "#a8724f", "#f5d0b5", "#d9a07a"];
const SOCH = ["#2b1d14", "#3b2a20", "#1a1a1a", "#5a3b25", "#6b6b6b", "#24170f"];
const HOLAT_NOM = {kutadi: "navbatda", oqiyapti: "o'qiyapti", yozyapti: "topilma yozyapti", tugadi: "tugatdi", kerak_emas: "kerak emas", jonli: "hozir ishlayapti"};
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const tekis = p => Array.isArray(p) ? p.map(tekis).filter(Boolean).join(" · ") : String(p ?? "");
const alias = n => String(n || "").replace(/^shariat-/, "islomiy-moliya-");
const kamHarakat = matchMedia("(prefers-reduced-motion: reduce)").matches;

let K, R, S, CAM, ISH = [], AG = {}, AGL = [], KONV = [], ST = {}, H = null, JADVAL = [], joriyIsh = null;
let vaqt = 0, tezlik = 1, pauza = false, oxirgi = 0, evI = 0, ishla = false, kuzat = true, fokus = null, hover = null;
let orb = {th: -0.32, ph: 0.92, r: 44, nishon: null}, orbNishon = null, ekran, ekranCtx, ekranTex, hujjatMesh = [], uchish = [];
let tayyor = null, sorovRaf = 0, oxirgiKuzat = 0;

/* ---------------- ma'lumot ---------------- */
function yukla() {
  if (tayyor) return tayyor;
  return tayyor = Promise.all([fetch("agentlar.json").then(r => r.json()), fetch("jonli.json", {cache: "no-store"}).then(r => r.json())])
    .then(([a, j]) => {
      AGL = a.agentlar; KONV = a.konveyer || [];
      for (const x of AGL) { AG[x.nom] = x; AG[alias(x.nom)] = x; }
      ISH = (j.ishlar || []).filter(i => i.matn !== null);
    });
}
const agentOl = n => AG[n] || AG[alias(n)];
const ismQisqa = a => (a?.ism || a?.nom || "").split(" ")[0];

/* ---------------- sahna ---------------- */
function mat(c, o = {}) { return new THREE.MeshStandardMaterial(Object.assign({color: c, roughness: 0.75, metalness: 0.02}, o)); }
function quti(w, h, d, m, x = 0, y = 0, z = 0, ota) {
  const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z);
  q.castShadow = q.receiveShadow = true; (ota || S).add(q); return q;
}
function silindr(rt, rb, h, m, x, y, z, ota, seg = 20) {
  const q = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); q.position.set(x, y, z);
  q.castShadow = true; q.receiveShadow = true; (ota || S).add(q); return q;
}

function joylar() {
  /* stansiyalar: bosqich bo'yicha zonalar (chapdan o'ngga — hujjat oqimi) */
  const P = {};
  const zona = (ro, x0, z0, ust, dx = 3.5, dz = 3.6) => ro.forEach((n, i) => { P[n] = {x: x0 + (i % ust) * dx, z: z0 + Math.floor(i / ust) * dz}; });
  const kalit = k => (KONV.find(s => s.kalit === k) || {}).agentlar || [];
  const real = l => l.filter(n => agentOl(n));
  zona(real([...kalit("0"), ...kalit("1")]), -21, -3, 1, 0, 5);
  const A = real(kalit("A"));
  zona(A, -13.5, -7.5, 7);
  zona(real(kalit("B")), 13.5, -7.5, 1, 0, 4.2);
  zona(real([...kalit("10"), ...kalit("10.5"), ...kalit("11")]), 19.5, -7.5, 1, 0, 4.2);
  let i = 0; for (const a of AGL) if (!P[a.nom] && !P[alias(a.nom)]) { P[a.nom] = {x: -13.5 + (i % 7) * 3.5, z: 6 + Math.floor(i / 7) * 3.6}; i++; }
  return P;
}

function parket() {
  const c = document.createElement("canvas"); c.width = 512; c.height = 512; const x = c.getContext("2d");
  const ranglar = ["#c9ab84", "#c3a47c", "#cfb28c", "#bf9f77", "#d3b792"];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) {
    const off = (i % 2) * 64, y = i * 64;
    x.fillStyle = ranglar[(i * 3 + j * 7) % ranglar.length]; x.fillRect(j * 128 - off, y, 128, 64); x.fillRect(j * 128 - off + 512, y, 128, 64);
    x.strokeStyle = "rgba(90,60,30,.25)"; x.lineWidth = 2; x.strokeRect(j * 128 - off, y, 128, 64);
    x.strokeStyle = "rgba(120,85,50,.10)"; x.lineWidth = 1;
    for (let k = 0; k < 5; k++) { x.beginPath(); x.moveTo(j * 128 - off, y + 8 + k * 11); x.bezierCurveTo(j * 128 - off + 40, y + 4 + k * 12, j * 128 - off + 90, y + 14 + k * 10, j * 128 - off + 128, y + 8 + k * 11); x.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 6); t.anisotropy = 8;
  if ("colorSpace" in t) t.colorSpace = THREE.SRGBColorSpace; return t;
}
function sahnaQur() {
  R = new THREE.WebGLRenderer({antialias: true, powerPreference: "high-performance"});
  R.setPixelRatio(Math.min(devicePixelRatio, 2));
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  if ("outputColorSpace" in R) R.outputColorSpace = THREE.SRGBColorSpace;
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
  K.querySelector(".of-sahna").prepend(R.domElement);
  S = new THREE.Scene(); S.background = new THREE.Color("#cfd8d6"); S.fog = new THREE.Fog("#cfd8d6", 70, 140);
  CAM = new THREE.PerspectiveCamera(38, 1, 0.1, 400);

  S.add(new THREE.HemisphereLight("#fff6e8", "#6d7b80", 0.75));
  const quyosh = new THREE.DirectionalLight("#fff1dc", 1.6); quyosh.position.set(-18, 34, 22);
  quyosh.castShadow = true; quyosh.shadow.mapSize.set(2048, 2048);
  Object.assign(quyosh.shadow.camera, {left: -34, right: 34, top: 22, bottom: -22, near: 1, far: 90}); quyosh.shadow.bias = -0.0004;
  S.add(quyosh);
  const iliq = new THREE.PointLight("#ffd9a8", 0.5, 60); iliq.position.set(0, 9, 4); S.add(iliq);

  /* pol, devorlar, derazalar */
  const pol = new THREE.Mesh(new THREE.PlaneGeometry(64, 36), mat("#ffffff", {roughness: 0.55, map: parket()}));
  pol.rotation.x = -Math.PI / 2; pol.receiveShadow = true; S.add(pol);
  const gilam = new THREE.Mesh(new THREE.PlaneGeometry(27, 13), mat("#5f7580", {roughness: 1}));
  gilam.rotation.x = -Math.PI / 2; gilam.position.set(-3, 0.01, -3.9); gilam.receiveShadow = true; S.add(gilam);
  const devor = mat("#ece8e1", {roughness: 0.9});
  quti(64, 9, 0.4, devor, 0, 4.5, -14);
  quti(0.4, 9, 36, devor, -32, 4.5, 4);
  const oyna = mat("#bfe3f2", {roughness: 0.05, metalness: 0.1, emissive: "#9fd2ea", emissiveIntensity: 0.35});
  for (let z = -9; z <= 15; z += 6) quti(0.08, 4.2, 4.6, oyna, -31.75, 4.6, z);
  for (const x of [-26, 24, 29]) quti(4.4, 4.2, 0.08, oyna, x, 4.6, -13.75);
  /* shisha to'siqlar zonalar orasida */
  const shisha = mat("#d8eef2", {transparent: true, opacity: 0.22, roughness: 0.05});
  quti(0.06, 2.4, 14, shisha, -17.2, 1.2, -2); quti(0.06, 2.4, 14, shisha, 11.2, 1.2, -2);
  const rom = mat("#3d4a50", {metalness: 0.5, roughness: 0.4});
  for (const x of [-17.2, 11.2]) { quti(0.12, 0.1, 14, rom, x, 2.42, -2); quti(0.12, 0.1, 14, rom, x, 0.05, -2); }
  /* o'simliklar */
  const tuvak = mat("#7b5e48"), barg = mat("#3f7d4a", {roughness: 0.9});
  for (const [x, z] of [[-29, -11], [-29, 12], [9.5, -12], [26, 10], [-17, 8], [11, 8]]) {
    silindr(0.45, 0.35, 0.8, tuvak, x, 0.4, z);
    for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.55 - k * 0.05, 12, 10), barg); b.position.set(x + Math.sin(k * 2.1) * 0.25, 1.1 + k * 0.32, z + Math.cos(k * 2.1) * 0.25); b.castShadow = true; S.add(b); }
  }
  /* katta ekran (orqa devorda) */
  ekran = document.createElement("canvas"); ekran.width = 1024; ekran.height = 440; ekranCtx = ekran.getContext("2d");
  ekranTex = new THREE.CanvasTexture(ekran); if ("colorSpace" in ekranTex) ekranTex.colorSpace = THREE.SRGBColorSpace;
  quti(13.4, 5.9, 0.25, mat("#1c2326", {metalness: 0.4, roughness: 0.3}), -3, 5.2, -13.7);
  const ek = new THREE.Mesh(new THREE.PlaneGeometry(13, 5.58), new THREE.MeshBasicMaterial({map: ekranTex, toneMapped: false}));
  ek.position.set(-3, 5.2, -13.55); S.add(ek);
  /* server shkafi (topilmalarni yig'ish) va printer (yakuniy to'plam) */
  const qora = mat("#23292c", {metalness: 0.5, roughness: 0.35});
  ST.__server = quti(1.6, 3.2, 1.2, qora, 13.5, 1.6, 6);
  ST.__chiroq = []; for (let k = 0; k < 6; k++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.02), new THREE.MeshBasicMaterial({color: "#20e3a0"})); c.position.set(13.5, 0.6 + k * 0.45, 6.61); S.add(c); ST.__chiroq.push(c); }
  ST.__printer = quti(1.4, 0.9, 1, mat("#e6e8e9"), 19.5, 0.45, 6.5);

  const P = joylar();
  for (const a of AGL) stansiya(a, P[a.nom] || P[alias(a.nom)]);
  hujjatMesh = [];
  addEventListener("resize", olcham); olcham();
  boshqaruv();
}

function guruhRang(a) {
  const g = [...new Set(AGL.map(x => x.guruh))];
  return GURUH_RANG[Math.max(0, g.indexOf(a.guruh)) % GURUH_RANG.length];
}

function stansiya(a, p) {
  if (!p) return;
  const g = new THREE.Group(); g.position.set(p.x, 0, p.z); S.add(g);
  const yogoch = mat("#8a6446", {roughness: 0.55}), metall = mat("#40484c", {metalness: 0.6, roughness: 0.35});
  /* stol */
  quti(2.6, 0.08, 1.3, yogoch, 0, 0.98, -0.25, g);
  for (const [x, z] of [[-1.2, -0.8], [1.2, -0.8], [-1.2, 0.3], [1.2, 0.3]]) quti(0.07, 0.96, 0.07, metall, x, 0.48, z, g);
  /* monitor */
  quti(0.12, 0.4, 0.12, metall, 0, 1.22, -0.7, g); quti(0.5, 0.03, 0.3, metall, 0, 1.03, -0.7, g);
  quti(1.36, 0.82, 0.06, mat("#15191b", {metalness: 0.3, roughness: 0.3}), 0, 1.75, -0.74, g);
  const cv = document.createElement("canvas"); cv.width = 512; cv.height = 300;
  const tex = new THREE.CanvasTexture(cv); if ("colorSpace" in tex) tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sm = new THREE.MeshBasicMaterial({map: tex, toneMapped: false});
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.74), sm); scr.position.set(0, 1.75, -0.705); g.add(scr);
  /* klaviatura, qog'ozlar, krujka */
  quti(0.8, 0.03, 0.26, mat("#d9dcde"), 0, 1.04, -0.2, g);
  silindr(0.07, 0.06, 0.16, mat(["#f4f4f4", "#3b6e8f", "#b2463a"][a.nom.length % 3]), 0.95, 1.1, -0.4, g, 12);
  /* stul */
  const stul = new THREE.Group(); stul.position.set(0, 0, 0.75); g.add(stul);
  const qopq = mat("#2f3538", {roughness: 0.8});
  quti(0.7, 0.1, 0.65, qopq, 0, 0.55, 0, stul); quti(0.7, 0.8, 0.1, qopq, 0, 1.0, 0.33, stul);
  silindr(0.04, 0.04, 0.5, metall, 0, 0.28, 0, stul, 8); silindr(0.32, 0.32, 0.04, metall, 0, 0.04, 0, stul, 5);
  /* odam */
  const n = a.nom.length + (a.ism || "").length, kiyim = mat(guruhRang(a), {roughness: 0.85});
  const teri = mat(TERI[n % TERI.length], {roughness: 0.6}), soch = mat(SOCH[(n * 7) % SOCH.length], {roughness: 0.9});
  const odam = new THREE.Group(); odam.position.set(0, 0, 0.72); g.add(odam);
  const ayol = /a$/i.test((a.ism || "").split(" ")[0]);
  const tana = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.52, 6, 14), kiyim); tana.position.set(0, 1.12, 0.02); tana.castShadow = true; odam.add(tana);
  const bosh = new THREE.Group(); bosh.position.set(0, 1.72, -0.02); odam.add(bosh);
  const yuz = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 16), teri); yuz.castShadow = true; bosh.add(yuz);
  const sch = new THREE.Mesh(new THREE.SphereGeometry(0.215, 20, 16, 0, Math.PI * 2, 0, ayol ? Math.PI * 0.62 : Math.PI * 0.45), soch);
  sch.rotation.x = 0.35; sch.position.set(0, 0.02, 0.02); bosh.add(sch);
  if (ayol) { const r = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.25, 4, 10), soch); r.position.set(0, -0.12, 0.1); bosh.add(r); }
  const qol = [];
  for (const s of [-1, 1]) {
    const q = new THREE.Group(); q.position.set(s * 0.3, 1.38, 0); odam.add(q);
    const y = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.42, 4, 8), kiyim); y.position.set(0, -0.2, -0.12); y.rotation.x = 1.05; y.castShadow = true; q.add(y);
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), teri); k.position.set(-s * 0.06, -0.34, -0.42); q.add(k);
    qol.push(q);
  }
  for (const s of [-1, 1]) { const o = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.45, 4, 8), mat("#2c3439")); o.position.set(s * 0.14, 0.66, -0.2); o.rotation.x = Math.PI / 2; odam.add(o); }
  /* holat halqasi polda */
  const halqa = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.62, 48), new THREE.MeshBasicMaterial({color: "#9aa5a8", transparent: true, opacity: 0.0}));
  halqa.rotation.x = -Math.PI / 2; halqa.position.y = 0.02; g.add(halqa);
  /* yorliq (HTML) */
  const yor = document.createElement("div"); yor.className = "of-yor"; yor.dataset.agent = a.nom;
  K.querySelector(".of-yorliqlar").append(yor);
  ST[a.nom] = {a, g, cv, ctx: cv.getContext("2d"), tex, scr, odam, bosh, qol, halqa, yor, holat: "kutadi", band: null, f: null, fT: 0, fD: 1, n: 0, jami: null, oqildi: [], ekranKalit: ""};
  if (alias(a.nom) !== a.nom) ST[alias(a.nom)] = ST[a.nom];
  monitorChiz(ST[a.nom], true);
}

function olcham() {
  if (!R) return;
  const el = K.querySelector(".of-sahna"), w = el.clientWidth, h = el.clientHeight;
  R.setSize(w, h, false); CAM.aspect = w / Math.max(1, h); CAM.updateProjectionMatrix();
}

/* ---------------- monitor va katta ekran ---------------- */
function satrlar(ctx, matn, x, y, w, lh, max) {
  const so = String(matn).split(/\s+/); let q = "", n = 0;
  for (const s of so) {
    const t = q ? q + " " + s : s;
    if (ctx.measureText(t).width > w && q) { ctx.fillText(q, x, y + n * lh); n++; q = s; if (n >= max) return n; } else q = t;
  }
  if (q && n < max) { ctx.fillText(q, x, y + n * lh); n++; }
  return n;
}
function bandMatn(id) { const b = H && H.bmap[id]; return b ? (b.r ? b.r + " " : "") + tekis(b.p) : ""; }

function monitorChiz(s, majbur) {
  const f = s.f, typed = s.holat === "yozyapti" && f ? Math.min(1, s.fT) : 1;
  const k = [s.holat, s.band, f && f.id, Math.round(typed * 40), s.n, H && H.id].join("|");
  if (!majbur && k === s.ekranKalit) return; s.ekranKalit = k;
  const c = s.ctx, W = 512, Hh = 300;
  if (s.holat === "kutadi" || s.holat === "kerak_emas") {
    c.fillStyle = "#0e1316"; c.fillRect(0, 0, W, Hh);
    c.fillStyle = "#3b4a52"; c.font = "600 26px system-ui,sans-serif"; c.textAlign = "center";
    c.fillText(s.holat === "kerak_emas" ? "Bu hujjat uchun kerak emas" : "Navbatda", W / 2, Hh / 2); c.textAlign = "left";
    s.tex.needsUpdate = true; return;
  }
  c.fillStyle = "#f7f8f6"; c.fillRect(0, 0, W, Hh);
  c.fillStyle = guruhRang(s.a); c.fillRect(0, 0, W, 34);
  c.fillStyle = "#fff"; c.font = "600 18px system-ui,sans-serif";
  c.fillText((s.a.ism || s.a.nom) + " · " + (H ? H.nom : ""), 12, 23);
  if (s.holat === "tugadi") {
    c.fillStyle = "#2e7d32"; c.font = "700 30px system-ui,sans-serif"; c.fillText("✓ Tekshiruv tugadi", 20, 100);
    c.fillStyle = "#33424a"; c.font = "20px system-ui,sans-serif";
    c.fillText(s.n ? s.n + " ta topilma hujjat bandlariga yozildi" : (s.jami ? s.jami + " ta topilma (hisobotda)" : "Bandlarga bog'langan topilma yo'q"), 20, 140);
    s.tex.needsUpdate = true; return;
  }
  /* hujjat matni (o'qilayotgan band) */
  c.fillStyle = "#e8eef0"; c.fillRect(10, 44, W - 20, s.holat === "yozyapti" ? 96 : 240);
  c.fillStyle = "#6b7b82"; c.font = "600 13px system-ui,sans-serif"; c.fillText(s.band ? "BAND " + (H.bmap[s.band]?.r || "") : "HUJJAT", 18, 62);
  c.fillStyle = "#26343b"; c.font = "15px Georgia,serif";
  satrlar(c, bandMatn(s.band) || "…", 18, 82, W - 40, 19, s.holat === "yozyapti" ? 3 : 10);
  if (s.holat === "yozyapti" && f) {
    const r = DARAJA[f.daraja] || "#78909c";
    c.fillStyle = r; c.fillRect(10, 150, 6, 140);
    c.fillStyle = r; c.font = "700 15px system-ui,sans-serif"; c.fillText((f.turi || "") + " · " + (f.daraja || ""), 24, 168);
    c.fillStyle = "#1d2a30"; c.font = "15px system-ui,sans-serif";
    const m = String(f.muammo || f.tavsiya || ""), t = m.slice(0, Math.max(1, Math.floor(m.length * typed)));
    satrlar(c, t + (typed < 1 && (performance.now() / 300 | 0) % 2 ? "▍" : ""), 24, 190, W - 44, 19, 5);
  }
  s.tex.needsUpdate = true;
}

function ekranChiz() {
  const c = ekranCtx, W = 1024, Hh = 440;
  const g = c.createLinearGradient(0, 0, W, Hh); g.addColorStop(0, "#0d2f3b"); g.addColorStop(1, "#123f4d");
  c.fillStyle = g; c.fillRect(0, 0, W, Hh);
  c.fillStyle = "#8fd3d9"; c.font = "600 22px system-ui,sans-serif"; c.fillText("HOZIR TEKSHIRILAYOTGAN HUJJAT", 40, 52);
  c.fillStyle = "#fff"; c.font = "700 40px system-ui,sans-serif"; satrlar(c, H ? H.nom : "—", 40, 102, W - 80, 46, 2);
  const sanoq = {KRITIK: 0, YUQORI: 0, "O'RTA": 0, PAST: 0}; let jami = 0;
  for (const s of Object.values(ST)) if (s && s.yozildi) for (const f of s.yozildi) { sanoq[f.daraja] = (sanoq[f.daraja] || 0) + 1; jami++; }
  const ks = Object.keys(sanoq);
  ks.forEach((k, i) => {
    const x = 40 + i * 240;
    c.fillStyle = "rgba(255,255,255,.07)"; c.fillRect(x, 210, 220, 140);
    c.fillStyle = DARAJA[k]; c.fillRect(x, 210, 220, 8);
    c.fillStyle = "#fff"; c.font = "700 64px system-ui,sans-serif"; c.fillText(String(sanoq[k]), x + 20, 300);
    c.fillStyle = "#a9c7cc"; c.font = "600 20px system-ui,sans-serif"; c.fillText(k, x + 20, 336);
  });
  const st = JADVAL.bosqichNomi || "";
  c.fillStyle = "#cfe9ec"; c.font = "22px system-ui,sans-serif"; c.fillText(`Bosqich: ${st}   ·   yozilgan topilmalar: ${jami}`, 40, 400);
  ekranTex.needsUpdate = true;
}

/* ---------------- jadval (haqiqiy natijalardan) ---------------- */
function jadvalQur(ish, h) {
  const ev = [], top = {};
  const tartib = {}; (h?.bandlar || []).forEach((b, i) => { tartib[b.id] = i; });
  for (const f of h?.topilmalar || []) {
    const a = agentOl(f.agent); if (!a) continue;
    (top[a.nom] = top[a.nom] || []).push(f);
  }
  for (const k in top) top[k].sort((x, y) => (tartib[(x.bandlar || [])[0]] ?? 1e9) - (tartib[(y.bandlar || [])[0]] ?? 1e9));
  const bandIds = (h?.bandlar || []).map(b => b.id);
  let T = 0.6, oldingi = [];
  for (const st of ish.bosqichlar || []) {
    const kart = st.kartalar || [];
    const ishchilar = kart.filter(k => agentOl(k.agent) && (k.holat === "tugadi" || (top[agentOl(k.agent).nom] || []).length));
    const jonli = kart.filter(k => agentOl(k.agent) && k.holat === "ishlayapti");
    const jarayon = kart.filter(k => !agentOl(k.agent) && k.holat === "tugadi");
    for (const k of kart) if (agentOl(k.agent) && k.holat === "kerak_emas") ev.push({t: 0, k: "kerak_emas", a: agentOl(k.agent).nom});
    if (!ishchilar.length && !jarayon.length && !jonli.length) continue;
    const ga = [...ishchilar, ...jonli].map(k => agentOl(k.agent).nom);
    if (ga.length) { ev.push({t: T, k: "uch", dan: oldingi, ga, d: 1.4}); T += 1.5; }
    ev.push({t: T, k: "bosqich", nom: st.sarlavha});
    let uz = 0;
    for (const k of ishchilar) {
      const a = agentOl(k.agent).nom, fl = top[a] || [];
      let t = T; ev.push({t, k: "boshla", a});
      const n = Math.min(6, bandIds.length);
      for (let i = 0; i < n; i++) ev.push({t: t + i * 0.45, k: "band", a, b: bandIds[Math.floor(i * bandIds.length / n)]});
      t += n * 0.45 + 0.3;
      fl.forEach((f, i) => {
        const tolik = i < 6, d = tolik ? 2.6 : 0.35;
        ev.push({t, k: "band", a, b: (f.bandlar || [])[0] || null});
        ev.push({t: t + 0.4, k: "yoz", a, f, d});
        t += 0.4 + d + (tolik ? 0.45 : 0.1);
      });
      ev.push({t, k: "tugadi", a, n: fl.length, jami: (k.natija || {}).jami});
      uz = Math.max(uz, t - T);
    }
    for (const k of jarayon) { ev.push({t: T, k: "jarayon", nom: st.sarlavha}); uz = Math.max(uz, 2.2); }
    for (const k of jonli) { ev.push({t: T, k: "jonli", a: agentOl(k.agent).nom}); uz = Math.max(uz, 2); }
    T += uz + 0.8;
    if (ga.length) oldingi = ga;
  }
  ev.sort((x, y) => x.t - y.t);
  ev.oxir = T; ev.bosqichNomi = "";
  return ev;
}

/* ---------------- holatni qo'llash ---------------- */
function tozala() {
  for (const s of new Set(Object.values(ST))) if (s && s.a) { Object.assign(s, {holat: "kutadi", band: null, f: null, n: 0, jami: null, yozildi: []}); monitorChiz(s, true); }
  for (const m of hujjatMesh) S.remove(m); hujjatMesh = []; uchish = [];
  evI = 0; vaqt = 0; JADVAL.bosqichNomi = "";
  K.querySelectorAll(".of-band").forEach(b => { b.classList.remove("faol"); b.style.removeProperty("--rang"); b.querySelector(".of-izohlar").innerHTML = ""; });
  K.querySelector(".of-bogsiz").innerHTML = ""; K.querySelector(".of-bogsiz").hidden = true;
  K.querySelector(".of-lenta").innerHTML = "";
  ekranChiz();
}
function lenta(html, rang) {
  const l = K.querySelector(".of-lenta"), d = document.createElement("div");
  d.innerHTML = html; if (rang) d.style.setProperty("--rang", rang);
  l.prepend(d); while (l.children.length > 5) l.lastChild.remove();
}
function qogoz(s) {
  const m = new THREE.Group();
  for (let i = 0; i < 3; i++) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.012, 0.62), mat("#fbfbf7", {roughness: 0.9})); q.position.y = i * 0.016; q.rotation.y = (i - 1) * 0.06; q.castShadow = true; m.add(q); }
  return m;
}
function stolUstida(nom) { const s = ST[nom]; return s ? new THREE.Vector3(s.g.position.x + 0.7, 1.04, s.g.position.z - 0.15) : new THREE.Vector3(-26, 1, -8); }

function qolla(e, jim) {
  const s = e.a && ST[e.a];
  if (e.k === "kerak_emas" && s) { s.holat = "kerak_emas"; monitorChiz(s, true); }
  else if (e.k === "bosqich") { JADVAL.bosqichNomi = e.nom; if (!jim) lenta(`<b>${esc(e.nom)}</b> bosqichi boshlandi`); ekranChiz(); }
  else if (e.k === "uch") {
    for (const m of hujjatMesh) S.remove(m); hujjatMesh = [];
    for (const n of e.ga) {
      const m = qogoz(); S.add(m); hujjatMesh.push(m);
      const dan = e.dan.length ? stolUstida(e.dan[0]) : new THREE.Vector3(-30, 1, 10), ga = stolUstida(n);
      if (jim) m.position.copy(ga); else { m.position.copy(dan); uchish.push({m, dan, ga, t0: e.t, d: e.d}); }
    }
  } else if (e.k === "boshla" && s) { s.holat = "oqiyapti"; if (!jim) lenta(`<b>${esc(s.a.ism)}</b> hujjatni o'qishni boshladi`, guruhRang(s.a)); }
  else if (e.k === "band" && s) { s.band = e.b; if (s.holat !== "tugadi") s.holat = "oqiyapti"; s.f = null; if (!jim) bandFaol(); }
  else if (e.k === "yoz" && s) { s.holat = "yozyapti"; s.f = e.f; s.fT0 = e.t; s.fD = e.d; s.fT = jim ? 1 : 0; s.kutYoz = e; if (jim) yozildi(s, e.f, true); }
  else if (e.k === "tugadi" && s) {
    if (s.kutYoz) { yozildi(s, s.kutYoz.f, jim); s.kutYoz = null; }
    s.holat = "tugadi"; s.band = null; s.f = null; s.n = e.n; s.jami = e.jami;
    if (!jim) { lenta(`<b>${esc(s.a.ism)}</b> tugatdi: ${e.n ? e.n + " ta topilma" : e.jami ? e.jami + " ta topilma (hisobotda)" : "bandga bog'langan topilma yo'q"}`, "#2e7d32"); bandFaol(); }
  } else if (e.k === "jarayon") { if (!jim) lenta(`${esc(e.nom)}: bajarildi`, "#455a64"); }
  else if (e.k === "jonli" && s) { s.holat = "jonli"; if (!jim) lenta(`<b>${esc(s.a.ism)}</b> hozir shu hujjat ustida ishlayapti`, "#1e88e5"); }
  if (s) monitorChiz(s, true);
}
function yozildi(s, f, jim) {
  if (s.yozildi.includes(f)) return;
  s.yozildi.push(f);
  const r = DARAJA[f.daraja] || "#78909c";
  const html = `<div class="of-izoh" style="--rang:${r}"><span class="of-iz-b">${esc(f.daraja || "")} · ${esc(f.turi || "")}</span> <b>${esc(s.a.ism)}</b>: ${esc(String(f.muammo || "").slice(0, 260))}${String(f.muammo || "").length > 260 ? "…" : ""}${f.manba ? `<span class="of-iz-m">Manba: ${esc(String(f.manba).slice(0, 140))}</span>` : ""}</div>`;
  const b = (f.bandlar || [])[0] && K.querySelector(`.of-band[data-id="${CSS.escape(f.bandlar[0])}"] .of-izohlar`);
  if (b) b.insertAdjacentHTML("beforeend", html);
  else { const z = K.querySelector(".of-bogsiz"); z.hidden = false; z.insertAdjacentHTML("beforeend", html); }
  if (!jim) { lenta(`<b>${esc(s.a.ism)}</b> ${esc(f.joy || "")} bo'yicha <span style="color:${r};font-weight:700">${esc(f.daraja || "")}</span> topilma yozdi`, r); ekranChiz(); }
}
function bandFaol() {
  const faol = {};
  for (const s of new Set(Object.values(ST))) if (s && s.a && s.band && (s.holat === "oqiyapti" || s.holat === "yozyapti")) faol[s.band] = guruhRang(s.a);
  K.querySelectorAll(".of-band.faol").forEach(b => { if (!faol[b.dataset.id]) { b.classList.remove("faol"); b.style.removeProperty("--rang"); } });
  let oxir = null;
  for (const [id, r] of Object.entries(faol)) { const b = K.querySelector(`.of-band[data-id="${CSS.escape(id)}"]`); if (b) { b.classList.add("faol"); b.style.setProperty("--rang", r); oxir = b; } }
  const hj = K.querySelector(".of-hujjat");
  if (oxir && K.querySelector(".of-avto").checked) hj.scrollTo({top: oxir.offsetTop - hj.clientHeight / 3, behavior: kamHarakat ? "auto" : "smooth"});
}

/* ---------------- ish tanlash ---------------- */
async function ishOch(id) {
  const ish = ISH.find(i => i.id === id) || ISH[0]; if (!ish) return;
  joriyIsh = ish; K.querySelector(".of-ish").value = ish.id;
  const hj = K.querySelector(".of-hujjat-ich"); hj.innerHTML = `<p class="of-m">Hujjat yuklanmoqda…</p>`;
  let h = null;
  try { const v = (ish.matn || {}).v || ""; h = await (await fetch(`jonli_hujjat/${encodeURIComponent(ish.id)}.json?v=${encodeURIComponent(v)}`, {cache: "no-store"})).json(); } catch (e) { h = null; }
  if (joriyIsh !== ish) return;
  H = h ? Object.assign(h, {bmap: Object.fromEntries((h.bandlar || []).map(b => [b.id, b]))}) : {nom: ish.nom, bandlar: [], topilmalar: [], bmap: {}};
  hj.innerHTML = (H.bandlar || []).map(b => `<div class="of-band${b.h ? " of-sar" : ""}" data-id="${esc(b.id)}"><div class="of-bm">${b.r ? `<span class="of-br">${esc(b.r)}</span>` : ""}${esc(tekis(b.p).slice(0, 700))}</div><div class="of-izohlar"></div></div>`).join("") || `<p class="of-m">Bu ish uchun hujjat matni eksport qilinmagan — topilmalar pastda.</p>`;
  JADVAL = jadvalQur(ish, H);
  const jonli = (ish.ishlayapti | 0) > 0;
  K.querySelector(".of-belgi").innerHTML = jonli
    ? `<span class="of-jonli">● JONLI</span> Bu hujjat hozir tekshirilmoqda: tugagan bosqichlar qayta ko'rsatiladi, ishlayotganlar jonli belgilangan.`
    : `Yozib olingan tekshiruvning qayta ko'rinishi: bandlar, topilmalar va bosqichlar haqiqiy, ko'rsatish tezligi ko'rgazmali.`;
  tozala();
  for (const e of JADVAL) if (e.t === 0) { qolla(e, true); evI++; } else break;
  pauza = false; tugmaYangila();
}
function qidir(t) {
  /* orqaga sakrash: boshidan jim qo'llash */
  tozala();
  while (evI < JADVAL.length && JADVAL[evI].t <= t) { const e = JADVAL[evI]; qolla(e, true); evI++; }
  vaqt = t; uchish = [];
  for (const s of new Set(Object.values(ST))) if (s && s.a) { if (s.holat === "yozyapti") s.fT = 1; monitorChiz(s, true); }
  bandFaol(); ekranChiz();
}

/* ---------------- boshqaruv ---------------- */
function tugmaYangila() {
  K.querySelector(".of-play").textContent = pauza ? "▶ Davom" : "❚❚ To'xtat";
  K.querySelector(".of-kuzat").setAttribute("aria-pressed", String(kuzat));
}
function boshqaruv() {
  const sel = K.querySelector(".of-ish");
  sel.innerHTML = ISH.map(i => `<option value="${esc(i.id)}">${esc(i.nom)}${i.bank ? " · " + esc(i.bank) : ""}${i.sana ? " · " + esc(i.sana) : ""}${(i.ishlayapti | 0) > 0 ? " · JONLI" : ""}</option>`).join("");
  sel.addEventListener("change", () => ishOch(sel.value));
  K.querySelector(".of-play").addEventListener("click", () => { if (evI >= JADVAL.length && vaqt >= JADVAL.oxir) qidir(0); pauza = !pauza; tugmaYangila(); });
  K.querySelector(".of-qayta").addEventListener("click", () => { qidir(0); pauza = false; tugmaYangila(); });
  K.querySelectorAll(".of-tez button").forEach(b => b.addEventListener("click", () => {
    tezlik = +b.dataset.t; K.querySelectorAll(".of-tez button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
  }));
  K.querySelector(".of-kuzat").addEventListener("click", () => { kuzat = !kuzat; fokus = null; if (!kuzat) orbNishon = umumiy(); tugmaYangila(); });
  K.querySelector(".of-umumiy").addEventListener("click", () => { kuzat = false; fokus = null; orbNishon = umumiy(); tugmaYangila(); });
  const chiz = K.querySelector(".of-chiziq");
  chiz.addEventListener("click", e => { const r = chiz.getBoundingClientRect(); qidir(Math.max(0, (e.clientX - r.left) / r.width) * JADVAL.oxir); });
  /* kamera: sudrash va g'ildirak */
  const el = R.domElement; let sud = null, harakat = 0;
  el.addEventListener("pointerdown", e => { sud = {x: e.clientX, y: e.clientY, th: orb.th, ph: orb.ph}; harakat = 0; el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", e => {
    if (sud) { const dx = e.clientX - sud.x, dy = e.clientY - sud.y; harakat = Math.max(harakat, Math.abs(dx) + Math.abs(dy));
      if (harakat > 4) { kuzat = false; tugmaYangila(); orbNishon = null; orb.th = sud.th - dx * 0.005; orb.ph = Math.min(1.35, Math.max(0.25, sud.ph - dy * 0.004)); } }
    else hover = tanla(e);
  });
  el.addEventListener("pointerup", e => { if (sud && harakat <= 4) { const n = tanla(e); if (n) { fokus = n; kuzat = false; tugmaYangila(); } } sud = null; });
  el.addEventListener("wheel", e => { e.preventDefault(); orbNishon = null; orb.r = Math.min(80, Math.max(5, orb.r * (1 + Math.sign(e.deltaY) * 0.08))); }, {passive: false});
  K.querySelector(".of-yorliqlar").addEventListener("click", e => { const y = e.target.closest(".of-yor"); if (y) { fokus = y.dataset.agent; kuzat = false; tugmaYangila(); } });
}
const rc = new (window.THREE ? THREE.Raycaster : Object)();
function tanla(e) {
  const r = R.domElement.getBoundingClientRect();
  const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  rc.setFromCamera(v, CAM);
  const gl = [...new Set(Object.values(ST))].filter(s => s && s.g);
  const hit = rc.intersectObjects(gl.map(s => s.g), true)[0];
  if (!hit) return null;
  let o = hit.object; while (o && !gl.some(s => s.g === o)) o = o.parent;
  const s = gl.find(x => x.g === o); return s ? s.a.nom : null;
}
function umumiy() { return {th: -0.32, ph: 0.92, r: 44, m: new THREE.Vector3(-1, 0, -3.5)}; }

/* ---------------- kadr ---------------- */
const nishon = new THREE.Vector3(-1, 0, -3.5), kNishon = new THREE.Vector3();
function kadr(now) {
  if (!ishla) return;
  sorovRaf = requestAnimationFrame(kadr);
  const dt = Math.min(0.1, (now - (oxirgi || now)) / 1000); oxirgi = now;
  if (!pauza && H) {
    vaqt += dt * tezlik;
    while (evI < JADVAL.length && JADVAL[evI].t <= vaqt) { qolla(JADVAL[evI], false); evI++; }
    if (evI >= JADVAL.length && vaqt > JADVAL.oxir + 2.5) { pauza = true; tugmaYangila(); lenta("Tekshiruv ko'rsatildi. «Qayta» bosib qaytadan ko'rish mumkin.", "#0d7680"); }
  }
  const tt = now / 1000;
  /* agentlar animatsiyasi */
  for (const s of new Set(Object.values(ST))) {
    if (!s || !s.a) continue;
    const faol = s.holat === "oqiyapti" || s.holat === "yozyapti" || s.holat === "jonli";
    if (s.holat === "yozyapti" && !pauza) { s.fT = Math.min(1, (vaqt - s.fT0) / s.fD); if (s.fT >= 1 && s.kutYoz) { yozildi(s, s.kutYoz.f, false); s.kutYoz = null; } }
    if (faol) monitorChiz(s);
    const yoz = s.holat === "yozyapti" && !kamHarakat;
    s.qol.forEach((q, i) => { q.rotation.x = yoz ? Math.sin(tt * 18 + i * 1.7) * 0.08 : 0; });
    s.bosh.rotation.x = faol && !kamHarakat ? (s.holat === "oqiyapti" ? 0.12 + Math.sin(tt * 1.3) * 0.05 : 0.2) : (s.holat === "tugadi" ? -0.12 : 0.05);
    s.bosh.rotation.y = s.holat === "oqiyapti" && !kamHarakat ? Math.sin(tt * 0.9 + s.g.position.x) * 0.18 : 0;
    s.odam.position.y = s.holat === "kerak_emas" ? -10 : 0;
    const hr = s.halqa.material;
    hr.color.set(s.holat === "tugadi" ? "#2e7d32" : s.holat === "yozyapti" ? (DARAJA[s.f?.daraja] || "#1e88e5") : faol ? "#1e88e5" : "#9aa5a8");
    hr.opacity = faol ? 0.55 + Math.sin(tt * 4) * 0.25 : s.holat === "tugadi" ? 0.45 : (hover === s.a.nom || fokus === s.a.nom ? 0.5 : 0);
  }
  for (const [i, c] of (ST.__chiroq || []).entries()) c.material.color.set(Math.sin(tt * 6 + i * 2) > 0.2 ? "#20e3a0" : "#0c5a40");
  /* hujjat uchishi */
  for (const u of uchish) {
    const p = Math.min(1, Math.max(0, (vaqt - u.t0) / u.d)), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    u.m.position.lerpVectors(u.dan, u.ga, e); u.m.position.y += Math.sin(p * Math.PI) * 3.2; u.m.rotation.y = p * Math.PI * 2;
  }
  uchish = uchish.filter(u => vaqt - u.t0 < u.d);
  /* kamera */
  let m = null;
  if (kuzat && !kamHarakat && tt - oxirgiKuzat > 4.5) {
    const f = [...new Set(Object.values(ST))].filter(s => s && s.a && (s.holat === "yozyapti" || s.holat === "oqiyapti"));
    const y = f.filter(s => s.holat === "yozyapti"), t = (y.length ? y : f)[Math.floor(tt / 4.5) % Math.max(1, (y.length ? y : f).length)];
    fokus = t ? t.a.nom : null; oxirgiKuzat = tt;
    if (!t) orbNishon = umumiy();
  }
  if (fokus && ST[fokus]) {
    const g = ST[fokus].g.position; m = {th: 0.42, ph: 1.12, r: 3.4, m: new THREE.Vector3(g.x, 1.68, g.z - 0.74)};
  } else if (orbNishon) m = orbNishon;
  if (m) {
    const k = 1 - Math.pow(0.002, dt);
    orb.th += (m.th - orb.th) * k; orb.ph += (m.ph - orb.ph) * k; orb.r += (m.r - orb.r) * k; nishon.lerp(m.m, k);
  }
  const sx = Math.sin(orb.ph) * Math.sin(orb.th), sy = Math.cos(orb.ph), sz = Math.sin(orb.ph) * Math.cos(orb.th);
  CAM.position.set(nishon.x + orb.r * sx, nishon.y + orb.r * sy, nishon.z + orb.r * sz); CAM.lookAt(nishon);
  R.render(S, CAM);
  /* yorliqlar */
  const el = R.domElement, w = el.clientWidth, h = el.clientHeight;
  for (const s of new Set(Object.values(ST))) {
    if (!s || !s.a) continue;
    const uzoq = orb.r > 20, kor = (uzoq ? (s.holat === "yozyapti" || s.holat === "jonli") : (s.holat !== "kutadi" && s.holat !== "kerak_emas")) || hover === s.a.nom || fokus === s.a.nom;
    if (!kor || (fokus && fokus !== s.a.nom && orb.r < 12)) { s.yor.hidden = true; continue; }
    kNishon.set(s.g.position.x, 2.75, s.g.position.z + 0.6).project(CAM);
    if (kNishon.z > 1) { s.yor.hidden = true; continue; }
    s.yor.hidden = false;
    s.yor.style.transform = `translate(${((kNishon.x + 1) / 2 * w).toFixed(1)}px,${((1 - kNishon.y) / 2 * h).toFixed(1)}px) translate(-50%,-100%)`;
    const br = s.band && H.bmap[s.band]?.r;
    const txt = `<b>${esc(ismQisqa(s.a))}</b> <span>${esc(HOLAT_NOM[s.holat] || "")}${br && (s.holat === "oqiyapti" || s.holat === "yozyapti") ? " · " + esc(br) + "-band" : ""}${s.holat === "tugadi" && s.n ? " · " + s.n : ""}</span>`;
    if (s.yor._t !== txt) { s.yor.innerHTML = txt; s.yor._t = txt; s.yor.dataset.h = s.holat; s.yor.style.setProperty("--rang", s.holat === "yozyapti" ? (DARAJA[s.f?.daraja] || "#1e88e5") : guruhRang(s.a)); }
  }
  const p = JADVAL.oxir ? Math.min(1, vaqt / JADVAL.oxir) : 0;
  K.querySelector(".of-chiziq i").style.width = (p * 100).toFixed(1) + "%";
}

/* ---------------- ochish/yopish ---------------- */
function qobiq(k) {
  k.innerHTML = `
  <div class="of-tepa">
    <label class="of-tl">Hujjat <select class="of-ish" aria-label="Tekshirilgan hujjat"></select></label>
    <button class="of-play" type="button">❚❚ To'xtat</button>
    <button class="of-qayta" type="button">↺ Qayta</button>
    <span class="of-tez" role="group" aria-label="Tezlik"><button type="button" data-t="1" aria-pressed="true">1×</button><button type="button" data-t="2" aria-pressed="false">2×</button><button type="button" data-t="4" aria-pressed="false">4×</button></span>
    <button class="of-kuzat" type="button" aria-pressed="true">Faol agentni kuzatish</button>
    <button class="of-umumiy" type="button">Umumiy ko'rinish</button>
  </div>
  <p class="of-belgi"></p>
  <div class="of-asosiy">
    <div class="of-sahna">
      <div class="of-yorliqlar"></div>
      <div class="of-lenta" aria-live="polite"></div>
      <div class="of-yordam">Sichqoncha bilan aylantiring, g'ildirak bilan yaqinlashtiring, agentni bossangiz uning ekraniga yaqinlashadi.</div>
    </div>
    <aside class="of-yon">
      <div class="of-yon-bosh"><b>Hujjat</b><label><input type="checkbox" class="of-avto" checked> faol bandga o'tish</label></div>
      <div class="of-hujjat"><div class="of-bogsiz" hidden></div><div class="of-hujjat-ich"></div></div>
    </aside>
  </div>
  <div class="of-chiziq" title="Bosib kerakli joyga o'ting"><i></i></div>`;
}
async function och(k) {
  if (!window.THREE) { k.innerHTML = `<p class="of-m">3D kutubxona yuklanmadi.</p>`; return; }
  if (!K) {
    K = k; qobiq(k);
    try { await yukla(); } catch (e) { k.innerHTML = `<p class="of-m">Ma'lumot yuklanmadi: ${esc(e.message)}</p>`; K = null; tayyor = null; return; }
    if (!ISH.length) { k.querySelector(".of-hujjat-ich").innerHTML = `<p class="of-m">Hozircha tekshirilgan hujjat yo'q.</p>`; }
    sahnaQur();
    const jonli = ISH.find(i => (i.ishlayapti | 0) > 0);
    if (ISH.length) await ishOch((jonli || ISH[ISH.length - 1]).id);
  }
  if (!ishla) { ishla = true; oxirgi = 0; olcham(); sorovRaf = requestAnimationFrame(kadr); }
}
function yop() { ishla = false; cancelAnimationFrame(sorovRaf); }
document.addEventListener("visibilitychange", () => { if (document.hidden) { if (ishla) { yop(); ishla = "pauza"; } } else if (ishla === "pauza") { ishla = true; oxirgi = 0; sorovRaf = requestAnimationFrame(kadr); } });
window.Ofis = {och, yop};
})();
