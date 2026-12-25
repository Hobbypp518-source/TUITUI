// Writes sw.js with the list of every game file and its fingerprint. Run after any change: node tools/build-sw.mjs
import fs from 'fs'; import path from 'path'; import { createHash } from 'crypto';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), L = {};
const add = f => { L[f] = createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex').slice(0, 12); };
for (const f of ['index.html', 'style.css', 'manifest.webmanifest']) add(f);
for (const d of ['js', 'lib', 'fonts', 'img', 'tex', 'sfx', 'music']) for (const f of fs.readdirSync(path.join(root, d), { recursive: true }).sort()) if (!f.startsWith('LICENSE') && fs.statSync(path.join(root, d, f)).isFile()) add(d + '/' + f);
const src = `// Made by tools/build-sw.mjs. Do not edit by hand.
const F = ${JSON.stringify(L, null, 0)};
const V = '${new Date(Date.now() + 7 * 36e5).toISOString().slice(5, 16).replace('T', ' ')}', N = Object.keys(F), C = 'rotfai', BASE = new URL('./', self.location.href).href, key = f => BASE + f + '?h=' + F[f];
const tell = async m => { for (const c of await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })) c.postMessage(m); };
const have = async c => { const K = new Set((await c.keys()).map(r => r.url)); return N.filter(f => !K.has(key(f))); };
let busy = null;
/** fetch what is missing; files already stored stay, so a broken download goes on where it stopped */
function fill() { return busy || (busy = (async () => {
  const c = await caches.open(C), miss = await have(c), of = N.length; let n = of - miss.length, bad = 0; const Q = miss.slice(); if (Q.length) await tell({ k: 'part', n, of });
  const one = async () => { for (let f; bad < 3 && (f = Q.shift());) { let ok = false; for (let t = 0; t < 3 && !ok; t++) try { const r = await fetch(BASE + f + '?h=' + F[f], { cache: 'no-store' }); if (r.ok) { const b = await r.arrayBuffer(), h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 6).map(x => x.toString(16).padStart(2, '0')).join(''); if (h !== F[f]) throw 0; await c.put(key(f), new Response(b, { headers: { 'content-type': r.headers.get('content-type') || 'application/octet-stream' } })); ok = true; } else throw 0; } catch (e) { await new Promise(r => setTimeout(r, 600 * (t + 1))); } if (ok) { n++; await tell({ k: 'part', n, of }); } else bad++; } };
  await Promise.all([one(), one(), one(), one(), one()]); await tell({ k: bad ? 'miss' : 'full', n, of, v: V }); return !bad;
})().finally(() => { busy = null; })); }
self.addEventListener('install', e => e.waitUntil(fill().then(ok => { if (!ok) throw new Error('incomplete'); })));
self.addEventListener('activate', e => e.waitUntil((async () => { const c = await caches.open(C), K = new Set(N.map(key)); for (const r of await c.keys()) if (!K.has(r.url)) await c.delete(r); await self.clients.claim(); })()));
self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting(); else if (e.data === 'fill') e.waitUntil(fill()); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || !u.href.startsWith(BASE) || u.searchParams.has('h')) return; let f = u.href.slice(BASE.length).split(/[?#]/)[0]; if (e.request.mode === 'navigate' && !f) f = 'index.html'; if (!F[f]) return;
  e.respondWith((async () => { const c = await caches.open(C), r = await c.match(key(f)); return r || fetch(e.request); })());
});
`;
fs.writeFileSync(path.join(root, 'sw.js'), src); console.log(Object.keys(L).length + ' files', (Object.keys(L).reduce((a, f) => a + fs.statSync(path.join(root, f)).size, 0) / 1e6).toFixed(1) + ' MB');
