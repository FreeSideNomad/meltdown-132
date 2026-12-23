import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => { await page.goto('/meltdown-132/'); await page.waitForFunction(() => !!document.querySelector('#game')?.shadowRoot?.querySelector('canvas')); });

test('Play starts the embedded game with the keyboard', async ({ page }) => {
  await page.click('#play'); await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => (document.getElementById('game') as any).score)).toBeGreaterThan(20);
});

test('the options change the live game and the code to copy', async ({ page }) => {
  await page.check('[name=skin][value=glaze]'); await page.fill('#w', '300'); await page.fill('#l', '7');
  expect(await page.evaluate(() => { const g = document.getElementById('demo') as any; return [g.skin, g.level, g.clientWidth]; })).toEqual(['glaze', 7, 300]);
  await expect(page.locator('#code')).toContainText('start-level="7"'); await expect(page.locator('#code')).toContainText('/meltdown-132/meltdown.js');
});

test('a clear in the game reaches the page', async ({ page }) => {
  await page.evaluate(() => document.getElementById('demo')!.dispatchEvent(new CustomEvent('meltdown-clear', { bubbles: true, composed: true, detail: { lines: 4 } })));
  await expect(page.locator('#heard')).toContainText('meltdown-clear'); expect(await page.evaluate(() => document.getElementById('title')!.style.getPropertyValue('--year'))).toBe('2050');
});

test('another site can load the script from here', async ({ page }) => {
  const snippet = await page.locator('#code').textContent();
  const code = await (await page.request.get('/meltdown-132/meltdown.js')).text();
  await page.route('**/meltdown-132/meltdown.js', r => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: code }));
  await page.route('http://other-site.test/', r => r.fulfill({ contentType: 'text/html', body: `<!DOCTYPE html><h1>Someone else</h1>${snippet}` }));
  await page.goto('http://other-site.test/'); await page.locator('meltdown-game').getByRole('button', { name: 'Play', exact: true }).click(); await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => (document.querySelector('meltdown-game') as any).score)).toBeGreaterThan(20);
});

test('nothing sticks out sideways on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 }); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('the soundtrack attaches, turns on with M, and a kept seed repeats', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.evaluate(() => { (window as any).seeds = []; (window as any).music = []; const g = document.getElementById('game')!; g.addEventListener('meltdown-seed', e => (window as any).seeds.push((e as CustomEvent).detail.seed)); g.addEventListener('meltdown-music', e => (window as any).music.push((e as CustomEvent).detail.on)); });
  await page.click('#play'); await page.keyboard.press('m');
  expect(await page.evaluate(() => (window as any).music)).toEqual([true]);
  await page.waitForTimeout(1200);
  const restart = async () => { await page.keyboard.press('p'); await page.keyboard.press('r'); };
  await restart(); await page.click('#lock'); await page.evaluate(() => (document.getElementById('game') as any).start()); await page.evaluate(() => (document.getElementById('game') as any).start());
  const seeds = await page.evaluate(() => (window as any).seeds);
  expect(seeds.length).toBe(4); expect(seeds[0]).not.toBe(seeds[1]); expect(seeds[2]).toBe(seeds[1]); expect(seeds[3]).toBe(seeds[1]);
  await page.evaluate(() => { (document.getElementById('game') as any).music = false; }); expect(errors).toEqual([]);
});
