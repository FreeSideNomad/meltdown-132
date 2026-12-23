# Meltdown 132

**[Play it](https://freesidenomad.github.io/meltdown-132/)**

A 3D falling-block game as a web component.

```html
<script type="module" src="meltdown.js"></script>
<meltdown-game style="height:600px"></meltdown-game>
```

The game fills the box you give it and redraws sharply at any size. Without a height it uses a 4:5 shape. Nothing else is loaded from the network.

## Soundtrack (optional)

```html
<script type="module" src="meltdown-music.js"></script>
```

Adds a Music button to every game on the page. Music stays off until the player turns it on. Each game generates a new track from a random seed. `data-music-seed` on the element holds the current one; set `music-seed` to repeat it. See [music/README.md](music/README.md).

## Options

| Attribute | Values | Default |
|---|---|---|
| `skin` | `glaze`, `wire` | `glaze` |
| `start-level` | 1–20 | 1 |
| `autostart` | present or not | off |
| `controls` | `all`, `keyboard`, `none` | `all` |
| `storage-key` | name for the saved best score | `meltdown-best` |

`storage-key` and `autostart` are read once, when the element is first added.

**Methods:** `start()`, `pause()`, `resume()`, `reset()`.
**Properties:** `skin` and `music` can be set; `score`, `level`, `lines` and `state` (`idle`, `playing`, `paused`, `over`) are read-only.

**CSS variables:** `--meltdown-background`, `--meltdown-text`, `--meltdown-font`.

## Events

All bubble, with data in `event.detail`.

| Event | Detail |
|---|---|
| `meltdown-start`, `-pause`, `-resume`, `-reset` | none |
| `meltdown-score` | `score` |
| `meltdown-clear` | `lines`, `points`, `label`, `combo`, `backToBack`, `perfect` (also sent for T-spins with no line, `lines: 0`) |
| `meltdown-level` | `level` |
| `meltdown-move` | `action`: `move` or `rotate` |
| `meltdown-lock` | `height`, `hardDrop` |
| `meltdown-gameover` | `score`, `level`, `lines`, `best` |
| `meltdown-music` | `on` |

## React

```jsx
import { Meltdown } from 'meltdown-132/react';

<Meltdown skin="wire" onScore={e => setScore(e.score)} style={{ height: 600 }} />
```

## Controls

| Key | Action | Touch |
|---|---|---|
| ← → | Move | Drag sideways |
| ↑ or X | Rotate right | Tap |
| Z or Ctrl | Rotate left | |
| ↓ | Soft drop | Drag down |
| Space | Hard drop | Flick down |
| C or Shift | Hold | Swipe up |
| P or Esc | Pause | |
| R | Restart, when paused or over | |
| V | Switch look | |
| M | Music on or off, if the soundtrack is loaded | |

Keys work only while the game has focus. It pauses when it loses focus, scrolls out of view or the tab is hidden.

## Develop

```bash
bun install
bun run dev            # demo at http://127.0.0.1:4180
bun test test          # rules, store, input, layout
bun run test:browser   # needs Google Chrome
bun run build          # writes dist/
```

The design and rules are in [docs/superpowers/specs](docs/superpowers/specs/2026-12-22-meltdown-132-design.md). The lettering is Oxanium, under the SIL Open Font License.

## Licence

[MIT](LICENSE). Bundled libraries and the font keep their own licences: [game](THIRD-PARTY.md), [soundtrack](music/THIRD-PARTY.md).
