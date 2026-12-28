// python3 -m http.server 8799 -b 127.0.0.1 -d ilova/sayt  keyin: node ilova/sinov/skrinshot_jonli.js
const path = require('path');
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
(async () => {
  const b = await chromium.launch();
  const xato = [];
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => xato.push(e.message)); p.on('console', m => { if (m.type() === 'error') xato.push(m.text()); });
  await p.goto('http://127.0.0.1:8799/'); await p.waitForTimeout(1200);
  await p.screenshot({ path: path.join(__dirname, 'skrinshot_jonli.png') });
  await p.screenshot({ path: path.join(__dirname, 'skrinshot_jonli_toliq.png'), fullPage: true });
  // Mushoraka
  await p.click('.jl-ish:nth-child(4)'); await p.waitForTimeout(500);
  await p.click('.jk[data-a="huquqiy-tekshiruvchi"]'); await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(__dirname, 'skrinshot_jonli_mushoraka.png'), fullPage: true });
  const m = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  m.on('pageerror', e => xato.push('mobil: ' + e.message));
  await m.goto('http://127.0.0.1:8799/'); await m.waitForTimeout(1200);
  await m.screenshot({ path: path.join(__dirname, 'skrinshot_jonli_mobil.png'), fullPage: true });
  console.log('mobil kenglik', await m.evaluate(() => document.documentElement.scrollWidth), 'xatolar', xato);
  await b.close();
})();
