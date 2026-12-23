/** Serves the demo pages with the built files, and the built promo page at /meltdown-132/ as on GitHub Pages. PORT overrides 4180. */
import { join, normalize } from 'node:path';
const root = join(import.meta.dir, '..');
const page = async (path: string) => {
  const file = Bun.file(path);
  return (await file.exists()) ? new Response(file, { headers: { 'cache-control': 'no-store' } }) : new Response('Not found', { status: 404 });
};
const server = Bun.serve({
  port: Number(process.env.PORT ?? 4180), hostname: '127.0.0.1',
  async fetch(req) {
    let path = normalize(decodeURIComponent(new URL(req.url).pathname));
    if (path.endsWith('/')) path += 'index.html';
    if (path.startsWith('/meltdown-132/')) return page(join(root, '_site', path.slice('/meltdown-132/'.length)));
    const base = /^\/(dist|music\/dist|node_modules)\//.test(path) ? root : join(root, 'demo');
    return page(join(base, path));
  },
});
console.log(`Demo at ${server.url}`);
