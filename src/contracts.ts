/** Interfaces between the engine, store, renderer and UI. */
import type { Cell, Piece, PieceType, Rotation } from './engine/pieces';

export type Skin = 'glaze' | 'wire';
export type Action = 'left' | 'right' | 'rotateCW' | 'rotateCCW' | 'hardDrop' | 'hold' | 'softStep';
export type Board = (PieceType | null)[][]; // board[y][x], y = 0 is the floor
export type TSpin = 'mini' | 'full' | null;

export interface Clearing { rows: number[]; elapsed: number; duration: number } // seconds

export type EngineEvent =
  | { type: 'spawn'; piece: Piece }
  | { type: 'move'; dx: number }
  /** dir: 1 clockwise, -1 counter-clockwise. from/to are whole pieces, so kicks are visible. */
  | { type: 'rotate'; dir: 1 | -1; from: Piece; to: Piece }
  | { type: 'hold' }
  | { type: 'lock'; piece: Piece; cells: Cell[]; hardDropRows: number }
  /** Sent on every lock that clears lines or is a T-spin. rows are board rows. */
  | { type: 'score'; lines: number; rows: number[]; points: number; tspin: TSpin; combo: number; backToBack: boolean; perfect: boolean }
  | { type: 'cleared' } // melt finished, rows removed
  | { type: 'level'; level: number }
  | { type: 'over' };

export interface EngineView {
  readonly board: Board;
  readonly active: Piece | null;
  readonly hold: PieceType | null;
  readonly holdUsed: boolean;
  readonly queue: readonly PieceType[];
  readonly clearing: Clearing | null;
  readonly score: number;
  readonly level: number;
  readonly lines: number;
  readonly over: boolean;
  /** Where the active piece would land. */
  ghost(): Piece | null;
  /** Returns an unsubscribe function. */
  on(listener: (e: EngineEvent) => void): () => void;
}

export interface EngineApi extends EngineView {
  softDrop: boolean;
  begin(): void;
  /** Returns whether anything happened. */
  act(action: Action): boolean;
  /** Advance by a fixed small step in seconds. */
  tick(dt: number): void;
}

export type LabelKey = 'hold' | 'next' | 'score' | 'scoreValue' | 'level' | 'levelValue' | 'lines' | 'linesValue' | 'buttons';
/** CSS pixels: left edge, vertical centre, font size. A missing label is not shown at this size. */
export interface Layout { mode: 'wide' | 'tall' | 'mini'; cell: number; labels: Partial<Record<LabelKey, { x: number; y: number; size: number }>> }

export interface SceneOptions { canvas: HTMLCanvasElement; engine: EngineView; skin: Skin; reducedMotion: boolean }
export interface SceneApi {
  /** CSS pixels. Refits the camera and returns where the HUD goes. */
  resize(width: number, height: number): Layout;
  setSkin(skin: Skin): void;
  /** Swap in a new game after a restart. */
  setEngine(engine: EngineView): void;
  /** Advance animation by dt seconds and draw. dt = 0 only redraws. */
  frame(dt: number): void;
  /** True while something still animates without the game running (smoke, settling). */
  readonly busy: boolean;
  /** CSS pixel position of a point given in board cells (x 0..10, y 0..20). */
  project(x: number, y: number): { x: number; y: number };
  dispose(): void;
}

export type Command = Action | 'softDrop' | 'pause' | 'restart' | 'skin' | 'music';
export type { Cell, Piece, PieceType, Rotation };
