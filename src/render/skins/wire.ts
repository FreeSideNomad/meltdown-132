import { ShaderMaterial } from 'three';
import { DEFORM, EDGE, TONE, type Uniforms } from './glsl';

/** Black cubes with green edges computed per pixel, and a faint inner glow. */
export const wireMaterial = ({ uT, uPhase, uPx }: Uniforms) => new ShaderMaterial({
  uniforms: { uT, uPhase, uPx },
  vertexShader: DEFORM + 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(deform(position*.95,instanceMatrix[3].x),1.);}',
  fragmentShader: EDGE + `uniform float uPx;varying vec2 vUv;varying vec4 vFx;varying float vTop;
void main(){float e=edge(vUv,uPx);vec2 q=min(vUv,1.-vUv);float g=exp(-min(q.x,q.y)*15.)*.26;vec3 c=vec3(.1,1.,.36)*(e+g);
c+=vec3(.65,1.,.75)*vFx.x*(e*.8+.16)+vec3(.4,1.,.55)*vFx.z*pow(1.-clamp(vTop,0.,1.),4.)*.8;gl_FragColor=vec4(c,1.);${TONE}}`,
});
