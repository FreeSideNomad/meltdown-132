/** Which notes to play. Pure functions of the conductor's state, so a seed always gives the same tune. MIDI numbers. */
import type { MusicState } from './conductor';
import { SCALES } from './harmony';
import { hash } from './random';

const mod12 = (n: number) => ((n % 12) + 12) % 12;
/** The lowest note at or above `from` that is `pitch` in some octave. */
const above = (pitch: number, from: number) => from + mod12(pitch - from);
/** Every note of the key from `from` up to `to`. */
const scale = (s: MusicState, from: number, to: number) => { const set = SCALES[s.style.mode]; return Array.from({ length: to - from + 1 }, (_, i) => from + i).filter(n => set.includes(mod12(n - s.style.home))); };

/**
 * Four notes, low to high: the triad packed into one octave whose place never moves, so chords shift by small
 * steps in every key, and a ninth or seventh on top.
 */
export function chordOf(s: MusicState): number[] {
  const { root, minor } = s.chord, set = SCALES[s.style.mode], has = (up: number) => set.includes((root + up) % 12);
  const floor = s.raised ? 59 : 54, at = (up: number) => above(s.style.home + root + up, floor);
  const middle = s.sus ? (has(2) ? 2 : 5) : minor ? 3 : 4;
  const triad = [at(0), at(middle), at(7)].sort((a, b) => a - b);
  const colour = s.sus ? 12 : has(2) ? 2 : has(10) ? 10 : 12;
  return [...triad, above(s.style.home + root + colour, triad[2]! + 3)].map(n => n + s.key);
}

export interface Note { note: number; /** In sixteenths. */ length: number }
/** The bass keeps off the beat, where the kick is. */
export function bassNote(s: MusicState, i: number): Note | null {
  const n = i % 4, root = above(s.style.home + s.chord.root, 28) + s.key, style = s.section === 'intro' && s.sectionBar < 12 ? 'offbeat' : s.style.bass;
  if (n === 0) return null;
  // Rests give the line its bounce. They and the leaps change every 8 bars.
  const luck = hash(s.variation, i, 10) % 100, leap = i > 4 && luck < 22 ? (luck < 14 ? 12 : 7) : 0;
  switch (style) {
    case 'offbeat': return n === 2 ? { note: root + (i === 14 ? leap : 0), length: 1.7 } : null;
    case 'rolling': return luck >= 88 ? null : { note: root + leap, length: .8 };
    case 'gallop': return n === 1 || (n === 2 && luck >= 80) ? null : { note: root + (n === 3 ? leap : 0), length: .85 };
    case 'sustained': return n === 1 ? { note: root + (i === 13 ? leap : 0), length: 2.8 } : null;
  }
}

export interface Pluck { note: number; velocity: number; /** Play it twice, in half the time. */ twice: boolean }
const WALKS: Record<MusicState['style']['arp'], (i: number, turn: number) => number> = {
  up: i => i, updown: i => (i % 14 < 8 ? i % 14 : 14 - (i % 14)), thirds: i => i * 3, leaps: (i, turn) => (i < turn ? i : 2 * turn - i) * 5, pairs: i => (i >> 1) + (i % 2) * 4,
};
/** The arpeggio: a walk through two octaves of the chord. Its shape is the tune's, its start changes every 32 bars and a few steps every 8. */
export function arpNote(s: MusicState, i: number): Pluck | null {
  const change = hash(s.variation, i, 1), rest = hash(s.motif, i, 2) % 100, calm = s.section === 'idle' || (s.section === 'breakdown' && s.sectionBar < 2);
  if (calm && (i % 2 === 1 || rest < 30)) return null;
  if (s.boost === 0 && rest < 34 - s.energy * 26 && i % 4 !== 0) return null;
  let k = (s.motif >>> 3) % 8 + WALKS[s.style.arp](i, 8 + ((s.motif >>> 6) % 5));
  if (change % 6 === 0) k = change >>> 8;
  k = ((k % 8) + 8) % 8;
  const lift = s.boost >= 2 && i % 2 === 1 ? 12 : 0;
  return { note: chordOf(s)[k % 4]! + (k > 3 ? 12 : 0) + lift, velocity: i % 8 === 0 || i % 8 === 3 || i % 8 === 6 ? 1 : .62, twice: s.boost === 3 && i % 4 === 3 };
}

/** [first sixteenth, length] of the lead's notes in a bar. */
const LEAD: [number, number][][] = [
  [[0, 5], [6, 2], [8, 6], [14, 2]],
  [[0, 3], [3, 3], [6, 4], [12, 4]],
  [[2, 4], [6, 6], [12, 2], [14, 2]],
  [[0, 8], [8, 3], [11, 5]],
  [[0, 6], [6, 6], [12, 4]],
];
/** Four-bar melody, one for the whole tune: bars 1 and 3 match, and the fourth answers. Long notes sit on the chord. */
export function leadNote(s: MusicState, i: number): Note | null {
  const bar = s.bar % 4, shape = bar === 3 ? 9 : bar % 2, rhythm = LEAD[hash(s.tune, shape, 3) % LEAD.length]!;
  const n = rhythm.findIndex(([at]) => at === i);
  if (n < 0) return null;
  const notes = scale(s, 69, 88), length = rhythm[n]![1];
  let place = 3 + (hash(s.tune, 0, 4) % 4);
  for (let k = 0; k <= n; k++) place += (hash(s.tune, shape * 8 + k, 5) % 5) - 2;
  let note = notes[Math.max(0, Math.min(notes.length - 1, place))]!;
  if (length > 2) note = nearest(chordTones(s, 69, 88), note);
  return { note: note + s.key, length };
}
const nearest = (of: number[], to: number) => of.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a));
const chordTones = (s: MusicState, from: number, to: number) => { const tones = [0, s.chord.minor ? 3 : 4, 7].map(up => mod12(s.style.home + s.chord.root + up)); return Array.from({ length: to - from + 1 }, (_, i) => from + i).filter(n => tones.includes(mod12(n))); };

/** A slow second melody: two or three notes a bar from the top of the chord. */
export function counterNote(s: MusicState, i: number): number | null {
  const spots = [[2, 8], [0, 6, 11], [3, 10], [2, 5, 12]][hash(s.motif, s.bar % 2, 6) % 4]!, n = spots.indexOf(i);
  return n < 0 ? null : chordOf(s)[3 - (hash(s.variation, n, 7) % 3)]! + 12;
}
/** High, sparse echoes of the arpeggio. */
export function sparkleNote(s: MusicState, i: number): number | null {
  return i % 2 === 1 && hash(s.variation, i + 16 * (s.bar % 2), 8) % 3 === 0 ? chordOf(s)[hash(s.motif, i, 9) % 4]! + 24 : null;
}

const LOW = 67, HIGH = 91;
/** The player's own part: moving a piece steps through the scale, turning it leaps to another note of the chord. */
export class PlayerMelody {
  #note = 76; #way = 1; #run = 0; #last = -9;

  /** `at` counts sixteenths. Returns null when this press should not sound. */
  press(action: 'move' | 'rotate', s: MusicState, at: number): { note: number; velocity: number } | null {
    if (s.section === 'tension' || s.section === 'ending' || s.section === 'silent' || s.mute) return null;
    this.#run = at - this.#last <= 2 && action === 'move' ? this.#run + 1 : 0;
    this.#last = at;
    // A held key would sound like a machine gun: after three in a row play every other one, and softer.
    if (this.#run > 3 && this.#run % 2) return null;
    const now = this.#note - s.key;
    // On the beat a step lands on the chord, so whatever the player does it fits.
    const notes = action === 'rotate' || at % 4 === 0 ? chordTones(s, LOW, HIGH) : scale(s, LOW, HIGH), here = notes.indexOf(nearest(notes, now));
    let to = here + this.#way * (action === 'rotate' && here % 2 ? 2 : 1);
    if (to < 0 || to >= notes.length) { this.#way = -this.#way; to = here + this.#way; }
    if (action === 'rotate' && at % 3 === 0) this.#way = -this.#way;
    this.#note = notes[to]! + s.key;
    return { note: this.#note, velocity: action === 'rotate' ? .9 : Math.max(.35, .7 - this.#run * .08) };
  }
}
