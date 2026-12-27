// padplay.js: the whole game on a controller. In the workshop ✕ and the four shoulder buttons all hammer
// (one press, one tap, as with keys and fingers), so the hands can take turns, while the stick or d-pad
// moves a bright highlight through the toys and the shop and □ buys what it's on: hammering and shopping
// never wait for each other. Everywhere else the highlight moves between the buttons and ✕ presses one.
import { pad, padOn, lastInput, usedInput, onInputChange, button, paintButtons } from './gamepad.js';
export { pad, lastInput };

const CONFIRM = 0, BACK = 1, BUY = 2, STAR = 3, CREATE = 8, OPTIONS = 9;
const HAMMER = [CONFIRM, 4, 5, 6, 7];   // ✕, L1, R1, L2, R2
const PAUSE_FIRST = 600;                // ms without hammering before ✕ can close a card
const $ = (id) => document.getElementById(id);
const shown = (e) => !!(e && e.isConnected && e.getClientRects().length);
let game = null;                        // main.js's side of it
export function setup(hooks) { game = hooks; }

// ---------- where the player is ----------
function scopeNow() {
  if (!$('pause').hidden) return $('credits').hidden ? { name: 'pause', root: $('pause') } : { name: 'credits', root: $('credits') };
  if (!$('card-layer').hidden) return { name: 'card', root: $('card-layer') };
  if (game.eve()) return { name: 'eve', root: null };
  if (!$('title').hidden) return { name: 'title', root: $('title') };
  if (!$('howto').hidden) return { name: 'howto', root: $('howto') };
  return { name: 'workshop', root: $('game') };
}

// ---------- the highlight ----------
const STOPS = { title: '.title-buttons button, .title-link', workshop: '.toy-card, .item' };
const FIRST = { pause: ['#btn-resume'], workshop: ['.item.glow', '.item.best', '.item.ok', '.item.cant', '.toy-card.sel'] };
let cur = null;
const memory = new Map();               // what was highlighted on each screen
const stops = (s) => (s.root ? [...s.root.querySelectorAll(STOPS[s.name] || 'button')].filter(shown) : []);
function unlight() { cur?.removeAttribute('data-pad'); cur?.querySelector(':scope > .pad-buy')?.remove(); cur = null; }
function light(s, e, scroll = true) {
  if (cur !== e) { unlight(); cur = e; }
  if (!e.hasAttribute('data-pad')) e.setAttribute('data-pad', '');
  if (s.name === 'workshop' && !e.querySelector(':scope > .pad-buy')) e.append(button('left', 'pad-buy'));
  memory.set(s.name, e);
  if (scroll) e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
// the highlighted button here, choosing one if there's none yet
function focused(s) {
  if (cur && shown(cur) && s.root?.contains(cur)) return cur;
  unlight();
  const all = stops(s);
  if (!all.length) return null;
  let e = all.includes(memory.get(s.name)) ? memory.get(s.name) : null;
  for (const q of FIRST[s.name] || []) e ||= all.find((x) => x.matches(q));
  e ||= all[0];
  light(s, e, s.name === 'workshop');
  return e;
}
// the nearest thing that way: straight ahead first, then off to the side
function nextTo(s, from, dir) {
  const a = from.getBoundingClientRect(), h = dir === 'left' || dir === 'right', sg = dir === 'right' || dir === 'down' ? 1 : -1;
  const lo = (r) => (h ? r.left : r.top), hi = (r) => (h ? r.right : r.bottom);
  const clo = (r) => (h ? r.top : r.left), chi = (r) => (h ? r.bottom : r.right);
  let best = null, bs = Infinity;
  for (const e of stops(s)) {
    if (e === from) continue;
    const r = e.getBoundingClientRect();
    if ((lo(r) + hi(r) - lo(a) - hi(a)) * sg <= 8) continue;
    const edge = sg > 0 ? lo(r) - hi(a) : lo(a) - hi(r);
    if (edge < -0.6 * Math.min(hi(a) - lo(a), hi(r) - lo(r))) continue; // beside it, not past it
    // Up and down stay in the column; left and right cross the bench to whatever's level.
    const gap = Math.max(0, clo(r) - chi(a), clo(a) - chi(r));
    if (!h && s.name === 'workshop' && gap > 0 && !!e.closest('#shop') !== !!from.closest('#shop')) continue;
    const score = Math.max(0, edge) + gap * 2.5 + Math.abs((clo(r) + chi(r)) / 2 - (clo(a) + chi(a)) / 2) * 0.15;
    if (score < bs) { bs = score; best = e; }
  }
  return best;
}
const scroller = (s) => [s.root, ...(s.root?.querySelectorAll('*') || [])].find((e) => e && e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY));
function move(s, dir, again) {
  const had = cur && shown(cur) && s.root?.contains(cur);
  const f = focused(s);
  if (!f || !had) return; // it just appeared: that was the move
  const n = nextTo(s, f, dir);
  if (n) return light(s, n);
  if (dir === 'up' || dir === 'down') { if (s.name !== 'workshop') scroller(s)?.scrollBy({ top: dir === 'up' ? -120 : 120 }); return; }
  // On a phone's layout, past the edge is the next tab (a fresh push each: a held stick doesn't fly through them).
  if (s.name !== 'workshop' || again || !shown($('tabbar'))) return;
  const tabs = [...$('tabbar').children], t = tabs[tabs.findIndex((b) => b.classList.contains('on')) + (dir === 'right' ? 1 : -1)];
  if (!t) return;
  t.click();
  memory.delete('workshop');
  focused(s);
}

// ---------- what the buttons do ----------
let lastHit = -1e9;
function press(i, t, wasOn) {
  const s = scopeNow();
  const since = t - lastHit;
  if (HAMMER.includes(i)) lastHit = t;
  if (i === CREATE) return game.mute();
  if (s.name === 'workshop') {
    if (HAMMER.includes(i)) game.tap();
    else if (i === BUY && wasOn) focused(s)?.click();
    else if (i === STAR && game.star()) game.catchStar();
    else if (i === OPTIONS) game.openPause();
    return;
  }
  if (s.name === 'card') {
    // Hammering never closes a card (as with Space and Enter): ✕ only after a moment's pause.
    if (i === BACK || i === OPTIONS || (i === CONFIRM && wasOn && since > PAUSE_FIRST)) $('card-btn').click();
    return;
  }
  if (i === CONFIRM) { if (wasOn) focused(s)?.click(); return; }
  if (s.name === 'howto' && i === BACK) return $('btn-howto-back').click();
  if (s.name === 'credits' && i === BACK) return $('btn-credits-close').click();
  if (s.name === 'pause' || s.name === 'credits') { if (i === BACK) $('btn-resume').click(); else if (i === OPTIONS) game.closePause(); }
}

// ---------- once a frame ----------
let lastScope = '', dressAt = 0, createDown = false;
function dress() {
  paintButtons();
  const b = $('card-btn');
  if (!b.querySelector('.pad-b')) b.prepend(button('bottom', 'pad-only'));
  document.querySelectorAll('.pad-std').forEach((e) => (e.hidden = pad.standard));
}
function scopeChanged(s) {
  if (s.name === lastScope) return;
  // A stick held for the last screen moves nothing on this one until it's let go.
  pad.waitLetGo = true;
  unlight();
  // The pause menu opens on its first button, unless it's back from its credits.
  if (s.name === 'pause' && lastScope !== 'credits') memory.delete('pause');
  lastScope = s.name;
}
export function tick(t) {
  const r = pad.poll(t);
  if (pad.seen) $('pad-any').hidden = true;
  if (pad.connected && !$('pad-lost').hidden) $('pad-lost').hidden = true;
  if (r.lost && padOn()) { game.openPause(); $('pad-lost').hidden = false; }
  if (!pad.connected) { createDown = false; unlight(); starSign(); return; }
  const wasOn = padOn();
  if (r.used) { usedInput('gamepad'); game.unlock(); }
  if (!padOn()) { createDown = false; return; }
  // Create acts as it's let go: held for a second, it reports a bug instead (vendor/report.js)
  if (r.pressed.includes(CREATE)) { r.pressed = r.pressed.filter((i) => i !== CREATE); createDown = true; }
  if (!wasOn || t > dressAt) { dressAt = t + 150; dress(); }
  if (window.gameReport?.isOpen()) { createDown = false; if (r.pressed.includes(BACK)) window.gameReport.close(); starSign(); return; }
  if (createDown && !pad.held[CREATE]) { createDown = false; r.pressed.push(CREATE); }
  scopeChanged(scopeNow());
  if (pad.waitLetGo) r.dir = null;
  for (const i of r.pressed) press(i, t, wasOn);
  const s = scopeNow();
  if (s.name !== lastScope) { scopeChanged(s); r.dir = null; }
  if (r.dir) move(s, r.dir, r.again);
  if (s.root) focused(s);
  if (pad.ry && s.name !== 'workshop' && s.root) { const sc = scroller(s); if (sc) sc.scrollTop += pad.ry * 12; }
  starSign();
}
// "△ Catch it!", following a shooting star
function starSign() {
  const p = padOn() && pad.connected ? game.star() : null, e = $('pad-star');
  if (e.hidden === !!p) e.hidden = !p;
  if (p) { e.style.left = p.x.toFixed(2) + '%'; e.style.top = p.y.toFixed(2) + '%'; }
}
onInputChange((on) => { if (!on) { unlight(); starSign(); $('pad-lost').hidden = true; } });
