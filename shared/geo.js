// Ring geometry and movement. Pure functions so the server and the client's
// prediction move players in exactly the same way.
import { RAD, WH, DOORW, hyp, clamp, angDiff, zoneIdx } from './constants.js';

export function inDoor(doors, i, a, er) {
  for (const d of doors[i]) if (Math.abs(angDiff(a, d.a)) * RAD[i] < DOORW - er * .3) return true;
  return false;
}

export function wallResolve(e, doors) {
  let r = hyp(e.x, e.y); if (r < 1) return;
  const a = Math.atan2(e.y, e.x), pr = e.pr ?? r;
  for (let i = 1; i <= 6; i++) {
    const Wr = RAD[i], lim = e.rad + WH;
    if (Math.abs(r - Wr) < lim) {
      if (i < 6 && inDoor(doors, i, a, e.rad)) continue;
      r = Wr + (pr >= Wr ? 1 : -1) * lim;
    }
  }
  const mx = RAD[6] - WH - e.rad; if (r > mx) r = mx;
  e.x = Math.cos(a) * r; e.y = Math.sin(a) * r; e.pr = r;
}

export function moveEntity(e, dx, dy, doors) { e.pr = hyp(e.x, e.y); e.x += dx; e.y += dy; wallResolve(e, doors); }

export function clampBand(m) {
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

export const baseSpeed = h => (150 + h.stats.speed * 1.3) * (1 + .1 * (h.buffs?.fleet || 0));

// Player movement from an input {mx,my,sp}: walking, sprinting, sliding and jump arcs.
// Returns {landed, step} so the caller can add dust or count distance for stat gain.
export function humanMove(h, inp, dt, doors) {
  let landed = false;
  if (h.z > 0) { h.vz -= 1350 * dt; h.z += h.vz * dt; if (h.z <= 0) { h.z = 0; h.vz = 0; landed = true; } }
  h.slideCd = (h.slideCd || 0) - dt;
  const moving = !!(inp && (inp.mx || inp.my));
  h.moving = moving; h.sprinting = false;
  let step = 0;
  if (h.slideT > 0) {
    h.slideT -= dt; step = (150 + h.stats.speed * 1.3) * 2.7 * dt;
    moveEntity(h, h.slideX * step, h.slideY * step, doors); h.moving = true; h.walk = (h.walk || 0) + dt;
  } else if (moving) {
    const l = hyp(inp.mx, inp.my) || 1;
    h.sprinting = !!inp.sp && h.stam > 4;
    let spd = baseSpeed(h); if (h.sprinting) { spd *= 1.6; h.stam -= 20 * dt; }
    step = spd * dt; moveEntity(h, inp.mx / l * step, inp.my / l * step, doors); h.walk = (h.walk || 0) + dt;
  }
  return { landed, step };
}

export function startJump(h) { if (h.z > 0 || h.slideT > 0 || h.stam < 10) return false; h.vz = 430; h.z = .01; h.stam -= 10; return true; }
export function startSlide(h, inp) {
  if (h.slideT > 0 || h.slideCd > 0 || h.z > 0 || h.stam < 15) return false;
  let ux, uy;
  if (inp && (inp.mx || inp.my)) { const l = hyp(inp.mx, inp.my); ux = inp.mx / l; uy = inp.my / l; }
  else { ux = Math.cos(h.aim); uy = Math.sin(h.aim); }
  h.slideX = ux; h.slideY = uy; h.slideT = .36; h.slideCd = .9; h.stam -= 15; return true;
}
