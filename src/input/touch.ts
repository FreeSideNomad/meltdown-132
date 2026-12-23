import type { Action } from '../contracts';

const SLOP = 10; // px a finger may wander and still be tapping; past it the axis locks
const TAP_MS = 250;
const WINDOW_MS = 80; // release speed is measured over this long
const FLICK = 0.5; // px per ms
const FLICK_CELLS = 2;
const STEADY = 1.5; // a flick is at least this much longer than it is wide
const PROGRESS = 8; // px along the locked axis that prove the finger has not turned
const TURN = 20; // px, or one cell if larger, across the locked axis that make a turn

interface Point { x: number; y: number }
interface Sample extends Point { t: number }

interface Gesture {
  id: number;
  start: Sample;
  axis: 'x' | 'y' | null;
  /** Where the last step was emitted. */
  anchor: Point;
  /** Where the finger last made progress along the axis. */
  corner: Point;
  /** Highest and lowest points since the axis was locked: where a flick would have begun. */
  top: Point;
  bottom: Point;
  /** The last WINDOW_MS, plus one older sample to interpolate from. */
  recent: Sample[];
}

/** Turns one finger's movement into game actions. Positions in CSS px, times in ms. */
export class TouchGestures {
  /** CSS px per board cell. */
  cell = 24;
  private gesture: Gesture | null = null;

  constructor(private readonly emit: (c: Action | 'softStep') => void) {}

  down(id: number, x: number, y: number, t: number): void {
    if (this.gesture && this.gesture.id !== id) return;
    const p = { x, y, t };
    this.gesture = { id, start: p, axis: null, anchor: { x, y }, corner: p, top: p, bottom: p, recent: [p] };
  }

  move(id: number, x: number, y: number, t: number): void {
    const g = this.gesture;
    if (g?.id !== id) return;
    const p = { x, y, t };
    g.recent.push(p);
    while (g.recent[1] && g.recent[1].t <= t - WINDOW_MS) g.recent.shift();

    this.chooseAxis(g, p);
    if (g.axis === 'x') this.stepAcross(g, x);
    else if (g.axis === 'y') this.stepDown(g, p);
  }

  up(id: number, x: number, y: number, t: number): void {
    this.move(id, x, y, t);
    const g = this.gesture;
    if (g?.id !== id) return;
    this.gesture = null;

    if (!g.axis) {
      if (t - g.start.t < TAP_MS) this.emit('rotateCW');
    } else if (g.axis === 'y') {
      const speed = releaseSpeed(g, y, t);
      if (speed >= FLICK && this.isFlick(g.top, { x, y })) this.emit('hardDrop');
      else if (speed <= -FLICK && this.isFlick(g.bottom, { x, y })) this.emit('hold');
    }
  }

  cancel(): void {
    this.gesture = null;
  }

  private chooseAxis(g: Gesture, p: Point): void {
    if (!g.axis) {
      const dx = Math.abs(p.x - g.start.x);
      const dy = Math.abs(p.y - g.start.y);
      if (Math.hypot(dx, dy) < SLOP) return;
      g.axis = dx > dy ? 'x' : 'y';
      g.corner = p;
      return;
    }
    const other = g.axis === 'x' ? 'y' : 'x';
    const along = Math.abs(p[g.axis] - g.corner[g.axis]);
    const across = Math.abs(p[other] - g.corner[other]);
    if (along > PROGRESS) {
      g.corner = p; // still going the same way, so any drift so far is forgiven
    } else if (across >= Math.max(TURN, this.cell) && across > 2 * along) {
      g.axis = other;
      g.anchor = { x: g.corner.x, y: g.corner.y };
      g.top = g.bottom = g.corner;
      g.corner = p;
    }
  }

  private stepAcross(g: Gesture, x: number): void {
    const cell = Math.max(1, this.cell);
    // The emit callback may cancel the gesture, hence the identity check.
    while (this.gesture === g && Math.abs(x - g.anchor.x) >= cell) {
      const dir = Math.sign(x - g.anchor.x);
      g.anchor.x += dir * cell;
      this.emit(dir > 0 ? 'right' : 'left');
    }
  }

  private stepDown(g: Gesture, p: Point): void {
    const cell = Math.max(1, this.cell);
    if (p.y < g.top.y) g.top = p;
    if (p.y > g.bottom.y) g.bottom = p;
    // Moving back up emits nothing, but the next step down counts from there.
    g.anchor.y = Math.min(g.anchor.y, p.y);
    while (this.gesture === g && p.y - g.anchor.y >= cell) {
      g.anchor.y += cell;
      this.emit('softStep');
    }
  }

  private isFlick(from: Point, to: Point): boolean {
    const dy = Math.abs(to.y - from.y);
    return dy >= FLICK_CELLS * this.cell && dy >= STEADY * Math.abs(to.x - from.x);
  }
}

/** Vertical speed over the last WINDOW_MS in px per ms, positive downwards. */
function releaseSpeed(g: Gesture, y: number, t: number): number {
  const since = Math.max(t - WINDOW_MS, g.start.t);
  const [a, b] = g.recent;
  if (!a || !b) return 0;
  // Where the finger was at `since`. A resting finger sends no events, so there may be no sample near it.
  const k = a.t < since && b.t > a.t ? (since - a.t) / (b.t - a.t) : 0;
  return (y - (a.y + (b.y - a.y) * k)) / Math.max(1, t - since);
}
