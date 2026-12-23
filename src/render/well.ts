/** The well: back, floor and two side walls, ruled in cells. */
import { Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, type Scene } from 'three';
import type { Skin } from '../contracts';
import type { Uniforms } from './skins/glsl';

export function createWell(scene: Scene, { uPx }: Uniforms) {
  const solid = new MeshStandardMaterial({ color: '#113f44', roughness: .95, envMapIntensity: .4, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4, side: DoubleSide });
  const c = { value: new Color() }, a = { value: 0 };
  const ruled = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, uniforms: { c, a, uPx },
    vertexShader: 'attribute vec2 dim;varying vec2 v;void main(){v=uv*dim;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 c;uniform float a,uPx;varying vec2 v;void main(){vec2 d=abs(fract(v-.5)-.5)/fwidth(v);float e=1.-smoothstep(.2,1.3,min(d.x,d.y)/max(1.,uPx*.45));gl_FragColor=vec4(c,e*a);}',
  });
  const walls: Mesh[] = [];
  const wall = (w: number, h: number, x: number, y: number, z: number, rx: number, ry: number) => {
    const g = new PlaneGeometry(w, h);
    g.setAttribute('dim', new Float32BufferAttribute([w, h, w, h, w, h, w, h], 2));
    const back = new Mesh(g, solid), lines = new Mesh(g, ruled);
    for (const o of [back, lines]) { o.position.set(x, y, z); o.rotation.set(rx, ry, 0); scene.add(o); }
    back.receiveShadow = true; lines.renderOrder = 1; walls.push(back);
  };
  wall(10, 20, 0, 0, -.62, 0, 0);
  wall(10, 2, 0, -10.02, .38, -Math.PI / 2, 0);
  wall(2, 20, -5.02, 0, .38, 0, Math.PI / 2);
  wall(2, 20, 5.02, 0, .38, 0, -Math.PI / 2);
  return {
    setSkin(skin: Skin) {
      const w = skin === 'wire';
      for (const o of walls) o.visible = !w;
      c.value.set(w ? '#16d94f' : '#a8d8cc').convertLinearToSRGB(); a.value = w ? .3 : .16;
    },
    dispose() { for (const o of walls) o.geometry.dispose(); solid.dispose(); ruled.dispose(); },
  };
}
