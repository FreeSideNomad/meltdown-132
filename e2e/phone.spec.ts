import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });

test('a phone can play by touch: drag, tap, flick down, swipe up', async ({ page }, info) => {
  await page.goto('/meltdown-132/');
  await page.evaluate(() => { const w = window as any; w.moves = []; document.addEventListener('meltdown-move', e => w.moves.push((e as CustomEvent).detail.action)); w.drops = 0; document.addEventListener('meltdown-lock', e => { if ((e as CustomEvent).detail.hardDrop) w.drops++; }); });
  await page.tap('#play'); await page.waitForTimeout(900);
  const box = (await page.locator('#game').boundingBox())!; console.log('game', box);
  await page.screenshot({ path: info.outputPath('phone.png') });
  const cdp = await page.context().newCDPSession(page);
  const x0 = box.x + box.width / 2, y0 = Math.min(box.y + box.height / 2, 400);
  const swipe = async (dx: number, dy: number, steps: number, ms: number) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
    for (let i = 1; i <= steps; i++) { await page.waitForTimeout(ms); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dx * i / steps, y: y0 + dy * i / steps }] }); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const top = await page.evaluate(() => scrollY);
  await swipe(90, 0, 6, 16); await page.touchscreen.tap(x0, y0);
  await expect.poll(() => page.evaluate(() => (window as any).moves)).toEqual(expect.arrayContaining(['move', 'rotate']));
  await swipe(0, 170, 4, 8); await expect.poll(() => page.evaluate(() => (window as any).drops)).toBeGreaterThan(0);
  await swipe(0, -170, 4, 8); await page.waitForTimeout(300);
  expect(await page.evaluate(() => scrollY)).toBe(top);
  await expect(page.locator('.sound .touch')).toBeVisible(); await expect(page.locator('.sound .keys')).toBeHidden();
  await page.locator('#game').getByRole('button', { name: /music/i }).tap();
  expect(await page.evaluate(() => (document.getElementById('game') as any).music)).toBe(true);
  await page.screenshot({ path: info.outputPath('phone-playing.png') });
});
