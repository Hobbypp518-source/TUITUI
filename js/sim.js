// The rules of one stretch of track. No drawing here: it reports what happened through `out` events, so it also runs in Node.
import { clamp, lerp, rnd, pick, hyp, R, cx, cxd, ground, smooth, TAU } from './util.js';
import { CARS, CARLEN, FOES, LANDS, STOPS, DIFF, lvDmg, lvHp } from './data.js';

export const newCar = (t, l = 1) => ({ t, l, hp: 1 });     // hp is a share of the maximum
export const carMax = (run, c) => CARS[c.t].hp * lvHp(c.l) * (1 + .2 * (run.perks.hp || 0)) * (1 + .08 * (run.meta.hull || 0));
export const SEATS = 8;
let ids = 1;

export class Leg {
  constructor(run, node) {
    this.run = run; this.node = node; this.K = STOPS[node.k]; this.L = LANDS[run.land]; this.D = DIFF[run.diff]; this.n = run.done;
    this.s = 0; this.v = 6; this.vt = 21; this.len = node.k === 'boss' ? 1e9 : { depot: 1250, town: 1350 }[node.k] || 1650; this.t = 0; this.mode = 'run'; this.over = '';
    this.hpK = (1 + .17 * this.n + .022 * this.n ** 2) * this.D.hp; this.dmK = 1.1 * (1 + .1 * this.n) * this.D.dmg;
    this.cars = run.cars.map((c, i) => { const max = carMax(run, c); return { c, i, t: c.t, l: c.l, d: CARS[c.t], max, hp: c.hp * max, dead: c.hp <= 0, cd: rnd(0, .5), heat: 0, hot: 0, yaw: 0, pit: 0, rec: 0, fire: 0, q: 0, hit: 0 }; });
    this.me = Math.max(1, this.cars.findIndex(c => c.d.gun && !c.dead)); if (!this.cars[this.me]?.d.gun) this.me = -1;
    this.E = []; this.B = []; this.P = []; this.runners = []; this.spots = []; this.aim = { x: 0, y: 2, s: 60 }; this.trig = false; this.assist = null;
    const P = run.perks; this.k = { dmg: (1 + .15 * (P.dmg || 0)) * (1 + .07 * (run.meta.gun || 0)), rof: 1 + .12 * (P.rof || 0), auto: .62 * (1 + .3 * (P.auto || 0)) * (1 + .25 * this.has('cre')), spl: 1 + .25 * (P.spl || 0), crit: .12 * (P.crit || 0), cd: .78 ** (P.cd || 0), big: 1 + .3 * (P.big || 0), cool: .65 ** (P.cool || 0), scrap: (1 + .2 * (P.scrap || 0)) * (1 + .25 * this.has('car')) };
    this.sk = { boost: 0, steam: 0, ult: .25 }; this.boostT = 0; this.ultT = 0; this.shake = 0; this.got = 0; this.kills = 0;
    const sh = this.sum('shi'); this.shMax = sh ? 90 + 70 * sh : 0; this.sh = this.shMax; this.shT = 0;
    this.wave = 5; this.wn = 0; this.wallS = rnd(420, 620); this.crateS = rnd(120, 240); this.boss = null; this.bossT = 0; this.out = []; this.repK = this.sum('rep');
  }
  has(t) { return this.cars.filter(c => c.t === t && !c.dead).length; }
  sum(t) { return this.cars.reduce((a, c) => a + (c.t === t && !c.dead ? c.l : 0), 0); }
  ev(e, o = {}) { o.e = e; this.out.push(o); }
  carS(i) { return this.s - 5 - i * CARLEN; }
  get tail() { return this.carS(this.cars.length - 1) - 6; }
  get crewGuns() { return Math.min(this.run.crew.length - this.runners.length, this.cars.length); }
  progress() { return clamp(this.s / this.len, 0, 1); }

  step(dt) {
    if (this.over) { this.v = lerp(this.v, this.over === 'lose' ? 0 : this.v, dt * .8); this.s += this.v * dt; this.bullets(dt); return; }
    this.t += dt; this.boostT = Math.max(0, this.boostT - dt); this.ultT = Math.max(0, this.ultT - dt); this.shake *= Math.exp(-dt * 5);
    this.sk.boost = Math.max(0, this.sk.boost - dt / (24 * this.k.cd)); this.sk.steam = Math.max(0, this.sk.steam - dt / (19 * this.k.cd)); this.sk.ult = Math.min(1, this.sk.ult + dt / 170);
    let want = this.mode === 'stop' ? 0 : this.boostT > 0 ? 34 : this.vt; const left = this.len - this.s; if (this.mode === 'run' && left < 130) want = Math.min(want, Math.max(3, left * .19));
    this.v += clamp(want - this.v, -9 * dt, (this.boostT > 0 ? 14 : 4) * dt); this.s += this.v * dt;
    if (this.mode === 'run' && this.s >= this.len - 1) this.arrive();
    if (this.mode === 'stop') this.station(dt); else this.director(dt);
    this.guns(dt); this.bullets(dt); this.foes(dt); this.pots(dt); this.mend(dt);
    if (this.cars[0].hp <= 0 && !this.over) { this.over = 'lose'; this.ev('lose'); }
  }

  /* ---------- who comes, and when ---------- */
  add(k, o) { const F = FOES[k], e = { id: ids++, k, F, hp: F.hp * (F.shot ? 1 : this.hpK), s: 0, x: 0, y: 0, vs: 0, vx: 0, vy: 0, ph: R() * TAU, t: 0, st: 'go', side: R() < .5 ? -1 : 1, car: R() * this.cars.length | 0, cd: rnd(1, 3), flash: 0, burn: 0, stun: 0, yaw: 0, sc: 1, r: F.r, ...o }; if (o && o.elite) { e.hp *= 2.8; e.sc = 1.45; e.r *= 1.45; } if (F.boss) e.hp = F.hp * [1.15, 2.1, 2.6][this.run.land] * this.D.hp; e.max = e.hp; this.E.push(e); return e; }
  spawn(k) {
    const back = R() < .42, side = R() < .5 ? -1 : 1, s = back ? this.tail - rnd(60, 100) : this.s + rnd(120, 190), d = side * (back ? rnd(8, 40) : rnd(26, 70)); const elite = this.n > 1 && R() < .05 + this.n * .006 && !FOES[k].fly;
    const e = this.add(k, { s, x: cx(s) + d, side, elite }); e.vs = back ? this.v + 6 : 0; e.y = FOES[k].fly ? rnd(14, 26) : ground(s, d);
  }
  director(dt) {
    const bossy = this.node.k === 'boss'; if (bossy && !this.boss && this.t > 7) this.callBoss(); if (this.boss) this.bossT += dt;
    if (this.mode === 'run' && this.len - this.s > 170 || bossy) {
      this.wave -= dt * (this.E.filter(e => !e.F.shot && e.k !== 'wall' && !e.F.boss).length < 3 ? 2.2 : 1);
      if (this.wave <= 0 && this.E.length < 55) {
        this.wn++; const big = this.wn % 4 === 0; this.wave = big ? 13 : rnd(7, 10); let b = (.78 + Math.min(4, this.n) * .055) * (10 + this.n * 2.6 + this.wn * .8) * this.K.amt * this.D.amt * (big ? 1.6 : 1); if (big && !bossy) this.ev('wave');
        const mix = this.node.k === 'bandit' ? { buggy: 5, truck: 1 + this.n * .1, hound: 2, bat: 1 } : { ...this.L.mix, buggy: this.n > 1 ? .6 : 0 }; if (this.n < 1) { mix.brute = 0; mix.spit = .5; }
        for (let g = 0; b > .5 && g < 60; g++) { let t = 0; for (const k in mix) t += mix[k]; t *= R(); let k; for (k in mix) if ((t -= mix[k]) <= 0) break; if (FOES[k].c > b + 1.5) { b -= .4; continue; } this.spawn(k); b -= FOES[k].c; }
      }
    }
    if (this.s > this.wallS - 230 && !bossy && this.len - this.wallS > 200) { const e = this.add('wall', { s: this.wallS, x: cx(this.wallS), y: 0 }); e.hp = e.max = 330 * (1 + .1 * this.n); this.wallS += rnd(520, 820) - this.n * 12; this.ev('wall'); }
    if (this.s > this.crateS - 230) { const s = this.crateS, sd = R() < .5 ? -1 : 1, d = sd * rnd(9, 20), red = R() < .5; this.P.push({ id: ids++, red, s, x: cx(s) + d, y: ground(s, d), hp: 1 }); this.crateS += rnd(70, 190); }
    this.P = this.P.filter(p => p.hp > 0 && p.s > this.tail - 60);
  }
  callBoss() { const k = this.L.boss, F = FOES[k], e = this.boss = this.add(k, { s: this.s - 60, side: 1 }); e.x = cx(e.s) + 60; e.st = 'come'; e.cd = 5; e.hurt = 0; if (F.n) { e.tr = []; e.rs = 0; e.rx = 90; e.y = -8; e.segs = Array.from({ length: F.n }, (_, i) => ({ s: e.s - i * F.gap, x: cx(e.s) + 90, y: -8 })); } this.ev('boss', { b: e }); }

  /* ---------- the station: crew run out for loot ---------- */
  arrive() {
    this.s = this.len - 1; if (this.node.k !== 'town') { this.over = 'win'; this.ev('win'); return; }
    this.mode = 'stop'; this.v = 0; this.stT = 0; this.gh = 2; this.E = this.E.filter(e => e.st === 'cling' || e.k === 'bat'); const mid = (this.s + this.tail) / 2, half = (this.s - this.tail) / 2 + 12;
    for (let i = 0; i < 9; i++) { const sd = i % 2 ? 1 : -1, s = mid + rnd(-half, half), d = sd * (sd > 0 && Math.abs(s - mid) < 18 ? rnd(27, 40) : rnd(12, 40)), k = i < 3 ? 'man' : i === 3 ? 'perk' : 'box'; this.spots.push({ id: ids++, k, s, x: cx(s) + d, y: ground(s, d), who: 0, gone: false }); } this.ev('stop');
  }
  send(id) {
    const p = this.spots.find(p => p.id === id); if (!p || p.gone || p.who) return ''; if (this.runners.length >= this.run.crew.length) return 'ลูกเรือออกไปหมดแล้ว รอให้กลับก่อน';
    const i = this.nearCar(p.s), s = this.carS(i), sd = Math.sign(p.x - cx(p.s)); const r = { id: ids++, s, x: cx(s) + sd * 2.6, y: 0, hs: s, sd, p, st: 'out', hp: 55, t: 0, ph: 0, yaw: 0, nm: this.run.crew[this.runners.length] }; p.who = r.id; this.runners.push(r); return 'ok';
  }
  nearCar(s) { return clamp(Math.round((this.s - 5 - s) / CARLEN), 0, this.cars.length - 1); }
  depart() { if (this.mode !== 'stop') return; const n = this.runners.length; if (n) { for (const r of this.runners) this.lose1(r, 'ถูกทิ้งไว้'); this.runners = []; } this.over = 'win'; this.ev('win', { left: n }); }
  lose1(r, why) { this.run.crew = this.run.crew.filter(c => c !== r.nm); this.ev('dead', { nm: r.nm, why }); }
  station(dt) {
    this.stT += dt; this.gh -= dt; if (this.gh <= 0 && this.E.length < 46) { this.gh = Math.max(.35, 2.2 - this.stT * .028) / this.D.amt; const s = rnd(this.tail - 25, this.s + 25), sd = R() < .5 ? -1 : 1, d = sd * rnd(62, 85), k = this.stT > 40 && R() < .05 ? 'brute' : R() < .1 + this.stT * .002 ? 'boom' : 'ghoul'; const e = this.add(k, { s, x: cx(s) + d, side: sd }); e.y = ground(s, d); }
    for (const r of this.runners) {
      const out = r.st === 'out', ts = out ? r.p.s : r.hs, tx = out ? r.p.x : cx(r.hs) + r.sd * 2.4, ds = ts - r.s, dx = tx - r.x, l = hyp(ds, dx); r.t += dt; r.ph += dt * 11;
      if (l < .8) { if (out) { r.g = (r.g || 0) + dt; r.ph = 0; if (r.g > 1.1) { r.st = 'in'; r.p.gone = true; } } else { r.done = 1; const k = r.p.k; if (k === 'box') this.gain(Math.round(rnd(20, 30)), r); else if (k === 'perk') { this.run.bonus = (this.run.bonus || 0) + 1; this.ev('say', { m: 'ได้พิมพ์เขียว เลือกของปรับแต่งเพิ่ม 1 ชิ้น' }); } else this.ev('man'); } }
      else { const v = r.st === 'in' && r.p.k === 'man' ? 7.6 : 9; r.s += ds / l * v * dt; r.x += dx / l * v * dt; r.y = ground(r.s, r.x - cx(r.s)); r.yaw = Math.atan2(dx, ds); }
      if (r.hp <= 0) { r.done = 1; if (!r.p.gone) r.p.who = 0; this.lose1(r, 'ไม่รอด'); this.ev('blood', { s: r.s, x: r.x, y: r.y + 1 }); }
    } this.runners = this.runners.filter(r => !r.done);
  }
  gain(n, at) { n = Math.round(n * this.k.scrap * 10) / 10; this.got += n; this.ev('scrap', { n, at }); }

  /* ---------- the player's side: guns ---------- */
  muzzle(c) { const s = this.carS(c.i); return { s, x: cx(s), y: 5.1 }; }
  skill(k) {
    if (this.over) return false; if (k === 'boost') { if (this.sk.boost > 0 || this.mode === 'stop') return false; this.sk.boost = 1; this.boostT = 5; for (const e of this.E) if (e.st === 'cling') this.shed(e); }
    else if (k === 'steam') { if (this.sk.steam > 0) return false; this.sk.steam = 1; for (const e of this.E) { if (e.F.shot && this.near(e) < 20) { this.hurt(e, 999, 1); continue; } if (e.F.boss || e.k === 'wall') continue; const d = this.near(e); if (d < 17) { if (e.st === 'cling') this.shed(e); e.stun = 1.8; const q = Math.sign(e.x - cx(e.s)) || e.side; e.vx = q * 17; e.vy = 6; this.hurt(e, 55 * (1 + .12 * this.n), 1); } } this.shake = Math.max(this.shake, .5); }
    else { if (this.sk.ult < 1) return false; this.sk.ult = 0; this.ultT = 8 + 2 * (this.run.perks.ult || 0); for (const c of this.cars) { c.heat = 0; c.hot = 0; } }
    this.ev('skill', { k }); return true;
  }
  shed(e) { e.st = 'go'; e.stun = 1.2; e.vx = e.side * 9; e.vy = 4; e.y = Math.max(e.y, .5); }
  near(e) { const ds = Math.max(0, e.s - this.s, this.tail - e.s); return hyp(ds, e.x - cx(e.s)); }
  spheres(e) {
    if (e.segs) return e.segs.map((g, i) => ({ s: g.s, x: g.x, y: g.y, r: e.r * (i ? 1 : 1.25), k: i === 0 ? (e.k === 'naga' ? 1.7 : 1) : i % 4 === 2 && e.k === 'worm' ? 2.1 : .85, i }));
    if (e.k === 'titan') return [{ s: e.s, x: e.x, y: e.y + 11, r: 3.4, k: e.st === 'wind' ? 2.4 : 1.3, i: 1 }, { s: e.s, x: e.x, y: e.y + 5, r: 3.6, k: .8, i: 0 }, { s: e.s + 1, x: e.x, y: e.y + 16.4, r: 2.1, k: 1.7, i: 2 }];
    return [{ s: e.s, x: e.x, y: e.y + e.F.y * e.sc, r: e.r, k: 1, i: 0 }];
  }
  /** first thing met along a line (inc. boss parts), or everything when `all` */
  ray(o, d, max, fat = 0, all = null) {
    let best = null, bt = max; for (const e of this.E) { if (e.dead) continue; let h = null; for (const p of e.sp || (e.sp = this.spheres(e))) { const a = p.x - o.x, b = p.y - o.y, c = p.s - o.s, t = a * d.x + b * d.y + c * d.s; if (t < 0 || t > max) continue; const q = a * a + b * b + c * c - t * t, r = p.r + fat; if (q < r * r && (!h || p.k > h.p.k || t < h.t - 3)) h = { e, p, t: Math.max(0, t - Math.sqrt(r * r - q) * .8) }; } if (!h) continue; if (all) all.push(h); else if (h.t < bt) { bt = h.t; best = h; } }
    if (!all) for (const q of this.P) { const a = q.x - o.x, b = q.y + .9 - o.y, c = q.s - o.s, t = a * d.x + b * d.y + c * d.s; if (t < 0 || t > bt) continue; if (a * a + b * b + c * c - t * t < (1.5 + fat) ** 2) { bt = t; best = { q, t }; } }
    return best;
  }
  lead(m, e, sp, p) { const q = p || (e.sp || this.spheres(e))[0], T = hyp(q.x - m.x, q.y - m.y, q.s - m.s) / sp, slope = cxd(m.s) * this.v; return { x: q.x + (e.vx + (e.st === 'cling' ? 0 : 0) - 0) * T, y: q.y + (e.F.fly ? e.vy * T : 0), s: q.s + (e.vs - this.v) * T, slope }; }
  speed(c) { return { b: 300, c: 170, r: 70 }[c.d.kind] || 9999; }
  guns(dt) {
    let crew = this.crewGuns; const best = this.E.filter(e => !e.dead && e.st !== 'under'), over = this.ultT > 0;
    for (const c of this.cars) {
      c.rec *= Math.exp(-dt * 9); c.fire = Math.max(0, c.fire - dt); c.hit = Math.max(0, c.hit - dt * 3); if (!c.d.gun || c.dead) continue; const mine = c.i === this.me; c.cd -= dt * this.k.rof * (over ? 2.4 : 1); if (c.d.heat) { if (c.fire <= 0) c.heat = Math.max(0, c.heat - dt * c.d.cool); if (c.hot && c.heat < .25) c.hot = 0; }
      if (!mine && crew <= 0) continue; const m = this.muzzle(c); let tg = null, go = false;
      if (mine) { tg = this.aim; go = this.trig; }
      else { crew--; c.look = (c.look || 0) - dt; if (c.look <= 0 || !c.tg || c.tg.dead || c.tg.gone) { c.look = rnd(.5, .9); let b = null, bs = 1e9; for (const e of best) { const d = hyp(e.x - m.x, e.s - m.s); if (d > c.d.rng) continue; const s = d * (e.st === 'cling' ? .3 : 1) * (e.F.boss ? 1.3 : 1) * (e.F.shot ? .6 : 1) * (e.k === 'wall' ? (c.t === 'can' || c.t === 'rai' ? .35 : 1.6) : 1) * rnd(.8, 1.2); if (s < bs) { bs = s; b = e; } } c.tg = b; }
        if (c.tg) { const e = c.tg; tg = this.lead(m, e, this.speed(c), e.segs && pick(e.sp || this.spheres(e))); go = true; } }
      if (!tg) continue; const dx = tg.x - m.x, dy = tg.y - m.y, ds = tg.s - m.s, l = hyp(dx, dy, ds) || 1; const y = Math.atan2(dx, ds), p = Math.asin(clamp(dy / l, -.7, 1)), dq = Math.atan2(Math.sin(y - c.yaw), Math.cos(y - c.yaw)), tr = (mine ? 14 : 5) * dt; c.yaw += clamp(dq, -tr, tr); c.pit += clamp(p - c.pit, -tr, tr); if (!mine && Math.abs(dq) > .12) continue;
      if (c.q > 0) { c.qT -= dt; if (c.qT <= 0) { c.q--; c.qT = .09; this.shoot(c, m, { x: dx / l, y: dy / l, s: ds / l }, mine); } }
      if (!go || c.hot || c.cd > 0 || c.q > 0) continue; c.cd = 1 / c.d.rof; if (c.d.heat && !over) { c.heat += c.d.heat * this.k.cool * (mine ? 1 : .55); if (c.heat >= 1) { c.hot = 1; if (mine) this.ev('hot'); } } c.fire = .16;
      if (c.d.salvo) { c.q = c.d.salvo; c.qT = 0; continue; } this.shoot(c, m, { x: dx / l, y: dy / l, s: ds / l }, mine);
    }
  }
  shoot(c, m, d, mine) {
    const D = c.d, dm = D.dmg * lvDmg(c.l) * this.k.dmg * (mine ? 1 : this.k.auto); c.rec = 1; const j = D.spr * (mine ? 1 : 2.4); if (j) { d = { x: d.x + rnd(-j, j), y: d.y + rnd(-j, j), s: d.s + rnd(-j, j) }; const l = hyp(d.x, d.y, d.s); d.x /= l; d.y /= l; d.s /= l; }
    const o = { x: m.x + d.x * 3, y: m.y + d.y * 3, s: m.s + d.s * 3 }; this.ev('shot', { c, o, d, mine }); if (mine) this.shake = Math.max(this.shake, { c: .28, x: .4, b: .05 }[D.kind] || .02);
    if (D.kind === 'b' || D.kind === 'c' || D.kind === 'r') { const v = this.speed(c); let tg = null; if (D.kind === 'r') { const L = this.E.filter(e => !e.dead && hyp(e.x - m.x, e.s - m.s) < D.rng).map(e => [((e.x - m.x) * d.x + (e.s - m.s) * d.s) / (hyp(e.x - m.x, e.s - m.s) || 1) - R() * .35, e]).sort((a, b) => b[0] - a[0]); tg = L[0] && L[0][1]; } this.B.push({ k: D.kind, ...o, px: o.x, py: o.y, ps: o.s, vx: d.x * v, vy: d.y * v + (D.kind === 'r' ? 16 : 0), vs: d.s * v + this.v, dm, spl: (D.splash || 0) * this.k.spl, life: D.rng / v * 1.15, tg, mine }); return; }
    if (D.kind === 'f') { for (const e of this.E) { if (e.dead) continue; for (const p of e.sp || (e.sp = this.spheres(e))) { const a = p.x - m.x, b = p.y - m.y, q = p.s - m.s, l = hyp(a, b, q); if (l > D.rng + p.r) continue; if ((a * d.x + b * d.y + q * d.s) / (l || 1) < .9 - p.r / (l + 1) * .5) continue; this.hurt(e, dm * p.k, mine); e.burn = Math.max(e.burn, 2.5); break; } } this.popCone(m, d, D.rng); return; }
    if (D.kind === 't') { const hit = []; let at = { ...o }; const first = mine ? this.ray(m, d, D.rng, 3.2) : null; let e = first?.e || null; if (!e) { let b = 1e9; for (const q of this.E) { if (q.dead) continue; const l = hyp(q.x - m.x, q.s - m.s), c1 = ((q.x - m.x) * d.x + (q.s - m.s) * d.s) / (l || 1); if (l < D.rng && c1 > .85 && l < b) { b = l; e = q; } } } const pts = [o]; for (let i = 0; i < D.chain + c.l - 1 && e; i++) { hit.push(e); const p = (e.sp || this.spheres(e))[e.segs ? R() * e.segs.length | 0 : 0]; at = { x: p.x, y: p.y, s: p.s }; pts.push(at); if (!e.F.boss) e.stun = Math.max(e.stun, .45); this.hurt(e, dm * p.k * .92 ** i, mine); let b = 18, n = null; for (const q of this.E) { if (q.dead || hit.includes(q)) continue; const l = hyp(q.x - at.x, q.y + q.F.y - at.y, q.s - at.s); if (l < b) { b = l; n = q; } } e = n; } if (pts.length < 2) pts.push({ x: o.x + d.x * 30, y: o.y + d.y * 30, s: o.s + d.s * 30 }); this.ev('arc', { pts }); return; }
    // laser and rail go through everything
    const all = [], far = D.rng; this.ray(m, d, far, D.kind === 'x' ? .7 : .45, all); let end = far; const gy = d.y < -.01 ? (m.y + .3) / -d.y : far; end = Math.min(end, gy); for (const h of all) if (h.t < end + 4) { this.hurt(h.e, dm * h.p.k, mine, 0, h.p); this.ev('spark', { x: m.x + d.x * h.t, y: m.y + d.y * h.t, s: m.s + d.s * h.t, big: D.kind === 'x' }); } this.popCone(m, d, far, .995); this.ev('beam', { c, o, d, len: end, x: D.kind === 'x', mine });
  }
  popCone(m, d, rng, k = .93) { for (const q of this.P) { const a = q.x - m.x, b = q.y + 1 - m.y, c = q.s - m.s, l = hyp(a, b, c); if (l < rng && (a * d.x + b * d.y + c * d.s) / l > k) this.pop(q); } }
  pop(q) { if (q.hp <= 0) return; q.hp = 0; if (q.red) this.blast(q.x, q.y + 1, q.s, 11 * this.k.spl, 130 * (1 + .15 * this.n), 1); else { this.gain(Math.round(rnd(5, 9)), q); this.ev('crate', { x: q.x, y: q.y + 1, s: q.s }); } }
  bullets(dt) {
    for (const b of this.B) {
      b.life -= dt; b.px = b.x; b.py = b.y; b.ps = b.s; if (b.k === 'r') { const e = b.tg; if (e && !e.dead) { const p = (e.sp || this.spheres(e))[0], a = p.x - b.x, c = p.y - b.y, f = p.s - b.s, l = hyp(a, c, f) || 1, v = 85, g = Math.min(1, dt * 5.5); b.vx = lerp(b.vx, a / l * v + e.vx, g); b.vy = lerp(b.vy, c / l * v, g); b.vs = lerp(b.vs, f / l * v + e.vs, g); } else if (b.life > .4) b.life = .4; }
      b.x += b.vx * dt; b.y += b.vy * dt; b.s += b.vs * dt; const a = b.x - b.px, c = b.y - b.py, f = b.s - b.ps, l = hyp(a, c, f) || 1e-6, h = this.ray({ x: b.px, y: b.py, s: b.ps }, { x: a / l, y: c / l, s: f / l }, l, b.k === 'b' ? .25 : .5);
      if (h) { b.dead = 1; b.x = b.px + a / l * h.t; b.y = b.py + c / l * h.t; b.s = b.ps + f / l * h.t; if (h.q) this.pop(h.q); if (b.spl) this.blast(b.x, b.y, b.s, b.spl, b.dm, b.mine, h.e, h.p); else if (h.e) { this.hurt(h.e, b.dm * h.p.k, b.mine, 0, h.p); this.ev('spark', { x: b.x, y: b.y, s: b.s }); if (this.run.perks.burn) h.e.burn = Math.max(h.e.burn, 3); } continue; }
      const g = ground(b.s, b.x - cx(b.s)); if (b.y < g) { b.dead = 1; if (b.spl) this.blast(b.x, g + .3, b.s, b.spl, b.dm, b.mine); else if (R() < .5) this.ev('dust', { x: b.x, y: g, s: b.s }); } else if (b.life <= 0) { b.dead = 1; if (b.k === 'r') this.blast(b.x, b.y, b.s, b.spl, b.dm, b.mine); }
    } this.B = this.B.filter(b => !b.dead);
  }
  blast(x, y, s, r, dm, mine, direct, part) {
    this.ev('boom', { x, y, s, r }); for (const e of this.E) { if (e.dead) continue; let best = 0; for (const p of e.sp || (e.sp = this.spheres(e))) { const l = hyp(p.x - x, p.y - y, p.s - s) - p.r; if (l < r) best = Math.max(best, p.k * (1 - .65 * clamp(l / r, 0, 1))); } if (e === direct) best = Math.max(best, part ? part.k : 1); if (best) { this.hurt(e, dm * best, mine); if (this.run.perks.burn) e.burn = Math.max(e.burn, 3); } }
    for (const q of this.P) if (q.hp > 0 && hyp(q.x - x, q.s - s) < r) this.pop(q);
  }
  hurt(e, d, mine, quiet, part) {
    if (e.dead) return; if (e.F.boss || e.max > 500) d *= this.k.big; if (e.down > 0) d *= 1.5; let cr = 0; if (!quiet && this.k.crit && R() < this.k.crit) { d *= 2.5; cr = 1; } e.hp -= d; e.flash = 1; if (e.F.boss) { e.hurt += d * (part && part.k > 1.2 ? 1 : .45); this.sk.ult = Math.min(1, this.sk.ult + d / 26000); } if (!quiet && mine) this.ev('num', { e2: e, d, cr, wk: part && part.k > 1.2, x: part ? part.x : e.x, y: (part ? part.y : e.y + e.F.y) + e.r * .6, s: part ? part.s : e.s });
    if (e.hp > 0) return; e.dead = 1; this.kills++; this.run.kills++; this.sk.ult = Math.min(1, this.sk.ult + (.006 + e.F.c * .0035) * (1 + .4 * (this.run.perks.ult || 0)));
    if (e.F.val) this.gain(e.F.val * (e.elite ? 3 : 1) * rnd(.34, .56), e); this.ev('die', { t: e }); const y = e.y + e.F.y;
    if (e.k === 'boom') this.blast(e.x, y, e.s, 9, 85 * this.hpK, mine); else if (this.run.perks.chain && !e.F.shot && R() < .18 * this.run.perks.chain) this.blast(e.x, y, e.s, 7, 60 * (1 + .1 * this.n), mine);
    if (this.run.perks.leech) { const c = this.cars.filter(c => !c.dead).sort((a, b) => a.hp / a.max - b.hp / b.max)[0]; c.hp = Math.min(c.max, c.hp + 2 * this.run.perks.leech); }
    if (e.F.boss) { this.boss = null; this.ev('bossdie', { b: e }); for (const q of this.E) if (q !== e && !q.dead) { q.hp = 0; q.dead = 1; this.ev('die', { t: q }); } this.len = this.s + 260; this.node = { ...this.node, k: 'bossdone' }; this.wave = 99; this.wallS = 1e9; }
  }

  /* ---------- damage to the train ---------- */
  harm(i, d, at, src) {
    if (this.over) return; d *= this.dmK; this.shT = 4; if (this.sh > 0) { const a = Math.min(this.sh, d); this.sh -= a; d -= a; this.ev('shield', { at }); if (d <= 0) return; }
    let c = this.cars[i]; if (!c || c.dead) c = this.cars[R() < .5 ? 0 : i ? i - 1 : 0]; if (!c || c.dead) c = this.cars[0]; c.hp -= d; c.hit = 1; this.ev('hurt', { i: c.i, d, at }); this.shake = Math.max(this.shake, clamp(d / 60, .02, .9));
    if (c.hp <= 0 && !c.dead) { c.hp = 0; c.dead = 1; this.ev('wreck', { i: c.i, c }); if (c.i === this.me) { const n = this.cars.findIndex(q => q.d.gun && !q.dead); if (n > 0) this.me = n; else this.me = -1; } }
  }
  mend(dt) {
    this.shT -= dt; if (this.shMax && this.shT <= 0) this.sh = Math.min(this.shMax, this.sh + 22 * dt); const guns = this.cars.filter(c => c.d.gun && !c.dead).length, idle = Math.max(0, this.run.crew.length - this.runners.length - Math.max(0, guns - 1)), rep = this.cars.reduce((a, c) => a + (c.t === 'rep' && !c.dead ? c.l : 0), 0), rate = idle * .55 + rep * 1.9; if (!rate) return;
    const L = this.cars.filter(c => !c.dead && c.hp < c.max).sort((a, b) => a.hp / a.max - b.hp / b.max); if (L[0]) L[0].hp = Math.min(L[0].max, L[0].hp + rate * dt); else if (rep) { const w = this.cars.find(c => c.dead && c.i); if (w) { w.fix = (w.fix || 0) + rate * dt; if (w.fix > w.max * .3) { w.dead = 0; w.hp = w.max * .3; w.fix = 0; this.ev('fixed', { i: w.i, c: w }); if (this.me < 0 && w.d.gun) this.me = w.i; } } }
  }

  /* ---------- monsters and robbers ---------- */
  foes(dt) {
    const stop = this.mode === 'stop'; for (const e of this.E) {
      e.sp = null; if (e.dead) continue; e.t += dt; e.flash = Math.max(0, e.flash - dt * 7); if (e.burn > 0) { e.burn -= dt; this.hurt(e, (9 + 2.2 * this.n + (e.F.boss ? 10 : 0)) * dt * 2, 0, 1); if (e.dead) continue; }
      if (e.k === 'wall') { if (e.s < this.s + 3) { const pl = this.run.perks.plow; this.harm(0, (pl ? 8 : 85), e); this.v *= pl ? .85 : .35; e.dead = 1; this.ev('crash', { t: e }); } continue; }
      if (e.F.shot) { this.shell(e, dt); continue; } if (e.F.boss) { this[e.k === 'titan' ? 'titan' : 'snake'](e, dt); continue; }
      const px = e.x, ps = e.s; if (e.stun > 0) { e.stun -= dt; const g = ground(e.s, e.x - cx(e.s)); e.vs *= 1 - dt * 1.5; e.vx *= 1 - dt * 2.5; e.vy -= 22 * dt; e.s += e.vs * dt; e.x += e.vx * dt; e.y += e.vy * dt; if (e.y < g && !e.F.fly) { e.y = g; e.vy = 0; } this.lag(e); continue; }
      if (stop && !e.F.fly) this.walker(e, dt); else this[{ hound: 'hound', ghoul: 'hound', boom: 'hound', bat: 'bat', spit: 'spit', brute: 'brute', buggy: 'rider', truck: 'rider' }[e.k]](e, dt);
      e.vs = (e.s - ps) / dt; e.vx = (e.x - px) / dt; if (e.st !== 'cling') { const w = hyp(e.vs, e.vx); if (w > 1) e.yaw = Math.atan2(e.vx, e.vs); e.ph += dt * clamp(w * .62, 3, 17) / Math.sqrt(e.sc); } this.lag(e);
    } this.E = this.E.filter(e => !e.dead && !e.gone);
  }
  lag(e) { if (e.s < this.tail - 190 || e.s > this.s + 330) e.gone = 1; }
  /** run beside the train toward an offset d and position s, both in the train's frame */
  chase(e, ts, d, dt, k = 1) { const v = e.F.v * k, near = clamp((ts - e.s) * 1.3, -15, v), cur = e.x - cx(e.s); const wait = e.s > this.s + 25 && ts < e.s; const base = wait ? Math.min(this.v, 5) : Math.min(this.v, 25) * (this.boostT > 0 ? .8 : 1); e.gs = lerp(e.gs ?? base, base + near, dt * 3.5); e.s += e.gs * dt; const nd = cur + clamp((d - cur) * 1.6, -v * .95, v * .95) * dt; e.x = cx(e.s) + nd; if (!e.F.fly) { const g = ground(e.s, nd); e.y += (g - e.y) * Math.min(1, dt * 12); } return nd; }
  hound(e, dt) {
    const c = clamp(e.car, 0, this.cars.length - 1), cs = this.carS(c); if (e.st === 'cling') { if (this.run.perks.thorn) { this.hurt(e, 26 * this.run.perks.thorn * dt * (1 + .12 * this.n), 0, 1); if (e.dead) return; } e.s = cs + e.os; e.x = cx(e.s) + e.side * 1.95; e.y = e.oy; e.yaw = -e.side * Math.PI / 2; e.ph += dt * 9; e.cd -= dt; if (e.cd <= 0) { e.cd = .8; this.harm(c, e.F.bite * (e.elite ? 1.8 : 1) * .8, e); } return; }
    if (e.st === 'leap') { e.lt += dt * 2.2; const k = Math.min(1, e.lt); e.s = lerp(e.ls, cs + e.os, k) ; e.ls += this.v * dt; e.x = cx(e.s) + lerp(e.ld, e.side * 1.95, k); e.y = lerp(e.ly, e.oy, k) + Math.sin(k * Math.PI) * 1.4; if (k >= 1) { if (e.k === 'boom') { this.harm(c, e.F.blast, e); e.dead = 1; this.ev('boom', { x: e.x, y: e.y + 1, s: e.s, r: 8 }); this.ev('die', { t: e }); return; } e.st = 'cling'; e.cd = .5; } return; }
    const d = this.chase(e, cs + (e.off ??= rnd(-4, 4)), e.side * (e.t < 1.5 ? 9 : 3.4), dt); if (Math.abs(d) < 5.2 && Math.abs(e.s - cs) < 6) { e.st = 'leap'; e.lt = 0; e.ls = e.s; e.ld = d; e.ly = e.y; e.os = rnd(-4, 4); e.oy = e.k === 'boom' ? 1.4 : rnd(.9, 2.3); }
  }
  bat(e, dt) {
    const cs = this.carS(clamp(e.car, 0, this.cars.length - 1)); e.cd -= dt; const px = e.x, py = e.y; if (e.st === 'dive') { e.lt += dt; const ty = 4.4; e.s += (this.v + clamp((cs - e.s) * 2.4, -22, 22)) * dt; const d = e.x - cx(e.s); e.x = cx(e.s) + d * (1 - 2.2 * dt); e.y += (ty - e.y) * 2.4 * dt; if (hyp(d, cs - e.s) < 3 || e.lt > 3) { if (e.lt < 3) this.harm(e.car, e.F.bite * (e.elite ? 1.8 : 1), e); e.st = 'go'; e.cd = rnd(2, 4); e.side *= -1; } }
    else { const a = e.t * .7 + e.id; e.s += (this.v + clamp((cs + Math.sin(a) * 16 - e.s) * .9, -15, 15)) * dt; const d = e.x - cx(e.s), td = e.side * (15 + Math.sin(a * 1.3) * 5); e.x = cx(e.s) + d + clamp((td - d) * 1.1, -16, 16) * dt; e.y += (13 + Math.sin(a * 2) * 3 - e.y) * dt * 1.3; if (e.cd <= 0 && Math.abs(e.s - cs) < 40) { e.st = 'dive'; e.lt = 0; } } e.vy = (e.y - py) / dt;
  }
  spit(e, dt) { const cs = this.carS(clamp(e.car, 0, this.cars.length - 1)); this.chase(e, cs + Math.sin(e.t * .5 + e.id) * 10, e.side * (19 + e.id % 3 * 4), dt); e.cd -= dt; if (e.cd <= 0 && Math.abs(e.s - cs) < 38) { e.cd = rnd(2.8, 4.2); this.ev('spit', { t: e }); for (let i = 0; i < (e.elite ? 3 : 1); i++) this.lob(e, 'acid', e.F.acid * (e.elite ? 1.3 : 1), 1.2 + i * .15, 2.6 * e.sc); } }
  lob(e, k, dm, T, h, car = e.car) { const i = clamp(car, 0, this.cars.length - 1); (this.L2 ||= []).push({ k, s0: e.s - this.s, d0: e.x - cx(e.s), y0: e.y + h, i, os: rnd(-3, 3), T, t: 0, dm }); }
  pots(dt) { if (!this.L2) return; for (const p of this.L2) { p.t += dt; const k = Math.min(1, p.t / p.T), rs = lerp(p.s0, -5 - p.i * CARLEN + p.os, k); p.s = this.s + rs; p.x = cx(p.s) + p.d0 * (1 - k * .96); p.y = lerp(p.y0, 2.6, k) + Math.sin(k * Math.PI) * 5; if (k >= 1) { this.harm(p.i, p.dm, p); this.ev('splat', { x: p.x, y: p.y, s: p.s, k: p.k }); } } this.L2 = this.L2.filter(p => p.t < p.T); }
  brute(e, dt) {
    const cs = this.carS(clamp(e.car, 0, this.cars.length - 1)); e.cd -= dt; if (e.st === 'ram') { const d = this.chase(e, cs, e.side * 1.5, dt, 1.7); if (Math.abs(d) < 5) { this.harm(e.car, e.F.ram * (e.elite ? 1.5 : 1), e); this.ev('ram', { x: e.x, y: 3, s: e.s }); e.st = 'go'; e.cd = rnd(4, 6); e.car = R() * this.cars.length | 0; e.stun = .5; e.vx = e.side * 10; e.vs = this.v; e.vy = 3; } return; }
    this.chase(e, cs, e.side * 16, dt); if (e.cd <= 0 && Math.abs(e.s - cs) < 9) { e.st = 'ram'; this.ev('roar', { t: e }); }
  }
  rider(e, dt) {
    const T = e.k === 'truck', cs = this.carS(clamp(e.car, 0, this.cars.length - 1)); this.chase(e, cs + Math.sin(e.t * .45 + e.id) * 14, e.side * (T ? 25 : 14 + 5 * Math.sin(e.t * .6 + e.id)), dt); e.cd -= dt; if (Math.abs(e.s - cs) > 42) return; const c = clamp(this.nearCar(e.s), 0, this.cars.length - 1), a = this.carS(c); e.ty = Math.atan2(cx(a) - e.x, a - e.s);
    if (T) { if (e.cd <= 0) { e.cd = rnd(4, 5.5); for (let i = 0; i < 2; i++) this.missile(e, c, e.F.rocket, 3.4, i); this.ev('launch', { t: e }); } } else if (e.cd <= 0) { e.n = (e.n || 0) + 1; e.cd = e.n % 8 ? .13 : rnd(1.8, 3); const o = rnd(-4, 4); this.ev('efire', { t: e, a: { x: e.x, y: e.y + 2.3, s: e.s }, b: { x: cx(a + o), y: rnd(1.2, 3.4), s: a + o } }); if (R() < .55) this.harm(c, e.F.gun * (e.elite ? 1.6 : 1), { x: cx(a + o), y: 2, s: a + o }); }
  }
  missile(e, car, dm, h, i = 0, vy = 12) { const m = this.add('miss', { s: e.s, x: e.x, y: e.y + h, car, dm }); m.vs = this.v + rnd(-9, 9); m.vx = e.side * rnd(-2, 10); m.vy = vy + i * 4; return m; }
  shell(e, dt) { const i = clamp(e.car, 0, this.cars.length - 1), cs = this.carS(i), tx = cx(cs), a = tx - e.x, b = 2.8 - e.y, c = cs - e.s, l = hyp(a, b, c) || 1; if (e.k === 'rock') { e.lt = (e.lt || 0) + dt; const k = Math.min(1, e.lt / e.T); e.s = this.s + lerp(e.s0, -5 - i * CARLEN, k); e.x = cx(e.s) + e.d0 * (1 - k); e.y = lerp(e.y0, 3, k) + Math.sin(k * Math.PI) * 13; e.vs = this.v; } else { const v = 30, g = Math.min(1, dt * 1.9); e.vx = lerp(e.vx, a / l * v, g); e.vy = lerp(e.vy, b / l * v, g); e.vs = lerp(e.vs, c / l * v + this.v, g); e.x += e.vx * dt; e.y += e.vy * dt; e.s += e.vs * dt; e.yaw = Math.atan2(e.vx, e.vs - this.v); if (e.t > 9) { e.dead = 1; return; } } e.ph += dt * 3; if (l < 3) { e.dead = 1; this.harm(i, e.dm || e.F.hit, e); this.ev('boom', { x: e.x, y: e.y, s: e.s, r: 6, foe: 1 }); } }
  walker(e, dt) {
    let t = null, b = 26; for (const r of this.runners) { const l = hyp(r.s - e.s, r.x - e.x); if (l < b) { b = l; t = r; } } const ci = this.nearCar(e.s), cs = clamp(e.s, this.tail, this.s - 1), ts = t ? t.s : cs, tx = t ? t.x : cx(cs) + Math.sign(e.x - cx(e.s)) * 2.3, ds = ts - e.s, dx = tx - e.x, l = hyp(ds, dx), reach = t ? 1.5 : e.r * .8 + .4; if (e.st === 'cling') e.st = 'go';
    if (l > reach) { const v = e.F.v * (e.k === 'ghoul' ? .75 + e.id % 5 * .1 : .7); e.s += ds / l * v * dt; e.x += dx / l * v * dt; } else { e.yaw = Math.atan2(dx, ds); e.cd -= dt; e.ph += dt * 5; if (e.k === 'boom') { this.harm(ci, e.F.blast, e); e.dead = 1; this.ev('boom', { x: e.x, y: e.y + 1, s: e.s, r: 8 }); this.ev('die', { t: e }); return; } if (e.cd <= 0) { e.cd = .9; if (t) t.hp -= 16; else this.harm(ci, (e.F.bite || e.F.ram * .5 || 9) * .8, e); } } const g = ground(e.s, e.x - cx(e.s)); e.y += (g - e.y) * Math.min(1, dt * 10);
  }
  rage() { return 1 + Math.max(0, this.bossT - 100) * .012; }

  /* ---------- bosses ---------- */
  titan(e, dt) {
    const mid = (this.s + this.tail) / 2; e.ph += dt * 5.2; e.cd -= dt; e.down = Math.max(0, (e.down || 0) - dt); e.vs = this.v; e.car = clamp(e.car, 0, this.cars.length - 1); const go = (ts, d, k = 1) => { const cur = e.x - cx(e.s), nd = cur + clamp((d - cur) * 1.4, -24 * k, 24 * k) * dt; e.s += (this.v + clamp((ts - e.s) * 1.1, -14, 14)) * dt; e.vx = (nd - cur) / dt; e.x = cx(e.s) + nd; e.y += (ground(e.s, nd) * .5 - e.y) * dt * 4; return nd; }; e.yaw = lerp(e.yaw, -e.side * (e.st === 'wind' || e.st === 'throw' ? 1.35 : .95), dt * 3);
    if (e.st === 'come') { go(mid, e.side * 27); if (e.t > 3) { e.st = 'go'; e.cd = 2; this.ev('roar', { t: e, big: 1 }); } return; }
    if (e.st === 'go') { go(mid + Math.sin(e.t * .4) * 14, e.side * 26); if (e.cd <= 0) { const k = e.last = pick(['throw', 'throw', 'wind', 'wind', 'jump'].filter(q => q !== e.last)); e.st = k; e.lt = 0; e.n = 0; e.hurt = 0; if (k === 'wind') { e.car = R() * this.cars.length | 0; this.ev('warn', { m: 'มันจะพุ่งชน ยิงแกนกลางอก' }); this.ev('roar', { t: e }); } } const f = e.hp / e.max; if ((e.call || 1) > f + .28) { e.call = f; for (let i = 0; i < 5 + this.n; i++) this.spawn('hound'); this.ev('roar', { t: e, big: 1 }); } return; }
    e.lt += dt; if (e.st === 'throw') { go(mid + 8, e.side * 28); if (e.lt > .9 + e.n * .75) { e.n++; const r = this.add('rock', { s: e.s, x: e.x, y: e.y + 15, car: R() * this.cars.length | 0 }); r.s0 = e.s - this.s; r.d0 = e.x - cx(e.s); r.y0 = r.y; r.T = 2.1; r.dm = 34 * this.rage(); this.ev('throw', { t: e }); if (e.n > 2) { e.st = 'go'; e.cd = rnd(2, 3.4); } } }
    else if (e.st === 'wind') { go(this.carS(e.car), e.side * 24); if (e.hurt > e.max * .05) { e.st = 'down'; e.lt = 0; e.down = 3.6; this.ev('stagger', { t: e }); } else if (e.lt > 2.6) { e.st = 'ram'; e.lt = 0; } }
    else if (e.st === 'ram') { const d = go(this.carS(e.car), e.side * 3, 1.6); if (Math.abs(d) < 8.5 || e.lt > 2) { this.harm(e.car, 62 * this.rage(), e); this.harm(e.car + (R() < .5 ? 1 : -1), 30 * this.rage(), e); this.ev('ram', { x: cx(e.s) + e.side * 3, y: 4, s: e.s, big: 1 }); e.st = 'go'; e.cd = rnd(3, 4); } }
    else if (e.st === 'down') { go(mid - 14, e.side * 30); if (e.lt > 3.6) { e.st = 'go'; e.cd = 1.4; } }
    else if (e.st === 'jump') { const k = Math.min(1, e.lt / 1.5); if (!e.n) { e.n = 1; e.d0 = e.x - cx(e.s); this.ev('roar', { t: e }); } e.s += this.v * dt; e.x = cx(e.s) + lerp(e.d0, -e.side * 26, k); e.y = Math.sin(k * Math.PI) * 17; if (k >= 1) { e.side *= -1; e.st = 'go'; e.cd = rnd(1.5, 2.6); this.ev('ram', { x: e.x, y: 1, s: e.s, big: 1 }); this.shake = .8; } }
  }
  /** centipede and naga: the head steers, the body follows its trail in the train's frame */
  snake(e, dt) {
    const N = e.k === 'naga', F = e.F, mid = (this.tail - this.s) / 2; e.cd -= dt; e.lt = (e.lt || 0) + dt; e.down = Math.max(0, (e.down || 0) - dt); if (e.st === 'come' && e.t > 2.5) { e.st = 'go'; this.ev('roar', { t: e, big: 1 }); } e.a = (e.a || 0) + dt * (N ? .62 : .8) * (e.down > 0 ? .35 : 1); const a = e.a, side = Math.cos(a), px = e.rx, prs = e.rs, py = e.y; let td = side * (N ? 30 : 27), ts = mid + Math.sin(a * 1.7 + 1) * (this.cars.length * 6 + 16), ty = N ? 12 + Math.sin(a * 2.3) * 6 + (Math.abs(td) < 13 ? 7 : 0) : 1.2; if (!N && Math.abs(td) < 14) ty = 10.5 * Math.cos(td / 14 * 1.4); if (e.st === 'charge' || e.st === 'fire') { ts = 16; td = e.side * 20; ty = 13; }
    const k = Math.min(1, dt * (e.st === 'charge' || e.st === 'fire' ? 1.6 : 2.6)); e.rx += (td - e.rx) * k; e.rs += (ts - e.rs) * k; e.y += (ty - e.y) * Math.min(1, dt * 4); e.s = this.s + e.rs; e.x = cx(e.s) + e.rx; e.vs = this.v + (e.rs - prs) / dt; e.vx = (e.rx - px) / dt; e.vy = (e.y - py) / dt; e.ph += dt * 10;
    const T = e.tr, l0 = T[0]; if (!l0 || hyp(l0[0] - e.rs, l0[1] - e.rx, l0[2] - e.y) > .7) { T.unshift([e.rs, e.rx, e.y]); if (T.length > 240) T.pop(); } let acc = 0, i = 0, pr = [e.rs, e.rx, e.y]; for (let q = 0; q < F.n; q++) { const want = q * F.gap; while (i < T.length) { const d = hyp(T[i][0] - pr[0], T[i][1] - pr[1], T[i][2] - pr[2]); if (acc + d >= want) break; acc += d; pr = T[i]; i++; } const nx = T[i] || pr, d = hyp(nx[0] - pr[0], nx[1] - pr[1], nx[2] - pr[2]) || 1, f = i < T.length ? clamp((want - acc) / d, 0, 1) : 0, g = e.segs[q]; const rs = lerp(pr[0], nx[0], f) - (i >= T.length ? (want - acc) * .5 : 0), rx = lerp(pr[1], nx[1], f); g.s = this.s + rs; g.x = cx(g.s) + rx; g.y = lerp(pr[2], nx[2], f); }
    if (e.st === 'come') return; if (!N) { if (Math.sign(px) !== Math.sign(e.rx) && e.st === 'go') { const c = this.nearCar(e.s); if (e.hurt < e.max * .035) { this.harm(c, 46 * this.rage(), e); this.ev('ram', { x: cx(e.s), y: 5, s: e.s, big: 1 }); } else { this.ev('stagger', { t: e }); e.down = 2.5; } e.hurt = 0; } if (e.cd <= 0) { e.cd = rnd(3.6, 5); e.car = R() * this.cars.length | 0; this.ev('spit', { t: e }); for (let q = 0; q < 5; q++) { const g = e.segs[Math.min(F.n - 1, q * 3)]; this.lob({ s: g.s, x: g.x, y: g.y }, 'acid', 13 * this.rage(), 1.3 + q * .2, 2, R() * this.cars.length | 0); } } }
    else {
      if (e.st === 'go' && e.cd <= 0) { e.alt = !e.alt; if (e.alt) { e.cd = rnd(3.5, 4.5); for (let q = 0; q < 5; q++) { const g = e.segs[2 + q * 3], m = this.missile({ s: g.s, x: g.x, y: g.y, side: e.side }, R() * this.cars.length | 0, 20 * this.rage(), 2, q * .5, 8); m.hot = 1; } this.ev('launch', { t: e }); } else { e.st = 'charge'; e.lt = 0; e.hurt = 0; e.side = Math.sign(e.rx) || 1; this.ev('warn', { m: 'มันชาร์จไฟ ยิงหัว' }); this.ev('roar', { t: e }); } }
      else if (e.st === 'charge') { if (e.hurt > e.max * .032) { e.st = 'go'; e.down = 3.5; e.cd = 3; this.ev('stagger', { t: e }); } else if (e.lt > 3) { e.st = 'fire'; e.lt = 0; e.tk = 0; this.ev('breath', { t: e }); } }
      else if (e.st === 'fire') { const k = e.lt / 2.6, bs = lerp(-2, this.tail - this.s + 3, k); e.beam = { s: this.s + bs, x: cx(this.s + bs), y: 2.5 }; e.tk -= dt; if (e.tk <= 0) { e.tk = .16; this.harm(this.nearCar(e.beam.s), 13 * this.rage(), e.beam); } if (k >= 1) { e.st = 'go'; e.beam = null; e.cd = 3.5; } } if (e.st !== 'fire') e.beam = null;
    }
  }
  /** write the outcome back into the run */
  finish() { for (const c of this.cars) c.c.hp = clamp(c.hp / c.max, 0, 1); return Math.round(this.got); }
}
