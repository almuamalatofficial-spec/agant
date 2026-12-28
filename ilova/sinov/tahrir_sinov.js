// Tahrirlash rejimi sinovi (claude.use mock bilan).
//   python3 -m http.server 8798 -b 127.0.0.1 -d ilova/ochiq   keyin: node ilova/sinov/tahrir_sinov.js
const path = require('path');
const fs = require('fs');
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const URL = 'http://127.0.0.1:8798/';
const SH = n => path.join(__dirname, `tahrir_${n}.png`);

// brauzerga yuboriladigan mock: in-memory db, user, comments, downloads
function mock(opt) {
  const store = opt.store || {};
  window.__store = store; window.__saved = [];
  const subs = [];
  const notify = () => subs.forEach(f => f());
  const colDocs = p => Object.keys(store).filter(k => k.startsWith(p + '/') && k.split('/').length === p.split('/').length + 1)
    .map(k => ({ id: k.split('/').pop(), exists: true, data: () => JSON.parse(JSON.stringify(store[k])), metadata: { fromCache: false, hasPendingWrites: false } }));
  const query = (p, ord, lim) => ({
    orderBy: (f, d) => query(p, [f, d], lim), limit: n => query(p, ord, n),
    get: async () => { let docs = colDocs(p); if (ord) docs.sort((a, b) => (a.data()[ord[0]] > b.data()[ord[0]] ? 1 : -1) * (ord[1] === 'desc' ? -1 : 1)); if (lim) docs = docs.slice(0, lim); return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } }; },
    onSnapshot: (next) => { const f = () => { const docs = colDocs(p); next({ docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: { fromCache: false, hasPendingWrites: false } }); }; subs.push(f); setTimeout(f, 50); return () => {}; },
    add: async (d) => { const id = 'x' + Math.random().toString(36).slice(2, 10); store[p + '/' + id] = d; notify(); return { id }; },
    doc: id => doc(p + '/' + id),
  });
  const doc = p => ({
    id: p.split('/').pop(), path: p,
    get: async () => ({ id: p.split('/').pop(), exists: p in store, data: () => store[p], metadata: { fromCache: false } }),
    set: async d => { if (!opt.owner) { const e = new Error('rad'); e.code = 'invalid_argument'; throw e; } store[p] = JSON.parse(JSON.stringify(d)); notify(); },
    delete: async () => { delete store[p]; notify(); },
  });
  const db = { collection: p => query(p), doc };
  const user = { isOwner: async () => !!opt.owner, canEdit: async () => !!opt.owner };
  const comments = opt.comments ? { openComposer: async () => { window.__composer = (window.__composer || 0) + 1; return { opened: true }; } } : null;
  const downloads = opt.owner ? { save: async r => { window.__saved.push(r); return { status: 'saved' }; } } : null;
  window.claude = { use: async n => ({ db: opt.db === false ? null : db, user, comments, downloads }[n] ?? null) };
}

(async () => {
  const b = await chromium.launch();
  const xato = [];
  const sahifa = async (vp, opt) => {
    const p = await b.newPage({ viewport: vp, deviceScaleFactor: 1 });
    p.on('pageerror', e => xato.push(e.message)); p.on('console', m => { if (m.type() === 'error') xato.push(m.text()); });
    if (opt) await p.addInitScript(mock, opt);
    return p;
  };
  const tekshir = (shart, matn) => { console.log((shart ? 'OK   ' : 'XATO ') + matn); if (!shart) xato.push('tekshiruv: ' + matn); };

  // 1) mehmon, platformasiz (claude yo'q)
  let p = await sahifa({ width: 1280, height: 900 }, null);
  await p.goto(URL); await p.waitForTimeout(800);
  tekshir(await p.isHidden('#egasi'), 'mehmon: tahrirlash tugmasi ko\'rinmaydi');
  tekshir(await p.isHidden('a[href="#tarix"]'), 'mehmon: tarix havolasi ko\'rinmaydi');
  await p.click('#izoh-umumiy .t-izoh'); await p.waitForTimeout(100);
  tekshir(await p.isVisible('.t-izoh-k'), 'mehmon: izoh ko\'rsatmasi chiqdi');
  await p.screenshot({ path: SH('mehmon_desk') });
  await p.close();

  // 2) egasi
  p = await sahifa({ width: 1280, height: 900 }, { owner: true, comments: true });
  await p.goto(URL + '#m-terminolog'); await p.waitForTimeout(800);
  tekshir(await p.isVisible('#egasi'), 'egasi: tahrirlash tugmasi ko\'rinadi');
  await p.click('#t-rejim'); await p.waitForTimeout(300);
  tekshir(await p.isVisible('#t-panel'), 'egasi: tahrirlash paneli ochildi');
  tekshir(await p.isVisible('#ta-prompt'), 'egasi: prompt textarea');
  const asl = await p.inputValue('#ta-prompt');
  await p.fill('#ta-prompt', asl.replace(/\n/, '\nSINOV: yangi qator egasi tomonidan qo\'shildi.\n'));
  await p.fill('#ta-vazifa', 'Atamalarni tekshiradi (sinov tahriri)');
  await p.fill('#ta-yangi', 'bilim/07-metodologiya'); await p.click('#ta-qosh'); await p.waitForTimeout(200);
  const nM = await p.locator('#ta-manbalar li').count();
  await p.locator('#ta-manbalar .t-x').first().click(); await p.waitForTimeout(200);
  tekshir(await p.locator('#ta-manbalar li').count() === nM - 1, 'egasi: manba qo\'shish va olib tashlash');
  tekshir((await p.textContent('#t-soni')).includes('saqlanmagan'), 'egasi: saqlanmagan o\'zgarishlar soni ko\'rinadi');
  await p.screenshot({ path: SH('egasi_agent_desk'), fullPage: false });
  await p.click('#t-saqla'); await p.waitForTimeout(400);
  let st = await p.evaluate(() => window.__store);
  tekshir(!!st['tahrir/agent~terminolog'], 'egasi: db ga tahrir yozildi');
  tekshir(Object.keys(st).filter(k => k.startsWith('tarix/')).length === 3, 'egasi: 3 ta tarix yozuvi (prompt, vazifa, manbalar)');
  tekshir((await p.textContent('#agent')).includes('SINOV: yangi qator'), 'egasi: saqlangan prompt sahifada');
  tekshir(await p.isVisible('#agent .tbelgi'), 'egasi: «tahrirlangan» belgisi');
  // sahifa matni
  await p.goto(URL + '#qanday'); await p.waitForTimeout(300);
  await p.click('[data-t="qanday.sarlavha"]');
  await p.evaluate(() => { const el = document.querySelector('[data-t="qanday.sarlavha"]'); el.textContent = 'Hujjat yo\'li (tahrirlangan sarlavha)'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.evaluate(() => { const el = document.querySelector('[data-tk="konveyer.0.tavsif"]'); el.textContent = 'Tasnif bosqichi tavsifi tahrirlandi.'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.click('#t-saqla'); await p.waitForTimeout(400);
  tekshir(await p.evaluate(() => document.querySelector('[data-t="qanday.sarlavha"]').classList.contains('tb')), 'egasi: sahifa sarlavhasi tahrirlandi, belgi bor');
  await p.screenshot({ path: SH('egasi_qanday_desk') });
  // qoidalar
  await p.goto(URL + '#qoidalar'); await p.waitForTimeout(300);
  const q = await p.inputValue('#tq-matn');
  await p.fill('#tq-matn', q + '\n16. **Sinov qoidasi.** Bu qator sinov uchun qo\'shildi.');
  await p.click('#t-saqla'); await p.waitForTimeout(400);
  tekshir((await p.textContent('#qoidalar')).includes('Sinov qoidasi'), 'egasi: umumiy qoidalar tahrirlandi');
  // bekor qilish
  await p.goto(URL + '#m-terminolog'); await p.waitForTimeout(300);
  await p.fill('#ta-ism', 'Bekor qilinadigan ism');
  await p.click('#t-bekor'); await p.click('#t-ha'); await p.waitForTimeout(300);
  tekshir(!(await p.textContent('#agent')).includes('Bekor qilinadigan ism'), 'egasi: «Bekor qilish» qoralamani tashladi');
  // tarix
  await p.goto(URL + '#tarix'); await p.waitForTimeout(500);
  tekshir(await p.locator('.t-tarix li').count() >= 6, 'egasi: tarix ro\'yxati');
  await p.fill('#eslatma-matn', 'Terminolog promptini IMK bilan muvofiqlashtirish kerak.'); await p.click('#eslatma-forma button'); await p.waitForTimeout(300);
  tekshir(await p.locator('#eslatmalar li p').count() === 1, 'egasi: eslatma qo\'shildi');
  await p.screenshot({ path: SH('egasi_tarix_desk'), fullPage: true });
  // oldingi holatga qaytarish (vazifa)
  const iV = await p.evaluate(() => window.__tarix.findIndex(t => t.maydon === 'vazifa'));
  await p.click(`[data-qayt="${iV}"]`); await p.click('#t-ha'); await p.waitForTimeout(400);
  st = await p.evaluate(() => window.__store);
  tekshir(st['tahrir/agent~terminolog'].maydonlar.vazifa === null, 'egasi: vazifa oldingi (asl) holatga qaytdi');
  // eksport
  await p.click('#t-yuklab2'); await p.waitForTimeout(200);
  const saved = await p.evaluate(() => window.__saved);
  tekshir(saved.length === 1 && saved[0].filename.endsWith('.json'), 'egasi: JSON yuklab olindi');
  fs.writeFileSync(path.join(__dirname, 'tahrir_eksport_namuna.json'), saved[0].data);
  // izoh
  await p.goto(URL + '#m-terminolog'); await p.waitForTimeout(300);
  await p.click('#agent .t-izoh'); await p.waitForTimeout(100);
  tekshir(await p.evaluate(() => window.__composer === 1), 'izoh: platforma composer ochildi');
  const storeKeyin = await p.evaluate(() => window.__store);
  // asl holiga qaytarish (agent)
  await p.click('#ta-asl'); await p.click('#t-ha'); await p.waitForTimeout(400);
  st = await p.evaluate(() => window.__store);
  tekshir(Object.values(st['tahrir/agent~terminolog'].maydonlar).every(v => v === null), 'egasi: agent asl holiga qaytdi');
  tekshir(!(await p.textContent('#agent')).includes('SINOV: yangi qator'), 'egasi: asl prompt qaytib ko\'rindi');
  await p.close();

  // 3) mehmon db bilan (o'qiydi, yoza olmaydi)
  p = await sahifa({ width: 1280, height: 900 }, { owner: false, store: storeKeyin });
  await p.goto(URL + '#m-terminolog'); await p.waitForTimeout(800);
  tekshir(await p.isHidden('#egasi'), 'mehmon(db): tahrirlash tugmasi yo\'q');
  tekshir((await p.textContent('#agent')).includes('SINOV: yangi qator'), 'mehmon(db): saqlangan tahrir ko\'rinadi');
  tekshir(await p.isVisible('#agent .tbelgi'), 'mehmon(db): «tahrirlangan» belgisi');
  await p.goto(URL + '#tarix'); await p.waitForTimeout(300);
  tekshir(await p.isHidden('#v-tarix'), 'mehmon(db): tarix bo\'limi ochilmaydi');
  await p.goto(URL + '#mutaxassislar'); await p.waitForTimeout(300);
  await p.screenshot({ path: SH('mehmon_belgi_desk') });
  await p.close();

  // 4) mobil 390px: egasi tahrir formasi va mehmon
  p = await sahifa({ width: 390, height: 844 }, { owner: true, store: storeKeyin });
  await p.goto(URL + '#m-terminolog'); await p.waitForTimeout(800);
  await p.click('#t-rejim'); await p.waitForTimeout(300);
  await p.fill('#ta-vazifa', 'Mobil sinov');
  const w1 = await p.evaluate(() => document.documentElement.scrollWidth);
  await p.screenshot({ path: SH('egasi_mobil'), fullPage: false });
  await p.evaluate(() => document.getElementById('agent-tahrir').scrollIntoView());
  await p.screenshot({ path: SH('egasi_forma_mobil'), fullPage: false });
  await p.goto(URL + '#tarix'); await p.waitForTimeout(500);
  const w2 = await p.evaluate(() => document.documentElement.scrollWidth);
  await p.screenshot({ path: SH('egasi_tarix_mobil'), fullPage: true });
  tekshir(w1 <= 390 && w2 <= 390, `mobil: gorizontal siljish yo'q (${w1}, ${w2})`);
  await p.close();
  p = await sahifa({ width: 390, height: 844 }, null);
  await p.goto(URL); await p.waitForTimeout(800);
  tekshir(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'mobil mehmon: kenglik 390');
  await p.screenshot({ path: SH('mehmon_mobil'), fullPage: false });
  await p.close();

  await b.close();
  console.log(xato.length ? 'XATOLAR:\n' + xato.join('\n') : 'Konsol xatosi yo\'q, barcha tekshiruvlar o\'tdi');
  process.exit(xato.length ? 1 : 0);
})();
