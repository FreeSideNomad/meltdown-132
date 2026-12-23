import { DirectionalLight, Euler, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PMREMGenerator, PointLight, Quaternion, Scene, Vector3, WebGLRenderer, type WebGLRenderTarget } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { EngineView, Piece, PieceType, SceneApi, SceneOptions, Skin } from '../contracts';
import { shapeOf, sizeOf } from '../engine/pieces';
import { glide, Quality, settleLeft, SETTLE, Turn } from './animate';
import { createCubes } from './cubes';
import { fitCamera, PLANS, toPixels, type Plan, type Spot } from './layout';
import { heatAt, meltAt, sinkOf, smokeBetween } from './melt';
import type { Uniforms } from './skins/glsl';
import { createSmoke } from './smoke';
import { createWell } from './well';

const STILL = new Quaternion();

/** Throws if WebGL is unavailable. */
export function createScene({ canvas, engine, skin, reducedMotion }: SceneOptions): SceneApi {
  const gl = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  gl.setClearColor(0, 0);
  gl.shadowMap.enabled = true; gl.shadowMap.type = PCFShadowMap;
  gl.toneMapping = NeutralToneMapping;

  const scene = new Scene(), cam = new PerspectiveCamera(26, 1, 1, 300);
  scene.environmentIntensity = .42;
  let env: WebGLRenderTarget | undefined;
  const lightRoom = () => {
    env?.dispose();
    const pmrem = new PMREMGenerator(gl), room = new RoomEnvironment();
    room.position.y = 0; // Three moved the room down after the look was approved; that adds a strong sheen
    scene.environment = (env = pmrem.fromScene(room, .03)).texture;
    pmrem.dispose(); room.dispose();
  };
  lightRoom();
  // Three restores its own state after a lost context, but not what was rendered into a texture.
  canvas.addEventListener('webglcontextrestored', lightRoom);

  const sun = new DirectionalLight('#fff3df', 2);
  sun.position.set(-9, 17, 22); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 17, bottom: -13, near: 1, far: 60 });
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 1.5; sun.shadow.bias = -.0008; sun.shadow.normalBias = .04;
  const ember = new PointLight('#ff6a1a', 0, 14, 1.6);
  scene.add(sun, ember);

  const uniforms: Uniforms = { uT: { value: 0 }, uPhase: { value: 0 }, uPx: { value: 1 } };
  const cubes = createCubes(scene, uniforms), well = createWell(scene, uniforms), smoke = createSmoke(scene), quality = new Quality();

  let off = () => {}, disposed = false, width = 1, height = 1, plan: Plan = PLANS.wide, time = 0;
  /** Where the falling piece is drawn, in board cells. */
  let vx = 0, vy = 0;
  const turn = new Turn();
  /** The piece that has just locked: its last drawn offset from where it now rests. */
  const settle = { piece: null as Piece | null, t: SETTLE, dx: 0, dy: 0, angle: 0, lift: 0, yaw: 0 };
  let progress = 0, owed = 0; // of the current melt: seen so far, and puffs not yet emitted
  /** Smoke runs faster during a short melt, so it looks the same at the same progress, then calms down. */
  let haste = 1;

  const euler = new Euler(), v = new Vector3(), tilt = new Quaternion(), tiltLocked = new Quaternion();
  const lean = (q: Quaternion, angle: number, lift: number, yaw: number) => q.setFromEuler(euler.set(-.55 * lift, .7 * yaw, angle));

  function attach(next: EngineView) {
    off();
    engine = next;
    smoke.clear(); turn.reset(); settle.t = SETTLE; settle.piece = null; progress = owed = 0; haste = 1;
    if (engine.active) { vx = engine.active.x; vy = engine.active.y; }
    off = engine.on(e => {
      if (reducedMotion) return;
      if (e.type === 'spawn') { vx = e.piece.x; vy = e.piece.y + .8; turn.reset(); }
      else if (e.type === 'rotate') { if (e.to.type !== 'O') turn.start(e.dir); }
      else if (e.type === 'lock') Object.assign(settle, { piece: e.piece, t: 0, dx: vx - e.piece.x, dy: vy - e.piece.y, angle: turn.angle, lift: turn.lift, yaw: turn.yaw });
      else if (e.type === 'cleared') settle.t = SETTLE; // the rows have moved
    });
  }

  function setSkin(next: Skin) {
    skin = next;
    cubes.setSkin(skin); well.setSkin(skin); smoke.setSkin(skin);
    gl.shadowMap.autoUpdate = skin === 'glaze';
  }

  function resize(w: number, h: number) {
    width = Math.max(1, w); height = Math.max(1, h);
    const ratio = quality.level === 3 ? 1 : Math.min(devicePixelRatio, 2);
    gl.setPixelRatio(ratio); gl.setSize(width, height, false);
    const layout = fitCamera(cam, width, height);
    plan = PLANS[layout.mode];
    uniforms.uPx.value = Math.max(1, layout.cell * .055 * ratio);
    smoke.setScale(cam.projectionMatrix.elements[5]! * height * ratio / 2);
    return layout;
  }

  function step(dt: number) {
    if ((engine.active || engine.clearing) && !engine.over && quality.sample(dt)) {
      if (quality.level === 1) { sun.castShadow = false; sun.shadow.dispose(); }
      if (quality.level === 3) resize(width, height);
    }
    dt = Math.min(dt, .1);
    time += dt; uniforms.uT.value = time;
    const { active, clearing } = engine;
    if (active) {
      const k = reducedMotion ? 1 : glide(dt);
      vx += (active.x - vx) * k; vy += (active.y - vy) * k;
      turn.step(dt);
    }
    if (settle.t < SETTLE) settle.t += dt;
    if (clearing && !reducedMotion) {
      const { rows } = clearing, p = clearing.elapsed / clearing.duration, m = meltAt(p);
      if (p < progress) progress = owed = 0;
      owed += smokeBetween(rows.length, progress, p) * (quality.level >= 2 ? .5 : 1);
      progress = p; haste = Math.max(1, .9 / clearing.duration);
      for (; owed >= 1; owed--) {
        const y = rows[Math.floor(Math.random() * rows.length)]!;
        smoke.puff(-5 + Math.random() * 10, y - sinkOf(y, rows, m) + (1 - m) - 10 + (Math.random() - .5) * .2);
      }
    } else { progress = owed = 0; haste += (1 - haste) * (1 - Math.exp(-dt * 8)); }
    smoke.step(dt * haste);
  }

  function drawBoard() {
    const { board, clearing } = engine, rows = clearing?.rows, p = clearing ? clearing.elapsed / clearing.duration : 0;
    const m = reducedMotion ? 0 : meltAt(p), heat = reducedMotion || !clearing ? 0 : heatAt(p);
    const locked = settle.t < SETTLE ? settle.piece : null, left = settleLeft(settle.t);
    if (locked) lean(tiltLocked, settle.angle * left, settle.lift * left, settle.yaw * left);
    uniforms.uPhase.value = rows?.length ?? 0;
    for (let y = 0; y < board.length; y++) {
      const row = board[y]!, sunk = rows ? sinkOf(y, rows, m) : 0, full = !!rows?.includes(y), touching = !full && !!rows?.includes(y - 1);
      const glow = touching ? heat * (1 - m * m) : 0, tone = full && reducedMotion ? -Math.max(.001, 1 - p) : 1;
      for (let x = 0; x < row.length; x++) {
        const type = row[x];
        if (!type) continue;
        let dx = 0, dy = 0, dz = 0, q = STILL;
        if (locked && isIn(locked, x, y)) {
          const k = (sizeOf(locked.type) - 1) / 2, a = x - locked.x - k, b = y - locked.y - k;
          v.set(a, b, 0).applyQuaternion(q = tiltLocked);
          dx = v.x - a + settle.dx * left; dy = v.y - b + settle.dy * left; dz = v.z + settle.lift * left * 1.7;
        }
        cubes.put(x - 4.5 + dx, y - 9.5 - sunk + dy, dz, type, q, 1, full ? heat * (1 - m * .25) : 0, full ? m : 0, glow, tone);
      }
    }
    ember.intensity = clearing && skin === 'glaze' ? heat * (1 - m * .6) * 26 * (1 + .12 * Math.sin(time * 21)) : 0;
    if (rows) ember.position.set(Math.sin(time * 2) * 3, rows[0]! - 9.4, 2.6);
  }

  function drawActive(piece: Piece) {
    const { type, rot } = piece, k = (sizeOf(type) - 1) / 2, cells = shapeOf(type, rot);
    lean(tilt, turn.angle, turn.lift, turn.yaw);
    for (const [a, b] of cells) {
      v.set(a - k, b - k, 0).applyQuaternion(tilt);
      cubes.put(vx + k + v.x - 4.5, vy + k + v.y - 9.5, v.z + turn.lift * 1.7, type, tilt);
    }
    const g = engine.ghost();
    if (g && g.y < piece.y) for (const [a, b] of cells) cubes.putGhost(g.x + a - 4.5, g.y + b - 9.5);
  }

  function drawIcon(type: PieceType, [x, y, size]: Spot, tone: number) {
    const c = (sizeOf(type) - 1) / 2, cells = shapeOf(type, 0);
    let my = 0;
    for (const cell of cells) my += cell[1] / 4;
    tilt.setFromEuler(euler.set(.18, -.45 + (reducedMotion ? 0 : Math.sin(time * .8 + x) * .18), 0));
    for (const [a, b] of cells) {
      v.set((a - c) * size, (b - my) * size, 0).applyQuaternion(tilt);
      cubes.put(x + v.x, y + v.y, v.z, type, tilt, size, 0, 0, 0, tone);
    }
  }

  attach(engine); setSkin(skin);

  return {
    resize, setSkin, setEngine: attach,
    frame(dt) {
      if (disposed) return;
      if (dt > 0) step(dt);
      cubes.begin();
      drawBoard();
      if (engine.active) drawActive(engine.active);
      if (plan.hold && engine.hold) drawIcon(engine.hold, plan.hold, engine.holdUsed ? .5 : 1);
      for (let i = 0; i < plan.next.length; i++) { const type = engine.queue[i]; if (type) drawIcon(type, plan.next[i]!, 1); }
      cubes.end(reducedMotion && !!engine.clearing);
      gl.render(scene, cam);
    },
    get busy() { return smoke.alive || settle.t < SETTLE; },
    project: (x, y) => toPixels(cam, width, height, x - 5, y - 10, 0, { x: 0, y: 0 }),
    dispose() {
      if (disposed) return;
      disposed = true;
      off();
      canvas.removeEventListener('webglcontextrestored', lightRoom);
      cubes.dispose(); well.dispose(); smoke.dispose(); sun.dispose(); ember.dispose(); env?.dispose();
      gl.dispose(); gl.forceContextLoss();
    },
  };
}

function isIn(p: Piece, x: number, y: number) {
  for (const [a, b] of shapeOf(p.type, p.rot)) if (p.x + a === x && p.y + b === y) return true;
  return false;
}
