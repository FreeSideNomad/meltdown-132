/** The character of one tune: everything that stays the same from start to game over. Pure function of the seed. */
import type { Mode } from './harmony';
import { hash } from './random';

export const BASSES = ['offbeat', 'rolling', 'gallop', 'sustained'] as const;
export const ARPS = ['up', 'updown', 'thirds', 'leaps', 'pairs'] as const;
export const DROPS = ['straight', 'late kick', 'beat first'] as const;
export const EXTRAS = ['ride', 'counter', 'perc', 'sparkle'] as const;
export const HATS = [
  [.7, .35, 0, .5], [.4, .75, 0, .75], [.8, 0, .45, .3], [.55, .5, .9, .5],
];
export type Extra = (typeof EXTRAS)[number];

export interface Style {
  /** Pitch class of the home note: 4 (E) to 9 (A). */
  home: number;
  mode: Mode;
  /** Beats a chord lasts. */
  hold: 4 | 8 | 16;
  bass: (typeof BASSES)[number];
  arp: (typeof ARPS)[number];
  /** Seconds the arpeggio's notes ring. */
  gate: number;
  /** Which of the presets in track.ts. */
  pluck: number; pad: number; lead: number;
  hats: number;
  /** How late the off-sixteenths are, as a share of an eighth note. */
  swing: number;
  extras: Extra[];
  drop: (typeof DROPS)[number];
  /** For the late kick: the beat it returns on. */
  late: number;
}

export function styleOf(seed: number): Style {
  let n = 0;
  const pick = <T>(from: readonly T[]): T => from[hash(seed, 200, n++) % from.length]!;
  const left = [...EXTRAS], extras: Extra[] = [];
  const style = {
    home: pick([4, 5, 6, 7, 8, 9]), mode: pick<Mode>(['minor', 'minor', 'dorian']), hold: pick<4 | 8 | 16>([8, 8, 8, 8, 4, 4, 16]),
    bass: pick(BASSES), arp: pick(ARPS), gate: pick([.1, .18, .32]), pluck: pick([0, 1, 2]), pad: pick([0, 1, 2]), lead: pick([0, 1, 2]),
    hats: pick([0, 1, 2, 3]), swing: pick([0, 0, .02, .04, .06, .08]), drop: pick(DROPS), late: pick([1, 2]),
  };
  while (left.length) extras.push(...left.splice(hash(seed, 201, left.length) % left.length, 1));
  return { ...style, extras };
}
