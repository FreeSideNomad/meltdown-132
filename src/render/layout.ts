/**
 * Everything lives in cube units (the well is 10 x 20 around the origin) and the camera is fitted to the
 * box, so the game scales as one drawing. Three's maths needs no DOM, so this is testable as it is.
 */
import { Vector3, type PerspectiveCamera } from 'three';
import type { LabelKey, Layout } from '../contracts';

/** x, y, scale */
export type Spot = readonly [x: number, y: number, size: number];
export interface Plan {
  /** left, right, bottom, top */
  bounds: readonly [number, number, number, number];
  hold: Spot | null;
  next: readonly Spot[];
  labels: Partial<Record<LabelKey, Spot>>;
}

export const PLANS: Record<Layout['mode'], Plan> = {
  wide: {
    bounds: [-10.4, 10.4, -10.6, 12.2],
    hold: [-7.7, 6.9, .8],
    next: [[7.8, 6.9, .8], [7.8, 4, .8], [7.8, 1.1, .8]],
    labels: {
      hold: [-9.3, 8.9, .8], next: [6.3, 8.9, .8],
      score: [-9.3, 3.9, .8], scoreValue: [-9.3, 2.75, 1.25],
      level: [-9.3, .7, .8], levelValue: [-9.3, -.45, 1.25],
      lines: [-9.3, -2.5, .8], linesValue: [-9.3, -3.65, 1.25],
      buttons: [6.3, -8.6, .75],
    },
  },
  tall: {
    bounds: [-5.5, 5.5, -12.3, 17.1],
    hold: [-3.7, 13.8, .62],
    next: [[3.7, 13.8, .62]],
    labels: {
      hold: [-4.9, 15.6, .72], next: [2.7, 15.6, .72],
      score: [-1.7, 15.6, .72], scoreValue: [-1.7, 14.55, 1.1],
      level: [-1.7, 13.25, .6], levelValue: [.2, 13.25, .7],
      lines: [-1.7, 12.45, .6], linesValue: [.2, 12.45, .7],
      buttons: [-4.9, -11.5, .72],
    },
  },
  mini: {
    bounds: [-5.5, 5.5, -10.6, 15.8],
    hold: null, next: [],
    labels: { score: [-4.9, 14.9, .9], scoreValue: [-4.9, 13.45, 1.5] },
  },
};

export const chooseMode = (w: number, h: number): Layout['mode'] => w < 200 ? 'mini' : w / h > .78 ? 'wide' : 'tall';

const v = new Vector3();
export function toPixels(cam: PerspectiveCamera, w: number, h: number, x: number, y: number, z: number, out: { x: number; y: number }) {
  v.set(x, y, z).project(cam);
  out.x = (v.x + 1) * w / 2; out.y = (1 - v.y) * h / 2;
  return out;
}

/** Moves the camera so the plan for this size just fits, and returns where the lettering goes. */
export function fitCamera(cam: PerspectiveCamera, w: number, h: number): Layout {
  const mode = chooseMode(w, h), { bounds: [x0, x1, y0, y1], labels } = PLANS[mode];
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  cam.aspect = w / h; cam.updateProjectionMatrix();
  for (let i = 0, d = 50; i < 9; i++) {
    cam.position.set(cx + d * .13, cy + d * .09, d); cam.lookAt(cx, cy, 0); cam.updateMatrixWorld();
    let m = 0;
    for (const x of [x0, x1]) for (const y of [y0, y1]) { v.set(x, y, .6).project(cam); m = Math.max(m, Math.abs(v.x), Math.abs(v.y)); }
    d *= m * 1.01;
  }
  const at = (x: number, y: number) => toPixels(cam, w, h, x, y, 0, { x: 0, y: 0 });
  const cell = at(0, 0).y - at(0, 1).y, out: Layout = { mode, cell, labels: {} };
  // x is taken at mid height, so a column of labels stays straight despite the perspective.
  for (const [key, [x, y, size]] of Object.entries(labels) as [LabelKey, Spot][]) out.labels[key] = { x: at(x, cy).x, y: at(x, y).y, size: size * cell };
  return out;
}
