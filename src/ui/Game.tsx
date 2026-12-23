import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useStore } from 'zustand';
import type { Layout, SceneApi } from '../contracts';
import { commandFor } from '../input/keyboard';
import { TouchGestures } from '../input/touch';
import { createScene } from '../render/scene';
import type { GameStore } from '../store/store';
import { registerFont } from './font';
import { Hud } from './Hud';
import { Overlay } from './Overlay';
import { CSS } from './styles';

export type Controls = 'all' | 'keyboard' | 'none';
const MAX_RESTORES = 3;

export function Game({ store, controls = 'all' }: { store: GameStore; controls?: Controls }) {
  const root = useRef<HTMLDivElement>(null), holder = useRef<HTMLDivElement>(null), scene = useRef<SceneApi | null>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [failed, setFailed] = useState(false);
  /** Raised to start again after the browser drops the graphics context. */
  const [life, setLife] = useState(0);
  const status = useStore(store, s => s.status), skin = useStore(store, s => s.skin), music = useStore(store, s => s.music);
  const interactive = controls !== 'none';

  useEffect(() => {
    registerFont();
    // A canvas cannot be reused once its scene is disposed, so every run makes its own.
    const el = document.createElement('canvas'), box = root.current!;
    holder.current!.replaceChildren(el);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let view: SceneApi;
    try { view = createScene({ canvas: el, engine: store.getState().engine, skin: store.getState().skin, reducedMotion: reduced }); }
    catch (e) { console.warn('meltdown: 3D graphics are unavailable', e); setFailed(true); return; }
    scene.current = view;

    let frame = 0, last = 0, ready = false;
    const draw = (now: number) => {
      frame = 0;
      const dt = last ? Math.min((now - last) / 1000, .1) : 0;
      last = now;
      store.getState().advance(dt);
      view.frame(dt);
      if (store.getState().status === 'playing' || view.busy) frame = requestAnimationFrame(draw); else last = 0;
    };
    const wake = () => { if (ready && !frame) frame = requestAnimationFrame(draw); };

    const fit = () => {
      const w = box.clientWidth, h = box.clientHeight;
      ready = w > 0 && h > 0;
      if (!ready) return;
      const next = view.resize(w, h);
      touch.current!.cell = next.cell;
      setLayout(next);
      view.frame(0);
      wake();
    };
    const sizes = new ResizeObserver(fit);
    sizes.observe(box);
    fit();

    const unsubscribe = store.subscribe((s, was) => {
      if (s.engine !== was.engine) view.setEngine(s.engine);
      if (s.skin !== was.skin) view.setSkin(s.skin);
      wake();
    });
    const pause = () => store.getState().pause();
    const hidden = () => { if (document.hidden) pause(); };
    document.addEventListener('visibilitychange', hidden);
    const seen = new IntersectionObserver(([entry]) => { if (!entry!.isIntersecting) pause(); });
    seen.observe(box);
    const lost = (e: Event) => {
      e.preventDefault();
      pause();
      if (life < MAX_RESTORES) setLife(life + 1); else setFailed(true);
    };
    el.addEventListener('webglcontextlost', lost);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('webglcontextlost', lost);
      sizes.disconnect(); seen.disconnect(); unsubscribe();
      document.removeEventListener('visibilitychange', hidden);
      view.dispose();
      el.remove();
      scene.current = null;
    };
  }, [store, life]);

  const touch = useRef<TouchGestures>(null);
  touch.current ??= new TouchGestures(c => { const s = store.getState(); s.press(c); if (c === 'left' || c === 'right') s.release(c); });

  const focus = useCallback(() => root.current?.focus({ preventScroll: true }), []);
  const toggleMusic = () => { const s = store.getState(); if (s.music !== null) s.setMusic(!s.music); };
  const switchSkin = () => store.getState().setSkin(store.getState().skin === 'wire' ? 'glaze' : 'wire');

  const keyDown = (e: KeyboardEvent) => {
    const s = store.getState(), onButton = (e.target as HTMLElement).tagName === 'BUTTON';
    if (onButton && (e.code === 'Space' || e.code === 'Enter')) return;
    if (s.status !== 'playing' && !e.repeat && (e.code === 'Enter' || (e.code === 'Space' && s.status === 'idle'))) {
      e.preventDefault();
      return s.status === 'paused' ? s.resume() : s.start();
    }
    const command = commandFor(e);
    if (!command) return;
    if (command === 'skin') { if (!e.repeat) switchSkin(); }
    else if (command === 'music') { if (music === null) return; if (!e.repeat) toggleMusic(); }
    else if (command === 'pause') { if (s.status === 'idle' || s.status === 'over') return; if (!e.repeat) s.status === 'paused' ? s.resume() : s.pause(); }
    else if (command === 'restart') { if ((s.status === 'paused' || s.status === 'over') && !e.repeat) s.start(); }
    else if (s.status !== 'playing') return; // leave scrolling to the page
    else if (!e.repeat) s.press(command);
    e.preventDefault();
  };
  const keyUp = (e: KeyboardEvent) => {
    // Modifiers may have changed since the key went down, so ignore them here.
    const command = commandFor({ code: e.code, ctrlKey: false, metaKey: false, altKey: false });
    if (command && command !== 'pause' && command !== 'restart' && command !== 'skin' && command !== 'music') store.getState().release(command);
  };
  const touching = (kind: 'down' | 'move' | 'up') => (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || store.getState().status !== 'playing' || (e.target as HTMLElement).closest('button')) return;
    if (kind === 'down') try { root.current!.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ }
    touch.current![kind](e.pointerId, e.clientX, e.clientY, e.timeStamp);
  };

  if (failed) return <div className="mlt" data-skin={skin}><style>{CSS}</style><p className="mlt-error" role="alert">This game needs 3D graphics (WebGL), which this browser has turned off or does not support.</p></div>;

  const buttons = interactive && <>
    <button onClick={() => { switchSkin(); focus(); }}>Look</button>
    {music !== null && <button aria-pressed={music} onClick={() => { toggleMusic(); focus(); }}>{music ? 'Music off' : 'Music on'}</button>}
    {(status === 'playing' || status === 'paused') && <button onClick={() => { const s = store.getState(); s.status === 'paused' ? s.resume() : s.pause(); focus(); }}>{status === 'paused' ? 'Resume' : 'Pause'}</button>}
  </>;
  return <div
    ref={root} className="mlt" data-skin={skin} data-status={status} tabIndex={interactive ? 0 : -1}
    role="application" aria-label="Meltdown 132, a falling-block game" style={{ ['--u' as string]: `${layout?.cell ?? 16}px` }}
    {...(interactive && {
      onKeyDown: keyDown, onKeyUp: keyUp,
      onBlur: e => { if (!e.currentTarget.contains(e.relatedTarget)) store.getState().pause(); },
    })}
    {...(controls === 'all' && { onPointerDown: touching('down'), onPointerMove: touching('move'), onPointerUp: touching('up'), onPointerCancel: () => touch.current!.cancel() })}
  >
    <style>{CSS}</style>
    <div ref={holder} aria-hidden="true" />
    {layout && <Hud store={store} layout={layout} buttons={status === 'playing' && buttons} />}
    {layout && status === 'playing' && <PraiseText store={store} scene={scene.current} />}
    <Overlay store={store} interactive={interactive} roomy={!!layout && layout.mode !== 'mini' && layout.cell >= 13} onAct={focus} />
    <Live store={store} />
  </div>;
}

/** The name and points of the last scoring move, rising from the row it happened on. */
function PraiseText({ store, scene }: { store: GameStore; scene: SceneApi | null }) {
  const praise = useStore(store, s => s.praise);
  if (!praise || !scene) return null;
  const at = scene.project(5, Math.min(praise.row + 2.5, 18));
  return <div key={praise.id} className="mlt-praise" style={{ transform: `translate(${at.x}px,${at.y}px) translate(-50%,-50%)` }} aria-hidden="true">
    {praise.text.split(', ').map(t => <div key={t}>{t}</div>)}<b>+{praise.points.toLocaleString('en-US')}</b>
  </div>;
}

/** Spoken by screen readers. */
function Live({ store }: { store: GameStore }) {
  const status = useStore(store, s => s.status), praise = useStore(store, s => s.praise), level = useStore(store, s => s.level);
  const text = status === 'over' ? `Game over. Score ${store.getState().score}.` : status === 'paused' ? 'Paused' : status === 'playing' ? `Level ${level}. ${praise?.text ?? ''}` : '';
  return <div className="mlt-sr" aria-live="polite">{text}</div>;
}
