# Meltdown 132 soundtrack

A generated trance track that follows the game. Built on [Tone.js](https://tonejs.github.io). Every sound is synthesized; no samples, no network requests.

```html
<script type="module" src="meltdown.js"></script>
<script type="module" src="meltdown-music.js"></script>
<meltdown-game style="height:600px"></meltdown-game>
```

Every game on the page gets a Music button and the M key. Music is off until the player turns it on, and no audio context exists before that. One game plays at a time.

To set the volume, to attach a game inside another component's shadow tree, or to remove the music:

```js
import { attachMusic } from './meltdown-music.js';
const detach = attachMusic(document.querySelector('meltdown-game'), { volume: 0.3 }); // 0 to 1, default 0.5
detach();
```

## Seeds

Every new game gets a new random tune. The seed decides the key (E to A), the mode (natural minor or Dorian), the chord loop and how long chords last, the bass line, the shape and length of the arpeggio, the pluck, pad and lead sounds, the hi-hats, the swing, the order in which level-ups add layers, and how the drop opens.

`meltdown-seed` reports the seed of each new game, with the music on or off, and the element's `data-music-seed` holds the current one. To replay a tune, set it:

```html
<meltdown-game music-seed="24"></meltdown-game>
<meltdown-game music-seed="any text"></meltdown-game>
```

```js
game.addEventListener('meltdown-seed', e => console.log(e.detail.seed));
```

A change takes effect at the next game. `attachMusic(game, { seed })` does the same; the attribute wins. The same seed gives the same tune; what the player does still changes when things happen.

Recorded examples: `demo-recording.webm` (seed 24, a whole short game), `demo-seed-17.webm`, `demo-seed-18.webm` and `demo-seed-41.webm` (groove and drop).

## What the game does to the music

4/4, 132 BPM at level 1, 1 BPM more a level, at most 140.

| Event | Music |
|---|---|
| `meltdown-start` | Filtered intro. Kick after 2 bars, everything by bar 16 |
| `meltdown-clear`, 1 or 2 lines | Fill on the next beat, the loop's next chord at the next bar |
| 3 lines | Snare roll into the next chord, within 6 beats |
| 4 lines | Kick and bass stop on the next beat, rising note, noise and snare roll, one silent beat, then a 16-bar drop on the home chord. The drop starts within 2 bars |
| T-spin | Chord stabs and a gated pad |
| Combo | Busier, higher arpeggio for 4 bars |
| Perfect clear | Key up a whole tone until the phrase ends |
| `meltdown-level` | 8-bar breakdown, the second half a build-up, then back with one more layer. During a drop it waits for the end. Within 8 bars of the last breakdown only the layer is added |
| `meltdown-move` | A quiet plucked note on the next sixteenth: moves step through the scale, turns leap to a chord note. Fewer and softer while a key repeats |
| `meltdown-lock`, height above 13 | Low end thinned, busier hats, suspended chords, until the stack is at 11 or less |
| Hard drop | Quiet low thud, only while the drums are out |
| `meltdown-pause`, `meltdown-resume` | Fades out in about a third of a second; comes back at the top of a bar |
| `meltdown-gameover` | Drums stop, filter closes over a last chord, silence after about 18 seconds |
| `meltdown-reset` | Quiet pad and arpeggio |
| Nothing | The loop goes on, patterns change every 8 and 32 bars, a 16-bar breakdown comes by itself after 56, and a new loop at a section change after 64 |

## How the chords are chosen

A loop is eight chords. First a repetition pattern is picked, then chords for its letters, as in Conklin (2016). The patterns are three that listeners rated well in Agres et al. (2017), where 20 people scored generated trance from 1 to 7: ABCD-BCDB (4.38), AABB-AABB (4.33) and ABCD-ABCD (4.29). The two rated lowest, AABB-BBAA (3.45) and AABB-AAAA (3.53), are never used. That study also found that liking falls off when chords are too predictable or too surprising, so the choice is random among the more likely loops, not always the likeliest.

How likely one chord is to follow another comes from a small table in `src/harmony.ts`. Its weights were set by hand. They are not from those papers or from any collection of tracks.

The breakdown, build-up and drop use one loop, and follow the order of events described by Solberg and Dibben (2019): bass and bass drum out, rising sounds, drum roll, short silence, bass and drum back together. Some seeds bring them back a beat or a bar late.

- D. Conklin (2016), *Chord sequence generation with semiotic patterns*
- K. Agres, D. Herremans, L. Bigo, D. Conklin (2017), [*Harmonic Structure Predicts the Enjoyment of Uplifting Trance Music*](https://doi.org/10.3389/fpsyg.2016.01999)
- R. T. Solberg, N. Dibben (2019), listener study of break routines in electronic dance music

## Content security policy

`script-src` must allow the file. Nothing else is needed: no `eval`, no workers, no worklets, no `blob:` URLs.

## Development

```sh
bun install
bun test test
bun run build           # dist/meltdown-music.js
bun verify/run.ts       # about 4 minutes, or one part: demo, seeds, rules, dist, game, soak; needs Google Chrome, ffmpeg and the parent folder's packages
```

`verify/run.ts` plays scripted games in headless Chrome, records the output, measures it, and writes the example recordings.

- `src/conductor.ts` decides what happens on each beat. No audio.
- `src/style.ts` turns a seed into a character, `src/harmony.ts` into chords.
- `src/notes.ts` picks the notes.
- `src/track.ts` holds the instruments and the mix.
- `src/soundtrack.ts` runs the clock.
- `src/index.ts` listens to the game.

## Licence

Not chosen yet, like the rest of the project. The built file contains third-party code under the MIT and 0BSD licences; keep [THIRD-PARTY.md](THIRD-PARTY.md) with it when you publish.
