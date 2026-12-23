import { FONT } from './font';

/** --u is one board cell in CSS pixels, so everything here scales with the board. */
export const CSS = `
.mlt{--mlt-bg:var(--meltdown-background,#0d3236);--mlt-ink:var(--meltdown-text,#e6f2ec);--mlt-on:#0d3236;
position:relative;width:100%;height:100%;overflow:hidden;background:var(--mlt-bg);color:var(--mlt-ink);
font-family:var(--meltdown-font,'${FONT}',ui-monospace,system-ui,sans-serif);font-weight:600;line-height:1;outline:none;
user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.mlt[data-skin=wire]{--mlt-bg:var(--meltdown-background,#000);--mlt-ink:var(--meltdown-text,#3dff74);--mlt-on:#000}
.mlt[data-status=playing]{touch-action:none}
.mlt:focus-visible::after{content:'';position:absolute;inset:0;border:2px solid var(--mlt-ink);opacity:.6;pointer-events:none}
.mlt *{box-sizing:border-box}
.mlt canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.mlt-l{position:absolute;left:0;top:0;white-space:nowrap;pointer-events:none;font-variant-numeric:tabular-nums}
.mlt-l.dim{font-weight:400;opacity:.75}
.mlt-buttons{pointer-events:auto;display:flex;gap:.8em}
.mlt button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
.mlt-buttons button{padding:.55em .2em;text-decoration:underline;text-underline-offset:.25em;text-decoration-thickness:1px}
.mlt button:focus-visible{outline:2px solid currentColor;outline-offset:3px}
.mlt-over{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;text-align:center;gap:calc(var(--u)*.75);
padding:calc(var(--u)*.5);background:color-mix(in srgb,var(--mlt-bg) 72%,transparent);font-size:calc(var(--u)*.72)}
.mlt[data-status=idle] .mlt-over{background:color-mix(in srgb,var(--mlt-bg) 25%,transparent)}
.mlt[data-status=idle] .mlt-over h2{font-size:1.85em}
.mlt-over h2{margin:0;font-size:2.4em;font-weight:700}
.mlt-over p{margin:0;font-weight:400;line-height:1.45}
.mlt-over strong{font-size:2em;font-weight:700;font-variant-numeric:tabular-nums}
.mlt-over .row{display:flex;gap:.8em;flex-wrap:wrap;justify-content:center}
.mlt-over button{border:max(1px,.09em) solid var(--mlt-ink);border-radius:.3em;padding:.7em 1.2em;font-size:1.1em}
.mlt-over button.main{background:var(--mlt-ink);color:var(--mlt-on);outline-color:var(--mlt-ink)}
.mlt-over dl{display:grid;grid-template-columns:auto auto;gap:.35em 1em;margin:0;text-align:left;font-weight:400}
.mlt-over dt{font-weight:600}.mlt-over dd{margin:0}
.mlt-praise{position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;text-align:center;font-size:calc(var(--u)*.85);animation:mlt-rise 1.4s ease-out both;text-shadow:0 0 .5em var(--mlt-bg),0 0 .2em var(--mlt-bg)}
.mlt-praise b{display:block;font-size:1.5em;font-weight:700}
@keyframes mlt-rise{0%{opacity:0;margin-top:0}15%{opacity:1}70%{opacity:1}100%{opacity:0;margin-top:calc(var(--u)*-2.4)}}
@media(prefers-reduced-motion:reduce){.mlt-praise{animation-name:mlt-fade}@keyframes mlt-fade{0%,80%{opacity:1}100%{opacity:0}}}
.mlt-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.mlt-error{position:absolute;inset:0;display:grid;place-content:center;padding:1em;text-align:center;font:400 16px/1.4 system-ui,sans-serif}
`;
