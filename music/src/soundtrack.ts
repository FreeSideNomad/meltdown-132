/** One running soundtrack: its own audio context, the conductor, and the sequencer between them. */
import { Conductor, type GameEvent, type MusicState } from './conductor';
import { PlayerMelody } from './notes';
import { Context, setContext } from './tone';
import { Track } from './track';

/** How far ahead notes are handed to the audio thread. Longer rides out slower frames; shorter reacts sooner. */
const LOOK_AHEAD = .18;
const FADE = .35;

export class Soundtrack {
  #context: Context; #track: Track; #conductor: Conductor;
  #step = 0; #bpm = 0; #state?: MusicState;
  /** The latest sixteenths handed out, some not heard yet. */
  #handed: { t: number; at: number; s: MusicState }[] = []; #count = 0; #tapped = -1; #melody = new PlayerMelody(); #playing = false; #begun = false; #closed = false;
  #sleep?: ReturnType<typeof setTimeout>;
  #wake = () => { if (this.#playing && this.#context.state !== 'running') void this.#context.resume(); };

  /** Call from inside a click or key press, or the browser keeps the sound off until the next one. */
  constructor(volume: number, seed: number) {
    // A timer on the page, not Tone's default blob: worker, which a strict content security policy would block.
    this.#context = new Context({ clockSource: 'timeout', lookAhead: LOOK_AHEAD, updateInterval: .03, latencyHint: 'balanced' });
    setContext(this.#context); // Tone's module state is private to this bundle, so a page's own Tone is not affected
    this.#conductor = new Conductor(seed);
    this.#track = new Track(this.#context, volume);
    this.#context.transport.scheduleRepeat(t => this.#sixteenth(t), '16n', 0);
    this.#context.on('statechange', () => this.#begin());
    for (const type of ['pointerdown', 'keydown'] as const) addEventListener(type, this.#wake, true);
  }

  set volume(v: number) { this.#track.volume = v; }

  send(e: GameEvent) {
    this.#conductor.send(e);
    if (e.type === 'start' || e.type === 'reset') this.play();
  }

  /** A key press becomes a note on the next sixteenth. That one is already scheduled, but the player's voice is not. */
  press(action: 'move' | 'rotate') {
    const soon = this.#context.currentTime + .006, slot = this.#playing ? this.#handed.find(x => x.t >= soon && x.at > this.#tapped) : undefined;
    if (!slot) return;
    this.#tapped = slot.at;
    const note = this.#melody.press(action, slot.s, slot.at);
    if (note) this.#track.tap(note.note, note.velocity, slot.t);
  }

  play() {
    if (this.#playing || this.#closed) return;
    this.#playing = true;
    clearTimeout(this.#sleep);
    void this.#context.resume().catch(() => {});
    this.#begin();
  }

  /** Waits for the browser to let the context run, then starts at the top of a bar. */
  #begin() {
    if (!this.#playing || this.#begun || this.#closed || this.#context.state !== 'running') return;
    this.#begun = true;
    this.#track.start();
    const now = this.#context.currentTime, at = now + LOOK_AHEAD + .05;
    this.#step = 0; this.#conductor.skipToBar();
    this.#context.transport.start(at);
    this.#track.open(at - .02, FADE);
  }

  /** Muffles and fades out, then lets the audio thread rest. */
  pause() {
    if (!this.#playing) return;
    this.#playing = false;
    if (this.#begun) this.#context.transport.stop(this.#context.currentTime);
    this.#begun = false;
    this.#track.close(this.#context.currentTime, FADE);
    this.#rest(FADE * 3);
  }

  stop() {
    if (this.#closed) return;
    this.#closed = true;
    const wasPlaying = this.#playing && this.#context.state === 'running';
    this.pause();
    clearTimeout(this.#sleep);
    for (const type of ['pointerdown', 'keydown'] as const) removeEventListener(type, this.#wake, true);
    setTimeout(() => { this.#track.dispose(); this.#context.dispose(); }, wasPlaying ? FADE * 1500 : 0);
  }

  #rest(seconds: number) {
    this.#sleep = setTimeout(() => { if (!this.#playing && !this.#closed) void this.#context.rawContext.suspend(0); }, seconds * 1000);
  }

  #sixteenth(t: number) {
    if (!this.#playing) return;
    const n = this.#step++ % 4;
    if (n === 0) {
      const { bpm } = this.#context.transport, s = this.#state = this.#conductor.tick();
      if (s.bpm !== this.#bpm) {
        // A new game may jump to its tempo; during one, the tempo glides across the bar.
        if (s.bar === 0 || !this.#bpm) bpm.setValueAtTime(s.bpm, t); else bpm.linearRampTo(s.bpm, 240 / s.bpm, t);
        this.#bpm = s.bpm;
      }
      if (s.section === 'silent' && s.sectionBar >= 4) return this.pause();
    }
    const s = this.#state!, d = 15 / s.bpm, late = n % 2 ? t + s.style.swing * d * 2 : t;
    this.#handed.push({ t: late, at: this.#count++, s });
    if (this.#handed.length > 6) this.#handed.shift();
    this.#track.play(s, n, late, d);
  }
}
