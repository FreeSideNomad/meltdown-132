import { expect, test } from 'bun:test';
import { Conductor } from '../src/conductor';
import { SCALES } from '../src/harmony';
import { arpNote, bassNote, chordOf, counterNote, leadNote, PlayerMelody, sparkleNote } from '../src/notes';

const states = (seed: number) => { const c = new Conductor(seed); c.send({ type: 'start', level: 1 }); return Array.from({ length: 500 }, (_, i) => { if (i % 90 === 70) c.send({ type: 'clear', lines: 1 + (i % 4), label: '', combo: i % 4, perfect: i % 180 === 70 }); return c.tick(); }); };
const tune = (seed: number) => states(seed).flatMap(s => [0, 1, 2, 3].map(n => { const i = s.beat * 4 + n; return [bassNote(s, i), arpNote(s, i), leadNote(s, i), counterNote(s, i), sparkleNote(s, i)]; }));

test('the same seed gives the same notes', () => { expect(tune(4)).toEqual(tune(4)); expect(tune(4)).not.toEqual(tune(5)); });
test('the bass leaves the kick its beats, and everything stays in range and in key', () => {
  for (let seed = 0; seed < 40; seed++) for (const s of states(seed)) {
    const inKey = (n: number) => SCALES[s.style.mode].includes((n - s.key - s.style.home + 120) % 12), chord = chordOf(s);
    expect(chord.every((n, i) => i === 0 || n > chord[i - 1]!)).toBe(true); expect(chord.every(inKey)).toBe(true); expect(chord[0]).toBeGreaterThanOrEqual(54); expect(chord[3]).toBeLessThan(90);
    expect(bassNote(s, s.beat * 4)).toBeNull();
    for (let n = 0; n < 4; n++) {
      const i = s.beat * 4 + n, bass = bassNote(s, i);
      if (bass) { expect(bass.note).toBeGreaterThanOrEqual(28); expect(bass.note).toBeLessThan(54); }
      for (const x of [bass?.note, arpNote(s, i)?.note, leadNote(s, i)?.note, counterNote(s, i), sparkleNote(s, i)]) if (typeof x === 'number') { expect(x).toBeLessThan(115); expect(inKey(x)).toBe(true); }
    }
  }
});
test('the player\'s notes are in key and in range, thin out when a key repeats, and stop for the build-up', () => {
  const m = new PlayerMelody(), s = states(4)[300]!; let played = 0;
  for (let at = 0; at < 400; at++) { const note = m.press(at % 7 === 0 ? 'rotate' : 'move', s, at); if (note) { played++; expect(SCALES[s.style.mode]).toContain((note.note - s.key - s.style.home + 120) % 12); expect(note.note).toBeGreaterThan(66); expect(note.note).toBeLessThan(94); } }
  expect(played).toBeLessThan(360);
  const held = new PlayerMelody(); expect(Array.from({ length: 20 }, (_, at) => held.press('move', s, at)).filter(Boolean).length).toBeLessThanOrEqual(12);
  expect(m.press('rotate', { ...s, section: 'tension' }, 500)).toBeNull();
});
