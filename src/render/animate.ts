/** Timing curves and small animation states. Pure: no Three.js, no DOM. */
export const TURN = .17, SETTLE = .06;

export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
export const ease = (t: number) => t < .5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
/** Share of the remaining distance to cover in dt when gliding to a target. */
export const glide = (dt: number) => 1 - Math.exp(-dt * 24);

/**
 * The turn still to be shown. The engine's piece is already in its new orientation, so the piece is
 * drawn turned back by `angle`, which eases to 0. A new turn adds to what is left of the previous one.
 */
export class Turn {
  angle = 0;
  /** 0..1: how far the piece is out of the well. */
  lift = 0;
  /** Sideways lean, signed by direction. */
  yaw = 0;
  private t = 1; private dir = 1;
  private angle0 = 0; private lift0 = 0; private yaw0 = 0;

  get active() { return this.t < 1; }
  start(dir: 1 | -1) {
    this.angle0 = this.angle += dir * Math.PI / 2;
    this.lift0 = this.lift; this.yaw0 = this.yaw;
    this.dir = dir; this.t = 0;
  }
  step(dt: number) {
    if (this.t >= 1) return;
    this.t += dt / TURN;
    if (this.t >= 1) return this.reset();
    const left = 1 - ease(this.t), arc = Math.sin(Math.PI * this.t);
    this.angle = this.angle0 * left;
    this.lift = this.lift0 * left + (1 - .7 * this.lift0) * arc;
    this.yaw = this.yaw0 * left + (this.dir - .7 * this.yaw0) * arc;
  }
  reset() { this.t = 1; this.angle = this.lift = this.yaw = 0; }
}

/** Share of the piece's visual offset that is left t seconds after it locked. */
export const settleLeft = (t: number) => { const k = clamp01(1 - t / SETTLE); return k * k; };

/** Watches frame times and says when to give up some detail. */
export class Quality {
  /** 0 full, 1 no shadows, 2 also half the smoke, 3 also one pixel per CSS pixel. */
  level = 0;
  private sum = 0; private count = 0;
  /** Returns true when the level has just changed. */
  sample(dt: number): boolean {
    if (dt <= 0 || dt > .1 || this.level === 3) return false;
    this.sum += dt;
    if (++this.count < 60) return false;
    const slow = this.sum / this.count > .022;
    this.sum = this.count = 0;
    if (slow) this.level++;
    return slow;
  }
}
