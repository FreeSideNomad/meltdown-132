/** Collects the promo page and the built files into _site, exactly as GitHub Pages serves them. */
import { cp, rm } from 'node:fs/promises';
await rm('_site', { recursive: true, force: true });
await cp('site', '_site', { recursive: true });
await cp('dist/meltdown.js', '_site/meltdown.js');
await cp('music/dist/meltdown-music.js', '_site/meltdown-music.js');
await cp('THIRD-PARTY.md', '_site/THIRD-PARTY.md');
await cp('music/THIRD-PARTY.md', '_site/THIRD-PARTY-MUSIC.md');
await Bun.write('_site/.nojekyll', '');
console.log('Site ready in _site');
