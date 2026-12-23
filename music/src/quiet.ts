// Tone.js prints a banner when it loads unless this global is set. Import this file before Tone and loud.ts after it,
// so the page's window is left as it was found.
const w = globalThis as { TONE_SILENCE_LOGGING?: unknown };
export const had = 'TONE_SILENCE_LOGGING' in w, was = w.TONE_SILENCE_LOGGING;
w.TONE_SILENCE_LOGGING = true;
