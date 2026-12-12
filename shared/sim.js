// The authoritative game world. Runs on the server (multiplayer) or in the browser (solo).
// Anything visual or audible goes out through `env` hooks so the sim never touches the DOM.
import {
  TAU, rnd, ri, pick, clamp, hyp, angDiff, ZL, RAD, ZCOUNT, SKILLS, SKN, STN, WP, WTYPES, TIER_REQ, TIER_C, wname,
  MT, ZMOBS, BOSSPRE, PRESET, BOTNAMES, BOT_PALETTES, DIFF, RAB, BOONS, BOON_BY_ID, zoneIdx, zoneOf, sightLen, coneHalf,
  hitChance, dodge,
} from './constants.js';
import { mobPoints, pkPoints } from './scores.js';
import { rollRarity, rollWeaponMagic, rollArmorMagic, ELEM, ELEM_TUNING, RAR_C, describeMagic, armorName } from './magic.js';
import { inDoor, wallResolve, moveEntity, clampBand, steer, humanMove, startJump, startSlide, buildGeo, blockedByObs, BLOCK } from './geo.js';

export const WIPE_SECONDS = 7200;

const noop = () => {};
const ENV_DEFAULTS = { log: noop, ann: noop, text: noop, hit: noop, death: noop, fx: noop, sfx: noop, me: noop, pick: noop, died: noop, spark: noop, wiped: noop, diff: () => 1, fast: () => false };

export function createSim(envIn = {}, opts = {}) {
  const env = { ...ENV_DEFAULTS, ...envIn };
  let nextId = 1;
  const W = { t: 0, wipeAt: opts.wipeSeconds ?? WIPE_SECONDS, doors: [], mobs: [], humans: [], proj: [], items: [], spawnT: 0, bossT: 15, annKey: {} };
  const bots = opts.bots ?? 6;

  /* ---------- helpers ---------- */
  const players = () => W.humans.filter(h => h.isPlayer);
  const log = (h, s, c = '#d8cfb6') => { if (h && h.isPlayer) env.log(h, s, c); };
  const ann = (s, c = '#ff4d4d') => env.ann(s, c);
  const floatText = (e, s, c, size = 18) => env.text(e.x, e.y, 44 * (e.scale || 1), s, c, size);
  const sfx = (n, e) => env.sfx(n, e ? e.x : 0, e ? e.y : 0);
  const newDoors = () => { W.seed = (Math.random() * 2 ** 31) | 0; W.wipeId = Date.now().toString(36) + '-' + W.seed.toString(36); W.geo = buildGeo(W.seed); W.doors = W.geo.doors; };
  const mv = (e, dx, dy) => moveEntity(e, dx, dy, W.geo);

  /* ---------- entities ---------- */
  function recalc(h) { const s = h.stats; h.maxHp = 80 + s.str * 1.2; h.maxMana = 30 + s.int * 1.4; h.maxStam = 60 + s.dex * .5 + s.str * .3; }
  function respawnHuman(h, wtype) {
    h.dead = false; h.rad = 14; const a = rnd(TAU), r = rnd(30, 130); h.x = Math.cos(a) * r; h.y = Math.sin(a) * r; h.pr = r;
    h.weapon = { type: wtype || h.pref || 'sword', tier: 0, lvl: 0 }; h.potH = 2; h.potM = 1; h.armor = h.armorMax = 6; h.amg = null;
    h.buffs = { might: 0, haste: 0, fleet: 0, manaT: 0, regenT: 0 }; h.rAb = null; h.blades = 0; h.bladeA = 0; h.bladeT = 0;
    h.burn = h.poison = null; h.chill = 0; applyGear(h); h.hp = h.maxHp; h.mana = h.maxMana; h.stam = h.maxStam;
    h.cd = h.spCd = h.rCd = h.potCd = 0; h.z = 0; h.vz = 0; h.slideT = 0; h.slideCd = 0; h.target = null; h.grudge = null;
    h.swing = 0; h.respawn = 0; h.wp = null; h.killer = null; h.blocking = false; h.blockT0 = -99; h.guardT = 0;
  }
  // Magic gear: stat and skill bonuses are added onto h.stats and h.skills while the item is worn
  // (h.gearBon remembers how much, so saving can take them off again). Armor only counts while it holds.
  function applyGear(h) {
    const want = { sk: {}, st: {} }, add = (o, src) => { for (const k in src || {}) o[k] = (o[k] || 0) + src[k]; };
    const wm = h.weapon?.mg, am = h.armor > 0 ? h.amg : null;
    if (wm) { add(want.st, wm.st); add(want.sk, wm.sk); }
    if (am) add(want.st, am.st);
    const old = h.gearBon || { sk: {}, st: {} };
    for (const [kind, obj] of [['sk', h.skills], ['st', h.stats]]) {
      for (const k of new Set([...Object.keys(old[kind]), ...Object.keys(want[kind])]))
        obj[k] = Math.round(((obj[k] || 0) + (want[kind][k] || 0) - (old[kind][k] || 0)) * 10) / 10;
    }
    h.gearBon = want; h.armOn = h.armor > 0;
    h.gear = { pow: wm?.pow || 0, spd: wm?.spd || 0, def: am?.def || 0, mv: am?.mv || 0, reg: am?.reg || null, rv: am?.rv || 0 };
    recalc(h); if (h.hp > h.maxHp) h.hp = h.maxHp; if (h.mana > h.maxMana) h.mana = h.maxMana;
  }
  // Skills and stats without gear bonuses, for saving.
  function baseOf(h) {
    const b = h.gearBon || { sk: {}, st: {} }, strip = (o, d) => { const out = {}; for (const k in o) out[k] = Math.round((o[k] - (d[k] || 0)) * 10) / 10; return out; };
    return { skills: strip(h.skills, b.sk), stats: strip(h.stats, b.st) };
  }
  function addPlayer(p) {
    const name = uniqueName(p.name);
    const h = { id: nextId++, kind: 'h', name, isPlayer: true, cls: p.cls, pal: 'p_' + p.cls, skills: p.skills, stats: p.stats, pref: p.wep,
      kills: 0, pk: 0, deaths: 0, score: 0, pkTimes: {}, walk: 0, aim: 0, moveAcc: 0, regT: 0, seenT: 4, killProg: 0, killsTo: 8, capWarn: {}, boons: null,
      input: { mx: 0, my: 0, sp: 0, at: 0, a: 0, tx: 0, ty: 0 }, meta: p.meta };
    respawnHuman(h, p.wep); h.x = rnd(-40, 40); h.y = 50; W.humans.push(h);
    log(h, `Welcome to the Crypt of Ash, ${name}.`, '#ffd9a8');
    log(h, 'The 50 ring is a safe zone. Beyond its doors, anyone may attack you.', '#c9b8a0');
    return h;
  }
  function removePlayer(h) { const i = W.humans.indexOf(h); if (i >= 0) W.humans.splice(i, 1); for (const o of W.humans) if (o.grudge === h) o.grudge = null; for (const m of W.mobs) { if (m.aggroBy === h) m.aggroBy = null; if (m.tgt === h) m.tgt = null; } }
  function uniqueName(n) { let name = n, k = 2; while (W.humans.some(h => h.name === name)) name = `${n} ${k++}`; return name; }
  function makeBot(i, name) {
    const cls = pick(['brawler', 'brawler', 'mage', 'archer']), base = PRESET[cls], skills = {}, stats = {};
    SKILLS.forEach(s => skills[s] = base.skills[s] ? Math.min(100, base.skills[s] + ri(5, 45)) : ri(0, 20));
    ['str', 'dex', 'int', 'luck', 'speed'].forEach(s => stats[s] = Math.min(100, (base.stats[s] || ri(5, 20)) + ri(0, 25)));
    const pref = cls === 'brawler' ? pick(['sword', 'mace']) : base.wep;
    const h = { id: nextId++, kind: 'h', name, isPlayer: false, cls, pal: 'bot' + i % BOT_PALETTES, skills, stats, pref, kills: 0, pk: 0, deaths: 0, score: 0, pkTimes: {}, aggr: Math.random() < .5, think: 0, walk: 0, aim: 0 };
    const mx = Math.max(skills.swords, skills.macing, skills.archery, skills.magery); h.goal = clamp(Math.floor((mx - 50) / 10) + ri(0, 1), 1, 5);
    respawnHuman(h); return h;
  }
  function spawnMob(z, boss) {
    const type = pick(ZMOBS[z]), T = MT[type]; let x = 0, y = 0;
    for (let tries = 0; tries < 14; tries++) {
      const a = rnd(TAU), r = rnd(z ? RAD[z] + 50 : 150, RAD[z + 1] - 50); x = Math.cos(a) * r; y = Math.sin(a) * r;
      if (!W.humans.some(h => h.isPlayer && hyp(x - h.x, y - h.y) < (z ? 560 : 260))) break;
    }
    const mult = 1 + z * .5, hp = T.hp * mult * (boss ? 6 : 1);
    const m = { id: nextId++, kind: 'm', type, z, name: boss ? pick(BOSSPRE) + ' ' + T.name : T.name, x, y, pr: hyp(x, y), rad: T.rad * (boss ? 1.35 : 1), hp, maxHp: hp,
      dmg: T.dmg * (1 + z * .35) * (boss ? 1.6 : 1), spd: T.spd * (boss ? .9 : 1), armor: Math.round((T.armor || 0) * (1 + z * .25) * (boss ? 2 : 1)),
      ranged: T.ranged, range: T.range, flesh: T.flesh, blood: T.blood || '#8a0a10', cd: rnd(1), wind: 0, stun: 0, boss, scale: (T.scale || 1) * (boss ? 1.55 : 1),
      pal: T.pal, spr: T.spr || 'hum', magic: T.magic, float: T.float, aggro: 360 + z * 40 + (boss ? 120 : 0), wp: null, wpT: 0, face: 1, walk: rnd(10), act: false };
    m.armorMax = m.armor; clampBand(m, W.geo); W.mobs.push(m); if (boss) ann(`${m.name} stirs in the ${ZL[z]} ring`, '#ff9a3a'); return m;
  }
  function populate() { for (let z = 0; z < 6; z++) for (let n = 0; n < ZCOUNT[z]; n++) spawnMob(z, false); }
  function start() { newDoors(); BOTNAMES.filter(n => n !== opts.reserve).slice(0, bots).forEach((n, i) => W.humans.push(makeBot(i, n))); populate(); }
  function wipe() {
    W.t = 0; W.mobs = []; W.proj = []; W.items = []; W.annKey = {}; newDoors();
    for (const h of players()) log(h, `The wipe is over. Final score: ${h.score.toLocaleString('en-US')}.`, '#ffd36b');
    env.wipeEnd?.(W.humans);
    for (const h of W.humans) { h.kills = h.pk = h.deaths = h.score = 0; h.pkTimes = {}; h.bestRank = 0; h.killProg = 0; h.killsTo = 8; h.boons = null; respawnHuman(h, h.pref); if (h.isPlayer) { h.x = rnd(-40, 40); h.y = 50; } }
    populate(); env.wiped();
    for (const h of players()) log(h, 'The world has wiped. New doorways, new monsters. Your skills remain.', '#ffd9a8');
  }

  /* ---------- combat ---------- */
  const pvpOK = (a, b) => a !== b && a.kind === 'h' && b.kind === 'h' && !a.dead && !b.dead && zoneOf(a) > 0 && zoneOf(b) > 0;
  function targets(h) { const out = []; for (const m of W.mobs) if (!m.dead) out.push(m); for (const o of W.humans) if (pvpOK(h, o)) out.push(o); return out; }
  function announceAttack(a, t) { const k = a.id + '>' + t.id; if ((W.annKey[k] || 0) > W.t) return; W.annKey[k] = W.t + 6; ann(`${a.name} attacked ${t.name} at (${Math.round(a.x / 10)}, ${Math.round(a.y / 10)})`); }
  function resolveHit(a, t, o = {}) {
    if (t.dead) return false;
    if (t.kind === 'h') { if (!pvpOK(a, t)) return false; announceAttack(a, t); if (!t.isPlayer) t.grudge = a; }
    const w = o.w || a.weapon, Wd = WP[w.type], sk = Wd.skill, sv = a.skills[sk], st = a.stats;
    if (!o.forced) {
      let p = hitChance(a, w); if (t.kind === 'h') p -= dodge(t, !Wd.melee);
      if (Math.random() > p) { floatText(t, 'miss', '#9a9a9a', 16); if (a.isPlayer) sfx('miss', a); gainSkill(a, sk, t); return false; }
    }
    let dmg = Wd.dmg[w.tier] * (.4 + sv / 100) * (1 + w.lvl * .15) * (1 + .2 * a.buffs.might) * (1 + (w.mg?.pow || 0) / 100) * (o.mult || 1);
    if (Wd.melee) dmg *= 1 + st.str / 180; else if (sk === 'magery') dmg *= 1 + st.int / 180; else dmg *= 1 + st.dex / 220;
    if (t.kind === 'm') { if (sk === 'swords' && t.flesh) dmg *= 1.3; if (sk === 'macing' && t.armorMax > 0) dmg *= 1.35; }
    const crit = Math.random() < .03 + st.luck * .003; if (crit) dmg *= 2;
    dealDamage(t, dmg, a, { crit, mace: sk === 'macing', magic: sk === 'magery', dirA: Math.atan2(t.y - a.y, t.x - a.x) });
    if (w.mg?.fx && Math.random() < ELEM_TUNING.proc[w.mg.r]) elementBurst(a, t, w.mg, dmg);
    gainSkill(a, sk, t); statGainFor(a, sk); return true;
  }
  // Fire, ice and poison weapons: a burst around the target, then burning, poison or a slow.
  // Burning and poison don't stack: a new one replaces the old if it's stronger, and restarts the clock.
  function elementBurst(a, t, mg, hitDmg) {
    const T = ELEM_TUNING, R = T.radius[mg.r], x = t.x, y = t.y, burst = hitDmg * T.burst[mg.r];
    env.fx({ type: mg.fx, x, y, r: R, t: .45, max: .45, c: ELEM[mg.fx].c }); sfx(mg.fx === 'ice' ? 'block' : 'boom', t);
    for (const u of targets(a)) {
      if (u.dead || hyp(u.x - x, u.y - y) > R + u.rad) continue;
      dealDamage(u, burst * (u === t ? 1 : .7), a, { magic: true, elem: mg.fx, dirA: Math.atan2(u.y - y, u.x - x) });
      if (u.dead) continue;
      if (mg.fx === 'fire') { const dps = hitDmg * T.burnDps[mg.r]; if (!u.burn || dps >= u.burn.dps) u.burn = { dps, t: T.burnTime, src: a }; else u.burn.t = T.burnTime; }
      else if (mg.fx === 'poison') { const dps = hitDmg * T.poisonDps[mg.r]; if (!u.poison || dps >= u.poison.dps) u.poison = { dps, t: T.poisonTime, src: a }; else u.poison.t = T.poisonTime; }
      else { u.chill = Math.max(u.chill || 0, rnd(T.chill[0], T.chill[1])); floatText(u, 'slowed', ELEM.ice.c, 15); }
    }
  }
  // Burning, poison and chill wearing off; damage over time lands in small chunks.
  function statusTick(e, dt) {
    if (e.chill > 0) e.chill -= dt;
    for (const k of ['burn', 'poison']) {
      const s = e[k]; if (!s) continue;
      s.t -= dt; s.acc = (s.acc || 0) + s.dps * dt;
      if (s.acc >= 3 || s.t <= 0) { const d = s.acc; s.acc = 0; dotDamage(e, d, s.src, k); }
      if (s.t <= 0 && e[k] === s) e[k] = null;
    }
  }
  function dotDamage(e, dmg, src, kind) {
    if (e.dead || dmg <= 0) return;
    if (src && (src.dead || !W.humans.includes(src))) src = null;
    e.hp -= dmg; floatText(e, Math.round(dmg), kind === 'burn' ? '#ff9a3a' : '#8dff5a', 14);
    if (e.hp <= 0) { e.burn = e.poison = null; if (e.kind === 'm') killMob(e, src); else killHuman(e, src); }
  }
  function dealDamage(t, dmg, src, o = {}) {
    if (t.dead) return;
    if (t.kind === 'm') {
      if (t.armor > 0) { if (o.magic) dmg *= .8; else { dmg *= o.mace ? .8 : .5; t.armor = Math.max(0, t.armor - (o.mace ? 3 : 1)); if (t.armor === 0) floatText(t, 'armor broken', '#c9c9c9', 15); } }
      t.hp -= dmg; if (src && src.isPlayer) env.me(src, 'hitstop', o.crit ? .07 : .03); if (src && src.kind === 'h') t.aggroBy = src;
      const ka = o.dirA ?? Math.atan2(t.y - (src ? src.y : 0), t.x - (src ? src.x : 0)), kb = t.boss ? 2 : 6; t.x += Math.cos(ka) * kb; t.y += Math.sin(ka) * kb; clampBand(t, W.geo);
      env.hit(t, o.crit ? 7 : 4, ka); floatText(t, Math.round(dmg) + (o.crit ? '!' : ''), o.crit ? '#ffcc33' : '#f3e6cc', o.crit ? 24 : 18); sfx('hit', t);
      if (t.hp <= 0) killMob(t, src);
    } else {
      if (src && src.kind === 'm') dmg *= DIFF[env.diff()]?.m ?? 1.5;
      dmg *= o.magic ? 1 - Math.min(.35, t.stats.int * .0025) : 1 - Math.min(.3, t.stats.str * .002);
      let blocked = false;
      if (t.blocking && src && !o.parry) {
        const toSrc = o.dirA != null ? o.dirA + Math.PI : Math.atan2(src.y - t.y, src.x - t.x);
        if (Math.abs(angDiff(toSrc, t.aim)) < BLOCK.arc) {
          if (W.t - t.blockT0 <= BLOCK.parryWindow) { parry(t, dmg); return; }
          blocked = true; t.stam -= dmg * BLOCK.staminaPerDmg; dmg *= 1 - BLOCK.reduce; floatText(t, 'blocked', '#c9d2dc', 15); sfx('block', t);
          if (t.stam <= 0) guardBreak(t);
        }
      }
      if (!blocked && t.armor > 0) { dmg *= .55 * (1 - (t.gear?.def || 0) / 100); t.armor--; if (t.armor === 0) log(t, 'Your armor shatters!', '#ff7a7a'); }
      t.hp -= dmg; env.hit(t, 4, o.dirA); floatText(t, Math.round(dmg), '#ff5544');
      if (t.isPlayer) env.me(t, 'hurt', 0);
      if (t.hp <= 0) killHuman(t, src);
    }
  }
  function guardBreak(h) { h.stam = 0; h.blocking = false; h.guardT = BLOCK.guardBreak; floatText(h, 'guard broken', '#ff9a6a', 16); }
  // A block started just before a hit lands turns into a parry: no damage, every enemy nearby is
  // thrown back and takes the hit back at double strength, and nearby shots are turned around.
  function parry(t, dmg) {
    t.blockT0 = -99; t.stam = Math.min(t.maxStam, t.stam + 10);
    const reflect = Math.max(20, dmg * 2) * (1 + t.stats.str / 150), R = BLOCK.parryRadius;
    for (const e of targets(t)) {
      if (hyp(e.x - t.x, e.y - t.y) > R + e.rad) continue; const a = Math.atan2(e.y - t.y, e.x - t.x);
      if (e.kind === 'm') { e.x += Math.cos(a) * BLOCK.parryKnock; e.y += Math.sin(a) * BLOCK.parryKnock; clampBand(e, W.geo); e.stun = Math.max(e.stun, .6); e.wind = 0; }
      else mv(e, Math.cos(a) * BLOCK.parryKnock, Math.sin(a) * BLOCK.parryKnock);
      dealDamage(e, reflect, t, { dirA: a, parry: true });
    }
    for (const p of W.proj) if (p.enemy && hyp(p.x - t.x, p.y - t.y) < R) { p.enemy = false; p.owner = t; p.vx *= -1.2; p.vy *= -1.2; p.life = 1; p.w = { ...t.weapon }; p.forced = true; p.mult = 2; p.hit = new Set(); p.pierce = 0; }
    floatText(t, 'PARRY!', '#ffe08a', 26); env.fx({ type: 'parry', x: t.x, y: t.y, r: R, t: .45, max: .45, c: '#ffe08a' });
    env.me(t, 'hitstop', .14); env.me(t, 'shake', 10); sfx('parry', t);
  }
  function rewardKill(h) { h.hp = h.maxHp; h.armor = h.armorMax; h.weapon.lvl++; if (h.isPlayer) { log(h, `You are healed and your armor mended. Your ${WP[h.weapon.type].names[h.weapon.tier]} grows to +${h.weapon.lvl}.`, '#ffd36b'); env.me(h, 'level', 0); } }
  function addScore(h, pts, where) {
    h.score += pts;
    // The game side keeps the leaderboard and says where this score places (1–10, or 0).
    const rank = env.score?.(h, pts) || 0;
    if (h.isPlayer && rank && rank < (h.bestRank || 11)) {
      h.bestRank = rank;
      log(h, rank === 1 ? `You hold #1 on the leaderboard with ${h.score.toLocaleString('en-US')} points!` : `You're #${rank} on the leaderboard.`, '#ffd36b');
      if (rank === 1) ann(`${h.name} takes #1 on the leaderboard`, '#ffd36b');
    }
    floatText(where, '+' + pts, '#ffd36b', pts >= 500 ? 24 : 18);
  }
  function bumpBoon(h) { if (!h.isPlayer) return; h.killProg++; if (h.killProg >= h.killsTo && !h.boons) offerBoons(h); }
  function killMob(m, src) {
    m.dead = true; if (src && src.isPlayer) env.me(src, 'hitstop', .09); env.death(m); dropLoot(m);
    if (src && src.kind === 'h') { src.kills++; env.stat?.(src, 'k'); addScore(src, mobPoints(m), m); if (m.boss) { ann(`${src.name} slew ${m.name}`, '#ffb52e'); rewardKill(src); } bumpBoon(src); }
  }
  function killHuman(t, src) {
    t.dead = true; t.hp = 0; t.deaths++; env.stat?.(t, 'd'); env.death(t); sfx('die', t);
    // Dropped around the body, not on it, so the ash pile stays visible.
    const around = () => { const a = rnd(0, TAU), d = rnd(24, 38); return { x: t.x + Math.cos(a) * d, y: t.y + Math.sin(a) * d }; };
    W.items.push({ id: nextId++, k: 'w', w: t.weapon, ...around() });
    if (t.amg) W.items.push({ id: nextId++, k: 'armor', v: t.armorMax, mg: t.amg, ...around() });
    for (let i = 0; i < t.potH; i++) W.items.push({ id: nextId++, k: 'potH', ...around() });
    for (let i = 0; i < t.potM; i++) W.items.push({ id: nextId++, k: 'potM', ...around() });
    trimItems();
    if (src && src.kind === 'h') { src.pk++; env.stat?.(src, 'pk'); const times = src.pkTimes[t.name] || 0; src.pkTimes[t.name] = times + 1; addScore(src, pkPoints(t, times), t); ann(`${src.name} killed ${t.name} at (${Math.round(t.x / 10)}, ${Math.round(t.y / 10)})`); rewardKill(src); bumpBoon(src); }
    else ann(`${t.name} was slain by ${src ? (/^[AEIOU]/.test(src.name) ? 'an ' : 'a ') + src.name : 'the dark'}`, '#b9a99a');
    t.killer = src ? src.name : 'the dark';
    if (t.isPlayer) env.died(t, t.killer); else t.respawn = 9;
  }
  function rollTier(z, boss) { const r = Math.random(); if (z >= 5 && r < (boss ? .25 : .04)) return 3; if (z >= 4 && r < (boss ? .4 : .12)) return 2; if (z >= 2 && r < (boss ? .6 : .25)) return 1; return 0; }
  function trimItems() { if (W.items.length > 220) W.items.splice(0, W.items.length - 220); }
  function magicWeapon(z, boss, base) { const r = rollRarity(z, boss), mg = rollWeaponMagic(r); return mg ? { ...base, mg } : base; }
  function armorDrop(z, boss, v) { const mg = rollArmorMagic(rollRarity(z, boss)); return mg ? { k: 'armor', v, mg } : { k: 'armor', v }; }
  function dropLoot(m) {
    const z = m.z, at = () => ({ id: nextId++, x: m.x + rnd(-20, 20), y: m.y + rnd(-20, 20) });
    if (m.boss) { W.items.push({ k: 'w', w: magicWeapon(z, true, { type: pick(WTYPES), tier: rollTier(z, true), lvl: 1 + (z >= 3 ? 1 : 0) }), ...at() }, { k: 'potH', ...at() }, { k: 'potM', ...at() }); if (z >= 1) W.items.push({ ...armorDrop(z, true, 6 + z + ri(1, 2)), ...at() }); trimItems(); return; }
    if (Math.random() < .12) W.items.push({ k: Math.random() < .7 ? 'potH' : 'potM', ...at() });
    if (Math.random() < .055) { const r = Math.random(); W.items.push({ k: 'w', w: magicWeapon(z, false, { type: pick(WTYPES), tier: rollTier(z, false), lvl: r < .02 ? 2 : r < .1 ? 1 : 0 }), ...at() }); }
    if (z >= 1 && Math.random() < .025) W.items.push({ ...armorDrop(z, false, 5 + z + ri(0, 1)), ...at() });
    trimItems();
  }

  /* ---------- skill & stat gain ---------- */
  function gainSkill(h, sk, t, mult = 1) {
    if (!h.isPlayer) return; const z = zoneOf(h), cap = ZL[z], bon = h.gearBon?.sk[sk] || 0, v = h.skills[sk] - bon; if (v >= 100) return;
    if (v >= cap) { const k = sk + z; if (!h.capWarn[k]) { h.capWarn[k] = 1; log(h, `You can learn nothing more of ${SKN[sk]} here. Seek the ${Math.min(100, cap + 10)} ring.`, '#c9a0c0'); } return; }
    let ch = .35 * (1 - v / 115) * mult; if (t && (t.boss || t.kind === 'h')) ch *= 2; const fast = env.fast(); if (fast) ch = 1;
    if (Math.random() < ch) { const inc = fast ? 1 : .1; const nv = Math.min(cap, Math.round((v + inc) * 10) / 10); h.skills[sk] = Math.round((nv + bon) * 10) / 10; h.dirty = true; log(h, `Your ${SKN[sk]} skill has increased by ${inc.toFixed(1)}. It is now ${nv.toFixed(1)}${bon ? ` (${h.skills[sk].toFixed(1)} with your gear)` : ''}.`, '#8fd0ff'); }
  }
  function statGain(h, st, ch) {
    if (!h.isPlayer) return; const bon = h.gearBon?.st[st] || 0, v = h.stats[st] - bon; if (v >= 100) return; const fast = env.fast();
    if (Math.random() < ch * (fast ? 10 : 1)) { const inc = fast ? 1 : .1; const nv = Math.min(100, Math.round((v + inc) * 10) / 10); h.stats[st] = Math.round((nv + bon) * 10) / 10; h.dirty = true; recalc(h); log(h, `Your ${STN[st]} has increased. It is now ${nv.toFixed(1)}.`, '#b6f2a0'); }
  }
  function statGainFor(h, sk) { if (sk === 'swords' || sk === 'macing') { statGain(h, 'str', .05); statGain(h, 'dex', .02); } else if (sk === 'magery') { statGain(h, 'int', .05); statGain(h, 'luck', .02); } else if (sk === 'archery') { statGain(h, 'dex', .05); statGain(h, 'luck', .02); } }

  /* ---------- actions ---------- */
  function humanAttack(h) {
    if (h.cd > 0 || h.dead || h.slideT > 0 || h.blocking) return; const w = h.weapon, Wd = WP[w.type];
    if (w.type === 'staff') { if (h.mana < 4) return; h.mana -= 4; } else { const c = w.type === 'bow' ? 3 : 6; if (h.stam < c) return; h.stam -= c; }
    h.cd = Wd.cd / (1 + .12 * h.buffs.haste) / (1 + (w.mg?.spd || 0) / 100);
    if (Wd.melee) {
      h.swing = 1; sfx('swing', h); env.fx({ type: 'arc', x: h.x, y: h.y, r: Wd.range, a: h.aim, w: Wd.arc, t: .14, max: .14, c: w.mg?.fx ? ELEM[w.mg.fx].c : w.mg ? RAR_C[w.mg.r] : TIER_C[w.tier] });
      for (const t of targets(h)) { const d = hyp(t.x - h.x, t.y - h.y); if (d > Wd.range + t.rad) continue; if (Math.abs(angDiff(Math.atan2(t.y - h.y, t.x - h.x), h.aim)) > Wd.arc / 2 && d > t.rad + h.rad + 4) continue; resolveHit(h, t); }
    } else {
      const bow = w.type === 'bow', sp = bow ? 820 : 560;
      W.proj.push({ id: nextId++, x: h.x + Math.cos(h.aim) * 16, y: h.y + Math.sin(h.aim) * 16, vx: Math.cos(h.aim) * sp, vy: Math.sin(h.aim) * sp, life: Wd.range / sp, owner: h, w: { ...w }, type: bow ? 'arrow' : 'bolt', rad: 7, pierce: 0, hit: new Set(), c: w.mg?.fx ? ELEM[w.mg.fx].c : w.mg ? RAR_C[w.mg.r] : TIER_C[w.tier] });
      sfx(bow ? 'bow' : 'zap', h);
    }
  }
  function special(h) {
    if (h.spCd > 0 || h.dead) return; const w = h.weapon, Wd = WP[w.type], tier = w.tier, sv = h.skills[Wd.skill], pw = Math.max(.5, sv / 50) ** 2 * (1 + tier * .6), mana = w.type === 'staff';
    if (mana ? h.mana < 25 : h.stam < 25) { log(h, `Not enough ${mana ? 'mana' : 'stamina'} for ${Wd.sp}.`, '#9a9a9a'); return; }
    if (mana) h.mana -= 25; else h.stam -= 25; h.spCd = Math.max(3, 7 - tier); const c = TIER_C[tier];
    if (w.type === 'sword') { const R = 110 + 35 * tier + sv * .4; for (const t of targets(h)) if (hyp(t.x - h.x, t.y - h.y) < R + t.rad) resolveHit(h, t, { forced: true, mult: 1.6 * pw }); env.fx({ type: 'spin', x: h.x, y: h.y, r: R, t: .4, max: .4, c }); h.swing = 1; sfx('swing', h); }
    else if (w.type === 'mace') { const R = 140 + 45 * tier + sv * .5; for (const t of targets(h)) if (hyp(t.x - h.x, t.y - h.y) < R + t.rad) { if (t.kind === 'm') { t.armor = 0; t.stun = 1.2 + .4 * tier; } resolveHit(h, t, { forced: true, mult: 1.8 * pw }); } env.fx({ type: 'shock', x: h.x, y: h.y, r: R, t: .5, max: .5, c }); env.me(h, 'shake', 14); sfx('boom', h); }
    else if (w.type === 'bow') { const n = 5 + 3 * tier; for (let i = 0; i < n; i++) { const a = h.aim + (i / (n - 1) - .5) * 1.0; W.proj.push({ id: nextId++, x: h.x, y: h.y, vx: Math.cos(a) * 860, vy: Math.sin(a) * 860, life: .8, owner: h, w: { ...w }, type: 'arrow', rad: 8, pierce: 1 + tier, forced: true, mult: .9 * pw, hit: new Set(), c }); } sfx('bow', h); }
    else { const n = 8 + 5 * tier; for (let i = 0; i < n; i++) { const a = i / n * TAU; W.proj.push({ id: nextId++, x: h.x, y: h.y, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, life: .85, owner: h, w: { ...w }, type: 'fire', rad: 10, splash: 60 + 10 * tier, forced: true, mult: 1.2 * pw, hit: new Set(), c: '#ff7a1a' }); } sfx('zap', h); }
  }
  const bestPow = h => 1 + (Math.max(h.skills.swords, h.skills.macing, h.skills.archery, h.skills.magery) - 50) / 25;
  function useR(h) {
    if (!h.rAb || h.rCd > 0 || h.dead) return; const id = h.rAb.id, bp = bestPow(h); h.rCd = 2.5; h.rAb.n--;
    const inp = h.input, mx = h.isPlayer ? inp.tx : h.x + Math.cos(h.aim) * 300, my = h.isPlayer ? inp.ty : h.y + Math.sin(h.aim) * 300;
    if (id === 'chain') {
      const ts = targets(h).filter(t => hyp(t.x - h.x, t.y - h.y) < 460); ts.sort((a, b) => hyp(a.x - mx, a.y - my) - hyp(b.x - mx, b.y - my));
      let cur = ts[0]; const pts = [[h.x, h.y]], hit = new Set();
      for (let k = 0; k < 6 && cur; k++) { hit.add(cur); pts.push([cur.x, cur.y]); dealDamage(cur, (30 + h.stats.int * .4) * bp, h, { magic: true }); let nb = null, nd = 270; for (const t of targets(h)) { if (hit.has(t) || t.dead) continue; const d = hyp(t.x - cur.x, t.y - cur.y); if (d < nd) { nd = d; nb = t; } } cur = nb; }
      if (pts.length < 2) pts.push([h.x + Math.cos(h.aim) * 300, h.y + Math.sin(h.aim) * 300]);
      env.fx({ type: 'bolt', pts, t: .3, max: .3, c: '#bfe8ff' }); sfx('zap', h);
    } else if (id === 'nova') {
      const R = 210; let n = 0; for (const t of targets(h)) if (hyp(t.x - h.x, t.y - h.y) < R + t.rad) { dealDamage(t, (40 + h.stats.str * .5) * bp, h, {}); n++; }
      h.hp = Math.min(h.maxHp, h.hp + h.maxHp * .06 * n); env.fx({ type: 'nova', x: h.x, y: h.y, r: R, t: .5, max: .5, c: '#c0101f' }); env.hit(h, 30); env.me(h, 'shake', 12); sfx('splat', h);
    } else if (id === 'blink') {
      const d = Math.min(300, hyp(mx - h.x, my - h.y)), a = Math.atan2(my - h.y, mx - h.x);
      env.fx({ type: 'puff', x: h.x, y: h.y, r: 50, t: .4, max: .4, c: '#a37bff' }); for (let s = 0; s < d; s += 10) mv(h, Math.cos(a) * 10, Math.sin(a) * 10);
      for (const t of targets(h)) if (hyp(t.x - h.x, t.y - h.y) < 90) dealDamage(t, 25 * bp, h, { magic: true });
      env.fx({ type: 'puff', x: h.x, y: h.y, r: 90, t: .4, max: .4, c: '#a37bff' }); env.me(h, 'teleport', 0); sfx('zap', h);
    } else if (id === 'blades') { h.blades = 8; sfx('zap', h); }
    if (h.rAb.n <= 0) { log(h, `${RAB[id].name} fades from you.`, '#9a9a9a'); h.rAb = null; }
  }
  function drinkH(h) { if (h.potH <= 0 || h.potCd > 0 || h.hp >= h.maxHp || h.dead) return; h.potH--; h.potCd = .8; const amt = 30 + h.skills.healing * .7; h.hp = Math.min(h.maxHp, h.hp + amt); floatText(h, '+' + Math.round(amt), '#7dff7d'); gainSkill(h, 'healing', null, 2); sfx('drink', h); }
  function drinkM(h) { if (h.potM <= 0 || h.potCd > 0 || h.mana >= h.maxMana || h.dead) return; h.potM--; h.potCd = .8; const amt = 30 + h.stats.int * .3; h.mana = Math.min(h.maxMana, h.mana + amt); floatText(h, '+' + Math.round(amt), '#7db0ff'); sfx('drink', h); }
  function nearestItem(h) { let b = null, bd = 54; for (const it of W.items) { const d = hyp(it.x - h.x, it.y - h.y); if (d < bd) { bd = d; b = it; } } return b; }
  function pickup(h) {
    const it = nearestItem(h); if (!it) return;
    if (it.k === 'w') { const Wd = WP[it.w.type], req = TIER_REQ[it.w.tier]; if (h.skills[Wd.skill] < req) { log(h, `You need ${SKN[Wd.skill]} ${req} to wield the ${wname(it.w)}.`, '#e09a9a'); return; } W.items.push({ id: nextId++, k: 'w', w: h.weapon, x: h.x + rnd(-12, 12), y: h.y + rnd(-12, 12) }); h.weapon = it.w; applyGear(h); log(h, `You wield the ${wname(it.w)}.` + (it.w.mg ? ' ' + describeMagic(it.w.mg, 'w').join(', ') + '.' : ''), it.w.mg ? RAR_C[it.w.mg.r] : TIER_C[it.w.tier]); }
    else if (it.k === 'potH') { h.potH++; log(h, 'You pick up a health potion.'); }
    else if (it.k === 'potM') { h.potM++; log(h, 'You pick up a mana potion.'); }
    else {
      // Magic armor is always put on (your old armor drops, so you can swap back). Plain armor replaces
      // plain armor that's weaker; otherwise it patches what you wear, magic included.
      if (it.mg || (!h.amg && it.v > h.armorMax)) {
        if (h.amg) W.items.push({ id: nextId++, k: 'armor', v: h.armorMax, mg: h.amg, x: h.x + rnd(-12, 12), y: h.y + rnd(-12, 12) });
        h.armorMax = it.v; h.armor = it.v; h.amg = it.mg || null; applyGear(h);
        log(h, `You strap on ${armorName(it.v, it.mg).replace(/^(\w)/, c => /[AEIOU]/.test(c) ? 'an ' + c.toLowerCase() : 'a ' + c.toLowerCase())}.` + (it.mg ? ' ' + describeMagic(it.mg, 'a').join(', ') + '.' : ''), it.mg ? RAR_C[it.mg.r] : '#d0d0d0');
      } else { h.armor = Math.min(h.armorMax, h.armor + 3); log(h, 'You patch your armor with the scraps.', '#d0d0d0'); }
    }
    W.items.splice(W.items.indexOf(it), 1); sfx('pickup', h);
  }
  function offerBoons(h) {
    h.killProg = 0; h.killsTo += 4; const pool = BOONS.slice(), out = [];
    while (out.length < 3) { const tot = pool.reduce((a, b) => a + b.w, 0); let r = Math.random() * tot; for (let i = 0; i < pool.length; i++) { r -= pool[i].w; if (r <= 0) { out.push(pool.splice(i, 1)[0].id); break; } } }
    h.boons = out; env.pick(h, out);
  }
  function chooseBoon(h, i) { if (!h.boons) return; const b = BOON_BY_ID[h.boons[i]]; if (!b) return; b.f(h); h.boons = null; log(h, `Boon gained: ${b.name}.`, '#ffd36b'); }
  function respawnPlayer(h, wtype) { if (!h.dead) return; if (wtype && WP[wtype]) h.pref = wtype; respawnHuman(h, h.pref); h.x = rnd(-40, 40); h.y = 50; log(h, 'You rise again in the Ossuary.', '#ffd9a8'); }
  // One-shot actions from a player's client.
  function act(h, a, arg) {
    if (a === 'respawn') return respawnPlayer(h, arg);
    if (a === 'boon') return chooseBoon(h, arg | 0);
    if (h.dead) return;
    if (a === 'special') special(h); else if (a === 'ability') useR(h); else if (a === 'jump') startJump(h); else if (a === 'slide') startSlide(h, h.input);
    else if (a === 'pickup') pickup(h); else if (a === 'potH') drinkH(h); else if (a === 'potM') drinkM(h);
  }

  /* ---------- per-tick ---------- */
  function inCone(h, e) { const d = hyp(e.x - h.x, e.y - h.y); return d < sightLen(h) && Math.abs(angDiff(Math.atan2(e.y - h.y, e.x - h.x), h.aim)) < coneHalf(h); }
  function playerTick(h, dt) {
    const inp = h.input; h.aim = inp.a;
    h.guardT = (h.guardT || 0) - dt;
    const want = !!inp.bl && h.slideT <= 0 && !(h.z > 0) && h.guardT <= 0;
    if (want && !h.blocking && h.stam >= BLOCK.minStam) { h.blocking = true; h.blockT0 = W.t; h.stam -= BLOCK.tapCost; }
    else if (!want && h.blocking) h.blocking = false;
    if (h.blocking) { h.stam -= BLOCK.drain * dt; if (h.stam <= 0) guardBreak(h); }
    const { step } = humanMove(h, inp, dt, W.geo);
    if (step && !(h.slideT > 0)) { h.moveAcc += step; if (h.moveAcc > 320) { h.moveAcc = 0; statGain(h, 'speed', h.sprinting ? .5 : .25); statGain(h, 'dex', .08); } }
    if (inp.at && !h.blocking) humanAttack(h);
    h.seenT -= dt; if (h.seenT <= 0) { h.seenT = 4; if (W.mobs.some(m => inCone(h, m))) gainSkill(h, 'sight', null, .3); }
  }
  function humanTick(h, dt) {
    if (h.dead) return; statusTick(h, dt); if (h.dead) return; h.cd -= dt; h.spCd -= dt; h.rCd -= dt; h.potCd -= dt; h.swing = Math.max(0, h.swing - dt * 6);
    const s = h.stats, b = h.buffs, rm = b.regenT > 0 ? 4 : 1, mm = b.manaT > 0 ? 3 : 1; b.regenT -= dt; b.manaT -= dt;
    h.hp = Math.min(h.maxHp, h.hp + (.25 + s.str * .007 + s.int * .004 + h.skills.healing * .012) * rm * dt);
    h.mana = Math.min(h.maxMana, h.mana + (1.4 + s.int * .05 + s.luck * .02) * mm * dt);
    if ((h.armor > 0) !== h.armOn) applyGear(h); // armor broke or was mended
    if (h.gear.reg === 'hp') h.hp = Math.min(h.maxHp, h.hp + h.gear.rv * dt); else if (h.gear.reg === 'mp') h.mana = Math.min(h.maxMana, h.mana + h.gear.rv * dt);
    if (!h.sprinting && !h.blocking) h.stam = Math.min(h.maxStam, h.stam + (10 + s.dex * .15) * dt); h.stam = Math.max(0, h.stam);
    if (h.isPlayer) { h.regT += dt; if (h.regT > 6) { h.regT = 0; if (h.hp < h.maxHp * .95) gainSkill(h, 'healing', null, .5); } }
    if (h.blades > 0) { h.blades -= dt; h.bladeA += dt * 6; h.bladeT -= dt; if (h.bladeT <= 0) { h.bladeT = .2; const bp = bestPow(h); for (let k = 0; k < 6; k++) { const a = h.bladeA + k * TAU / 6, bx = h.x + Math.cos(a) * 72, by = h.y + Math.sin(a) * 72; for (const t of targets(h)) if (hyp(t.x - bx, t.y - by) < t.rad + 16) dealDamage(t, 10 * bp, h, { dirA: a }); } } }
  }
  function botTick(b, dt) {
    if (b.dead) { b.respawn -= dt; if (b.respawn <= 0) respawnHuman(b, b.pref); return; }
    b.think -= dt;
    if (b.think <= 0) {
      b.think = .3; let t = null, bd = 420; const bz = zoneOf(b);
      for (const m of W.mobs) { if (m.dead || m.z !== bz) continue; const d = hyp(m.x - b.x, m.y - b.y); if (d < bd) { bd = d; t = m; } }
      for (const P of W.humans) { if (!P.isPlayer || !pvpOK(b, P)) continue; const d = hyp(P.x - b.x, P.y - b.y); if (d < 380 && (b.grudge === P || (b.aggr && b.hp > b.maxHp * .5))) { t = P; break; } }
      b.target = t; if (b.hp < b.maxHp * .35 && b.potH > 0) { b.potH--; b.hp = Math.min(b.maxHp, b.hp + 40); }
      if (t && b.spCd <= 0 && Math.random() < .08 && hyp(t.x - b.x, t.y - b.y) < 160) special(b);
    }
    const Wd = WP[b.weapon.type], spd = (150 + b.stats.speed * 1.3) * .85, t = b.target; let tx, ty;
    if (t && !t.dead) {
      const d = hyp(t.x - b.x, t.y - b.y); b.aim = Math.atan2(t.y - b.y, t.x - b.x); const want = Wd.melee ? b.rad + t.rad + 12 : 280;
      if (d > want) { tx = t.x; ty = t.y; } else if (!Wd.melee && d < 170) { tx = b.x - (t.x - b.x); ty = b.y - (t.y - b.y); }
      if (d < (Wd.melee ? Wd.range + t.rad - 8 : 520)) humanAttack(b);
    } else {
      const z = zoneOf(b);
      if (z !== b.goal) { const wi = z < b.goal ? z + 1 : z, ba = Math.atan2(b.y, b.x), dr = W.doors[wi].reduce((a, d) => Math.abs(angDiff(d.a, ba)) < Math.abs(angDiff(a.a, ba)) ? d : a), rr = RAD[wi] + (z < b.goal ? 70 : -70); tx = Math.cos(dr.a) * rr; ty = Math.sin(dr.a) * rr; }
      else { if (!b.wp || hyp(b.wp[0] - b.x, b.wp[1] - b.y) < 30 || Math.random() < .003) { const a = Math.atan2(b.y, b.x) + rnd(-.5, .5), r = rnd(z ? RAD[z] + 60 : 60, RAD[z + 1] - 60); b.wp = [Math.cos(a) * r, Math.sin(a) * r]; } tx = b.wp[0]; ty = b.wp[1]; }
      b.aim = Math.atan2(ty - b.y, tx - b.x);
    }
    b.moving = tx !== undefined; if (b.moving) { const [ux, uy] = steer(b, tx, ty); mv(b, ux * spd * dt, uy * spd * dt); b.walk += dt; }
  }
  function mobTick(m, dt) {
    m.act = W.humans.some(h => !h.dead && hyp(m.x - h.x, m.y - h.y) < (h.isPlayer ? 1300 : 700)); if (!m.act) return;
    statusTick(m, dt); if (m.dead) return;
    m.cd -= dt; m.walk += dt; if (m.stun > 0) { m.stun -= dt; return; }
    let t = null, bd = m.aggro; for (const h of W.humans) { if (h.dead) continue; const d = hyp(h.x - m.x, h.y - m.y); if (d < bd || (h === m.aggroBy && d < 900)) { bd = d; t = h; } }
    if (m.wind > 0) {
      m.wind -= dt;
      if (m.wind <= 0) { const tg = m.tgt; if (tg && !tg.dead && hyp(tg.x - m.x, tg.y - m.y) < m.rad + tg.rad + 30) { if (tg.z > 12) floatText(tg, 'jumped!', '#9fd8ff', 16); else if (Math.random() < dodge(tg, false)) floatText(tg, 'dodge', '#9fd8ff', 16); else dealDamage(tg, m.dmg * rnd(.8, 1.2), m, { dirA: Math.atan2(tg.y - m.y, tg.x - m.x) }); } }
      return;
    }
    let vx = 0, vy = 0, sp = m.spd * (m.chill > 0 ? 1 - ELEM_TUNING.chillSlow : 1);
    if (t) {
      const d = bd, ux = (t.x - m.x) / d, uy = (t.y - m.y) / d; m.dx = ux; m.dy = uy;
      if (m.ranged) {
        if (d > m.range * .85) { vx = ux; vy = uy; } else if (d < m.range * .45) { vx = -ux; vy = -uy; }
        if (d < m.range && m.cd <= 0) { m.cd = 1.25; const s = m.magic ? 380 : 520; W.proj.push({ id: nextId++, x: m.x, y: m.y, vx: ux * s, vy: uy * s, life: m.range / s + .2, owner: m, enemy: true, dmg: m.dmg, magic: m.magic, type: m.magic ? (m.type === 'imp' ? 'fire' : 'orb') : 'arrow', rad: 8, c: m.type === 'imp' ? '#ff7a1a' : m.magic ? '#6dffb0' : '#cdbf9f' }); }
      } else if (d > m.rad + t.rad + 16) { vx = ux; vy = uy; } else if (m.cd <= 0) { m.cd = .85; m.wind = .3; m.tgt = t; }
    } else {
      m.wpT -= dt;
      if (!m.wp || m.wpT <= 0 || hyp(m.wp[0] - m.x, m.wp[1] - m.y) < 20) { const a = Math.atan2(m.y, m.x) + rnd(-.3, .3), r = rnd(m.z ? RAD[m.z] + 40 : 40, RAD[m.z + 1] - 40); m.wp = [Math.cos(a) * r, Math.sin(a) * r]; m.wpT = rnd(3, 7); }
      const d = hyp(m.wp[0] - m.x, m.wp[1] - m.y) || 1; vx = (m.wp[0] - m.x) / d; vy = (m.wp[1] - m.y) / d; sp *= .35; m.dx = vx; m.dy = vy;
    }
    m.moving = !!(vx || vy); m.x += vx * sp * dt; m.y += vy * sp * dt; clampBand(m, W.geo);
  }
  function separate() {
    const act = W.mobs.filter(m => m.act && !m.dead);
    for (let i = 0; i < act.length; i++) { const a = act[i]; for (let j = i + 1; j < act.length; j++) { const b = act[j], dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy), mn = a.rad + b.rad; if (d < mn && d > 0) { const p = (mn - d) / 2 / d; a.x -= dx * p; a.y -= dy * p; b.x += dx * p; b.y += dy * p; } } }
    for (const h of W.humans) { if (h.dead || h.slideT > 0 || h.z > 12) continue; for (const m of act) { const dx = h.x - m.x, dy = h.y - m.y, d = hyp(dx, dy), mn = h.rad + m.rad; if (d < mn && d > 0) { const p = (mn - d) / d; h.pr = hyp(h.x, h.y); h.x += dx * p * .6; h.y += dy * p * .6; m.x -= dx * p * .4; m.y -= dy * p * .4; wallResolve(h, W.geo); } } }
    for (const m of act) clampBand(m, W.geo);
  }
  function explode(p) { p.exploded = true; for (const t of targets(p.owner)) if (hyp(t.x - p.x, t.y - p.y) < p.splash + t.rad) resolveHit(p.owner, t, { forced: true, mult: p.mult, w: p.w }); env.fx({ type: 'blast', x: p.x, y: p.y, r: p.splash, t: .3, max: .3, c: '#ff8a2a' }); sfx('boom', p); }
  function projTick(dt) {
    for (const p of W.proj) {
      const pr = hyp(p.x, p.y); p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; const r = hyp(p.x, p.y), a = Math.atan2(p.y, p.x);
      for (let i = 1; i <= 6; i++) { const Wr = RAD[i]; if ((pr - Wr) * (r - Wr) <= 0 && !(i < 6 && inDoor(W.doors, i, a, 0))) { p.life = 0; p.wall = true; break; } }
      if (p.life > 0 && blockedByObs(W.geo, p.x, p.y, p.rad * .5)) { p.life = 0; p.wall = true; }
      if (p.life > 0) {
        if (p.enemy) { for (const h of W.humans) { if (h.dead || h.slideT > 0) continue; if (hyp(h.x - p.x, h.y - p.y) < h.rad + p.rad) { if (Math.random() < dodge(h, true)) floatText(h, 'dodge', '#9fd8ff', 16); else dealDamage(h, p.dmg * rnd(.85, 1.15), p.owner, { magic: p.magic, dirA: Math.atan2(p.vy, p.vx) }); p.life = 0; break; } } }
        else for (const t of targets(p.owner)) { if (p.hit.has(t)) continue; if (hyp(t.x - p.x, t.y - p.y) < t.rad + p.rad) { p.hit.add(t); if (p.splash) { explode(p); p.life = 0; break; } resolveHit(p.owner, t, { forced: p.forced, mult: p.mult, w: p.w }); if (--p.pierce < 0) { p.life = 0; break; } } }
      }
      if (p.life <= 0 && p.splash && !p.exploded) explode(p);
      if (p.life <= 0 && p.wall) env.spark(p.x, p.y, p.c);
    }
    W.proj = W.proj.filter(p => p.life > 0);
  }
  function update(dt) {
    W.t += dt; if (W.t >= W.wipeAt) { wipe(); return; }
    for (const h of W.humans) { if (h.isPlayer) { if (!h.dead) playerTick(h, dt); } else botTick(h, dt); humanTick(h, dt); }
    W.spawnT -= dt; if (W.spawnT <= 0) { W.spawnT = 2; for (let z = 0; z < 6; z++) { let n = 0; for (const m of W.mobs) if (m.z === z) n++; if (n < ZCOUNT[z]) spawnMob(z, false); } }
    W.bossT -= dt; if (W.bossT <= 0) { W.bossT = 30; const z = ri(0, 5); if (!W.mobs.some(m => m.boss && m.z === z) && Math.random() < .45) spawnMob(z, true); }
    for (const m of W.mobs) if (!m.dead) mobTick(m, dt);
    separate(); projTick(dt);
    W.mobs = W.mobs.filter(m => !m.dead);
  }

  start();
  return { W, update, addPlayer, removePlayer, act, wipe, recalc, pvpOK, nearestItem, baseOf, applyGear };
}

// Clamp a client-built character to the creation rules (100 points, max 50 each).
export function validateBuild(b) {
  const out = { skills: {}, stats: {} };
  const fix = (src, keys) => { let left = 100; const o = {}; for (const k of keys) { const v = clamp(Math.floor(+src?.[k] || 0), 0, 50); o[k] = Math.min(v, left); left -= o[k]; } return o; };
  out.skills = fix(b?.skills, SKILLS); out.stats = fix(b?.stats, ['str', 'dex', 'int', 'luck', 'speed']);
  out.cls = PRESET[b?.cls] ? b.cls : 'custom'; out.wep = WP[b?.wep] ? b.wep : 'sword';
  return out;
}
