import { PIECES, type PieceType } from './pieces';

/** Small seedable random source (mulberry32), returning 0 <= n < 1. */
function random(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Deals each shape once in random order, then again, for ever. */
export function createBag(seed: number): () => PieceType {
  const next = random(seed);
  let bag: PieceType[] = [];
  return () => {
    if (!bag.length) {
      bag = [...PIECES];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [bag[i], bag[j]] = [bag[j]!, bag[i]!];
      }
    }
    return bag.pop()!;
  };
}
