// Ring geometry, doorways, obstacles and movement. Pure functions so the server and the
// client's prediction build the same world from one seed and move players the same way.
import { RAD, WH, DOORW, DOORS, ZOBS, OBS_DENSITY, TAU, hyp, clamp, angDiff, zoneIdx } from './constants.js';

/* ---------- seeded world layout ---------- */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const CELL = 256;
const cellKey = (cx, cy) => cx * 100003 + cy;

// Doorways and cover obstacles for one wipe. Same seed, same world, on every machine.
export function buildGeo(seed) {
  const rng = mulberry32(seed), doors = [null];
  for (let i = 1; i <= 5; i++) {
    const n = DOORS[i], a0 = rng() * TAU, step = TAU / n;
    doors[i] = []; for (let k = 0; k < n; k++) doors[i].push({ a: a0 + k * step + (rng() - .5) * step * .5 });
  }
  const obs = [], grid = new Map();
  const add = o => { obs.push(o); const cx = Math.floor(o.x / CELL), cy = Math.floor(o.y / CELL); const k = cellKey(cx, cy); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o); };
  const nearDoor = (x, y) => { for (let i = 1; i <= 5; i++) for (const d of doors[i]) if (hyp(x - Math.cos(d.a) * RAD[i], y - Math.sin(d.a) * RAD[i]) < 190) return true; return false; };
  for (let z = 0; z < 6; z++) {
    const r0 = RAD[z] + WH + 60, r1 = RAD[z + 1] - WH - 60, area = Math.PI * (r1 * r1 - r0 * r0), n = Math.round(area / OBS_DENSITY), kinds = ZOBS[z];
    for (let q = 0, tries = 0; q < n && tries < n * 8; tries++) {
      const r = Math.sqrt(r0 * r0 + rng() * (r1 * r1 - r0 * r0)), a = rng() * TAU, x = Math.cos(a) * r, y = Math.sin(a) * r;
      const kind = kinds[Math.floor(rng() * kinds.length)], rad = kind.r[0] + rng() * (kind.r[1] - kind.r[0]), v = rng();
      if (z === 0 && r < 230) continue;          // keep the spawn clear
      if (nearDoor(x, y)) continue;              // keep doorways open
      if (queryObs({ grid }, x, y, rad + 90).length) continue; // leave walking gaps
      add({ id: obs.length, x, y, r: rad, k: kind.k, z, v }); q++;
    }
  }
  return { seed, doors, obs, grid };
}

export function queryObs(geo, x, y, range) {
  const out = [], g = geo.grid; if (!g) return out;
  const c0 = Math.floor((x - range - 60) / CELL), c1 = Math.floor((x + range + 60) / CELL), r0 = Math.floor((y - range - 60) / CELL), r1 = Math.floor((y + range + 60) / CELL);
  for (let cx = c0; cx <= c1; cx++) for (let cy = r0; cy <= r1; cy++) { const a = g.get(cellKey(cx, cy)); if (a) for (const o of a) if (hyp(o.x - x, o.y - y) < range + o.r) out.push(o); }
  return out;
}

// Push a round body out of any obstacle it overlaps. A small sideways nudge stops head-on sticking.
export function resolveObs(e, geo) {
  for (const o of queryObs(geo, e.x, e.y, e.rad)) {
    const dx = e.x - o.x, dy = e.y - o.y, d = hyp(dx, dy) || .01, min = e.rad + o.r;
    if (d < min) { const nx = dx / d, ny = dy / d, side = (e.id || 0) % 2 ? 1.5 : -1.5; e.x = o.x + nx * min - ny * side; e.y = o.y + ny * min + nx * side; }
  }
}

export function blockedByObs(geo, x, y, r) { return queryObs(geo, x, y, r).some(o => hyp(o.x - x, o.y - y) < o.r + r); }

/* ---------- walls ---------- */
export function inDoor(doors, i, a, er) {
  for (const d of doors[i]) if (Math.abs(angDiff(a, d.a)) * RAD[i] < DOORW - er * .3) return true;
  return false;
}

export function wallResolve(e, geo) {
  if (geo.grid) resolveObs(e, geo);
  let r = hyp(e.x, e.y); if (r < 1) return;
  const a = Math.atan2(e.y, e.x), pr = e.pr ?? r;
  for (let i = 1; i <= 6; i++) {
    const Wr = RAD[i], lim = e.rad + WH;
    if (Math.abs(r - Wr) < lim) {
      if (i < 6 && inDoor(geo.doors, i, a, e.rad)) continue;
      r = Wr + (pr >= Wr ? 1 : -1) * lim;
    }
  }
  const mx = RAD[6] - WH - e.rad; if (r > mx) r = mx;
  e.x = Math.cos(a) * r; e.y = Math.sin(a) * r; e.pr = r;
}

export function moveEntity(e, dx, dy, geo) { e.pr = hyp(e.x, e.y); e.x += dx; e.y += dy; wallResolve(e, geo); }

export function clampBand(m, geo) {
  if (geo) resolveObs(m, geo);
  const r = hyp(m.x, m.y), lo = m.z ? RAD[m.z] + WH + m.rad : 0, hi = RAD[m.z + 1] - WH - m.rad;
  if (r < lo || r > hi) { const a = Math.atan2(m.y, m.x), nr = clamp(r, lo, hi); m.x = Math.cos(a) * nr; m.y = Math.sin(a) * nr; }
}

export function steer(e, tx, ty) {
  let vx = tx - e.x, vy = ty - e.y;
  const r = hyp(e.x, e.y), ze = zoneIdx(r), zt = zoneIdx(hyp(tx, ty));
  if (ze !== zt && r > 30) {
    const a = Math.atan2(e.y, e.x), da = angDiff(Math.atan2(ty, tx), a);
    if (Math.abs(da) * r > DOORW * .45) {
      const s = Math.sign(da), mid = (RAD[ze] + RAD[ze + 1]) / 2;
      vx = -Math.sin(a) * s + Math.cos(a) * (mid - r) * .004; vy = Math.cos(a) * s + Math.sin(a) * (mid - r) * .004;
    }
  }
  const l = hyp(vx, vy) || 1; return [vx / l, vy / l];
}

/* ---------- player movement ---------- */
// Magic armor adds walk speed; an ice weapon's chill slows by 40%.
export const baseSpeed = h => (150 + h.stats.speed * 1.3) * (1 + .1 * (h.buffs?.fleet || 0)) * (1 + (h.gear?.mv || 0) / 100) * (h.chill > 0 ? .6 : 1);

// Movement from an input {mx,my,sp,bl}: walking, sprinting, blocking, sliding and jump arcs.
export function humanMove(h, inp, dt, geo) {
  let landed = false;
  if (h.z > 0) { h.vz -= 1350 * dt; h.z += h.vz * dt; if (h.z <= 0) { h.z = 0; h.vz = 0; landed = true; } }
  h.slideCd = (h.slideCd || 0) - dt;
  const moving = !!(inp && (inp.mx || inp.my));
  h.moving = moving; h.sprinting = false;
  let step = 0;
  if (h.slideT > 0) {
    h.slideT -= dt; step = (150 + h.stats.speed * 1.3) * 2.7 * dt;
    moveEntity(h, h.slideX * step, h.slideY * step, geo); h.moving = true; h.walk = (h.walk || 0) + dt;
  } else if (moving) {
    const l = hyp(inp.mx, inp.my) || 1;
    h.sprinting = !!inp.sp && h.stam > 4 && !h.blocking;
    let spd = baseSpeed(h); if (h.sprinting) { spd *= 1.6; h.stam -= 20 * dt; } if (h.blocking) spd *= .5;
    step = spd * dt; moveEntity(h, inp.mx / l * step, inp.my / l * step, geo); h.walk = (h.walk || 0) + dt;
  }
  return { landed, step };
}

export function startJump(h) { if (h.z > 0 || h.slideT > 0 || h.blocking || h.stam < 10) return false; h.vz = 430; h.z = .01; h.stam -= 10; return true; }
export function startSlide(h, inp) {
  if (h.slideT > 0 || h.slideCd > 0 || h.z > 0 || h.blocking || h.stam < 15) return false;
  let ux, uy;
  if (inp && (inp.mx || inp.my)) { const l = hyp(inp.mx, inp.my); ux = inp.mx / l; uy = inp.my / l; }
  else { ux = Math.cos(h.aim); uy = Math.sin(h.aim); }
  h.slideX = ux; h.slideY = uy; h.slideT = .36; h.slideCd = .9; h.stam -= 15; return true;
}

// Block and parry tuning, shared so the client can show the same windows.
export const BLOCK = { tapCost: 8, drain: 6, minStam: 5, reduce: .8, staminaPerDmg: .5, arc: 1.25, parryWindow: .22, parryRadius: 190, parryKnock: 120, guardBreak: .8 };
