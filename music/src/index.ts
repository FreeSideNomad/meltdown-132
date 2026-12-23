import type { GameEvent } from './conductor';
import { freshSeed, toSeed } from './random';
import { Soundtrack } from './soundtrack';

export interface MusicOptions {
  /** 0 to 1. Default .5. */
  volume?: number;
  /** Plays the same tune every game: a number or any text. A `music-seed` attribute on the element wins over it. */
  seed?: number | string;
}
/** What the add-on uses of <meltdown-game>. */
export interface GameElement extends HTMLElement { music: boolean | null; readonly level: number; readonly state: 'idle' | 'playing' | 'paused' | 'over' }

const NAME = 'meltdown-game';
interface Attached { detach: () => void; set: (o: MusicOptions) => void }
const attached = new Map<GameElement, Attached>();
let playing: { el: GameElement; sound: Soundtrack } | undefined;

/**
 * Offers a soundtrack on one game. It stays silent until the player turns it on. Returns a function that removes it.
 * Games in the page are attached on their own; call this again on one to change its options.
 */
export function attachMusic(target: HTMLElement, options: MusicOptions = {}): () => void {
  const el = target as GameElement, before = attached.get(el);
  if (before) { before.set(options); return before.detach; }
  let volume = .5, fixed: number | string | undefined;
  const set = (o: MusicOptions) => {
    if (Number.isFinite(o.volume)) { volume = Math.min(1, Math.max(0, o.volume!)); if (playing?.el === el) playing.sound.volume = volume; }
    fixed = o.seed ?? fixed;
  };
  set(options);
  const off = new AbortController();
  /** Turned on while the game was paused: the intro begins when play resumes. */
  let pausedStart = false;

  const roll = () => toSeed(el.getAttribute('music-seed')) ?? toSeed(fixed) ?? freshSeed();
  /** `coming` is for the next game. The title screen plays it too, so a game does not begin with a jump to another key. */
  let coming = roll(), seed = coming, announced = false;
  const newGame = () => {
    seed = toSeed(el.getAttribute('music-seed')) ?? toSeed(fixed) ?? coming;
    coming = roll(); announced = true;
    el.dataset.musicSeed = String(seed);
    el.dispatchEvent(new CustomEvent('meltdown-seed', { detail: { seed }, bubbles: true, composed: true }));
  };

  const start = () => {
    if (playing?.el === el) return;
    // One soundtrack at a time: switching the other game's setting off also makes its button say so.
    const other = playing?.el;
    stop();
    if (other) other.music = false;
    const sound = new Soundtrack(volume, coming);
    playing = { el, sound };
    if (el.state === 'playing') sound.send({ type: 'start', level: el.level, seed });
    else if (el.state === 'paused') pausedStart = true;
    else sound.play();
  };

  const tell = (e: GameEvent) => { if (playing?.el === el) playing.sound.send(e); };
  const on = (name: string, fn: (detail: any) => void) => el.addEventListener(`meltdown-${name}`, e => { if (e.target === el) fn((e as CustomEvent).detail ?? {}); }, { signal: off.signal });
  on('music', d => { if (d.on) start(); else if (playing?.el === el) stop(); });
  on('start', () => { pausedStart = false; newGame(); tell({ type: 'start', level: el.level, seed }); });
  on('reset', () => { pausedStart = false; tell({ type: 'reset', seed: coming }); });
  on('gameover', () => tell({ type: 'gameover' }));
  on('level', d => tell({ type: 'level', level: d.level }));
  on('clear', d => tell({ type: 'clear', lines: d.lines, label: String(d.label ?? ''), combo: d.combo ?? 0, perfect: Boolean(d.perfect) }));
  on('lock', d => tell({ type: 'lock', height: d.height, hardDrop: Boolean(d.hardDrop) }));
  on('move', d => { if (playing?.el === el) playing.sound.press(d.action === 'rotate' ? 'rotate' : 'move'); });
  on('pause', () => { if (playing?.el === el) playing.sound.pause(); });
  on('resume', () => { if (pausedStart) { pausedStart = false; tell({ type: 'start', level: el.level, seed }); } else if (playing?.el === el) playing.sound.play(); });

  const detach = () => {
    if (off.signal.aborted) return;
    off.abort();
    attached.delete(el);
    if (playing?.el === el) stop();
    delete el.dataset.musicSeed;
    if (el.music !== undefined) el.music = null;
  };
  attached.set(el, { detach, set });
  // Setting the property before the element is defined would hide its real setter.
  void customElements.whenDefined(NAME).then(() => {
    if (off.signal.aborted) return;
    customElements.upgrade(el);
    if (!announced && (el.state === 'playing' || el.state === 'paused')) newGame(); // the game began before this file loaded
    if (el.music) start(); else el.music = false;
  });
  return detach;
}

function stop() { const was = playing; playing = undefined; was?.sound.stop(); }

function watch() {
  const each = (nodes: NodeList, fn: (el: GameElement) => void) => nodes.forEach(n => {
    if (!(n instanceof Element)) return;
    if (n.localName === NAME) fn(n as GameElement);
    n.querySelectorAll<GameElement>(NAME).forEach(fn);
  });
  document.querySelectorAll<GameElement>(NAME).forEach(el => attachMusic(el));
  new MutationObserver(changes => {
    for (const c of changes) {
      each(c.addedNodes, el => { if (el.isConnected) attachMusic(el); });
      each(c.removedNodes, el => { if (!el.isConnected) attached.get(el)?.detach(); });
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  // A game inside another component's shadow tree is not visible from here until it is played.
  document.addEventListener('meltdown-start', e => { const el = e.composedPath()[0]; if (el instanceof HTMLElement && el.localName === NAME && el.isConnected) attachMusic(el); });
}
if (typeof document !== 'undefined') watch();
