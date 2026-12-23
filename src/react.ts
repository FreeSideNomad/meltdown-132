import { createElement, useEffect, useRef, useState, type CSSProperties } from 'react';
import { reportEvents, type MeltdownEvents } from './bridge';
import type { Skin } from './contracts';
import { createGameStore } from './store/store';
import { Game, type Controls } from './ui/Game';

export interface MeltdownProps {
  skin?: Skin;
  startLevel?: number;
  autostart?: boolean;
  controls?: Controls;
  storageKey?: string;
  className?: string;
  style?: CSSProperties;
  onStart?(e: MeltdownEvents['start']): void;
  onScore?(e: MeltdownEvents['score']): void;
  onClear?(e: MeltdownEvents['clear']): void;
  onLevel?(e: MeltdownEvents['level']): void;
  onGameOver?(e: MeltdownEvents['gameover']): void;
}

/** The game as a React component. It fills the box given by className or style. */
export function Meltdown(props: MeltdownProps) {
  const { skin = 'glaze', startLevel, autostart, controls, storageKey, className, style } = props;
  const [store] = useState(() => createGameStore({ skin, startLevel, storageKey }));
  const latest = useRef(props);
  useEffect(() => { latest.current = props; });
  useEffect(() => store.getState().setSkin(skin), [store, skin]);
  useEffect(() => { if (startLevel !== undefined) store.getState().setStartLevel(startLevel); }, [store, startLevel]);
  useEffect(() => {
    const off = reportEvents(store, (name, detail) => {
      const p = latest.current;
      const handlers: Record<string, unknown> = { start: p.onStart, score: p.onScore, clear: p.onClear, level: p.onLevel, gameover: p.onGameOver };
      (handlers[name] as ((d: unknown) => void) | undefined)?.(detail);
    });
    if (autostart && store.getState().status === 'idle') store.getState().start();
    return off;
  }, [store]);
  return createElement('div', { className, style: { width: '100%', aspectRatio: '4 / 5', ...style } }, createElement(Game, { store, controls }));
}
export type { MeltdownEvents, Skin, Controls };
