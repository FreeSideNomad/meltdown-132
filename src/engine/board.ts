import type { Board } from '../contracts';
import { cellsOf, type Piece } from './pieces';

export const COLS = 10;
export const VISIBLE_ROWS = 20;
/** Includes the hidden rows above the visible ones. */
export const ROWS = 40;

const emptyRow = (): Board[number] => Array(COLS).fill(null);
export const createBoard = (): Board => Array.from({ length: ROWS }, emptyRow);

/** Everything outside the board counts as filled. */
export const isFilled = (board: Board, x: number, y: number) => board[y]?.[x] !== null;
export const fits = (board: Board, piece: Piece) => cellsOf(piece).every(([x, y]) => !isFilled(board, x, y));

export const shifted = (piece: Piece, dx: number, dy: number): Piece => ({ ...piece, x: piece.x + dx, y: piece.y + dy });

/** How many rows the piece can fall. */
export function dropDistance(board: Board, piece: Piece): number {
  let rows = 0;
  while (fits(board, shifted(piece, 0, -rows - 1))) rows++;
  return rows;
}

export function place(board: Board, piece: Piece): void {
  for (const [x, y] of cellsOf(piece)) board[y]![x] = piece.type;
}

const isFull = (row: Board[number]) => row.every(c => c !== null);

/** Full rows, lowest first. */
export const fullRows = (board: Board): number[] => board.flatMap((row, y) => (isFull(row) ? [y] : []));

/** True when nothing would be left after removing the full rows. */
export const isPerfect = (board: Board) => board.every(row => isFull(row) || row.every(c => c === null));

/** Removes rows (lowest first) in place; the stack above comes down. */
export function removeRows(board: Board, rows: readonly number[]): void {
  for (const y of rows.toReversed()) {
    board.splice(y, 1);
    board.push(emptyRow());
  }
}
