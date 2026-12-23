import { expect, test, type Page } from '@playwright/test';

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.text()} ${m.location().url}`); });
  await page.goto('/bare.html');
  await page.waitForFunction(() => !!document.querySelector('#a')?.shadowRoot?.querySelector('canvas'));
});
test.afterEach(() => expect(errors).toEqual([]));

const state = (page: Page, id = 'a') => page.evaluate(i => { const g = document.getElementById(i) as any; return { state: g.state, score: g.score, level: g.level, lines: g.lines, skin: g.skin }; }, id);
const play = (page: Page) => page.locator('#a').getByRole('button', { name: 'Play', exact: true }).click();

test('plays from the keyboard after clicking Play', async ({ page }) => {
  await play(page);
  await page.keyboard.press('Space');
  await expect.poll(async () => (await state(page)).score).toBeGreaterThan(20);
});

test('leaves the page keys alone until the game is focused', async ({ page }) => {
  await page.click('#outside'); await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('PageDown'); await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  expect((await state(page)).state).toBe('idle');
});

test('arrow keys do not scroll the page during play', async ({ page }) => {
  await play(page); for (const k of ['ArrowDown', 'Space', 'ArrowUp']) await page.keyboard.press(k);
  await page.waitForTimeout(200); expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('pauses on losing focus, resumes with P', async ({ page }) => {
  await play(page); await page.click('#outside'); expect((await state(page)).state).toBe('paused');
  await page.locator('#a').getByRole('button', { name: 'Resume' }).click(); expect((await state(page)).state).toBe('playing');
  await page.keyboard.press('p'); expect((await state(page)).state).toBe('paused');
  await page.keyboard.press('p'); expect((await state(page)).state).toBe('playing');
});

test('switches look by key, attribute and property', async ({ page }) => {
  await play(page); await page.keyboard.press('v'); expect((await state(page)).skin).toBe('wire');
  await page.evaluate(() => document.getElementById('a')!.setAttribute('skin', 'glaze')); expect((await state(page)).skin).toBe('glaze');
  await page.evaluate(() => { (document.getElementById('a') as any).skin = 'wire'; }); expect((await state(page)).skin).toBe('wire');
});

test('sends events to the page', async ({ page }) => {
  await page.evaluate(() => { (window as any).seen = []; for (const n of ['start', 'score', 'lock', 'gameover', 'pause', 'move']) document.addEventListener(`meltdown-${n}`, e => (window as any).seen.push(n, (e as CustomEvent).detail)); });
  await play(page); await page.keyboard.press('ArrowLeft'); for (let i = 0; i < 40; i++) await page.keyboard.press('Space');
  await expect.poll(async () => (await state(page)).state).toBe('over');
  const seen = await page.evaluate(() => (window as any).seen);
  for (const n of ['start', 'score', 'lock', 'gameover', 'move']) expect(seen).toContain(n);
  expect(seen.at(-1).score).toBe((await state(page)).score);
});

test('moving the element keeps the game; removing it frees the canvas', async ({ page }) => {
  await play(page); await page.keyboard.press('Space'); const before = (await state(page)).score;
  await page.evaluate(() => document.getElementById('elsewhere')!.append(document.getElementById('a')!));
  await page.waitForTimeout(200); expect((await state(page)).score).toBe(before);
  await page.evaluate(() => { const g = document.getElementById('a')!; (window as any).g = g; g.remove(); }); await page.waitForTimeout(100);
  expect(await page.evaluate(() => (window as any).g.shadowRoot.querySelector('canvas'))).toBeNull();
  await page.evaluate(() => document.body.prepend((window as any).g)); await page.waitForTimeout(200);
  expect((await state(page)).score).toBe(before);
});

test('adding and removing thirty games does not exhaust graphics contexts', async ({ page }) => {
  for (let i = 0; i < 30; i++) await page.evaluate(async () => { const g = document.createElement('meltdown-game'); g.style.height = '200px'; document.body.append(g); await new Promise(r => setTimeout(r, 60)); g.remove(); await new Promise(r => setTimeout(r, 20)); });
  await play(page); await page.keyboard.press('Space'); await expect.poll(async () => (await state(page)).score).toBeGreaterThan(20);
});

test('two games on a page are independent', async ({ page }) => {
  await page.evaluate(() => { const g = document.createElement('meltdown-game'); g.id = 'b'; g.style.cssText = 'width:300px;height:400px'; g.setAttribute('start-level', '5'); document.getElementById('elsewhere')!.append(g); });
  await play(page); await page.keyboard.press('Space'); expect(await state(page, 'b')).toMatchObject({ state: 'idle', score: 0, level: 5 });
});

test('host page styles do not leak in', async ({ page }) => {
  expect(await page.locator('#a').getByRole('button', { name: 'Play', exact: true }).evaluate(b => getComputedStyle(b).color)).not.toBe('rgb(1, 2, 3)');
});

test('recovers from a lost graphics context', async ({ page }) => {
  await play(page); await page.keyboard.press('Space'); const before = (await state(page)).score;
  await page.evaluate(() => { const c = document.getElementById('a')!.shadowRoot!.querySelector('canvas')!; (c.getContext('webgl2') as WebGL2RenderingContext).getExtension('WEBGL_lose_context')!.loseContext(); });
  await expect.poll(async () => (await state(page)).state).toBe('paused');
  await page.locator('#a').getByRole('button', { name: 'Resume' }).click(); await page.keyboard.press('Space');
  await expect.poll(async () => (await state(page)).score).toBeGreaterThan(before);
  errors.splice(0, errors.length, ...errors.filter(e => !/context/i.test(e)));
});

test('fits every size without clipping the labels', async ({ page }) => {
  await play(page);
  for (const [w, h] of [[1100, 700], [640, 420], [340, 700], [240, 400], [160, 300]] as const) {
    await page.evaluate(([w, h]) => { document.getElementById('a')!.style.cssText = `width:${w}px;height:${h}px`; }, [w, h]); await page.waitForTimeout(150);
    const out = await page.evaluate(() => { const g = document.getElementById('a')!, box = g.getBoundingClientRect(); return [...g.shadowRoot!.querySelectorAll('.mlt-l')].filter(l => { const r = l.getBoundingClientRect(); return r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1; }).map(l => l.textContent); });
    expect(out, `${w}x${h}`).toEqual([]);
  }
});
