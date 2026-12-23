/** A stable random number, 0 to 2^32, for each (seed, a, b). */
export function hash(seed: number, a: number, b = 0): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(a + 1, 0xc2b2ae35) ^ Math.imul(b + 1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

/** Whole numbers are used as they are; any other text is turned into one. Null when there is nothing to use. */
export function toSeed(v: string | number | null | undefined): number | null {
  const text = String(v ?? '').trim();
  if (!text) return null;
  if (/^\d+$/.test(text) && Number(text) < 2 ** 32) return Number(text);
  let h = 0x811c9dc5;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193);
  return h >>> 0;
}
export const freshSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
