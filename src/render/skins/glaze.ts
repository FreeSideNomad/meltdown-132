import { MeshPhysicalMaterial, Vector3, type BoxGeometry } from 'three';
import { DEFORM, TONE, type Uniforms } from './glsl';

/** A superellipsoid: a cube whose every face is very slightly domed. */
export function glazeGeometry(box: BoxGeometry) {
  const g = box.clone(), p = g.attributes.position!, n = g.attributes.normal!, e = 8, v = new Vector3();
  const f = (a: number) => Math.sign(a) * Math.abs(a) ** (e - 1);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).multiplyScalar(2);
    v.multiplyScalar((Math.abs(v.x) ** e + Math.abs(v.y) ** e + Math.abs(v.z) ** e) ** (-1 / e));
    p.setXYZ(i, v.x * .49, v.y * .49, v.z * .49);
    v.set(f(v.x) + v.x * .09, f(v.y) + v.y * .09, f(v.z) + v.z * .09).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

export function glazeMaterial({ uT, uPhase }: Uniforms) {
  const m = new MeshPhysicalMaterial({ roughness: .34, clearcoat: 1, clearcoatRoughness: .12, metalness: 0 });
  m.onBeforeCompile = s => {
    s.uniforms.uT = uT; s.uniforms.uPhase = uPhase;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + DEFORM)
      .replace('#include <begin_vertex>', 'vec3 transformed=deform(position,instanceMatrix[3].x);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vFx;varying float vTop;varying float vWx;')
      .replace('#include <emissivemap_fragment>', `float hh=vFx.x*(.66+.2*sin(vWx*2.7+vTop*3.)+.16*sin(vWx*7.3-vTop*6.));
vec3 hot=mix(vec3(.62,.02,.0),vec3(1.,.3,.01),smoothstep(.25,.75,hh));hot=mix(hot,vec3(1.,.66,.16),smoothstep(.78,1.,hh));
diffuseColor.rgb*=1.-.97*vFx.x;roughnessFactor=mix(roughnessFactor,.6,vFx.x);
totalEmissiveRadiance+=hot*hh*1.05+vec3(1.,.2,.01)*vFx.z*pow(1.-clamp(vTop,0.,1.),4.)*1.1;`)
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n' + TONE);
  };
  return m;
}
