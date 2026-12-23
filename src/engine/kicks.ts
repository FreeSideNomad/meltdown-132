import type { Cell, PieceType, Rotation } from './pieces';

/** Clockwise turns by starting rotation, tries 1-5. The reverse turn uses the same offsets negated. */
const JLSTZ: Record<Rotation, Cell[]> = {
  0: [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  1: [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  2: [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  3: [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
};
const I: Record<Rotation, Cell[]> = {
  0: [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  1: [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  2: [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  3: [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
};

export const turn = (rot: Rotation, dir: 1 | -1) => ((rot + dir + 4) % 4) as Rotation;

/** Offsets to try in order when turning a piece away from `from`. */
export function kicksFor(type: PieceType, from: Rotation, dir: 1 | -1): readonly Cell[] {
  if (type === 'O') return [[0, 0]];
  const table = type === 'I' ? I : JLSTZ;
  return dir === 1 ? table[from] : table[turn(from, -1)].map(([x, y]) => [-x, -y] as const);
}
