import type { Action, Board, Clearing, EngineApi, EngineEvent } from '../contracts';
import { createBag } from './bag';
import { createBoard, dropDistance, fits, fullRows, isPerfect, place, removeRows, shifted, VISIBLE_ROWS } from './board';
import { LOCK_SECONDS, MAX_LOCK_RESTARTS, meltSeconds, secondsPerRow, SOFT_DROP_FACTOR } from './gravity';
import { kicksFor, turn } from './kicks';
import { cellsOf, shapeOf, type Piece, type PieceType } from './pieces';
import { isDifficult, pointsFor, tspinOf } from './scoring';

const QUEUE_LENGTH = 5;
const MAX_BUFFERED = 8;
const EPSILON = 1e-9; // absorbs rounding when many small steps are added up

const lowestRow = (piece: Piece) => Math.min(...cellsOf(piece).map(c => c[1]));

/** Pieces are never modified, only replaced, so events and views can keep them. */
export class Engine implements EngineApi {
  board: Board = createBoard();
  active: Piece | null = null;
  hold: PieceType | null = null;
  holdUsed = false;
  queue: PieceType[];
  clearing: Clearing | null = null;
  score = 0;
  lines = 0;
  over = false;
  softDrop = false;
  /** The next four-line or T-spin clear scores x1.5. */
  backToBack = false;

  private readonly startLevel: number;
  private readonly deal: () => PieceType;
  private readonly listeners = new Set<(e: EngineEvent) => void>();
  private buffer: Action[] = [];
  private combo = -1;
  /** Set while the active piece's last successful action is a rotation. */
  private lastRotation: { kick: number } | null = null;
  /** Part of a row fallen so far. */
  private fallen = 0;
  private lockTime = 0;
  private restarts = 0;
  private touched = false;
  private lowest = Infinity;

  constructor({ seed = Math.floor(Math.random() * 2 ** 32), startLevel = 1 }: { seed?: number; startLevel?: number } = {}) {
    this.startLevel = startLevel;
    this.deal = createBag(seed);
    this.queue = Array.from({ length: QUEUE_LENGTH }, () => this.deal());
  }

  get level() { return this.startLevel + Math.floor(this.lines / 10); }

  on(listener: (e: EngineEvent) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  ghost(): Piece | null {
    return this.active && shifted(this.active, 0, -dropDistance(this.board, this.active));
  }

  begin() {
    if (!this.active && !this.clearing && !this.over) this.spawn(this.takeNext());
  }

  act(action: Action): boolean {
    if (this.over) return false;
    if (this.clearing) {
      if (action === 'hardDrop' || action === 'softStep' || this.buffer.length >= MAX_BUFFERED) return false;
      this.buffer.push(action);
      return true;
    }
    if (!this.active) return false;
    switch (action) {
      case 'left': return this.move(this.active, -1);
      case 'right': return this.move(this.active, 1);
      case 'rotateCW': return this.rotate(this.active, 1);
      case 'rotateCCW': return this.rotate(this.active, -1);
      case 'hold': return this.swapHold(this.active);
      case 'softStep': return this.softStep(this.active);
      case 'hardDrop': return this.hardDrop(this.active);
    }
  }

  tick(dt: number) {
    if (this.over) return;
    if (this.clearing) {
      this.clearing.elapsed += dt;
      if (this.clearing.elapsed >= this.clearing.duration - EPSILON) this.finishClearing(this.clearing.rows);
      return;
    }
    if (!this.active) return;
    if (this.settle(this.active)) {
      this.fallen = 0;
      this.lockTime += dt;
      if (this.restarts >= MAX_LOCK_RESTARTS || this.lockTime >= LOCK_SECONDS - EPSILON) this.lock(this.active, 0);
    } else this.applyGravity(this.active, dt);
  }

  private emit(event: EngineEvent) { for (const listener of this.listeners) listener(event); }

  private takeNext(): PieceType {
    this.queue.push(this.deal());
    return this.queue.shift()!;
  }

  private spawn(type: PieceType) {
    const bottom = Math.min(...shapeOf(type, 0).map(c => c[1]));
    const piece: Piece = { type, rot: 0, x: type === 'O' ? 4 : 3, y: VISIBLE_ROWS - bottom };
    this.lastRotation = null;
    this.fallen = this.lockTime = this.restarts = 0;
    this.touched = false;
    this.lowest = Infinity;
    if (!fits(this.board, piece)) return this.end();
    const lower = shifted(piece, 0, -1);
    this.active = fits(this.board, lower) ? lower : piece;
    this.settle(this.active);
    this.emit({ type: 'spawn', piece: this.active });
  }

  private end() {
    this.active = null;
    this.over = true;
    this.buffer = [];
    this.emit({ type: 'over' });
  }

  /** Notes how low the piece has been, and returns whether it stands on something. */
  private settle(piece: Piece): boolean {
    const row = lowestRow(piece);
    if (row < this.lowest) {
      this.lowest = row;
      this.restarts = this.lockTime = 0;
    }
    const grounded = !fits(this.board, shifted(piece, 0, -1));
    if (grounded) this.touched = true;
    return grounded;
  }

  private applyGravity(piece: Piece, dt: number) {
    this.fallen += dt / secondsPerRow(this.level) * (this.softDrop ? SOFT_DROP_FACTOR : 1);
    const rows = Math.min(Math.floor(this.fallen + EPSILON), dropDistance(this.board, piece));
    if (!rows) return;
    this.fallen = Math.max(0, this.fallen - rows);
    if (this.softDrop) this.score += rows;
    this.lower(piece, rows);
  }

  private lower(piece: Piece, rows: number) {
    this.lastRotation = null;
    this.active = shifted(piece, 0, -rows);
    this.settle(this.active);
  }

  private softStep(piece: Piece): boolean {
    if (!dropDistance(this.board, piece)) return false;
    this.fallen = 0;
    this.score += 1;
    this.lower(piece, 1);
    return true;
  }

  /** Puts the piece where the player moved it and restarts the lock timer if allowed. */
  private reposition(piece: Piece) {
    this.active = piece;
    if (this.touched && this.restarts < MAX_LOCK_RESTARTS) {
      this.restarts++;
      this.lockTime = 0;
    }
    this.settle(piece);
  }

  private move(piece: Piece, dx: 1 | -1): boolean {
    const to = shifted(piece, dx, 0);
    if (!fits(this.board, to)) return false;
    this.lastRotation = null;
    this.reposition(to);
    this.emit({ type: 'move', dx });
    return true;
  }

  private rotate(from: Piece, dir: 1 | -1): boolean {
    const turned: Piece = { ...from, rot: turn(from.rot, dir) };
    const tries = kicksFor(from.type, from.rot, dir).map(([dx, dy]) => shifted(turned, dx, dy));
    const kick = tries.findIndex(p => fits(this.board, p));
    if (kick < 0) return false;
    const to = tries[kick]!;
    this.lastRotation = { kick };
    this.reposition(to);
    this.emit({ type: 'rotate', dir, from, to });
    return true;
  }

  private swapHold(piece: Piece): boolean {
    if (this.holdUsed) return false;
    const next = this.hold ?? this.takeNext();
    this.hold = piece.type;
    this.holdUsed = true;
    this.emit({ type: 'hold' });
    this.spawn(next);
    return true;
  }

  private hardDrop(piece: Piece): boolean {
    const rows = dropDistance(this.board, piece);
    if (rows) this.lastRotation = null;
    this.score += 2 * rows;
    this.lock(shifted(piece, 0, -rows), rows);
    return true;
  }

  /** All state is up to date before the first event goes out, except for the piece that spawns next. */
  private lock(piece: Piece, hardDropRows: number) {
    const cells = cellsOf(piece), level = this.level;
    const tspin = tspinOf(this.board, piece, this.lastRotation);
    place(this.board, piece);
    this.active = null;
    this.holdUsed = false;
    const locked: EngineEvent = { type: 'lock', piece, cells, hardDropRows };
    if (cells.every(([, y]) => y >= VISIBLE_ROWS)) {
      this.emit(locked);
      return this.end();
    }

    const rows = fullRows(this.board), lines = rows.length;
    const difficult = isDifficult(lines, tspin), backToBack = difficult && this.backToBack;
    const perfect = lines > 0 && isPerfect(this.board);
    this.combo = lines ? this.combo + 1 : -1;
    const combo = Math.max(0, this.combo);
    const points = pointsFor({ lines, tspin, level, combo, backToBack, perfect });
    this.score += points;
    this.lines += lines;
    if (lines) {
      this.backToBack = difficult;
      this.clearing = { rows, elapsed: 0, duration: meltSeconds(level) };
    }

    this.emit(locked);
    if (lines || tspin) this.emit({ type: 'score', lines, rows, points, tspin, combo, backToBack, perfect });
    if (this.level !== level) this.emit({ type: 'level', level: this.level });
    if (!lines) this.spawn(this.takeNext());
  }

  private finishClearing(rows: number[]) {
    removeRows(this.board, rows);
    this.clearing = null;
    this.emit({ type: 'cleared' });
    this.spawn(this.takeNext());
    const pressed = this.buffer;
    this.buffer = [];
    for (const action of pressed) this.act(action);
  }
}
