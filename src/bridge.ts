import type { GameStore } from './store/store';

export interface MeltdownEvents {
  start: Record<string, never>;
  score: { score: number };
  clear: { lines: number; points: number; label: string; combo: number; backToBack: boolean; perfect: boolean };
  level: { level: number };
  /** height: rows from the floor to the highest cube, 0-20. */
  lock: { height: number; hardDrop: boolean };
  /** A piece was moved sideways or turned by the player. */
  move: { action: 'move' | 'rotate' };
  pause: Record<string, never>;
  resume: Record<string, never>;
  reset: Record<string, never>;
  music: { on: boolean };
  gameover: { score: number; level: number; lines: number; best: number };
}
export type Report = <K extends keyof MeltdownEvents>(name: K, detail: MeltdownEvents[K]) => void;

/** Turns what happens in the store into the public events. */
export function reportEvents(store: GameStore, report: Report): () => void {
  const offStore = store.subscribe((s, was) => { if (s.score !== was.score && s.score > 0) report('score', { score: s.score });
    if (s.music !== was.music && s.music !== null && was.music !== null) report('music', { on: s.music });
    if (s.status === was.status) return;
    if (s.status === 'paused') report('pause', {});
    if (s.status === 'playing' && was.status === 'paused') report('resume', {});
    if (s.status === 'idle') report('reset', {});
  });
  const offEngine = store.getState().listen(e => {
    const s = store.getState();
    if (e.type === 'start') report('start', {});
    if (e.type === 'level') report('level', { level: e.level });
    if (e.type === 'move' || e.type === 'rotate') report('move', { action: e.type });
    if (e.type === 'lock') report('lock', { height: Math.min(20, s.engine.board.findLastIndex(row => row.some(Boolean)) + 1), hardDrop: e.hardDropRows > 0 });
    if (e.type === 'over') report('gameover', { score: s.score, level: s.level, lines: s.lines, best: s.best });
    if (e.type === 'score') report('clear', { lines: e.lines, points: e.points, label: s.praise?.text ?? '', combo: e.combo, backToBack: e.backToBack, perfect: e.perfect });
  });
  return () => { offStore(); offEngine(); };
}
