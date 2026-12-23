/** Makes the two comparison pictures for the promo page: bun run shots (after a build). */
import { chromium } from '@playwright/test';
Bun.spawnSync(['bun', 'build', 'e2e/harness.ts', '--outfile', 'dist/harness.js', '--target', 'browser']);
const code = await Bun.file('dist/harness.js').text();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] });
await Promise.all((['glaze', 'wire'] as const).map(async skin => {
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 1.5 });
  await page.route('http://shots.test/**', r => r.fulfill({ contentType: 'text/html', body: `<!DOCTYPE html><style>body{margin:0}#app{height:800px}.mlt-praise{display:none}</style><div id="app"></div>` }));
  await page.goto('http://shots.test/');
  await page.addScriptTag({ content: code, type: 'module' });
  await page.waitForSelector('canvas');
  await page.evaluate(s => {
    const { store } = window as any; store.getState().setSkin(s); store.getState().start(); store.getState().press('hold'); store.getState().press('rotateCW');
    const e = store.getState().engine, hs = [9, 8, 8, 7, 8, 9, 7, 8, 7, 7], T = 'TJSLZOI';
    e.board.forEach((r: unknown[], y: number) => r.forEach((_, x) => { r[x] = y < hs[x]! && !(y < 3 && x === (y * 4 + 2) % 10) ? T[((x >> 1) * 3 + (y >> 1) * 2 + y) % 7] : null; }));
    for (let y = 3; y < 7; y++) e.board[y][9] = null; e.board[7][9] = null;
    e.active = { type: 'I', rot: 1, x: 7, y: 6 }; store.getState().press('hardDrop');
  }, skin);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `site/img/${skin}.jpg`, type: 'jpeg', quality: 84 });
}));
await browser.close();
