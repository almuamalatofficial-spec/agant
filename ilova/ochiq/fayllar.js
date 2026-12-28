/* «Fayllar» bo'limi: md fayllar daraxti, muharrir (Tahrir / Ko'rinish / Farq), Google Drive'ga saqlash.
   Ochiq sayt va shaxsiy panel uchun umumiy kod (ilova/ochiq/fayllar.js -> ilova/sayt/fayllar.js nusxa).
   HTML: <section id="v-fayllar" data-ochiq="1|0" data-ota="[Drive ota papka id, ixtiyoriy]"> ichida #fy-* elementlar.
   Ma'lumot: md/royxat.json {fayllar:[{id, yol, guruh, hajm}]}, matn: md/<id>.md (birinchi ochilganda yuklanadi).
   db (yozish va o'qish faqat egaga): md_tahrir/<id> {yol, matn, vaqt} — oxirgi saqlangan matn (200 KB gacha);
     drive_saqlash/<auto> {vaqt, yol, nom, fayl_id, url, yol_turi}; sozlama/drive {papka_id}.
   Drive: mcp capability, konnektor "Google Drive", asboblar search_files, create_file.
   API: Fayllar.och() — bo'lim ko'rsatilganda chaqiriladi. */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const DRIVE = "Google Drive", PAPKA = "Sayt_tahrirlari", PAPKA_MIME = "application/vnd.google-apps.folder";
  const MARKED = "https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js";
  const PURIFY = "https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.5.0/purify.min.js";
  const DB_MAX = 200000;
  const kor = s => (window.FAYLLAR_KORINISH || (x => x))(s);  // faqat ekrandagi yorliq (fayl matni o'zgarmaydi)

  let sec = null, OCHIQ = false, OTA = "", ROYXAT = [], ASL = {}, SAQLANGAN = {}, JORIY = null, REJIM = "tahrir";
  let db = null, mcp = null, downloads = null, EGASI = false, tayyor = null, libs = null;

  /* ---------------- yordamchilar ---------------- */
  const vaqtMatn = v => { const d = new Date(v); if (isNaN(d)) return ""; const p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  const hajm = n => n > 1e6 ? (n / 1e6).toFixed(1) + " MB" : n > 1e3 ? Math.round(n / 1e3) + " KB" : n + " B";
  function xabar(m, xato) { const e = $("fy-xabar"); if (e) { e.textContent = m; e.classList.toggle("xato", !!xato); } }
  function skript(src) {
    return new Promise((ok, yoq) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = yoq; document.head.appendChild(s); });
  }
  function kutubxonalar() {
    return libs || (libs = Promise.all([skript(MARKED), skript(PURIFY)]).then(() => true).catch(() => false));
  }
  function driveNomi(yol) {
    const d = new Date(), p = n => String(n).padStart(2, "0");
    const t = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
    return yol.replace(/\//g, "__").replace(/\.md$/i, "") + "__" + t + (OCHIQ ? "__ochiq" : "") + ".md";
  }
  const joriyMatn = () => $("fy-matn").value;
  const aslMatn = f => SAQLANGAN[f.id] != null ? SAQLANGAN[f.id] : ASL[f.id];

  /* ---------------- daraxt ---------------- */
  function daraxt() {
    const q = $("fy-q").value.trim().toLowerCase();
    const guruhlar = {};
    ROYXAT.filter(f => !q || f.yol.toLowerCase().includes(q) || kor(f.yol).toLowerCase().includes(q)).forEach(f => (guruhlar[f.guruh] = guruhlar[f.guruh] || []).push(f));
    const html = Object.keys(guruhlar).map(g => {
      const papkalar = {};
      guruhlar[g].forEach(f => { const i = f.yol.lastIndexOf("/"); const p = i > 0 ? f.yol.slice(0, i) : ""; (papkalar[p] = papkalar[p] || []).push(f); });
      return `<details class="fy-g" ${q || Object.keys(guruhlar).length < 3 || (JORIY && JORIY.guruh === g) ? "open" : ""}><summary>${esc(g)} <span>${guruhlar[g].length}</span></summary>` +
        Object.keys(papkalar).sort().map(p => `${p ? `<div class="fy-p">${esc(kor(p))}/</div>` : ""}<ul>${papkalar[p].map(f =>
          `<li><button type="button" class="fy-f" data-id="${esc(f.id)}" aria-current="${JORIY && JORIY.id === f.id}">${esc(kor(f.yol.slice(f.yol.lastIndexOf("/") + 1)))}${SAQLANGAN[f.id] != null ? ' <i class="tbelgi">tahrirlangan</i>' : ""}<small>${hajm(f.hajm)}</small></button></li>`).join("")}</ul>`).join("") + `</details>`;
    }).join("");
    $("fy-daraxt").innerHTML = html || `<p class="mx-m">Hech narsa topilmadi.</p>`;
  }

  /* ---------------- muharrir ---------------- */
  async function faylOch(id) {
    const f = ROYXAT.find(x => x.id === id); if (!f) return;
    if (JORIY && JORIY.id !== id && ozgardimi() && !(await tasdiq("Saqlanmagan o'zgarishlar bor. Boshqa faylga o'tilsinmi?"))) return;
    JORIY = f; daraxt();
    $("fy-bosh").hidden = false; $("fy-bosh-yoq").hidden = true;
    $("fy-yol").textContent = kor(f.yol);
    $("fy-matn").value = "Yuklanmoqda…"; $("fy-matn").disabled = true;
    try {
      if (ASL[id] == null) { const r = await fetch("md/" + encodeURIComponent(id) + ".md"); if (!r.ok) throw new Error(r.status); ASL[id] = await r.text(); }
      $("fy-matn").value = aslMatn(f); $("fy-matn").disabled = false; $("fy-matn").readOnly = !EGASI;
      $("fy-holat").textContent = SAQLANGAN[id] != null ? "Oxirgi saqlangan tahrir ko'rsatilmoqda (asl fayl emas)." : "";
      $("fy-asl").hidden = !(EGASI && SAQLANGAN[id] != null);
      holat(); korinish();
    } catch (e) { $("fy-matn").value = ""; xabar("Fayl yuklanmadi: " + e.message, true); }
  }
  const ozgardimi = () => JORIY && !$("fy-matn").disabled && joriyMatn() !== aslMatn(JORIY);
  function holat() {
    const o = ozgardimi();
    $("fy-saqla").disabled = !o || !EGASI; $("fy-bekor").disabled = !o;
    $("fy-soni").textContent = o ? "Saqlanmagan o'zgarish bor" : "";
  }
  function rejim(r) {
    REJIM = r;
    sec.querySelectorAll("[data-fyr]").forEach(b => b.setAttribute("aria-pressed", b.dataset.fyr === r));
    sec.querySelector(".fy-ish").dataset.r = r;
    korinish();
  }
  async function korinish() {
    if (!JORIY) return;
    if (REJIM === "farq") { $("fy-farq").innerHTML = farqHtml(aslMatn(JORIY), joriyMatn()); return; }
    if (REJIM !== "korinish" && REJIM !== "ikkala") return;
    const host = $("fy-korinish");
    const root = host.shadowRoot || host.attachShadow({mode: "open"});
    const ok = await kutubxonalar();
    let html, matn = joriyMatn(), fm = "";
    const m = matn.match(/^---\n([\s\S]*?)\n---\n?/);  // YAML sarlavha (agent fayllari) alohida ko'rsatiladi
    if (m) { fm = `<pre class="fm">${esc(m[1])}</pre>`; matn = matn.slice(m[0].length); }
    if (ok && window.marked && window.DOMPurify) {
      html = window.DOMPurify.sanitize(window.marked.parse(matn), {
        FORBID_TAGS: ["style", "form", "input", "button", "textarea", "select", "iframe", "object", "embed"],
        FORBID_ATTR: ["style", "color", "bgcolor"]});
    } else {
      html = window.Mutaxassis ? window.Mutaxassis.md(matn) : `<pre>${esc(matn)}</pre>`;  // o'z yengil markdowni (matnni escape qiladi)
    }
    root.innerHTML = `<style>:host{display:block;color:inherit;font:16px/1.55 inherit}*{max-width:100%}table{border-collapse:collapse;display:block;overflow-x:auto}td,th{border:1px solid color-mix(in srgb,currentColor 25%,transparent);padding:4px 8px;vertical-align:top}pre{overflow-x:auto;padding:10px;background:color-mix(in srgb,currentColor 7%,transparent);border-radius:8px}code{font-family:ui-monospace,Consolas,monospace;font-size:.9em;overflow-wrap:anywhere}h1,h2,h3{line-height:1.15}.fm{font-size:13px;opacity:.8}a{color:inherit}</style><div class="md">${fm}${html}</div>`;
  }

  /* ---------------- farq (qatorlar bo'yicha) ---------------- */
  function farqQatorlar(a, b) {
    const A = a.split("\n"), B = b.split("\n");
    let s = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++;
    let e = 0; while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
    const a2 = A.slice(s, A.length - e), b2 = B.slice(s, B.length - e);
    const ops = [];
    if (a2.length * b2.length > 4e6) { a2.forEach(x => ops.push(["-", x])); b2.forEach(x => ops.push(["+", x])); }
    else {
      const n = a2.length, m = b2.length, L = Array.from({length: n + 1}, () => new Uint32Array(m + 1));
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a2[i] === b2[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      let i = 0, j = 0;
      while (i < n && j < m) { if (a2[i] === b2[j]) { ops.push([" ", a2[i]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) ops.push(["-", a2[i++]]); else ops.push(["+", b2[j++]]); }
      while (i < n) ops.push(["-", a2[i++]]); while (j < m) ops.push(["+", b2[j++]]);
    }
    return {ops, bosh: s};
  }
  function farqHtml(a, b) {
    if (a === b) return `<p class="mx-m">O'zgarish yo'q.</p>`;
    const {ops, bosh} = farqQatorlar(a, b);
    let ia = bosh, out = [], qo = 0, ol = 0;
    ops.forEach(([t, x], k) => {
      const yaqin = ops.slice(Math.max(0, k - 2), k + 3).some(o => o[0] !== " ");
      if (t === " ") { ia++; if (yaqin) out.push(`<div class="fq"><b>${ia}</b>${esc(x) || "&nbsp;"}</div>`); else if (out[out.length - 1] !== "…") out.push("…"); return; }
      if (t === "-") { ia++; ol++; out.push(`<div class="fq m"><b>${ia}</b>${esc(x) || "&nbsp;"}</div>`); }
      else { qo++; out.push(`<div class="fq p"><b>+</b>${esc(x) || "&nbsp;"}</div>`); }
    });
    return `<p class="mx-m">${ol} qator olib tashlangan, ${qo} qator qo'shilgan.</p><div class="fy-diff">${out.map(x => x === "…" ? '<div class="fq s">…</div>' : x).join("")}</div>`;
  }

  /* ---------------- tasdiq oynasi ---------------- */
  function tasdiq(matn, html) {
    return new Promise(ok => {
      const o = $("fy-tasdiq");
      o.querySelector(".fy-t-matn").textContent = matn;
      o.querySelector(".fy-t-qosh").innerHTML = html || "";
      o.hidden = false;
      const yop = v => { o.hidden = true; ok(v); };
      o.querySelector(".fy-ha").onclick = () => yop(true);
      o.querySelector(".fy-yoq").onclick = () => yop(false);
      o.querySelector(".fy-ha").focus();
    });
  }

  /* ---------------- Google Drive ---------------- */
  function papkalarRoyxati(p) {
    if (!p) return [];
    if (Array.isArray(p)) return p;
    return p.files || p.items || p.results || [];
  }
  async function papkaId() {
    if (db) {
      try { const s = await db.doc("sozlama/drive").get(); if (s.exists && s.data().papka_id) return s.data().papka_id; } catch (e) { /* topib olamiz */ }
    }
    const q = `title = '${PAPKA}' and mimeType = '${PAPKA_MIME}' and trashed = false`;
    const r = await mcp.callTool(DRIVE, "search_files", {query: q, excludeContentSnippets: true, pageSize: 5});
    let topildi = papkalarRoyxati(r.payload).find(f => (f.title || f.name) === PAPKA);
    let id = topildi && topildi.id;
    if (!id) {
      // create_file argumentlari konnektorning o'z sxemasidan olinadi (eskirgan mimeType o'rniga contentMimeType)
      let mimeKalit = "contentMimeType";
      try {
        const t = await mcp.describeTool(DRIVE, "create_file");
        const pr = (t && t.inputSchema && t.inputSchema.properties) || {};
        if (!pr.contentMimeType && pr.mimeType) mimeKalit = "mimeType";
      } catch (e) { /* sxema olinmasa, hozirgi nom */ }
      const arg = {title: PAPKA, [mimeKalit]: PAPKA_MIME};
      if (OTA) arg.parentId = OTA;
      const c = await mcp.callTool(DRIVE, "create_file", arg);
      id = c.payload && c.payload.id;
      if (!id) throw Object.assign(new Error("Drive papka id qaytarmadi"), {code: "upstream_error"});
    }
    if (db) { try { await db.doc("sozlama/drive").set({papka_id: id, vaqt: new Date().toISOString()}); } catch (e) { /* majburiy emas */ } }
    return id;
  }
  async function drivegaSaqla(f, matn) {
    const papka = await papkaId();
    const nom = driveNomi(f.yol);
    const r = await mcp.callTool(DRIVE, "create_file", {title: nom, parentId: papka, textContent: matn,
      contentMimeType: "text/markdown", disableConversionToGoogleType: true});
    const p = r.payload || {};
    return {nom, fayl_id: p.id || "", url: typeof p.viewUrl === "string" && p.viewUrl.startsWith("https://") ? p.viewUrl : ""};
  }
  function driveXato(e) {
    const c = e && e.code;
    if (c === "server_not_connected") return "Google Drive konnektori ulanmagan: claude.ai Settings → Connectors bo'limida ulang.";
    if (c === "needs_reauth") return "Google Drive ga qayta kirish kerak: claude.ai Settings → Connectors.";
    if (c === "approval_required" || c === "not_in_manifest") return "Google Drive'dan foydalanishga ruxsat berilmadi. Sahifani claude.ai'da ochib, so'rov chiqqanda ruxsat bering.";
    if (c === "selection_required") return "Bir nechta Google Drive konnektori bor: claude.ai so'ragan oynada bittasini tanlang.";
    if (c === "blocked_by_policy") return "Bu Drive amali siz yoki tashkilot sozlamalari tomonidan o'chirilgan.";
    if (c === "server_unavailable" || c === "upstream_error") return "Drive javob bermadi. Fayl yaratilgan bo'lishi mumkin: Drive'dagi «Sayt_tahrirlari» papkasini tekshiring, keyin qayta bosing.";
    if (c === "tool_error") return "Drive faylni qabul qilmadi: " + (e.message || "");
    return "Drive'ga saqlanmadi: " + (e && (e.message || c) || e);
  }
  async function yuklab(f, matn) {
    const nom = driveNomi(f.yol);
    if (downloads) {
      try { await downloads.save({filename: nom, data: matn}); return nom; } catch (e) { if (e && e.code === "declined") return null; }
    }
    $("fy-zaxira").hidden = false; $("fy-zaxira").querySelector("textarea").value = matn;
    return "";
  }

  /* ---------------- saqlash ---------------- */
  async function saqla() {
    if (!JORIY || !EGASI || !ozgardimi()) return;
    const f = JORIY, matn = joriyMatn();
    const ogoh = OCHIQ ? `<p class="fy-ogoh">Ochiq sayt: matnga bank nomi va shaxsiy ma'lumot yozmang. Quyidagi o'zgarishlar Google Drive'dagi «${PAPKA}» papkasiga yangi fayl bo'lib tushadi.</p>` :
      `<p class="fy-ogoh">Quyidagi o'zgarishlar Google Drive'dagi «${PAPKA}» papkasiga yangi fayl bo'lib tushadi. Asl loyiha fayli o'zgarmaydi: uni keyin ilova/tahrirlarni_qolla.py bilan qo'llaysiz.</p>`;
    if (!(await tasdiq(`«${kor(f.yol)}» saqlansinmi?`, ogoh + farqHtml(aslMatn(f), matn)))) return;
    $("fy-saqla").disabled = true; xabar("Saqlanmoqda…");
    let natija = null, yol_turi = "drive", driveMsg = "";
    try {
      if (!mcp) throw Object.assign(new Error("Drive ulanmagan"), {code: "mavjud_emas"});
      natija = await drivegaSaqla(f, matn);
    } catch (e) {
      driveMsg = e.code === "mavjud_emas" ? "Google Drive bu ko'rinishda mavjud emas." : driveXato(e);
      xabar(driveMsg + " Zaxira: fayl yuklab olinadi.", e.code !== "mavjud_emas");
      const nom = await yuklab(f, matn);
      if (nom === null) { holat(); return; }
      natija = {nom: nom || driveNomi(f.yol), fayl_id: "", url: ""}; yol_turi = nom ? "yuklab_olindi" : "nusxa";
    }
    const vaqt = new Date().toISOString();
    if (db) {
      try {
        await db.collection("drive_saqlash").add({vaqt, yol: f.yol, nom: natija.nom, fayl_id: natija.fayl_id, url: natija.url, yol_turi});
        if (matn.length < DB_MAX) await db.doc("md_tahrir/" + f.id).set({yol: f.yol, matn, vaqt});
      } catch (e) { xabar("Drive'ga saqlandi, lekin saytdagi ro'yxatga yozilmadi: " + (e.code || e.message), true); }
    }
    SAQLANGAN[f.id] = matn;
    if (yol_turi === "drive") {
      const s = $("fy-natija");
      s.hidden = false;
      s.innerHTML = `Saqlandi: <code>${esc(natija.nom)}</code>${natija.url ? ` · <a href="${esc(natija.url)}" target="_blank" rel="noopener">Drive'da ochish</a>` : ""}`;
      xabar(matn.length >= DB_MAX ? "Drive'ga saqlandi. Fayl katta, shuning uchun saytda oxirgi tahrir sifatida saqlanmadi." : "Drive'ga saqlandi.");
    } else if (yol_turi === "yuklab_olindi") xabar(driveMsg + " Fayl yuklab olindi: " + natija.nom, !!driveMsg);
    else xabar(driveMsg + " Yuklab olish ham ishlamadi: matn pastda, nusxa oling.", true);
    $("fy-holat").textContent = "Oxirgi saqlangan tahrir ko'rsatilmoqda (asl fayl emas).";
    $("fy-asl").hidden = false;
    daraxt(); holat(); korinish(); tarix();
  }
  async function tarix() {
    const ul = $("fy-tarix"); if (!ul) return;
    if (!db || !EGASI) { ul.closest(".fy-tarix-q").hidden = true; return; }
    ul.closest(".fy-tarix-q").hidden = false;
    try {
      const s = await db.collection("drive_saqlash").orderBy("vaqt", "desc").limit(30).get();
      ul.innerHTML = s.docs.length ? s.docs.map(d => { const x = d.data(); const url = typeof x.url === "string" && x.url.startsWith("https://") ? x.url : "";
        return `<li><code>${esc(kor(x.yol))}</code><span class="mx-m">${esc(vaqtMatn(x.vaqt))} · ${esc(x.yol_turi === "drive" ? "Drive" : "yuklab olindi")}</span>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">ochish</a>` : ""}</li>`; }).join("") : `<li class="mx-m">Hali saqlanmagan.</li>`;
    } catch (e) { ul.innerHTML = `<li class="mx-m">Ro'yxat o'qilmadi: ${esc(e.code || e.message)}</li>`; }
  }

  /* ---------------- ishga tushirish ---------------- */
  async function boshla() {
    sec = $("v-fayllar"); if (!sec) return;
    OCHIQ = sec.dataset.ochiq === "1"; OTA = sec.dataset.ota || "";
    $("fy-q").addEventListener("input", daraxt);
    $("fy-daraxt").addEventListener("click", e => { const b = e.target.closest(".fy-f"); if (b) faylOch(b.dataset.id); });
    $("fy-matn").addEventListener("input", () => { holat(); if (REJIM === "ikkala") { clearTimeout(boshla.t); boshla.t = setTimeout(korinish, 250); } });
    sec.querySelectorAll("[data-fyr]").forEach(b => b.addEventListener("click", () => rejim(b.dataset.fyr)));
    $("fy-saqla").addEventListener("click", saqla);
    $("fy-bekor").addEventListener("click", async () => { if (await tasdiq("O'zgarishlar bekor qilinsinmi?")) { $("fy-matn").value = aslMatn(JORIY); holat(); korinish(); } });
    $("fy-asl").addEventListener("click", async () => {
      if (!(await tasdiq("Muharrirga loyihadagi asl matn qo'yilsinmi? (Drive'dagi fayllar o'zgarmaydi; «Saqlash» bosilmaguncha hech narsa yozilmaydi.)"))) return;
      $("fy-matn").value = ASL[JORIY.id]; holat(); korinish();
    });
    $("fy-nusxa").addEventListener("click", async () => { const t = $("fy-zaxira").querySelector("textarea"); try { await navigator.clipboard.writeText(t.value); xabar("Nusxa olindi."); } catch (e) { t.select(); } });
    addEventListener("beforeunload", e => { if (ozgardimi()) { e.preventDefault(); e.returnValue = ""; } });
    rejim(innerWidth > 1100 ? "ikkala" : "tahrir");
    try { ROYXAT = (await (await fetch("md/royxat.json")).json()).fayllar || []; }
    catch (e) { $("fy-daraxt").textContent = "Fayllar ro'yxati yuklanmadi."; return; }
    daraxt();
    const c = window.claude;
    if (c && c.use) {
      const [d, u, m, dl] = await Promise.all(["db", "user", "mcp", "downloads"].map(n => c.use(n).catch(() => null)));
      db = d; mcp = m; downloads = dl;
      try { EGASI = !!(u && (await u.isOwner())); } catch (e) { EGASI = false; }
    }
    sec.classList.toggle("fy-egasi", EGASI);
    $("fy-egasi-izoh").textContent = EGASI ? (mcp ? "Tahrirlab «Saqlash» ni bosing: o'zgargan fayl Google Drive'dagi «Sayt_tahrirlari» papkasiga yangi nusxa bo'lib tushadi." :
      "Tahrirlab «Saqlash» ni bosing. Google Drive bu ko'rinishda mavjud emas, shuning uchun fayl yuklab olinadi.") : "Fayllarni faqat sahifa egasi tahrirlaydi; siz o'qishingiz mumkin.";
    if (EGASI && db) {
      try { const s = await db.collection("md_tahrir").get(); s.docs.forEach(x => { const v = x.data(); if (typeof v.matn === "string") SAQLANGAN[x.id] = v.matn; }); } catch (e) { /* yo'q */ }
      daraxt(); tarix();
    }
    if (JORIY) faylOch(JORIY.id);
  }
  function och() { if (!tayyor) tayyor = boshla(); return tayyor; }

  window.Fayllar = {och, _ichki: {farqQatorlar, driveNomi}};
})();
