/** The line melt as functions of progress p = elapsed / duration. */
import { clamp01, ease } from './animate';

/** 0..1: how hot the full rows are. */
export const heatAt = (p: number) => clamp01(p / .3);
/** 0..1: how much of a full row's height is gone. The first quarter only heats. */
export const meltAt = (p: number) => ease(clamp01((p - .25) / .75));
/** How far row y has sunk: every full row below it gives way by the melted height. */
export function sinkOf(y: number, rows: readonly number[], melt: number) {
  let below = 0;
  for (let i = 0; i < rows.length; i++) if (rows[i]! < y) below++;
  return below * melt;
}
/** Puffs of smoke to emit between two points of progress; independent of the duration. */
export const smokeBetween = (rows: number, from: number, to: number) =>
  Math.max(0, Math.min(to, .92) - Math.min(from, .92)) * 1.15 * (130 + 40 * rows);
