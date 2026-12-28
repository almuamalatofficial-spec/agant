// «Jonli ish» hujjat matni paneli sinovi (shaxsiy panel va ochiq sayt).
//   node ilova/sinov/jonli_hujjat_sinov.js
// Sinov saytlarning vaqtinchalik nusxasini oladi (ilova/sayt va ilova/ochiq o'zgarmaydi), o'zi http server
// ishga tushiradi va jonli.json ni ?jonli_s=2 bilan har 2 soniyada qayta o'qitadi. Jonli yangilanish
// nusxadagi jonli.json va jonli_hujjat/<id>.json fayllarini almashtirib tekshiriladi.
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const ILOVA = path.join(__dirname, '..');
const SH = n => path.join(__dirname, `jonli_hujjat_${n}.png`);

function nusxa(dan, ga) {
  fs.mkdirSync(ga, { recursive: true });
  for (const n of fs.readdirSync(dan)) {
    if (n === 'fayllar' || n === 'graflar' || n === 'md') continue;
    const a = path.join(dan, n), b = path.join(ga, n);
    if (fs.statSync(a).isDirectory()) nusxa(a, b); else fs.copyFileSync(a, b);
  }
}
const oqi = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const yoz = (f, d) => { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(d)); fs.renameSync(t, f); };

// sinov uchun qulay ish: bog'langan topilmalar, TAHRIR (o'chirildi/kiritildi) va topilmasiz band bor
function ishTanla(dir) {
  const j = oqi(path.join(dir, 'jonli.json'));
  let eng = null;
  for (const i of j.ishlar) {
    if (!i.matn) continue;
    const f = path.join(dir, 'jonli_hujjat', i.id + '.json');
    if (!fs.existsSync(f)) continue;
    const h = oqi(f);
    const bog = new Set(h.topilmalar.flatMap(t => t.bandlar || []));
    const tahrir = h.topilmalar.find(t => t.turi === 'TAHRIR' && t.ochir && t.kirit && (t.bandlar || []).length);
    const bosh = h.bandlar.find(b => !bog.has(b.id) && b.r);
    if (!tahrir || !bosh || bog.size < 10) continue;
    const ball = bog.size;
    if (!eng || ball > eng.ball) eng = { ball, id: i.id, h, tahrir, bosh };
  }
  return eng;
}

function server(dir, port) {
  const p = spawn('python3', ['-m', 'http.server', String(port), '-b', '127.0.0.1', '-d', dir], { stdio: 'ignore' });
  return p;
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jonli-sinov-'));
  const S = path.join(tmp, 'sayt'), O = path.join(tmp, 'ochiq');
  nusxa(path.join(ILOVA, 'sayt'), S);
  nusxa(path.join(ILOVA, 'ochiq'), O);
  const srv = [server(S, 8811), server(O, 8812)];
  await new Promise(r => setTimeout(r, 900));
  const b = await chromium.launch();
  const xato = [];
  const tekshir = (shart, matn) => { console.log((shart ? 'OK   ' : 'XATO ') + matn); if (!shart) xato.push('tekshiruv: ' + matn); };
  const sahifa = async vp => {
    const p = await b.newPage({ viewport: vp, deviceScaleFactor: 1 });
    p.on('pageerror', e => xato.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/favicon|fonts\.g/.test(m.text())) xato.push(m.text()); });
    return p;
  };

  async function sinov(nom, dir, url, ishSel) {
    const t = ishTanla(dir);
    tekshir(!!t, `${nom}: sinov uchun ish topildi${t ? ' (' + t.id + ')' : ''}`);
    if (!t) return;
    let p = await sahifa({ width: 1280, height: 900 });
    await p.goto(url); await p.waitForTimeout(1200);
    // 1) ish tanlash
    await p.click(`${ishSel}[data-id="${t.id}"]`); await p.waitForTimeout(900);
    tekshir(await p.getAttribute(`${ishSel}[data-id="${t.id}"]`, 'aria-selected') === 'true', `${nom}: ish tanlandi`);
    const nBand = await p.locator('.jh-b').count();
    tekshir(nBand === t.h.bandlar.length, `${nom}: hujjat bandlari chiqdi (${nBand})`);
    const nBor = await p.locator('.jh-b.bor').count();
    tekshir(nBor > 5, `${nom}: rangli bandlar bor (${nBor})`);
    // 2) band bosish — TAHRIR li band
    const bid = t.tahrir.bandlar[0];
    await p.locator(`.jh-b[data-b="${bid}"]`).scrollIntoViewIfNeeded();
    await p.click(`.jh-b[data-b="${bid}"]`); await p.waitForTimeout(250);
    tekshir(await p.getAttribute(`.jh-b[data-b="${bid}"]`, 'aria-pressed') === 'true', `${nom}: band tanlandi`);
    const nT = await p.locator('.jh-tafsil .jh-t').count();
    tekshir(nT >= 1, `${nom}: band topilmalari chiqdi (${nT})`);
    tekshir(await p.locator(`.jh-tafsil .jh-t[data-t="${t.tahrir.id}"] del`).count() === 1 &&
      await p.locator(`.jh-tafsil .jh-t[data-t="${t.tahrir.id}"] ins`).count() === 1, `${nom}: TAHRIR o'chirildi (chizilgan) va kiritildi (yashil)`);
    const ism = await p.textContent(`.jh-tafsil .jh-t[data-t="${t.tahrir.id}"] .jh-tb b`);
    tekshir(!!ism && ism === (t.tahrir.ism || t.tahrir.agent), `${nom}: agent nomi ko'rsatildi (${ism})`);
    const rang = await p.evaluate(s => getComputedStyle(document.querySelector(s)).borderLeftColor, `.jh-b[data-b="${bid}"]`);
    tekshir(rang !== 'rgba(0, 0, 0, 0)', `${nom}: band rangi daraja bo'yicha (${rang})`);
    await p.screenshot({ path: SH(nom + '_desk') });
    // 3) filtrlar
    const jami = t.h.topilmalar.length;
    const son = async () => +(await p.textContent('.jh-son')).split('/')[0].trim();
    tekshir(await son() === jami, `${nom}: dastlab barcha topilmalar (${jami})`);
    const darlar = [...new Set(t.h.topilmalar.map(x => x.daraja).filter(Boolean))];
    const d0 = darlar[0];
    await p.click(`.jh-chip[data-fd="${d0}"]`); await p.waitForTimeout(150);
    const kut1 = t.h.topilmalar.filter(x => x.daraja !== d0).length;
    tekshir(await son() === kut1, `${nom}: daraja filtri (${d0} o'chirildi: ${kut1})`);
    await p.click(`.jh-chip[data-fd="${d0}"]`); await p.waitForTimeout(150);
    await p.click('.jh-chip[data-ft="IZOH"]'); await p.waitForTimeout(150);
    const kut2 = t.h.topilmalar.filter(x => x.turi !== 'IZOH').length;
    tekshir(await son() === kut2, `${nom}: turi filtri (IZOH o'chirildi: ${kut2})`);
    await p.click('.jh-chip[data-ft="IZOH"]'); await p.waitForTimeout(150);
    await p.selectOption('.jh-filtr select', t.tahrir.agent); await p.waitForTimeout(200);
    const kut3 = t.h.topilmalar.filter(x => x.agent === t.tahrir.agent).length;
    tekshir(await son() === kut3, `${nom}: mutaxassis filtri (${kut3})`);
    const ismlar = await p.$$eval('.jh-tafsil .jh-t .jh-tb b, .jh-umumiy .jh-t .jh-tb b', a => [...new Set(a.map(x => x.textContent))]);
    tekshir(ismlar.every(x => x === ism), `${nom}: filtrdan keyin faqat shu mutaxassis topilmalari`);
    await p.selectOption('.jh-filtr select', ''); await p.waitForTimeout(200);
    // 4) jonli yangilanish: jonli.json va jonli_hujjat/<id>.json almashtiriladi
    const fh = path.join(dir, 'jonli_hujjat', t.id + '.json');
    const h2 = oqi(fh);
    const yangiId = 'SINOV#1';
    h2.topilmalar.unshift({ id: yangiId, agent: t.tahrir.agent, ism: t.tahrir.ism, fayl: 'sinov.md', daraja: 'KRITIK', turi: 'IZOH',
      joy: t.bosh.r, muammo: 'Sinov topilmasi: jonli yangilanish.', bandlar: [t.bosh.id], bosqich: t.tahrir.bosqich });
    h2.v = 'sinov2';
    yoz(fh, h2);
    const fj = path.join(dir, 'jonli.json');
    const j2 = oqi(fj);
    const ish2 = j2.ishlar.find(i => i.id === t.id);
    ish2.matn.v = 'sinov2';
    const k2 = ish2.bosqichlar.flatMap(s => s.kartalar).find(k => k.holat === 'tugadi');
    if (k2) { k2.holat = 'ishlayapti'; k2.boshlandi = new Date().toISOString(); ish2.ishlayapti = (ish2.ishlayapti || 0) + 1; }
    j2.yaratilgan = 'sinov';
    const bosilgan = await p.getAttribute(`.jh-b[data-b="${bid}"]`, 'aria-pressed');
    tekshir(await p.locator(`.jh-b[data-b="${t.bosh.id}"].bor`).count() === 0, `${nom}: yangilanishdan oldin ${t.bosh.r}-band rangsiz`);
    yoz(fj, j2);
    await p.waitForSelector(`.jh-b[data-b="${t.bosh.id}"].bor`, { timeout: 7000 }).catch(() => {});
    tekshir(await p.locator(`.jh-b[data-b="${t.bosh.id}"].bor.yangi`).count() === 1, `${nom}: yangi topilma 2 soniyalik oraliqda paydo bo'ldi va band bo'yaldi`);
    tekshir((await p.textContent('.jh-son')).includes('1 ta yangi'), `${nom}: «1 ta yangi» belgisi`);
    tekshir(await p.getAttribute(`${ishSel}[data-id="${t.id}"]`, 'aria-selected') === 'true', `${nom}: tanlangan ish saqlandi`);
    tekshir(await p.getAttribute(`.jh-b[data-b="${bid}"]`, 'aria-pressed') === bosilgan, `${nom}: tanlangan band saqlandi`);
    if (k2) tekshir(await p.locator(`.jk.ishlayapti[data-a="${k2.agent}"], .jk.ishlayapti[data-agent="${k2.agent}"]`).count() >= 1, `${nom}: konveyerda «ishlayapti» holati yangilandi`);
    // o'zgarmagan jonli.json — qayta chizilmaydi (DOM elementi o'sha)
    await p.evaluate(() => { window.__belgi = document.querySelector('.jh-matn'); });
    await p.waitForTimeout(4500);
    tekshir(await p.evaluate(() => window.__belgi === document.querySelector('.jh-matn')), `${nom}: o'zgarmagan jonli.json da qayta chizilmadi`);
    await p.screenshot({ path: SH(nom + '_yangi_desk') });
    await p.close();
    // 5) mobil: tafsil band ostida, gorizontal siljish yo'q
    p = await sahifa({ width: 390, height: 844 });
    await p.goto(url); await p.waitForTimeout(1200);
    await p.click(`${ishSel}[data-id="${t.id}"]`); await p.waitForTimeout(900);
    await p.locator(`.jh-b[data-b="${bid}"]`).scrollIntoViewIfNeeded();
    await p.click(`.jh-b[data-b="${bid}"]`); await p.waitForTimeout(300);
    tekshir(await p.evaluate(s => { const e = document.querySelector(s); return !!e && !!e.nextElementSibling && e.nextElementSibling.classList.contains('jh-tafsil'); }, `.jh-b[data-b="${bid}"]`),
      `${nom} mobil: topilmalar bosilgan band ostida`);
    const w = await p.evaluate(() => document.documentElement.scrollWidth);
    tekshir(w <= 390, `${nom} mobil: gorizontal siljish yo'q (${w})`);
    await p.screenshot({ path: SH(nom + '_mobil') });
    if (nom === 'ochiq') {
      const matn = await p.evaluate(() => document.body.innerText);
      tekshir(!/BRB|Biznesni rivojlantirish|shariat/i.test(matn), 'ochiq: sahifada bank nomi va «shariat» yo\'q');
    }
    await p.close();
  }

  try {
    await sinov('shaxsiy', S, 'http://127.0.0.1:8811/?jonli_s=2#jonli', '.jl-ish');
    await sinov('ochiq', O, 'http://127.0.0.1:8812/?jonli_s=2#jonli', '.j-ish');
  } catch (e) { xato.push('istisno: ' + e.message); }
  await b.close();
  srv.forEach(s => s.kill());
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(xato.length ? 'XATOLAR:\n' + xato.join('\n') : 'Konsol xatosi yo\'q, barcha tekshiruvlar o\'tdi');
  process.exit(xato.length ? 1 : 0);
})();
