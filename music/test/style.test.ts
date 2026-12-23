import { expect, test } from 'bun:test';
import { likelihood, loopOf, PATTERNS, SCALES } from '../src/harmony';
import { toSeed } from '../src/random';
import { ARPS, BASSES, DROPS, styleOf } from '../src/style';

const seeds = Array.from({ length: 200 }, (_, i) => i * 7919 + 13);
const loop = (seed: number) => { const l = loopOf(seed, styleOf(seed).mode); return { ...l, text: `${styleOf(seed).mode} ${l.chords.map(c => c.name).join('-')}` }; };

test('200 seeds use every choice often enough', () => {
  const all = seeds.map(styleOf), count = (key: keyof ReturnType<typeof styleOf>) => { const n = new Map<string, number>(); for (const s of all) n.set(String(s[key]), (n.get(String(s[key])) ?? 0) + 1); return n; };
  for (const [key, values] of [['home', 6], ['mode', 2], ['hold', 3], ['bass', BASSES.length], ['arp', ARPS.length], ['gate', 3], ['pluck', 3], ['pad', 3], ['lead', 3], ['hats', 4], ['swing', 5], ['drop', DROPS.length], ['late', 2]] as const) {
    const n = count(key); expect(n.size).toBe(values); expect(Math.min(...n.values())).toBeGreaterThanOrEqual(8);
  }
  expect(count('extras').size).toBeGreaterThanOrEqual(20);
});
test('the same seed is identical, and any two seeds differ in at least 4 choices', () => {
  const all = seeds.map(s => ({ ...styleOf(s), late: 0, extras: styleOf(s).extras.join(), loop: loop(s).text }));
  expect(seeds.map(styleOf)).toEqual(seeds.map(styleOf));
  all.forEach((a, i) => all.slice(i + 1).forEach(b => expect(Object.keys(a).filter(k => a[k as 'home'] !== b[k as 'home']).length).toBeGreaterThanOrEqual(4)));
});
test('loops keep to their pattern, the key and usable changes, and there are many of them', () => {
  const texts = new Set<string>(), patterns = new Set<string>();
  for (const seed of seeds) for (const n of [0, 1, 2]) {
    const { mode } = styleOf(seed), { pattern, chords } = loopOf(seed, mode, n); patterns.add(pattern);
    expect(PATTERNS.map(p => p[0])).toContain(pattern); expect(['AABBBBAA', 'AABBAAAA']).not.toContain(pattern);
    expect(chords).toHaveLength(8); expect(chords[0]!.name).toBe('i'); expect(chords[7]!.name).not.toBe('v'); expect(likelihood(chords)).toBeGreaterThan(0);
    for (let i = 0; i < 8; i++) for (let k = 0; k < 8; k++) expect(chords[i] === chords[k]).toBe(pattern[i] === pattern[k]);
    for (const c of chords) for (const up of [0, c.minor ? 3 : 4, 7]) expect(SCALES[mode]).toContain((c.root + up) % 12);
    if (n === 0) texts.add(loop(seed).text);
  }
  expect(texts.size).toBeGreaterThanOrEqual(40); expect(patterns.size).toBe(PATTERNS.length);
});
test('seeds can be numbers or words', () => {
  expect(toSeed('42')).toBe(42); expect(toSeed(42)).toBe(42); expect(toSeed('acid')).toBe(toSeed(' acid ')!); expect(toSeed('acid')).not.toBe(toSeed('trance')); expect(toSeed('')).toBeNull(); expect(toSeed(null)).toBeNull();
});
