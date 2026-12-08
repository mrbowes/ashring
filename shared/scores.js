// Scoring and the leaderboard. Used by the simulation (points) and by both the server and the
// browser (keeping the top 10). See docs/GAME_RULES.md, "Score and leaderboard".
import { SKILLS } from './constants.js';

// Points for each monster in the 50 ring. Tougher monsters are worth more.
export const MOB_POINTS = { skeleton: 10, goblin: 10, archer: 15, zombie: 15, orc: 25, ghoul: 25, knight: 40, wraith: 40, imp: 40, troll: 75, demon: 100, dk: 120 };
// Multiplier by ring: 50, 60, 70, 80, 90, 100.
export const RING_POINTS = [1, 1.5, 2, 3, 4.5, 6];
export const BOSS_POINTS = 5;       // minibosses are worth 5× their kind
export const PK_PER_SKILL = 5;      // killing a player: 5 points per skill point they have
export const HOF_SIZE = 10;

export const mobPoints = m => Math.round((MOB_POINTS[m.type] || 10) * (RING_POINTS[m.z] || 1) * (m.boss ? BOSS_POINTS : 1));
export const skillTotal = h => SKILLS.reduce((a, s) => a + (h.skills[s] || 0), 0);
// Killing the same player again in one wipe is worth half as much each time, down to an eighth.
export const pkPoints = (victim, times = 0) => Math.max(1, Math.round(skillTotal(victim) * PK_PER_SKILL * Math.max(1 / 8, 0.5 ** times)));

// A character's three best skills, as [[skill, value], ...].
export const topThree = h => SKILLS.slice().sort((a, b) => h.skills[b] - h.skills[a]).slice(0, 3).map(s => [s, Math.floor(h.skills[s])]);

// The leaderboard: one entry per character per wipe, best score first, top 10 kept.
// Entries are { n: name, w: wipe id, s: score, k: top three skills, at: time }.
// Records (or raises) h's score for this wipe. Returns its place (1–10), or 0 if it's not on the board.
export function hofRecord(list, h, wipe) {
  let e = list.find(x => x.n === h.name && x.w === wipe);
  if (!e) {
    if (list.length >= HOF_SIZE && h.score <= list[list.length - 1].s) return 0;
    e = { n: h.name, w: wipe, s: 0, k: [], at: 0 };
    list.push(e);
  }
  e.s = h.score; e.k = topThree(h); e.at = Date.now();
  list.sort((a, b) => b.s - a.s || a.at - b.at); // ties go to whoever got there first
  list.length = Math.min(list.length, HOF_SIZE);
  return list.indexOf(e) + 1;
}

// Keeps only well-formed entries (for data read back from storage).
export function hofClean(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(e => e && typeof e.n === 'string' && Number.isFinite(e.s) && Array.isArray(e.k))
    .map(e => ({ n: e.n.slice(0, 20), w: String(e.w || ''), s: Math.max(0, Math.round(e.s)), k: e.k.filter(k => Array.isArray(k) && SKILLS.includes(k[0])).slice(0, 3).map(k => [k[0], Math.floor(+k[1] || 0)]), at: +e.at || 0 }))
    .sort((a, b) => b.s - a.s || a.at - b.at)
    .filter((e, i, all) => all.findIndex(o => o.n === e.n && o.w === e.w) === i) // one entry per character per wipe
    .slice(0, HOF_SIZE);
}
