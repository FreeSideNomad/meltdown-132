/** Every cube on screen (board, falling piece, previews) in one draw call, plus the landing outline. */
import { BoxGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, ShaderMaterial, Vector3, type Scene } from 'three';
import type { PieceType, Skin } from '../contracts';
import { glazeGeometry, glazeMaterial } from './skins/glaze';
import { wireMaterial } from './skins/wire';
import { EDGE, type Uniforms } from './skins/glsl';

const MAX = 300;
const color = (c: string) => new Color(c);
const COLORS: Record<PieceType, Color> = {
  I: color('#8fdcc8'), O: color('#f4b41a'), T: color('#b0388c'), S: color('#86c232'), Z: color('#df3b22'), J: color('#2f62dd'), L: color('#f27a68'),
};

export function createCubes(scene: Scene, uniforms: Uniforms) {
  const fx = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(DynamicDrawUsage);
  const box = new BoxGeometry(1, 1, 1, 12, 12, 12), domed = glazeGeometry(box);
  box.setAttribute('aFx', fx); domed.setAttribute('aFx', fx);
  const glaze = glazeMaterial(uniforms), wire = wireMaterial(uniforms);
  const mesh = new InstancedMesh<BoxGeometry, typeof glaze | typeof wire>(domed, glaze, MAX);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
  mesh.setColorAt(0, COLORS.I);

  const ghostColor = { value: new Color() };
  const ghost = new InstancedMesh(new BoxGeometry(), new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uPx: uniforms.uPx, c: ghostColor },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position*.93,1.);}',
    fragmentShader: EDGE + 'uniform float uPx;uniform vec3 c;varying vec2 vUv;void main(){gl_FragColor=vec4(c,edge(vUv,uPx)*.55+.05);}',
  }), 4);
  ghost.frustumCulled = false;
  scene.add(mesh, ghost);

  const matrix = new Matrix4(), position = new Vector3(), scale = new Vector3();
  let count = 0;
  return {
    begin() { count = ghost.count = 0; },
    put(x: number, y: number, z: number, type: PieceType, turn: Quaternion, size = 1, heat = 0, melt = 0, glow = 0, tone = 1) {
      if (count === MAX) return;
      mesh.setMatrixAt(count, matrix.compose(position.set(x, y, z), turn, scale.setScalar(size)));
      mesh.setColorAt(count, COLORS[type]);
      fx.setXYZW(count++, heat, melt, glow, tone);
    },
    putGhost(x: number, y: number) { ghost.setMatrixAt(ghost.count++, matrix.makeTranslation(x, y, 0)); },
    /** fading: some cubes are drawn with a negative tone, so they need blending, after the lines on the wall. */
    end(fading: boolean) {
      mesh.count = count;
      mesh.material.transparent = fading; mesh.renderOrder = fading ? 2 : 0;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = fx.needsUpdate = ghost.instanceMatrix.needsUpdate = true;
    },
    setSkin(skin: Skin) {
      const w = skin === 'wire';
      mesh.geometry = w ? box : domed; mesh.material = w ? wire : glaze;
      ghostColor.value.set(w ? '#2dff6a' : '#e9fff5').convertLinearToSRGB();
    },
    dispose() {
      box.dispose(); domed.dispose(); glaze.dispose(); wire.dispose(); mesh.dispose();
      ghost.geometry.dispose(); ghost.material.dispose(); ghost.dispose();
    },
  };
}
