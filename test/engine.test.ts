import { describe, expect, test } from 'bun:test';
import { Engine } from '../src/engine/game';
import type { EngineEvent } from '../src/contracts';
import { cellsOf, PIECES, type Piece, type PieceType, type Rotation } from '../src/engine/pieces';
import { createBag } from '../src/engine/bag';
import { secondsPerRow } from '../src/engine/gravity';
import { COLS } from '../src/engine/board';

const STEP = 1 / 120;
const run = (e: Engine, seconds: number) => { for (let i = 0; i < Math.round(seconds / STEP); i++) e.tick(STEP); };
/** Rows are written top first; the last row is the floor. 'x' is filled. */
const fill = (e: Engine, rows: string[]) => rows.forEach((r, i) => {
  const y = rows.length - 1 - i;
  [...r].forEach((c, x) => { e.board[y]![x] = c === 'x' ? 'J' : null; });
});
const game = (startLevel = 1, seed = 1) => { const e = new Engine({ seed, startLevel }); e.begin(); return e; };
const put = (e: Engine, type: PieceType, rot: Rotation, x: number, y: number) => { e.active = { type, rot, x, y }; };
const record = (e: Engine) => { const log: EngineEvent[] = []; e.on(v => log.push(v)); return log; };
const clearOf = (log: EngineEvent[]) => log.findLast(v => v.type === 'score')!;

describe('bag', () => {
  test('deals every shape once per seven pieces', () => {
    const next = createBag(42);
    for (let i = 0; i < 20; i++) expect(Array.from({ length: 7 }, next).sort()).toEqual([...PIECES].sort());
  });
  test('the same seed deals the same order', () => {
    const a = createBag(7), b = createBag(7);
    expect(Array.from({ length: 50 }, a)).toEqual(Array.from({ length: 50 }, b));
  });
});

describe('spawn', () => {
  test('pieces appear flat in rows 21-22 and drop one row at once', () => {
    for (let seed = 1; seed < 30; seed++) {
      const e = game(1, seed), ys = cellsOf(e.active!).map(c => c[1]), xs = cellsOf(e.active!).map(c => c[0]);
      expect(Math.min(...ys)).toBe(19);
      const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
      expect([lo, hi]).toEqual(e.active!.type === 'I' ? [3, 6] : e.active!.type === 'O' ? [4, 5] : [3, 5]);
    }
  });
  test('at least three next pieces are known', () => expect(game().queue.length).toBeGreaterThanOrEqual(3));
});

describe('gravity', () => {
  test.each([[1, 1], [2, .793], [5, .355], [10, .064], [15, .0071], [20, .00046]])('level %i falls at %d s per row', (l, s) => {
    expect(Math.abs(secondsPerRow(l) - s) / s).toBeLessThan(.02);
  });
  test('speed stops rising at level 20', () => expect(secondsPerRow(27)).toBe(secondsPerRow(20)));
  test('a piece falls one row per second at level 1', () => {
    const e = game(), y = e.active!.y; run(e, 1.01); expect(e.active!.y).toBe(y - 1);
  });
  test('soft drop is 20x faster and scores 1 per row', () => {
    const e = game(), y = e.active!.y; e.softDrop = true; run(e, .5);
    const fell = y - e.active!.y; expect(fell).toBeGreaterThanOrEqual(9); expect(e.score).toBe(fell);
  });
});

describe('moving', () => {
  test('walls stop a piece', () => {
    const e = game(); for (let i = 0; i < 12; i++) e.act('left');
    expect(Math.min(...cellsOf(e.active!).map(c => c[0]))).toBe(0); expect(e.act('left')).toBe(false);
  });
  test('hard drop scores 2 per row and locks at once', () => {
    const e = game(); put(e, 'O', 0, 0, 10); e.act('hardDrop');
    expect(e.score).toBe(20); expect(e.board[0]!.slice(0, 2)).toEqual(['O', 'O']);
  });
  test('the ghost shows the landing place', () => {
    const e = game(); fill(e, ['xx........']); put(e, 'O', 0, 0, 10); expect(e.ghost()!.y).toBe(1);
  });
});

const K: Record<string, [number, number][]> = {
  '01': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]], '10': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  '12': [[0,0],[1,0],[1,-1],[0,2],[1,2]], '21': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  '23': [[0,0],[1,0],[1,1],[0,-2],[1,-2]], '32': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  '30': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]], '03': [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
};
const KI: Record<string, [number, number][]> = {
  '01': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]], '10': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
  '12': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]], '21': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
  '23': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]], '32': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
  '30': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]], '03': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
};
describe('rotation', () => {
  /** A board with room for `start` and `goal` only. */
  const carve = (e: Engine, start: Piece, goal: Piece) => {
    for (const r of e.board) r.fill('J');
    for (const p of [start, goal]) for (const [x, y] of cellsOf(p)) e.board[y]![x] = null;
  };
  for (const [name, table, types] of [['JLSTZ', K, ['T', 'J', 'L', 'S', 'Z']], ['I', KI, ['I']]] as const)
    for (const [key, kicks] of Object.entries(table)) kicks.forEach(([dx, dy], i) => {
      test(`${name} ${key[0]}->${key[1]} try ${i + 1}`, () => {
        const e = game(), from = +key[0]! as Rotation, to = +key[1]! as Rotation;
        // Some shapes' start and goal together leave room for an earlier try, which rightly wins; use one where they do not.
        const poses = types.map((type): [Piece, Piece] => [{ type, rot: from, x: 3, y: 8 }, { type, rot: to, x: 3 + dx, y: 8 + dy }]);
        const [start, goal] = poses.find(([a, b]) => {
          carve(e, a, b);
          return !kicks.slice(0, i).some(([kx, ky]) => cellsOf({ ...b, x: 3 + kx, y: 8 + ky }).every(([x, y]) => e.board[y]![x] === null));
        })!;
        carve(e, start, goal);
        e.active = start;
        expect(e.act((to - from + 4) % 4 === 1 ? 'rotateCW' : 'rotateCCW')).toBe(true);
        expect(e.active).toEqual(goal);
      });
    });
  test('O stays put', () => { const e = game(); put(e, 'O', 0, 4, 8); e.act('rotateCW'); expect(e.active).toMatchObject({ x: 4, y: 8 }); });
  test('fails when nothing fits', () => {
    const e = game(); for (const r of e.board) r.fill('J');
    put(e, 'T', 0, 3, 8); for (const [x, y] of cellsOf(e.active!)) e.board[y]![x] = null;
    expect(e.act('rotateCW')).toBe(false); expect(e.active!.rot).toBe(0);
  });
});

describe('locking', () => {
  test('locks half a second after landing', () => {
    const e = game(); put(e, 'O', 0, 0, 0); run(e, .48); expect(e.board[0]![0]).toBeNull(); run(e, .05); expect(e.board[0]![0]).toBe('O');
  });
  test('moving restarts the timer', () => {
    const e = game(); put(e, 'O', 0, 0, 0); run(e, .4); e.act('right'); run(e, .4); expect(e.active!.type).toBe('O'); expect(e.board[0]![1]).toBeNull();
  });
  test('only 15 restarts are allowed', () => {
    const e = game(); put(e, 'O', 0, 0, 0); run(e, .1);
    let n = 0; while (e.board[0]!.every(c => !c) && n < 60) { e.act(n % 2 ? 'left' : 'right'); run(e, .1); n++; }
    expect(n).toBeGreaterThanOrEqual(15); expect(n).toBeLessThanOrEqual(20);
  });
});

describe('hold', () => {
  test('swaps once per piece', () => {
    const e = game(), first = e.active!.type, second = e.queue[0]!;
    expect(e.act('hold')).toBe(true); expect(e.hold).toBe(first); expect(e.active!.type).toBe(second);
    expect(e.act('hold')).toBe(false); e.act('hardDrop'); expect(e.act('hold')).toBe(true); expect(e.active!.type).toBe(first);
  });
});

const NINE = 'xxxxxxxxx.';
const drop = (e: Engine, rows: string[], type: PieceType = 'I', rot: Rotation = 1, x = 7) => { for (const r of e.board) r.fill(null); fill(e, rows); put(e, type, rot, x, rows.length); e.act('hardDrop'); };
describe('clearing and scoring', () => {
  test.each([[1, 100], [2, 300], [3, 500], [4, 800]])('%i lines score %i, times level', (n, pts) => {
    for (const level of [1, 3]) {
      const e = game(level), log = record(e);
      drop(e, ['x.........', ...Array(n).fill(NINE)]);
      expect(clearOf(log)).toMatchObject({ lines: n, points: pts * level });
    }
  });
  test('rows stay until the melt ends, then the stack comes down', () => {
    const e = game(); drop(e, ['x.........', NINE]);
    expect(e.clearing!.rows).toEqual([0]); expect(e.active).toBeNull(); expect(e.board[1]![0]).toBe('J');
    run(e, 1); expect(e.clearing).toBeNull(); expect(e.active).not.toBeNull(); expect(e.board[0]![0]).toBe('J'); expect(e.lines).toBe(1);
  });
  test('the melt is 900 ms at level 1 and 300 ms from level 15', () => {
    const d = (l: number) => { const e = game(l); drop(e, [NINE]); return e.clearing!.duration; };
    expect(d(1)).toBeCloseTo(.9); expect(d(15)).toBeCloseTo(.3); expect(d(20)).toBeCloseTo(.3);
  });
  test('turns, moves and hold pressed during the melt happen afterwards, hard drop does not', () => {
    const e = game(); e.queue[0] = 'T'; drop(e, ['x.........', NINE]); e.act('rotateCW'); e.act('left'); e.act('hardDrop'); run(e, .91);
    expect(e.active).toMatchObject({ type: 'T', rot: 1, x: 2 });
  });
  test('level rises every 10 lines and the clear scores at the old level', () => {
    const e = game(); e.lines = 9; const log = record(e); drop(e, ['x.........', NINE]); expect(e.level).toBe(2); expect(clearOf(log)).toMatchObject({ points: 100 });
  });
  test('combo adds 50 x count x level', () => {
    const e = game(), log = record(e), pts: number[] = [];
    for (let i = 0; i < 3; i++) { drop(e, ['x.........', NINE]); pts.push((clearOf(log) as any).points); run(e, 1); }
    expect(pts).toEqual([100, 150, 200]);
  });
  test('a piece without a clear ends the combo', () => {
    const e = game(), log = record(e); drop(e, ['x.........', NINE]); run(e, 1); put(e, 'O', 0, 4, 5); e.act('hardDrop');
    drop(e, ['x.........', NINE]); expect(clearOf(log)).toMatchObject({ combo: 0, points: 100 });
  });
  test('back-to-back fours score x1.5 and a single breaks the chain', () => {
    const e = game(), log = record(e), four = ['x.........', NINE, NINE, NINE, NINE];
    drop(e, four); run(e, 1); drop(e, four); expect(clearOf(log)).toMatchObject({ backToBack: true, points: 1200 + 50 }); run(e, 1);
    drop(e, ['x.........', NINE]); run(e, 1); drop(e, four); expect(clearOf(log)).toMatchObject({ backToBack: false, points: 800 + 150 });
  });
  test.each([[1, 800], [2, 1200], [3, 1800], [4, 2000]])('perfect clear of %i adds %i', (n, bonus) => {
    const e = game(), log = record(e), base = [100, 300, 500, 800][n - 1]!;
    fill(e, Array(n).fill(NINE)); put(e, 'I', 1, 7, 5);
    if (n < 4) for (let y = n; y < 4; y++) e.board[y]!.fill(null);
    if (n === 4) e.act('hardDrop'); else { // finish with pieces that leave nothing behind
      fill(e, n === 1 ? ['xxxxxx....'] : n === 2 ? ['xxxxxxxx..', 'xxxxxxxx..'] : ['xxxxxxxx..', 'xxxxxxxxx.', 'xxxxxxxxx.']);
      put(e, n === 1 ? 'I' : n === 2 ? 'O' : 'L', n === 3 ? 3 : 0, n === 1 ? 6 : n === 2 ? 8 : 8, 6); e.act('hardDrop');
    }
    expect(clearOf(log)).toMatchObject({ perfect: true, points: base + bonus });
  });
});

describe('T-spins', () => {
  test('double into an overhang is a full T-spin double', () => {
    const e = game(), log = record(e);
    fill(e, ['xx........', 'x...xxxxxx', 'xx.xxxxxxx']); e.board[2] = [...'xx........'].map(c => c === 'x' ? 'J' : null) as any;
    put(e, 'T', 1, 1, 0); e.act('rotateCW');
    expect(e.active).toMatchObject({ rot: 2, x: 1, y: 0 }); e.act('hardDrop');
    expect(clearOf(log)).toMatchObject({ lines: 2, tspin: 'full', points: 1200 });
  });
  test('one front corner makes it a mini', () => {
    const e = game(), log = record(e); fill(e, ['..x.......', '...xxxxxxx']);
    put(e, 'T', 1, -1, 0); e.act('rotateCCW'); // against the wall; the third try fits
    expect(e.active).toMatchObject({ rot: 0, x: 0, y: -1 }); e.act('hardDrop');
    expect(clearOf(log)).toMatchObject({ lines: 1, tspin: 'mini', points: 200 });
  });
  test('moving after the turn is not a T-spin', () => {
    const e = game(), log = record(e);
    fill(e, ['xx........', 'x...xxxxxx', 'xx.xxxxxxx']); put(e, 'T', 2, 1, 0); e.act('hardDrop');
    expect(clearOf(log)).toMatchObject({ tspin: null, points: 300 });
  });
  test('a T-spin with no line scores 400 and keeps back-to-back', () => {
    const e = game(), log = record(e); drop(e, ['x.........', NINE, NINE, NINE, NINE]); run(e, 1);
    fill(e, ['xx........', 'x...xxxxx.', 'xx.xxxxxx.']); put(e, 'T', 1, 1, 0); e.act('rotateCW'); e.act('hardDrop');
    expect(clearOf(log)).toMatchObject({ lines: 0, tspin: 'full', points: 400 }); expect(e.backToBack).toBe(true);
  });
});

describe('game over', () => {
  test('when a new piece has no room', () => {
    const e = game(), log = record(e); for (let y = 0; y < 22; y++) e.board[y]!.fill('J', 1, 9);
    put(e, 'I', 1, -2, 0); e.act('hardDrop');
    expect(e.over).toBe(true); expect(log.at(-1)).toEqual({ type: 'over' }); expect(e.act('left')).toBe(false);
  });
  test('when a piece locks wholly above the visible area', () => {
    const e = game(); for (let y = 0; y < 20; y++) e.board[y]!.fill('J', 0, 9); put(e, 'O', 0, 0, 22); e.act('hardDrop'); expect(e.over).toBe(true);
  });
});
test('board is ten wide', () => expect(COLS).toBe(10));

describe('soft step', () => {
  test('moves down one row for one point until grounded', () => {
    const e = game(); put(e, 'O', 0, 0, 1);
    expect(e.act('softStep')).toBe(true); expect(e.active!.y).toBe(0); expect(e.score).toBe(1);
    expect(e.act('softStep')).toBe(false); expect(e.score).toBe(1); expect(e.active!.type).toBe('O');
  });
  test('is not remembered during the melt', () => {
    const e = game(); drop(e, ['x.........', NINE]); const { score } = e;
    expect(e.act('softStep')).toBe(false); run(e, .91); expect(e.score).toBe(score); expect(Math.min(...cellsOf(e.active!).map(c => c[1]))).toBe(19);
  });
});

describe('more rules', () => {
  test('five next pieces are known before the game begins', () => {
    const e = new Engine({ seed: 1 }), first = e.queue[0]!; expect(e.queue.length).toBeGreaterThanOrEqual(5); expect(e.active).toBeNull();
    e.begin(); expect(e.active!.type).toBe(first);
  });
  test('start level counts and level events are sent last', () => {
    const e = game(5); expect(e.level).toBe(5); e.lines = 9; const log = record(e); drop(e, ['x.........', NINE]);
    expect(log.map(v => v.type)).toEqual(['lock', 'score', 'level']); expect(log.at(-1)).toEqual({ type: 'level', level: 6 });
    expect(clearOf(log)).toMatchObject({ points: 500 });
  });
  test('gravity covers many rows in one tick', () => {
    const e = game(20), y = e.active!.y; e.tick(STEP); expect(y - e.active!.y).toBeGreaterThan(10);
  });
  test('soft drop does not use up time already waited, nor lock at once', () => {
    const e = game(); run(e, .9); const y = e.active!.y; e.softDrop = true; e.tick(STEP); expect(y - e.active!.y).toBeLessThanOrEqual(1);
    put(e, 'O', 0, 0, 0); run(e, .4); expect(e.board[0]![0]).toBeNull();
  });
  test('after 15 restarts a piece locks as soon as it is grounded; a new lowest row resets the count', () => {
    const wiggle = (e: Engine, n: number) => { for (let i = 0; i < n; i++) expect(e.act(i % 2 ? 'left' : 'right')).toBe(true); };
    const ledge = () => { const e = game(); fill(e, ['xxxxx.....', 'xxxxx.....', 'xxxxx.....']); put(e, 'O', 0, 0, 3); e.tick(STEP); return e; };
    const a = ledge(); wiggle(a, 14); a.tick(STEP); expect(a.board[3]![0]).toBeNull(); wiggle(a, 1); a.tick(STEP); expect(a.board[3]![1]).toBe('O');
    const b = ledge(); wiggle(b, 15); for (let i = 0; i < 4; i++) b.act('right');
    expect(b.active!.x).toBe(5); b.act('softStep'); b.act('softStep'); b.act('softStep'); expect(b.active!.y).toBe(0);
    run(b, .4); expect(b.active!.type).toBe('O'); expect(b.board[0]![5]).toBeNull(); wiggle(b, 1); run(b, .4); expect(b.board[0]![6]).toBeNull();
  });
  test('moves before touching ground are not counted', () => {
    const e = game(); put(e, 'O', 0, 0, 5); for (let i = 0; i < 40; i++) e.act(i % 2 ? 'left' : 'right');
    for (let i = 0; i < 5; i++) e.act('softStep'); run(e, .4); expect(e.board[0]![0]).toBeNull();
  });
  test('hold pressed during the melt happens first if pressed first', () => {
    const e = game(); e.queue[0] = 'T'; e.queue[1] = 'L'; drop(e, ['x.........', NINE]); e.act('hold'); e.act('rotateCW'); run(e, .91);
    expect(e.hold).toBe('T'); expect(e.holdUsed).toBe(true); expect(e.active).toMatchObject({ type: 'L', rot: 1 });
  });
  test('at most eight keys are remembered', () => {
    const e = game(); drop(e, ['x.........', NINE]);
    expect(Array.from({ length: 9 }, () => e.act('rotateCW'))).toEqual([...Array(8).fill(true), false]);
  });
  test('a move or a fall after a turn cancels the T-spin', () => {
    const tspin = (rows: string[], start: [Rotation, number, number], act: (e: Engine) => void) => {
      const e = game(), log = record(e); fill(e, rows); put(e, 'T', ...start); act(e); e.act('hardDrop');
      return log.findLast(v => v.type === 'score')?.tspin ?? null;
    };
    const turned = (e: Engine) => { (e as any).lastRotation = { kick: 0 }; };
    const nook = ['......x...', '..........'];
    expect(tspin(nook, [0, 4, -1], turned)).toBe('mini');
    expect(tspin(nook, [0, 3, -1], e => { turned(e); expect(e.act('right')).toBe(true); })).toBeNull();
    const shaft = ['x.........', 'x.........', 'x.xxxxxxxx'];
    expect(tspin(shaft, [1, 0, 0], turned)).toBe('mini');
    expect(tspin(shaft, [0, 0, 5], e => expect(e.act('rotateCW')).toBe(true))).toBeNull();
  });
  test('the fifth kick makes a full T-spin', () => {
    const e = game(); fill(e, ['x.x', '...', 'x..']); put(e, 'T', 2, 0, 0); (e as any).lastRotation = { kick: 4 };
    const log = record(e); e.board[0]!.fill(null); e.board[0]![0] = 'J'; e.act('hardDrop'); expect(clearOf(log)).toMatchObject({ tspin: 'full' });
    const m = game(), log2 = record(m); fill(m, ['x.x', '...', 'x..']); put(m, 'T', 2, 0, 0); (m as any).lastRotation = { kick: 3 };
    m.act('hardDrop'); expect(clearOf(log2)).toMatchObject({ tspin: 'mini', points: 100 });
  });
  test('a T-spin without lines ends the combo and does not start back-to-back', () => {
    const e = game(), log = record(e); drop(e, ['x.........', NINE]); run(e, 1);
    fill(e, ['xx........', 'x...xxxxx.', 'xx.xxxxxx.']); put(e, 'T', 1, 1, 0); e.act('rotateCW'); e.act('hardDrop'); expect(e.backToBack).toBe(false);
    drop(e, ['x.........', NINE]); expect(clearOf(log)).toMatchObject({ combo: 0, points: 100 });
  });
  test('back-to-back perfect clear by four adds 3200, times level but not x1.5', () => {
    const e = game(2), log = record(e), four = Array(4).fill(NINE); drop(e, four); run(e, 1); drop(e, four);
    expect(clearOf(log)).toMatchObject({ perfect: true, backToBack: true, points: (1200 + 50 + 3200) * 2 });
  });
  test('separated rows clear together', () => {
    const e = game(); drop(e, ['x.........', NINE, 'x.xxxxxxx.', NINE]); expect(e.clearing!.rows).toEqual([0, 2]);
    run(e, 1); expect(e.board[0]!.map(c => c ? 'x' : '.').join('')).toBe('x.xxxxxxxx'); expect(e.board[1]![0]).toBe('J'); expect(e.board.length).toBe(40);
  });
  test('unsubscribing stops events', () => { const e = game(); let n = 0; const off = e.on(() => n++); e.act('left'); off(); e.act('left'); expect(n).toBe(1); });
});
