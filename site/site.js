const $ = id => document.getElementById(id);
const game = $('game'), demo = $('demo'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Play button: start the game and hand it the keyboard. */
$('play').onclick = async () => {
  await customElements.whenDefined('meltdown-game');
  game.start();
  game.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'end' });
  game.focus();
};

/* The orange edge. heat rises when a line is cleared in either game, then cools. */
const svg = $('drip'), path = svg.firstElementChild, title = $('title');
const DRIPS = Array.from({ length: 26 }, (_, i) => ({ at: (i + .5 + Math.sin(i * 7.3) * .3) / 26, len: .18 + .82 * Math.abs(Math.sin(i * 12.9898)) ** 2.2, wide: .010 + .012 * Math.abs(Math.sin(i * 4.1)), pace: .5 + Math.abs(Math.sin(i * 3.7)) }));
let heat = 0, time = 0, last = 0, frame = 0, visible = true;
function draw() {
  const w = svg.clientWidth, h = 190, base = 12 + heat * 14, n = Math.max(120, Math.round(w / 5));
  let d = 'M0 0';
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    let y = base + Math.sin(u * 23 + time * .4) * 4 + Math.sin(u * 9 - time * .25) * 4;
    for (const s of DRIPS) {
      const k = Math.abs(u - s.at) / Math.max(s.wide, 11 / w);
      if (k < 2.6) y += Math.exp(-(k ** 2.6)) * s.len * (h - 70) * (.42 + .12 * Math.sin(time * s.pace + s.at * 40) + heat * .62);
    }
    d += `L${(u * w).toFixed(1)} ${Math.min(y, h + 40).toFixed(1)}`;
  }
  path.setAttribute('d', d + `L${w} 0Z`);
}
function tick(now) {
  frame = 0;
  const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; time += dt; heat *= Math.exp(-dt * .55);
  draw();
  if (visible && !still) frame = requestAnimationFrame(tick);
}
new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !frame) frame = requestAnimationFrame(tick); }).observe(svg);
addEventListener('resize', draw);
draw();
let cool;
const melt = lines => {
  heat = Math.min(1, heat + .25 + lines * .19);
  title.style.setProperty('--year', Math.min(2050, 1990 + lines * 15));
  clearTimeout(cool); cool = setTimeout(() => title.style.setProperty('--year', 1990), 2200);
};
document.addEventListener('meltdown-clear', e => melt(e.detail.lines));

/* The embed bench. */
const url = new URL('meltdown.js', document.baseURI).href;
function update() {
  const skin = document.querySelector('[name=skin]:checked').value, w = $('w').value, h = $('h').value, l = $('l').value;
  $('wo').value = `${w} px`; $('ho').value = `${h} px`; $('lo').value = l;
  demo.setAttribute('skin', skin); demo.style.width = `${w}px`; demo.style.height = `${h}px`;
  if (demo.getAttribute('start-level') !== l) demo.setAttribute('start-level', l);
  $('code').textContent = `<script type="module"\n  src="${url}"></script>\n<meltdown-game${skin === 'wire' ? ' skin="wire"' : ''}${l > 1 ? ` start-level="${l}"` : ''}\n  style="width:${w}px; height:${h}px"></meltdown-game>`;
}
$('opts').addEventListener('input', update);
$('opts').addEventListener('submit', e => e.preventDefault());
update();
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('code').textContent); $('copy').textContent = 'Copied'; }
  catch { getSelection().selectAllChildren($('code')); $('copy').textContent = 'Selected, now press copy'; }
  setTimeout(() => { $('copy').textContent = 'Copy code'; }, 1800);
};
for (const n of ['start', 'pause', 'resume', 'clear', 'level', 'gameover', 'music'])
  demo.addEventListener(`meltdown-${n}`, e => { $('heard').textContent = `${e.type} ${JSON.stringify(e.detail)}`; });

$('wipe').oninput = e => $('compare').style.setProperty('--x', `${e.target.value}%`);

const POINTS = [['Single', 100], ['Double', 300], ['T-spin', 400], ['Triple', 500], ['Four lines', 800], ['T-spin single', 800], ['T-spin double', 1200], ['T-spin triple', 1600]];
$('bars').innerHTML = POINTS.map(([n, p]) => `<li${n === 'Four lines' ? ' class="hot"' : ''}>${n}<i style="width:${Math.max(9, p / 16)}%;min-width:58px">${p}</i></li>`).join('');

/* Each game rolls a tune; Keep it fixes the seed for the next games. */
let seed;
game.addEventListener('meltdown-seed', e => { seed = e.detail.seed; $('seed').textContent = seed; $('seedline').hidden = false; });
$('lock').onclick = () => {
  const keep = !game.hasAttribute('music-seed');
  keep ? game.setAttribute('music-seed', seed) : game.removeAttribute('music-seed');
  $('lock').setAttribute('aria-pressed', keep); $('lock').textContent = keep ? 'Kept' : 'Keep it';
};
