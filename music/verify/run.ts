/** Plays scripted games in headless Chrome, records what reaches the speakers and measures it. `bun verify/run.ts [demo|seeds|rules|dist|game|soak]` */
import { chromium, type Page } from '@playwright/test';
import { $ } from 'bun';
import { mkdirSync } from 'node:fs';
import type { MusicState } from '../src/conductor';

const root = `${import.meta.dir}/..`, tmp = process.env.OUT ?? `${root}/verify/out`, which = process.argv[2] ?? 'all';
mkdirSync(tmp, { recursive: true });
await Bun.build({ entrypoints: [`${root}/verify/page.ts`], outdir: tmp, naming: 'page.js', target: 'browser' });

const STUB = `class G extends HTMLElement { #m=null; level=1; state='idle'; get music(){return this.#m}
 set music(v){const was=this.#m;this.#m=v;if(was!==null&&v!==null&&v!==was)this.say('music',{on:v})}
 say(n,detail={}){ if(n==='start'||n==='resume')this.state='playing'; if(n==='pause')this.state='paused'; if(n==='gameover')this.state='over'; if(n==='reset')this.state='idle'; if(n==='level')this.level=detail.level; this.dispatchEvent(new CustomEvent('meltdown-'+n,{detail,bubbles:true,composed:true}))} }`;
/** Copies everything sent to the speakers to a recorder, and times every timer callback. */
const TAP = `(() => { const chunks=window.chunks=[], contexts=window.contexts=new Set(), cost=window.cost=[]; let node;
 const src='registerProcessor("tap",class extends AudioWorkletProcessor{constructor(){super();this.b=[new Float32Array(4096),new Float32Array(4096)];this.n=0}process([i]){if(!this.n)this.f=currentFrame;for(let c=0;c<2;c++){const x=i[c]??i[0];x?this.b[c].set(x,this.n):this.b[c].fill(0,this.n,this.n+128)}if((this.n+=128)===4096){this.port.postMessage([this.f,this.b[0].slice(),this.b[1].slice()]);this.n=0}return true}})';
 const connect=AudioNode.prototype.connect;
 AudioNode.prototype.connect=function(to,...r){ if(to instanceof AudioDestinationNode&&!(this.context instanceof OfflineAudioContext)){const c=this.context; if(!contexts.has(c)){contexts.add(c);window.rate=c.sampleRate;c.tap=c.audioWorklet.addModule(URL.createObjectURL(new Blob([src],{type:'text/javascript'}))).then(()=>{const n=new AudioWorkletNode(c,'tap',{outputChannelCount:[2]});n.port.onmessage=e=>chunks.push(e.data);return n}).catch(()=>null)} c.tap.then(n=>n&&connect.call(this,n))} return connect.call(this,to,...r)};
 const later=window.setTimeout; window.setTimeout=(fn,ms,...a)=>later(()=>{const t=performance.now();fn(...a);if(ms<=30)cost.push(performance.now()-t)},ms);
 window.frames=[];let last=0;requestAnimationFrame(function f(t){if(last)frames.push(t-last);last=t;requestAnimationFrame(f)}) })()`;

const CSP = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'";
const pages: Record<string, string> = {
  '/game': `<!doctype html><script src="/tap.js"></script><meltdown-game style="height:600px"></meltdown-game><script type="module" src="/meltdown-music.js"></script><script type="module" src="/meltdown.js"></script>`,
  '/': `<!doctype html><script src="/tap.js"></script><meltdown-game></meltdown-game><script type="module" src="/page.js"></script><script type="module" src="/stub.js"></script>`,
  '/dist': `<!doctype html><meltdown-game id="a"></meltdown-game><script type="module" src="/meltdown-music.js"></script><script type="module" src="/stub.js"></script><button id="b">Music</button>`,
};
const server = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(r) {
  const { pathname } = new URL(r.url), js = { 'content-type': 'text/javascript' };
  if (pages[pathname]) return new Response(pages[pathname], { headers: { 'content-type': 'text/html', ...(pathname === '/dist' ? { 'content-security-policy': CSP } : {}) } });
  if (pathname === '/tap.js') return new Response(TAP, { headers: js });
  if (pathname === '/stub.js') return new Response(`${STUB} customElements.define('meltdown-game', G); document.querySelector('#b')?.addEventListener('click',()=>{const g=document.querySelector('meltdown-game');g.music=!g.music})`, { headers: js });
  if (pathname === '/page.js') return new Response(Bun.file(`${tmp}/page.js`), { headers: js });
  if (pathname === '/meltdown-music.js') return new Response(Bun.file(`${root}/dist/meltdown-music.js`), { headers: js });
  if (pathname === '/meltdown.js') return new Response(Bun.file(`${root}/../dist/meltdown.js`), { headers: js });
  return new Response('', { status: pathname === '/favicon.ico' ? 204 : 404 });
} });
const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
let failures = 0;
const check = (ok: boolean, what: string) => { if (!ok) failures++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };
const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity), f1 = (x: number) => x.toFixed(1);

const DEMO_SEED = 24;
async function open(path: string) {
  const page = await (await browser.newContext()).newPage(), noise: string[] = [], requests: string[] = [];
  page.on('console', m => noise.push(`${m.type()}: ${m.text()}`)); page.on('pageerror', e => noise.push(`error: ${e}`));
  page.on('request', r => requests.push(r.url()));
  await page.goto(server.url.origin + path); await page.waitForFunction(() => (document.querySelector('meltdown-game') as any).music === false);
  return { page, noise, requests };
}
type Step = [bar: number, name: string, detail?: object];
/** Sends each event when the music gets to the given bar (counted from the start event, in beats/4). */
const drive = (page: Page, steps: Step[], end: number) => page.evaluate(async ([steps, end]) => {
  const w = window as any, el = document.querySelector('meltdown-game') as any, ctx = () => [...w.contexts].at(-1);
  el.say('start'); const from = w.log.length; const sent: any[] = [];
  const beat = () => { const now = ctx().currentTime, x = w.log.slice(from).findLast((x: any) => x.t <= now); return x ? x.s.bar + x.s.beat / 4 + Math.min(.24, (now - x.t) / x.d / 16) : -1; };
  for (const [bar, name, detail] of [...steps, [end, '']] as any) { while (beat() < bar) await new Promise(r => requestAnimationFrame(r)); if (name) { sent.push({ t: ctx().currentTime, name }); el.say(name, detail); } }
  return sent;
}, [steps, end] as const);

interface Sound { left: Float32Array; right: Float32Array; rate: number; /** Audio time of the first sample. */ t0: number }
async function recording(page: Page): Promise<Sound> {
  const all = await page.evaluate(async () => {
    const w = window as any, first = w.chunks[0][0], size = w.chunks.at(-1)[0] + 4096 - first, out = new Float32Array(size * 2), gap: number[] = [];
    // A late audio callback leaves a hole: keep it as silence, so everything after it stays on time.
    w.chunks.forEach((c: any, i: number) => { const at = c[0] - first; if (i && c[0] - w.chunks[i - 1][0] !== 4096) gap.push(+(at / w.rate).toFixed(2)); out.set(c[1].subarray(0, size - at), at); out.set(c[2].subarray(0, size - at), size + at); });
    const url: string = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result as string); f.readAsDataURL(new Blob([out])); });
    return { data: url.slice(url.indexOf(',') + 1), rate: w.rate, t0: w.chunks[0][0] / w.rate, gap };
  });
  check(all.gap.every(t => t < .5), `no dropouts after the first half second${all.gap.length ? ` (at ${all.gap.join(', ')} s)` : ''}`);
  const f = new Float32Array(Uint8Array.from(Buffer.from(all.data, 'base64')).buffer), half = f.length / 2;
  return { left: f.slice(0, half), right: f.slice(half), rate: all.rate, t0: all.t0 };
}
async function save(s: Sound, file: string) {
  const n = s.left.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(s.rate, 24); b.writeUInt32LE(s.rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(s.left[i]! * 32767), 44 + i * 4); b.writeInt16LE(Math.round(s.right[i]! * 32767), 46 + i * 4); }
  await Bun.write(file, b);
}
/** Mono mix below 110 Hz (fourth-order). */
function low(s: Sound): Float32Array {
  const out = s.left.map((x, i) => (x + s.right[i]!) / 2), w = 2 * Math.PI * 110 / s.rate, c = Math.cos(w), a = Math.sin(w) / 1.414, a0 = 1 + a;
  for (let pass = 0; pass < 2; pass++) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < out.length; i++) { const x = out[i]!, y = ((1 - c) / 2 * (x + 2 * x1 + x2) + 2 * c * y1 - (1 - a) * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; out[i] = y; } }
  return out;
}
const measure = (x: Float32Array, s: Sound, from: number, to: number) => { let peak = 0, sum = 0; const a = Math.max(0, Math.round((from - s.t0) * s.rate)), b = Math.min(x.length, Math.round((to - s.t0) * s.rate)); for (let i = a; i < b; i++) { peak = Math.max(peak, Math.abs(x[i]!)); sum += x[i]! ** 2; } return { peak, rms: Math.sqrt(sum / Math.max(1, b - a)) }; };

type Log = { t: number; d: number; s: MusicState }[];
function report(sound: Sound, log: Log) {
  const bass = low(sound), beats = log.filter(x => x.t >= sound.t0);
  const groups: { name: string; from: number; to: number }[] = [];
  for (const x of beats) { const name = x.s.mute ? 'silent beat' : x.s.section + (x.s.pressure ? ' (high stack)' : ''), last = groups.at(-1), to = x.t + x.d * 4; if (last?.name === name && Math.abs(last.to - x.t) < .1) last.to = to; else groups.push({ name, from: x.t, to }); }
  console.log('section                  from s   length   peak dB   rms dB   <110 Hz rms dB');
  for (const g of groups) { const l = measure(sound.left, sound, g.from, g.to), r = measure(sound.right, sound, g.from, g.to), b = measure(bass, sound, g.from, g.to); console.log(g.name.padEnd(24), f1(g.from - beats[0]!.t).padStart(6), f1(g.to - g.from).padStart(8), f1(db(Math.max(l.peak, r.peak))).padStart(9), f1(db(Math.sqrt((l.rms ** 2 + r.rms ** 2) / 2))).padStart(8), f1(db(b.rms)).padStart(10)); }
  const peak = Math.max(measure(sound.left, sound, 0, 1e9).peak, measure(sound.right, sound, 0, 1e9).peak);
  check(peak < .99, `peak ${f1(db(peak))} dBFS`);
  // Every kick has the same waveform, so line each one up with their average: the shift is its timing error.
  const kicks = beats.filter((x, i) => x.s.layers.kick && x.s.section !== 'intro' && !beats.slice(Math.max(0, i - 3), i + 1).some(y => y.s.highpass)).map(x => Math.round((x.t - sound.t0 + .012) * sound.rate)), size = Math.round(.06 * sound.rate), mean = new Float32Array(size); while (kicks.length && kicks.at(-1)! + size + 960 > bass.length) kicks.pop();
  for (const k of kicks) for (let i = 0; i < size; i++) mean[i]! += bass[k + i]! / kicks.length;
  const shifts = kicks.map(k => { let best = -1, at = 0; for (let lag = -960; lag <= 960; lag += 8) { let dot = 0, power = 0; for (let i = 0; i < size; i += 4) { const x = bass[k + lag + i]!; dot += x * mean[i]!; power += x * x; } const match = dot / Math.sqrt(power * mean.reduce((a, m, i) => (i % 4 ? a : a + m * m), 0)); if (match > best) { best = match; at = lag; } } return { ms: at / sound.rate * 1000, best }; });
  if (kicks.length) check(shifts.every(x => Math.abs(x.ms) < 5 && x.best > .8), `kicks on the grid: ${kicks.length}, timing error at most ${f1(Math.max(...shifts.map(x => Math.abs(x.ms))))} ms, weakest match with the average kick ${Math.min(...shifts.map(x => x.best)).toFixed(2)}`);
  let worst = 0; for (let i = 1; i < beats.length; i++) if (beats[i]!.s.bpm === beats[i - 1]!.s.bpm && beats[i]!.t - beats[i - 1]!.t < .6) worst = Math.max(worst, Math.abs(beats[i]!.t - beats[i - 1]!.t - beats[i]!.d * 4));
  check(worst < .012, `beat spacing off by at most ${f1(worst * 1000)} ms (tempo glides included)`);
  return { bass, beats };
}
async function costs(page: Page, name: string) {
  const c = await page.evaluate(() => { const w = window as any, s = [...w.cost].sort((a: number, b: number) => a - b), f = [...w.frames].sort((a: number, b: number) => a - b); return { total: s.reduce((a: number, b: number) => a + b, 0), p99: s[Math.floor(s.length * .99)], max: s.at(-1), span: performance.now(), f99: f[Math.floor(f.length * .99)], fmax: f.at(-1) }; });
  console.log(`     ${name}: main thread ${f1(c.total / c.span * 100)}% busy, callback p99 ${f1(c.p99)} ms, longest ${f1(c.max)} ms; frame gap p99 ${f1(c.f99)}, longest ${f1(c.fmax)} ms`);
}
const getLog = (page: Page) => page.evaluate(() => (window as any).log) as Promise<Log>;
const on = (page: Page, seed: number) => page.evaluate(seed => { const w = window as any, el = document.querySelector('meltdown-game') as any; w.attachMusic(el, { seed }); const t = performance.now(); el.music = true; return performance.now() - t; }, seed);
const clear = (lines: number, more = {}) => ({ lines, points: 1, label: '', combo: 0, backToBack: false, perfect: false, ...more });

try {
  if (which === 'all' || which === 'demo') {
    console.log('\n== demo game');
    const { page, noise } = await open('/');
    console.log(`     turning music on took ${f1(await on(page, DEMO_SEED))} ms`);
    await page.waitForTimeout(300);
    const cdp = await page.context().newCDPSession(page), load: number[] = []; let id = '';
    cdp.on('WebAudio.contextCreated', e => { if (e.context.contextType === 'realtime') id = e.context.contextId; }); await cdp.send('WebAudio.enable');
    const poll = setInterval(() => { if (id) cdp.send('WebAudio.getRealtimeData', { contextId: id }).then(r => load.push(r.realtimeData.renderCapacity), () => {}); }, 1000);
    // Bars: intro 0-16, groove, four lines at 22.4, drop 24-40 (a level-up waits for its end), breakdown 40-48, groove, game over.
    const presses: Step[] = Array.from({ length: 60 }, (_, i) => [8 + i * .55 + (i % 3) * .07, 'move', { action: i % 4 === 3 ? 'rotate' : 'move' }]);
    const plan: Step[] = [[17.3, 'clear', clear(1)], [19.6, 'clear', clear(2, { combo: 1 })], [22.4, 'clear', clear(4)], [22.42, 'level', { level: 2 }], [32.5, 'clear', clear(1)], [36.6, 'clear', clear(3)], [50.2, 'gameover']];
    await drive(page, [...plan, ...presses].sort((a, b) => a[0] - b[0]), 54);
    await page.waitForTimeout(300);
    const sound = await recording(page), log = await getLog(page), { bass, beats } = report(sound, log);
    clearInterval(poll); await costs(page, 'demo');
    if (load.length) console.log(`     audio thread: ${f1(load.reduce((a, b) => a + b, 0) / load.length * 100)}% of its budget on average, ${f1(Math.max(...load) * 100)}% at most`);
    const at = (section: string) => beats.filter(x => x.s.section === section && !x.s.mute), avg = (xs: Log) => Math.sqrt(xs.reduce((a, x) => a + measure(bass, sound, x.t, x.t + x.d * 4).rms ** 2, 0) / xs.length);
    const groove = avg(at('groove')), tension = avg(at('tension').slice(1)), drop = avg(at('drop').filter(x => x.s.layers.kick && x.s.layers.bass).slice(0, 16)), down = avg(at('breakdown').slice(1)), quiet = beats.find(x => x.s.mute)!;
    check(db(groove / tension) > 15, `low end: groove ${f1(db(groove / tension))} dB above tension`); check(db(drop / tension) > 15, `low end: drop ${f1(db(drop / tension))} dB above tension`); check(db(groove / down) > 12, `low end: groove ${f1(db(groove / down))} dB above breakdown`);
    const hush = measure(sound.left, sound, quiet.t + .1, quiet.t + quiet.d * 4 - .02); check(db(hush.rms) < -55, `silent beat before the drop: ${f1(db(hush.rms))} dB rms`);
    check(noise.length === 0, `console silent ${noise.join(' | ')}`);
    await save(sound, `${tmp}/demo.wav`);
    await $`ffmpeg -loglevel error -y -i ${tmp}/demo.wav -c:a libopus -b:a 160k ${root}/demo-recording.webm`;
    console.log(`     demo-recording.webm ${f1(sound.left.length / sound.rate)} s`);
    await page.close();
  }
  if (which === 'all' || which === 'seeds') {
    console.log('\n== three seeds side by side');
    await Promise.all([17, 18, 41].map(async seed => {
      const { page, noise } = await open('/'); await on(page, seed);
      // Skip to the groove by playing the intro's bars without sound: the conductor starts sixteen bars in.
      await page.evaluate(() => { const w = window as any; w.skipIntro(13); });
      await drive(page, [[17.4, 'clear', clear(1)], [18.4, 'clear', clear(4)]], 29.5);
      const sound = await recording(page), log = await getLog(page), s = log.at(-1)!.s;
      await save(sound, `${tmp}/seed-${seed}.wav`); await $`ffmpeg -loglevel error -y -i ${tmp}/seed-${seed}.wav -c:a libopus -b:a 160k ${root}/demo-seed-${seed}.webm`;
      console.log(`-- seed ${seed}: ${JSON.stringify(s.style)}`, 'chords', [...new Set(log.map(x => x.s.chord.name))].join(' ')); report(sound, log);
      const drop = log.filter(x => x.s.section === 'drop').slice(4), rms = db(measure(sound.left, sound, drop[0]!.t, drop.at(-1)!.t).rms);
      check(rms > -20 && rms < -12, `seed ${seed}: drop level ${f1(rms)} dB`); check(noise.length === 0, `console silent ${noise.join(' | ')}`);
      await page.close();
    }));
  }
  if (which === 'all' || which === 'rules') {
    console.log('\n== every other event, pause, stop');
    const { page, noise } = await open('/');
    await on(page, 5);
    await page.evaluate(() => (window as any).skipIntro(14));
    await drive(page, [[16.5, 'lock', { height: 15, hardDrop: true }], [20.5, 'lock', { height: 6, hardDrop: false }], [21.3, 'clear', clear(2, { label: 'T-spin double' })], [23.1, 'clear', clear(3, { combo: 3 })], [25.2, 'clear', clear(1, { perfect: true })], [27.1, 'level', { level: 2 }]], 34);
    const state = () => page.evaluate(() => [...(window as any).contexts].map((c: any) => c.state));
    const paused = await page.evaluate(() => { const t = [...(window as any).contexts][0].currentTime; (document.querySelector('meltdown-game') as any).say('pause'); return t as number; });
    await page.waitForTimeout(1600); check((await state())[0] === 'suspended', 'paused: audio context suspended');
    const n = (await getLog(page)).length;
    await page.evaluate(() => (document.querySelector('meltdown-game') as any).say('resume')); await page.waitForTimeout(5000);
    const log = await getLog(page), back = log[n]!; check(back.s.beat === 0, 'resumes on the first beat of a bar');
    const sound = await recording(page); report(sound, log); await costs(page, 'rules');
    const hush = measure(sound.left, sound, paused + .75, paused + 1); check(db(hush.rms) < -50, `after pause: ${f1(db(hush.rms))} dB rms`);
    await page.evaluate(() => { (document.querySelector('meltdown-game') as any).music = false; }); await page.waitForTimeout(1000);
    check((await state())[0] === 'closed', 'music off: audio context closed');
    const ended = (await getLog(page)).length; await page.waitForTimeout(500); check((await getLog(page)).length === ended, 'music off: sequencer stopped');
    // Quick changes of mind, then two games.
    await page.evaluate(async () => { const el = document.querySelector('meltdown-game') as any; for (let i = 0; i < 2; i++) { el.music = i % 2 === 0; await new Promise(r => setTimeout(r, 40)); } el.music = true; for (let i = 0; i < 5; i++) { el.say('pause'); await new Promise(r => setTimeout(r, 60)); el.say('resume'); await new Promise(r => setTimeout(r, 60)); } });
    await page.waitForTimeout(1200); check((await state()).filter(s => s !== 'closed').length === 1, 'after rapid toggling one context is left');
    const two = await page.evaluate(async () => { const a = document.querySelector('meltdown-game') as any, b = document.createElement('meltdown-game') as any; document.body.append(b); await new Promise(r => setTimeout(r, 50)); const offered = b.music; b.music = true; const first = a.music; b.remove(); await new Promise(r => setTimeout(r, 1000)); return { offered, first, removed: b.music, states: [...(window as any).contexts].map((c: any) => c.state) }; });
    check(two.offered === false && two.first === false && two.removed === null && two.states.every((s: string) => s === 'closed'), `a second game takes over, and removing it ends the sound: ${JSON.stringify(two)}`);
    check(noise.length === 0, `console silent ${noise.join(' | ')}`);
    await page.close();
  }
  if (which === 'all' || which === 'dist') {
    console.log('\n== published file under a strict CSP');
    const { page, noise, requests } = await open('/dist'); const before = await page.evaluate(() => Object.keys(window));
    const n = requests.length; await page.context().setOffline(true);
    await page.click('#b'); await page.evaluate(() => (document.querySelector('meltdown-game') as any).say('start')); await page.waitForTimeout(3000);
    await page.evaluate(() => { const g = document.querySelector('meltdown-game') as any; g.say('clear', { lines: 4, combo: 0, label: '', perfect: false }); }); await page.waitForTimeout(4000);
    const announced = await page.evaluate(() => { const g = document.querySelector('meltdown-game') as any, got: number[] = []; g.addEventListener('meltdown-seed', (e: any) => got.push(e.detail.seed)); g.say('start'); g.say('start'); g.setAttribute('music-seed', 'acid'); g.say('start'); g.say('start'); return [...got, Number(g.dataset.musicSeed)]; });
    check(announced.length === 5 && announced[0] !== announced[1] && announced[2] === announced[3] && announced[3] === announced[4], `a fresh seed each game, or the fixed one: ${announced}`);
    const extra = await page.evaluate(before => Object.keys(window).filter(k => !before.includes(k)), before);
    check(requests.length === n, 'no network requests'); check(noise.length === 0, `console silent, nothing blocked ${noise.join(' | ')}`);
    check(extra.length === 0 && !(await page.evaluate(() => 'TONE_SILENCE_LOGGING' in window || 'Tone' in window)), `no new globals ${extra}`);
    await page.context().setOffline(false); await page.close();
  }
  if ((which === 'all' || which === 'game') && await Bun.file(`${root}/../dist/meltdown.js`).exists()) {
    console.log('\n== with the real game');
    const { page, noise } = await open('/game'), state = () => page.evaluate(() => [...(window as any).contexts].map((c: any) => c.state).join());
    await page.waitForTimeout(500); check(await state() === '', 'no audio context before music is turned on');
    await page.getByRole('button', { name: 'Music on' }).first().click(); await page.waitForTimeout(500);
    check(await state() === 'running', 'the Music button starts it');
    const before = await page.evaluate(() => { (window as any).frames.length = 0; (document.querySelector('meltdown-game') as any).start(); return (document.querySelector('meltdown-game') as any).state; });
    for (let i = 0; i < 24; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(400); }
    const end = await page.evaluate(() => { const g = document.querySelector('meltdown-game') as any; return { state: g.state, music: g.music }; });
    await costs(page, `real game, ${before} to ${end.state}`);
    await page.evaluate(() => (document.querySelector('meltdown-game') as any).start()); await page.locator('meltdown-game').click(); await page.keyboard.press('m'); await page.waitForTimeout(900);
    check(await page.evaluate(() => (document.querySelector('meltdown-game') as any).music) === false && await state() === 'closed', 'the M key ends it');
    check(noise.filter(x => !/GPU stall/.test(x)).length === 0, `console silent ${noise.join(' | ')}`);
    await page.close();
  }
  if (which === 'soak') {
    const { page } = await open('/'); await on(page, 3); await page.evaluate(() => (document.querySelector('meltdown-game') as any).say('start'));
    const cdp = await page.context().newCDPSession(page); await cdp.send('HeapProfiler.enable'); await page.evaluate(() => { const w = window as any; w.chunks.push = w.cost.push = w.frames.push = () => 0; });
    for (let i = 0; i < 2; i++) { await page.waitForTimeout(60_000); await cdp.send('HeapProfiler.collectGarbage'); const { usedSize } = await cdp.send('Runtime.getHeapUsage'); console.log(`     minute ${i + 1}: ${f1(usedSize / 1e6)} MB, ${await page.evaluate(() => { const w = window as any; w.log.length = 0; return `Tone holds ${w.held()} past events, ${w.endless()} of them in lists without a limit`; })}`); }
  }
} finally { await browser.close(); await server.stop(true); }
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
