// Builds one mesh out of many shapes. f is forward (three's -z). Every vertex carries colour, surface layer, glow and joint.
import * as THREE from 'three';
const V = (x, y, f) => new THREE.Vector3(x, y, -f), C = new THREE.Color();
export const M = { dirt: 0, grass: 1, gravel: 2, rock: 3, sand: 4, paint: 5, road: 7, conc: 8, plate: 9, rust: 10, none: 20 };
function chamfer(w, h, l, b) {
  const H = [w / 2, h / 2, l / 2], P = [], N = [], T = [], v = (s, a) => s.map((q, i) => q * (i === a ? H[i] : H[i] - b)); const tri = (a, b2, c, e) => { const u = b2.map((q, i) => q - a[i]), w2 = c.map((q, i) => q - a[i]); let n = [u[1] * w2[2] - u[2] * w2[1], u[2] * w2[0] - u[0] * w2[2], u[0] * w2[1] - u[1] * w2[0]]; const L = Math.hypot(...n) || 1; n = n.map(q => q / L); const m = a.map((q, i) => q + b2[i] + c[i]); if (n[0] * m[0] / H[0] + n[1] * m[1] / H[1] + n[2] * m[2] / H[2] < 0) { [b2, c] = [c, b2]; n = n.map(q => -q); } P.push(...a, ...b2, ...c); N.push(...n, ...n, ...n); T.push(e, e, e); }, quad = (a, b2, c, d, e) => { tri(a, b2, c, e); tri(a, c, d, e); };
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const q = (i, j) => { const r = [0, 0, 0]; r[a] = s; r[(a + 1) % 3] = i; r[(a + 2) % 3] = j; return v(r, a); }; quad(q(-1, -1), q(1, -1), q(1, 1), q(-1, 1), 0); if (b) for (const t of [-1, 1]) { const z = (a + 1) % 3, o = (a + 2) % 3, e = (k, ax) => { const r = [0, 0, 0]; r[a] = s; r[z] = t; r[o] = k; return v(r, ax); }; quad(e(-1, a), e(1, a), e(1, z), e(-1, z), 1); } }
  if (b) for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) tri(v([i, j, k], 0), v([i, j, k], 1), v([i, j, k], 2), 1); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.edge = T; return g;
}
export class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.l = []; this.a = []; this.k = []; this.u = []; this.j = [[0, 0, 0, 0], [0, 0, 0, 0]]; }
  /** joint for what follows: leg(hipY,hipF,swing,phase,kneeY,kneeF,bend), wing(x,y,amp,phase), wheel(y,f) or none */
  leg(y, f, a, ph, ky = -99, kf = 0, kb = 0) { this.j = [[y, -f, a, ph], [ky, -kf, kb, 1]]; return this; } wing(x, y, a, ph) { this.j = [[x, y, a, ph], [0, 0, 0, 2]]; return this; } wheel(y, f, r) { this.j = [[y, -f, 1 / r, 0], [0, 0, 0, 3]]; return this; } still() { this.j = [[0, 0, 0, 0], [0, 0, 0, 0]]; return this; }
  add(g, m, { c = 0x888888, L = M.paint, s = .35, glow = 0, metal, fade = 0, wob = 0 } = {}) {
    const metalV = metal ?? (L === M.plate || L === M.paint ? 1 : 0); const e = g.edge; const q = g.index ? g.toNonIndexed() : g, P = q.attributes.position, N = q.attributes.normal, v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m); C.setHex(c);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (wob) { const w = 1 + (Math.sin(v.x * 9.1 + v.y * 7.3) * Math.sin(v.z * 8.7 + v.y * 5.1)) * wob; v.multiplyScalar(w); } v.applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z); let b = e && e[i] && metalV ? 1.55 : 1; if (fade) b *= Math.min(1, Math.max(.35, .45 + v.y / fade)); this.c.push(C.r * b, C.g * b, C.b * b); this.l.push(L, s, glow, metalV); const X = Math.abs(n.x), Y = Math.abs(n.y), Z = Math.abs(n.z); this.u.push(...(X > Y && X > Z ? [v.z, v.y] : Y > Z ? [v.x, v.z] : [v.x, v.y])); this.a.push(...this.j[0]); this.k.push(...this.j[1]); } return this;
  }
  mat(x, y, f, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) { return new THREE.Matrix4().compose(V(x, y, f), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz)); }
  box(x, y, f, w, h, l, o = {}) { return this.add(chamfer(w, h, l, o.b ?? Math.min(.06, w * .2, h * .2, l * .2)), this.mat(x, y, f, o.rx, o.ry, o.rz), o); }
  sph(x, y, f, a, b = a, c = a, o = {}) { return this.add(new THREE.SphereGeometry(1, o.n || 12, o.m || 8), this.mat(x, y, f, o.rx, o.ry, o.rz, a, b, c), { L: M.rock, wob: .05, ...o }); }
  ico(x, y, f, a, b = a, c = a, o = {}) { return this.add(new THREE.IcosahedronGeometry(1, o.n ?? 1), this.mat(x, y, f, o.rx, o.ry, o.rz, a, b, c), { L: M.rock, ...o }); }
  /** tapered tube between two points */
  rod(a, b, r0, r1 = r0, o = {}) { const p = V(...a), q = V(...b), d = q.clone().sub(p), l = d.length(); return this.add(new THREE.CylinderGeometry(r1, r0, l, o.n || 8, 1, !!o.open), new THREE.Matrix4().compose(p.add(q).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)), o); }
  lathe(x, y, f, P, o = {}) { return this.add(new THREE.LatheGeometry(P.map(p => new THREE.Vector2(...p)), o.n || 12), this.mat(x, y, f), o); }
  both(fn) { fn(1); fn(-1); return this; }
  done() { const g = new THREE.BufferGeometry(), s = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); s('position', this.p, 3); s('normal', this.n, 3); s('color', this.c, 3); s('uv', this.u, 2); s('aL', this.l, 4); s('aA', this.a, 4); s('aK', this.k, 4); g.computeBoundingSphere(); return g; }
}
