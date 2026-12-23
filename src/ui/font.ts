import { OXANIUM } from './font-data';

export const FONT = 'Meltdown Oxanium';
let done = false;

/** Fonts must be registered on the document, even for text in a shadow tree. Loading from bytes also works under a strict font-src policy. */
export function registerFont(): void {
  if (done || typeof FontFace === 'undefined') return;
  done = true;
  try {
    const bytes = Uint8Array.from(atob(OXANIUM), c => c.charCodeAt(0));
    document.fonts.add(new FontFace(FONT, bytes.buffer, { weight: '200 800' }));
  } catch { /* the fallback font is used */ }
}
