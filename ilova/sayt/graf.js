/* Manbalar grafi chizgichi: tashqi kutubxonasiz, canvas + oddiy kuch-maketi (force layout).
   Ishlatish:
     const g = GrafChizgich(canvas, {turlar, tanlanganda(tugun), boshTanlov()});
     g.yukla({tugunlar, qirralar});        // qirralar: [[from, to, og'irlik], ...]
     g.filtr({turlar: Set, holat: "", qidiruv: ""});
     g.moslash(); g.tanla(id); g.png().then(blob => ...);
*/
(function () {
  const HOLAT_RANG = {
    "NOTO'G'RI": "#c62828", "TOPILMADI": "#e65100", "MAZMUNI MOS EMAS": "#e65100",
    "MANBA BAZADA YO'Q": "#8d6e63", "ESKIRGAN": "#8d6e63", "TEKSHIRILMADI": "#9e9e9e",
    "QISMAN": "#f9a825", "TASDIQLANDI (QISMAN)": "#f9a825", "TASDIQLANDI": "#2e7d32"
  };
  function holatRangi(h) {
    if (!h) return null;
    if (HOLAT_RANG[h]) return HOLAT_RANG[h];
    for (const k in HOLAT_RANG) if (h.indexOf(k) === 0) return HOLAT_RANG[k];
    return null;
  }

  function GrafChizgich(canvas, opt) {
    opt = opt || {};
    const ctx = canvas.getContext("2d");
    const turlar = opt.turlar || {};
    let T = [], Q = [], byId = {}, qoshni = {};
    let sc = 1, ox = 0, oy = 0, dpr = window.devicePixelRatio || 1;
    let tanlangan = null, ustida = null, korinadi = () => true, mos = null;
    let dark = false;

    function rang(t) { return (turlar[t.tur] || {}).rang || "#607d8b"; }
    function radius(t) {
      if (t.tur === "hujjat") return t.katta ? 12 + Math.min(10, Math.sqrt(t.d || 1) * 1.5) : 20;
      if (t.tur === "band") return 6;
      return 5 + Math.min(11, Math.sqrt(t.d || 1) * 2);
    }

    function yukla(g) {
      T = g.tugunlar.map(t => Object.assign({}, t));
      byId = {}; qoshni = {};
      T.forEach(t => { byId[t.id] = t; t.d = 0; qoshni[t.id] = new Set(); });
      Q = (g.qirralar || []).filter(q => byId[q[0]] && byId[q[1]]).map(q => ({ a: byId[q[0]], b: byId[q[1]], w: q[2] || 1 }));
      Q.forEach(q => { q.a.d++; q.b.d++; qoshni[q.a.id].add(q.b.id); qoshni[q.b.id].add(q.a.id); });
      T.forEach(t => t.r = radius(t));
      maket();
      tanlangan = null; ustida = null;
      moslash();
    }

    function maket() {
      const markaz = T.filter(t => t.tur === "hujjat");
      const bandlar = T.filter(t => t.tur === "band").sort((a, b) => a.yorliq.localeCompare(b.yorliq, undefined, { numeric: true }));
      const turTartib = Object.keys(turlar).filter(k => k !== "hujjat" && k !== "band");
      const manbalar = T.filter(t => t.tur !== "hujjat" && t.tur !== "band");
      const tc = {}; manbalar.forEach(t => tc[t.tur] = (tc[t.tur] || 0) + 1);
      const jami = manbalar.length || 1;
      let bosh = 0; const sektor = {};
      turTartib.forEach(k => { const w = (tc[k] || 0) / jami * Math.PI * 2; sektor[k] = [bosh, w]; bosh += w; });
      const rnd = mulberry(7);
      if (markaz.length === 1) { markaz[0].x = 0; markaz[0].y = 0; markaz[0].qotgan = true; }
      else markaz.forEach((t, i) => { const a = i / markaz.length * Math.PI * 2; t.x = Math.cos(a) * 160; t.y = Math.sin(a) * 160; });
      bandlar.forEach((t, i) => { const a = i / Math.max(1, bandlar.length) * Math.PI * 2; t.x = Math.cos(a) * 170; t.y = Math.sin(a) * 170; });
      const ichki = {};
      manbalar.forEach(t => {
        const s = sektor[t.tur] || [0, Math.PI * 2]; ichki[t.tur] = (ichki[t.tur] || 0) + 1;
        const a = s[0] + (ichki[t.tur] - 0.5) / (tc[t.tur] || 1) * s[1];
        const r = (markaz.length > 1 ? 420 : 360) + rnd() * 90;
        t.x = Math.cos(a) * r; t.y = Math.sin(a) * r;
      });
      T.forEach(t => { t.vx = 0; t.vy = 0; });
      const n = T.length, iter = n > 600 ? 160 : 320;
      for (let k = 0; k < iter; k++) qadam(1 - k / iter);
    }

    function qadam(alfa) {
      const n = T.length;
      for (let i = 0; i < n; i++) {
        const a = T[i];
        for (let j = i + 1; j < n; j++) {
          const b = T[j];
          let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy + 0.01;
          if (d2 > 250000) continue;
          const f = 900 / d2, d = Math.sqrt(d2);
          dx /= d; dy /= d;
          a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
        }
      }
      Q.forEach(q => {
        const L = (q.a.tur === "hujjat" || q.b.tur === "hujjat") ? (q.a.tur === "band" || q.b.tur === "band" ? 150 : 260) : 85;
        let dx = q.b.x - q.a.x, dy = q.b.y - q.a.y; const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const f = (d - L) * 0.035; dx /= d; dy /= d;
        q.a.vx += dx * f; q.a.vy += dy * f; q.b.vx -= dx * f; q.b.vy -= dy * f;
      });
      T.forEach(t => {
        t.vx -= t.x * 0.004; t.vy -= t.y * 0.004;
        if (t.qotgan) { t.vx = t.vy = 0; return; }
        const v = Math.sqrt(t.vx * t.vx + t.vy * t.vy), m = 18 * alfa + 0.5;
        if (v > m) { t.vx *= m / v; t.vy *= m / v; }
        t.x += t.vx; t.y += t.vy; t.vx *= 0.5; t.vy *= 0.5;
      });
    }

    function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

    function olcham() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      }
    }

    function moslash() {
      olcham();
      const vis = T.filter(korinadi);
      if (!vis.length) { sc = 1; ox = canvas.clientWidth / 2; oy = canvas.clientHeight / 2; chiz(); return; }
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      vis.forEach(t => { x0 = Math.min(x0, t.x); y0 = Math.min(y0, t.y); x1 = Math.max(x1, t.x); y1 = Math.max(y1, t.y); });
      const w = canvas.clientWidth, h = canvas.clientHeight, pad = 60;
      sc = Math.min((w - pad * 2) / Math.max(1, x1 - x0), (h - pad * 2) / Math.max(1, y1 - y0), 2.2);
      sc = Math.max(sc, 0.15);
      ox = w / 2 - (x0 + x1) / 2 * sc; oy = h / 2 - (y0 + y1) / 2 * sc;
      chiz();
    }

    function chiz(fon) {
      olcham();
      dark = matchMedia && matchMedia("(prefers-color-scheme: dark)").matches && document.documentElement.dataset.theme !== "light"
        || document.documentElement.dataset.theme === "dark";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      if (fon) { ctx.fillStyle = fon; ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight); }
      ctx.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * ox, dpr * oy);
      const fokus = tanlangan || ustida;
      const yaqin = fokus ? qoshni[fokus.id] : null;
      // qirralar
      Q.forEach(q => {
        if (!korinadi(q.a) || !korinadi(q.b)) return;
        const faol = fokus && (q.a === fokus || q.b === fokus);
        ctx.strokeStyle = faol ? (dark ? "rgba(140,220,230,.95)" : "rgba(13,118,128,.9)") : (dark ? "rgba(200,210,220,.16)" : "rgba(40,60,80,.14)");
        ctx.lineWidth = (faol ? 2 : 1) / sc * Math.min(1.6, Math.max(0.8, sc));
        if (fokus && !faol) ctx.strokeStyle = dark ? "rgba(200,210,220,.06)" : "rgba(40,60,80,.06)";
        ctx.beginPath(); ctx.moveTo(q.a.x, q.a.y); ctx.lineTo(q.b.x, q.b.y); ctx.stroke();
      });
      // tugunlar
      const yorliqlar = [];
      T.forEach(t => {
        if (!korinadi(t)) return;
        const xira = (fokus && t !== fokus && !(yaqin && yaqin.has(t.id))) || (mos && !mos.has(t.id));
        ctx.globalAlpha = xira ? 0.18 : 1;
        ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
        ctx.fillStyle = rang(t); ctx.fill();
        const hr = holatRangi(t.holat);
        if (hr && t.tur !== "hujjat" && t.tur !== "band") {
          ctx.lineWidth = 3 / Math.max(sc, 0.6); ctx.strokeStyle = hr; ctx.stroke();
        } else { ctx.lineWidth = 1.2 / Math.max(sc, 0.6); ctx.strokeStyle = dark ? "#0b1a22" : "#fff"; ctx.stroke(); }
        if (t === tanlangan) { ctx.beginPath(); ctx.arc(t.x, t.y, t.r + 5 / sc, 0, Math.PI * 2); ctx.lineWidth = 2.5 / sc; ctx.strokeStyle = dark ? "#9fe3ea" : "#0d7680"; ctx.stroke(); }
        if (mos && mos.has(t.id)) { ctx.beginPath(); ctx.arc(t.x, t.y, t.r + 4 / sc, 0, Math.PI * 2); ctx.lineWidth = 2 / sc; ctx.strokeStyle = "#b8961e"; ctx.stroke(); }
        ctx.globalAlpha = 1;
        const korsat = t.tur === "hujjat" || t === fokus || (yaqin && yaqin.has(t.id)) || (mos && mos.has(t.id)) ||
          (t.tur !== "band" && sc > 0.55) || (t.tur === "band" && sc > 1.25);
        if (korsat && !xira) yorliqlar.push(t);
      });
      ctx.textBaseline = "middle";
      yorliqlar.forEach(t => {
        const fs = (t.tur === "hujjat" ? 14 : t.tur === "band" ? 11 : 12) / Math.max(sc, 0.5) * Math.min(1, Math.max(sc, 0.5));
        ctx.font = (t.tur === "hujjat" ? "700 " : "500 ") + fs + "px system-ui, -apple-system, Segoe UI, sans-serif";
        let s = t.yorliq || ""; if (s.length > 46) s = s.slice(0, 44) + "…";
        const x = t.x + t.r + 4 / sc, y = t.y;
        ctx.lineWidth = 3.5 / sc; ctx.strokeStyle = dark ? "rgba(11,26,34,.9)" : "rgba(255,255,255,.92)";
        ctx.strokeText(s, x, y);
        ctx.fillStyle = dark ? "#e3edf2" : "#13242e"; ctx.fillText(s, x, y);
      });
    }

    function nuqta(ev) {
      const r = canvas.getBoundingClientRect();
      return { x: ev.clientX - r.left, y: ev.clientY - r.top };
    }
    function topTugun(p) {
      const gx = (p.x - ox) / sc, gy = (p.y - oy) / sc;
      let eng = null, ed = Infinity;
      for (const t of T) {
        if (!korinadi(t)) continue;
        const d = Math.hypot(t.x - gx, t.y - gy);
        if (d < t.r + 6 / sc && d < ed) { eng = t; ed = d; }
      }
      return eng;
    }

    let surish = null;
    canvas.addEventListener("pointerdown", ev => {
      const p = nuqta(ev), t = topTugun(p);
      surish = { p, t, ox, oy, harakat: false, tx: t ? t.x : 0, ty: t ? t.y : 0 };
      canvas.setPointerCapture(ev.pointerId);
    });
    canvas.addEventListener("pointermove", ev => {
      const p = nuqta(ev);
      if (surish) {
        const dx = p.x - surish.p.x, dy = p.y - surish.p.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) surish.harakat = true;
        if (!surish.harakat) return;
        if (surish.t) { surish.t.x = surish.tx + dx / sc; surish.t.y = surish.ty + dy / sc; }
        else { ox = surish.ox + dx; oy = surish.oy + dy; }
        chiz(); return;
      }
      const t = topTugun(p);
      if (t !== ustida) { ustida = t; canvas.style.cursor = t ? "pointer" : "grab"; chiz(); if (opt.ustida) opt.ustida(t); }
    });
    canvas.addEventListener("pointerup", ev => {
      if (surish && !surish.harakat) {
        tanlangan = surish.t || null; chiz();
        if (opt.tanlanganda) opt.tanlanganda(tanlangan);
      }
      surish = null;
    });
    canvas.addEventListener("pointerleave", () => { if (!surish && ustida) { ustida = null; chiz(); } });
    canvas.addEventListener("wheel", ev => {
      ev.preventDefault();
      kattalash(Math.exp(-ev.deltaY * 0.0015), nuqta(ev));
    }, { passive: false });

    function kattalash(k, p) {
      p = p || { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
      const ns = Math.min(6, Math.max(0.08, sc * k));
      ox = p.x - (p.x - ox) * ns / sc; oy = p.y - (p.y - oy) * ns / sc; sc = ns; chiz();
    }

    function filtr(f) {
      const tl = f.turlar, h = f.holat || "", q = (f.qidiruv || "").trim().toLowerCase();
      korinadi = t => {
        if (t.tur === "hujjat") return true;
        if (tl && !tl.has(t.tur)) return false;
        if (h && t.tur !== "band") {
          if (h === "muammoli") { if (!/NOTO|TOPILMADI|MOS EMAS|BAZADA/.test(t.holat || "")) return false; }
          else if ((t.holat || "").indexOf(h) !== 0) return false;
        }
        if (h && t.tur === "band") return [...qoshni[t.id]].some(id => { const x = byId[id]; return x.tur !== "band" && x.tur !== "hujjat" && korinadi(x); });
        return true;
      };
      mos = q ? new Set(T.filter(t => (t.yorliq || "").toLowerCase().indexOf(q) >= 0 || (t.guruh || "").toLowerCase().indexOf(q) >= 0).map(t => t.id)) : null;
      chiz();
      return mos ? mos.size : null;
    }

    function tanla(id) {
      tanlangan = byId[id] || null;
      if (tanlangan) {
        olcham();
        ox = canvas.clientWidth / 2 - tanlangan.x * sc; oy = canvas.clientHeight / 2 - tanlangan.y * sc;
      }
      chiz();
      if (opt.tanlanganda) opt.tanlanganda(tanlangan);
    }

    function png() {
      chiz(dark ? "#0b1a22" : "#ffffff");
      return new Promise(res => canvas.toBlob(b => { chiz(); res(b); }, "image/png"));
    }

    const ro = new ResizeObserver(() => chiz());
    ro.observe(canvas);

    return {
      yukla, filtr, moslash, tanla, png, chiz, kattalash,
      qoshnilar: id => [...(qoshni[id] || [])].map(x => byId[x]),
      tugun: id => byId[id],
      tugunlar: () => T
    };
  }

  window.GrafChizgich = GrafChizgich;
  window.holatRangi = holatRangi;
})();
