import { had, was } from './quiet';
const w = globalThis as { TONE_SILENCE_LOGGING?: unknown };
if (had) w.TONE_SILENCE_LOGGING = was; else delete w.TONE_SILENCE_LOGGING;
