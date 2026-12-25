// Keeps the whole game on the device (only on its own web address) and tells the player when that is complete.
let cur = null, last = null, begun = 0, tap = () => 0;
const paint = () => { if (!cur || !last) return; cur.hidden = false; cur.textContent = last; cur.onclick = () => tap(); }, show = t => { last = t; paint(); };
export function offline(b) { cur = b; paint(); if (begun) return; begun = 1; if (!('serviceWorker' in navigator) || self !== top || !isSecureContext || !/(^|\.)github\.io$|^localhost$/.test(location.hostname)) return; start(); }
async function start() {
  const S = navigator.serviceWorker; let reg, state = ''; const ask = m => { const w = reg && (reg.active || reg.waiting || reg.installing); if (w) w.postMessage(m); };
  S.addEventListener('message', e => { const d = e.data || {}; state = d.k; if (d.k === 'part') show(`กำลังเก็บเกมลงเครื่อง ${d.n}/${d.of} อย่าเพิ่งปิด`); else if (d.k === 'full') show(`เล่นแบบไม่ใช้เน็ตได้แล้ว รุ่น ${d.v}`); else if (d.k === 'miss') show(`เก็บเกมไม่ครบ ${d.n}/${d.of} แตะเพื่อลองใหม่`); });
  tap = () => { if (state === 'new' && reg.waiting) { S.addEventListener('controllerchange', () => location.reload(), { once: true }); reg.waiting.postMessage('go'); } else if (state === 'miss') ask('fill'); };
  try { reg = await S.register('sw.js', { updateViaCache: 'none' }); if (!reg.active) show('กำลังเก็บเกมลงเครื่อง อย่าเพิ่งปิด'); if (navigator.storage?.persist) navigator.storage.persist().catch(() => 0); const fresh = () => { state = 'new'; show('มีเวอร์ชันใหม่ แตะเพื่ออัปเดต'); }; if (reg.waiting && S.controller) fresh(); reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && S.controller) fresh(); }); }); await S.ready; if (state !== 'new') ask('fill'); } catch (e) { show('เบราว์เซอร์นี้เก็บเกมไว้เล่นออฟไลน์ไม่ได้'); }
}
