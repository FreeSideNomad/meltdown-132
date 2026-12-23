export const PIECES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'] as const;
export type PieceType = (typeof PIECES)[number];
/** 0 = as spawned, 1 = clockwise, 2 = upside down, 3 = counter-clockwise. */
export type Rotation = 0 | 1 | 2 | 3;
export type Cell = readonly [x: number, y: number];
/** x, y is the bottom-left corner of the piece's rotation box; y points up. */
export interface Piece { type: PieceType; rot: Rotation; x: number; y: number }

const SHAPES: Record<PieceType, { size: number; cells: Cell[] }> = {
  I: { size: 4, cells: [[0, 2], [1, 2], [2, 2], [3, 2]] },
  O: { size: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  T: { size: 3, cells: [[0, 1], [1, 1], [2, 1], [1, 2]] },
  S: { size: 3, cells: [[0, 1], [1, 1], [1, 2], [2, 2]] },
  Z: { size: 3, cells: [[0, 2], [1, 2], [1, 1], [2, 1]] },
  J: { size: 3, cells: [[0, 2], [0, 1], [1, 1], [2, 1]] },
  L: { size: 3, cells: [[2, 2], [0, 1], [1, 1], [2, 1]] },
};

export const sizeOf = (type: PieceType) => SHAPES[type].size;

const turned = Object.fromEntries(PIECES.map(type => {
  const { size, cells } = SHAPES[type], all: Cell[][] = [cells];
  for (let r = 1; r < 4; r++) all.push(all[r - 1]!.map(([x, y]) => [y, size - 1 - x] as const));
  return [type, all];
})) as unknown as Record<PieceType, Cell[][]>;

/** Cells inside the rotation box. */
export const shapeOf = (type: PieceType, rot: Rotation): readonly Cell[] => turned[type][rot]!;
/** Cells on the board. */
export const cellsOf = (p: Piece): Cell[] => shapeOf(p.type, p.rot).map(([x, y]) => [x + p.x, y + p.y] as const);
