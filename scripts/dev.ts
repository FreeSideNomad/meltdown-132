/** Builds, serves the demo, and rebuilds when a source file changes. */
import { watch } from 'node:fs';
const build = () => Bun.spawnSync(['bun', 'run', 'scripts/build.ts'], { stdout: 'inherit', stderr: 'inherit' });
build();
await import('./serve');
let timer: Timer | undefined;
watch('src', { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(build, 150); });
