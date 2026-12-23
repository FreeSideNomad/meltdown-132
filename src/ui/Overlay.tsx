import { useStore } from 'zustand';
import type { GameStore } from '../store/store';

const KEYS = [['← →', 'Move'], ['↑ or X', 'Rotate right'], ['Z', 'Rotate left'], ['↓', 'Soft drop'], ['Space', 'Hard drop'], ['C', 'Hold'], ['V', 'Switch look'], ['P', 'Pause']] as const;
const TOUCH = [['Drag', 'Move'], ['Tap', 'Rotate'], ['Drag down', 'Soft drop'], ['Flick down', 'Hard drop'], ['Swipe up', 'Hold']] as const;
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export function Overlay({ store, interactive, roomy, onAct }: { store: GameStore; interactive: boolean; roomy: boolean; onAct: () => void }) {
  const status = useStore(store, s => s.status), score = useStore(store, s => s.score), best = useStore(store, s => s.best), music = useStore(store, s => s.music);
  if (status === 'playing' || (status === 'idle' && !interactive)) return null;
  const run = (fn: () => void) => () => { fn(); onAct(); };
  const { start, resume } = store.getState();
  return <div className="mlt-over">
    <h2>{status === 'idle' ? 'Meltdown 132' : status === 'paused' ? 'Paused' : 'Game over'}</h2>
    {status === 'over' && <p><strong>{score.toLocaleString('en-US')}</strong><br />{score > 0 && score >= best ? 'Your best score' : `Best ${best.toLocaleString('en-US')}`}</p>}
    {interactive && <div className="row">
      {status === 'paused' && <button className="main" onClick={run(resume)}>Resume</button>}
      <button className={status === 'paused' ? '' : 'main'} onClick={run(start)}>{status === 'idle' ? 'Play' : status === 'paused' ? 'Restart' : 'Play again'}</button>
      {music !== null && <button aria-pressed={music} onClick={run(() => store.getState().setMusic(!music))}>{music ? 'Music off' : 'Music on'}</button>}
    </div>}
    {interactive && roomy && status !== 'over' && <dl>{(coarse() ? TOUCH : music === null ? KEYS : [...KEYS, ['M', 'Music']]).flatMap(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={v}>{v}</dd>])}</dl>}
  </div>;
}
