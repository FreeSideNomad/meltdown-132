/** Test-only page: the real game with its store exposed, so a board can be set up exactly. */
import { createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createGameStore } from '../src/store/store';
import { Game } from '../src/ui/Game';

const store = createGameStore({ seed: 5 });
createRoot(document.getElementById('app')!).render(createElement(StrictMode, null, createElement(Game, { store })));
/** Fills the lowest rows except the last column and drops an I piece into the gap. */
const melt = (lines: number) => {
  const s = store.getState(), e = s.engine as any, T = ['T', 'J', 'S', 'L', 'Z', 'O'];
  e.board.forEach((r: unknown[], y: number) => r.forEach((_, x) => { r[x] = y < lines && x < 9 ? T[(x + y * 2) % 6] : y < lines + 2 && x < 6 - (y - lines) ? T[(x >> 1) % 6] : null; }));
  e.active = { type: 'I', rot: 1, x: 7, y: 5 };
  s.press('hardDrop');
};
Object.assign(window, { store, melt });
