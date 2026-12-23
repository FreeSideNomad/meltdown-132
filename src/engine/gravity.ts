export const SOFT_DROP_FACTOR = 20;
export const LOCK_SECONDS = 0.5;
export const MAX_LOCK_RESTARTS = 15;

/** Fall speed stops rising at level 20. */
export function secondsPerRow(level: number): number {
  const n = Math.min(level, 20) - 1;
  return (0.8 - 0.007 * n) ** n;
}

/** 0.9 s at level 1, falling evenly to 0.3 s at level 15 and beyond. */
export const meltSeconds = (level: number) => 0.9 - 0.6 * (Math.min(level, 15) - 1) / 14;
