# Meltdown 132: design and build plan

Status: approved and built, 2026-12-22. Mockup: [docs/mockup/index.html](../../mockup/index.html).

Meltdown 132 (working name) is a 3D falling-block game shipped as one custom element, `<meltdown-game>`, that any website can embed. It is built with React, Zustand, Three.js and Bun.

## 1. What you asked for, and how it is met

| Request | Design |
|---|---|
| Fully 3D elements | Real geometry, perspective camera, lights and shadows. Next and hold pieces are 3D too. |
| Green wireframe on black | Each cube drawn as sharp green edges on black, with hidden lines removed so the stack stays readable. |
| Full colour, slightly curved | Glazed cubes with gently domed faces, one colour per shape. |
| Switch between them | `V` key, on-screen button, `skin` attribute or property. Works mid-game. |
| Proper scores | Current guideline scoring: T-spins, back-to-back, combos, drops, perfect clears (section 3). |
| Keyboard controls | Section 4. |
| Smooth 3D rotation | The piece lifts, leans, turns 90° and settles in 170 ms. |
| Melting line with smoke | Section 5. |
| Web component | Section 7. |
| Scales to any space | Section 6. |

**Interpretation to confirm:** pieces are 3D but play in the classic flat well, 10 wide and 20 high. "Connecting a line" points to this rather than a deep well (as in Blockout), where you fill whole layers.

## 2. Approach

| Option | For | Against |
|---|---|---|
| **A. React for the interface, Three.js directly for the board (chosen)** | About 11 draw calls; full control of the melt shader; no per-frame React work | We write the small scene setup ourselves |
| B. React Three Fiber | Scene written as React components | Extra dependency tied to React versions; the board is a few instanced meshes, so it gains little |
| C. CSS 3D or SVG | No WebGL | Cannot do domed glaze, melting or smoke well |

### Structure

```
src/
  engine/     pure TypeScript rules; no DOM, React or Three.js
    pieces.ts  kicks.ts  bag.ts  board.ts  scoring.ts  gravity.ts  game.ts
  store/      createGameStore(): one Zustand store per element
  input/      keyboard.ts (repeat timing), touch.ts
  render/     scene.ts  cubes.ts  skins/glaze.ts  skins/wire.ts
              melt.ts  smoke.ts  layout.ts  animate.ts
  ui/         Game.tsx  Hud.tsx  Overlay.tsx
  element.ts  the custom element
  react.ts    the same game as a React component
demo/         sample host pages
```

**Data flow:** input → store action → engine returns new state plus events (`rotated`, `locked`, `cleared`…) → renderer animates from those events; React redraws the HUD only when a displayed value changes.

Two rules keep it responsive:

- The engine is always ahead of the picture. A rotation is final the moment you press the key; the animation catches up.
- The engine runs in fixed 1/120 s steps with a seedable random source, so games are repeatable in tests and play the same at 60 or 120 Hz.

## 3. Rules

Taken from the guideline as documented on tetris.wiki.

**Board.** 10×20 visible, 20 hidden rows above. Pieces spawn flat side down in rows 21–22 and move down one row at once if free.

**Order.** Seven-piece bag: each shape once, shuffled, then again. Three next pieces shown. Hold swaps once per piece.

**Rotation.** Super Rotation System: five positions are tried in turn. `+x` is right, `+y` is up; 0 = spawn, R = clockwise, 2 = upside down, L = counter-clockwise. The first try is always (0,0). O does not kick.

| Turn | J L S T Z, tries 2–5 | I, tries 2–5 |
|---|---|---|
| 0→R | (-1,0) (-1,1) (0,-2) (-1,-2) | (-2,0) (1,0) (-2,-1) (1,2) |
| R→0 | (1,0) (1,-1) (0,2) (1,2) | (2,0) (-1,0) (2,1) (-1,-2) |
| R→2 | (1,0) (1,-1) (0,2) (1,2) | (-1,0) (2,0) (-1,2) (2,-1) |
| 2→R | (-1,0) (-1,1) (0,-2) (-1,-2) | (1,0) (-2,0) (1,-2) (-2,1) |
| 2→L | (1,0) (1,1) (0,-2) (1,-2) | (2,0) (-1,0) (2,1) (-1,-2) |
| L→2 | (-1,0) (-1,-1) (0,2) (-1,2) | (-2,0) (1,0) (-2,-1) (1,2) |
| L→0 | (-1,0) (-1,-1) (0,2) (-1,2) | (1,0) (-2,0) (1,-2) (-2,1) |
| 0→L | (1,0) (1,1) (0,-2) (1,-2) | (-1,0) (2,0) (-1,2) (2,-1) |

**Speed.** Seconds per row = (0.8 − 0.007 × (level − 1))^(level − 1). That is 1.0 s at level 1, 0.36 s at level 5 and 0.06 s at level 10. Speed stops rising at level 20; the level number continues. Soft drop is 20× faster.

**Locking.** 0.5 s after landing. Moving or rotating restarts the timer, up to 15 times; reaching a new lowest row resets that count.

**Levels.** One level per 10 lines.

**Scoring.** Points are multiplied by the level before the clear, except drops.

| Action | Points | | Action | Points |
|---|---|---|---|---|
| Single | 100 | | T-spin, no line | 400 |
| Double | 300 | | T-spin single | 800 |
| Triple | 500 | | T-spin double | 1200 |
| Four lines | 800 | | T-spin triple | 1600 |
| Mini T-spin, no line | 100 | | Combo | 50 × combo count |
| Mini T-spin single | 200 | | Soft drop | 1 per cell |
| Mini T-spin double | 400 | | Hard drop | 2 per cell |

- **Back-to-back:** consecutive four-line or T-spin line clears score ×1.5. Only an ordinary single, double or triple breaks the chain.
- **Perfect clear bonus:** 800 / 1200 / 1800 / 2000 for 1–4 lines, or 3200 for a back-to-back four-line clear.
- **T-spin:** the last action was a rotation and at least 3 of the 4 corners around the T are filled. Both front corners filled is full; otherwise mini. The fifth kick always counts as full.

**Game over.** A new piece overlaps the stack, or a piece locks entirely above the visible area.

## 4. Controls

| Key | Action |
|---|---|
| ← → | Move; repeats after 167 ms, then every 33 ms |
| ↑ or X | Rotate clockwise |
| Z or Ctrl | Rotate counter-clockwise |
| ↓ | Soft drop |
| Space | Hard drop |
| C or Shift | Hold |
| P or Esc | Pause |
| R | Restart (when paused or over) |
| V | Switch look |
| M | Music, if the soundtrack is loaded |

Keys work only while the game has focus, so it never steals scrolling or typing from the host page. Losing focus or hiding the tab pauses the game.

**My addition:** touch gestures, because embedded pages are often opened on phones. Drag to move, tap to rotate, drag down to soft drop, flick down to hard drop, swipe up to hold. Easy to leave out.

## 5. Look and motion

**Glazed colour.** Deep petrol well (`#0d3236`), so molten orange stands out. Cubes are superellipsoids (every face slightly domed) with a clear glaze.

| I | O | T | S | Z | J | L |
|---|---|---|---|---|---|---|
| celadon `#8fdcc8` | saffron `#f4b41a` | plum `#b0388c` | lime `#86c232` | vermilion `#df3b22` | cobalt `#2f62dd` | coral `#f27a68` |

**Green wireframe.** Pure black, green edges with a faint inner glow, green smoke. Lines are computed per pixel, so they stay sharp at any size.

**Lettering.** Oxanium, reduced to the characters used and bundled in.

**Line melt**, one continuous movement:

1. **Heat (first 25%).** The full row turns from its own colours to glowing orange. The underside of the row above starts to glow.
2. **Melt (remaining 75%).** The row sags and drips over the row below while its height falls to zero. The stack above sinks with it, so nothing drops afterwards.
3. **Smoke (throughout).** Emitted along the contact seam, lit orange at birth, then grey, rising and thinning for 1–2 s after play resumes.

The melt lasts 900 ms at level 1, falling to 300 ms by level 15 so it never slows fast play. Moves, turns and hold pressed during it are remembered; hard drop is not, since an impatient press would throw the next piece away. The mockup uses 1,150 ms throughout.

**Reduced motion:** when the visitor's system asks for it, rotation is instant and the melt becomes a short fade without smoke.

## 6. Scaling

Everything is positioned in cube units, then the camera is fitted to the element's box. Text, line thickness and smoke use the same unit, so the game scales as one drawing.

| Space | Layout |
|---|---|
| Wide (width/height above 0.78) | Hold and scores left, next three right |
| Tall | Hold, scores and one next piece on top |
| Under 200 px wide | Well and score only |

It redraws on resize and at the screen's pixel density (capped at 2×). The element fills its container; with no height given it uses a 4:5 shape.

## 7. Embedding

```html
<script type="module" src="https://your-host/meltdown.js"></script>
<meltdown-game skin="wire" start-level="3" style="width:100%;height:600px"></meltdown-game>
```

| Interface | Items |
|---|---|
| Attributes | `skin` (`glaze`, `wire`), `start-level` (1–20), `autostart`, `controls` (`all`, `keyboard`, `none`), `storage-key` |
| Methods | `start()`, `pause()`, `resume()`, `reset()` |
| Read-only properties | `score`, `level`, `lines`, `state` |
| Events | `meltdown-start`, `meltdown-score`, `meltdown-clear`, `meltdown-level`, `meltdown-gameover`, `meltdown-lock`, `meltdown-pause`, `meltdown-resume`, `meltdown-reset`, `meltdown-music` |
| CSS variables | `--meltdown-background`, `--meltdown-text`, `--meltdown-font` |

- **Isolation.** Shadow DOM, so styles do not leak either way. Several games can share a page, each with its own store.
- **Clean-up.** Removing the element stops the loop and frees GPU memory. Moving it in the page keeps the game.
- **Network.** None after the script loads. Best score is kept in the visitor's browser only.
- **Two builds.** `meltdown.js` contains everything. The npm package also offers `meltdown/react`, which uses the host's own React.
- **Size budget.** 300 kB compressed for the all-in-one file, checked on every build. Measured at 243 kB.

**When things fail:** no WebGL shows a clear message in the element. A lost graphics context pauses and rebuilds from the store. Blocked browser storage just means no saved best score. Slow devices drop shadows first, then smoke count, then pixel density.

## 8. Build phases

| # | Phase | Done when |
|---|---|---|
| 1 | Project setup: Bun, strict TypeScript, build, tests | An empty element builds and shows on a plain HTML page |
| 2 | Rules engine, written test-first | Every rule in section 3 has a passing test, including all 80 kick entries |
| 3 | Store, keyboard, basic board | A full game is playable with plain cubes |
| 4 | Two looks, scaling, HUD | Matches the mockup at all four sizes |
| 5 | 3D rotation, line melt, smoke | Matches the mockup; keys never wait on animation |
| 6 | Pause, game over, best score, touch, reduced motion | Playable start to finish on desktop and phone |
| 7 | Packaging: element API, React export, README | Runs in plain HTML, React and Vue sample pages |
| 8 | Verification | Checks below pass |

**Checks:** `bun test` for engine, store and input; browser tests for embedding, resizing, two games on one page, focus and clean-up; screenshots of both looks at four sizes; 60 fps during a four-line melt on a typical laptop. The mockup held 120 fps on this Mac in normal play.

**Added after approval:** an optional soundtrack in its own file (`music/`), generated with Tone.js (MIT) and driven only by the public events, and a promo page (`site/`) for GitHub Pages.

**Not included:** multiplayer, online leaderboards, deep-well mode. Publishing to npm happens only when you say so.

## 9. Name and legal risk

"Tetris" is a brand its owner actively defends. In *Tetris Holding v. Xio Interactive* (2012), a US court found that a clone infringed both copyright and trade dress, pointing to the look of the pieces and the tall playfield. The clone was called "Mino", so a different name alone was no protection. This plan therefore uses its own name, palette and artwork. That lowers the risk but does not remove it, because the shapes and the 10×20 well are still those of the original. Get legal advice before publishing widely or commercially.

## Sources

- [Scoring](https://tetris.wiki/Scoring), [Guideline](https://tetris.wiki/Tetris_Guideline), [Super Rotation System](https://tetris.wiki/Super_Rotation_System), [Marathon](https://tetris.wiki/Marathon), [T-Spin](https://tetris.wiki/T-Spin): a fan-run wiki; the official guideline is not public. The exponent in the speed formula was lost in the page text and was confirmed against the wiki's own speed table.
- [Tetris Holding v. Xio Interactive ruling](https://docs.justia.com/cases/federal/district-courts/new-jersey/njdce/3:2009cv06115/235418/61), [Loeb summary](https://www.loeb.com/en/insights/publications/2012/06/tetris-holding-llc-v-xio-interactive-inc)
