// Ishlatish: python3 -m http.server 8799 -d ilova/sayt &  keyin: node ilova/sinov/skrinshot_panel.js
const path = require('path');
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const xato = [];
  p.on('pageerror', e => xato.push(e.message));
  p.on('console', m => { if (m.type() === 'error') xato.push(m.text()); });
  const U = 'http://127.0.0.1:8799/';
  const s = n => p.screenshot({ path: path.join(__dirname, n), fullPage: false });
  await p.goto(U); await p.waitForTimeout(800); await s('skrinshot_bosh.png');
  const sot = await p.evaluate(() => { const b = [...document.querySelectorAll('.hj')]; const x = b.find(e => e.textContent.startsWith('SOT') && e.closest('details').querySelector('summary').textContent.includes('Murobaha jismoniy')); return (x || b[0]).dataset.id; });
  await p.goto(U + '#' + sot); await p.waitForTimeout(1200); await s('skrinshot_hujjat.png');
  await p.evaluate(() => document.querySelector('.grafquti').scrollIntoView());
  await p.fill('#gq', 'SS 8'); await p.press('#gq', 'Enter'); await p.waitForTimeout(400);
  await s('skrinshot_graf.png');
  await p.goto(U + '#mutaxassislar'); await p.waitForTimeout(500); await s('skrinshot_mutaxassislar.png');
  await p.goto(U + '#yuborish'); await p.waitForTimeout(500); await s('skrinshot_yuborish.png');
  const mob = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await mob.goto(U + '#' + sot); await mob.waitForTimeout(1200);
  await mob.screenshot({ path: path.join(__dirname, 'skrinshot_mobil.png'), fullPage: false });
  const keng = await mob.evaluate(() => document.documentElement.scrollWidth);
  console.log('mobil scrollWidth', keng, 'xatolar:', xato);
  await b.close();
})();
