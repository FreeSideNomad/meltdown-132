// The soundtrack with its decisions logged, for run.ts. Same source as the published file.
import { Conductor, type MusicState } from '../src/conductor';
import { attachMusic } from '../src/index';
import { Timeline } from 'tone/build/esm/core/util/Timeline.js';
import { Track } from '../src/track';

const log: { t: number; d: number; s: MusicState }[] = [];
const play = Track.prototype.play;
Track.prototype.play = function (s, n, t, d) { if (n === 0) log.push({ t, d, s }); play.call(this, s, n, t, d); };
// Tone's lists of past events: the ones without a limit must not grow.
const lists = new Set<Timeline<any>>(), add = Timeline.prototype.add;
Timeline.prototype.add = function (e) { lists.add(this); return add.call(this, e); };
const endless = () => [...lists].filter(l => l.memory === Infinity).reduce((n, l) => n + l.length, 0), held = () => [...lists].reduce((n, l) => n + l.length, 0);
Object.assign(window, { endless, held });
// Lets a recording start late in the intro: the first tick of a game runs through the bars before.
let skip = 0;
const tick = Conductor.prototype.tick;
Conductor.prototype.tick = function () { let s = tick.call(this); if (skip && s.section === 'intro' && s.bar === 0 && s.beat === 0) { for (let i = 0; i < skip * 4; i++) s = tick.call(this); skip = 0; } return s; };
const skipIntro = (bars: number) => { skip = bars; };
Object.assign(window, { skipIntro, log, attachMusic, Conductor });
