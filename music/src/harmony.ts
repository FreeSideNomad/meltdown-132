/**
 * Chord loops: first a repetition pattern, then chords for its letters. The method follows Conklin (2016), and the
 * patterns those that listeners liked in Agres et al. (2017); see the README. The weights are ours, set by hand.
 */
import { hash } from './random';

export type Mode = 'minor' | 'dorian';
export interface Chord { /** Semitones above the home note. */ root: number; minor: boolean; name: string }
export interface Loop { pattern: string; chords: Chord[] }

export const SCALES: Record<Mode, number[]> = { minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10] };
const c = (name: string, root: number): Chord => ({ name, root, minor: name === name.toLowerCase() });
/** Every chord of the key except the diminished one. */
export const CHORDS: Record<Mode, Chord[]> = {
  minor: [c('i', 0), c('III', 3), c('iv', 5), c('v', 7), c('VI', 8), c('VII', 10)],
  dorian: [c('i', 0), c('ii', 2), c('III', 3), c('IV', 5), c('v', 7), c('VII', 10)],
};

/** With how often each is picked. Patterns that listeners rated low are left out. */
export const PATTERNS: [string, number][] = [['ABCDBCDB', 5], ['AABBAABB', 3], ['ABCDABCD', 3]];

/** How well one chord follows another: from minor or major, by semitones up, to minor or major. What is missing is not used. */
const MOVES: Record<string, number> = {
  m3M: .2, m5M: .18, m8M: .28, m10M: .24, m1M: .16, m5m: .18, m7m: .1, m2m: .07, m10m: .06,
  M7M: .3, M2M: .28, M5M: .2, M10M: .12, M2m: .32, M9m: .2, M4m: .18, M7m: .1, M11m: .08,
};
export const moveWeight = (a: Chord, b: Chord) => MOVES[`${a.minor ? 'm' : 'M'}${(b.root - a.root + 12) % 12}${b.minor ? 'm' : 'M'}`] ?? 0;

/** The average weight of the changes in a loop, including the one back to its start. 0 if any of them is not used. */
export function likelihood(chords: Chord[]): number {
  let sum = 0, n = 0;
  chords.forEach((a, i) => { const b = chords[(i + 1) % chords.length]!; if (a !== b) { sum += Math.log(moveWeight(a, b)); n++; } });
  return n ? Math.exp(sum / n) : 0;
}

const known = new Map<string, Loop[]>();
/** The good ways to fill a pattern: usable, but not only the most predictable. */
export function fillings(mode: Mode, pattern: string): Loop[] {
  const key = mode + pattern, before = known.get(key);
  if (before) return before;
  const [home, ...rest] = CHORDS[mode], letters = [...new Set(pattern)].length;
  const fills = (n: number, left: Chord[]): Chord[][] => (n ? left.flatMap(x => fills(n - 1, left.filter(y => y !== x)).map(f => [x, ...f])) : [[]]);
  const all = fills(letters - 1, rest).map(f => [...pattern].map(l => [home!, ...f]['ABCD'.indexOf(l)]!))
    .filter(chords => chords.at(-1)!.name !== 'v') // VII leads home better than a minor v
    .map(chords => ({ pattern, chords, score: likelihood(chords) }));
  const best = Math.max(...all.map(x => x.score));
  const good = all.filter(x => x.score >= best * .62).map(({ pattern, chords }) => ({ pattern, chords }));
  known.set(key, good);
  return good;
}

/** Loop number n of a seed. */
export function loopOf(seed: number, mode: Mode, n = 0): Loop {
  let r = hash(seed, 101, n) % PATTERNS.reduce((a, [, w]) => a + w, 0), pattern = PATTERNS[0]![0];
  for (const [p, w] of PATTERNS) { if (r < w) { pattern = p; break; } r -= w; }
  const all = fillings(mode, pattern);
  return all[hash(seed, 102, n) % all.length]!;
}
