// «Fayllar» bo'limi sinovi (claude.use mock: db, user, mcp/Google Drive, downloads).
//   python3 -m http.server 8798 -b 127.0.0.1 -d ilova/ochiq &  python3 -m http.server 8797 -b 127.0.0.1 -d ilova/sayt &
//   node ilova/sinov/fayllar_sinov.js
const path = require('path');
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const SH = n => path.join(__dirname, `fayllar_${n}.png`);

function mock(opt) {
  const store = {}; window.__store = store; window.__drive = []; window.__saved = [];
  const colDocs = p => Object.keys(store).filter(k => k.startsWith(p + '/') && k.split('/').length === p.split('/').length + 1)
    .map(k => ({ id: k.split('/').pop(), exists: true, data: () => JSON.parse(JSON.stringify(store[k])), metadata: { fromCache: false } }));
  const query = (p, ord, lim) => ({
    orderBy: (f, d) => query(p, [f, d], lim), limit: n => query(p, ord, n),
    get: async () => { let docs = colDocs(p); if (ord) docs.sort((a, b) => (a.data()[ord[0]] > b.data()[ord[0]] ? 1 : -1) * (ord[1] === 'desc' ? -1 : 1)); return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } }; },
    onSnapshot: next => { setTimeout(() => next({ docs: colDocs(p), metadata: { fromCache: false } }), 30); return () => {}; },
    add: async d => { const id = 'x' + Math.random().toString(36).slice(2, 9); store[p + '/' + id] = d; return { id }; },
    doc: id => doc(p + '/' + id),
  });
  const doc = p => ({ get: async () => ({ exists: p in store, data: () => store[p] }), set: async d => { store[p] = JSON.parse(JSON.stringify(d)); }, delete: async () => { delete store[p]; } });
  const db = { collection: p => query(p), doc };
  const mcp = {
    describeTool: async (s, t) => ({ name: t, inputSchema: { properties: { title: {}, parentId: {}, textContent: {}, contentMimeType: {}, mimeType: { deprecated: true }, disableConversionToGoogleType: {} } } }),
    callTool: async (s, t, a) => {
      window.__drive.push([s, t, a]);
      if (opt.driveXato) { const e = new Error('ulanmagan'); e.code = 'server_not_connected'; throw e; }
      if (t === 'search_files') return { payload: { files: [] } };
      if (t === 'create_file') return { payload: { id: 'id' + window.__drive.length, title: a.title, viewUrl: 'https://drive.google.com/file/d/id' + window.__drive.length + '/view' } };
      throw new Error('?');
    },
  };
  const user = { isOwner: async () => !!opt.owner };
  const downloads = opt.owner ? { save: async r => { window.__saved.push(r); return { status: 'saved' }; } } : null;
  window.claude = { use: async n => ({ db, user, mcp: opt.owner ? mcp : null, downloads, comments: null }[n] ?? null) };
}

(async () => {
  const b = await chromium.launch();
  const xato = [];
  const tekshir = (s, m) => { console.log((s ? 'OK   ' : 'XATO ') + m); if (!s) xato.push('tekshiruv: ' + m); };
  const sahifa = async (vp, opt) => {
    const p = await b.newPage({ viewport: vp, deviceScaleFactor: 1 });
    p.on('pageerror', e => xato.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/cdnjs|ERR_|Failed to load resource/.test(m.text())) xato.push(m.text()); });
    if (opt) await p.addInitScript(mock, opt);
    return p;
  };

  // OCHIQ sayt — egasi
  let p = await sahifa({ width: 1360, height: 900 }, { owner: true });
  await p.goto('http://127.0.0.1:8798/#fayllar'); await p.waitForTimeout(900);
  tekshir(await p.locator('.fy-f').count() === 31, 'ochiq: 31 ta fayl daraxtda');
  await p.fill('#fy-q', 'terminolog'); await p.waitForTimeout(100);
  tekshir(await p.locator('.fy-f').count() === 1, 'ochiq: qidiruv');
  await p.click('.fy-f'); await p.waitForTimeout(800);
  const asl = await p.inputValue('#fy-matn');
  tekshir(asl.length > 1000, 'ochiq: fayl lazy yuklandi');
  await p.fill('#fy-matn', asl.replace('\n', '\nSINOV: saytdan qo\'shilgan qator.\n'));
  await p.click('[data-fyr="farq"]'); await p.waitForTimeout(200);
  tekshir(await p.locator('#fy-farq .fq.p').count() === 1, 'ochiq: farq ko\'rsatildi');
  await p.click('[data-fyr="ikkala"]'); await p.waitForTimeout(1500);
  await p.screenshot({ path: SH('ochiq_muharrir_desk') });
  await p.click('#fy-saqla'); await p.waitForTimeout(200);
  tekshir((await p.textContent('#fy-tasdiq')).includes('bank nomi va shaxsiy ma\'lumot yozmang'), 'ochiq: saqlashdan oldin ogohlantirish va farq');
  await p.screenshot({ path: SH('ochiq_tasdiq_desk') });
  await p.click('.fy-ha'); await p.waitForTimeout(500);
  const dr = await p.evaluate(() => window.__drive);
  const cf = dr.filter(x => x[1] === 'create_file');
  tekshir(dr[0][1] === 'search_files' && cf.length === 2 && cf[0][2].contentMimeType === 'application/vnd.google-apps.folder' && !cf[0][2].parentId, 'ochiq: papka qidirildi va root\'da yaratildi');
  tekshir(cf[1][2].title.startsWith('.claude__agents__terminolog__') && cf[1][2].title.endsWith('__ochiq.md') && cf[1][2].contentMimeType === 'text/markdown' && cf[1][2].disableConversionToGoogleType === true, 'ochiq: fayl nomi va argumentlari');
  tekshir(await p.isVisible('#fy-natija a[href^="https://drive.google.com"]'), 'ochiq: Drive havolasi ko\'rsatildi');
  const st = await p.evaluate(() => window.__store);
  tekshir(Object.keys(st).some(k => k.startsWith('drive_saqlash/')) && Object.keys(st).some(k => k.startsWith('md_tahrir/')) && st['sozlama/drive'], 'ochiq: db ga saqlashlar ro\'yxati yozildi');
  await p.screenshot({ path: SH('ochiq_saqlandi_desk') });
  await p.close();

  // OCHIQ sayt — mehmon
  p = await sahifa({ width: 1360, height: 900 }, null);
  await p.goto('http://127.0.0.1:8798/#fayllar'); await p.waitForTimeout(800);
  await p.click('.fy-f >> nth=0'); await p.waitForTimeout(600);
  tekshir(await p.isHidden('#fy-saqla') && await p.evaluate(() => document.getElementById('fy-matn').readOnly), 'ochiq mehmon: faqat o\'qiydi');
  await p.close();

  // OCHIQ — mobil 390
  p = await sahifa({ width: 390, height: 844 }, { owner: true });
  await p.goto('http://127.0.0.1:8798/#fayllar'); await p.waitForTimeout(800);
  await p.click('.fy-f >> nth=2'); await p.waitForTimeout(600);
  tekshir(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ochiq mobil: kenglik 390');
  await p.screenshot({ path: SH('ochiq_mobil'), fullPage: false });
  await p.close();

  // SHAXSIY panel — egasi, Drive xatosi -> yuklab olish zaxirasi
  p = await sahifa({ width: 1360, height: 900 }, { owner: true, driveXato: true });
  await p.goto('http://127.0.0.1:8797/#fayllar'); await p.waitForTimeout(1500);
  const n = await p.locator('.fy-f').count();
  tekshir(n > 100, `shaxsiy: ${n} ta fayl daraxtda`);
  await p.fill('#fy-q', 'glossariy'); await p.waitForTimeout(100);
  await p.click('.fy-f'); await p.waitForTimeout(800);
  const g = await p.inputValue('#fy-matn');
  await p.fill('#fy-matn', g + '\nYangi atama: sinov.\n');
  await p.click('#fy-saqla'); await p.waitForTimeout(200); await p.click('.fy-ha'); await p.waitForTimeout(500);
  const sv = await p.evaluate(() => window.__saved);
  tekshir(sv.length === 1 && sv[0].filename.startsWith('bilim__04-terminologiya__glossariy__') && !sv[0].filename.includes('ochiq'), 'shaxsiy: Drive ulanmaganda fayl yuklab olindi');
  tekshir((await p.textContent('#fy-xabar')).includes('Connectors'), 'shaxsiy: konnektor xatosi tushuntirildi');
  await p.fill('#fy-q', 'agents'); await p.waitForTimeout(100);
  await p.screenshot({ path: SH('shaxsiy_desk') });
  await p.close();
  p = await sahifa({ width: 390, height: 844 }, { owner: true });
  await p.goto('http://127.0.0.1:8797/#fayllar'); await p.waitForTimeout(1500);
  await p.click('.fy-g summary >> nth=0'); await p.click('.fy-f >> nth=0'); await p.waitForTimeout(600);
  tekshir(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'shaxsiy mobil: kenglik 390');
  await p.screenshot({ path: SH('shaxsiy_mobil') });
  await p.close();

  await b.close();
  console.log(xato.length ? 'XATOLAR:\n' + xato.join('\n') : 'Konsol xatosi yo\'q, barcha tekshiruvlar o\'tdi');
  process.exit(xato.length ? 1 : 0);
})();
