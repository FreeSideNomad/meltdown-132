import { describe, expect, test } from 'bun:test';
import type { Command } from '../src/contracts';
import { commandFor } from '../src/input/keyboard';
import { DELAY, INTERVAL, Repeater } from '../src/input/repeat';
import { TouchGestures } from '../src/input/touch';

const key = (code: string, mods: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean } = {}) =>
  commandFor({ code, ctrlKey: false, metaKey: false, altKey: false, ...mods });

describe('commandFor', () => {
  const keys: [string, Command][] = [
    ['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ArrowUp', 'rotateCW'], ['KeyX', 'rotateCW'],
    ['KeyZ', 'rotateCCW'], ['ControlLeft', 'rotateCCW'], ['ControlRight', 'rotateCCW'],
    ['ArrowDown', 'softDrop'], ['Space', 'hardDrop'], ['KeyC', 'hold'], ['ShiftLeft', 'hold'],
    ['ShiftRight', 'hold'], ['KeyP', 'pause'], ['Escape', 'pause'], ['KeyR', 'restart'], ['KeyV', 'skin'], ['KeyM', 'music'],
  ];
  test.each(keys)('%s is %s', (code, command) => expect(key(code)).toBe(command));

  test('other keys do nothing', () => {
    for (const code of ['KeyA', 'Tab', '', 'constructor']) expect(key(code)).toBeNull();
  });
  test('meta and alt leave every key to the browser', () => {
    for (const [code] of keys) {
      expect(key(code, { metaKey: true })).toBeNull();
      expect(key(code, { altKey: true })).toBeNull();
    }
  });
  test('ctrl leaves letters to the browser but not the other keys', () => {
    for (const [code, command] of keys) {
      expect(key(code, { ctrlKey: true })).toBe(code.startsWith('Key') ? null : command);
    }
  });
});

describe('Repeater', () => {
  test('uses the specified timing', () => expect([DELAY, INTERVAL]).toEqual([0.167, 0.033]));

  test('press alone emits nothing; repeats start after the delay, then every interval', () => {
    const r = new Repeater();
    expect(r.tick(1)).toEqual([]);
    r.press('left');
    expect(r.tick(0)).toEqual([]);
    expect(r.tick(0.166)).toEqual([]);
    expect(r.tick(0.001)).toEqual(['left']);
    expect(r.tick(0.032)).toEqual([]);
    expect(r.tick(0.001)).toEqual(['left']);
  });
  test('one long tick emits every repeat that fell due', () => {
    const r = new Repeater();
    r.press('right');
    expect(r.tick(DELAY + 2 * INTERVAL)).toEqual(['right', 'right', 'right']);
  });
  test('the rate does not depend on the frame rate', () => {
    const r = new Repeater();
    r.press('right');
    let n = 0;
    for (let i = 0; i < 1000; i++) n += r.tick(0.001).length;
    expect(n).toBe(1 + Math.floor((1 - DELAY) / INTERVAL));
  });
  test('the newest direction wins, and releasing it falls back with a fresh delay', () => {
    const r = new Repeater();
    r.press('left');
    r.tick(0.16);
    r.press('right');
    expect(r.tick(0.16)).toEqual([]);
    expect(r.tick(0.01)).toEqual(['right']);
    r.release('right');
    expect(r.tick(0.16)).toEqual([]);
    expect(r.tick(0.01)).toEqual(['left']);
  });
  test('releasing the older direction does not disturb the newer one', () => {
    const r = new Repeater();
    r.press('left');
    r.press('right');
    r.tick(0.16);
    r.release('left');
    expect(r.tick(0.01)).toEqual(['right']);
    r.release('right');
    expect(r.tick(1)).toEqual([]);
  });
  test('pressing a held direction again changes nothing', () => {
    const r = new Repeater();
    r.press('left');
    r.tick(0.16);
    r.press('left');
    expect(r.tick(0.01)).toEqual(['left']);
    r.press('right');
    r.press('left');
    expect(r.tick(DELAY)).toEqual(['right']);
  });
  test('reset forgets held keys', () => {
    const r = new Repeater();
    r.press('left');
    r.press('right');
    r.reset();
    expect(r.tick(1)).toEqual([]);
    r.press('left');
    r.release('left');
    expect(r.tick(1)).toEqual([]);
  });
});

describe('TouchGestures', () => {
  type P = [x: number, y: number, t: number];
  const setup = () => {
    const out: string[] = [];
    const g = new TouchGestures((c) => out.push(c));
    /** Moves in 8 ms samples through the points, as a real finger would. Returns the last point. */
    const drag = (...points: P[]): P => {
      const [first, ...rest] = points as [P, ...P[]];
      g.down(1, ...first);
      let from = first;
      for (const to of rest) {
        const n = Math.max(1, Math.round((to[2] - from[2]) / 8));
        for (let i = 1; i <= n; i++) {
          const at = (k: 0 | 1 | 2) => from[k] + ((to[k] - from[k]) * i) / n;
          g.move(1, at(0), at(1), at(2));
        }
        from = to;
      }
      return from;
    };
    const swipe = (...points: P[]) => g.up(1, ...drag(...points));
    const count = (c: string) => out.filter((o) => o === c).length;
    return { g, out, drag, swipe, count };
  };

  test('cells default to 24 px', () => expect(setup().g.cell).toBe(24));

  test('a short still touch rotates', () => {
    const { g, out } = setup();
    g.down(1, 50, 50, 0);
    g.move(1, 55, 53, 50);
    g.up(1, 55, 53, 249);
    expect(out).toEqual(['rotateCW']);
  });
  test('a long touch, or one that wandered off and came back, does not rotate', () => {
    const { g, out, swipe } = setup();
    g.down(1, 50, 50, 0);
    g.up(1, 50, 50, 250);
    swipe([50, 50, 300], [62, 50, 340], [50, 50, 380]);
    expect(out).toEqual([]);
  });

  test('horizontal drag moves once per cell, both ways, relative to the finger', () => {
    const { out, drag } = setup();
    drag([100, 100, 0], [100 + 24 * 3 + 5, 100, 600], [100 + 24, 100, 1000]);
    expect(out).toEqual(['right', 'right', 'right', 'left', 'left']);
  });
  test('one coarse move event still yields every cell', () => {
    const { g, out } = setup();
    g.cell = 10;
    g.down(1, 0, 0, 0);
    g.move(1, -45, 0, 16);
    expect(out).toEqual(['left', 'left', 'left', 'left']);
  });
  test('downward drag soft drops once per cell, and a slow release does not hard drop', () => {
    const { out, swipe } = setup();
    swipe([100, 100, 0], [100, 100 + 24 * 5 + 2, 1000]);
    expect(out).toEqual(Array(5).fill('softStep'));
  });

  test('flick down hard drops', () => {
    const { out, swipe } = setup();
    swipe([100, 100, 0], [108, 200, 100]);
    expect(out.at(-1)).toBe('hardDrop');
    expect(out).not.toContain('right');
  });
  test('swipe up holds, and only that', () => {
    const { out, swipe } = setup();
    swipe([100, 200, 0], [106, 100, 100]);
    expect(out).toEqual(['hold']);
  });
  test('a slow upward drag, or one under two cells, does nothing', () => {
    const { out, swipe } = setup();
    swipe([100, 300, 0], [100, 150, 1000]);
    swipe([100, 300, 2000], [100, 260, 2040]);
    expect(out).toEqual([]);
  });
  test('a flick under two cells does not hard drop', () => {
    const { count, swipe } = setup();
    swipe([100, 100, 0], [100, 145, 40]);
    expect(count('hardDrop')).toBe(0);
  });
  test('a fast diagonal is not a hard drop', () => {
    const { count, swipe } = setup();
    swipe([100, 100, 0], [190, 200, 100]);
    expect(count('hardDrop')).toBe(0);
  });

  test('speed is judged at the release: fast then resting does not drop', () => {
    const { g, count, drag } = setup();
    drag([100, 100, 0], [100, 250, 100]);
    g.up(1, 100, 250, 300); // no move events while the finger rests
    expect(count('hardDrop')).toBe(0);
  });
  test('speed is judged at the release: slow then flicked does drop', () => {
    const { count, swipe } = setup();
    swipe([100, 100, 0], [100, 150, 1000], [100, 230, 1080]);
    expect(count('hardDrop')).toBe(1);
  });
  test('pulling up and then flicking down drops', () => {
    const { count, swipe } = setup();
    swipe([100, 200, 0], [100, 120, 500], [100, 200, 580]);
    expect(count('hardDrop')).toBe(1);
  });

  test('a horizontal drag that sags stays horizontal, even released fast', () => {
    const { out, swipe } = setup();
    swipe([0, 100, 0], [240, 170, 200]);
    expect(out).toEqual(Array(10).fill('right'));
  });
  test('a downward drag that drifts sideways stays vertical', () => {
    const { out, swipe } = setup();
    swipe([100, 0, 0], [170, 241, 1500]);
    expect(out).toEqual(Array(10).fill('softStep'));
  });
  test('stopping and turning down changes axis, without extra steps', () => {
    const { out, swipe } = setup();
    swipe([0, 0, 0], [50, 0, 300], [50, 0, 450], [50, 75, 1000]);
    expect(out).toEqual(['right', 'right', 'softStep', 'softStep', 'softStep']);
  });
  test('stopping and turning sideways changes axis, and the release does not drop', () => {
    const { out, swipe } = setup();
    swipe([0, 0, 0], [0, 50, 300], [0, 50, 450], [-75, 50, 600]);
    expect(out).toEqual(['softStep', 'softStep', 'left', 'left', 'left']);
  });
  test('drag across, then flick down in the same touch', () => {
    const { out, swipe } = setup();
    swipe([0, 0, 0], [200, 0, 600], [200, 0, 700], [200, 100, 800]);
    expect(out.at(-1)).toBe('hardDrop');
  });

  test('a second finger is ignored', () => {
    const { g, out } = setup();
    g.down(1, 0, 0, 0);
    g.down(2, 200, 0, 10);
    g.move(2, 300, 0, 20);
    g.up(2, 300, 0, 30);
    g.move(1, 25, 0, 400);
    g.up(1, 25, 0, 500);
    expect(out).toEqual(['right']);
  });
  test('cancel ends the gesture', () => {
    const { g, out, drag } = setup();
    drag([0, 0, 0], [0, 20, 20]);
    g.cancel();
    g.move(1, 0, 200, 60);
    g.up(1, 0, 200, 70);
    expect(out).toEqual([]);
    g.down(2, 0, 0, 100);
    g.up(2, 0, 0, 150);
    expect(out).toEqual(['rotateCW']);
  });
  test('cancelling from inside emit stops the rest of that move', () => {
    const out: string[] = [];
    const g: TouchGestures = new TouchGestures((c) => { out.push(c); g.cancel(); });
    g.down(1, 0, 0, 0);
    g.up(1, 0, 100, 50);
    expect(out).toEqual(['softStep']);
  });
});
