import type { Board, TSpin } from '../contracts';
import { isFilled } from './board';
import type { Cell, Piece, Rotation } from './pieces';

// Indexed by lines cleared.
const PLAIN = [0, 100, 300, 500, 800];
const FULL = [400, 800, 1200, 1600];
const MINI = [100, 200, 400, 1600]; // the rules define no mini triple; it scores as a full one
const PERFECT = [0, 800, 1200, 1800, 2000];
const PERFECT_BACK_TO_BACK_FOUR = 3200;

/** Corners around the T's centre, clockwise from top left. Rotation r points at corners r and r + 1. */
const CORNERS: Cell[] = [[-1, 1], [1, 1], [1, -1], [-1, -1]];

/** `rotation` is set only if the last thing the piece did was turn; `kick` is the 0-based try that fitted. */
export function tspinOf(board: Board, piece: Piece, rotation: { kick: number } | null): TSpin {
  if (piece.type !== 'T' || !rotation) return null;
  const filled = CORNERS.map(([dx, dy]) => isFilled(board, piece.x + 1 + dx, piece.y + 1 + dy));
  if (filled.filter(Boolean).length < 3) return null;
  const front = (r: Rotation) => filled[r]! && filled[(r + 1) % 4]!;
  return rotation.kick === 4 || front(piece.rot) ? 'full' : 'mini';
}

/** Clears that build a back-to-back chain. */
export const isDifficult = (lines: number, tspin: TSpin) => lines === 4 || (lines > 0 && tspin !== null);

/** `backToBack`: this clear continues a chain. `combo`: 0 for the first clear in a row. */
export function pointsFor(c: { lines: number; tspin: TSpin; level: number; combo: number; backToBack: boolean; perfect: boolean }): number {
  const base = (c.tspin === 'full' ? FULL : c.tspin === 'mini' ? MINI : PLAIN)[c.lines]!;
  const perfect = !c.perfect ? 0 : c.backToBack && c.lines === 4 ? PERFECT_BACK_TO_BACK_FOUR : PERFECT[c.lines]!;
  return (base * (c.backToBack ? 1.5 : 1) + 50 * c.combo + perfect) * c.level;
}
