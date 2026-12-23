type Dir = 'left' | 'right';

/** Seconds a direction is held before it repeats, and between repeats. */
export const DELAY = 0.167;
export const INTERVAL = 0.033;

const EPSILON = 1e-9; // summed frame times land a hair off the exact moment

/** Auto-repeat for held directions. The caller makes the first move on press. */
export class Repeater {
  private held: Dir[] = []; // oldest first; the last one repeats
  private wait = 0; // seconds until the next repeat

  press(dir: Dir): void {
    if (this.held.includes(dir)) return;
    this.held.push(dir);
    this.wait = DELAY;
  }

  release(dir: Dir): void {
    if (this.held.at(-1) === dir) this.wait = DELAY;
    this.held = this.held.filter((d) => d !== dir);
  }

  reset(): void {
    this.held = [];
  }

  tick(dt: number): Dir[] {
    const dir = this.held.at(-1);
    const out: Dir[] = [];
    if (!dir) return out;
    this.wait -= dt;
    while (this.wait <= EPSILON) {
      out.push(dir);
      this.wait += INTERVAL;
    }
    return out;
  }
}
