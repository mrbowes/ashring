// Ashring side-scroller prototype: drawing, sound, input and menus for shared/side/sim.js.
// Uses the main game's Aseprite art (client/art) where it exists, drawn 1:1, and the built-in sprites otherwise.
import { TAU, rnd, clamp, hash, WP, ZL, ZNAME, ZFLOOR, ZWALL, TIER_C, DIFF } from '../../../shared/constants.js';
import { RAR_C, ELEM } from '../../../shared/magic.js';
import { createSideSim, SIDE } from '../../../shared/side/sim.js';
import { CEIL, GATE_W, GATE_CLEAR, SIDE_RING_END, sideRing } from '../../../shared/side/level.js';
import { art, firstArt, resolveTag, frameAt, drawFrame, tagSeconds } from '../art.js';
import { sprite } from '../sprites.js';
import { createInput } from '../input.js';

const $ = s => document.querySelector(s);
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const settings = Object.assign({ gore: 1, sfx: true, diff: 1 }, store.get('db.settings', {}));
const cv = $('#cv'), mctx = cv.getContext('2d');
const low = document.createElement('canvas'), lctx = low.getContext('2d');
const dark = document.createElement('canvas'), dctx = dark.getContext('2d');
let W = 0, H = 0, DPR = 1, PIX = 2, LW = 0, LH = 0, ctx = lctx;
function resize() {
  DPR = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  PIX = Math.max(2, Math.round(Math.min(W, H * 1.4) / 380)); LW = Math.ceil(W / PIX); LH = Math.ceil(H / PIX);
  low.width = dark.width = LW; low.height = dark.height = LH;
  lctx.imageSmoothingEnabled = false; mctx.imageSmoothingEnabled = false;
}
addEventListener('resize', resize); resize();

let state = 'pick', sim = null, G = null, cls = 'brawler';

/* ---------- sound (a small synth, like the main game's) ---------- */
let AC = null, sfxG = null;
function audioInit() { if (AC) return; try { AC = new AudioContext(); sfxG = AC.createGain(); sfxG.gain.value = .5; sfxG.connect(AC.destination); } catch {} }
addEventListener('pointerdown', audioInit); addEventListener('keydown', audioInit);
function tone(f, t, d, type, v, f2) { const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g); g.connect(sfxG); o.start(t); o.stop(t + d); }
function noise(t, d, v, freq, q, f2) { const n = AC.sampleRate * d, b = AC.createBuffer(1, n, AC.sampleRate), ch = b.getChannelData(0); for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1; const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + d); f.Q.value = q; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); s.connect(f); f.connect(g); g.connect(sfxG); s.start(t); }
const last = {};
function sfx(n, e) {
  if (!AC || !settings.sfx) return; const t = AC.currentTime; if (last[n] > t - .04) return; last[n] = t;
  if (e && G && Math.abs(e.x - G.cam.x) > LW) return;
  switch (n) {
    case 'swing': noise(t, .12, .3, 2400, 1.2, 500); break;
    case 'hit': tone(150, t, .12, 'square', .2, 50); noise(t, .08, .3, 900, 1); break;
    case 'miss': noise(t, .07, .12, 4000, 2, 1500); break;
    case 'bow': noise(t, .1, .25, 1800, 3, 600); tone(320, t, .08, 'triangle', .15, 180); break;
    case 'cast': tone(500, t, .25, 'sine', .15, 1100); noise(t, .2, .1, 3000, 4); break;
    case 'jump': noise(t, .06, .12, 1200, 1); break;
    case 'slide': noise(t, .3, .18, 700, .7, 300); break;
    case 'block': tone(900, t, .08, 'square', .12, 400); noise(t, .06, .25, 5000, 2); break;
    case 'parry': tone(1300, t, .3, 'triangle', .25, 2600); noise(t, .2, .3, 6000, 3); break;
    case 'die': noise(t, .6, .5, 700, .6, 80); break;
    case 'ash': noise(t + .25, .4, .25, 3000, .8, 1200); noise(t + .6, 1.3, .22, 900, .5, 160); break;
    case 'pick': tone(700, t, .08, 'square', .1, 1000); break;
    case 'drink': tone(300, t, .2, 'sine', .2, 600); break;
    case 'thunk': noise(t, .05, .2, 400, 2); break;
    case 'boom': noise(t, .5, .45, 500, .7, 60); break;
    case 'ice': tone(1800, t, .35, 'triangle', .12, 900); break;
    case 'land': noise(t, .1, .2, 300, 1); break;
  }
}

/* ---------- starting and dying ---------- */
function start() {
  const diff = DIFF[settings.diff ?? 1]?.m ?? 1;
  sim = createSideSim({ log, text: floatText, fx: f => G.fx.push({ ...f, t0: G.t }), sfx, died, hit: () => { G.shake = Math.max(G.shake, 4); }, blood: bleed, hitstop: t => { G.stop = Math.max(G.stop, t); } }, { cls, diff, name: 'You' });
  G = { t: 0, cam: { x: 0, y: 0 }, fx: [], parts: [], decals: [], texts: [], logs: [], shake: 0, stop: 0, deathT: 0, prevUp: false, helpT: 14, reticle: null };
  state = 'play'; $('#pick').hidden = true; $('#dead').hidden = true; $('#pause').hidden = true;
  log('You stand in the 50 ring. The gates to the 60 ring are to the left and right.', '#c9b8a0');
}
function died(by) { G.deathT = 2.4; G.killer = by; sfx('ash'); }
function showDead() {
  const P = sim.W.player; state = 'dead';
  $('#deadBy').textContent = `Slain by ${G.killer}.`; $('#deadScore').textContent = `Score: ${P.score.toLocaleString('en-US')} · Kills: ${P.kills}`;
  $('#dead').hidden = false; $('#riseBtn').focus();
}
$('#riseBtn').onclick = () => { sim.respawnPlayer(); state = 'play'; $('#dead').hidden = true; G.deathT = 0; };
$('#pickBtn').onclick = () => { state = 'pick'; $('#dead').hidden = true; $('#pick').hidden = false; };
$('#quitBtn').onclick = () => { state = 'pick'; $('#pause').hidden = true; $('#pick').hidden = false; };
$('#resumeBtn').onclick = () => { state = 'play'; $('#pause').hidden = true; };
$('#startBtn').onclick = start;
$('#classes').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; cls = b.dataset.c; document.querySelectorAll('#classes button').forEach(x => x.setAttribute('aria-pressed', x === b)); });
function togglePause() { if (state === 'play') { state = 'pause'; $('#pause').hidden = false; $('#resumeBtn').focus(); } else if (state === 'pause') { state = 'play'; $('#pause').hidden = true; } }

/* ---------- input ---------- */
const flags = { jump: false, slide: false };
const IN = createInput({
  load: () => store.get('db.binds.side', null), save: v => store.set('db.binds.side', v),
  hooks: {
    onKeyDown(e) { if (e.key === 'Escape') { if (state === 'play' || state === 'pause') togglePause(); return true; } return state !== 'play'; },
    onPress(a) { if (a === 'jump') flags.jump = true; else if (a === 'slide') flags.slide = true; else if (a === 'pickup' || a === 'potH' || a === 'potM') sim.act(a); },
    onStart() { togglePause(); }, onBack(root) { if (root.id === 'pause') togglePause(); },
    onDevice(d) { document.body.classList.toggle('pad', d === 'pad'); renderKeys(); },
    navRoot: () => { for (const id of ['#pause', '#dead', '#pick']) if (!$(id).hidden) return $(id); return null; },
    playing: () => state === 'play', canvasTarget: t => t === cv, moveMode: () => 'keys',
  },
});
function renderKeys() {
  const pad = IN.device === 'pad', L = a => IN.label(a);
  const rows = pad ? [['Left stick', 'Run'], [L('jump'), 'Jump (hold for higher; down + jump drops off a ledge)'], [L('slide'), 'Slide under arrows'], ['Right stick', 'Aim (bow and staff)'], [L('attack'), 'Attack'], [L('block'), 'Block; tap just before a hit to parry'], [L('sprint'), 'Sprint'], [L('pickup'), 'Pick up'], [`${L('potH')} / ${L('potM')}`, 'Health / mana potion'], [IN.padButtonName(9), 'Pause']]
    : [[`${IN.label('left', 'kb')} ${IN.label('right', 'kb')}`, 'Run'], [`${L('jump')} or ${IN.label('up', 'kb')}`, 'Jump (hold for higher; S + jump drops off a ledge)'], [L('slide'), 'Slide under arrows'], ['Mouse', 'Aim (bow and staff) and face'], [L('attack'), 'Attack'], [L('block'), 'Block; tap just before a hit to parry'], [L('sprint'), 'Sprint'], [L('pickup'), 'Pick up'], [`${L('potH')} / ${L('potM')}`, 'Health / mana potion'], ['Esc', 'Pause']];
  const html = rows.map(([k, v]) => `<kbd>${k}</kbd><span>${v}</span>`).join('');
  $('#keys').innerHTML = html; $('#keys2').innerHTML = html;
}
renderKeys();
function readInput() {
  const P = sim.W.player, L = IN.stickL(), R = IN.stickR();
  let mx = (IN.held('right') ? 1 : 0) - (IN.held('left') ? 1 : 0); if (L && Math.abs(L.x) > .25) mx = Math.sign(L.x);
  const down = IN.held('down') || (L && L.y > .6);
  const up = IN.held('up'), upPressed = up && !G.prevUp; G.prevUp = up;
  let aim, faceAim;
  if (IN.aimSrc === 'pad') { if (R) { aim = Math.atan2(R.y, R.x); faceAim = true; } else { aim = P.face < 0 ? Math.PI : 0; faceAim = false; } }
  else { const [sx, sy] = toScreen(P.x, P.y - P.h * .62); aim = Math.atan2(IN.mouse.y / PIX - sy, IN.mouse.x / PIX - sx); faceAim = true; }
  const inp = { mx, down, jump: IN.held('jump') || up, jumpPressed: flags.jump || upPressed, slidePressed: flags.slide, attack: IN.held('attack'), block: IN.held('block'), sprint: IN.held('sprint'), aim, faceAim };
  flags.jump = flags.slide = false;
  G.reticle = IN.aimSrc === 'pad' && R ? aim : null;
  return inp;
}

/* ---------- effects ---------- */
function log(s, c = '#e8dcc4') { if (!G) return; G.logs.push({ s, c, t: G.t }); if (G.logs.length > 6) G.logs.shift(); }
function floatText(e, s, c, size = 14, big) { G.texts.push({ x: e.x + rnd(-4, 4), y: e.y - (e.h || 20) - 6, s: String(s), c, size, t: G.t, big }); }
function bleed(e, dir, dmg) {
  const n = settings.gore ? Math.min(30, 4 + dmg * (settings.gore === 2 ? 1.2 : .5)) : 2, c = e.blood || '#8a0a10';
  for (let i = 0; i < n; i++) G.parts.push({ x: e.x, y: e.y - (e.h || 28) * rnd(.3, .8), vx: dir * rnd(20, 160) + rnd(-40, 40), vy: -rnd(40, 220), c, s: rnd(1, 2.4), life: rnd(.6, 1.6), blood: 1 });
}
const toScreen = (x, y) => [Math.round(x - G.cam.x + LW / 2), Math.round(y - G.cam.y + LH * .74)];

/* ---------- drawing the world ---------- */
const ringMix = x => { // 0 in the 50 ring, 1 in the 60 ring, blended across the gate
  const d = Math.abs(x) - SIDE_RING_END[0]; return clamp(d / 120 + .5, 0, 1);
};
function wallColors(z) { const f = ZFLOOR[z] || ZFLOOR[0], w = ZWALL[z + 1] || ZWALL[1]; return { brick: f, mortar: '#141011', top: w[1], face: w[0] }; }
const TEX = {};
function brickTex(z) { // a tile of back-wall bricks for one ring
  if (TEX[z]) return TEX[z];
  const A = art('side-wall-' + ZL[z]); if (A) return (TEX[z] = A);
  const c = document.createElement('canvas'); c.width = 64; c.height = 32; const g = c.getContext('2d'), C = wallColors(z);
  g.fillStyle = C.mortar; g.fillRect(0, 0, 64, 32);
  for (let r = 0; r < 4; r++) for (let i = -1; i < 4; i++) {
    const x = i * 20 + (r % 2 ? 10 : 0), y = r * 8, n = hash(i + 7 * z, r);
    g.fillStyle = C.brick[Math.floor(n * C.brick.length)]; g.fillRect(x + 1, y + 1, 18, 6);
    g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(x + 1, y + 1, 18, 1);
    if (z >= 1 && n > .8) { g.fillStyle = '#4a0c10'; g.fillRect(x + 3 + n * 10, y + 2, 2, 5); } // blood runs in the 60 ring
  }
  return (TEX[z] = c);
}
function drawBackground() {
  const L = sim.lv, cx = G.cam.x;
  ctx.fillStyle = '#050304'; ctx.fillRect(0, 0, LW, LH);
  // far arches, drifting slowly
  for (let i = Math.floor((cx * .35 - LW) / 90); i < (cx * .35 + LW) / 90; i++) {
    const x = Math.round(i * 90 - cx * .35 + LW / 2), [, fy] = toScreen(0, 0), top = fy - 190;
    ctx.fillStyle = '#0d090a'; ctx.fillRect(x - 6, top, 12, 190); ctx.beginPath(); ctx.arc(x + 45, top + 30, 39, Math.PI, 0); ctx.lineWidth = 8; ctx.strokeStyle = '#0d090a'; ctx.stroke();
  }
  // back wall bricks between ceiling and floor
  const [, y0] = toScreen(0, CEIL), [, y1] = toScreen(0, 0);
  for (let x = Math.floor((cx - LW / 2) / 64) * 64; x < cx + LW / 2 + 64; x += 64) {
    const z = Math.abs(x + 32) < SIDE_RING_END[0] ? 0 : 1, T = brickTex(z), [sx] = toScreen(x, 0);
    for (let y = y0; y < y1; y += 32) { if (T.img) drawFrame(ctx, T, Math.floor(hash(x, y) * T.frames.length), sx + 32, y + 32, 1); else ctx.drawImage(T, sx, y); }
  }
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, y0, LW, y1 - y0); // the back wall sits in shadow
  // torches and wall decor
  for (const t of L.torches) { const [sx, sy] = toScreen(t.x, t.y); if (sx < -20 || sx > LW + 20) continue; ctx.fillStyle = '#2a1a10'; ctx.fillRect(sx - 1, sy, 3, 8); const f = Math.sin(G.t * 13 + t.x) * 1.2; ctx.fillStyle = '#ff9a2a'; ctx.fillRect(sx - 2, sy - 4 + f, 5, 4); ctx.fillStyle = '#ffe08a'; ctx.fillRect(sx - 1, sy - 3 + f, 3, 2); }
  for (const d of L.decor) {
    const [sx, sy] = toScreen(d.x, 0); if (sx < -10 || sx > LW + 10) continue; const z = sideRing(d.x);
    if (d.k === 0) { ctx.fillStyle = '#cfc4a8'; ctx.fillRect(sx, sy - 3, 4, 3); ctx.fillStyle = '#111'; ctx.fillRect(sx + 1, sy - 2, 1, 1); } // skull
    else if (d.k === 1) { ctx.fillStyle = '#bfb49a'; ctx.fillRect(sx, sy - 1, 7, 1); } // bone
    else if (d.k === 2 && z >= 1) { const [, cy] = toScreen(0, CEIL); ctx.fillStyle = '#2a2224'; ctx.fillRect(sx, cy, 1, 20 + d.s * 40); ctx.fillStyle = '#5a1a1a'; ctx.fillRect(sx - 1, cy + 20 + d.s * 40, 3, 3); } // chains and hooks
  }
}
function drawSolids() {
  const L = sim.lv;
  for (const s of L.solids) {
    const [sx, sy] = toScreen(s.x, s.y); if (sx > LW || sx + s.w < 0) continue;
    if (s.floor) {
      for (let x = Math.max(sx, 0); x < Math.min(LW, sx + s.w); x += 1) {
        const wx = x + G.cam.x - LW / 2, z = Math.abs(wx) < SIDE_RING_END[0] ? 0 : 1, C = wallColors(z), n = hash(Math.floor(wx / 8), 3);
        ctx.fillStyle = C.top; ctx.fillRect(x, sy, 1, 2); ctx.fillStyle = C.face; ctx.fillRect(x, sy + 2, 1, LH - sy); if (n > .85) { ctx.fillStyle = '#0c0809'; ctx.fillRect(x, sy + 4 + n * 6, 1, 1); }
      }
      continue;
    }
    if (s.ceil) { ctx.fillStyle = '#0b0809'; ctx.fillRect(sx, sy, s.w, s.h); ctx.fillStyle = '#1e1617'; ctx.fillRect(sx, sy + s.h - 2, s.w, 2); continue; }
    const z = sideRing(s.x + s.w / 2), C = wallColors(z), A = art('side-block');
    if (A && !s.gate && !s.end) { ctx.save(); ctx.beginPath(); ctx.rect(sx, sy, s.w, s.h); ctx.clip(); for (let x = 0; x < s.w; x += A.w) for (let y = 0; y < s.h; y += A.h) drawFrame(ctx, A, 0, sx + x + A.w / 2, sy + y + A.h, 1); ctx.restore(); continue; }
    ctx.fillStyle = s.end ? '#1a1012' : C.face; ctx.fillRect(sx, sy, s.w, s.h);
    for (let y = sy + 6; y < sy + s.h; y += 7) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(sx, y, s.w, 1); }
    for (let y = sy; y < sy + s.h; y += 7) for (let x = sx + ((y - sy) / 7 % 2 ? 6 : 0); x < sx + s.w; x += 12) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x, y, 1, 7); }
    ctx.fillStyle = C.top; ctx.fillRect(sx, sy, s.w, 1); ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(sx + s.w - 1, sy, 1, s.h);
    if (s.end) { ctx.fillStyle = '#3a2a2c'; for (let y = 0; y < s.h; y += 10) ctx.fillRect(sx, sy + y, s.w, 2); }
  }
  for (const p of L.plats) {
    const [sx, sy] = toScreen(p.x, p.y); if (sx > LW || sx + p.w < 0) continue; const C = wallColors(p.z || 0);
    ctx.fillStyle = C.top; ctx.fillRect(sx, sy, p.w, 2); ctx.fillStyle = C.face; ctx.fillRect(sx, sy + 2, p.w, 3); ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(sx, sy + 5, p.w, 1);
    ctx.fillStyle = '#1a1214'; for (const x of [sx + 3, sx + p.w - 5]) { ctx.fillRect(x, sy + 5, 2, 4); }
  }
  // gate arches and their ring numbers
  for (const g of L.gates) {
    const [sx, sy] = toScreen(g.x, CEIL), [, gy] = toScreen(0, GATE_CLEAR); if (sx < -40 || sx > LW + 40) continue;
    ctx.fillStyle = '#2a1e20'; ctx.fillRect(sx - GATE_W / 2 - 6, sy, 6, LH); ctx.fillRect(sx + GATE_W / 2, sy, 6, LH);
    ctx.fillStyle = '#c9b8a0'; ctx.font = '10px VT323, monospace'; ctx.textAlign = 'center'; ctx.fillText(String(ZL[g.ring]), sx, gy - 6);
  }
  for (const s of L.solids) if (s.end) { const [sx] = toScreen(s.x + s.w / 2, 0), [, y] = toScreen(0, -90); if (sx > -40 && sx < LW + 40) { ctx.fillStyle = '#8a7a6a'; ctx.font = '10px VT323, monospace'; ctx.textAlign = 'center'; ctx.fillText('70', sx, y); ctx.fillText('sealed', sx, y + 9); } }
}

/* ---------- characters and monsters ---------- */
function animT(e, tag) { if (e.anim !== tag) { e.anim = tag; e.animT0 = G.t; } return G.t - e.animT0; }
const humanKeys = P => ['player-' + P.cls, 'player'];
function humanAnims(h) {
  if (h.slideT > 0) return ['slide', 'jump', 'walk'];
  if (!h.onGround) return ['jump', 'walk'];
  if (h.hurtT > 0) return ['hurt', 'idle'];
  if (h.swing > 0) return ['attack-' + h.weapon.type, 'attack', 'idle'];
  if (h.blocking) return ['block', 'idle'];
  return h.moving ? ['walk', 'idle'] : ['idle'];
}
function weaponArt(w) { const r = w.mg?.r; return firstArt(r ? [`weapon-${w.type}-${w.tier}-r${r}`, `weapon-${w.type}-r${r}`, `weapon-${w.type}-${w.tier}`, `weapon-${w.type}`] : [`weapon-${w.type}-${w.tier}`, `weapon-${w.type}`]); }
function drawHuman(h) {
  const [sx, sy] = toScreen(h.x, h.y), A = firstArt(humanKeys(h)), flip = h.face < 0, flash = h.flash > 0;
  let hand = [sx + h.face * 5, sy - 15];
  const armor = h.armor > 0 ? (h.amg?.r || 0) : null;
  if (A) {
    const names = humanAnims(h), tag = resolveTag(A, names), fi = tag ? frameAt(A, tag, animT(h, tag)) : 0;
    drawFrame(ctx, A, fi, sx, sy, 1, { flip, v: flash ? 'w' : '' });
    if (armor != null) { const ar = (armor && art(A.key + '.armor-r' + armor)) || art(A.key + '.armor'); if (ar) drawFrame(ctx, ar, Math.min(fi, ar.frames.length - 1), sx, sy, 1, { flip, outline: armor ? RAR_C[armor] : null }); }
    const hs = A.slices.hand; if (hs) { const k = hs.filter(k => k.frame <= fi).pop() || hs[0]; hand = [sx + (k.px - A.w / 2) * (flip ? -1 : 1), sy - (A.h - k.py)]; }
  } else {
    const spr = sprite('hum', h.pal, flash ? 'w' : ''), w = spr.width, hh = spr.height;
    ctx.save(); ctx.translate(sx, sy);
    if (h.slideT > 0) { ctx.rotate(h.face * 1.25); ctx.translate(0, 4); }
    else if (!h.onGround) ctx.scale(.94, 1.06);
    else if (h.moving) ctx.translate(0, -Math.abs(Math.sin(h.walk * 9)) * 1.5);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(spr, -w / 2, -hh, w, hh);
    if (armor != null) { const a = sprite('harm', 'arm' + armor, ''); if (armor) outline(a, -w / 2, -hh, w, hh, RAR_C[armor]); ctx.drawImage(a, -w / 2, -hh, w, hh); }
    ctx.restore();
    if (h.slideT > 0) return;
  }
  if (h.blocking) { ctx.fillStyle = 'rgba(200,220,255,.5)'; ctx.fillRect(sx + h.face * 8 - (h.face < 0 ? 2 : 0), sy - 26, 2, 18); }
  drawWeapon(h, hand[0], hand[1]);
}
const SIL = new WeakMap();
function outline(img, x, y, w, hh, c) { let m = SIL.get(img); if (!m) SIL.set(img, m = {}); if (!m[c]) { const k = document.createElement('canvas'); k.width = img.width; k.height = img.height; const g = k.getContext('2d'); g.drawImage(img, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = c; g.fillRect(0, 0, k.width, k.height); m[c] = k; } for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.drawImage(m[c], x + dx, y + dy, w, hh); }
function drawWeapon(h, hx, hy) {
  const w = h.weapon, Wd = WP[w.type], oc = w.mg ? RAR_C[w.mg.r] : null, ec = w.mg?.fx ? ELEM[w.mg.fx].c : null, col = TIER_C[w.tier];
  let ang = Wd.melee ? (h.face < 0 ? Math.PI : 0) : h.aim;
  const WA = weaponArt(w), swingTag = WA && Wd.melee && h.swing > 0 && WA.tags.swing;
  if (Wd.melee && h.swing > 0 && !swingTag) ang += h.face * (-1.7 + (1 - h.swing) * 2.6); // overhead to low, in front
  else if (Wd.melee) ang += h.face * -.9; // held up at rest
  if (ec) { ctx.shadowColor = ec; ctx.shadowBlur = 6; }
  if (WA) { const fi = swingTag ? (() => { const T = WA.tags.swing, n = T.to - T.from + 1; return T.from + Math.min(n - 1, Math.floor((1 - h.swing) * n)); })() : frameAt(WA, resolveTag(WA, ['idle']), G.t); drawFrame(ctx, WA, fi, hx, hy, 1, { rot: ang, flipY: Math.cos(ang) < 0, anchor: 'grip', outline: oc }); ctx.shadowBlur = 0; return; }
  const dx = Math.cos(ang), dy = Math.sin(ang);
  const draw = (c, add) => {
    const ln = (x1, y1, x2, y2, cc, lw) => { ctx.strokeStyle = c || cc; ctx.lineWidth = lw + add; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
    if (w.type === 'sword') { ln(hx - dx * 2, hy - dy * 2, hx + dx * 1, hy + dy * 1, '#3a2a1a', 1.5); ln(hx + dx - dy * 2, hy + dy + dx * 2, hx + dx + dy * 2, hy + dy - dx * 2, '#6b5a3a', 1); ln(hx + dx, hy + dy, hx + dx * 13, hy + dy * 13, col, 1.4); }
    else if (w.type === 'mace') { ln(hx - dx, hy - dy, hx + dx * 10, hy + dy * 10, '#5a3e22', 1.4); ctx.fillStyle = c || col; ctx.fillRect(hx + dx * 11 - 2 - add / 2, hy + dy * 11 - 2 - add / 2, 4 + add, 4 + add); }
    else if (w.type === 'bow') { ctx.strokeStyle = c || '#6b4a2a'; ctx.lineWidth = 1.4 + add; ctx.beginPath(); ctx.arc(hx, hy, 7, ang - 1.2, ang + 1.2); ctx.stroke(); ln(hx + Math.cos(ang - 1.2) * 7, hy + Math.sin(ang - 1.2) * 7, hx + Math.cos(ang + 1.2) * 7, hy + Math.sin(ang + 1.2) * 7, '#d8d0c0', .6); }
    else { ln(hx - dx * 6, hy - dy * 6, hx + dx * 11, hy + dy * 11, '#5a3e22', 1.4); ctx.fillStyle = c || ec || '#8fb8ff'; ctx.fillRect(hx + dx * 12 - 1.5 - add / 2, hy + dy * 12 - 1.5 - add / 2, 3 + add, 3 + add); }
  };
  ctx.lineCap = 'round';
  if (oc) { const sb = ctx.shadowBlur; ctx.shadowBlur = 0; draw(oc, 1.5); ctx.shadowBlur = sb; }
  draw(null, 0); ctx.shadowBlur = 0;
}
function mobAnims(m) { if (m.stun > .2) return ['stun', 'hurt', 'idle']; if (m.wind > 0) return ['windup', 'attack', 'idle']; if (m.flash > 0) return ['hurt', 'idle']; return m.moving ? ['walk', 'idle'] : ['idle']; }
function drawMob(m) {
  const [sx, sy] = toScreen(m.x, m.y), flip = m.face < 0, A = art(m.type), bob = m.float ? Math.sin(G.t * 3 + m.id) * 2 - 4 : 0;
  if (m.boss) { ctx.fillStyle = 'rgba(255,60,30,.18)'; ctx.beginPath(); ctx.ellipse(sx, sy - m.h / 2, m.w * 1.3, m.h * .7, 0, 0, TAU); ctx.fill(); }
  if (A) { const names = mobAnims(m), tag = resolveTag(A, names); drawFrame(ctx, A, tag ? frameAt(A, tag, animT(m, tag)) : 0, sx, sy + bob, m.boss ? 1.5 : 1, { flip, v: m.flash > 0 && !A.tags.hurt ? 'w' : '' }); }
  else {
    const spr = sprite(m.spr, m.pal, m.flash > 0 ? 'w' : ''), k = m.scale * (m.spr === 'beast' ? .8 : 1), w = spr.width * k, hh = spr.height * k;
    ctx.save(); ctx.translate(sx, sy + bob);
    if (m.wind > 0) ctx.rotate(-m.face * .25); else if (m.moving && !m.float) ctx.translate(0, -Math.abs(Math.sin(m.walk * 9)) * 1.2);
    if (flip) ctx.scale(-1, 1); ctx.drawImage(spr, -w / 2, -hh, w, hh); ctx.restore();
  }
  if (m.wind > 0) { ctx.fillStyle = '#ff3020'; ctx.fillRect(sx - 1, sy - m.h - 8, 2, 4); } // the tell: a red mark before it strikes
  const S = m.burn ? '#ff7a1a' : m.poison ? '#6dff3a' : m.chill > 0 ? '#9fe6ff' : null;
  if (S) { ctx.fillStyle = S; for (let i = 0; i < 3; i++) { const ph = (G.t * 2 + i / 3 + m.id * .1) % 1; ctx.globalAlpha = 1 - ph; ctx.fillRect(sx + Math.sin(i * 2 + G.t * 6) * 5, sy - m.h * (.2 + ph * .8), 2, 2); } ctx.globalAlpha = 1; }
  if (m.hp < m.maxHp) { const bw = Math.max(14, m.w * 1.6); ctx.fillStyle = '#1a0a0c'; ctx.fillRect(sx - bw / 2, sy - m.h - 5, bw, 2); ctx.fillStyle = m.boss ? '#ff7a2a' : '#c0202f'; ctx.fillRect(sx - bw / 2, sy - m.h - 5, bw * Math.max(0, m.hp / m.maxHp), 2); }
}
function drawCorpse(c) {
  const [sx, sy] = toScreen(c.x, c.y), age = sim.W.t - c.t, fade = age > 40 ? Math.max(0, 1 - (age - 40) / 10) : 1; if (fade <= 0 || sx < -40 || sx > LW + 40) return;
  ctx.globalAlpha = fade;
  if (c.ash) { const A = firstArt(c.keys); if (A && A.tags.death) drawFrame(ctx, A, frameAt(A, 'death', age), sx, sy, 1, { flip: c.face < 0 }); else drawAsh(c, sx, sy, age); ctx.globalAlpha = 1; return; }
  const A = art(c.type);
  if (A && A.tags.death) drawFrame(ctx, A, frameAt(A, 'death', age), sx, sy, 1, { flip: c.face < 0 });
  else { const spr = A ? null : sprite(c.spr, c.pal, 'd'), k = c.scale * (c.spr === 'beast' ? .8 : 1); ctx.save(); ctx.translate(sx, sy - 3); ctx.rotate(c.face * Math.PI / 2); if (spr) ctx.drawImage(spr, -spr.width * k / 2, -spr.height * k / 2, spr.width * k, spr.height * k); else drawFrame(ctx, A, 0, 0, A.h / 2, 1, { v: 'd' }); ctx.restore(); }
  ctx.globalAlpha = 1;
}
// Turning to ash, as in the main game: flare, grey, then crumble from the head down into a pile.
function seeded(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function drawAsh(c, sx, sy, age) {
  if (!c.ashB) {
    const A = firstArt(c.keys); let src;
    if (A) { const fi = frameAt(A, resolveTag(A, ['idle']), 0); src = document.createElement('canvas'); src.width = A.w + 8; src.height = A.h + 4; drawFrame(src.getContext('2d'), A, fi, src.width / 2, src.height, 1, { flip: c.face < 0 }); }
    else { const spr = sprite('hum', c.pal, ''); src = document.createElement('canvas'); src.width = spr.width; src.height = spr.height; const g = src.getContext('2d'); if (c.face < 0) { g.translate(spr.width, 0); g.scale(-1, 1); } g.drawImage(spr, 0, 0); if (c.armor != null) g.drawImage(sprite('harm', 'arm' + c.armor, ''), 0, 0); }
    const W2 = src.width, H2 = src.height, d = src.getContext('2d').getImageData(0, 0, W2, H2).data, R = seeded(c.seed), ps = [];
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
      const i = (y * W2 + x) * 4; if (d[i + 3] < 40) continue;
      const px = x - W2 / 2, py = y - H2, top = 1 - y / H2, th = .6 + (1 - top) * .95 + R() * .25, vx = px / W2 * 14 + (R() - .5) * 14, vy = -R() * 10, g = 150;
      const tl = (-vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, -py))) / g, lx = clamp(px + vx * tl, -W2 * .42, W2 * .42), ly = -(.3 + .7 * R()) * Math.max(0, 1 - Math.abs(lx) / (W2 * .42)) ** .8 * H2 * .22;
      ps.push({ px, py, r: d[i], g: d[i + 1], b: d[i + 2], ash: 64 + R() * 64, th, vx, vy, tl, lx, ly, flake: R() < .1, ember: R() < .14, ph: R() * TAU });
    }
    c.ashB = ps;
  }
  const base = ctx.globalAlpha, heat = clamp(age / .25, 0, 1), char = clamp((age - .25) / .45, 0, 1), mix = (a, b, t) => a + (b - a) * t;
  for (const p of c.ashB) {
    let x = p.px, y = p.py, al = 1;
    let r = mix(mix(p.r, 255, heat * .6), p.ash, char), g = mix(mix(p.g, 120, heat * .6), p.ash - 4, char), b = mix(mix(p.b, 40, heat * .6), p.ash - 8, char);
    if (p.ember && age < 4 && char > 0) { const k = (.5 + .5 * Math.sin(age * 14 + p.ph)) * (1 - clamp((age - 1.5) / 2.5, 0, 1)); r = mix(r, 255, k); g = mix(g, 140, k); b = mix(b, 50, k); }
    if (age > p.th) { const t = age - p.th; if (p.flake) { if (t > 1.4) continue; x += p.vx * .3 * t + Math.sin(t * 5 + p.ph) * 3; y -= t * 22; al = 1 - t / 1.4; } else if (t >= p.tl) { x = p.lx; y = p.ly; } else { x += p.vx * t; y += p.vy * t + 75 * t * t; } }
    ctx.globalAlpha = base * al; ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`; ctx.fillRect(Math.round(sx + x), Math.round(sy + y), 1, 1);
  }
  ctx.globalAlpha = base;
}
function drawItem(it) {
  const [sx, sy] = toScreen(it.x, it.y), r = (it.k === 'w' ? it.wp.mg?.r : it.mg?.r) || 0, oc = r ? RAR_C[r] : null, bob = Math.sin(G.t * 3 + it.id) * 1;
  if (r) { const g = ctx.createLinearGradient(0, sy - 34, 0, sy); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, oc + '55'); ctx.fillStyle = g; ctx.fillRect(sx - 3, sy - 34, 6, 34); }
  if (it.k === 'w') { const WA = weaponArt(it.wp); if (WA) { drawFrame(ctx, WA, 0, sx, sy - 3, 1, { rot: -.4, anchor: 'center', outline: oc }); return; } const c = it.wp.mg?.fx ? ELEM[it.wp.mg.fx].c : TIER_C[it.wp.tier]; if (oc) { ctx.fillStyle = oc; ctx.fillRect(sx - 7, sy - 4 + bob, 14, 3); } ctx.fillStyle = c; ctx.fillRect(sx - 6, sy - 3 + bob, 12, 1); ctx.fillStyle = '#5a3e22'; ctx.fillRect(sx - 7, sy - 3 + bob, 3, 1); }
  else if (it.k === 'armor') { const A = (r && art('item-armor-r' + r)) || art('item-armor'); if (A) { drawFrame(ctx, A, 0, sx, sy, 1, { outline: oc }); return; } ctx.fillStyle = ['#8d96a1', '#7d93bd', '#9a7fb8', '#d2a94a'][r]; ctx.fillRect(sx - 4, sy - 8 + bob, 8, 7); if (oc) { ctx.strokeStyle = oc; ctx.lineWidth = 1; ctx.strokeRect(sx - 4.5, sy - 8.5 + bob, 9, 8); } }
  else { const A = art(it.k === 'potH' ? 'item-potion-health' : 'item-potion-mana'); if (A) { drawFrame(ctx, A, 0, sx, sy, 1); return; } ctx.fillStyle = '#ccc'; ctx.fillRect(sx - 1, sy - 8 + bob, 2, 2); ctx.fillStyle = it.k === 'potH' ? '#e0313f' : '#3f7dff'; ctx.fillRect(sx - 2, sy - 6 + bob, 5, 5); }
}
function drawProj(p) {
  const [sx, sy] = toScreen(p.x, p.y), A = art('proj-' + (p.kind === 'orb' ? 'orb' : p.kind)), a = Math.atan2(p.vy, p.vx);
  if (A) { drawFrame(ctx, A, frameAt(A, null, G.t), sx, sy, 1, { rot: p.stuck ? p.stuckA ?? a : a, anchor: 'center' }); return; }
  if (p.kind === 'arrow') { if (p.stuck && p.stuckA === undefined) p.stuckA = a; const aa = p.stuck ? p.stuckA : a; ctx.strokeStyle = p.c; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(sx - Math.cos(aa) * 7, sy - Math.sin(aa) * 7); ctx.lineTo(sx, sy); ctx.stroke(); ctx.fillStyle = '#eee'; ctx.fillRect(sx - Math.cos(aa) * 7 - 1, sy - Math.sin(aa) * 7 - 1, 2, 2); }
  else { ctx.fillStyle = p.c; ctx.fillRect(sx - 2, sy - 2, 4, 4); ctx.fillStyle = '#fff'; ctx.fillRect(sx - 1, sy - 1, 2, 2); }
}
function drawFx(f) {
  const age = G.t - f.t0, [sx, sy] = toScreen(f.x, f.y);
  const A = art('fx-' + f.type); const life = { arc: .14, parry: .45, fire: .45, ice: .45, poison: .45, spark: .15, dust: .35, land: .3, fizzle: .25 }[f.type] || .3;
  if (age > life) return false; const k = age / life;
  if (A) { drawFrame(ctx, A, Math.min(A.frames.length - 1, Math.floor(k * A.frames.length)), sx, sy, f.r ? Math.max(.5, f.r * 2 / A.w) : 1, { flip: f.face < 0, anchor: 'center' }); return true; }
  if (f.type === 'arc') { ctx.strokeStyle = f.c; ctx.globalAlpha = 1 - k; ctx.lineWidth = 2; ctx.beginPath(); const a0 = f.face > 0 ? -1.3 : Math.PI + 1.3; ctx.arc(sx, sy, f.r * .8, Math.min(a0, a0 + f.face * 2.2 * (k + .3)), Math.max(a0, a0 + f.face * 2.2 * (k + .3))); ctx.stroke(); ctx.globalAlpha = 1; }
  else if (f.type === 'parry') { ctx.strokeStyle = '#ffd36b'; ctx.globalAlpha = 1 - k; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy, f.r * k, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
  else if (f.type === 'fire' || f.type === 'ice' || f.type === 'poison') { const c = ELEM[f.type].c; ctx.fillStyle = c; ctx.globalAlpha = (1 - k) * .6; ctx.beginPath(); ctx.arc(sx, sy, f.r * (.4 + k * .8), 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
  else if (f.type === 'dust' || f.type === 'land') { ctx.fillStyle = '#6a6058'; ctx.globalAlpha = 1 - k; for (let i = 0; i < 5; i++) ctx.fillRect(sx + (i - 2) * 3 * (1 + k * 2) - (f.face || 0) * k * 8, sy - 1 - k * 3, 2, 1); ctx.globalAlpha = 1; }
  else if (f.type === 'spark' || f.type === 'fizzle') { ctx.fillStyle = f.c || '#ffe8a0'; for (let i = 0; i < 4; i++) ctx.fillRect(sx + Math.cos(i * 1.7) * k * 8, sy + Math.sin(i * 1.7) * k * 8, 1, 1); }
  return true;
}

/* ---------- light and colour ---------- */
function drawLight() {
  const P = sim.W.player, d = dctx; d.globalCompositeOperation = 'source-over'; d.fillStyle = 'rgba(0,0,0,.93)'; d.fillRect(0, 0, LW, LH); d.globalCompositeOperation = 'destination-out';
  const L = (x, y, r, i) => { const [sx, sy] = toScreen(x, y); if (sx < -r || sx > LW + r) return; const g = d.createRadialGradient(sx, sy, 0, sx, sy, r); g.addColorStop(0, `rgba(0,0,0,${i})`); g.addColorStop(.6, `rgba(0,0,0,${i * .5})`); g.addColorStop(1, 'rgba(0,0,0,0)'); d.fillStyle = g; d.fillRect(sx - r, sy - r, r * 2, r * 2); };
  const torch = sim.sightLen() * .42;
  if (!P.dead) L(P.x + P.face * 20, P.y - 20, torch * (1 + Math.sin(G.t * 11) * .015), 1); else L(P.x, P.y - 10, 90, .9);
  for (const t of sim.lv.torches) L(t.x, t.y, 70 + Math.sin(G.t * 9 + t.x) * 3, .8);
  for (const p of sim.W.proj) if (!p.stuck) L(p.x, p.y, p.kind === 'arrow' ? 18 : 34, .6);
  for (const f of G.fx) if (['fire', 'ice', 'poison', 'parry'].includes(f.type)) L(f.x, f.y, 60, .7);
  for (const c of sim.W.corpses) if (c.ash && sim.W.t - c.t < 3) L(c.x, c.y - 8, 60, .9 * (1 - (sim.W.t - c.t) / 3));
  for (const it of sim.W.items) if (it.wp?.mg || it.mg) L(it.x, it.y - 6, 30, .6);
  d.globalCompositeOperation = 'source-over';
  lctx.drawImage(dark, 0, 0);
  // colour grade: grey in the 50 ring, blood creeping in through the 60
  const m = ringMix(G.cam.x);
  lctx.globalCompositeOperation = 'saturation'; lctx.fillStyle = `rgba(128,128,128,${.85 - m * .45})`; lctx.fillRect(0, 0, LW, LH);
  lctx.globalCompositeOperation = 'multiply'; lctx.fillStyle = `rgb(255,${255 - m * 70 | 0},${255 - m * 80 | 0})`; lctx.fillRect(0, 0, LW, LH);
  lctx.globalCompositeOperation = 'source-over';
}

/* ---------- HUD ---------- */
function text(s, x, y, size, c, align = 'left') { mctx.font = `${size}px VT323, monospace`; mctx.textAlign = align; mctx.fillStyle = '#000'; mctx.fillText(s, x + 1, y + 1); mctx.fillStyle = c; mctx.fillText(s, x, y); }
function bar(x, y, w, f, c) { mctx.fillStyle = '#1a0a0c'; mctx.fillRect(x, y, w, 8); mctx.fillStyle = c; mctx.fillRect(x, y, w * clamp(f, 0, 1), 8); mctx.strokeStyle = '#3a2224'; mctx.strokeRect(x - .5, y - .5, w + 1, 9); }
function drawHUD() {
  const P = sim.W.player, pad = 16;
  if (P.dead) { const k = clamp(1 - G.deathT / 2.4, 0, 1), [px, py] = toScreen(P.x, P.y - 10), g = mctx.createRadialGradient(px * PIX, py * PIX, 30, px * PIX, py * PIX, Math.max(W, H) * (.6 - .4 * k)); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${.5 + .4 * k})`); mctx.fillStyle = g; mctx.fillRect(0, 0, W, H); return; }
  bar(pad, pad, 180, P.hp / P.maxHp, '#c0202f'); bar(pad, pad + 13, 180, P.mana / P.maxMana, '#3f6dff'); bar(pad, pad + 26, 180, P.stam / P.maxStam, '#d8a02a');
  for (let i = 0; i < P.armorMax; i++) { mctx.fillStyle = i < P.armor ? (P.amg ? RAR_C[P.amg.r] : '#c9ced6') : '#2a2224'; mctx.fillRect(pad + i * 9, pad + 40, 7, 5); }
  const w = P.weapon, wc = w.mg ? RAR_C[w.mg.r] : TIER_C[w.tier];
  text(sim.wlabel(w), pad, pad + 66, 20, wc);
  text(`${IN.label('potH', IN.device, true)} health ${P.potH}   ${IN.label('potM', IN.device, true)} mana ${P.potM}`, pad, pad + 86, 18, '#c9b8a0');
  const z = sideRing(P.x); text(`${ZNAME[z]} · ${ZL[z]}`, W / 2, pad + 18, 26, z ? '#e07a6a' : '#c9c0b0', 'center');
  text(`Score ${P.score.toLocaleString('en-US')}`, W - pad, pad + 18, 26, '#ffd36b', 'right'); text(`Kills ${P.kills}`, W - pad, pad + 38, 19, '#d8cfb6', 'right');
  const boss = sim.W.mobs.find(m => m.boss && Math.abs(m.x - P.x) < 260);
  if (boss) { const bw = Math.min(420, W * .5); text(boss.name, W / 2, pad + 46, 20, '#ff9a5a', 'center'); bar(W / 2 - bw / 2, pad + 52, bw, boss.hp / boss.maxHp, '#ff6a2a'); }
  // the log
  const ls = G.logs.filter(l => G.t - l.t < 8); ls.forEach((l, i) => { mctx.globalAlpha = clamp(8 - (G.t - l.t), 0, 1); text(l.s, pad, H - pad - (ls.length - 1 - i) * 20, 19, l.c); }); mctx.globalAlpha = 1;
  const it = sim.nearestItem(); if (it) { const [sx, sy] = toScreen(it.x, it.y - 16); text(`[${IN.label('pickup', IN.device, true)}] ${it.k === 'w' ? sim.wlabel(it.wp) : it.k === 'armor' ? `${it.mg ? ['', 'Magic', 'Rare', 'Legendary'][it.mg.r] + ' ' : ''}Armor (${it.v} hits)` : it.k === 'potH' ? 'Health potion' : 'Mana potion'}`, sx * PIX, sy * PIX, 18, it.wp?.mg ? RAR_C[it.wp.mg.r] : it.mg ? RAR_C[it.mg.r] : '#e8dcc4', 'center'); }
  if (G.helpT > 0) { mctx.globalAlpha = clamp(G.helpT, 0, 1); text(IN.device === 'pad' ? 'Left stick run · A jump · B slide · RT attack · LT block · right stick aims' : 'A D run · Space jump · C slide · click attack · right-click block · mouse aims', W / 2, pad + 44, 19, '#c9b8a0', 'center'); mctx.globalAlpha = 1; }
  if (G.reticle != null) { const [px, py] = toScreen(P.x + Math.cos(G.reticle) * 60, P.y - P.h * .62 + Math.sin(G.reticle) * 60); mctx.strokeStyle = 'rgba(232,220,196,.8)'; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(px * PIX, py * PIX, 7, 0, TAU); mctx.stroke(); }
}

/* ---------- the frame ---------- */
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(.05, (now - lastT) / 1000); lastT = now;
  IN.poll(dt);
  if (sim && G) {
    if (state === 'play' || state === 'dead') {
      G.t += dt; G.helpT -= dt;
      if (G.stop > 0) G.stop -= dt; else sim.update(dt, state === 'play' ? readInput() : { mx: 0 });
      if (G.deathT > 0) { G.deathT -= dt; if (G.deathT <= 0 && state === 'play') showDead(); }
    }
    render(dt);
  }
  requestAnimationFrame(frame);
}
function render(dt) {
  const P = sim.W.player;
  // camera: leads a little the way you face, and rises when you climb
  G.cam.x += ((P.x + P.face * 40) - G.cam.x) * Math.min(1, dt * 4); G.cam.y += (Math.min(0, P.y + 30) * .6 - G.cam.y) * Math.min(1, dt * 3);
  G.shake = Math.max(0, G.shake - dt * 20); const shx = (Math.random() - .5) * G.shake, shy = (Math.random() - .5) * G.shake;
  ctx = lctx; ctx.setTransform(1, 0, 0, 1, Math.round(shx), Math.round(shy));
  drawBackground(); drawSolids();
  for (const d of G.decals) { const [sx, sy] = toScreen(d.x, d.y); ctx.fillStyle = d.c; ctx.globalAlpha = .7; ctx.fillRect(sx, sy, d.w, 1); } ctx.globalAlpha = 1;
  for (const c of sim.W.corpses) drawCorpse(c);
  for (const it of sim.W.items) drawItem(it);
  for (const m of sim.W.mobs) { const [sx] = toScreen(m.x, 0); if (sx > -40 && sx < LW + 40) drawMob(m); }
  if (!P.dead) drawHuman(P);
  for (const p of sim.W.proj) drawProj(p);
  G.fx = G.fx.filter(drawFx);
  // blood and particles
  for (const p of G.parts) { p.life -= dt; p.vy += 600 * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.y >= 0 && p.blood) { p.life = 0; if (G.decals.length < 300) G.decals.push({ x: p.x, y: 0, w: Math.ceil(p.s * 2), c: p.c }); } const [sx, sy] = toScreen(p.x, p.y); ctx.fillStyle = p.c; ctx.fillRect(sx, sy, Math.ceil(p.s), Math.ceil(p.s)); }
  G.parts = G.parts.filter(p => p.life > 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawLight();
  // upscale, then text and HUD at full resolution
  mctx.setTransform(DPR, 0, 0, DPR, 0, 0); mctx.imageSmoothingEnabled = false; mctx.drawImage(low, 0, 0, LW * PIX, LH * PIX);
  const vg = mctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.max(W, H) * .7); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.6)'); mctx.fillStyle = vg; mctx.fillRect(0, 0, W, H);
  for (const t of G.texts) { const age = G.t - t.t; if (age > 1.1) continue; const [sx, sy] = toScreen(t.x, t.y - age * 24); mctx.globalAlpha = clamp(1.1 - age, 0, 1); text(t.s, sx * PIX, sy * PIX, t.size + (t.big ? 6 : 0), t.c, 'center'); }
  mctx.globalAlpha = 1; G.texts = G.texts.filter(t => G.t - t.t < 1.1);
  drawHUD();
}
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).has('debug')) window.__side = { get sim() { return sim; }, get G() { return G; }, start };
