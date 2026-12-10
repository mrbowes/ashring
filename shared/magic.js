// Magic weapons and armor: rarity, random properties and names. See docs/GAME_RULES.md, "Magic weapons and armor".
// Rarity 1 = Magic (blue), 2 = Rare (purple), 3 = Legendary (gold). Rings are counted from 0 (the 50 ring).
import { SKILLS, STATS, STN, SKN, WP } from './constants.js';

export const RAR_N = ['', 'Magic', 'Rare', 'Legendary'];
export const RAR_C = [null, '#4d9bff', '#b65cff', '#ffc533'];
// Share of weapon and armor drops at each rarity, and the first ring it can drop in (0 = 50 ring, never).
export const RAR_CHANCE = [0, .20, .10, .05];
export const RAR_RING = [0, 1, 2, 3];
// Fire, ice and poison weapons. `proc` is the chance a hit sets off the effect.
export const ELEM = {
  fire: { n: 'Fire', of: 'of Flame', c: '#ff7a1a' },
  ice: { n: 'Ice', of: 'of Frost', c: '#8fe3ff' },
  poison: { n: 'Poison', of: 'of Venom', c: '#7dff4a' },
};
export const ELEM_TUNING = {
  proc: [0, 0, .3, .45],        // chance per hit, by rarity
  burst: [0, 0, .5, .8],        // burst damage, as a share of the hit
  radius: [0, 0, 55, 75],       // burst radius
  burnDps: [0, 0, .22, .35],    // fire: damage per second (share of the hit) for 3 s
  poisonDps: [0, 0, .16, .26],  // poison: damage per second (share of the hit) for 5 s
  burnTime: 3, poisonTime: 5, chill: [2, 3], chillSlow: .4,
};
export const REGEN_N = { hp: 'of Mending', mp: 'of Insight' };

const rr = (a, b) => a + Math.random() * (b - a);
const ri = (a, b) => Math.floor(rr(a, b + 1));
const pickOne = a => a[Math.floor(Math.random() * a.length)];

// Rarity for a weapon or armor drop in ring z. Minibosses roll three times and keep the best.
export function rollRarity(z, boss = false) {
  let best = 0;
  for (let i = 0; i < (boss ? 3 : 1); i++) {
    const r = Math.random();
    let got = 0;
    if (r < RAR_CHANCE[3]) got = 3;
    else if (r < RAR_CHANCE[3] + RAR_CHANCE[2]) got = 2;
    else if (r < RAR_CHANCE[3] + RAR_CHANCE[2] + RAR_CHANCE[1]) got = 1;
    if (z < RAR_RING[got]) got = 0; // too close to the centre for this rarity: an ordinary item
    best = Math.max(best, got);
  }
  return best;
}

function someStats(n, lo, hi) { const out = {}, pool = STATS.slice(); for (let i = 0; i < n; i++) out[pool.splice(Math.floor(Math.random() * pool.length), 1)[0]] = ri(lo, hi); return out; }

// Properties are whole percentages (pow 8 = +8% damage) and whole points.
export function rollWeaponMagic(r) {
  if (!r) return null;
  const mg = { r };
  if (r < 3) { mg.pow = ri(5, 12); mg.spd = ri(5, 10); } else { mg.pow = ri(20, 35); mg.spd = ri(15, 25); }
  if (r === 1) mg.st = someStats(ri(1, 2), 2, 8);
  if (r >= 2) mg.fx = pickOne(Object.keys(ELEM));
  if (r === 3) { mg.st = someStats(1, 1, 20); mg.sk = { [pickOne(SKILLS)]: ri(1, 20) }; }
  return mg;
}
export function rollArmorMagic(r) {
  if (!r) return null;
  const mg = { r };
  if (r === 1) { mg.def = ri(3, 6); mg.mv = ri(3, 6); mg.st = someStats(ri(1, 2), 2, 8); }
  if (r === 2) { mg.def = ri(5, 9); mg.mv = ri(4, 8); mg.reg = Math.random() < .5 ? 'hp' : 'mp'; mg.rv = mg.reg === 'hp' ? +rr(.6, 1).toFixed(1) : +rr(1, 2).toFixed(1); }
  if (r === 3) { mg.def = ri(12, 20); mg.mv = ri(10, 16); mg.reg = Math.random() < .5 ? 'hp' : 'mp'; mg.rv = mg.reg === 'hp' ? +rr(2, 3.5).toFixed(1) : +rr(3, 5).toFixed(1); }
  return mg;
}

export const weaponName = w => {
  const base = WP[w.type].names[w.tier], mg = w.mg;
  return (mg ? RAR_N[mg.r] + ' ' : '') + base + (mg?.fx ? ' ' + ELEM[mg.fx].of : '') + (w.lvl ? ' +' + w.lvl : '');
};
export const armorName = (v, mg) => (mg ? RAR_N[mg.r] + ' ' : '') + 'Armor' + (mg?.reg ? ' ' + REGEN_N[mg.reg] : '') + ` (${v} hits)`;

// One line per property, for the character sheet and pick-up messages.
export function describeMagic(mg, kind) {
  if (!mg) return [];
  const out = [], bon = (o, names) => { for (const k in o || {}) out.push(`+${o[k]} ${names[k]}`); };
  if (kind === 'w') {
    out.push(`+${mg.pow}% damage`, `+${mg.spd}% attack speed`);
    if (mg.fx) out.push(`${ELEM[mg.fx].n}: ${mg.fx === 'ice' ? 'burst and slow' : mg.fx === 'fire' ? 'burst and burn' : 'burst and poison'} (${Math.round(ELEM_TUNING.proc[mg.r] * 100)}% of hits)`);
  } else {
    out.push(`+${mg.def}% defense`, `+${mg.mv}% walk speed`);
    if (mg.reg) out.push(`+${mg.rv} ${mg.reg === 'hp' ? 'health' : 'mana'} a second`);
  }
  bon(mg.st, STN); bon(mg.sk, SKN);
  return out;
}

// Keeps only well-formed magic properties (from the network or old saves).
export function cleanMagic(mg) {
  if (!mg || typeof mg !== 'object' || !(mg.r >= 1 && mg.r <= 3)) return null;
  const n = v => Number.isFinite(+v) ? +v : 0, map = (o, keys) => { const out = {}; for (const k in o || {}) if (keys.includes(k)) out[k] = n(o[k]); return out; };
  const c = { r: mg.r | 0 };
  for (const k of ['pow', 'spd', 'def', 'mv', 'rv']) if (mg[k] != null) c[k] = n(mg[k]);
  if (ELEM[mg.fx]) c.fx = mg.fx;
  if (mg.reg === 'hp' || mg.reg === 'mp') c.reg = mg.reg;
  if (mg.st) c.st = map(mg.st, STATS);
  if (mg.sk) c.sk = map(mg.sk, SKILLS);
  return c;
}
