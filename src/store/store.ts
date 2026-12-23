import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Action, EngineApi, EngineEvent, Skin } from '../contracts';
import { Engine } from '../engine/game';
import { Repeater } from '../input/repeat';

export type Status = 'idle' | 'playing' | 'paused' | 'over';
export type GameEvent = EngineEvent | { type: 'start' };
export interface Praise { id: number; text: string; points: number; row: number }

export interface GameState {
  engine: EngineApi;
  status: Status;
  skin: Skin;
  score: number;
  level: number;
  lines: number;
  best: number;
  /** null until a soundtrack add-on attaches; then whether music is on. */
  music: boolean | null;
  /** The latest scoring move, shown over the board for a moment. */
  praise: Praise | null;
  start(): void;
  pause(): void;
  resume(): void;
  /** Back to the title screen. */
  reset(): void;
  setSkin(skin: Skin): void;
  setMusic(on: boolean | null): void;
  setStartLevel(level: number): void;
  press(key: Action | 'softDrop'): void;
  release(key: Action | 'softDrop'): void;
  /** Move the game on by real time, in seconds. */
  advance(dt: number): void;
  listen(fn: (e: GameEvent) => void): () => void;
}
export type GameStore = StoreApi<GameState>;

export interface GameStoreOptions {
  startLevel?: number;
  skin?: Skin;
  storageKey?: string;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  seed?: number;
}

const STEP = 1 / 120;
const LINES = ['', 'Single', 'Double', 'Triple', 'Four lines'];
const clampLevel = (n: number | undefined) => Math.min(20, Math.max(1, Math.floor(n || 1)));

export function describeScore(e: Extract<EngineEvent, { type: 'score' }>): string {
  const spin = e.tspin === 'full' ? 'T-spin' : e.tspin === 'mini' ? 'Mini T-spin' : '';
  const line = LINES[e.lines]!;
  const main = spin ? (line ? `${spin} ${line.toLowerCase()}` : spin) : line;
  return [e.perfect && 'Perfect clear', e.backToBack && 'Back-to-back', main, e.combo > 0 && `Combo ${e.combo}`].filter(Boolean).join(', ');
}

export function createGameStore(o: GameStoreOptions = {}): GameStore {
  const key = o.storageKey || 'meltdown-best';
  // Reading window.localStorage can itself throw, so look it up inside the guards.
  const storage = () => o.storage ?? globalThis.localStorage;
  const loadBest = () => { try { const n = Number(storage().getItem(key)); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; } catch { return 0; } };
  const saveBest = (n: number) => { try { storage().setItem(key, String(n)); } catch { /* the score is simply not kept */ } };

  const listeners = new Set<(e: GameEvent) => void>();
  const tell = (e: GameEvent) => listeners.forEach(fn => fn(e));
  const repeat = new Repeater();
  let startLevel = clampLevel(o.startLevel), left = 0, praiseId = 0;

  return createStore<GameState>((set, get) => {
    const newEngine = () => {
      const engine: EngineApi = new Engine({ seed: o.seed, startLevel });
      engine.on(e => {
        if (e.type === 'score') set({ praise: { id: ++praiseId, text: describeScore(e), points: e.points, row: e.rows[0] ?? 10 } });
        if (e.type === 'over') {
          const best = Math.max(get().best, engine.score);
          if (best > get().best) saveBest(best);
          set({ status: 'over', best });
        }
        sync(engine);
        tell(e);
      });
      return engine;
    };
    const sync = (e: EngineApi) => {
      const s = get();
      if (s.score !== e.score || s.level !== e.level || s.lines !== e.lines) set({ score: e.score, level: e.level, lines: e.lines });
    };
    const letGo = () => { repeat.reset(); left = 0; get().engine.softDrop = false; };
    const fresh = (status: Status) => { letGo(); const engine = newEngine(); set({ engine, status, score: 0, lines: 0, level: startLevel, praise: null }); };

    return {
      engine: newEngine(), status: 'idle', skin: o.skin ?? 'glaze', score: 0, level: startLevel, lines: 0, best: loadBest(), music: null, praise: null,
      start() { fresh('playing'); tell({ type: 'start' }); get().engine.begin(); },
      pause() { if (get().status === 'playing') { letGo(); set({ status: 'paused' }); } },
      resume() { if (get().status === 'paused') set({ status: 'playing' }); },
      reset() { fresh('idle'); },
      setSkin(skin) { set({ skin }); },
      setMusic(music) { set({ music }); },
      setStartLevel(n) { startLevel = clampLevel(n); if (get().status === 'idle') fresh('idle'); },
      press(k) {
        const { engine, status } = get();
        if (status !== 'playing') return;
        if (k === 'softDrop') { engine.softDrop = true; return; }
        if (k === 'left' || k === 'right') repeat.press(k);
        engine.act(k);
        sync(engine);
      },
      release(k) {
        if (k === 'softDrop') get().engine.softDrop = false;
        else if (k === 'left' || k === 'right') repeat.release(k);
      },
      advance(dt) {
        if (get().status !== 'playing') return;
        left += Math.min(dt, .1);
        const { engine } = get();
        while (left >= STEP && get().status === 'playing') {
          left -= STEP;
          // The delay keeps charging during a melt, but repeats are not queued up.
          for (const dir of repeat.tick(STEP)) if (!engine.clearing) engine.act(dir);
          engine.tick(STEP);
        }
        sync(engine);
      },
      listen(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    };
  });
}
