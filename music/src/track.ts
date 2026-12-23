/** The instruments, the mix, and what each sixteenth note plays. */
import type { MusicState, Section } from './conductor';
import { arpNote, bassNote, chordOf, counterNote, leadNote, sparkleNote } from './notes';
import { HATS, type Style } from './style';
import { BiquadFilter, Compressor, type Context, Convolver, FatOscillator, FeedbackDelay, Gain, Limiter, MembraneSynth, Noise, Oscillator, Panner, ToneAudioBuffer, WaveShaper } from './tone';

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
interface Param { setTargetAtTime(value: number, time: number, constant: number): unknown }
interface Disposable { dispose(): unknown }

/** Stereo noise that dies away over `seconds`: the reverb's impulse response, made here so nothing is downloaded. */
function room(context: Context, seconds: number): ToneAudioBuffer {
  const length = Math.floor(context.sampleRate * seconds), sides = [new Float32Array(length), new Float32Array(length)];
  let r = 22222;
  for (const data of sides) for (let i = 0, soft = 0; i < length; i++) {
    r = (r * 16807) % 2147483647;
    const at = i / length;
    soft += (r / 1073741823 - 1 - soft) * (.75 - .6 * at); // the tail gets darker as it fades
    data[i] = soft * (1 - at) * Math.exp(-5 * at) * Math.min(1, i / 400);
  }
  return ToneAudioBuffer.fromArray(sides);
}

type Wave = 'sawtooth' | 'square' | 'sawtooth6' | 'square8' | 'triangle';
/** Tuned by level as well as tone: `gain` evens them out. */
interface Preset { wave: Wave; spread: number; q: number; gain: number; bright: number }
const PLUCKS: Preset[] = [
  { wave: 'sawtooth', spread: 14, q: 4, gain: .5, bright: 1 },
  { wave: 'square', spread: 8, q: 2.5, gain: .36, bright: .8 },
  { wave: 'sawtooth', spread: 34, q: 8, gain: .42, bright: 1.25 },
];
const PADS: Preset[] = [
  { wave: 'sawtooth', spread: 24, q: .8, gain: .2, bright: 1 },
  { wave: 'square8', spread: 16, q: .8, gain: .16, bright: .85 },
  { wave: 'sawtooth6', spread: 40, q: 1.6, gain: .22, bright: 1.3 },
];
const LEADS: Preset[] = [
  { wave: 'sawtooth', spread: 26, q: 1.2, gain: .42, bright: 1 },
  { wave: 'square', spread: 10, q: 1.5, gain: .3, bright: .8 },
  { wave: 'sawtooth', spread: 52, q: 2.5, gain: .38, bright: 1.2 },
];

/** How hard each part drives the mix: quiet parts are lifted, and the drop is the loudest. */
const LEVEL: Record<Section, number> = { idle: .8, intro: .56, groove: .42, tension: .8, drop: .52, breakdown: .8, ending: .8, silent: .8 };

/** Straight up to .7, then bends so that nothing passes .97. The last safety net after the limiter. */
const ceiling = (x: number) => { const a = Math.abs(x); return Math.sign(x) * (a < .7 ? a : .7 + .27 * Math.tanh((a - .7) / .27)); };

/**
 * Oscillators and noise run all the time and notes only move gains and filters, so playing creates almost no
 * objects while the game renders. Every envelope is a pair of exponential glides from the current value, which cannot click.
 */
export class Track {
  #made: Disposable[] = []; #sources: { start(t: number): unknown }[] = [];
  #out: Gain; #mix: Gain; #lp: BiquadFilter; #hp: BiquadFilter; #gate: Gain; #doorLp: BiquadFilter; #door: Gain;
  #kick: MembraneSynth; #tom: MembraneSynth;
  #ducks: { gain: Gain; to: number }[] = [];
  #delay: FeedbackDelay;
  #bassLow: Oscillator; #bassSaw: Oscillator; #bassLp: BiquadFilter; #bassEnv: Gain;
  #pads: FatOscillator[]; #padLp: BiquadFilter; #padLevel: Gain; #padGate: Gain; #stab: Gain;
  #arp: FatOscillator; #arpLp: BiquadFilter; #arpEnv: Gain;
  #counter: Oscillator; #counterEnv: Gain; #sparkle: Oscillator; #sparkleEnv: Gain;
  #lead: FatOscillator; #leadLp: BiquadFilter; #leadEnv: Gain;
  #closed: Gain; #open: Gain; #clap: Gain; #snare: Gain; #body: Gain; #ride: Gain; #shaker: Gain; #crash: Gain; #riser: Gain; #riserBp: BiquadFilter; #slide: Oscillator; #slideEnv: Gain; #swell: Gain;
  #tap: Oscillator; #tapEnv: Gain;
  #pluckTone: Gain; #leadTone: Gain; #padTones: Gain[] = []; #style?: Style;
  #chord = ''; #gated = false; #muted = false; #rising = false; #section = ''; #bpm = 0; #lastKick = 0; #lastTom = 0; /** What the kick and toms settle on: the home note, near 55 Hz. */ #low = 55;

  constructor(context: Context, volume: number) {
    const keep = <T extends Disposable>(x: T): T => { this.#made.push(x); return x; };
    const gain = (value: number) => keep(new Gain({ context, gain: value }));
    const filter = (type: BiquadFilterType, frequency: number, Q = .7) => keep(new BiquadFilter({ context, type, frequency, Q }));
    const source = <T extends Disposable & { start(t: number): unknown }>(x: T): T => { this.#sources.push(x); return keep(x); };
    const osc = (type: 'sine' | 'triangle' | 'square' | 'sawtooth') => source(new Oscillator({ context, type, frequency: 110 }));
    const saws = (count: number, spread: number) => source(new FatOscillator({ context, type: 'sawtooth', frequency: 220, count, spread }));

    // Output, last to first.
    const out = this.#out = gain(volume).toDestination();
    const shape = keep(new WaveShaper({ context, mapping: ceiling, length: 4096 })).connect(out);
    const limiter = keep(new Limiter({ context, threshold: -5 })).connect(shape);
    const glue = keep(new Compressor({ context, threshold: -14, ratio: 2.5, knee: 8, attack: .015, release: .16 })).connect(limiter);
    this.#door = gain(0).connect(glue);
    this.#doorLp = filter('lowpass', 20000).connect(this.#door);
    this.#gate = gain(1).connect(this.#doorLp);
    this.#hp = filter('highpass', 20).connect(this.#gate);
    this.#lp = filter('lowpass', 20000).connect(this.#hp);
    this.#mix = gain(.5).connect(this.#lp);

    // Shared effects.
    const reverb = keep(new Convolver({ context, url: keep(room(context, 2.8)) }));
    const wet = gain(.5); this.#swell = gain(1); reverb.chain(filter('highpass', 220), this.#swell, wet, this.#mix);
    this.#delay = keep(new FeedbackDelay({ context, delayTime: .34, feedback: .42, wet: 1, maxDelay: 1 }));
    this.#delay.chain(filter('highpass', 400), gain(.8), this.#swell);
    const send = (from: Gain, to: Convolver | FeedbackDelay, amount: number) => from.connect(gain(amount).connect(to));
    /** A bus that dips every time the kick lands. */
    const ducked = (to: number, level: number) => { const g = gain(1); this.#ducks.push({ gain: g, to }); g.connect(gain(level).connect(this.#mix)); return g; };
    this.#ducks.push({ gain: wet, to: .22 });

    // Drums. Noise-based ones share one noise source.
    this.#kick = keep(new MembraneSynth({ context, pitchDecay: .028, octaves: 6.5, volume: 2, envelope: { attack: .001, attackCurve: 'linear', decay: .27, decayCurve: 'linear', sustain: 0, release: .02 } })).connect(this.#mix);
    this.#tom = keep(new MembraneSynth({ context, pitchDecay: .06, octaves: 2.2, volume: -9, envelope: { attack: .001, attackCurve: 'linear', decay: .24, sustain: 0, release: .05 } })).connect(this.#mix);
    const noise = source(new Noise({ context, type: 'white' }));
    const drum = (level: number, ...through: BiquadFilter[]) => { const env = gain(0); noise.chain(...through, env, gain(level).connect(this.#mix)); return env; };
    this.#closed = drum(.2, filter('highpass', 9000));
    this.#open = drum(.24, filter('highpass', 7000));
    this.#clap = drum(.62, filter('bandpass', 1500, 1.1)); send(this.#clap, reverb, .16);
    this.#snare = drum(.34, filter('highpass', 1800)); send(this.#snare, reverb, .1);
    this.#body = gain(0); osc('triangle').set({ frequency: 196 }).chain(this.#body, gain(.3), this.#mix);
    this.#ride = drum(.16, filter('bandpass', 10500, 2.5));
    this.#shaker = drum(.3, filter('bandpass', 5200, 1.6));
    this.#crash = drum(.3, filter('highpass', 4200)); send(this.#crash, reverb, .15);
    this.#riserBp = filter('bandpass', 300, 1.4); this.#riser = drum(1.3, this.#riserBp); send(this.#riser, reverb, .2);
    this.#slideEnv = gain(0); this.#slideEnv.connect(gain(.16).connect(this.#mix)); send(this.#slideEnv, reverb, .12);
    this.#slide = osc('sawtooth').connect(filter('bandpass', 1400, .6).connect(this.#slideEnv));

    // Bass: a saw through a snappy filter over a clean sine.
    const bassBus = ducked(.05, .95);
    this.#bassEnv = gain(0).connect(bassBus);
    this.#bassLp = filter('lowpass', 200, 3).connect(this.#bassEnv);
    this.#bassSaw = osc('sawtooth').connect(gain(.42).connect(this.#bassLp));
    this.#bassLow = osc('sine').connect(gain(.5).connect(this.#bassEnv));

    // Pad: four voices of three detuned saws, always sounding, shaped by one filter. The stab borrows the same voices.
    const padBus = ducked(.3, .85);
    this.#padLevel = gain(0).connect(padBus); send(this.#padLevel, reverb, .32);
    this.#padGate = gain(1).connect(this.#padLevel);
    this.#padLp = filter('lowpass', 500, .8).connect(filter('highpass', 180).connect(this.#padGate));
    this.#stab = gain(0).connect(gain(.55).connect(this.#mix)); send(this.#stab, reverb, .5); send(this.#stab, this.#delay, .3);
    const stabLp = filter('lowpass', 4200, 1.5).connect(filter('highpass', 320).connect(this.#stab));
    this.#pads = [-.5, .35, -.25, .5].map(pan => {
      const place = keep(new Panner({ context, pan })), level = gain(.2), voice = saws(3, 24);
      this.#padTones.push(level); voice.chain(level, place); place.connect(this.#padLp); place.connect(stabLp);
      return voice;
    });

    // Plucks.
    const arpBus = ducked(.35, .7);
    this.#arpEnv = gain(0).connect(arpBus); send(this.#arpEnv, this.#delay, .26); send(this.#arpEnv, reverb, .14);
    this.#arpLp = filter('lowpass', 800, 4).connect(this.#arpEnv);
    this.#pluckTone = gain(.5).connect(this.#arpLp); this.#arp = saws(2, 14).connect(this.#pluckTone);
    this.#counterEnv = gain(0); this.#counterEnv.connect(gain(.2).connect(arpBus)); send(this.#counterEnv, this.#delay, .14); send(this.#counterEnv, reverb, .12);
    this.#counter = osc('triangle').connect(this.#counterEnv);
    this.#sparkleEnv = gain(0); this.#sparkleEnv.chain(gain(.09), keep(new Panner({ context, pan: .45 })), arpBus); send(this.#sparkleEnv, this.#delay, .07);
    this.#sparkle = osc('square').connect(this.#sparkleEnv);

    const leadBus = ducked(.6, .34);
    this.#leadEnv = gain(0).connect(leadBus); send(this.#leadEnv, this.#delay, .16); send(this.#leadEnv, reverb, .2);
    this.#leadLp = filter('lowpass', 3200, 1.2).connect(this.#leadEnv);
    this.#leadTone = gain(.42).connect(this.#leadLp); this.#lead = saws(3, 26).connect(this.#leadTone);

    // The player's own notes: a round pluck, off to one side.
    this.#tapEnv = gain(0); this.#tapEnv.chain(gain(.15), keep(new Panner({ context, pan: -.4 })), this.#mix); send(this.#tapEnv, this.#delay, .1); send(this.#tapEnv, reverb, .08);
    this.#tap = osc('triangle').connect(this.#tapEnv);
  }

  /** Sets the timbres of a new tune. */
  #dress(style: Style) {
    this.#style = style; this.#low = hz(31 + ((style.home + 5) % 12));
    const pluck = PLUCKS[style.pluck]!, pad = PADS[style.pad]!, lead = LEADS[style.lead]!;
    const wear = (o: FatOscillator, x: Preset) => { o.type = x.wave; o.spread = x.spread; };
    wear(this.#arp, pluck); this.#pluckTone.gain.value = pluck.gain; this.#arpLp.Q.value = pluck.q;
    this.#pads.forEach(o => wear(o, pad)); this.#padTones.forEach(g => { g.gain.value = pad.gain; }); this.#padLp.Q.value = pad.q;
    wear(this.#lead, lead); this.#leadTone.gain.value = lead.gain; this.#leadLp.Q.value = lead.q;
  }

  /** One note of the player's part. */
  tap(note: number, velocity: number, t: number) { this.#tap.frequency.setValueAtTime(hz(note), t); this.#hit(this.#tapEnv.gain, t, velocity, .22, .003, .015); }

  #glide(p: Param, to: number, t: number, seconds: number) { p.setTargetAtTime(to, t, Math.max(.0008, seconds / 3)); }
  /** Up fast, down over `decay`, starting to fall after `hold`. */
  #hit(p: Param, t: number, peak: number, decay: number, attack = .003, hold = attack) { this.#glide(p, peak, t, attack); this.#glide(p, 0, t + Math.max(hold, attack), decay); }

  /** Starts the oscillators. Call once the context runs: before that Tone warns about each of them. */
  start() { for (const x of this.#sources.splice(0)) x.start(0); }

  set volume(v: number) { this.#out.gain.rampTo(v, .05); }

  open(t: number, seconds: number) { this.#glide(this.#door.gain, 1, t, seconds); this.#glide(this.#doorLp.frequency, 20000, t, seconds); }
  close(t: number, seconds: number) { this.#glide(this.#door.gain, 0, t, seconds); this.#glide(this.#doorLp.frequency, 260, t, seconds * .7); }

  /** Plays sixteenth `n` (0-3) of the beat described by s, at audio time t; `d` is the length of a sixteenth. */
  play(s: MusicState, n: number, t: number, d: number) {
    if (s.style !== this.#style) this.#dress(s.style);
    if (n === 0) this.#beat(s, t, d);
    if (s.cut && n === 2) { this.#glide(this.#gate.gain, 0, t, .012); this.#muted = true; }
    const { style } = s, pluckTone = PLUCKS[style.pluck]!, leadTone = LEADS[style.lead]!;
    const i = s.beat * 4 + n, on = s.layers, loud = .75 + s.energy * .25;
    if (s.mute) return;

    if (on.kick && n === 0) this.#hitKick(t, s.section === 'intro' ? .8 : 1);
    if (on.closedHat && (n !== 2 || !on.openHat) && (s.pressure || HATS[style.hats]![n])) this.#hit(this.#closed.gain, t, (s.pressure ? .9 : HATS[style.hats]![n]!) * loud, .05);
    if (on.closedHat && s.pressure && n % 2 === 1) this.#hit(this.#closed.gain, t + d / 2, .5, .035);
    if (on.openHat && n === 2) this.#hit(this.#open.gain, t, loud, .16, .002, .045);
    if (on.clap && n === 0 && s.beat % 2 === 1) { for (const late of [0, .011, .021]) this.#hit(this.#clap.gain, t + late, .75, .02, .001, .003); this.#hit(this.#clap.gain, t + .031, 1, .19, .001, .006); }
    if (on.ride && n % 2 === 0) this.#hit(this.#ride.gain, t, n === 0 ? .9 : .55, .2);
    if (on.perc && [3, 6, 11, 14].includes(i)) this.#hit(this.#shaker.gain, t, i % 2 ? .8 : .55, .05);

    const low = on.bass ? bassNote(s, i) : null;
    if (low !== null) {
      const held = Math.min(low.length, 3.85 - n - style.swing * 2); // gone before the next kick
      this.#bassSaw.frequency.setValueAtTime(hz(low.note), t); this.#bassLow.frequency.setValueAtTime(hz(low.note), t);
      this.#glide(this.#bassLp.frequency, 260 + 1500 * s.filter * s.filter + (n === 2 ? 220 : 0), t, .004); this.#glide(this.#bassLp.frequency, 130, t + .015, d * (1 + held * .8));
      this.#hit(this.#bassEnv.gain, t, n === 2 ? 1 : .88, .06, .004, d * held * .9);
    }
    const pluck = on.arp ? arpNote(s, i) : null;
    if (pluck) for (const late of pluck.twice ? [0, d / 2] : [0]) {
      this.#arp.frequency.setValueAtTime(hz(pluck.note), t + late);
      const top = Math.min(11000, 320 * 2 ** (s.filter * 4.6) * (.7 + .5 * pluck.velocity) * pluckTone.bright);
      this.#glide(this.#arpLp.frequency, top, t + late, .004); this.#glide(this.#arpLp.frequency, top * .22, t + late + .01, style.gate);
      this.#hit(this.#arpEnv.gain, t + late, pluck.velocity, late || pluck.twice ? .09 : style.gate, .003, .02);
    }
    const second = on.counter ? counterNote(s, i) : null;
    if (second !== null) { this.#counter.frequency.setValueAtTime(hz(second), t); this.#hit(this.#counterEnv.gain, t, .9, .55, .006, .05); }
    const high = on.sparkle ? sparkleNote(s, i) : null;
    if (high !== null) { this.#sparkle.frequency.setValueAtTime(hz(high), t); this.#hit(this.#sparkleEnv.gain, t, .8, .12); }
    const sung = on.lead ? leadNote(s, i) : null;
    if (sung) {
      this.#glide(this.#lead.frequency, hz(sung.note), t, .035);
      this.#glide(this.#leadLp.frequency, (1500 + 3800 * s.filter) * leadTone.bright, t, .03); this.#glide(this.#leadLp.frequency, 1500, t + .1, sung.length * d);
      this.#hit(this.#leadEnv.gain, t, s.section === 'breakdown' ? .5 : .95, .16, .02, sung.length * d * .86);
    }

    if (s.gate) this.#glide(this.#padGate.gain, [1, 0, 1, 1, 0, 1, 0, 1][i % 8] ? 1.5 : 0, t, .008);
    else if (this.#gated) this.#glide(this.#padGate.gain, 1, t, .03);
    this.#gated = s.gate;
    if (s.stab && (n === 0 || n === 3)) this.#hit(this.#stab.gain, t, n === 0 ? 1 : .7, .16, .003, .07);

    if (s.roll) this.#roll(s.roll.from + (s.roll.to - s.roll.from) * (n / 4), n, t, d, s.short);
    else if (s.fill !== null) this.#fill(s.fill, n, t, d, on.kick);
  }

  /** What changes at most once a beat. */
  #beat(s: MusicState, t: number, d: number) {
    const beat = d * 4, entered = s.section !== this.#section;
    this.#section = s.section;
    if (s.bpm !== this.#bpm) {
      const dotted = 45 / s.bpm; // three sixteenths
      if (this.#bpm) this.#delay.delayTime.linearRampTo(dotted, beat, t); else this.#delay.delayTime.setValueAtTime(dotted, t);
      this.#bpm = s.bpm;
    }
    // Close for the silent beat, and open a moment early so the drop's first kick is whole.
    if (s.mute) this.#glide(this.#gate.gain, 0, t, .012); else if (this.#muted) this.#gate.gain.setValueAtTime(1, t - .003);
    this.#muted = s.mute;

    const notes = chordOf(s), name = notes.join();
    if (name !== this.#chord) { this.#pads.forEach((v, k) => this.#glide(v.frequency, hz(notes[k]!), t, this.#chord ? .03 : .001)); this.#chord = name; }
    this.#glide(this.#padLp.frequency, PADS[s.style.pad]!.bright * 260 * 2 ** (s.filter * 4.4), t, beat);
    if (s.final) { this.#glide(this.#padLevel.gain, 1.3, t, .3); this.#glide(this.#padLevel.gain, 0, t + beat * 6, beat * 14); }
    else if (s.section !== 'ending') this.#glide(this.#padLevel.gain, s.layers.pad ? { idle: .8, intro: .85, groove: .72, tension: .95, drop: .85, breakdown: 1.25, ending: 0, silent: 0 }[s.section] : 0, t, s.mute ? .02 : beat * .5);

    this.#glide(this.#mix.gain, LEVEL[s.section] * (s.highpass ? 1.3 : 1), t, entered && s.section !== 'ending' ? .02 : beat);
    const wide = s.section === 'idle' ? 2600 : s.section === 'intro' ? Math.min(20000, 900 * 2 ** (s.filter * 9)) : s.section === 'ending' || s.section === 'silent' ? 420 : 20000;
    this.#glide(this.#lp.frequency, wide, t, s.section === 'ending' ? beat * 14 : entered ? .05 : beat);
    this.#glide(this.#hp.frequency, s.highpass ? 170 : 20, t, beat);

    if (s.riser) {
      // Noise and a rising note climb together while the echoes swell.
      const { from, to } = s.riser, end = t + beat - .005, pitch = (x: number) => 280 * 2 ** (x * 5), level = (x: number) => .08 + .5 * x * x, tone = (x: number) => hz(s.style.home + 36 + s.key + 24 * x);
      if (!this.#rising) { this.#riserBp.frequency.setValueAtTime(pitch(from), t); this.#riser.gain.setValueAtTime(0, t); this.#slide.frequency.setValueAtTime(tone(from), t); this.#slideEnv.gain.setValueAtTime(0, t); this.#swell.gain.setValueAtTime(1, t); }
      this.#riserBp.frequency.linearRampToValueAtTime(pitch(to), end); this.#riser.gain.linearRampToValueAtTime(level(to), end);
      this.#slide.frequency.linearRampToValueAtTime(tone(to), end); this.#slideEnv.gain.linearRampToValueAtTime(level(to), end);
      this.#swell.gain.linearRampToValueAtTime(1 + 1.2 * to, end);
    } else if (this.#rising) {
      this.#glide(this.#riser.gain, 0, t, .03); this.#glide(this.#slideEnv.gain, 0, t, .03);
      // Keep the old echoes out of the first beat, so it lands dry.
      this.#swell.gain.setValueAtTime(0, t); this.#glide(this.#swell.gain, 1, t + beat * .5, beat * 2);
    }
    this.#rising = s.riser !== null;

    if (s.crash) this.#hit(this.#crash.gain, t, s.section === 'drop' ? 1 : .6, s.section === 'drop' ? 2.6 : 1.6, .002, .05);
    if (s.mark) { this.#hitSnare(t, 1); this.#hit(this.#clap.gain, t, 1, .3, .001, .01); }
    // The boom that says a four-line clear was heard, before the build-up starts.
    if (entered && s.section === 'tension') { this.#hitTom(t, 0, 1); this.#hit(this.#crash.gain, t, .35, .9); }
    if (s.thud) this.#hitTom(t, 0, .35);
  }

  #hitKick(t: number, velocity: number) {
    if (t <= this.#lastKick) return;
    this.#lastKick = t;
    this.#kick.triggerAttackRelease(this.#low, .28, t, velocity);
    for (const { gain, to } of this.#ducks) { const back = gain === this.#ducks[0]!.gain ? .5 : 1; this.#glide(gain.gain, to * back, t, .012); this.#glide(gain.gain, back, t + .06, .24); }
  }
  #hitTom(t: number, up: number, velocity: number) { if (t > this.#lastTom) { this.#lastTom = t; this.#tom.triggerAttackRelease(this.#low * 2 ** (up / 12), .25, t, velocity); } }
  #hitSnare(t: number, velocity: number) { this.#hit(this.#snare.gain, t, velocity, .11, .001, .008); this.#hit(this.#body.gain, t, velocity * .8, .07, .001, .004); }

  /** Quarters, eighths, sixteenths, thirty-seconds, getting louder. A short one skips the quarters. */
  #roll(at: number, n: number, t: number, d: number, short: boolean) {
    const stage = short ? (at < .34 ? 1 : at < .67 ? 2 : 3) : Math.min(3, Math.floor(at * 4));
    if (n % [4, 2, 1, 1][stage]!) return;
    this.#hitSnare(t, .2 + .6 * at);
    if (stage === 3) this.#hitSnare(t + d / 2, .2 + .55 * at);
  }
  #fill(kind: number, n: number, t: number, d: number, drums: boolean) {
    if (!drums) { if (n % 2 === 0) this.#hit(this.#shaker.gain, t, .5 + n * .15, .07); return; }
    if (kind === 0 && n > 0) this.#hitSnare(t, .3 + n * .15);
    if (kind === 1 && n !== 1) { this.#hitSnare(t, .55); if (n === 3) this.#hitSnare(t + d / 2, .7); }
    if (kind === 2) this.#hitTom(t, [12, 7, 5, 0][n]!, .9);
    if (kind === 3) for (const late of [0, d / 2]) this.#hit(this.#shaker.gain, t + late, .5 + n * .16, .035);
  }

  dispose() { for (const x of this.#made.reverse()) x.dispose(); this.#made = []; }
}
