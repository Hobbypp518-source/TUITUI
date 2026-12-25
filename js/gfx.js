// Renderer, the one material everything is drawn with, sky, light and glow.
import * as THREE from 'three';
import { EffectComposer } from '../lib/jsm/postprocessing/EffectComposer.js'; import { RenderPass } from '../lib/jsm/postprocessing/RenderPass.js'; import { UnrealBloomPass } from '../lib/jsm/postprocessing/UnrealBloomPass.js'; import { OutputPass } from '../lib/jsm/postprocessing/OutputPass.js';
export const U = { tA: { value: null }, tN: { value: null }, uAv: { value: [] }, uT: { value: 0 }, uWh: { value: 0 }, uLava: { value: 0 }, uG1: { value: new THREE.Color() }, uG2: { value: new THREE.Color() }, uGL: { value: new THREE.Vector4(4, 3, 2, 0) } };
export const QS = { low: { px: 1, sh: 0, bloom: 0, tx: 256, sm: 0 }, mid: { px: 1.5, sh: 1024, bloom: 1, tx: 512, sm: 0 }, high: { px: 2, sh: 2048, bloom: 1, tx: 512, sm: 4 } };
const NL = 11;
export async function loadTex(S, say) {
  const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true }), A = new Uint8Array(S * S * 4 * NL).fill(128), B = new Uint8Array(S * S * 4 * NL).fill(128); let n = 0; const av = Array.from({ length: NL }, () => new THREE.Vector3(.2, .2, .2));
  const lin = v => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); const get = async f => { for (let k = 0; ; k++) try { const i = new Image(); i.src = 'tex/' + f + '.jpg'; await i.decode(); return i; } catch (e) { if (k > 2) throw new Error('โหลดภาพ ' + f + ' ไม่สำเร็จ'); } };
  const L = []; for (let i = 0; i < NL; i++) if (i !== 6) L.push([get('c' + i), A, i], [get('n' + i), B, i]); for (const l of L) l[0].catch(() => 0);
  for (const [p, d, i] of L) { x.drawImage(await p, 0, 0, S, S); const px = x.getImageData(0, 0, S, S).data; d.set(px, S * S * 4 * i); if (d === A) { let r = 0, g = 0, b = 0, m = 0; for (let q = 0; q < px.length; q += 388) { r += lin(px[q]); g += lin(px[q + 1]); b += lin(px[q + 2]); m++; } av[i].set(r / m, g / m, b / m); } say(++n / L.length); }
  const mk = (d, srgb) => { const t = new THREE.DataArrayTexture(d, S, S, NL); t.format = THREE.RGBAFormat; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }; U.tA.value = mk(A, 1); U.tN.value = mk(B); U.uAv.value = av;
}
const VH = `attribute vec4 aL,aA,aK; varying vec4 vL; varying vec3 vQ; varying vec2 vT; varying float vFl; uniform float uWh,uT;
#ifdef USE_INSTANCING
attribute vec4 iP;
#endif
vec3 rx(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x,p.y*c-p.z*s,p.y*s+p.z*c);} vec3 rz(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x*c-p.y*s,p.x*s+p.y*c,p.z);}
void rig(inout vec3 p,inout vec3 n,vec4 ip){ if(aK.w>.5){ if(aK.w<1.5){ float t=ip.x+aA.w; if(aK.z!=0.){ float k=aK.z*max(0.,sin(t+1.3)); if(p.y<aK.x+.02){ p=rx(p-vec3(0.,aK.xy),k)+vec3(0.,aK.xy); n=rx(n,k);} } float a=aA.z*sin(t); p=rx(p-vec3(0.,aA.xy),a)+vec3(0.,aA.xy); n=rx(n,a);} else if(aK.w<2.5){ float a=aA.z*sin(ip.x+aA.w); p=rz(p-vec3(aA.x,aA.y,0.),a)+vec3(aA.x,aA.y,0.); n=rz(n,a);} else { p=rx(p-vec3(0.,aA.xy),-uWh*aA.z)+vec3(0.,aA.xy); n=rx(n,-uWh*aA.z);} } }
`;
const patchV = (s, depth) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VH); s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=position; vec3 nn=normal; vec4 ip=vec4(0.);
#ifdef USE_INSTANCING
ip=iP;
#endif
rig(transformed,nn,ip);` + (depth ? '' : 'vL=aL; vT=uv; vQ=ip.yzw; vFl=0.;')); if (!depth) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `vec3 objectNormal=normal; {vec3 pp=position; vec4 i0=vec4(0.);
#ifdef USE_INSTANCING
i0=iP;
#endif
rig(pp,objectNormal,i0);}`); };
const BUMP = `vec3 bumpN(vec3 N,vec3 p,vec2 uv,vec2 m){ vec3 a=dFdx(p),b=dFdy(p); vec2 c=dFdx(uv),d=dFdy(uv); vec3 q=cross(b,N),r=cross(N,a); vec3 T=q*c.x+r*d.x,B=q*c.y+r*d.y; float i=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12)); return normalize(T*i*m.x+B*i*m.y+N); }`;
export function uber(o = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: 0, side: o.side || THREE.FrontSide });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); patchV(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vL; varying vec3 vQ; varying vec2 vT; uniform mediump sampler2DArray tA,tN; uniform vec3 uAv[11]; ${BUMP}`)
    .replace('#include <color_fragment>', `int ly=int(vL.x+.5); vec3 tx=vec3(1.),nm=vec3(.5); if(ly<20){ vec3 q=vec3(vT*vL.y,float(ly)); tx=texture(tA,q).rgb/uAv[ly]; nm=texture(tN,q).rgb; } vec3 base=vColor.rgb*mix(vec3(1.),tx,.9); if(vL.w>.5){ vec3 ru=texture(tA,vec3(vT*.11+.3,10.)).rgb; float k=smoothstep(.04,.2,ru.r-ru.b*.75)*smoothstep(.2,.85,texture(tN,vec3(vT*.045,3.)).b+.25); base=mix(base,ru*vec3(.8,.62,.5),k*.62*(1.-step(.01,vL.z))); } diffuseColor.rgb=base*(1.-vQ.z*.75);`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vL.w>.5?.38+(1.-nm.b)*.55:.86,.05,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vL.w>.5?.45:0.;')
    .replace('#include <normal_fragment_maps>', 'if(ly<20) normal=bumpN(normal,-vViewPosition,vT,(nm.xy*2.-1.)*.75);')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vColor.rgb*vL.z*(1.+vQ.y)+vec3(1.,.42,.22)*vQ.x*.045;'); };
  m.customProgramCacheKey = () => 'uber'; return m;
}
export function depthMat() { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.onBeforeCompile = s => { Object.assign(s.uniforms, U); patchV(s, 1); }; m.customProgramCacheKey = () => 'uberd'; return m; }
export function groundMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 }); m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vT; uniform mediump sampler2DArray tA,tN; uniform vec3 uAv[11],uG1,uG2; uniform vec4 uGL; uniform float uLava,uT; ${BUMP}`)
    .replace('#include <color_fragment>', `vec3 w=vColor.rgb; vec2 q1=vT*.13,q2=vT*.031+.37; float far=smoothstep(30.,140.,length(vViewPosition)); vec3 n1=texture(tN,vec3(q1,uGL.x)).rgb,n2=texture(tN,vec3(vT*.085,uGL.y)).rgb,n3=texture(tN,vec3(vT*.3,2.)).rgb; vec3 a=mix(texture(tA,vec3(q1,uGL.x)).rgb,texture(tA,vec3(q2,uGL.x)).rgb,.35+far*.5)/uAv[int(uGL.x)]*uG1, b=mix(texture(tA,vec3(vT*.085,uGL.y)).rgb,texture(tA,vec3(vT*.02,uGL.y)).rgb,.3+far*.5)/uAv[int(uGL.y)]*uG2, c=texture(tA,vec3(vT*.3,2.)).rgb*.95; float hb=clamp((w.r*1.6-.3+(n2.b-n1.b)*.8)*2.,0.,1.); vec3 g=mix(a,b,hb); vec3 nm=mix(n1,n2,hb); float hc=clamp(w.g*2.2-.6+(n3.b-.5)*.9,0.,1.); g=mix(g,c,hc); nm=mix(nm,n3,hc); float mac=texture(tN,vec3(vT*.0065,3.)).b; g*=.72+mac*.6; diffuseColor.rgb=g*w.b; float lv=0.; if(uLava>0.){ vec2 lq=vT*.022; float cr=texture(tN,vec3(lq,3.)).b+texture(tN,vec3(lq*3.1+.2,3.)).b*.45; lv=smoothstep(.52,.38,cr)*(1.-w.g)*uLava*smoothstep(.62,.4,w.r); }`)
    .replace('#include <normal_fragment_maps>', 'normal=bumpN(normal,-vViewPosition,vT,(nm.xy*2.-1.)*1.05*(1.-far*.6));').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=mix(vec3(1.,.13,.01),vec3(1.,.55,.12),lv*lv)*lv*(.85+.25*sin(uT*1.3+vT.x*.2)); diffuseColor.rgb*=1.-lv*.8;'); }; m.customProgramCacheKey = () => 'ground'; return m;
}
export const LOOK = [
  { sky: 0x5d7690, hor: 0xc9a67c, fog: .0036, sun: 0xffcf96, si: 3.5, el: .42, az: 2.3, amb: 0x9db0c4, gnd: 0x7a5f42, ai: 1.15, g1: 0xa3835c, g2: 0x7d6450, gl: [4, 3], cl: .55, ex: 1.0 },
  { sky: 0x6f7b80, hor: 0x9aa19c, fog: .0062, sun: 0xe9ecdf, si: 1.9, el: .7, az: 1.1, amb: 0xaab8bd, gnd: 0x4b4c48, ai: 2.1, g1: 0x6b675e, g2: 0x4a4d4e, gl: [0, 7], cl: .95, ex: 1.25 },
  { sky: 0x150f1c, hor: 0x7a2c18, fog: .0052, sun: 0xffc09a, si: 1.7, el: .5, az: -2.4, amb: 0x8088ac, gnd: 0x5a3020, ai: 2.2, g1: 0x3b3433, g2: 0x2e2827, gl: [0, 3], cl: .8, ex: 1.15, lava: 1 },
];
export class Gfx {
  constructor(cv, q) {
    this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: q !== 'low', powerPreference: 'high-performance' }); this.r.toneMapping = THREE.ACESFilmicToneMapping; this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(62, 1, .3, 1600); this.scene.add(this.cam); this.k = 1; this.slow = 0;
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.scene.add(this.sun, this.sun.target); this.hemi = new THREE.HemisphereLight(0xffffff, 0x555555, 1); this.scene.add(this.hemi); this.spot = new THREE.SpotLight(0xffe2b0, 0, 170, .42, .7, 1.1); this.scene.add(this.spot, this.spot.target); this.pt = new THREE.PointLight(0xffa850, 0, 46, 1.6); this.scene.add(this.pt);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1300, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, s: { value: new THREE.Color() }, d: { value: new THREE.Vector3() }, cl: { value: .5 }, st: { value: 0 }, t: U.uT }, vertexShader: 'varying vec3 v; void main(){ v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w*.99999; }', fragmentShader: `varying vec3 v; uniform vec3 a,b,s,d; uniform float cl,st,t; float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f*=f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} float fb(vec2 p){float r=0.,k=.5;for(int i=0;i<5;i++){r+=n(p)*k;p=p*2.03+7.;k*=.5;}return r;}
      void main(){ vec3 q=normalize(v); float y=max(q.y,0.); vec3 c=mix(b,a,pow(smoothstep(0.,.62,y),.6)); float m=max(dot(q,d),0.); vec2 u=q.xz/(y+.13)*1.1+t*.004; float f=fb(u+fb(u*.7)*.6), k=smoothstep(.72-cl*.4,1.02-cl*.35,f)*smoothstep(0.,.16,q.y); vec3 cc=mix(b*1.12,a*.62,smoothstep(.45,.95,fb(u*1.4+3.)))+s*pow(m,6.)*.35; c=mix(c,cc,k*.9); c+=s*(pow(m,900.)*9.*(1.-k)+pow(m,28.)*.35+pow(m,5.)*.16); if(st>0.){ vec2 g=floor(q.xz/(y+.3)*150.); c+=step(.9965,h(g))*(1.-k)*st*smoothstep(.1,.5,y)*.8; } gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); this.sky.frustumCulled = false; this.sky.renderOrder = -5; this.scene.add(this.sky); this.setQ(q);
  }
  setQ(q) { this.qn = q; const Q = this.q = QS[q]; this.r.shadowMap.enabled = !!Q.sh; this.r.shadowMap.type = THREE.PCFShadowMap; this.sun.castShadow = !!Q.sh; if (Q.sh) { const s = this.sun.shadow; s.mapSize.set(Q.sh, Q.sh); if (s.map) { s.map.dispose(); s.map = null; } const c = s.camera; c.left = c.bottom = -62; c.right = c.top = 62; c.near = 10; c.far = 330; s.bias = -.0004; s.normalBias = .06; c.updateProjectionMatrix(); } this.comp = null; if (Q.bloom) { const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Q.sm }); this.comp = new EffectComposer(this.r, t); this.comp.addPass(new RenderPass(this.scene, this.cam)); this.bl = new UnrealBloomPass(new THREE.Vector2(4, 4), .26, .5, 1.15); this.comp.addPass(this.bl); this.comp.addPass(new OutputPass()); } this.dirty = true; }
  look(i) { const L = this.L = LOOK[i], u = this.sky.material.uniforms; u.a.value.setHex(L.sky); u.b.value.setHex(L.hor); u.s.value.setHex(L.sun); u.cl.value = L.cl; u.st.value = i === 2 ? 1 : 0; const d = u.d.value.set(Math.sin(L.az) * Math.cos(L.el), Math.sin(L.el), -Math.cos(L.az) * Math.cos(L.el)); this.dir = d; this.sun.color.setHex(L.sun); this.sun.intensity = L.si; this.hemi.color.setHex(L.amb); this.hemi.groundColor.setHex(L.gnd); this.hemi.intensity = L.ai; this.scene.fog = new THREE.FogExp2(new THREE.Color(L.hor).lerp(new THREE.Color(L.sky), .18), L.fog); this.r.toneMappingExposure = L.ex; U.uG1.value.setHex(L.g1); U.uG2.value.setHex(L.g2); U.uGL.value.set(L.gl[0], L.gl[1], 2, 0); U.uLava.value = L.lava || 0; this.spot.intensity = i === 2 ? 900 : i ? 380 : 0;
    if (this.env) this.env.dispose(); const P = new THREE.PMREMGenerator(this.r), sc = new THREE.Scene(), m = this.sky.clone(); m.scale.setScalar(.05); sc.add(m); const tm = this.r.toneMapping; this.r.toneMapping = THREE.NoToneMapping; this.env = P.fromScene(sc, 0, .1, 200); this.r.toneMapping = tm; P.dispose(); this.scene.environment = this.env.texture; this.scene.environmentIntensity = .55; }
  fit() { const w = innerWidth, h = innerHeight, p = Math.min(devicePixelRatio || 1, this.q.px) * this.k; this.r.setPixelRatio(p); this.r.setSize(w, h, false); if (this.comp) { this.comp.setPixelRatio(p); this.comp.setSize(w, h); this.bl.setSize(w * p / 2, h * p / 2); } this.cam.aspect = w / h; this.dirty = false; }
  adapt(dt) { this.slow = this.slow * .97 + dt * .03; this.ad = (this.ad || 0) + dt; if (this.ad < 3) return; if (this.slow > 1 / 42 && this.k > .5) { this.k = Math.max(.5, this.k - .12); this.ad = 0; this.dirty = true; } else if (this.slow < 1 / 57 && this.k < 1 && this.ad > 15) { this.k = Math.min(1, this.k + .06); this.ad = 0; this.dirty = true; } }
  draw(f) { if (this.dirty) this.fit(); this.sky.position.copy(this.cam.position); const S = this.sun, q = 62 * 2 / (this.q.sh || 1024) * 4; S.target.position.set(Math.round(f.x / q) * q, 0, Math.round(f.z / q) * q); S.position.copy(S.target.position).addScaledVector(this.dir, 160); if (this.comp) this.comp.render(); else this.r.render(this.scene, this.cam); }
}
