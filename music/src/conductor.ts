/** Decides what the music does. Pure: no audio, no DOM, no clock. Send it game events, call tick() once per beat. */
import { type Chord, type Loop, loopOf } from './harmony';
import { hash } from './random';
import { EXTRAS, type Style, styleOf } from './style';

export type GameEvent =
  | { type: 'start'; level: number; /** A new tune. Without one the last is used again. */ seed?: number }
  | { type: 'reset'; seed?: number }
  | { type: 'gameover' }
  | { type: 'clear'; lines: number; label: string; combo: number; perfect: boolean }
  | { type: 'level'; level: number }
  | { type: 'lock'; height: number; hardDrop: boolean };

export type Section = 'idle' | 'intro' | 'groove' | 'tension' | 'drop' | 'breakdown' | 'ending' | 'silent';
export type Layer = 'kick' | 'bass' | 'openHat' | 'closedHat' | 'clap' | 'pad' | 'arp' | 'ride' | 'counter' | 'perc' | 'sparkle' | 'lead';
/** How far a build-up has got at the start and end of this beat, 0-1. */
export interface Span { from: number; to: number }

export interface MusicState {
  bar: number; beat: number;
  section: Section; sectionBar: number;
  style: Style;
  chord: Chord;
  /** The same chord again, voiced higher: for loops that repeat a chord. */
  raised: boolean;
  /** Semitones the whole tune is lifted by. */
  key: number;
  /** Play the chord without its third. */
  sus: boolean;
  bpm: number;
  layers: Record<Layer, boolean>;
  filter: number; energy: number;
  /** Arpeggio lift from combos, 0-3. */
  boost: number;
  pressure: boolean; highpass: boolean;
  crash: boolean;
  /** The snare that marks the drop. */
  mark: boolean;
  stab: boolean; gate: boolean; thud: boolean;
  /** The last chord of the game: hold it. */
  final: boolean;
  /** Everything silent for this beat. */
  mute: boolean;
  /** Silent for the last half of this beat. */
  cut: boolean;
  fill: number | null;
  roll: Span | null; riser: Span | null;
  /** The roll has only a bar or so, so it starts faster. */
  short: boolean;
  /** Seeds for the note patterns: motif changes every 32 bars, variation every 8. */
  motif: number; variation: number;
  /** Seeds the lead: one melody for the whole tune, so the breakdown can hint at what the drop plays. */
  tune: number;
}

const LAYERS: Layer[] = ['kick', 'bass', 'openHat', 'closedHat', 'clap', 'pad', 'arp', 'ride', 'counter', 'perc', 'sparkle', 'lead'];
const BAR = 4, PHRASE = 8 * BAR, MOTIF = 32 * BAR;
const INTRO = 16 * BAR, DROP = 16 * BAR, BREAKDOWN = 8 * BAR, LONG_BREAKDOWN = 16 * BAR, ENDING = 6 * BAR;
/** Bars of unbroken groove before the music takes a breakdown of its own. */
const RESTLESS = 56 * BAR;
/** Least time between two breakdowns. */
const APART = 8 * BAR;
/** How long a chord loop is kept before a section may bring the next one. */
const LOOP_LIFE = 64 * BAR;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** The first multiple of n at or after beat b. */
const next = (b: number, n: number) => Math.ceil(b / n) * n;
export class Conductor {
  /** Layers earned by levelling up. */
  extras = 0;
  #seed: number; #style: Style; #loop: Loop;
  #inbox: GameEvent[] = [];
  #beat = -1;
  #section: Section = 'idle';
  #from = 0;
  #until = Infinity;
  #place = 0; #chordSince = 0; #loopNumber = 0; #loopSince = 0;
  #chordAt = Infinity; #crashAt = -1;
  #bpm = 132; #bpmGoal = 132; #level = 1;
  #fillFrom = 0; #fillUntil = 0; #fill = 0;
  #rollFrom = 0; #rollUntil = 0;
  #gateUntil = 0;
  #boost = 0; #boostUntil = 0;
  #liftFrom = 0; #liftUntil = 0;
  #wantBreakdown = false; #freshLayer = false; #lastBreak = 0;
  #height = 0; #pressure = false;
  #heat = 0;

  constructor(seed: number) { this.#seed = seed; this.#style = styleOf(seed); this.#loop = loopOf(seed, this.#style.mode); }

  get loop() { return this.#loop; }

  send(e: GameEvent) { this.#inbox.push(e); }

  /** After a pause: the next tick() is the first beat of a bar. */
  skipToBar() { this.#beat = next(this.#beat + 1, BAR) - 1; }

  tick(): MusicState {
    let b = ++this.#beat, crash = false, stab = false, thud = false, final = false;
    const events = this.#inbox; this.#inbox = [];
    // A new game, a reset or a game over makes whatever came before it irrelevant.
    const cut = events.findLastIndex(e => e.type === 'start' || e.type === 'reset' || e.type === 'gameover');
    if (cut >= 0) {
      const e = events[cut]!;
      if (e.type === 'start' || e.type === 'reset') {
        b = this.#beat = 0; this.#fresh(e.type === 'start' ? e.level : 1, e.seed ?? this.#seed); this.#enter(e.type === 'start' ? 'intro' : 'idle', e.type === 'start' ? INTRO : Infinity);
      } else {
        if (this.#section !== 'ending' && this.#section !== 'silent') { this.#calm(); this.#enter('ending', ENDING); this.#place = 0; final = true; }
      }
    }
    for (const e of events.slice(cut + 1)) {
      if (e.type === 'lock') { this.#height = e.height; if (e.hardDrop) thud = true; }
      if (this.#section === 'idle' || this.#section === 'ending' || this.#section === 'silent') continue;
      if (e.type === 'level' && e.level > this.#level) { this.#level = e.level; this.#bpmGoal = tempo(e.level); this.#wantBreakdown = true; }
      if (e.type === 'clear') { if (/t-spin/i.test(e.label)) { stab = true; this.#gateUntil = next(b + 2, BAR); } this.#cleared(e, b); }
    }
    if (b % BAR === 0) crash = this.#bar(b);
    if (this.#crashAt === b) crash = true;

    const layers = this.#layers(b), at = this.#section;
    const progress = this.#until === Infinity ? 0 : (b - this.#from) / (this.#until - this.#from);
    const span = (from: number, until: number): Span | null => (b >= from && b < until ? { from: (b - from) / (until - from), to: (b + 1 - from) / (until - from) } : null);
    const pressure = this.#pressure && (at === 'groove' || at === 'intro');
    const energy = this.#energy(progress);
    return {
      bar: Math.floor(b / BAR), beat: b % BAR, section: at, sectionBar: Math.floor((b - this.#from) / BAR),
      style: this.#style, chord: this.#loop.chords[this.#place]!, raised: this.#place > 0 && this.#loop.chords[this.#place] === this.#loop.chords[this.#place - 1], key: b >= this.#liftFrom && b < this.#liftUntil ? 2 : 0, sus: pressure || at === 'tension',
      bpm: this.#bpm, layers, filter: this.#filter(b, progress), energy,
      boost: b < this.#boostUntil ? this.#boost : 0, pressure, highpass: pressure,
      crash, mark: at === 'drop' && b === this.#from, stab, gate: b < this.#gateUntil && at !== 'tension', thud: thud && !layers.kick && at !== 'tension' && at !== 'silent', final,
      mute: at === 'tension' && b === this.#until - 1,
      cut: at === 'breakdown' && b === this.#until - 1,
      fill: b >= this.#fillFrom && b < this.#fillUntil ? this.#fill : this.#turnaround(b),
      roll: at === 'breakdown' && this.#rollUntil <= b ? span(this.#until - this.#build / 2, this.#until) : span(this.#rollFrom, this.#rollUntil),
      short: at !== 'breakdown' || this.#rollUntil > b,
      riser: at === 'tension' ? span(this.#from, this.#until) : at === 'breakdown' ? span(this.#until - this.#build, this.#until) : null,
      tune: this.#pick(9, 0), motif: this.#pick(1, Math.floor(b / MOTIF)), variation: this.#pick(2, Math.floor(b / PHRASE)),
    };
  }

  #pick(what: number, n: number) { return hash(this.#seed, what, n); }

  #enter(section: Section, beats: number) { this.#section = section; this.#from = this.#beat; this.#until = this.#beat + beats; }

  /** Length of the build-up that ends a breakdown. */
  get #build() { return (this.#until - this.#from) / 2; }

  /** Drops every plan that has not played yet. */
  #calm() {
    this.#chordAt = Infinity; this.#crashAt = -1; this.#fillUntil = this.#rollUntil = this.#gateUntil = this.#boostUntil = this.#liftUntil = 0;
    this.#wantBreakdown = this.#freshLayer = this.#pressure = false;
  }

  #fresh(level: number, seed: number) {
    this.#calm(); this.#seed = seed; this.#style = styleOf(seed); this.#loop = loopOf(seed, this.#style.mode);
    this.extras = 0; this.#loopNumber = this.#loopSince = this.#place = this.#chordSince = this.#heat = this.#height = this.#lastBreak = 0;
    this.#level = level; this.#bpm = this.#bpmGoal = tempo(level);
  }

  #cleared(e: Extract<GameEvent, { type: 'clear' }>, b: number) {
    this.#height = Math.max(0, this.#height - e.lines);
    this.#heat = clamp(this.#heat + e.lines * .07);
    if (e.combo > 0) { this.#boost = Math.min(3, e.combo); this.#boostUntil = b + 4 * BAR; }
    const building = this.#section === 'tension';
    if (e.lines >= 4 && !building) {
      if (this.#section === 'breakdown') { this.#wantBreakdown = false; this.#lastBreak = b; }
      this.#enter('tension', next(b + 3, BAR) - b);
      this.#rollFrom = b; this.#rollUntil = this.#until; this.#fillUntil = 0; this.#chordAt = Infinity; this.#crashAt = -1;
    } else if (e.lines === 3 && !building) {
      this.#rollFrom = b; this.#rollUntil = this.#chordAt = this.#crashAt = next(b + 2, BAR);
    } else if (e.lines > 0 && !building) {
      this.#chordAt = Math.min(this.#chordAt, next(b, BAR));
      this.#fillFrom = b; this.#fillUntil = b + e.lines; this.#fill = this.#pick(3, b) % 4;
    }
    if (e.perfect) { this.#liftFrom = this.#section === 'tension' ? this.#until : next(b, BAR); this.#liftUntil = next(this.#liftFrom + 4 * BAR, PHRASE); }
  }

  /** Everything that may only change at a bar line. Returns whether to mark it with a crash. */
  #bar(b: number): boolean {
    let crash = false;
    if (b >= this.#until) {
      if (this.#section === 'intro') { this.#enter('groove', Infinity); this.#lastBreak = b - APART; this.#home(b); crash = true; }
      else if (this.#section === 'tension') { this.#enter('drop', DROP); if (this.#freshLayer) this.#earn(); this.#home(b); crash = true; }
      else if (this.#section === 'drop') { this.#lastBreak = Math.min(this.#lastBreak, b - APART); this.#enter('groove', Infinity); this.#renew(b); }
      else if (this.#section === 'breakdown') { this.#enter('groove', Infinity); if (this.#freshLayer) this.#earn(); this.#lastBreak = b; this.#home(b); crash = true; }
      else if (this.#section === 'ending') this.#enter('silent', Infinity);
    }
    if (this.#wantBreakdown && this.#section !== 'drop' && this.#section !== 'tension') {
      this.#wantBreakdown = false;
      if (this.#section === 'groove' && b - this.#lastBreak >= APART) { this.#freshLayer = true; this.#enter('breakdown', BREAKDOWN); this.#renew(b); this.#home(b); crash = false; }
      else if (this.#section === 'breakdown') this.#freshLayer = true;
      else { this.#earn(); crash = true; }
    } else if (this.#section === 'groove' && b - Math.max(this.#lastBreak, this.#from) >= RESTLESS && b % PHRASE === 0) { this.#enter('breakdown', LONG_BREAKDOWN); this.#renew(b); this.#home(b); }

    const hold = this.#style.hold * (this.#section === 'idle' ? 2 : 1), moving = this.#section !== 'tension' && this.#section !== 'ending' && this.#section !== 'silent';
    if (b >= this.#chordAt) this.#advance(b, true); else if (moving && this.#chordAt === Infinity && b - this.#chordSince >= hold) this.#advance(b, false);

    if (this.#bpm < this.#bpmGoal) this.#bpm = Math.min(this.#bpmGoal, this.#bpm + .5);
    this.#heat = Math.max(0, this.#heat - .012);
    const was = this.#pressure;
    this.#pressure = this.#height > (was ? 11 : 13);
    if (was && !this.#pressure && this.#section === 'groove') crash = true;
    return crash;
  }

  #earn() { this.#freshLayer = false; this.extras = Math.min(EXTRAS.length, this.extras + 1); }

  /** Back to the first chord of the loop. */
  #home(b: number) { this.#place = 0; this.#chordSince = b; this.#chordAt = Infinity; }

  /** Moves to the next loop if this one has had its time. Called only where a section starts, never into a drop. */
  #renew(b: number) {
    if (b - this.#loopSince < LOOP_LIFE) return;
    const was = this.#loop.chords.map(x => x.name).join();
    do this.#loop = loopOf(this.#seed, this.#style.mode, ++this.#loopNumber); while (this.#loop.chords.map(x => x.name).join() === was);
    this.#loopSince = b; this.#home(b);
  }

  /** The loop's next chord. A line clear asks for one that sounds different, so it skips repeats. */
  #advance(b: number, different: boolean) {
    const { chords } = this.#loop, was = chords[this.#place];
    do this.#place = (this.#place + 1) % chords.length; while (different && chords[this.#place] === was);
    this.#chordSince = b; this.#chordAt = Infinity;
  }

  #layers(b: number): Record<Layer, boolean> {
    const on = (...l: Layer[]) => Object.fromEntries(LAYERS.map(x => [x, l.includes(x)])) as Record<Layer, boolean>;
    const bar = Math.floor((b - this.#from) / BAR);
    switch (this.#section) {
      case 'idle': return on('pad', 'arp');
      case 'intro': return on('pad', 'arp', ...(bar >= 2 ? ['kick'] as const : []), ...(bar >= 4 ? ['closedHat'] as const : []), ...(bar >= 6 ? ['bass'] as const : []), ...(bar >= 8 ? ['openHat'] as const : []), ...(bar >= 12 ? ['clap'] as const : []));
      case 'tension': return b === this.#until - 1 ? on() : on('pad', 'arp');
      case 'drop': {
        const l = on(...LAYERS), beat = b - this.#from;
        if (this.#style.drop === 'late kick' && beat < this.#style.late) l.kick = l.bass = false;
        // The beat alone for a bar; the bass coming back is the drop.
        if (this.#style.drop === 'beat first' && beat < BAR) return on('kick', 'openHat', 'closedHat', 'clap', 'ride');
        return l;
      }
      case 'breakdown': {
        // Pad and arpeggio, then the lead's tune at a distance, then the light drums one at a time.
        const built = (b - this.#from - this.#build) / this.#build;
        return on('pad', 'arp', ...(bar >= 2 ? ['lead'] as const : []), ...(built >= 0 ? ['closedHat'] as const : []), ...(built >= .25 ? ['perc'] as const : []), ...(built >= .5 ? ['ride'] as const : []));
      }
      case 'groove': {
        const l = on('kick', 'bass', 'openHat', 'closedHat', 'clap', 'pad', 'arp', ...this.#style.extras.slice(0, this.extras));
        // From the second phrase on, some phrases rest one layer.
        const phrase = Math.floor(b / PHRASE), rest = (['openHat', 'closedHat', 'clap', 'ride', 'counter', null, null, null] as const)[this.#pick(6, phrase) % 8];
        if (rest && b - this.#from >= PHRASE) l[rest] = false;
        l.lead = this.#energy(0) >= .82;
        return l;
      }
      default: return on();
    }
  }

  /** Every other 8-bar phrase ends with a fill of its own. */
  #turnaround(b: number): number | null {
    return this.#section === 'groove' && b % PHRASE === PHRASE - 1 && this.#pick(7, b) % 2 ? this.#pick(8, b) % 4 : null;
  }

  #energy(progress: number): number {
    switch (this.#section) {
      case 'idle': return .1;
      case 'intro': return .2 + .4 * progress;
      case 'groove': return clamp(.6 + this.extras * .025 + this.#heat * .35);
      case 'tension': return .85;
      case 'drop': return 1;
      case 'breakdown': return .35 + .3 * progress;
      default: return 0;
    }
  }

  #filter(b: number, progress: number): number {
    switch (this.#section) {
      case 'idle': return .16 + .08 * Math.sin(b / 40);
      case 'intro': return .1 + .5 * progress;
      // Two slow waves whose periods do not line up, so the sweep does not repeat for a long time.
      case 'groove': return clamp(.52 + .2 * Math.sin((b * 2 * Math.PI) / (24 * BAR)) + .08 * Math.sin((b * 2 * Math.PI) / (37 * BAR)) + this.#heat * .2 - (this.#pressure ? .1 : 0));
      case 'tension': return .45 + .5 * progress;
      case 'drop': return .92 - .22 * progress;
      case 'breakdown': return .3 + .5 * progress;
      default: return .1;
    }
  }
}

/** 132 BPM at level 1, 1 more a level, at most 140. */
const tempo = (level: number) => Math.min(140, 131 + Math.max(1, level));
