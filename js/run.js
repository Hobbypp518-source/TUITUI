// A whole journey: the line map, the depot shop and what is kept between runs.
import { R, rnd, pick, clamp } from './util.js';
import { CARS, LANDS, STOPS, PERKS, META, NAMES, EVENTS, DIFF, upCost, MAXLV } from './data.js';
import { newCar, carMax } from './sim.js';
const KEY = 'rotfai-hum-kro-1';
export const store = { gear: 0, meta: {}, best: 0, wins: 0, runs: 0, set: { vol: .8, mus: .6, sens: 1, auto: null, q: 'auto', inv: false, shake: true }, run: null, seen: 0 };
export function load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d) { Object.assign(store, d, { set: { ...store.set, ...d.set } }); } } catch (e) { } }
export function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { } }

const COLS = 3;
function lineMap(land) {
  const names = LANDS[land].st.slice().sort(() => R() - .5), cols = []; let need = ['town', 'depot', 'event', 'horde', 'bandit', 'fight'];
  for (let c = 0; c < COLS; c++) { const n = c === 0 ? 2 : 3, kinds = []; for (let i = 0; i < n; i++) { const pool = need.filter(k => !kinds.includes(k) && !(c === 0 && land === 0 && (k === 'horde' || k === 'bandit'))); const k = pick(pool.length ? pool : ['fight']); kinds.push(k); if (k !== 'fight') need = need.filter(q => q !== k); } if (need.length < 3) need = ['town', 'depot', 'event', 'horde', 'bandit', 'fight']; cols.push(kinds.map(k => ({ k, nm: names.pop() || 'สถานีไร้ชื่อ' }))); }
  cols.push([{ k: 'boss', nm: LANDS[land].st[8 - 0] ? 'รังบอส' : '' }]); return cols;
}
export function newRun(diff) {
  const m = store.meta, run = { diff, land: 0, col: 0, done: 0, kills: 0, scrap: 60 + 40 * (m.cash || 0), crew: [], cars: [newCar('eng'), newCar('mg'), newCar('can')], perks: {}, meta: { ...m }, map: lineMap(0), path: [], shop: null, bonus: 1, slots: 5 + (m.slot || 0), t: 0, stage: 'depot' };
  for (let i = 0; i < 2 + (m.crew || 0); i++) hire(run); stock(run); store.run = run; store.runs++; save(); return run;
}
export const beds = run => 4 + 3 * run.cars.filter(c => c.t === 'cre' && c.hp > 0).length + (run.meta.crew || 0);
export function hire(run) { if (run.crew.length >= beds(run)) return null; const free = NAMES.filter(n => !run.crew.includes(n)), n = free.length ? pick(free) : 'คนที่ ' + (run.crew.length + 1); run.crew.push(n); return n; }
export function stock(run, kind) { const L = Object.keys(CARS).filter(k => k !== 'eng' && (!CARS[k].lock || run.meta[k])), out = []; while (out.length < 4) { const k = pick(L); if (!out.some(o => o.t === k)) out.push({ t: k, l: run.done > 3 && R() < .1 + run.done * .035 ? 2 : 1 }); } run.shop = { cars: out, off: kind === 'depot' ? .75 : 1, roll: 0 }; }
export const price = (run, o) => Math.round(CARS[o.t].cost * (o.l > 1 ? 1.7 : 1) * run.shop.off * (1 + run.land * .12) / 5) * 5;
export const sellFor = c => Math.round((CARS[c.t].cost || 0) * .5 * (1 + (c.l - 1) * .6) * (.4 + .6 * c.hp) / 5) * 5;
export const upFor = (run, c) => c.l >= MAXLV ? 0 : Math.round(upCost(c.t, c.l) * run.shop.off / 5) * 5;
export const fixFor = (run, c) => c.hp >= .995 ? 0 : Math.max(1, Math.ceil((1 - c.hp) * carMax(run, c) * .085 * run.shop.off) + (c.hp <= 0 ? 10 : 0));
export function perkOffer(run) { const cap = { plow: 1, burn: 1 }, L = PERKS.filter(p => (run.perks[p.id] || 0) < (cap[p.id] || 4)), o = []; while (o.length < 3) { const p = pick(L); if (!o.includes(p)) o.push(p); } return o; }
export const takePerk = (run, id) => { run.perks[id] = (run.perks[id] || 0) + 1; };
/** what an event choice does; returns the line to show */
export function apply(run, f) {
  if (f.risk !== undefined) { const ok = R() < f.risk; return (ok ? 'สำเร็จ ' : 'พลาด ') + apply(run, ok ? f.win : f.lose); } const T = [];
  if (f.scrap) { run.scrap += f.scrap; T.push((f.scrap > 0 ? 'ได้เศษเหล็ก ' : 'จ่ายเศษเหล็ก ') + Math.abs(f.scrap)); } if (f.crew) { let n = []; for (let i = 0; i < f.crew; i++) { const h = hire(run); if (h) n.push(h); } T.push(n.length ? n.join(' กับ ') + ' ขึ้นขบวน' : 'แต่ที่นอนเต็ม ไม่มีใครขึ้นได้'); }
  if (f.hurt) { for (const c of run.cars) if (c.hp > 0) c.hp = Math.max(.12, c.hp - f.hurt / carMax(run, c) * .7); T.push('ขบวนเสียหาย'); } if (f.heal) { for (const c of run.cars) if (c.hp > 0) c.hp = Math.min(1, c.hp + f.heal); T.push('ซ่อมขบวนให้ ' + f.heal * 100 + '%'); } if (f.perk) { run.bonus++; T.push('ได้ของปรับแต่ง 1 ชิ้น'); } return T.join(' ') || 'ขบวนออกเดินทางต่อ';
}
/** after a leg is won */
export function advance(run, leg, node) {
  const got = leg.finish(), loot = Math.round(STOPS[node.k].loot * leg.k.scrap * (1 + run.land * .25)); run.scrap += got + loot; run.path.push(node.i | 0); run.done++; run.col++; run.bonus++; if (node.k === 'depot') for (const c of run.cars) c.hp = Math.min(1, Math.max(c.hp, 0) + .5); else run.cars[0].hp = Math.min(1, run.cars[0].hp + .06);
  let won = false; if (node.k === 'boss') { run.bonus++; run.land++; run.col = 0; run.path = []; run.slots++; for (const c of run.cars) c.hp = Math.min(1, c.hp + .35); if (run.land >= LANDS.length) won = true; else run.map = lineMap(run.land); } if (!won) stock(run, node.k); return { got, loot, won };
}
export function endRun(run, won) { const g = Math.round((run.done * 2.6 + run.land * 7 + run.kills / 45 + (won ? 25 : 0)) * DIFF[run.diff].gear); store.gear += g; store.best = Math.max(store.best, run.done); if (won) store.wins++; store.run = null; save(); return g; }
