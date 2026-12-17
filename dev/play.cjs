// Drives the game in headless Chromium: node dev/play.cjs <script.js> ; script exports async (p, shot) => {}
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const script = require(path.resolve(process.argv[2]));
  const outDir = process.argv[3] || '.';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  p.on('console', m => { if (m.type() !== 'debug') console.log('[console]', m.type(), m.text().slice(0, 400)); });
  p.on('pageerror', e => console.log('[pageerror]', e.message, (e.stack || '').split('\n').slice(0, 4).join(' | ')));
  const shot = async n => { await p.screenshot({ path: path.join(outDir, n + '.png') }); console.log('shot', n); };
  try { await script(p, shot); } catch (e) { console.log('SCRIPT ERROR', e.message); await shot('error'); }
  await b.close();
})();
