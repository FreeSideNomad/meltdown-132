import { gzipSync } from 'bun';

const out = await Bun.build({
  entrypoints: [`${import.meta.dir}/src/index.ts`], outdir: `${import.meta.dir}/dist`, naming: 'meltdown-music.js',
  target: 'browser', format: 'esm', minify: true, define: { 'process.env.NODE_ENV': '"production"' },
  banner: '/*! meltdown-music. Includes Tone.js, standardized-audio-context, automation-events and @babel/runtime (MIT) and tslib (0BSD). See THIRD-PARTY.md. */',
});
if (!out.success) { console.error(...out.logs); process.exit(1); }
const code = new Uint8Array(await out.outputs[0]!.arrayBuffer());
console.log(`dist/meltdown-music.js  ${(code.length / 1000).toFixed(1)} kB, ${(gzipSync(code).length / 1000).toFixed(1)} kB gzip`);
