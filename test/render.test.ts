import { describe, expect, test } from 'bun:test';
import { PerspectiveCamera } from 'three';
import { Quality, Turn, settleLeft, SETTLE, TURN } from '../src/render/animate';
import { chooseMode, fitCamera, PLANS, toPixels } from '../src/render/layout';
import { heatAt, meltAt, sinkOf, smokeBetween } from '../src/render/melt';

describe('layout', () => {
  test('mode follows shape and width', () => {
    expect(chooseMode(1200, 800)).toBe('wide');
    expect(chooseMode(400, 500)).toBe('wide');
    expect(chooseMode(340, 700)).toBe('tall');
    expect(chooseMode(199, 100)).toBe('mini');
    expect(chooseMode(200, 400)).toBe('tall');
  });
  test('labels and previews per mode', () => {
    expect(PLANS.wide.next.length).toBe(3);
    expect(PLANS.tall.next.length).toBe(1);
    expect(PLANS.mini.next.length).toBe(0);
    expect(PLANS.mini.hold).toBeNull();
    expect(Object.keys(PLANS.mini.labels).sort()).toEqual(['score', 'scoreValue']);
    expect(PLANS.wide.labels.buttons).toEqual([6.3, -8.6, .75]);
    expect(PLANS.tall.labels.buttons).toEqual([-4.9, -11.5, .72]);
  });
  for (const [w, h] of [[1200, 700], [640, 420], [400, 500], [340, 700], [240, 400], [160, 320], [190, 90], [2400, 300], [220, 1200]] as const)
    test(`nothing is clipped at ${w}x${h}`, () => {
      const cam = new PerspectiveCamera(26, 1, 1, 300), layout = fitCamera(cam, w, h), out = { x: 0, y: 0 };
      const inside = (x: number, y: number, z: number) => {
        toPixels(cam, w, h, x, y, z, out);
        expect(out.x).toBeGreaterThanOrEqual(0); expect(out.x).toBeLessThanOrEqual(w);
        expect(out.y).toBeGreaterThanOrEqual(0); expect(out.y).toBeLessThanOrEqual(h);
      };
      // The well, plus the two rows above it.
      for (const x of [-5, 5]) for (const y of [-10, 12]) for (const z of [-.6, .5]) inside(x, y, z);
      for (const { x, y, size } of Object.values(layout.labels)) {
        expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(w);
        expect(y - size / 2).toBeGreaterThanOrEqual(0); expect(y + size / 2).toBeLessThanOrEqual(h);
      }
      expect(layout.cell).toBeGreaterThan(0);
    });
  test('scales as one drawing', () => {
    const cam = new PerspectiveCamera(26, 1, 1, 300), a = fitCamera(cam, 400, 300), b = fitCamera(cam, 1200, 900);
    expect(b.cell / a.cell).toBeCloseTo(3, 6);
    expect(b.labels.lines!.y / a.labels.lines!.y).toBeCloseTo(3, 6);
  });
});

describe('melt', () => {
  test('heat first, then a monotonic melt', () => {
    expect(meltAt(0)).toBe(0); expect(meltAt(.25)).toBe(0); expect(meltAt(1)).toBe(1); expect(meltAt(2)).toBe(1);
    expect(heatAt(0)).toBe(0); expect(heatAt(.3)).toBe(1); expect(heatAt(.9)).toBe(1);
    for (let p = 0, last = 0; p <= 1; p += .01) { const m = meltAt(p); expect(m).toBeGreaterThanOrEqual(last); last = m; }
  });
  for (const rows of [[0], [0, 1, 2, 3], [1, 3], [4, 2, 7]])
    test(`no gaps or overlaps with full rows ${rows}`, () => {
      for (const p of [0, .3, .5, .8, 1]) {
        const m = meltAt(p);
        for (let y = 0; y < 12; y++) {
          const top = y - sinkOf(y, rows, m) + (rows.includes(y) ? 1 - m : 1);
          expect(top).toBeCloseTo(y + 1 - sinkOf(y + 1, rows, m), 9);
        }
      }
      expect(sinkOf(12, rows, 1)).toBe(rows.length); // finished: exactly where the engine puts them
    });
  test('the same amount of smoke at any duration and frame rate', () => {
    const total = (frames: number) => { let s = 0; for (let i = 0; i < frames; i++) s += smokeBetween(2, i / frames, (i + 1) / frames); return s; };
    expect(total(54)).toBeCloseTo(total(18), 6);
    expect(smokeBetween(1, .92, 1)).toBe(0);
    expect(smokeBetween(4, 0, 1)).toBeGreaterThan(smokeBetween(1, 0, 1));
  });
});

describe('rotation', () => {
  const Q = Math.PI / 2;
  test('unwinds a quarter turn in TURN seconds', () => {
    const t = new Turn(); t.start(1);
    expect(t.angle).toBeCloseTo(Q); expect(t.lift).toBeCloseTo(0);
    t.step(TURN / 2);
    expect(t.angle).toBeCloseTo(Q / 2); expect(t.lift).toBeCloseTo(1); expect(t.yaw).toBeCloseTo(1);
    t.step(TURN / 2);
    expect(t.angle).toBe(0); expect(t.lift).toBe(0); expect(t.yaw).toBe(0); expect(t.active).toBe(false);
  });
  test('fast turns accumulate without a snap in angle, lift or lean', () => {
    const t = new Turn(); let cells = 0; // the drawn angle is that of the cells plus what remains
    const drawn = () => -cells * Q + t.angle;
    for (const dir of [1, 1, 1, -1, -1, 1] as const) {
      const before = [drawn(), t.lift, t.yaw];
      t.start(dir); cells += dir;
      expect(drawn()).toBeCloseTo(before[0]!); expect(t.lift).toBeCloseTo(before[1]!); expect(t.yaw).toBeCloseTo(before[2]!);
      for (let i = 0; i < 3; i++) { const a = t.lift; t.step(1 / 120); expect(Math.abs(t.lift - a)).toBeLessThan(.25); expect(t.lift).toBeLessThan(1.2); }
    }
    t.step(1); expect(drawn()).toBeCloseTo(-2 * Q);
  });
});

test('settling starts at the old offset and ends at rest', () => {
  expect(settleLeft(0)).toBe(1);
  expect(settleLeft(SETTLE)).toBe(0); expect(settleLeft(1)).toBe(0);
  for (let t = 0; t < SETTLE; t += .005) expect(settleLeft(t + .005)).toBeLessThan(settleLeft(t));
});

describe('quality', () => {
  const run = (q: Quality, dt: number, n: number) => { let drops = 0; for (let i = 0; i < n; i++) if (q.sample(dt)) drops++; return drops; };
  test('steps down once per slow window, three times at most', () => {
    const q = new Quality();
    expect(run(q, .03, 59)).toBe(0); expect(run(q, .03, 1)).toBe(1); expect(q.level).toBe(1);
    expect(run(q, .03, 600)).toBe(2); expect(q.level).toBe(3);
  });
  test('ignores redraws, stalls and fast frames', () => {
    const q = new Quality();
    expect(run(q, 0, 200) + run(q, .5, 200) + run(q, 1 / 60, 600)).toBe(0);
  });
});
