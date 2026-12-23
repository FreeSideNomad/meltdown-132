import { expect, test } from '@playwright/test';

test.beforeAll(async () => {
  const { execSync } = await import('node:child_process');
  execSync('bun build e2e/harness.ts --outfile dist/harness.js --target browser'); // development React, so StrictMode mounts twice
});
test.beforeEach(async ({ page }) => {
  await page.route('**/harness.html', r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><link rel="icon" href="data:,"><style>body{margin:0}#app{width:1000px;height:800px}</style><div id="app"></div><script type="module" src="/dist/harness.js"></script>' }));
  await page.goto('/harness.html'); await page.waitForSelector('canvas');
  await page.evaluate(() => (window as any).store.getState().start());
});

for (const skin of ['glaze', 'wire']) test(`four-line melt keeps 55+ fps, ${skin}`, async ({ page }) => {
  await page.evaluate(s => (window as any).store.getState().setSkin(s), skin); await page.waitForTimeout(600);
  const r = await page.evaluate(() => new Promise<{ fps: number; worst: number }>(done => {
    (window as any).melt(4); let n = 0, last = performance.now(), worst = 0; const t = last;
    const f = (now: number) => { n++; worst = Math.max(worst, now - last); last = now; if (now - t < 1500) requestAnimationFrame(f); else done({ fps: n / (now - t) * 1000, worst }); }; requestAnimationFrame(f);
  }));
  console.log(skin, r); expect(r.fps).toBeGreaterThan(55);
});

test('pictures of both looks', async ({ page }) => {
  for (const skin of ['glaze', 'wire']) for (const [name, w, h] of [['wide', 1000, 800], ['tall', 380, 800], ['side', 240, 400], ['mini', 160, 300]] as const) {
    await page.evaluate(([s, w, h]) => { (window as any).store.getState().start(); (window as any).store.getState().setSkin(s); document.getElementById('app')!.style.cssText = `width:${w}px;height:${h}px`; }, [skin, w, h] as const);
    await page.waitForTimeout(250); await page.evaluate(n => (window as any).melt(n), name === 'tall' ? 4 : 1); await page.waitForTimeout(520);
    await page.locator('#app').screenshot({ path: `test-results/look/${skin}-${name}.png` });
  }
  for (const [name, act] of [['idle', (s: any) => s.reset()], ['paused', (s: any) => { s.start(); s.pause(); }]] as const) {
    await page.evaluate(([f]) => { document.getElementById('app')!.style.cssText = 'width:640px;height:420px'; const s = (window as any).store.getState(); f === 'idle' ? s.reset() : (s.start(), (window as any).store.getState().pause()); }, [name, String(act)]);
    await page.waitForTimeout(300); await page.locator('#app').screenshot({ path: `test-results/look/${name}.png` });
  }
});
