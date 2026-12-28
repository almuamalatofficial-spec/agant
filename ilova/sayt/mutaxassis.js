/* AI mutaxassislar: agent sahifasi (to'liq prompt, manbalar, kirish/chiqish) va manbalar bilan bog'lanish grafi.
   Ochiq versiya (ilova/ochiq) va shaxsiy panel (ilova/sayt) uchun umumiy kod. Ma'lumot: agentlar.json
     Mutaxassis.sahifa(el, D, nom, {ochish(nom), manbaOch(id)})
     Mutaxassis.graf(el, D, {ochish(nom)})  -> {tanla(id)}
     Mutaxassis.md(matn) -> html
*/
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const SVG = "http://www.w3.org/2000/svg";

  /* ---------------- markdown (yengil) ---------------- */
  function inline(s) {
    return esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:]|$)/g, "$1<em>$2</em>");
  }
  function hujayralar(q) { return q.trim().replace(/^\||\|$/g, "").split("|").map(x => x.trim()); }
  function md(matn) {
    const q = String(matn || "").split("\n");
    let h = "", i = 0;
    while (i < q.length) {
      const s = q[i];
      if (/^```/.test(s)) {
        let k = i + 1, kod = [];
        while (k < q.length && !/^```/.test(q[k])) kod.push(q[k++]);
        h += `<pre><code>${esc(kod.join("\n"))}</code></pre>`; i = k + 1; continue;
      }
      const hm = s.match(/^(#{1,6})\s+(.*)/);
      if (hm) { const n = Math.min(6, hm[1].length + 2); h += `<h${n}>${inline(hm[2])}</h${n}>`; i++; continue; }
      if (/^\s*\|/.test(s) && i + 1 < q.length && /^\s*\|[\s:|-]+\|\s*$/.test(q[i + 1])) {
        const sar = hujayralar(s); let k = i + 2, rows = [];
        while (k < q.length && /^\s*\|/.test(q[k])) rows.push(hujayralar(q[k++]));
        h += `<div class="scroll"><table><thead><tr>${sar.map(x => `<th>${inline(x)}</th>`).join("")}</tr></thead><tbody>` +
          rows.map(r => `<tr>${r.map(x => `<td>${inline(x)}</td>`).join("")}</tr>`).join("") + `</tbody></table></div>`;
        i = k; continue;
      }
      if (/^\s*([-*•]|\d+[.)])\s+/.test(s)) {
        const tartibli = /^\s*\d+[.)]\s/.test(s);
        const tur = x => /^\s*\d+[.)]\s/.test(x) ? "ol" : /^\s*([-*•])\s/.test(x) ? "ul" : null;
        const ich = x => x.match(/^\s*/)[0].length;
        const d0 = ich(s), boshi = tartibli ? parseInt(s.trim(), 10) : 1;
        let k = i, el = [];
        while (k < q.length) {
          const x = q[k];
          if (tur(x) === (tartibli ? "ol" : "ul") && ich(x) === d0) el.push(x.replace(/^\s*([-*•]|\d+[.)])\s+(\[[ x]\]\s*)?/, ""));
          else if (x.trim() && !tur(x) && /^\s{2,}\S/.test(x) && el.length) el[el.length - 1] += " " + x.trim();
          else break;
          k++;
        }
        const t = tartibli ? "ol" : "ul";
        h += `<${t}${tartibli && boshi > 1 ? ` start="${boshi}"` : ""}${d0 >= 2 ? ' class="ichki"' : ""}>${el.map(x => `<li>${inline(x)}</li>`).join("")}</${t}>`; i = k; continue;
      }
      if (!s.trim()) { i++; continue; }
      let k = i, p = [];
      while (k < q.length && q[k].trim() && !/^(#{1,6}\s|```|\s*\||\s*([-*•]|\d+[.)])\s+)/.test(q[k])) p.push(q[k++]);
      if (!p.length) { p.push(q[k++]); }
      h += `<p>${inline(p.join(" "))}</p>`; i = k;
    }
    return h;
  }

  /* prompt matnini sarlavhalar bo'yicha bloklarga bo'lish */
  function bloklar(matn) {
    const q = String(matn || "").split("\n"), b = [];
    let joriy = {sarlavha: "Ism va tajriba obrazi", qatorlar: []}, kod = false;
    q.forEach(s => {
      if (/^```/.test(s)) kod = !kod;
      const m = !kod && s.match(/^#{1,2}\s+(.*)/);
      if (m) { if (joriy.qatorlar.join("").trim()) b.push(joriy); joriy = {sarlavha: m[1].replace(/\*\*|`/g, ""), qatorlar: []}; }
      else joriy.qatorlar.push(s);
    });
    if (joriy.qatorlar.join("").trim()) b.push(joriy);
    return b.map(x => ({sarlavha: x.sarlavha, matn: x.qatorlar.join("\n").trim()}));
  }

  function turRang(D, t) { return (D.turlar[t] || {}).rang || "#64748b"; }
  function agent(D, nom) { return D.agentlar.find(a => a.nom === nom); }
  function agentYorliq(D, nom) {
    const a = agent(D, nom);
    if (a) return a.korinish || a.nom;
    const q = (D.qoshimcha || {})[nom];
    return q ? q.ism : nom;
  }
  function chip(D, nom) {
    const a = agent(D, nom);
    return a ? `<button class="mx-chip" data-agent="${esc(nom)}" type="button">${esc(a.korinish || a.nom)}</button>`
      : `<span class="mx-chip mx-chip-q" title="${esc(((D.qoshimcha || {})[nom] || {}).vazifa || "")}">${esc(agentYorliq(D, nom))}</span>`;
  }

  /* ---------------- agent sahifasi ---------------- */
  function sahifa(el, D, nom, opt) {
    opt = opt || {};
    const a = agent(D, nom);
    if (!a) { el.innerHTML = `<p>Mutaxassis topilmadi.</p>`; return; }
    const manbaById = {}; D.manbalar.forEach(m => manbaById[m.id] = m);
    const oqiydi = D.qirralar.filter(q => q.ga === nom), oqiladi = D.qirralar.filter(q => q.dan === nom);
    const bl = bloklar(a.prompt);
    const turlar = {};
    a.manbalar.forEach(m => { const t = (manbaById[m.tugun] || {}).tur || "metod"; (turlar[t] = turlar[t] || []).push(m); });
    const manbaHtml = Object.keys(D.turlar).filter(t => turlar[t]).map(t => `<div class="mx-mguruh"><h4><i style="background:${turRang(D, t)}"></i>${esc(D.turlar[t].nom)}</h4>` +
      turlar[t].map(m => {
        const n = manbaById[m.tugun] || {};
        const son = n.fayllar_soni != null ? `${n.fayllar_soni} ta fayl` : "";
        return `<button class="mx-manba" type="button" data-manba="${esc(m.tugun)}"><code>${esc(m.yol)}</code>` +
          `<span class="mx-holat ${m.mavjud ? "bor" : "yoq"}">${m.mavjud ? "bazada bor" : "bazada topilmadi"}</span>` +
          (n.tavsif ? `<span class="mx-tav">${esc(n.tavsif)}</span>` : "") + (son ? `<span class="mx-son">${esc(son)}</span>` : "") + `</button>`;
      }).join("") + `</div>`).join("");
    const faylQ = (fs, bosh) => fs.length ? `<div class="mx-fayllar">${fs.map(f => `<code>${esc(f)}</code>`).join("")}</div>` : `<p class="mx-m">${bosh}</p>`;
    const qirraQ = (qs, kalit) => qs.length ? `<ul class="mx-qirra">${qs.map(q => `<li>${chip(D, q[kalit])}<span class="mx-m">${esc(q.fayllar.join(", "))}</span></li>`).join("")}</ul>` : `<p class="mx-m">Promptda ko'rsatilmagan.</p>`;
    el.innerHTML = `
      <div class="mx-bosh">
        <div class="mx-bosqich">${esc(a.bosqich)}-bosqich · ${esc(a.guruh)}</div>
        <h2>${esc(a.ism || a.korinish)}</h2>
        <div class="mx-tex"><code>${esc(a.korinish || a.nom)}</code><span class="mx-m">Ism shartli obraz, real shaxs emas${a.staj ? ` · ${esc(a.staj)} tajriba obrazi` : ""}${a.soha ? ` · ${esc(a.soha)}` : ""}</span></div>
        <p class="mx-vazifa">${esc(a.tavsif)}</p>
        <dl class="mx-meta">
          <div><dt>Model</dt><dd>${esc(a.model || "—")}</dd></div>
          <div><dt>Asboblar</dt><dd>${a.asboblar.map(t => `<span class="mx-tool">${esc(t)}</span>`).join("") || "—"}</dd></div>
          <div><dt>Bog'langan manbalar</dt><dd>${a.manbalar.length}</dd></div>
          <div><dt>Prompt hajmi</dt><dd>${a.prompt.split(/\s+/).length} so'z</dd></div>
        </dl>
      </div>
      <div class="mx-ikki">
        <section><h3>Kirish fayllari</h3><p class="mx-m">Promptda tilga olingan, boshqa bosqichlar yozgan fayllar ([I] — hujjat natija papkasi)</p>${faylQ(a.kirish, "Faqat tekshirilayotgan hujjatning o'zi.")}
          ${(a.oqimaydi || []).length ? `<h3>Ataylab o'qimaydi</h3><p class="mx-m">Mustaqil xulosa uchun promptda o'qish taqiqlangan fayllar</p>${faylQ(a.oqimaydi, "")}` : ""}
          <h3>Kimning natijasini o'qiydi</h3>${qirraQ(oqiydi, "dan")}</section>
        <section><h3>Chiqish fayllari</h3>${faylQ(a.chiqish, "Natija orkestratorga qaytariladi.")}
          <h3>Natijasini kim o'qiydi</h3>${qirraQ(oqiladi, "ga")}</section>
      </div>
      <section><h3>To'g'ridan-to'g'ri bog'langan manbalar</h3><p class="mx-m">Promptning «bilim bazasi» bo'limida va matnida ko'rsatilgan papka va fayllar. Bosing: grafda kim yana shu manbani ishlatadi.</p>${manbaHtml || `<p class="mx-m">Promptda manba yo'li ko'rsatilmagan.</p>`}</section>
      <section class="mx-prompt"><div class="mx-pbosh"><h3>To'liq prompt</h3>
        <input type="search" class="mx-pq" placeholder="Prompt ichida qidirish" aria-label="Prompt ichida qidirish">
        <button type="button" class="mx-btn mx-och">Hammasini ochish</button><button type="button" class="mx-btn mx-nusxa">Nusxa olish</button><span class="mx-m mx-pnat" aria-live="polite"></span></div>
        <div class="mx-bloklar">${bl.map((b, i) => `<details${i < 2 ? " open" : ""}><summary>${esc(b.sarlavha)}</summary><div class="mx-md">${md(b.matn)}</div></details>`).join("")}</div>
      </section>`;
    el.querySelectorAll("[data-agent]").forEach(b => b.onclick = () => opt.ochish && opt.ochish(b.dataset.agent));
    el.querySelectorAll("[data-manba]").forEach(b => b.onclick = () => opt.manbaOch && opt.manbaOch(b.dataset.manba));
    const det = [...el.querySelectorAll(".mx-bloklar details")];
    const och = el.querySelector(".mx-och");
    och.onclick = () => { const hammasi = det.every(d => d.open); det.forEach(d => d.open = !hammasi); och.textContent = hammasi ? "Hammasini ochish" : "Hammasini yopish"; };
    el.querySelector(".mx-nusxa").onclick = async e => {
      try { await navigator.clipboard.writeText(a.prompt); e.target.textContent = "Nusxa olindi"; }
      catch (_) { e.target.textContent = "Nusxa olinmadi"; }
      setTimeout(() => e.target.textContent = "Nusxa olish", 1800);
    };
    const asl = det.map(d => d.querySelector(".mx-md").innerHTML);
    el.querySelector(".mx-pq").oninput = e => {
      const s = e.target.value.trim().toLowerCase();
      let jami = 0;
      det.forEach((d, i) => {
        const m = d.querySelector(".mx-md");
        m.innerHTML = asl[i];
        if (!s) { d.hidden = false; return; }
        const bor = (d.textContent || "").toLowerCase().includes(s);
        d.hidden = !bor; d.open = bor;
        if (bor) jami += belgila(m, s);
      });
      el.querySelector(".mx-pnat").textContent = s ? `${jami} ta moslik` : "";
    };
  }
  function belgila(root, s) {
    let n = 0;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), tug = [];
    while (w.nextNode()) tug.push(w.currentNode);
    tug.forEach(t => {
      const v = t.nodeValue, l = v.toLowerCase();
      if (l.indexOf(s) < 0) return;
      const f = document.createDocumentFragment(); let i = 0, j;
      while ((j = l.indexOf(s, i)) >= 0) {
        f.appendChild(document.createTextNode(v.slice(i, j)));
        const mk = document.createElement("mark"); mk.textContent = v.slice(j, j + s.length); f.appendChild(mk);
        i = j + s.length; n++;
      }
      f.appendChild(document.createTextNode(v.slice(i)));
      t.parentNode.replaceChild(f, t);
    });
    return n;
  }

  /* ---------------- bog'lanish grafi ---------------- */
  function graf(el, D, opt) {
    opt = opt || {};
    const turlar = Object.keys(D.turlar);
    const faol = new Set(turlar);
    let rejim = "manba", tanlangan = null, qidiruv = "";
    el.innerHTML = `<div class="mx-gbosh">
        <div class="mx-rejim" role="group" aria-label="Ko'rinish"><button type="button" data-r="manba" aria-pressed="true">Agent va manbalar</button><button type="button" data-r="konveyer" aria-pressed="false">Agentlar o'rtasida</button></div>
        <input type="search" class="mx-gq" placeholder="Agent yoki manba qidirish" aria-label="Grafda qidirish">
      </div>
      <div class="mx-turlar">${turlar.map(t => `<button type="button" class="mx-tchip" data-t="${t}" aria-pressed="true"><i style="background:${turRang(D, t)}"></i>${esc(D.turlar[t].nom)} <b>${D.manbalar.filter(m => m.tur === t).length}</b></button>`).join("")}</div>
      <div class="mx-gjoy"><div class="mx-gsvg"><svg role="img" aria-label="Agentlar va manbalar grafi"></svg></div><aside class="mx-gpanel" aria-live="polite"></aside></div>`;
    const svg = el.querySelector("svg"), panel = el.querySelector(".mx-gpanel"), quti = el.querySelector(".mx-gsvg");
    const manbaById = {}; D.manbalar.forEach(m => manbaById[m.id] = m);
    const yorliq = n => agentYorliq(D, n);

    function mos(matn) { return qidiruv && String(matn).toLowerCase().includes(qidiruv); }
    function chiz() {
      const W = Math.max(320, quti.clientWidth);
      svg.innerHTML = "";
      if (rejim === "manba") chizManba(W); else chizKonveyer(W);
    }
    function t(tag, at, matn) {
      const e = document.createElementNS(SVG, tag);
      for (const k in at) e.setAttribute(k, at[k]);
      if (matn != null) e.textContent = matn;
      return e;
    }
    function qisqa(s, px) { const n = Math.max(6, Math.floor(px / 6.6)); return s.length > n ? s.slice(0, n - 1) + "…" : s; }

    function chizManba(W) {
      const ag = D.agentlar, mn = D.manbalar.filter(m => faol.has(m.tur));
      const R = 24, top = 34, H = top + Math.max(ag.length, mn.length) * R + 16;
      const lw = Math.min(220, W * 0.36), rw = Math.min(240, W * 0.38), x1 = lw + 8, x2 = W - rw - 8;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("height", H); svg.setAttribute("width", W);
      const ya = {}, ym = {};
      const oa = top + (Math.max(ag.length, mn.length) - ag.length) * R / 2, om = top + (Math.max(ag.length, mn.length) - mn.length) * R / 2;
      ag.forEach((a, i) => ya[a.nom] = oa + i * R + R / 2);
      mn.forEach((m, i) => ym[m.id] = om + i * R + R / 2);
      svg.appendChild(t("text", {x: x1 - 14, y: 16, "text-anchor": "end", class: "mx-gs"}, "Mutaxassislar"));
      svg.appendChild(t("text", {x: x2 + 14, y: 16, class: "mx-gs"}, "Manbalar"));
      const fokusA = tanlangan && tanlangan.tip === "a" ? tanlangan.id : null, fokusM = tanlangan && tanlangan.tip === "m" ? tanlangan.id : null;
      const g = t("g", {});
      mn.forEach(m => m.agentlar.forEach(an => {
        if (ya[an] == null) return;
        const faolQ = (fokusA && an === fokusA) || (fokusM && m.id === fokusM);
        const xira = (fokusA || fokusM) && !faolQ;
        const y1 = ya[an], y2 = ym[m.id], mx = (x1 + x2) / 2;
        g.appendChild(t("path", {d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`, fill: "none", stroke: turRang(D, m.tur),
          "stroke-width": faolQ ? 2.4 : 1.1, "stroke-opacity": xira ? 0.06 : faolQ ? 0.95 : 0.32}));
      }));
      svg.appendChild(g);
      const qoshniA = new Set(), qoshniM = new Set();
      if (fokusA) mn.forEach(m => { if (m.agentlar.includes(fokusA)) qoshniM.add(m.id); });
      if (fokusM) (manbaById[fokusM] || {agentlar: []}).agentlar.forEach(a => qoshniA.add(a));
      ag.forEach(a => {
        const y = ya[a.nom], on = fokusA === a.nom, xira = (fokusA || fokusM) && !on && !qoshniA.has(a.nom);
        const gr = t("g", {class: "mx-gn" + (on ? " on" : "") + (mos(a.nom + " " + a.korinish + " " + a.ism) ? " mos" : ""), tabindex: 0, role: "button", "data-a": a.nom, opacity: xira ? 0.3 : 1});
        gr.appendChild(t("rect", {x: 0, y: y - R / 2 + 1, width: x1 + 6, height: R - 2, rx: 6, class: "mx-gfon"}));
        gr.appendChild(t("circle", {cx: x1, cy: y, r: 5, class: "mx-gnuq"}));
        gr.appendChild(t("text", {x: x1 - 12, y: y + 4, "text-anchor": "end"}, qisqa(`${a.bosqich} ${a.korinish}`, lw - 12)));
        gr.appendChild(t("title", {}, `${a.korinish} — ${a.ism}`));
        svg.appendChild(gr);
      });
      mn.forEach(m => {
        const y = ym[m.id], on = fokusM === m.id, xira = (fokusA || fokusM) && !on && !qoshniM.has(m.id);
        const gr = t("g", {class: "mx-gn" + (on ? " on" : "") + (mos(m.nom + " " + m.id) ? " mos" : ""), tabindex: 0, role: "button", "data-m": m.id, opacity: xira ? 0.3 : 1});
        gr.appendChild(t("rect", {x: x2 - 6, y: y - R / 2 + 1, width: W - x2 + 6, height: R - 2, rx: 6, class: "mx-gfon"}));
        gr.appendChild(t("circle", {cx: x2, cy: y, r: 3 + Math.min(6, m.agentlar.length / 2.2), fill: turRang(D, m.tur)}));
        gr.appendChild(t("text", {x: x2 + 14, y: y + 4}, qisqa(m.nom, rw - 16)));
        gr.appendChild(t("title", {}, `${m.nom}: ${m.agentlar.length} ta agent`));
        svg.appendChild(gr);
      });
    }

    function chizKonveyer(W) {
      const tartib = [];
      const qosh = n => { if (!tartib.includes(n)) tartib.push(n); };
      D.konveyer.forEach(k => k.agentlar.forEach(qosh));
      D.agentlar.forEach(a => qosh(a.nom));
      D.qirralar.forEach(q => { if (!tartib.includes(q.dan)) tartib.unshift(q.dan); });
      const R = 24, top = 34, H = top + tartib.length * R + 16;
      const lw = Math.min(250, W * 0.48), x = lw + 8, maxr = W - x - 12;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("height", H); svg.setAttribute("width", W);
      const y = {}; tartib.forEach((n, i) => y[n] = top + i * R + R / 2);
      svg.appendChild(t("text", {x: x - 14, y: 16, "text-anchor": "end", class: "mx-gs"}, "Bosqich tartibida"));
      svg.appendChild(t("text", {x: x + 14, y: 16, class: "mx-gs"}, "kim kimning natijasini o'qiydi"));
      const fokus = tanlangan && tanlangan.tip === "a" ? tanlangan.id : null;
      const qoshni = new Set();
      D.qirralar.forEach(q => {
        if (y[q.dan] == null || y[q.ga] == null) return;
        const on = fokus && (q.dan === fokus || q.ga === fokus);
        if (on) { qoshni.add(q.dan); qoshni.add(q.ga); }
        const y1 = y[q.dan], y2 = y[q.ga], dy = Math.abs(y2 - y1);
        const rx = Math.min(maxr, dy * 0.55 + 10);
        svg.appendChild(t("path", {d: `M${x},${y1} A${rx},${dy / 2} 0 0 ${y2 > y1 ? 1 : 0} ${x},${y2}`, fill: "none",
          stroke: on ? (q.dan === fokus ? "var(--mx-chiq, #c8371e)" : "var(--mx-kir, #2f6fb5)") : "currentColor",
          "stroke-width": on ? 2.2 : 1, "stroke-opacity": fokus ? (on ? 0.95 : 0.05) : 0.22, "marker-end": ""}));
      });
      tartib.forEach(n => {
        const a = agent(D, n), on = fokus === n, xira = fokus && !on && !qoshni.has(n);
        const gr = t("g", {class: "mx-gn" + (on ? " on" : "") + (mos(n + " " + yorliq(n)) ? " mos" : "") + (a ? "" : " q"), tabindex: 0, role: "button", "data-a": n, opacity: xira ? 0.3 : 1});
        gr.appendChild(t("rect", {x: 0, y: y[n] - R / 2 + 1, width: x + 6, height: R - 2, rx: 6, class: "mx-gfon"}));
        gr.appendChild(t("circle", {cx: x, cy: y[n], r: a ? 5 : 4, class: "mx-gnuq"}));
        gr.appendChild(t("text", {x: x - 12, y: y[n] + 4, "text-anchor": "end"}, qisqa((a ? a.bosqich + " " : "") + yorliq(n), lw - 12)));
        svg.appendChild(gr);
      });
    }

    function panelChiz() {
      if (!tanlangan) {
        panel.innerHTML = `<h3>Grafni o'qish</h3>` + (rejim === "manba"
          ? `<p>Chapda mutaxassislar bosqich tartibida, o'ngda ular promptida to'g'ridan-to'g'ri ko'rsatilgan bilim manbalari. Chiziq rangi manba turini bildiradi.</p>`
          : `<p>Har bir yoy: bir mutaxassis boshqasi yozgan natija faylini o'qiydi (promptdagi [I]/NN fayl havolalaridan). Mutaxassisni tanlang: ko'k yoy — u o'qiydigan natijalar, qizil — uning natijasini o'qiydiganlar.</p>`) + `<p class="mx-m">Agent yoki manbani bosing: bog'lanishlar ajralib chiqadi va shu yerda ro'yxati chiqadi.</p>` +
          `<dl class="mx-meta"><div><dt>Mutaxassis</dt><dd>${D.agentlar.length}</dd></div><div><dt>Manba guruhi</dt><dd>${D.manbalar.length}</dd></div><div><dt>Agent–manba bog'i</dt><dd>${D.manbalar.reduce((s, m) => s + m.agentlar.length, 0)}</dd></div><div><dt>Agentlar o'rtasida</dt><dd>${D.qirralar.length}</dd></div></dl>`;
        return;
      }
      if (tanlangan.tip === "a") {
        const n = tanlangan.id, a = agent(D, n);
        const ms = D.manbalar.filter(m => m.agentlar.includes(n));
        const kir = D.qirralar.filter(q => q.ga === n), chq = D.qirralar.filter(q => q.dan === n);
        panel.innerHTML = `<div class="mx-m">${a ? esc(a.bosqich) + "-bosqich" : "yordamchi bosqich"}</div><h3>${esc(yorliq(n))}</h3>` +
          (a ? `<p>${esc(a.ism)} · ${esc(a.vazifa || "")}</p><button type="button" class="mx-btn mx-btn-a" data-och="${esc(n)}">Mutaxassis sahifasi va prompt</button>` : `<p>${esc(((D.qoshimcha || {})[n] || {}).vazifa || "")}</p>`) +
          (ms.length ? `<h4>Manbalar (${ms.length})</h4><ul class="mx-lst">${ms.map(m => `<li><button type="button" data-m="${esc(m.id)}"><i style="background:${turRang(D, m.tur)}"></i>${esc(m.nom)}</button></li>`).join("")}</ul>` : "") +
          (kir.length ? `<h4>Kimning natijasini o'qiydi (${kir.length})</h4><div class="mx-chips">${kir.map(q => chip(D, q.dan)).join("")}</div>` : "") +
          (chq.length ? `<h4>Natijasini kim o'qiydi (${chq.length})</h4><div class="mx-chips">${chq.map(q => chip(D, q.ga)).join("")}</div>` : "");
      } else {
        const m = manbaById[tanlangan.id] || {};
        panel.innerHTML = `<div class="mx-m"><i class="mx-nuq" style="background:${turRang(D, m.tur)}"></i>${esc((D.turlar[m.tur] || {}).nom || "")}</div><h3><code>${esc(m.nom)}</code></h3>` +
          (m.tavsif ? `<p>${esc(m.tavsif)}</p>` : "") +
          `<dl class="mx-meta"><div><dt>Holati</dt><dd>${m.mavjud ? "bazada bor" : "bazada topilmadi"}</dd></div><div><dt>Turi</dt><dd>${m.turi === "fayl" ? "fayl" : "papka"}</dd></div>${m.fayllar_soni != null ? `<div><dt>Fayllar</dt><dd>${m.fayllar_soni}</dd></div>` : ""}${m.banklar ? Object.entries(m.banklar).map(([b, s]) => `<div><dt>${esc(b)}</dt><dd>${s}</dd></div>`).join("") : ""}</dl>` +
          `<h4>Ishlatadigan mutaxassislar (${(m.agentlar || []).length})</h4><div class="mx-chips">${(m.agentlar || []).map(n => chip(D, n)).join("")}</div>`;
      }
      panel.querySelectorAll("[data-och]").forEach(b => b.onclick = () => opt.ochish && opt.ochish(b.dataset.och));
      panel.querySelectorAll("button[data-m]").forEach(b => b.onclick = () => tanla(b.dataset.m));
      panel.querySelectorAll("button[data-agent]").forEach(b => b.onclick = () => tanla(b.dataset.agent));
    }

    function tanla(id) {
      if (!id) { tanlangan = null; }
      else if (manbaById[id]) { tanlangan = {tip: "m", id}; if (rejim !== "manba") rejimQoy("manba", true); if (!faol.has(manbaById[id].tur)) { faol.add(manbaById[id].tur); chiplar(); } }
      else tanlangan = {tip: "a", id};
      chiz(); panelChiz();
      if (id && innerWidth < 1000) panel.scrollIntoView({block: "nearest"});
    }
    function rejimQoy(r, jim) {
      rejim = r;
      el.querySelectorAll(".mx-rejim button").forEach(b => b.setAttribute("aria-pressed", b.dataset.r === r));
      el.querySelector(".mx-turlar").hidden = r !== "manba";
      if (tanlangan && tanlangan.tip === "m" && r !== "manba") tanlangan = null;
      if (!jim) { chiz(); panelChiz(); }
    }
    function chiplar() { el.querySelectorAll(".mx-tchip").forEach(c => c.setAttribute("aria-pressed", faol.has(c.dataset.t))); }

    svg.addEventListener("click", e => {
      const g = e.target.closest(".mx-gn");
      if (!g) { tanla(null); return; }
      const id = g.dataset.a || g.dataset.m;
      tanla(tanlangan && tanlangan.id === id ? null : id);
    });
    svg.addEventListener("keydown", e => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const g = e.target.closest(".mx-gn"); if (!g) return;
      e.preventDefault(); tanla(g.dataset.a || g.dataset.m);
    });
    el.querySelector(".mx-rejim").addEventListener("click", e => { const b = e.target.closest("button"); if (b) rejimQoy(b.dataset.r); });
    el.querySelector(".mx-turlar").addEventListener("click", e => {
      const c = e.target.closest(".mx-tchip"); if (!c) return;
      const k = c.dataset.t;
      if (faol.has(k) && faol.size === turlar.length) { faol.clear(); faol.add(k); }
      else if (faol.has(k)) { faol.delete(k); if (!faol.size) turlar.forEach(x => faol.add(x)); }
      else faol.add(k);
      chiplar(); chiz();
    });
    el.querySelector(".mx-gq").addEventListener("input", e => {
      qidiruv = e.target.value.trim().toLowerCase(); chiz();
      const birinchi = svg.querySelector(".mx-gn.mos");
      if (birinchi && qidiruv) birinchi.scrollIntoView({block: "nearest"});
    });
    const ro = new ResizeObserver(() => chiz());
    ro.observe(quti);
    chiz(); panelChiz();
    return {tanla, chiz};
  }

  window.Mutaxassis = {md, sahifa, graf, bloklar, esc};
})();
