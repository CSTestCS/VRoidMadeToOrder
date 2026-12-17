const { chromium } = require('playwright');
(async () => {
  const [url, out, w, hh, wait] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: +w || 900, height: +hh || 900 } });
  p.on('console', m => console.log('[console]', m.text()));
  p.on('pageerror', e => console.log('[pageerror]', e.message, e.stack));
  await p.goto(url);
  await p.waitForFunction(() => window.__done, null, { timeout: +wait || 120000 }).catch(e => console.log('timeout'));
  await p.waitForTimeout(500);
  await p.screenshot({ path: out });
  await b.close();
})();
