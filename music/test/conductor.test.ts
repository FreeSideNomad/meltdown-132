import { describe, expect, test } from 'bun:test';
import { Conductor, type GameEvent, type MusicState } from '../src/conductor';
import { styleOf } from '../src/style';

const clear = (lines: number, more: Partial<Extract<GameEvent, { type: 'clear' }>> = {}): GameEvent => ({ type: 'clear', lines, label: '', combo: 0, perfect: false, ...more });
const run = (c: Conductor, beats: number): MusicState[] => Array.from({ length: beats }, () => c.tick());
/** A conductor in full groove, about to play the first beat of a bar. */
function grooving(seed = 1, level = 1) {
  const c = new Conductor(seed);
  c.send({ type: 'start', level });
  const states = run(c, 17 * 4);
  expect(states.at(-1)!.section).toBe('groove');
  return c;
}
const untilSection = (states: MusicState[], s: MusicState['section']) => states.findIndex(x => x.section === s);

describe('start', () => {
  test('idles without drums before the game starts', () => {
    for (const s of run(new Conductor(1), 64)) { expect(s.section).toBe('idle'); expect(s.layers.kick).toBe(false); expect(s.layers.pad).toBe(true); }
  });
  test('filtered intro on the very next beat, kick within 4 bars, full groove by bar 16', () => {
    const c = new Conductor(1); run(c, 7);
    c.send({ type: 'start', level: 1 });
    const s = run(c, 17 * 4);
    expect(s[0]).toMatchObject({ section: 'intro', bar: 0, beat: 0 });
    expect(s[0]!.layers.kick).toBe(false);
    expect(s[0]!.filter).toBeLessThan(.25);
    expect(s.findIndex(x => x.layers.kick)).toBeLessThan(16);
    const full = s[64]!;
    expect(full.section).toBe('groove');
    for (const l of ['kick', 'bass', 'openHat', 'closedHat', 'clap', 'pad', 'arp'] as const) expect(full.layers[l]).toBe(true);
    expect(full.crash).toBe(true);
  });
});

describe('chords', () => {
  for (const offset of [0, 1, 2, 3]) for (const lines of [1, 2]) test(`${lines} line(s) after beat ${offset}: chord at the next bar and a fill at the next beat`, () => {
    const c = grooving(); const before = run(c, offset + 1).at(-1)!;
    c.send(clear(lines));
    const s = run(c, 4), bar = s.findIndex(x => x.beat === 0);
    expect(s[bar]!.chord.name).not.toBe(before.chord.name);
    for (const x of s.slice(0, bar)) expect(x.chord.name).toBe(before.chord.name);
    expect(s[0]!.fill).not.toBeNull();
    expect(s.filter(x => x.fill !== null)).toHaveLength(lines);
  });
  test('a triple rolls into the chord change, which comes within two bars', () => {
    for (let offset = 0; offset < 4; offset++) {
      const c = grooving(); const before = run(c, offset + 1).at(-1)!;
      c.send(clear(3));
      const s = run(c, 8), change = s.findIndex(x => x.chord.name !== before.chord.name);
      expect(change).toBeGreaterThanOrEqual(2); expect(change).toBeLessThan(8);
      expect(s[change]!.beat).toBe(0); expect(s[change]!.crash).toBe(true);
      for (const x of s.slice(0, change)) expect(x.roll).not.toBeNull();
      expect(s[change]!.roll).toBeNull();
    }
  });
  test('left alone, chords follow the loop at the pace of the style; a clear moves on early without breaking the order', () => {
    for (let seed = 0; seed < 40; seed++) {
      const c = grooving(seed), { chords } = c.loop, { hold } = styleOf(seed), s = run(c, 64);
      const starts = s.filter((x, i) => i > 0 && (x.chord !== s[i - 1]!.chord || x.raised !== s[i - 1]!.raised));
      expect(new Set(s.map(x => x.chord)).size).toBeGreaterThan(1);
      for (const x of starts) expect((x.bar * 4 - 64) % hold).toBe(0);
      const now = run(c, 1)[0]!.chord; c.send(clear(1)); const then = run(c, 4).at(-1)!.chord;
      expect(chords.some((x, i) => x.name === now.name && chords[(i + 1) % 8]!.name === then.name)).toBe(true);
    }
  });
});

describe('four lines', () => {
  for (let offset = 0; offset < 4; offset++) test(`after beat ${offset}: tension, a silent beat, then the drop inside two bars`, () => {
    const c = grooving(); run(c, offset + 1);
    c.send(clear(4));
    const s = run(c, 8 + 70), drop = untilSection(s, 'drop');
    expect(drop).toBeGreaterThanOrEqual(3); expect(drop).toBeLessThan(8);
    expect(s[drop]!.beat).toBe(0);
    for (const x of s.slice(0, drop)) { expect(x.section).toBe('tension'); expect(x.layers.kick).toBe(false); expect(x.layers.bass).toBe(false); expect(x.riser).not.toBeNull(); }
    expect(s.slice(0, drop).map(x => x.mute)).toEqual([...Array(drop - 1).fill(false), true]);
    expect(s[drop]!.crash).toBe(true);
    const full = s.slice(drop, drop + 64);
    for (const x of full) { expect(x.section).toBe('drop'); expect(x.highpass).toBe(false); }
    for (const x of full.slice(4)) expect(Object.values(x.layers).every(Boolean)).toBe(true);
    expect(s[drop]!.mark).toBe(true); expect(s[drop]!.chord.name).toBe('i');
    expect(s[drop + 64]!.section).toBe('groove');
  });
  test('each kind of drop opens its own way and is whole from the second bar', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 40; seed++) {
      const c = grooving(seed), { drop, late } = styleOf(seed); c.send(clear(4)); const s = run(c, 30), at = untilSection(s, 'drop'), bar = s.slice(at, at + 4).map(x => [x.layers.kick, x.layers.bass]);
      seen.add(drop);
      expect(bar).toEqual([0, 1, 2, 3].map(b => (drop === 'straight' ? [true, true] : drop === 'late kick' ? [b >= late, b >= late] : [true, false])));
      expect(s[at + 4]!.layers.bass && s[at + 4]!.layers.kick && s[at + 4]!.layers.lead).toBe(true);
    }
    expect(seen.size).toBe(3);
  });
  test('the loop stays the same from breakdown through drop', () => {
    for (let seed = 0; seed < 30; seed++) {
      const c = grooving(seed); run(c, 4 * 60); c.send({ type: 'level', level: 2 }); run(c, 6);
      const { loop } = c; c.send(clear(4));
      for (let i = 0; i < 60; i++) { c.tick(); expect(c.loop).toBe(loop); }
    }
  });
  test('a second one during the drop drops again', () => {
    const c = grooving(); c.send(clear(4)); run(c, 20); c.send(clear(4));
    expect(run(c, 9).map(x => x.section)).toEqual(expect.arrayContaining(['tension', 'drop']));
  });
  test('levelling up at the same time: the drop wins and the breakdown follows it', () => {
    for (const order of [0, 1]) {
      const c = grooving(); const both: GameEvent[] = [clear(4), { type: 'level', level: 2 }];
      for (const e of order ? both.reverse() : both) c.send(e);
      const s = run(c, 100), drop = untilSection(s, 'drop'), down = untilSection(s, 'breakdown');
      expect(s[0]!.section).toBe('tension'); expect(down).toBe(drop + 64);
    }
  });
  test('interrupts a breakdown', () => {
    const c = grooving(); c.send({ type: 'level', level: 2 }); run(c, 8); c.send(clear(4));
    const s = run(c, 100);
    expect(s[0]!.section).toBe('tension'); expect(untilSection(s, 'drop')).toBeLessThan(8); expect(untilSection(s, 'breakdown')).toBe(-1);
  });
});

describe('level up', () => {
  test('eight bars without kick or bass, a build, then back with one more layer', () => {
    const c = grooving(); const n = (x: MusicState) => Object.values(x.layers).filter(Boolean).length;
    const before = c.extras; c.send({ type: 'level', level: 2 });
    const s = run(c, 60), down = untilSection(s, 'breakdown'), back = s.findIndex((x, i) => i > down && x.section === 'groove');
    expect(down).toBeLessThan(4); expect(back - down).toBe(32);
    for (const x of s.slice(down, back)) { expect(x.layers.kick || x.layers.bass || x.layers.clap || x.layers.openHat).toBe(false); expect(x.layers.pad && x.layers.arp).toBe(true); }
    const light = s.slice(down, back).map(n); expect(light.at(-1)! - light[0]!).toBeGreaterThanOrEqual(3); for (let i = 1; i < light.length; i++) expect(light[i]! - light[i - 1]!).toBeOneOf([0, 1]);
    expect(s[back - 1]!.riser).not.toBeNull(); expect(s[back - 1]!.cut).toBe(true); expect(s[back]!.chord.name).toBe('i'); expect(s[back]!.crash).toBe(true);
    expect(c.extras).toBe(before + 1); expect(n(s[back]!)).toBeGreaterThan(7);
  });
  test('close level ups do not chain breakdowns', () => {
    const c = grooving(); c.send({ type: 'level', level: 2 }); run(c, 44); c.send({ type: 'level', level: 3 });
    const s = run(c, 16); expect(untilSection(s, 'breakdown')).toBe(-1); expect(c.extras).toBe(2);
  });
  test('tempo rises 1 a level to 140, only at bar lines, in small steps', () => {
    const c = grooving(); expect(c.tick().bpm).toBe(132); c.send({ type: 'level', level: 30 });
    let last = 132; const s = run(c, 200);
    for (const x of s) { if (x.bpm !== last) { expect(x.beat).toBe(0); expect(x.bpm - last).toBeLessThanOrEqual(.5); } last = x.bpm; }
    expect(last).toBe(140);
    const high = new Conductor(1); high.send({ type: 'start', level: 5 }); expect(high.tick().bpm).toBe(136);
  });
});

describe('colour', () => {
  test('a tall stack brings tension on the next bar and relief when it falls', () => {
    const c = grooving(); c.send({ type: 'lock', height: 13, hardDrop: false });
    expect(run(c, 4).some(x => x.pressure)).toBe(false);
    c.send({ type: 'lock', height: 14, hardDrop: false });
    const high = run(c, 4).at(-1)!; expect(high).toMatchObject({ pressure: true, highpass: true, sus: true });
    c.send({ type: 'lock', height: 8, hardDrop: false });
    const s = run(c, 4), i = s.findIndex(x => !x.pressure);
    expect(i).toBeGreaterThanOrEqual(0); expect(s[i]!.beat).toBe(0); expect(s[i]!.crash).toBe(true);
  });
  test('a T-spin stabs at the next beat, with or without lines', () => {
    for (const lines of [0, 2]) { const c = grooving(); c.send(clear(lines, { label: 'T-spin' })); const x = c.tick(); expect(x.stab).toBe(true); expect(x.gate).toBe(true); expect(run(c, 8).at(-1)!.gate).toBe(false); }
  });
  test('combos lift the arpeggio, then it settles', () => {
    const c = grooving(); c.send(clear(1, { combo: 2 })); expect(c.tick().boost).toBe(2);
    c.send(clear(1, { combo: 9 })); expect(c.tick().boost).toBe(3); expect(run(c, 20).at(-1)!.boost).toBe(0);
  });
  test('a perfect clear lifts the key until the phrase ends', () => {
    const c = grooving(); c.send(clear(1, { perfect: true }));
    const s = run(c, 80), up = s.findIndex(x => x.key === 2), down = s.findIndex((x, i) => i > up && x.key === 0);
    expect(up).toBeLessThan(4); expect(down - up).toBeGreaterThanOrEqual(16); expect(s[down]).toMatchObject({ beat: 0 }); expect(s[down]!.bar % 8).toBe(0);
  });
  test('the hard drop thud only sounds when the drums are out', () => {
    const c = grooving(); c.send({ type: 'lock', height: 3, hardDrop: true }); expect(c.tick().thud).toBe(false);
    c.send({ type: 'level', level: 2 }); run(c, 6); c.send({ type: 'lock', height: 3, hardDrop: true }); expect(c.tick().thud).toBe(true); expect(c.tick().thud).toBe(false);
  });
});

describe('ending and position', () => {
  test('game over: drums stop at once, a last chord, then silence', () => {
    const c = grooving(); c.send({ type: 'gameover' });
    const s = run(c, 40);
    expect(s[0]).toMatchObject({ section: 'ending', final: true }); expect(s[0]!.layers.kick).toBe(false); expect(s[1]!.final).toBe(false);
    expect(s.at(-1)).toMatchObject({ section: 'silent' }); expect(Object.values(s.at(-1)!.layers).some(Boolean)).toBe(false);
    c.send({ type: 'start', level: 1 }); expect(c.tick()).toMatchObject({ section: 'intro', bar: 0, beat: 0 });
  });
  test('game over wins over everything sent with it; reset goes back to idle', () => {
    const c = grooving(); c.send(clear(4)); c.send({ type: 'gameover' }); expect(c.tick().section).toBe('ending');
    c.send({ type: 'reset' }); expect(c.tick().section).toBe('idle');
  });
  test('resuming goes to the next bar line and never past a pending drop', () => {
    for (let i = 0; i < 4; i++) { const c = grooving(); run(c, 1 + i); c.send(clear(4)); c.tick(); c.skipToBar(); const x = c.tick(); expect(x.beat).toBe(0); expect(['drop', 'tension']).toContain(x.section); }
  });
});

describe('long play', () => {
  const play = (seed: number, sendSeed = 7) => {
    const c = new Conductor(0); c.send({ type: 'start', level: 1, seed }); let r = sendSeed, level = 1; const out: MusicState[] = [];
    for (let i = 0; i < 2700; i++) {
      r = (r * 16807) % 2147483647;
      if (r % 9 === 0) c.send(clear(1 + (r % 4), { combo: r % 3, label: r % 5 ? '' : 'T-spin', perfect: r % 40 === 0 }));
      if (r % 97 === 0) c.send({ type: 'level', level: ++level });
      if (r % 3 === 0) c.send({ type: 'lock', height: r % 20, hardDrop: r % 2 === 0 });
      out.push(c.tick());
    }
    return out;
  };
  test('the same seed and events give the same music', () => { expect(play(5)).toEqual(play(5)); expect(play(5)).not.toEqual(play(6)); });
  test('a new game with the same seed repeats the tune; with a new seed it does not', () => {
    const c = new Conductor(9), game = (seed?: number) => { c.send({ type: 'start', level: 1, seed }); return run(c, 300); };
    const first = game(); expect(game()).toEqual(first); expect(game(10)).not.toEqual(first); expect(game(9)).toEqual(first);
  });
  test('values stay in range under a storm of events', () => {
    for (const s of play(3)) for (const v of [s.filter, s.energy]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
  test('20 quiet minutes keep changing', () => {
    const c = new Conductor(2); c.send({ type: 'start', level: 1 });
    const phrases = new Map<string, number>(); const s = run(c, 2640);
    for (let i = 0; i + 32 <= s.length; i += 32) { const k = JSON.stringify(s.slice(i, i + 32).map(({ bar, sectionBar, style, ...x }) => x)); phrases.set(k, (phrases.get(k) ?? 0) + 1); }
    expect(phrases.size).toBe(82); expect(untilSection(s, 'breakdown')).toBeGreaterThan(64);
  });
});
