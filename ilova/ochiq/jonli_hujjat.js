/* Jonli ish: hujjat matni bandlarga bo'lingan, topilmalar bandlarga bog'langan (ikkala sayt uchun umumiy kod).
   Ma'lumot: jonli_hujjat/<ish_id>.json (faqat tanlangan ish yuklanadi). Ishlatish:
     const jh = JonliHujjat(document.getElementById("..."));  jh.yukla(ish);  // ish = jonli.json dagi element */
(function () {
const DAR = ["KRITIK", "YUQORI", "O'RTA", "PAST"];
const DRANG = {"KRITIK": "#c62828", "YUQORI": "#e65100", "O'RTA": "#c9a227", "PAST": "#8a9aa3", "": "#8a9aa3"};
const TURLAR = ["TAHRIR", "IZOH", "KO'CHIRISH", "ZIDDIYAT", "VETO"];
const tx = s => String(s == null ? "" : s);  // matn eksportda tozalangan (atamalar almashtirilgan)
const esc = s => tx(s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const belgila = s => esc(s).replace(/\[\[SARIQ:\s*([\s\S]*?)\]\]/g, '<mark title="Muallif tasdiqlashi kerak">$1</mark>');
const darNom = d => d ? d.toLowerCase() : "daraja ko'rsatilmagan";

window.JonliHujjat = function (root, opt) {
  opt = opt || {};
  let ish = null, H = null, tanlangan = null, yuklanmoqda = null;
  const korilgan = {};               // ish_id -> Set(topilma id) — yangi topilmalarni ajratish uchun
  let yangi = new Set();
  const filtr = {dar: new Set(DAR.concat([""])), tur: null, agent: ""};
  const tor = () => window.matchMedia && window.matchMedia("(max-width: 900px)").matches;

  root.classList.add("jh");
  root.innerHTML = `<div class="jh-bosh"><h3>Hujjat matni va topilmalar</h3><span class="jh-manba m"></span></div>
    <div class="jh-ich"><p class="m">Ish tanlang.</p></div>`;
  const ich = root.querySelector(".jh-ich");

  function yukla(i) {
    if (!i) return;
    const v = (i.matn || {}).v || "";
    if (ish && H && ish.id === i.id && H.v === v) { ish = i; return Promise.resolve(false); }
    const boshqa = !ish || ish.id !== i.id;
    ish = i;
    if (boshqa) { tanlangan = null; yangi = new Set(); }
    if (!i.matn) { H = null; chiz(); return Promise.resolve(false); }
    if (boshqa) ich.innerHTML = `<p class="m">Hujjat matni yuklanmoqda…</p>`;
    const id = i.id;
    yuklanmoqda = id;
    return fetch(`jonli_hujjat/${encodeURIComponent(id)}.json?v=${encodeURIComponent(v)}`, {cache: "no-store"})
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(d => {
        if (yuklanmoqda !== id || !ish || ish.id !== id) return false;
        const old = korilgan[id];
        const ids = new Set(d.topilmalar.map(t => t.id));
        yangi = old ? new Set([...ids].filter(x => !old.has(x))) : new Set();
        korilgan[id] = ids;
        H = d; chiz(); return true;
      })
      .catch(e => { if (yuklanmoqda === id) ich.innerHTML = `<p class="m">Hujjat matni o'qilmadi (${esc(e.message)}).</p>`; return false; });
  }

  function korinadi(t) {
    if (!filtr.dar.has(t.daraja || "")) return false;
    if (filtr.tur && !filtr.tur.has(t.turi)) return false;
    if (filtr.agent && t.agent !== filtr.agent) return false;
    return true;
  }
  function engYuqori(ts) {
    let e = null;
    ts.forEach(t => { const i = DAR.indexOf(t.daraja); if (i >= 0 && (e === null || i < e)) e = i; });
    return e === null ? (ts.length ? "" : null) : DAR[e];
  }

  function chiz() {
    root.querySelector(".jh-manba").textContent = H && H.manba && H.manba.nom ? "Manba: " + tx(H.manba.nom) : "";
    if (!H) {
      ich.innerHTML = `<p class="m">${ish && !ish.matn ? "Bu ish uchun hujjat matni hali eksport qilinmagan." : "Ish tanlang."}</p>`;
      return;
    }
    const turlar = [...new Set(H.topilmalar.map(t => t.turi))].sort((a, b) => (TURLAR.indexOf(a) + 99) % 99 - (TURLAR.indexOf(b) + 99) % 99);
    if (!filtr.tur) filtr.tur = new Set(turlar);
    turlar.forEach(t => { if (!filtr._tur || !filtr._tur.has(t)) filtr.tur.add(t); });
    filtr._tur = new Set(turlar);
    const agentlar = [];
    H.topilmalar.forEach(t => { if (!agentlar.find(a => a.agent === t.agent)) agentlar.push({agent: t.agent, ism: t.ism, bosqich: t.bosqich}); });
    agentlar.sort((a, b) => (parseFloat(a.bosqich) || 99) - (parseFloat(b.bosqich) || 99));
    if (filtr.agent && !agentlar.find(a => a.agent === filtr.agent)) filtr.agent = "";
    const darSon = {}, turSon = {};
    H.topilmalar.forEach(t => { darSon[t.daraja || ""] = (darSon[t.daraja || ""] || 0) + 1; turSon[t.turi] = (turSon[t.turi] || 0) + 1; });

    const kor = H.topilmalar.filter(korinadi);
    const bandTop = {};
    kor.forEach(t => (t.bandlar || []).forEach(b => (bandTop[b] = bandTop[b] || []).push(t)));
    const umumiy = kor.filter(t => !(t.bandlar || []).length);

    let h = `<div class="jh-filtr" role="group" aria-label="Topilmalar filtri">
      <div class="jh-fg" aria-label="Daraja">${DAR.concat(darSon[""] ? [""] : []).map(d => `<button type="button" class="jh-chip" data-fd="${esc(d)}" aria-pressed="${filtr.dar.has(d)}" style="--c:${DRANG[d]}"><i></i>${esc(d ? d.toLowerCase() : "darajasiz")} <small>${darSon[d] || 0}</small></button>`).join("")}</div>
      <div class="jh-fg" aria-label="Turi">${turlar.map(t => `<button type="button" class="jh-chip tur" data-ft="${esc(t)}" aria-pressed="${filtr.tur.has(t)}">${esc(t.toLowerCase())} <small>${turSon[t]}</small></button>`).join("")}</div>
      <label class="jh-fa">Mutaxassis <select data-fa aria-label="Mutaxassis bo'yicha filtr"><option value="">hammasi (${agentlar.length})</option>${agentlar.map(a => `<option value="${esc(a.agent)}"${a.agent === filtr.agent ? " selected" : ""}>${esc(a.ism || a.agent)}${a.bosqich ? ` · ${esc(a.bosqich)}-bosqich` : ""}</option>`).join("")}</select></label>
      <span class="jh-son m" aria-live="polite">${kor.length} / ${H.topilmalar.length} topilma${yangi.size ? ` · <b class="jh-yangi-s">${yangi.size} ta yangi</b>` : ""}</span></div>`;
    h += `<details class="jh-umumiy"${umumiy.length && umumiy.length <= 6 ? " open" : ""}><summary>Umumiy topilmalar (bandga bog'lanmagan): <b>${umumiy.length}</b></summary>
      <div class="jh-ul">${umumiy.length ? umumiy.map(karta).join("") : `<p class="m">Yo'q.</p>`}</div></details>`;
    if (!H.bandlar.length) {
      h += `<p class="m">Hujjat matni topilmadi (06_Word dagi toza nusxa yoki ishchi matn yo'q). Topilmalar yuqorida.</p>`;
      ich.innerHTML = h; return;
    }
    h += `<div class="jh-joy"><div class="jh-matn">` + H.bandlar.map(b => {
      const ts = bandTop[b.id] || [];
      const d = engYuqori(ts);
      const yn = ts.some(t => yangi.has(t.id));
      return `<div class="jh-b h${b.h || 0}${d !== null ? " bor" : ""}${yn ? " yangi" : ""}" data-b="${b.id}"${d !== null ? ` style="--c:${DRANG[d]}" role="button" tabindex="0" aria-pressed="${tanlangan === b.id}" aria-label="${esc((b.r ? b.r + "-band: " : "") + ts.length + " ta topilma, eng yuqori daraja " + darNom(d))}"` : ""}>` +
        (ts.length ? `<span class="jh-n" title="${esc(darNom(d))}">${ts.length}</span>` : "") +
        b.p.map((x, i) => Array.isArray(x) ? jadval(x) : `<p>${i === 0 && b.r ? raqamli(x, b.r) : belgila(x)}</p>`).join("") + `</div>`;
    }).join("") + `</div><aside class="jh-tafsil" aria-live="polite"></aside></div>`;
    ich.innerHTML = h;
    tafsil();
  }

  function raqamli(x, r) {
    const s = String(x); const bosh = r.replace(/ .*/, "");
    return s.startsWith(bosh) ? `<b class="jh-r">${esc(s.slice(0, bosh.length))}</b>${belgila(s.slice(bosh.length))}` : belgila(s);
  }
  function jadval(q) {
    return `<div class="jh-jq"><table>${q.map((r, i) => `<tr>${r.map(c => i === 0 ? `<th>${belgila(c)}</th>` : `<td>${belgila(c)}</td>`).join("")}</tr>`).join("")}</table></div>`;
  }

  function karta(t) {
    const tahrir = t.turi === "TAHRIR" && (t.ochir || t.kirit);
    return `<article class="jh-t${yangi.has(t.id) ? " yangi" : ""}" style="--c:${DRANG[t.daraja || ""]}" data-t="${esc(t.id)}">
      <div class="jh-tb"><span class="jh-d">${esc(darNom(t.daraja))}</span><span class="jh-tur">${esc(t.turi.toLowerCase())}</span>
      <b>${esc(t.ism || t.agent)}</b> <span class="m">${t.bosqich ? esc(t.bosqich) + "-bosqich · " : ""}${esc(t.fayl)}${t.joy ? " · " + esc(t.joy) : ""}</span></div>
      <p class="jh-mu">${belgila(t.muammo)}</p>` +
      (tahrir ? `<div class="jh-tc">${t.ochir ? `<del title="O'chirildi">${esc(t.ochir)}</del> ` : ""}${t.kirit ? `<ins title="Kiritildi">${esc(t.kirit)}</ins>` : `<span class="m">(matn olib tashlanadi)</span>`}</div>` +
        (t.asos ? `<div class="jh-q"><span class="m">Asos:</span> ${esc(t.asos)}</div>` : "")
        : t.tavsiya ? `<div class="jh-q"><span class="m">Tavsiya:</span> ${belgila(t.tavsiya)}</div>` : "") +
      (t.manba ? `<div class="jh-q"><span class="m">Manba:</span> ${esc(t.manba)}</div>` : "") + `</article>`;
  }

  function tafsil() {
    const a = ich.querySelector(".jh-tafsil"); if (!a) return;
    const b = tanlangan && H.bandlar.find(x => x.id === tanlangan);
    ich.querySelectorAll(".jh-b[aria-pressed]").forEach(el => el.setAttribute("aria-pressed", el.dataset.b === tanlangan));
    if (!b) {
      a.innerHTML = `<p class="m">Rangli bandni bosing: shu bandga oid topilmalar shu yerda chiqadi. Rang eng yuqori daraja bo'yicha: <span class="jh-leg">${DAR.map(d => `<i style="--c:${DRANG[d]}"></i>${d.toLowerCase()}`).join(" ")}</span></p>`;
      const matn = ich.querySelector(".jh-matn"); if (matn && a.parentNode !== matn.parentNode) matn.parentNode.appendChild(a);
      return;
    }
    const ts = H.topilmalar.filter(t => korinadi(t) && (t.bandlar || []).includes(b.id));
    a.innerHTML = `<div class="jh-tsar"><b>${b.r ? esc(b.r) + "-band" : "Band"}</b> <span class="m">${ts.length} ta topilma</span><button type="button" class="jh-yop" aria-label="Yopish">×</button></div>` +
      (ts.length ? ts.map(karta).join("") : `<p class="m">Filtr bo'yicha topilma yo'q.</p>`);
    const el = ich.querySelector(`.jh-b[data-b="${b.id}"]`);
    if (tor() && el) el.after(a);
    else { const matn = ich.querySelector(".jh-matn"); if (matn && a.parentNode !== matn.parentNode) matn.parentNode.appendChild(a); }
  }

  ich.addEventListener("click", e => {
    const fd = e.target.closest("[data-fd]");
    if (fd) { const d = fd.dataset.fd; filtr.dar.has(d) ? filtr.dar.delete(d) : filtr.dar.add(d); chiz(); return; }
    const ft = e.target.closest("[data-ft]");
    if (ft) { const t = ft.dataset.ft; filtr.tur.has(t) ? filtr.tur.delete(t) : filtr.tur.add(t); chiz(); return; }
    if (e.target.closest(".jh-yop")) { tanlangan = null; tafsil(); return; }
    if (e.target.closest(".jh-tafsil")) return;
    const b = e.target.closest(".jh-b[role=button]");
    if (b) { tanlangan = tanlangan === b.dataset.b ? null : b.dataset.b; tafsil(); }
  });
  ich.addEventListener("keydown", e => {
    const b = e.target.closest && e.target.closest(".jh-b[role=button]");
    if (b && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); tanlangan = b.dataset.b; tafsil(); }
  });
  ich.addEventListener("change", e => { if (e.target.matches("[data-fa]")) { filtr.agent = e.target.value; chiz(); } });

  return {
    yukla,
    holat: () => ({ish: ish && ish.id, v: H && H.v, tanlangan, topilmalar: H ? H.topilmalar.length : 0, yangi: yangi.size}),
    agentTanla: a => { filtr.agent = a || ""; if (H) chiz(); },
  };
};
})();
