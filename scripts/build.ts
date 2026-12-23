import { rm } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const LIMIT_KB = 300;
await rm('dist', { recursive: true, force: true });

const common = { outdir: 'dist', target: 'browser', format: 'esm', minify: true, define: { 'process.env.NODE_ENV': '"production"' } } as const;
const builds = await Promise.all([
  Bun.build({ ...common, entrypoints: ['src/element.ts'], naming: 'meltdown.js' }),
  Bun.build({ ...common, entrypoints: ['src/react.ts'], naming: 'react.js', external: ['react', 'react-dom', 'react/jsx-runtime', 'zustand', 'three'] }),
]);
for (const b of builds) if (!b.success) { console.error(b.logs.join('\n')); process.exit(1); }

const types = Bun.spawnSync(['bunx', 'tsc', '--noEmit', 'false', '--emitDeclarationOnly', '--declaration', '--outDir', 'dist/types', '--rootDir', 'src', '--project', 'tsconfig.build.json'], { stdout: 'inherit', stderr: 'inherit' });
if (types.exitCode) process.exit(types.exitCode);

let tooBig = false;
for (const name of ['meltdown.js', 'react.js']) {
  const bytes = await Bun.file(`dist/${name}`).bytes(), gz = gzipSync(bytes, { level: 9 }).length / 1000;
  console.log(`${name.padEnd(12)} ${(bytes.length / 1000).toFixed(0)} kB, ${gz.toFixed(0)} kB compressed`);
  if (gz > LIMIT_KB) tooBig = true;
}
if (tooBig) { console.error(`Over the ${LIMIT_KB} kB budget`); process.exit(1); }
