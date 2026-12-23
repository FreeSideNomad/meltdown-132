import { beforeEach, describe, expect, test } from 'bun:test';
import { createGameStore } from '../src/store/store';

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
let storage = memory();
beforeEach(() => { storage = memory(); });
const make = (o = {}) => createGameStore({ seed: 3, storage, ...o });
const topOut = (s: ReturnType<typeof make>) => { for (let i = 0; i < 60 && s.getState().status === 'playing'; i++) { s.getState().press('hardDrop'); s.getState().advance(.05); } };

describe('game store', () => {
  test('starts idle and plays after start', () => {
    const s = make(); expect(s.getState().status).toBe('idle'); s.getState().start(); expect(s.getState().status).toBe('playing');
  });
  test('time stands still unless playing', () => {
    const s = make(); s.getState().start(); s.getState().pause(); const y = s.getState().engine.active!.y;
    for (let i = 0; i < 50; i++) s.getState().advance(.1); expect(s.getState().engine.active!.y).toBe(y);
    s.getState().resume(); for (let i = 0; i < 12; i++) s.getState().advance(.1); expect(s.getState().engine.active!.y).toBe(y - 1);
  });
  test('keys do nothing while paused', () => {
    const s = make(); s.getState().start(); s.getState().pause(); const x = s.getState().engine.active!.x;
    s.getState().press('left'); expect(s.getState().engine.active!.x).toBe(x);
  });
  test('holding a direction repeats until released', () => {
    const s = make(); s.getState().start(); const x = s.getState().engine.active!.x;
    s.getState().press('right'); expect(s.getState().engine.active!.x).toBe(x + 1);
    s.getState().advance(.1); expect(s.getState().engine.active!.x).toBe(x + 1);
    s.getState().advance(.1); expect(s.getState().engine.active!.x).toBeGreaterThan(x + 1);
    s.getState().release('right'); const now = s.getState().engine.active!.x; s.getState().advance(.1); expect(s.getState().engine.active!.x).toBe(now);
  });
  test('pausing lets go of held keys', () => {
    const s = make(); s.getState().start(); s.getState().press('softDrop'); s.getState().pause(); s.getState().resume();
    expect(s.getState().engine.softDrop).toBe(false);
  });
  test('score reaches the display', () => {
    const s = make(); s.getState().start(); s.getState().press('hardDrop'); expect(s.getState().score).toBe(s.getState().engine.score); expect(s.getState().score).toBeGreaterThan(0);
  });
  test('game over saves the best score, and a new game reads it', () => {
    const s = make({ storageKey: 'k' }); s.getState().start(); topOut(s);
    expect(s.getState().status).toBe('over'); expect(s.getState().best).toBe(s.getState().score);
    expect(make({ storageKey: 'k' }).getState().best).toBe(s.getState().score);
  });
  test('blocked or damaged storage is harmless', () => {
    const bad = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
    const s = make({ storage: bad }); s.getState().start(); topOut(s); expect(s.getState().status).toBe('over');
    storage.setItem('k', 'junk'); expect(make({ storageKey: 'k' }).getState().best).toBe(0);
  });
  test('start after game over begins a clean game', () => {
    const s = make(); s.getState().start(); topOut(s); s.getState().start();
    expect(s.getState()).toMatchObject({ status: 'playing', score: 0, lines: 0, level: 1 });
  });
  test('reset returns to idle', () => { const s = make(); s.getState().start(); s.getState().reset(); expect(s.getState().status).toBe('idle'); });
  test('start level is clamped to 1-20', () => {
    expect(make({ startLevel: 99 }).getState().level).toBe(20); expect(make({ startLevel: NaN }).getState().level).toBe(1);
  });
  test('stores are independent', () => { const a = make(), b = make(); a.getState().start(); a.getState().press('hardDrop'); expect(b.getState().status).toBe('idle'); });
  test('reports what happens to listeners, across restarts', () => {
    const s = make(), seen: string[] = []; const off = s.getState().listen(e => seen.push(e.type));
    s.getState().start(); s.getState().press('hardDrop'); s.getState().reset(); s.getState().start(); s.getState().press('hardDrop'); off(); s.getState().press('hardDrop');
    expect(seen.filter(t => t === 'lock').length).toBe(2); expect(seen.filter(t => t === 'start').length).toBe(2);
  });
  test('a long stall does not fast-forward the game', () => {
    const s = make(); s.getState().start(); const y = s.getState().engine.active!.y; s.getState().advance(30); expect(y - s.getState().engine.active!.y).toBeLessThanOrEqual(1);
  });
});
