// Side-scroller prototype: level layout and platform physics.
// The world is a long strip seen from the side. x = 0 is the middle of the 50 ring; the rings run outward
// to the left and right, through a gate at each boundary. y grows downward and the floor is at y = 0.
// Units are art pixels (one game pixel), so a character is about 12 wide and 30 tall.
import { mulberry32 } from '../geo.js';

// Where each ring ends, measured from the middle. The prototype has the 50 and 60 rings; the gate to
// the 70 ring is sealed.
export const SIDE_RING_END = [420, 2500];
export const CEIL = -230;        // crypt ceiling
export const GATE_W = 26;        // thickness of a gate arch
export const GATE_CLEAR = -64;   // gate arches come down to here, so you pass underneath
export const GRAV = 1500, JUMP_V = 470, MOB_JUMP_V = 400, MAX_FALL = 900;

export const sideRing = x => { const d = Math.abs(x); for (let i = 0; i < SIDE_RING_END.length; i++) if (d < SIDE_RING_END[i]) return i; return SIDE_RING_END.length - 1; };

// Solids are boxes { x, y, w, h } (top-left corner). Platforms are one-way ledges { x, y, w }: you can
// jump up through them and stand on them, and drop through with down + jump.
export function buildLevel(seed) {
  const R = mulberry32(seed >>> 0 || 1), rr = (a, b) => a + R() * (b - a);
  const L = SIDE_RING_END[SIDE_RING_END.length - 1];
  const solids = [], plats = [], torches = [], decor = [], gates = [];
  solids.push({ x: -L - 400, y: 0, w: 2 * L + 800, h: 400, floor: 1 });            // floor
  solids.push({ x: -L - 400, y: CEIL - 200, w: 2 * L + 800, h: 200, ceil: 1 });     // ceiling
  solids.push({ x: -L - 40, y: CEIL, w: 40, h: -CEIL, end: 1 });                    // sealed gates to the 70 ring
  solids.push({ x: L, y: CEIL, w: 40, h: -CEIL, end: 1 });
  for (const s of [-1, 1]) for (let i = 0; i < SIDE_RING_END.length - 1; i++) {
    const gx = s * SIDE_RING_END[i];
    gates.push({ x: gx, ring: i + 1 });
    solids.push({ x: gx - GATE_W / 2, y: CEIL, w: GATE_W, h: GATE_CLEAR - CEIL, gate: 1 });
  }
  // Each side of each ring outside the 50: blocks to hide behind, ledges to climb, pillars.
  for (const s of [-1, 1]) for (let z = 1; z < SIDE_RING_END.length; z++) {
    const a = SIDE_RING_END[z - 1] + 90, b = SIDE_RING_END[z] - 60;
    let x = a;
    while (x < b - 60) {
      const kind = R();
      if (kind < .45) { // a block on the floor: cover, and a step up
        const w = rr(28, 90), h = rr(14, 52);
        solids.push(box(s, x, w, -h, h, z));
        if (R() < .5) plats.push(plat(s, x + rr(-30, w), -h - rr(46, 70), rr(50, 110), z));
        x += w + rr(70, 170);
      } else if (kind < .7) { // a ledge, sometimes two, stepping up
        const w = rr(60, 130), y = -rr(48, 78);
        plats.push(plat(s, x, y, w, z));
        if (R() < .45) plats.push(plat(s, x + rr(20, w), y - rr(44, 62), rr(50, 100), z));
        x += w + rr(60, 150);
      } else if (kind < .85) { // a pillar: full cover, jump over it from a run
        const w = rr(14, 22), h = rr(40, 60);
        solids.push(box(s, x, w, -h, h, z));
        x += w + rr(80, 180);
      } else x += rr(80, 160); // open floor
    }
  }
  // The 50 ring: a quiet hall with a couple of ledges.
  plats.push({ x: -150, y: -58, w: 90, z: 0 }, { x: 60, y: -58, w: 90, z: 0 });
  for (let x = -L + 60; x < L; x += rr(150, 230)) torches.push({ x, y: -120 - rr(0, 30) });
  for (let x = -L; x < L; x += rr(18, 60)) decor.push({ x, k: Math.floor(R() * 6), s: R() });
  return { seed, L, solids, plats, torches, decor, gates };
}
function box(s, x, w, y, h, z) { return { x: s > 0 ? x : -x - w, y, w, h, z }; }
function plat(s, x, y, w, z) { return { x: s > 0 ? x : -x - w, y, w, z }; }

const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
// An entity's box: feet at (x, y), so the box is centred on x and stands on y.
export const bodyBox = e => ({ x: e.x - e.w / 2, y: e.y - e.h, w: e.w, h: e.h });

// Moves e by its velocity for dt, sliding along solids and landing on ledges.
// Sets e.onGround, e.hitWall (-1 left, 1 right, 0) and e.landed (true on the frame it touches down).
export function moveBody(e, dt, lv) {
  const wasGround = e.onGround;
  e.vy = Math.min(MAX_FALL, e.vy + (e.float ? 0 : GRAV) * dt);
  // horizontal
  e.x += e.vx * dt; e.hitWall = 0;
  let b = bodyBox(e);
  for (const s of lv.solids) if (overlap(b, s)) {
    if (e.vx > 0) { e.x = s.x - e.w / 2 - .01; e.hitWall = 1; } else if (e.vx < 0) { e.x = s.x + s.w + e.w / 2 + .01; e.hitWall = -1; }
    else { e.x += (e.x < s.x + s.w / 2 ? -1 : 1) * 1; } // squeezed in: nudge out
    b = bodyBox(e);
  }
  // vertical
  const prevY = e.y; e.y += e.vy * dt; e.onGround = false; b = bodyBox(e);
  for (const s of lv.solids) if (overlap(b, s)) {
    if (e.vy > 0) { e.y = s.y; e.vy = 0; e.onGround = true; } else if (e.vy < 0) { e.y = s.y + s.h + e.h; e.vy = 0; }
    b = bodyBox(e);
  }
  if (e.vy >= 0 && !(e.dropT > 0)) for (const p of lv.plats) {
    if (e.x + e.w / 2 > p.x && e.x - e.w / 2 < p.x + p.w && prevY <= p.y + .5 && e.y >= p.y) { e.y = p.y; e.vy = 0; e.onGround = true; }
  }
  e.landed = e.onGround && !wasGround;
}

// The ledge e is standing on, if any (for dropping through).
export const onPlatform = (e, lv) => lv.plats.find(p => Math.abs(e.y - p.y) < .6 && e.x + e.w / 2 > p.x && e.x - e.w / 2 < p.x + p.w) || null;

// Is there a clear straight line between two points (solids block it; ledges don't)?
export function clearLine(lv, x1, y1, x2, y2) {
  const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 8);
  for (let i = 1; i < n; i++) {
    const x = x1 + (x2 - x1) * i / n, y = y1 + (y2 - y1) * i / n;
    for (const s of lv.solids) if (x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h) return false;
  }
  return true;
}
export const solidAt = (lv, x, y) => lv.solids.some(s => x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h);
