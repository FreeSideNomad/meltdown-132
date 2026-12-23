import type { Command } from '../contracts';

// By physical position, so the layout is the same on every keyboard language.
const KEYS = new Map<string, Command>([
  ['ArrowLeft', 'left'],
  ['ArrowRight', 'right'],
  ['ArrowUp', 'rotateCW'],
  ['KeyX', 'rotateCW'],
  ['KeyZ', 'rotateCCW'],
  ['ControlLeft', 'rotateCCW'],
  ['ControlRight', 'rotateCCW'],
  ['ArrowDown', 'softDrop'],
  ['Space', 'hardDrop'],
  ['KeyC', 'hold'],
  ['ShiftLeft', 'hold'],
  ['ShiftRight', 'hold'],
  ['KeyP', 'pause'],
  ['Escape', 'pause'],
  ['KeyR', 'restart'],
  ['KeyV', 'skin'],
  ['KeyM', 'music'],
]);

/** The game command for a key press, or null when the key belongs to the browser. */
export function commandFor(e: { code: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): Command | null {
  if (e.metaKey || e.altKey) return null;
  // Ctrl is itself a game key, so only the letter shortcuts are given up.
  if (e.ctrlKey && e.code.startsWith('Key')) return null;
  return KEYS.get(e.code) ?? null;
}
