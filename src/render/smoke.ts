/** A fixed pool of soft noise puffs, drawn as points. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, NormalBlending, Points, ShaderMaterial, type Scene } from 'three';
import type { Skin } from '../contracts';

const N = 700;

export function createSmoke(scene: Scene) {
  const position = new BufferAttribute(new Float32Array(N * 3), 3).setUsage(DynamicDrawUsage);
  const d = new BufferAttribute(new Float32Array(N * 4), 4).setUsage(DynamicDrawUsage); // age, size, seed, density
  const array = () => new Float32Array(N);
  const x = array(), y = array(), z = array(), vx = array(), vy = array(), age = array().fill(1), life = array().fill(1), size = array(), seed = array(), density = array();
  const geometry = new BufferGeometry().setAttribute('position', position).setAttribute('d', d);
  const s = { value: 1 }, w = { value: 0 };
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { s, w },
    vertexShader: 'attribute vec4 d;uniform float s;varying vec4 v;void main(){v=d;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=d.y*s/-m.z;}',
    fragmentShader: `uniform float w;varying vec4 v;float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){vec2 p=gl_PointCoord*2.-1.;float a=v.x,c=cos(v.z+a*1.4),s=sin(v.z+a*1.4);vec2 q=mat2(c,-s,s,c)*p*1.7+v.z*9.;float f=n(q*1.3)*.6+n(q*2.9)*.3+n(q*6.)*.1;float r=length(p);
float al=smoothstep(1.,.15,r+(f-.5)*.9)*smoothstep(0.,.08,a)*pow(max(0.,1.-a),1.5)*v.w*mix(1.,.5,w);
vec3 k=mix(vec3(1.,.5,.2),mix(vec3(.62,.66,.66),vec3(.93,.94,.92),f),smoothstep(0.,.22,a));
k=mix(k,mix(vec3(.7,1.,.75),vec3(.08,.85,.3),smoothstep(0.,.3,a)),w);gl_FragColor=vec4(k,al);}`,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = points.visible = false; points.renderOrder = 5;
  scene.add(points);
  let next = 0, alive = 0;
  return {
    get alive() { return alive > 0; },
    puff(px: number, py: number) {
      const i = next, r = Math.random;
      next = (next + 1) % N;
      if (age[i]! >= life[i]!) alive++;
      x[i] = px; y[i] = py; z[i] = .55 + r() * .35;
      vx[i] = (r() - .5) * .7; vy[i] = .7 + r() * 1.3;
      age[i] = 0; life[i] = .9 + r() * 1.3; size[i] = .7 + r() * .7; seed[i] = r() * 6.28; density[i] = .4 + r() * .3;
    },
    step(dt: number) {
      if (!alive) return;
      alive = 0;
      for (let i = 0; i < N; i++) {
        age[i]! += dt;
        const a = age[i]! / life[i]!;
        if (a >= 1) { d.setXYZW(i, 1, 0, 0, 0); continue; }
        alive++;
        vx[i]! += Math.sin(y[i]! * 1.4 + seed[i]!) * dt * 1.3; vy[i]! *= 1 - .5 * dt;
        x[i]! += vx[i]! * dt; y[i]! += vy[i]! * dt; z[i]! += dt * .25;
        position.setXYZ(i, x[i]!, y[i]!, z[i]!);
        d.setXYZW(i, a, size[i]! * (1 + a * 2.6), seed[i]!, density[i]!);
      }
      points.visible = alive > 0;
      position.needsUpdate = d.needsUpdate = true;
    },
    clear() { age.fill(1); life.fill(1); alive = 0; points.visible = false; },
    /** Device pixels covered by one unit at distance 1. */
    setScale(v: number) { s.value = v; },
    setSkin(skin: Skin) { w.value = skin === 'wire' ? 1 : 0; material.blending = skin === 'wire' ? AdditiveBlending : NormalBlending; },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
