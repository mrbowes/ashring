// Profile store for the proof of concept: kept in memory, so it resets when the server restarts.
// The next step swaps this for Firestore (same methods), written only by the server.
const store = new Map();   // name -> { cls, skills, stats, wep }
const allTime = new Map(); // name -> { k, pk, d, sk }

export const profiles = {
  get(name) { const p = store.get(name); return p ? structuredClone(p) : null; },
  set(name, p) { store.set(name, structuredClone(p)); },
  save(name, h) { store.set(name, { cls: h.cls, skills: { ...h.skills }, stats: { ...h.stats }, wep: h.pref }); },
  bump(name, field, sk) { const r = allTime.get(name) || { k: 0, pk: 0, d: 0, sk: '' }; r[field]++; r.sk = sk; allTime.set(name, r); },
  top(n) { return [...allTime.entries()].sort((a, b) => (b[1].k + b[1].pk * 5) - (a[1].k + a[1].pk * 5)).slice(0, n).map(([name, r]) => [name, r.sk, r.k, r.pk, r.d]); },
};
