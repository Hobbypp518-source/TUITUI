// Plays whole journeys without a screen to see how hard they are: node tests/bot.mjs [runs] [difficulty] [skill 0..1] [meta level]
import { Leg, newCar, carMax } from '../js/sim.js'; import * as Rn from '../js/run.js'; import { land, hyp, R, rnd, pick } from '../js/util.js'; import { LANDS, CARS, GUNS } from '../js/data.js';
const [N, D, SK, ML] = [+(process.argv[2] || 10), +(process.argv[3] || 1), +(process.argv[4] || .7), +(process.argv[5] || 0)]; const res = [];
for (let n = 0; n < N; n++) {
  Rn.store.meta = ML ? { hull: ML, gun: ML, cash: Math.min(4, ML), crew: Math.min(2, ML), slot: Math.min(2, ML), las: 1, tes: 1, rai: 1, shi: 1 } : {}; const run = Rn.newRun(D), log = []; let end = '';
  while (!end) {
    while (run.bonus > 0) { run.bonus--; Rn.takePerk(run, pick(Rn.perkOffer(run)).id); }
    for (const c of run.cars) { const f = Rn.fixFor(run, c); if (f && f <= run.scrap && c.hp < .8) { run.scrap -= f; c.hp = 1; } }
    for (let g = 0; g < 30; g++) { const o = pick(run.shop.cars), guns = run.cars.filter(c => CARS[c.t].gun).length; if (o && run.cars.length < run.slots && Rn.price(run, o) <= run.scrap && (guns > run.crew.length ? !CARS[o.t].gun : true)) { run.scrap -= Rn.price(run, o); run.cars.push(newCar(o.t, o.l)); run.shop.cars.splice(run.shop.cars.indexOf(o), 1); } const c = pick(run.cars), u = Rn.upFor(run, c); if (u && run.scrap - u > 25 && (c.t !== 'eng' || R() < .4)) { run.scrap -= u; c.l++; } }
    const cs = run.map[run.col], node = pick(cs); land.hill = LANDS[run.land].hill; const L = new Leg(run, node); let t = 0, e = null, look = 0;
    while (t < 400 && !L.over) {
      t += 1 / 60; look -= 1 / 60; const c = L.cars[L.me]; if (c) { const m = L.muzzle(c); if (look <= 0 || !e || e.dead) { look = .5; e = L.E.filter(e => !e.dead).sort((a, b) => hyp(a.x - m.x, a.s - m.s) * (a.st === 'cling' ? .3 : 1) * (a.k === 'wall' ? .5 : 1) - hyp(b.x - m.x, b.s - m.s) * (b.st === 'cling' ? .3 : 1) * (b.k === 'wall' ? .5 : 1))[0]; } if (e) { const S = L.spheres(e).sort((a, b) => b.k - a.k)[0], q = L.lead(m, e, L.speed(c), S), j = (1 - SK) * .06 * hyp(q.x - m.x, q.s - m.s); L.aim = { x: q.x + rnd(-j, j), y: q.y + rnd(-j, j), s: q.s + rnd(-j, j) }; } L.trig = !!e && !c.hot && R() < .5 + SK * .5; if (c.hot && R() < .02) { const g = L.cars.filter(q => q.d.gun && !q.dead && !q.hot); if (g.length) L.me = pick(g).i; } }
      if (L.sk.steam <= 0 && L.E.filter(e => e.st === 'cling').length > 2) L.skill('steam'); if (L.sk.ult >= 1 && L.E.length > 8 || L.boss) L.skill('ult'); if (L.sk.boost <= 0 && L.E.filter(e => e.st === 'cling').length > 3) L.skill('boost');
      if (L.mode === 'stop') { for (const p of L.spots) if (L.runners.length < run.crew.length) L.send(p.id); if (L.stT > 40 || L.spots.every(p => p.gone) && !L.runners.length) L.depart(); }
      L.step(1 / 60); for (const o of L.out) if (o.e === 'man') Rn.hire(run); L.out.length = 0; if (L.cars.some(c => !(c.hp >= 0 || c.hp < 0)) || !isFinite(L.s)) throw new Error('NaN');
    }
    run.t += t; log.push(node.k[0] + (node.k === 'boss' ? '!' : '') + Math.round(t) + '/' + Math.round(L.cars[0].hp / L.cars[0].max * 100) + '%');
    if (L.over !== 'win') { end = L.over || 'timeout'; break; } const a = Rn.advance(run, L, node); if (node.k === 'event') Rn.apply(run, { scrap: 40 }); if (a.won) end = 'WIN';
  }
  res.push(run.done); console.log(end, 'legs', run.done, 'kills', run.kills, (run.t / 60).toFixed(1) + 'min', run.cars.map(c => c.t + c.l).join(' '), 'crew', run.crew.length, '|', log.join(' '));
}
console.log('mean legs', res.reduce((a, b) => a + b) / N, 'wins', res.filter(r => r >= 12).length + '/' + N);
