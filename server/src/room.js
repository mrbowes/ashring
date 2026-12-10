import { Room } from '@colyseus/core';
import { createSim, validateBuild } from '../../shared/sim.js';
import { topSkills, clamp } from '../../shared/constants.js';
import { profiles } from './profiles.js';
import { rooms, statusChanged } from './status.js';

const TICK_MS = 50;          // 20 simulation ticks per second
const VIEW = 1100;           // send entities within this distance of each player
const ITEM_VIEW = 900;
const r = v => Math.round(v);
const f2 = v => Math.round(v * 100) / 100;

export class AshRoom extends Room {
  maxClients = 50;

  onCreate(options) {
    this.diff = clamp(options?.diff ?? 1, 0, 2);
    this.fast = process.env.FAST_SKILLS === '1';
    this.events = [];
    this.byClient = new Map();
    const pos = (x, y, e) => this.events.push({ x, y, e });
    const priv = (h, e) => { if (h.isPlayer) this.events.push({ h, e }); };
    const env = {
      log: (h, s, c) => priv(h, ['log', s, c]),
      ann: (s, c) => this.events.push({ g: 1, e: ['ann', s, c] }),
      text: (x, y, z, s, c, size) => pos(x, y, ['tx', r(x), r(y), r(z), String(s), c, size]),
      hit: (e, amt, dir) => pos(e.x, e.y, ['hit', e.id, r(e.x), r(e.y), amt, dir == null ? null : f2(dir)]),
      death: e => pos(e.x, e.y, ['die', e.id, r(e.x), r(e.y)]),
      fx: fx => { const x = fx.x ?? fx.pts[0][0], y = fx.y ?? fx.pts[0][1]; if (fx.pts) fx = { ...fx, pts: fx.pts.map(p => [r(p[0]), r(p[1])]) }; pos(x, y, ['fx', fx]); },
      sfx: (n, x, y) => pos(x, y, ['sfx', n, r(x), r(y)]),
      me: (h, t, v) => priv(h, ['me', t, v]),
      pick: (h, ids) => priv(h, ['pick', ids]),
      died: (h, k) => priv(h, ['died', k]),
      spark: (x, y, c) => pos(x, y, ['spark', r(x), r(y), c]),
      wiped: () => { this.wiped = true; statusChanged(); },
      score: h => { const r = profiles.score(h, this.sim.W.wipeId); if (r) statusChanged(); return r; },
      diff: () => this.diff,
      fast: () => this.fast,
    };
    this.sim = createSim(env, { bots: Number(process.env.BOTS ?? 4) });
    this.setMetadata({ name: options?.roomName || 'Crypt of Ash' });
    rooms.add(this); statusChanged();

    this.onMessage('in', (client, m) => {
      const h = this.byClient.get(client.sessionId); if (!h || !m) return;
      const mx = clamp(+m.mx || 0, -1, 1), my = clamp(+m.my || 0, -1, 1);
      h.input = { mx, my, sp: m.sp ? 1 : 0, at: m.at ? 1 : 0, bl: m.bl ? 1 : 0, a: Number.isFinite(+m.a) ? +m.a : h.input.a, tx: +m.tx || 0, ty: +m.ty || 0 };
    });
    this.onMessage('act', (client, m) => {
      const h = this.byClient.get(client.sessionId); if (!h || !m) return;
      this.sim.act(h, String(m.a), m.v);
    });
    this.onMessage('board', client => client.send('board', this.board()));
    this.setSimulationInterval(dt => this.tick(Math.min(dt, 100) / 1000), TICK_MS);
  }

  onJoin(client, options = {}) {
    const name = String(options.name || 'Wanderer').replace(/[^\p{L}\p{N} _'-]/gu, '').trim().slice(0, 16) || 'Wanderer';
    const guest = !!options.guest;
    const build = validateBuild(options);
    // Returning (non-guest) names keep the skills the server has for them. The client cannot raise them.
    const saved = guest ? null : profiles.get(name);
    const prof = saved || { cls: build.cls, skills: build.skills, stats: build.stats, wep: build.wep };
    if (!guest && !saved) profiles.set(name, prof);
    const h = this.sim.addPlayer({ name, cls: prof.cls, skills: prof.skills, stats: prof.stats, wep: WP_OK(options.wep) || prof.wep, meta: { guest } });
    this.byClient.set(client.sessionId, h);
    client.send('world', this.worldMsg(h));
    statusChanged();
  }

  onLeave(client) {
    const h = this.byClient.get(client.sessionId); if (!h) return;
    if (!h.meta?.guest) profiles.save(h.name, { ...h, ...this.sim.baseOf(h) }); // without gear bonuses
    this.sim.removePlayer(h); this.byClient.delete(client.sessionId);
    statusChanged();
  }

  onDispose() { rooms.delete(this); statusChanged(); }

  worldMsg(h) { const W = this.sim.W; return { id: h.id, name: h.name, seed: W.seed, doors: W.doors.slice(1).map(ds => ds.map(d => f2(d.a))), t: W.t, wipeAt: W.wipeAt, wiped: !!this.wiped }; }

  board() {
    const W = this.sim.W;
    return {
      wipe: W.humans.map(h => [h.name, topSkills(h), h.score, h.kills, h.pk, h.isPlayer ? 1 : 0]).sort((a, b) => b[2] - a[2]),
      all: profiles.top(),
    };
  }

  tick(dt) {
    this.sim.update(dt);
    if (this.wiped) { for (const c of this.clients) { const h = this.byClient.get(c.sessionId); if (h) c.send('world', this.worldMsg(h)); } this.wiped = false; }
    for (const c of this.clients) { const h = this.byClient.get(c.sessionId); if (h) c.send('snap', this.snap(h)); }
    this.events = [];
  }

  snap(me) {
    const W = this.sim.W, near = (e, R = VIEW) => Math.abs(e.x - me.x) < R && Math.abs(e.y - me.y) < R;
    const hs = [], ms = [], ps = [], its = [], ev = [];
    for (const o of W.humans) {
      if (o !== me && !near(o)) continue;
      hs.push([o.id, r(o.x), r(o.y), f2(o.aim), r(o.z || 0), o.slideT > 0 ? f2(Math.atan2(o.slideY, o.slideX)) : null, o.moving ? 1 : 0, o.dead ? 1 : 0,
        f2(o.hp / o.maxHp), f2(o.swing), o.weapon.type, o.weapon.tier, o.blades > 0 ? 1 : 0, o.name, o.pal, o.cls, o.isPlayer ? 1 : 0, o.blocking ? 1 : 0,
        o.weapon.mg ? o.weapon.mg.r : 0, o.weapon.mg?.fx || 0, o.armor > 0 ? 1 + (o.amg?.r || 0) : 0, status(o)]);
    }
    for (const m of W.mobs) {
      if (!near(m)) continue;
      ms.push([m.id, m.type, r(m.x), r(m.y), f2(m.hp / m.maxHp), m.armorMax ? f2(m.armor / m.armorMax) : 0, f2(Math.max(0, m.wind)), m.stun > 0 ? 1 : 0, m.boss ? m.name : 0, f2(m.dx || 1), f2(m.dy || 0), m.moving ? 1 : 0, status(m)]);
    }
    for (const p of W.proj) if (near(p)) ps.push([p.id, r(p.x), r(p.y), r(p.vx), r(p.vy), p.type, p.c]);
    for (const it of W.items) if (near(it, ITEM_VIEW)) its.push([it.id, it.k, r(it.x), r(it.y), it.w ? it.w.type : 0, it.w ? it.w.tier : 0, it.w ? it.w.lvl : 0, it.v || 0, it.w ? it.w.mg || 0 : it.mg || 0]);
    for (const e of this.events) { if (e.h ? e.h === me : e.g || near(e)) ev.push(e.e); }
    const b = me.buffs;
    return {
      t: f2(W.t), h: hs, m: ms, p: ps, i: its, e: ev,
      you: { id: me.id, hp: f2(me.hp), maxHp: me.maxHp, mana: f2(me.mana), maxMana: me.maxMana, stam: f2(me.stam), maxStam: me.maxStam,
        armor: me.armor, armorMax: me.armorMax, potH: me.potH, potM: me.potM, w: me.weapon, cd: f2(me.cd), spCd: f2(me.spCd), rCd: f2(me.rCd),
        rAb: me.rAb, buffs: { might: b.might, haste: b.haste, fleet: b.fleet, manaT: f2(b.manaT), regenT: f2(b.regenT) }, blades: f2(me.blades),
        gear: me.gear, gb: me.gearBon, amg: me.amg, chill: f2(Math.max(0, me.chill || 0)), score: me.score, kills: me.kills, pk: me.pk, deaths: me.deaths, dead: me.dead ? 1 : 0, kp: me.killProg, kt: me.killsTo, sk: me.skills, st: me.stats, boons: me.boons },
    };
  }
}

// Burning, poisoned and chilled, as bits 1, 2 and 4.
const status = e => (e.burn ? 1 : 0) | (e.poison ? 2 : 0) | (e.chill > 0 ? 4 : 0);
const WP_OK = w => (['sword', 'mace', 'staff', 'bow'].includes(w) ? w : null);
