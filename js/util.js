// Shared maths, the shape of the track and of the ground. No three.js here, so the rules also run in Node.
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2, R = Math.random;
export const rnd = (a, b) => a + R() * (b - a), pick = a => a[R() * a.length | 0], hyp = Math.hypot;
export const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
export const ang = a => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
const h2 = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
export const hash = h2;
export function noise(x, y) { const a = Math.floor(x), b = Math.floor(y); let u = x - a, v = y - b; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); return lerp(lerp(h2(a, b), h2(a + 1, b), u), lerp(h2(a, b + 1), h2(a + 1, b + 1), u), v); }
/** sideways position of the rails at distance s, and its slope */
export const cx = s => 74 * Math.sin(s / 340) + 11 * Math.sin(s / 125 + 1);
export const cxd = s => 74 / 340 * Math.cos(s / 340) + 11 / 125 * Math.cos(s / 125 + 1);
export const land = { hill: 14 };
/** ground height; d is the sideways distance from the rails */
export function ground(s, d) {
  const a = Math.abs(d), far = smooth(10, 95, a), H = land.hill;
  return -.95 * smooth(2.6, 6, a) + far * ((noise(s / 62, d / 48 + 40) - .32) * H + (noise(s / 17, d / 15) - .5) * H * .16) + smooth(90, 190, a) * H * (1.1 + noise(s / 110 + 9, d / 90) * 2.2);
}
