/* Tahrirlash rejimi (faqat sahifa egasi uchun), saqlangan tahrirlarni ko'rsatish, tarix, eslatmalar, eksport, izoh.
   Ma'lumot oqimi:
     agentlar.json (asl)  ->  tahrirlar.json (nashr bilan birga kelgan tahrirlar)  ->  db "tahrir" (egasi saqlagan, jonli)
   db tuzilishi (yozish faqat egaga, qoidalar declare_capabilities da):
     tahrir/<id>   {tur: "agent"|"matn", kalit, maydonlar: {maydon: qiymat|null}, vaqt}   — hammaga o'qiladi
     tarix/<auto>  {vaqt, id, tur, kalit, maydon, sarlavha, eski, yangi}                — faqat egasi
     izohlar/<auto> {vaqt, joy, matn}                                                    — faqat egasi
   null = asl qiymat. Agentning "manbalar" maydoni — yo'llar ro'yxati (string[]).
   API: Tahrir.boshla({asl, fayl, qayta}), Tahrir.qolla(asl) -> D, Tahrir.matnlar(), Tahrir.agentKorinish(el, nom),
        Tahrir.qoidalarKorinish(), Tahrir.tarixChiz(), Tahrir.egasimi(), Tahrir.rejim() */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const clone = x => JSON.parse(JSON.stringify(x));
  const teng = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
  const AGENT_MAYDON = [
    ["ism", "Ism (obraz)", "input"], ["bosqich", "Bosqich", "input"], ["model", "Model", "input"],
    ["soha", "Tajriba sohasi", "input"], ["vazifa", "Vazifasi (qisqa)", "input"], ["tavsif", "Tavsif", "textarea"],
  ];
  const MAYDON_NOM = {ism: "ism", bosqich: "bosqich", model: "model", soha: "tajriba sohasi", vazifa: "vazifa", tavsif: "tavsif",
    prompt: "prompt", manbalar: "bog'langan manbalar", matn: "matn"};

  let ASL = null, FAYL = {}, MASOFA = {}, YUKLANDI = false, QAYTA = () => {};
  let db = null, user = null, comments = null, downloads = null, EGASI = false, REJIM = false;
  let DRAFT = {};           // id -> {tur, kalit, maydonlar}
  const ASL_MATN = {};      // data-t kaliti -> asl matn
  let yuklashTaymer = null;

  /* ---------------- yordamchilar ---------------- */
  const hujjatId = (tur, kalit) => tur + "~" + String(kalit).replace(/[^A-Za-z0-9_\-.~:+]/g, "_");
  function hujjat(id) { return Object.prototype.hasOwnProperty.call(MASOFA, id) ? MASOFA[id] : FAYL[id] || null; }
  function aslAgent(nom) { return ASL.agentlar.find(a => a.nom === nom); }
  function aslQiymat(tur, kalit, maydon) {
    if (tur === "agent") {
      const a = aslAgent(kalit); if (!a) return null;
      return maydon === "manbalar" ? a.manbalar.map(m => m.yol) : a[maydon];
    }
    if (kalit === "qoidalar") return ASL.qoidalar;
    const k = String(kalit).match(/^konveyer\.(.+)\.(sarlavha|tavsif)$/);
    if (k) { const x = ASL.konveyer.find(y => y.kalit === k[1]); return x ? x[k[2]] : null; }
    return ASL_MATN[kalit] != null ? ASL_MATN[kalit] : null;
  }
  function saqlangan(tur, kalit, maydon) {
    const h = hujjat(hujjatId(tur, kalit));
    const v = h && h.maydonlar ? h.maydonlar[maydon] : null;
    return v == null ? null : v;
  }
  function joriy(tur, kalit, maydon) {
    const v = saqlangan(tur, kalit, maydon);
    return v == null ? aslQiymat(tur, kalit, maydon) : v;
  }
  function draftQiymat(tur, kalit, maydon) {
    const d = DRAFT[hujjatId(tur, kalit)];
    return d && Object.prototype.hasOwnProperty.call(d.maydonlar, maydon) ? d.maydonlar[maydon] : undefined;
  }
  function draftQoy(tur, kalit, maydon, qiymat) {
    const id = hujjatId(tur, kalit);
    if (teng(qiymat, joriy(tur, kalit, maydon))) {
      if (DRAFT[id]) { delete DRAFT[id].maydonlar[maydon]; if (!Object.keys(DRAFT[id].maydonlar).length) delete DRAFT[id]; }
    } else {
      (DRAFT[id] = DRAFT[id] || {tur, kalit, maydonlar: {}}).maydonlar[maydon] = qiymat;
    }
    panelYangila(); hotSaqla();
  }
  const draftSoni = () => Object.values(DRAFT).reduce((s, d) => s + Object.keys(d.maydonlar).length, 0);
  function sarlavha(tur, kalit) {
    if (tur === "agent") { const a = aslAgent(kalit); return a ? `${a.ism || a.korinish} (${a.korinish})` : kalit; }
    if (kalit === "qoidalar") return "Umumiy qoidalar";
    const k = String(kalit).match(/^konveyer\.(.+)\.(sarlavha|tavsif)$/);
    if (k) return `Qanday ishlaydi: ${k[1]}-bosqich ${k[2] === "sarlavha" ? "sarlavhasi" : "tavsifi"}`;
    const el = document.querySelector(`[data-t="${CSS.escape(kalit)}"]`);
    return el && el.dataset.tnom ? el.dataset.tnom : "Sahifa matni";
  }
  function vaqtMatn(v) {
    if (!v) return "";
    const d = new Date(v);
    if (isNaN(d)) return String(v);
    const p = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function xabar(matn, xato) {
    const el = $("t-xabar"); if (!el) return;
    el.textContent = matn; el.classList.toggle("xato", !!xato);
  }

  /* ---------------- manba tugunlari (ochiq_eksport.py tugun_kalit / tugun_tur ga mos) ---------------- */
  function tugunKalit(y) {
    const q = y.split("/");
    if (/foydalanuvchi_qarorlari/i.test(y) || y.includes("mb_talablari")) return y;
    if (q[0] === "bilim") return (q.length >= 3 && (q[1] === "00-umumiy" || q[1] === "06-soha")) ? q.slice(0, 3).join("/") : q.slice(0, 2).join("/");
    return q.slice(0, 3).join("/");
  }
  function tugunTur(k) {
    if (/foydalanuvchi_qarorlari/i.test(k)) return "qaror";
    if (k.includes("mb_talablari")) return "mb";
    if (k.startsWith("korxonalar/")) return "ichki";
    if (k.includes("aaoifi")) return "aaoifi";
    if (k.startsWith("bilim/02-")) return "qonun";
    if (k.startsWith("bilim/04-")) return "termin";
    if (k.startsWith("bilim/06-soha")) return "soha";
    return "metod";
  }

  /* ---------------- overlay: asl ma'lumot ustiga tahrirlar ---------------- */
  function qolla(asl) {
    const D = clone(asl);
    D._tahrir = {};
    const hammasi = Object.assign({}, FAYL, MASOFA);
    Object.keys(DRAFT).forEach(id => {  // saqlanmagan qoralama ham oldindan ko'rinadi (faqat egasining o'zida)
      const b = hammasi[id];
      hammasi[id] = {tur: DRAFT[id].tur, kalit: DRAFT[id].kalit, maydonlar: Object.assign({}, b && b.maydonlar, DRAFT[id].maydonlar)};
    });
    Object.keys(hammasi).forEach(id => {
      const h = hammasi[id];
      if (!h || !h.maydonlar) return;
      if (h.tur === "agent") {
        const a = D.agentlar.find(x => x.nom === h.kalit); if (!a) return;
        a._tahrir = a._tahrir || [];
        Object.keys(h.maydonlar).forEach(m => {
          const v = h.maydonlar[m]; if (v == null) return;
          if (m === "manbalar" && Array.isArray(v)) { manbalarQolla(D, a, v); a._tahrir.push(m); }
          else if (m !== "manbalar" && typeof v === "string") { a[m] = v; a._tahrir.push(m); }
        });
        if (!a._tahrir.length) delete a._tahrir;
      } else if (h.tur === "matn") {
        const v = h.maydonlar.matn; if (v == null || typeof v !== "string") return;
        D._tahrir[h.kalit] = v;
        if (h.kalit === "qoidalar") { D.qoidalar = v; D._qoidalarTahrir = true; }
        const k = String(h.kalit).match(/^konveyer\.(.+)\.(sarlavha|tavsif)$/);
        if (k) { const x = D.konveyer.find(y => y.kalit === k[1]); if (x) { x[k[2]] = v; (x._tahrir = x._tahrir || []).push(k[2]); } }
      }
    });
    return D;
  }
  function manbalarQolla(D, a, yollar) {
    const eski = {}; a.manbalar.forEach(m => eski[m.yol] = m);
    const byId = {}; D.manbalar.forEach(m => byId[m.id] = m);
    a.manbalar = yollar.filter(y => typeof y === "string" && y.trim()).map(y => {
      y = y.trim();
      if (eski[y]) return eski[y];
      const t = tugunKalit(y), n = byId[t];
      return {yol: y, tugun: t, mavjud: !!(n && n.mavjud)};
    });
    const kerak = new Set(a.manbalar.map(m => m.tugun));
    D.manbalar.forEach(m => { m.agentlar = m.agentlar.filter(x => x !== a.nom); });
    kerak.forEach(t => {
      let n = byId[t];
      if (!n) {
        n = {id: t, yol: t, tur: tugunTur(t), agentlar: [], mavjud: false, turi: /\.\w{2,4}$/.test(t) ? "fayl" : "papka",
          tavsif: "Egasi qo'shgan manba (bilim bazasida tekshirilmagan).", nom: t.replace("bilim/", "")};
        D.manbalar.push(n); byId[t] = n;
      }
      n.agentlar.push(a.nom);
    });
  }

  /* ---------------- statik matnlar (data-t) ---------------- */
  function matnlar() {
    document.querySelectorAll("[data-t]").forEach(el => {
      const k = el.dataset.t;
      if (!(k in ASL_MATN)) ASL_MATN[k] = el.textContent;
      const d = draftQiymat("matn", k, "matn");
      const v = d !== undefined ? d : saqlangan("matn", k, "matn");
      if (document.activeElement !== el) el.textContent = v == null ? ASL_MATN[k] : v;
      el.classList.toggle("tb", v != null && v !== ASL_MATN[k]);
    });
    tahrirlanadiganlar();
  }
  function tahrirlanadiganlar() {
    document.querySelectorAll("[data-t],[data-tk]").forEach(el => {
      if (REJIM) { el.setAttribute("contenteditable", "plaintext-only"); if (el.contentEditable !== "plaintext-only") el.setAttribute("contenteditable", "true"); el.spellcheck = false; }
      else el.removeAttribute("contenteditable");
    });
  }
  // contenteditable matnlardan qoralama
  document.addEventListener("input", e => {
    if (!REJIM) return;
    const el = e.target.closest && e.target.closest("[data-t],[data-tk]");
    if (!el) return;
    const k = el.dataset.t || el.dataset.tk;
    draftQoy("matn", k, "matn", el.textContent.replace(/\s+\n/g, "\n").trim());
  });
  document.addEventListener("keydown", e => {
    if (REJIM && e.key === "Enter" && e.target.closest && e.target.closest("[data-t],[data-tk]")) { e.preventDefault(); e.target.blur(); }
  });

  /* ---------------- agent sahifasi: belgi, izoh tugmasi, tahrir formasi ---------------- */
  function agentKorinish(el, nom) {
    const box = $("agent-tahrir");
    const D = window.__D;
    const a = D && D.agentlar.find(x => x.nom === nom);
    const bosh = el.querySelector(".mx-bosh");
    if (bosh && a && a._tahrir) {
      const b = document.createElement("p"); b.className = "tbelgi-q";
      b.innerHTML = `<span class="tbelgi">tahrirlangan</span> `;
      b.append(document.createTextNode(a._tahrir.map(m => MAYDON_NOM[m] || m).join(", ")));
      bosh.appendChild(b);
    }
    if (bosh) bosh.appendChild(izohTugma("Shu mutaxassis haqida izoh qoldirish", () => el));
    if (!box) return;
    if (!REJIM || !EGASI || !a) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    const qiy = m => { const d = draftQiymat("agent", nom, m); return d !== undefined ? d : joriy("agent", nom, m); };
    const manbalar = qiy("manbalar") || [];
    const variantlar = [...new Set(ASL.manbalar.map(m => m.id).concat(ASL.agentlar.flatMap(x => x.manbalar.map(m => m.yol))))].sort();
    box.innerHTML = `<div class="t-forma">
      <div class="t-sarl"><h3>Tahrirlash: ${esc(a.ism || a.korinish)}</h3><span class="mx-m">O'zgarishlar «Saqlash» bosilgandan keyin hammaga ko'rinadi.</span></div>
      <div class="t-maydonlar">${AGENT_MAYDON.map(([m, nomi, tur]) => `<label class="t-m${tur === "textarea" ? " keng" : ""}"><span>${esc(nomi)}${saqlangan("agent", nom, m) != null ? ' <i class="tbelgi">tahrirlangan</i>' : ""}</span>
        ${tur === "textarea" ? `<textarea id="ta-${m}" data-m="${m}" rows="3">${esc(qiy(m))}</textarea>` : `<input id="ta-${m}" data-m="${m}" value="${esc(qiy(m))}">`}</label>`).join("")}</div>
      <label class="t-m keng"><span>Prompt (to'liq matn, Markdown)${saqlangan("agent", nom, "prompt") != null ? ' <i class="tbelgi">tahrirlangan</i>' : ""}</span>
        <textarea id="ta-prompt" data-m="prompt" class="t-prompt" rows="24" spellcheck="false">${esc(qiy("prompt"))}</textarea></label>
      <div class="t-m keng"><span>Bog'langan manbalar${saqlangan("agent", nom, "manbalar") != null ? ' <i class="tbelgi">tahrirlangan</i>' : ""}</span>
        <ul class="t-manbalar" id="ta-manbalar">${manbalar.map((y, i) => `<li><code>${esc(y)}</code><button type="button" class="t-x" data-i="${i}" aria-label="${esc(y)} manbasini olib tashlash">Olib tashlash</button></li>`).join("") || `<li class="mx-m">Manba yo'q.</li>`}</ul>
        <div class="t-qosh"><input id="ta-yangi" list="ta-variant" placeholder="bilim/... yoki korxonalar/[BANK]/..." aria-label="Yangi manba yo'li">
          <datalist id="ta-variant">${variantlar.map(v => `<option value="${esc(v)}"></option>`).join("")}</datalist>
          <button type="button" class="mx-btn" id="ta-qosh">Manba qo'shish</button></div></div>
      <div class="t-tugmalar"><button type="button" class="mx-btn" id="ta-asl">Shu mutaxassisni asl holiga qaytarish</button></div>
    </div>`;
    box.querySelectorAll("[data-m]").forEach(f => f.addEventListener("input", () => draftQoy("agent", nom, f.dataset.m, f.value)));
    const manbaQoy = arr => { draftQoy("agent", nom, "manbalar", arr); QAYTA(); };
    box.querySelector("#ta-manbalar").addEventListener("click", e => {
      const b = e.target.closest(".t-x"); if (!b) return;
      const arr = (qiy("manbalar") || []).slice(); arr.splice(+b.dataset.i, 1); manbaQoy(arr);
    });
    const qosh = () => {
      const v = box.querySelector("#ta-yangi").value.trim(); if (!v) return;
      if (!/^(bilim|korxonalar)\//.test(v)) { xabar("Manba yo'li bilim/ yoki korxonalar/ bilan boshlanishi kerak.", true); return; }
      const arr = (qiy("manbalar") || []).slice(); if (!arr.includes(v)) arr.push(v); manbaQoy(arr);
    };
    box.querySelector("#ta-qosh").addEventListener("click", qosh);
    box.querySelector("#ta-yangi").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); qosh(); } });
    box.querySelector("#ta-asl").addEventListener("click", () => tasdiqla(`«${a.ism || a.korinish}» ning barcha tahrirlari olib tashlanadi va asl matn qaytadi.`, () => aslgaQaytar(hujjatId("agent", nom))));
  }

  /* ---------------- umumiy qoidalar ---------------- */
  function qoidalarKorinish() {
    const box = $("qoidalar-tahrir"); if (!box) return;
    const D = window.__D;
    $("qoidalar-belgi").hidden = !(D && D._qoidalarTahrir);
    if (!REJIM || !EGASI) { box.hidden = true; box.innerHTML = ""; return; }
    const d = draftQiymat("matn", "qoidalar", "matn");
    box.hidden = false;
    box.innerHTML = `<label class="t-m keng"><span>Umumiy qoidalar (Markdown)</span><textarea id="tq-matn" class="t-prompt" rows="22" spellcheck="false">${esc(d !== undefined ? d : joriy("matn", "qoidalar", "matn"))}</textarea></label>`;
    box.querySelector("textarea").addEventListener("input", e => draftQoy("matn", "qoidalar", "matn", e.target.value));
  }

  /* ---------------- izoh ---------------- */
  function izohTugma(yorliq, nishon) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "mx-btn t-izoh"; b.textContent = "Izoh qoldirish"; b.title = yorliq;
    b.addEventListener("click", async () => {
      const el = nishon();
      if (comments && comments.openComposer) {
        try { const r = await comments.openComposer({element: el}); if (r && r.opened) return; } catch (e) { /* pastdagi ko'rsatma */ }
      }
      izohKorsatma(b);
    });
    return b;
  }
  function izohKorsatma(yon) {
    let p = yon.nextElementSibling;
    if (!p || !p.classList.contains("t-izoh-k")) { p = document.createElement("p"); p.className = "t-izoh-k mx-m"; yon.after(p); }
    p.textContent = "Izoh qoldirish uchun sahifa ustidagi panelda «Comment» tugmasini bosing va kerakli joyni belgilang. Buning uchun claude.ai hisobiga kirgan bo'lishingiz kerak. Sahifa matnini faqat egasi o'zgartiradi.";
  }

  /* ---------------- saqlash ---------------- */
  async function saqla() {
    if (!db || !EGASI) return;
    if (!YUKLANDI) { xabar("Saqlangan tahrirlar hali yuklanmadi, birozdan keyin qayta bosing.", true); return; }
    if (!draftSoni()) { xabar("Saqlanadigan o'zgarish yo'q."); return; }
    return yozish();
  }
  async function yozish() {
    const tugma = $("t-saqla"); tugma.disabled = true; xabar("Saqlanmoqda…");
    const vaqt = new Date().toISOString();
    let n = 0;
    try {
      for (const id of Object.keys(DRAFT)) {
        const d = DRAFT[id];
        const eskiH = hujjat(id);
        const yangiH = {tur: d.tur, kalit: d.kalit, maydonlar: Object.assign({}, eskiH && eskiH.maydonlar ? eskiH.maydonlar : {}), vaqt};
        const tarix = [];
        Object.keys(d.maydonlar).forEach(m => {
          const asl = aslQiymat(d.tur, d.kalit, m);
          const yangi = teng(d.maydonlar[m], asl) ? null : d.maydonlar[m];
          const eski = saqlangan(d.tur, d.kalit, m);
          if (teng(yangi, eski)) return;
          yangiH.maydonlar[m] = yangi;
          tarix.push({vaqt, id, tur: d.tur, kalit: d.kalit, maydon: m, sarlavha: sarlavha(d.tur, d.kalit), eski, yangi});
        });
        if (!tarix.length) continue;
        await db.doc("tahrir/" + id).set(yangiH);
        MASOFA[id] = yangiH;
        for (const t of tarix) { await db.collection("tarix").add(t); n++; }
      }
      DRAFT = {}; hotSaqla();
      xabar(`Saqlandi: ${n} ta o'zgarish. Endi havolani ochgan hamma ko'radi.`);
      QAYTA();
    } catch (e) {
      xabar("Saqlanmadi: " + (e && (e.code || e.message) || e) + ". Qoralama saqlanib qoldi, qayta urinib ko'ring.", true);
    } finally { tugma.disabled = false; panelYangila(); }
  }
  async function maydonQoy(id, tur, kalit, maydon, qiymat, izoh) {
    // tarix yoki «asl holiga» tugmasidan: bitta maydonni darhol yozish
    const eskiH = hujjat(id);
    const eski = saqlangan(tur, kalit, maydon);
    if (teng(eski, qiymat)) { xabar("Bu qiymat allaqachon amalda."); return; }
    const vaqt = new Date().toISOString();
    const yangiH = {tur, kalit, maydonlar: Object.assign({}, eskiH && eskiH.maydonlar ? eskiH.maydonlar : {}), vaqt};
    yangiH.maydonlar[maydon] = qiymat;
    await db.doc("tahrir/" + id).set(yangiH);
    MASOFA[id] = yangiH;
    await db.collection("tarix").add({vaqt, id, tur, kalit, maydon, sarlavha: sarlavha(tur, kalit), eski, yangi: qiymat, izoh: izoh || ""});
  }
  async function aslgaQaytar(id) {
    if (!db || !EGASI || !YUKLANDI) return;
    const h = hujjat(id); if (!h) { xabar("Bu joy tahrirlanmagan."); return; }
    try {
      for (const m of Object.keys(h.maydonlar || {})) if (h.maydonlar[m] != null) await maydonQoy(id, h.tur, h.kalit, m, null, "asl holiga qaytarildi");
      if (DRAFT[id]) delete DRAFT[id];
      xabar("Asl holiga qaytarildi."); QAYTA(); if (location.hash === "#tarix") tarixChiz();
    } catch (e) { xabar("Bajarilmadi: " + (e.code || e.message), true); }
  }
  function bekor() { DRAFT = {}; hotSaqla(); xabar("Saqlanmagan o'zgarishlar bekor qilindi."); QAYTA(); }

  /* ---------------- tasdiq oynasi (confirm() ishlamaydi) ---------------- */
  function tasdiqla(matn, ha) {
    const o = $("t-tasdiq");
    o.querySelector("p").textContent = matn;
    o.hidden = false;
    const yop = () => { o.hidden = true; o.querySelector("#t-ha").onclick = null; };
    o.querySelector("#t-ha").onclick = () => { yop(); ha(); };
    o.querySelector("#t-yoq").onclick = yop;
    o.querySelector("#t-ha").focus();
  }

  /* ---------------- tarix, tahrirlangan joylar, eslatmalar, eksport ---------------- */
  function qisqa(v) {
    if (v == null) return "";
    const s = Array.isArray(v) ? v.join(", ") : String(v);
    return s.length > 220 ? s.slice(0, 220) + "…" : s;
  }
  function farqHtml(t) {
    const asl = aslQiymat(t.tur, t.kalit, t.maydon);
    const e = t.eski == null ? asl : t.eski, y = t.yangi == null ? asl : t.yangi;
    const belgi = (v, raw) => raw == null ? "asl holat" : "";
    const qator = v => Array.isArray(v) ? v : String(v == null ? "" : v).split("\n");
    const ko = qator(e), ky = qator(y);
    if (ko.length > 3 || ky.length > 3) {   // uzun matn: faqat o'zgargan qatorlar
      const so = new Set(ko), sy = new Set(ky);
      const ol = ko.filter(x => x.trim() && !sy.has(x)), qo = ky.filter(x => x.trim() && !so.has(x));
      const li = (arr, b) => arr.slice(0, 8).map(x => `<p class="t-q${b}">${b === "m" ? "−" : "+"} ${esc(x.length > 300 ? x.slice(0, 300) + "…" : x)}</p>`).join("") + (arr.length > 8 ? `<p class="mx-m">yana ${arr.length - 8} qator</p>` : "");
      return `<div class="t-farq"><div><small>Olib tashlangan qatorlar${t.eski == null ? " (asl matndan)" : ""}</small>${li(ol, "m") || '<p class="mx-m">yo\'q</p>'}</div>
        <div><small>Qo'shilgan qatorlar${t.yangi == null ? " (asl matn qaytdi)" : ""}</small>${li(qo, "p") || '<p class="mx-m">yo\'q</p>'}</div></div>`;
    }
    return `<div class="t-farq"><div><small>Eski${belgi(e, t.eski) ? " · asl holat" : ""}</small><p>${esc(qisqa(e))}</p></div><div><small>Yangi${belgi(y, t.yangi) ? " · asl holat" : ""}</small><p>${esc(qisqa(y))}</p></div></div>`;
  }
  async function tarixChiz() {
    const el = $("tarix-ich"); if (!el) return;
    if (!EGASI) { el.innerHTML = `<p class="lead">Bu bo'lim faqat sahifa egasiga ko'rinadi.</p>`; return; }
    const joylar = Object.keys(Object.assign({}, FAYL, MASOFA)).map(id => ({id, h: hujjat(id)}))
      .filter(x => x.h && x.h.maydonlar && Object.values(x.h.maydonlar).some(v => v != null));
    $("tarix-joylar").innerHTML = joylar.length ? joylar.map(({id, h}) => `<li><div><b>${esc(sarlavha(h.tur, h.kalit))}</b>
      <span class="mx-m">${esc(Object.keys(h.maydonlar).filter(m => h.maydonlar[m] != null).map(m => MAYDON_NOM[m] || m).join(", "))} · ${esc(vaqtMatn(h.vaqt))}${MASOFA[id] ? "" : " · nashr fayli"}</span></div>
      <button type="button" class="mx-btn" data-asl="${esc(id)}">Asl holiga qaytarish</button></li>`).join("") : `<li class="mx-m">Hozircha tahrir yo'q.</li>`;
    el.innerHTML = `<p class="mx-m">Yuklanmoqda…</p>`;
    try {
      const s = await db.collection("tarix").orderBy("vaqt", "desc").limit(300).get();
      const qatorlar = s.docs.map(d => Object.assign({_id: d.id}, d.data()));
      window.__tarix = qatorlar;
      el.innerHTML = qatorlar.length ? `<ol class="t-tarix">${qatorlar.map((t, i) => `<li>
        <div class="t-tq"><b>${esc(t.sarlavha || t.kalit)}</b> · ${esc(MAYDON_NOM[t.maydon] || t.maydon)}<span class="mx-m">${esc(vaqtMatn(t.vaqt))}${t.izoh ? " · " + esc(t.izoh) : ""}</span></div>
        ${farqHtml(t)}
        <button type="button" class="mx-btn" data-qayt="${i}">Shu o'zgarishdan oldingi holatga qaytarish</button></li>`).join("")}</ol>` : `<p class="mx-m">Tarix bo'sh.</p>`;
    } catch (e) { el.innerHTML = `<p class="mx-m">Tarix yuklanmadi: ${esc(e.code || e.message)}</p>`; }
    eslatmalarChiz();
  }
  async function eslatmalarChiz() {
    const ul = $("eslatmalar"); if (!ul || !db) return;
    try {
      const s = await db.collection("izohlar").orderBy("vaqt", "desc").limit(200).get();
      ul.innerHTML = s.docs.length ? s.docs.map(d => { const x = d.data(); return `<li><p>${esc(x.matn)}</p><span class="mx-m">${esc(vaqtMatn(x.vaqt))}${x.joy ? " · " + esc(x.joy) : ""}</span>
        <button type="button" class="t-x" data-ochir="${esc(d.id)}">O'chirish</button></li>`; }).join("") : `<li class="mx-m">Eslatma yo'q.</li>`;
    } catch (e) { ul.innerHTML = `<li class="mx-m">Eslatmalar yuklanmadi: ${esc(e.code || e.message)}</li>`; }
  }
  function eksportMatn() {
    const hammasi = Object.assign({}, FAYL, MASOFA);
    const t = {};
    Object.keys(hammasi).forEach(id => {
      const h = hammasi[id]; if (!h || !h.maydonlar) return;
      const m = {}; const asl = {};
      Object.keys(h.maydonlar).forEach(k => { if (h.maydonlar[k] != null) { m[k] = h.maydonlar[k]; asl[k] = aslQiymat(h.tur, h.kalit, k); } });
      if (Object.keys(m).length) t[id] = {tur: h.tur, kalit: h.kalit, maydonlar: m, asl, vaqt: h.vaqt || ""};
    });
    return JSON.stringify({format: "ai-mutaxassislar-tahrirlar/1", yaratilgan: new Date().toISOString(), manba_malumot: ASL.yaratilgan, tahrirlar: t}, null, 2);
  }
  async function yuklab() {
    const matn = eksportMatn();
    const s = new Date(); const p = n => String(n).padStart(2, "0");
    const nom = `tahrirlar_${s.getFullYear()}-${p(s.getMonth() + 1)}-${p(s.getDate())}.json`;
    if (downloads) {
      try { await downloads.save({filename: nom, data: matn}); xabar("Fayl saqlandi: " + nom); return; }
      catch (e) { if (e && e.code === "declined") { xabar("Yuklab olish bekor qilindi."); return; } }
    }
    const box = $("eksport-matn"); box.hidden = false; box.querySelector("textarea").value = matn;
    xabar("Yuklab olish bu ko'rinishda ishlamadi: JSON pastda, «Nusxa olish» tugmasi bilan oling.");
  }

  /* ---------------- panel va rejim ---------------- */
  function panelYangila() {
    const n = draftSoni();
    const s = $("t-soni"); if (s) s.textContent = n ? `${n} ta saqlanmagan o'zgarish` : (YUKLANDI ? "Saqlanmagan o'zgarish yo'q" : "Saqlangan tahrirlar yuklanmoqda…");
    const b = $("t-saqla"); if (b) b.disabled = !n || !YUKLANDI;
    const k = $("t-bekor"); if (k) k.disabled = !n;
  }
  function rejimQoy(on) {
    REJIM = !!on && EGASI;
    document.body.classList.toggle("tahrir-rejim", REJIM);
    $("t-panel").hidden = !REJIM;
    const t = $("t-rejim"); t.setAttribute("aria-pressed", REJIM); t.textContent = REJIM ? "Tahrirlash rejimidan chiqish" : "Tahrirlash rejimi";
    hotSaqla();
    QAYTA();
    panelYangila();
  }

  /* ---------------- sahifa qayta yuklanganda qoralamani tiklash ---------------- */
  function hotSaqla() { try { window.claude && window.claude.hot && window.claude.hot.snapshot(() => ({draft: DRAFT, rejim: REJIM})); } catch (e) { /* yo'q */ } }

  /* ---------------- ishga tushirish ---------------- */
  async function boshla(opt) {
    ASL = opt.asl; QAYTA = opt.qayta || QAYTA;
    FAYL = (opt.fayl && opt.fayl.hujjatlar) || {};
    document.querySelectorAll("[data-t]").forEach(el => { if (!(el.dataset.t in ASL_MATN)) ASL_MATN[el.dataset.t] = el.textContent; });
    bogla();
    const c = window.claude;
    if (!c || !c.use) { izohlarTayyor(); return; }
    try { const h = c.hot; if (h && h.data && h.data.draft) DRAFT = h.data.draft; } catch (e) { /* yo'q */ }
    const [d, u, k, dl] = await Promise.all(["db", "user", "comments", "downloads"].map(n => c.use(n).catch(() => null)));
    db = d; user = u; comments = k; downloads = dl;
    izohlarTayyor();
    if (db) {
      yuklashTaymer = setTimeout(() => { if (!YUKLANDI) xabar("Saqlangan tahrirlar hali yuklanmadi; ko'rinayotgan matn eskirgan bo'lishi mumkin."); }, 10000);
      db.collection("tahrir").onSnapshot(s => {
        const m = {}; s.docs.forEach(x => { m[x.id] = x.data(); });
        MASOFA = m;
        if (!s.metadata.fromCache) { YUKLANDI = true; clearTimeout(yuklashTaymer); }
        panelYangila();
        // egasi formani to'ldirayotgan bo'lsa, formani qayta chizmaymiz
        if (!(REJIM && draftSoni())) QAYTA();
      }, e => { clearTimeout(yuklashTaymer); xabar("Tahrirlar o'qilmadi: " + (e.code || e.message), true); });
    }
    try { EGASI = !!(user && (await user.isOwner())); } catch (e) { EGASI = false; }
    if (EGASI && db) {
      $("egasi").hidden = false;
      document.querySelectorAll(".faqat-egasi").forEach(x => x.hidden = false);
      try { const h = c.hot; if (h && h.data && h.data.rejim) rejimQoy(true); } catch (e) { /* yo'q */ }
      if (draftSoni() && !REJIM) rejimQoy(true);
    }
  }
  function izohlarTayyor() {
    const f = $("izoh-umumiy");
    if (f && !f.dataset.tayyor) { f.dataset.tayyor = "1"; f.appendChild(izohTugma("Sahifa haqida izoh qoldirish", () => document.querySelector("main"))); }
  }
  function bogla() {
    $("t-rejim").addEventListener("click", () => rejimQoy(!REJIM));
    $("t-saqla").addEventListener("click", saqla);
    $("t-bekor").addEventListener("click", () => tasdiqla("Saqlanmagan barcha o'zgarishlar bekor qilinsinmi?", bekor));
    $("t-yuklab").addEventListener("click", yuklab);
    $("t-yuklab2").addEventListener("click", yuklab);
    $("eksport-nusxa").addEventListener("click", async () => {
      const t = $("eksport-matn").querySelector("textarea");
      try { await navigator.clipboard.writeText(t.value); xabar("Nusxa olindi."); } catch (e) { t.select(); xabar("Belgilandi: Ctrl+C bilan nusxa oling."); }
    });
    $("tarix-joylar").addEventListener("click", e => {
      const b = e.target.closest("[data-asl]"); if (!b) return;
      const h = hujjat(b.dataset.asl);
      tasdiqla(`«${h ? sarlavha(h.tur, h.kalit) : ""}» asl holiga qaytarilsinmi?`, () => aslgaQaytar(b.dataset.asl));
    });
    $("tarix-ich").addEventListener("click", e => {
      const b = e.target.closest("[data-qayt]"); if (!b) return;
      const t = (window.__tarix || [])[+b.dataset.qayt]; if (!t) return;
      tasdiqla(`«${t.sarlavha}» (${MAYDON_NOM[t.maydon] || t.maydon}) ${vaqtMatn(t.vaqt)} dagi o'zgarishdan oldingi holatga qaytarilsinmi?`, async () => {
        try { await maydonQoy(t.id, t.tur, t.kalit, t.maydon, t.eski == null ? null : t.eski, "oldingi holatga qaytarildi"); xabar("Qaytarildi."); QAYTA(); tarixChiz(); }
        catch (er) { xabar("Bajarilmadi: " + (er.code || er.message), true); }
      });
    });
    $("eslatma-forma").addEventListener("submit", async e => {
      e.preventDefault();
      const t = $("eslatma-matn"), j = $("eslatma-joy");
      if (!t.value.trim() || !db) return;
      try { await db.collection("izohlar").add({vaqt: new Date().toISOString(), joy: j.value.trim(), matn: t.value.trim()}); t.value = ""; j.value = ""; eslatmalarChiz(); }
      catch (er) { xabar("Eslatma saqlanmadi: " + (er.code || er.message), true); }
    });
    $("eslatmalar").addEventListener("click", async e => {
      const b = e.target.closest("[data-ochir]"); if (!b) return;
      tasdiqla("Eslatma o'chirilsinmi?", async () => { try { await db.doc("izohlar/" + b.dataset.ochir).delete(); eslatmalarChiz(); } catch (er) { xabar("O'chirilmadi: " + (er.code || er.message), true); } });
    });
    addEventListener("beforeunload", e => { if (draftSoni()) { e.preventDefault(); e.returnValue = ""; } });
  }

  window.Tahrir = {boshla, qolla, matnlar, agentKorinish, qoidalarKorinish, tarixChiz, tahrirlanadiganlar,
    egasimi: () => EGASI, rejim: () => REJIM, _ichki: {tugunKalit, tugunTur, eksportMatn}};
})();
