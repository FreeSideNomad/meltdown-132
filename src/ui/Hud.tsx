import type { CSSProperties, ReactNode } from 'react';
import { useStore } from 'zustand';
import type { LabelKey, Layout } from '../contracts';
import type { GameStore } from '../store/store';

export function Hud({ store, layout, buttons }: { store: GameStore; layout: Layout; buttons: ReactNode }) {
  const score = useStore(store, s => s.score), level = useStore(store, s => s.level), lines = useStore(store, s => s.lines);
  const shown = score.toLocaleString('en-US'); // long scores shrink to stay in their column
  const label = (key: LabelKey, children: ReactNode, className = 'dim', scale = 1) => {
    const at = layout.labels[key];
    if (!at) return null;
    const style: CSSProperties = { fontSize: at.size * scale, transform: `translate(${at.x}px,${at.y}px) translateY(-50%)` };
    return <div key={key} className={`mlt-l ${className}`} style={style}>{children}</div>;
  };
  return <>
    {label('hold', 'Hold')}
    {label('next', 'Next')}
    {label('score', 'Score')}
    {label('scoreValue', shown, '', Math.min(1, 7 / shown.length))}
    {label('level', 'Level')}
    {label('levelValue', level, '')}
    {label('lines', 'Lines')}
    {label('linesValue', lines, '')}
    {buttons && label('buttons', buttons, 'mlt-buttons')}
  </>;
}
