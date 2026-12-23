/** Shared by both skins. aFx: heat, melt, glow on the underside, tone (1 plain, below 1 dimmed, negative: minus the opacity). */
export const DEFORM = `attribute vec4 aFx;uniform float uT,uPhase;varying vec4 vFx;varying float vTop;varying float vWx;
vec3 deform(vec3 p,float wx){float m=aFx.y,top=p.y+.5,x=wx+p.x;vTop=top;vFx=aFx;vWx=x;
float w=sin(x*4.1+uT*3.)*.5+sin(x*9.3-uT*4.)*.3,live=m*(1.-m)*4.;
float drip=pow(max(0.,sin(x*5.3+1.3)*.6+sin(x*2.1+uPhase)*.5),1.5);
p.y=-.5+top*(1.-m)+top*w*.14*live;
if(p.z>.2)p.y-=(1.-top)*drip*.95*live;
p.z*=1.+.32*m+.1*live;p.x*=1.+.03*m;
p.y-=(1.-top)*aFx.z*.12*(w+.6);return p;}`;
/** Last step of a cube's fragment shader. */
export const TONE = 'if(vFx.w<0.)gl_FragColor.a=-vFx.w;else gl_FragColor.rgb*=vFx.w;';
/** 1 on the border of a unit square, px device pixels wide, antialiased. */
export const EDGE = 'float edge(vec2 u,float px){vec2 d=min(u,1.-u)/fwidth(u);return 1.-smoothstep(px-.6,px+.6,min(d.x,d.y));}';

/** One object shared by every material that uses it. */
export interface Uniforms { uT: { value: number }; uPhase: { value: number }; uPx: { value: number } }
