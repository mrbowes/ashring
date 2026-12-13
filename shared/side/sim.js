// Side-scroller prototype: the game rules for one player and the monsters of the 50 and 60 rings.
// Reuses the main game's numbers (skills, stats, weapons, monsters, hit and dodge chances, block and
// parry, magic gear, scoring) with side-view movement: run, jump, slide, ledges and free aim for ranged.
import { TAU, rnd, ri, pick, clamp, WP, MT, ZMOBS, ZL, SKN, STN, PRESET, BOSSPRE, hitChance, dodge, sightLen } from '../constants.js';
import { BLOCK } from '../geo.js';
import { mobPoints } from '../scores.js';
import { rollRarity, rollWeaponMagic, rollArmorMagic, ELEM, ELEM_TUNING, RAR_C, describeMagic } from '../magic.js';
import { buildLevel, moveBody, bodyBox, onPlatform, clearLine, sideRing, SIDE_RING_END, JUMP_V, MOB_JUMP_V } from './level.js';

// Side-view scale: the main game's units are about 2.5 per art pixel. Speeds and reaches are converted
// here so the feel can be tuned in one place.
export const SIDE = {
  run: .6, sprint: 1.45, accel: 1500, airAccel: 950, friction: 1700,
  coyote: .1, jumpBuffer: .12, jumpCut: 170,
  slideTime: .42, slideSpeed: 2.1, slideCost: 10, slideCd: .55, slideH: 13,
  meleeReach: .48, arrowSpeed: 560, arrowGrav: 330, boltSpeed: 440,
  mobSpeed: .55, aggroX: 210, aggroY: 110, mobsPerSide: 9, mobs50: 3, respawn: 6,
  bodyW: 12, bodyH: 30,
};

const noop = () => {};
export function createSideSim(env = {}, opts = {}) {
  env = { log: noop, text: noop, fx: noop, sfx: noop, died: noop, hit: noop, blood: noop, ...env };
  const diff = opts.diff || 1;
  const lv = buildLevel(opts.seed ?? (Math.random() * 2 ** 31) | 0);
  const W = { t: 0, lv, mobs: [], proj: [], items: [], corpses: [], player: null };
  let nextId = 1;

  /* ---------- the player ---------- */
  function makePlayer(cls, name) {
    const pr = PRESET[cls] || PRESET.brawler, skills = {}, stats = {};
    for (const k of ['swords', 'macing', 'archery', 'magery', 'healing', 'sight']) skills[k] = (opts.skills || pr.skills)[k] || 0;
    for (const k of ['str', 'dex', 'int', 'luck', 'speed']) stats[k] = (opts.stats || pr.stats)[k] || 0;
    const h = { id: nextId++, kind: 'h', isPlayer: true, name: name || 'Guest', cls, pal: 'p_' + cls, skills, stats, pref: opts.wep || pr.wep,
      w: SIDE.bodyW, h: SIDE.bodyH, score: 0, kills: 0, deaths: 0, capWarn: {} };
    respawn(h); return h;
  }
  function recalc(h) { const s = h.stats; h.maxHp = 80 + s.str * 1.2; h.maxMana = 30 + s.int * 1.4; h.maxStam = 60 + s.dex * .5 + s.str * .3; }
  function respawn(h) {
    Object.assign(h, { x: rnd(-40, 40), y: 0, vx: 0, vy: 0, face: 1, aim: 0, onGround: true, dead: false, h: SIDE.bodyH,
      weapon: { type: h.pref, tier: 0, lvl: 0 }, armor: 6, armorMax: 6, amg: null, potH: 2, potM: 1,
      cd: 0, potCd: 0, slideT: 0, slideCd: 0, blocking: false, blockT: 9, coyote: 0, jumpBuf: 0, dropT: 0, swing: 0, flash: 0, hurtT: 0,
      burn: null, poison: null, chill: 0, moving: false, walk: 0 });
    recalc(h); h.hp = h.maxHp; h.mana = h.maxMana; h.stam = h.maxStam;
  }
  const speedOf = h => (150 + h.stats.speed * 1.3) * SIDE.run * (h.chill > 0 ? .6 : 1) * (1 + (h.amg?.mv || 0) / 100);

  function playerTick(h, inp, dt) {
    if (h.dead) return;
    h.cd -= dt; h.potCd -= dt; h.slideCd -= dt; h.flash -= dt; h.hurtT -= dt; h.swing = Math.max(0, h.swing - dt * 6); h.dropT -= dt;
    // regeneration (same rates as the main game)
    const s = h.stats;
    h.hp = Math.min(h.maxHp, h.hp + (.25 + s.str * .007 + h.skills.healing * .012) * dt);
    h.mana = Math.min(h.maxMana, h.mana + (1.4 + s.int * .05 + s.luck * .02) * dt);
    if (h.amg?.reg && h.armor > 0) { if (h.amg.reg === 'hp') h.hp = Math.min(h.maxHp, h.hp + h.amg.rv * dt); else h.mana = Math.min(h.maxMana, h.mana + h.amg.rv * dt); }
    // aim and facing: ranged weapons aim freely; melee strikes the way you face (toward the pointer when using a mouse)
    h.aim = inp.aim ?? h.aim;
    if (inp.faceAim) h.face = Math.cos(h.aim) < 0 ? -1 : 1;
    else if (inp.mx) h.face = inp.mx < 0 ? -1 : 1;
    // block and parry
    const wantBlock = inp.block && h.slideT <= 0 && h.stam > BLOCK.minStam;
    if (wantBlock && !h.blocking) { h.blocking = true; h.blockT = 0; h.stam -= BLOCK.tapCost; }
    else if (!wantBlock) h.blocking = false;
    if (h.blocking) { h.blockT += dt; h.stam -= BLOCK.drain * dt; if (h.stam <= 0) { h.stam = 0; h.blocking = false; } }
    else h.stam = Math.min(h.maxStam, h.stam + (8 + s.dex * .12) * dt);
    // running
    let sp = speedOf(h);
    const sprint = inp.sprint && inp.mx && h.stam > 1 && !h.blocking;
    if (sprint) { sp *= SIDE.sprint; h.stam -= 10 * dt; }
    if (h.blocking) sp *= .5;
    if (h.slideT > 0) {
      h.slideT -= dt; h.vx = h.face * speedOf(h) * SIDE.slideSpeed * (.5 + h.slideT / SIDE.slideTime * .6);
      if (h.slideT <= 0) standUp(h);
    } else {
      const target = (inp.mx || 0) * sp, acc = h.onGround ? (inp.mx ? SIDE.accel : SIDE.friction) : SIDE.airAccel;
      h.vx += clamp(target - h.vx, -acc * dt, acc * dt);
    }
    // jumping (with coyote time, a jump buffer and a shorter hop if you let go early)
    h.coyote = h.onGround ? SIDE.coyote : h.coyote - dt;
    if (inp.jumpPressed) h.jumpBuf = SIDE.jumpBuffer; else h.jumpBuf -= dt;
    if (h.jumpBuf > 0 && h.slideT <= 0) {
      if (inp.down && h.onGround && onPlatform(h, lv)) { h.dropT = .22; h.jumpBuf = 0; h.onGround = false; }
      else if (h.coyote > 0) { h.vy = -JUMP_V; h.coyote = 0; h.jumpBuf = 0; env.sfx('jump', h); statGain(h, 'dex', .004); }
    }
    if (!inp.jump && h.vy < -SIDE.jumpCut) h.vy = -SIDE.jumpCut;
    // sliding: low and fast, so arrows and bolts pass over you
    if (inp.slidePressed && h.onGround && h.slideT <= 0 && h.slideCd <= 0 && h.stam >= SIDE.slideCost && !h.blocking) {
      h.stam -= SIDE.slideCost; h.slideT = SIDE.slideTime; h.slideCd = SIDE.slideCd; h.h = SIDE.slideH; if (inp.mx) h.face = inp.mx < 0 ? -1 : 1;
      env.sfx('slide', h); env.fx({ type: 'dust', x: h.x, y: h.y, face: h.face });
    }
    const wasAir = !h.onGround, vyb = h.vy;
    moveBody(h, dt, lv);
    if (h.slideT > 0 && h.hitWall) { h.slideT = 0; standUp(h); }
    if (wasAir && h.landed && vyb > 380) env.fx({ type: 'land', x: h.x, y: h.y });
    h.moving = Math.abs(h.vx) > 8 && h.onGround; if (h.moving) { h.walk += dt * Math.abs(h.vx) / 60; h.moveAcc = (h.moveAcc || 0) + Math.abs(h.vx) * dt; if (h.moveAcc > 400) { h.moveAcc = 0; statGain(h, 'speed', .05); statGain(h, 'dex', .015); } }
    if (inp.attack) attack(h);
    statusTick(h, dt);
  }
  function standUp(h) {
    h.h = SIDE.bodyH;
    // no room to stand (sliding under something): keep sliding a moment
    if (lv.solids.some(s => h.x + h.w / 2 > s.x && h.x - h.w / 2 < s.x + s.w && h.y - SIDE.bodyH < s.y + s.h && h.y > s.y + s.h)) { h.h = SIDE.slideH; h.slideT = .08; }
  }

  /* ---------- attacking ---------- */
  function attack(h) {
    if (h.cd > 0 || h.slideT > 0 || h.blocking) return;
    const w = h.weapon, Wd = WP[w.type];
    if (w.type === 'staff') { if (h.mana < 4) return; h.mana -= 4; } else { const c = w.type === 'bow' ? 3 : 6; if (h.stam < c) return; h.stam -= c; }
    h.cd = Wd.cd / (1 + (w.mg?.spd || 0) / 100);
    if (Wd.melee) {
      h.swing = 1; env.sfx('swing', h);
      const reach = Wd.range * SIDE.meleeReach, box = { x: h.face > 0 ? h.x : h.x - reach, y: h.y - h.h - 6, w: reach, h: h.h + 8 };
      env.fx({ type: 'arc', x: h.x + h.face * 6, y: h.y - h.h * .55, face: h.face, r: reach, c: w.mg?.fx ? ELEM[w.mg.fx].c : w.mg ? RAR_C[w.mg.r] : '#e8dcc4' });
      let hitAny = false;
      for (const m of W.mobs) if (!m.dead && overlap(box, bodyBox(m))) { hitAny = true; strike(h, m, w); }
      if (hitAny) env.hitstop?.(.06);
    } else {
      const bow = w.type === 'bow', sp = bow ? SIDE.arrowSpeed : SIDE.boltSpeed, x = h.x + h.face * 5, y = h.y - h.h * .62;
      W.proj.push({ id: nextId++, x, y, vx: Math.cos(h.aim) * sp, vy: Math.sin(h.aim) * sp, g: bow ? SIDE.arrowGrav : 0, kind: bow ? 'arrow' : 'bolt',
        from: h, w: { ...w }, life: 2.2, c: w.mg?.fx ? ELEM[w.mg.fx].c : w.mg ? RAR_C[w.mg.r] : bow ? '#d8c8a0' : '#8fb8ff' });
      env.sfx(bow ? 'bow' : 'cast', h);
    }
  }
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  function strike(h, m, w, proj) {
    const Wd = WP[w.type], sk = Wd.skill;
    if (Math.random() > hitChance(h, w)) { env.text(m, 'miss', '#9a9a9a'); env.sfx('miss', m); gainSkill(h, sk, .5); return; }
    let dmg = Wd.dmg[w.tier] * (.4 + h.skills[sk] / 100) * (1 + w.lvl * .15) * (1 + (w.mg?.pow || 0) / 100);
    const crit = Math.random() < h.stats.luck * .002; if (crit) dmg *= 1.6;
    hurtMob(m, dmg, h, { crit, dir: proj ? Math.sign(proj.vx) || h.face : h.face, knock: Wd.melee ? (w.type === 'mace' ? 170 : 120) : 50 });
    if (w.mg?.fx && Math.random() < ELEM_TUNING.proc[w.mg.r]) burst(h, m, w.mg, dmg);
    gainSkill(h, sk); statFor(h, sk);
  }
  function burst(h, t, mg, hitDmg) {
    const R = ELEM_TUNING.radius[mg.r] * .45, x = t.x, y = t.y - t.h / 2;
    env.fx({ type: mg.fx, x, y, r: R }); env.sfx(mg.fx === 'ice' ? 'ice' : 'boom', t);
    for (const u of W.mobs) {
      if (u.dead || Math.hypot(u.x - x, u.y - u.h / 2 - y) > R + u.w) continue;
      hurtMob(u, hitDmg * ELEM_TUNING.burst[mg.r] * (u === t ? 1 : .7), h, { elem: mg.fx, dir: Math.sign(u.x - x) || 1, knock: 60 });
      if (u.dead) continue;
      if (mg.fx === 'fire') { const dps = hitDmg * ELEM_TUNING.burnDps[mg.r]; if (!u.burn || dps >= u.burn.dps) u.burn = { dps, t: 3, src: h }; else u.burn.t = 3; }
      else if (mg.fx === 'poison') { const dps = hitDmg * ELEM_TUNING.poisonDps[mg.r]; if (!u.poison || dps >= u.poison.dps) u.poison = { dps, t: 5, src: h }; else u.poison.t = 5; }
      else u.chill = Math.max(u.chill || 0, rnd(2, 3));
    }
  }
  function hurtMob(m, dmg, src, o = {}) {
    if (m.dead) return;
    if (m.armor > 0 && !o.dot) { dmg *= .6; if (Math.random() < .5) { m.armor--; if (!m.armor) env.text(m, 'armor breaks', '#c9ced6'); } }
    m.hp -= dmg; m.flash = .1;
    env.text(m, Math.round(dmg) + (o.crit ? '!' : ''), o.crit ? '#ffd36b' : o.dot ? (o.dot === 'burn' ? '#ff9a3a' : '#8dff5a') : '#ffe2c0', o.crit ? 18 : 14);
    if (!o.dot) { env.blood(m, o.dir || 1, dmg); env.sfx('hit', m); m.vx += (o.dir || 1) * (o.knock || 80) * (m.boss ? .3 : 1); if (m.onGround) m.vy = -90; m.stun = Math.max(m.stun, .12); if (m.wind > 0 && Math.random() < .3) m.wind = 0; }
    m.aggroT = 6;
    if (m.hp <= 0) killMob(m, src);
  }
  function killMob(m, src) {
    m.dead = true; m.burn = m.poison = null;
    W.corpses.push({ x: m.x, y: m.y, type: m.type, pal: m.pal, spr: m.spr, scale: m.scale, face: -m.face, t: W.t, blood: m.blood });
    env.sfx('die', m); env.blood(m, 0, 40);
    if (src && src.kind === 'h') {
      src.kills++; const pts = mobPoints(m); src.score += pts; env.text(m, '+' + pts, '#ffd36b', pts >= 100 ? 22 : 17, true);
      if (m.boss) { src.hp = src.maxHp; src.armor = src.armorMax; src.weapon.lvl = Math.min(3, src.weapon.lvl + 1); env.log(`${m.name} falls. You are restored, and your weapon grows stronger.`, '#ffb347'); }
    }
    dropLoot(m);
  }
  function dropLoot(m) {
    const z = m.z, at = () => ({ id: nextId++, x: m.x + rnd(-10, 10), y: m.y - 8, vx: rnd(-60, 60), vy: -rnd(120, 200), w: 6, h: 6 });
    const weapon = boss => { const base = { type: pick(['sword', 'mace', 'bow', 'staff']), tier: 0, lvl: boss ? 1 : Math.random() < .1 ? 1 : 0 }; const mg = rollWeaponMagic(rollRarity(z, boss)); return mg ? { ...base, mg } : base; };
    const armor = boss => { const mg = rollArmorMagic(rollRarity(z, boss)); return { k: 'armor', v: 6 + z + ri(0, 2), ...(mg ? { mg } : {}) }; };
    if (m.boss) { W.items.push({ k: 'w', wp: weapon(true), ...at() }, { k: 'potH', ...at() }, { ...armor(true), ...at() }); return; }
    if (Math.random() < .14) W.items.push({ k: Math.random() < .7 ? 'potH' : 'potM', ...at() });
    if (Math.random() < .07) W.items.push({ k: 'w', wp: weapon(false), ...at() });
    if (z >= 1 && Math.random() < .04) W.items.push({ ...armor(false), ...at() });
  }

  /* ---------- skills ---------- */
  function gainSkill(h, sk, mult = 1) {
    const z = sideRing(h.x), cap = ZL[z], v = h.skills[sk]; if (v >= 100) return;
    if (v >= cap) { const k = sk + z; if (!h.capWarn[k]) { h.capWarn[k] = 1; env.log(`You can learn nothing more of ${SKN[sk]} here. Seek the ${Math.min(100, cap + 10)} ring.`, '#c9a0c0'); } return; }
    if (Math.random() < .35 * (1 - v / 115) * mult * (opts.fast ? 9 : 1)) { const inc = opts.fast ? 1 : .1; h.skills[sk] = Math.min(cap, Math.round((v + inc) * 10) / 10); env.log(`Your ${SKN[sk]} skill has increased by ${inc.toFixed(1)}. It is now ${h.skills[sk].toFixed(1)}.`, '#8fd0ff'); }
  }
  function statGain(h, st, ch) {
    const v = h.stats[st]; if (v >= 100) return;
    if (Math.random() < ch * (opts.fast ? 10 : 1)) { h.stats[st] = Math.min(100, Math.round((v + (opts.fast ? 1 : .1)) * 10) / 10); recalc(h); env.log(`Your ${STN[st]} has increased. It is now ${h.stats[st].toFixed(1)}.`, '#b0e0a0'); }
  }
  function statFor(h, sk) { if (sk === 'swords' || sk === 'macing') { statGain(h, 'str', .05); statGain(h, 'dex', .02); } else if (sk === 'magery') { statGain(h, 'int', .05); statGain(h, 'luck', .02); } else if (sk === 'archery') { statGain(h, 'dex', .05); statGain(h, 'luck', .02); } }

  /* ---------- monsters ---------- */
  function spawnMob(z, side, boss = false, nearX = null) {
    const type = pick(ZMOBS[z]), T = MT[type], a = z ? SIDE_RING_END[z - 1] + 60 : 60, b = SIDE_RING_END[z] - 40, P = W.player;
    let x = 0;
    for (let i = 0; i < 20; i++) {
      x = (nearX ?? 0) ? nearX : side * rnd(a, b); if (z === 0) x = rnd(-b, b);
      if (!P || Math.abs(x - P.x) > (z ? 380 : 200)) break;
    }
    const mult = 1 + z * .5, hp = T.hp * mult * (boss ? 6 : 1), sc = (T.scale || 1) * (boss ? 1.5 : 1);
    const m = { id: nextId++, kind: 'm', type, z, name: boss ? pick(BOSSPRE) + ' ' + T.name : T.name, x, y: -2, vx: 0, vy: 0, w: 11 * sc, h: 28 * sc, scale: sc,
      hp, maxHp: hp, dmg: T.dmg * (1 + z * .35) * (boss ? 1.6 : 1) * diff, spd: T.spd * SIDE.mobSpeed * (boss ? .9 : 1),
      armor: Math.round((T.armor || 0) * (1 + z * .25) * (boss ? 2 : 1)), ranged: T.ranged, range: (T.range || 0) * .55, boss, pal: T.pal, spr: T.spr || 'hum',
      blood: T.blood || '#8a0a10', float: T.float, face: Math.random() < .5 ? -1 : 1, home: x, cd: rnd(1), wind: 0, stun: 0, flash: 0, aggroT: 0, seeT: 0, sees: false,
      jumpCd: 0, walk: rnd(10), patrolT: rnd(2), patrolDir: 1, onGround: false, chill: 0, burn: null, poison: null };
    m.armorMax = m.armor;
    // standing inside a block: put it on top
    for (const s of lv.solids) if (!s.floor && !s.ceil && !s.gate && !s.end && x > s.x - m.w && x < s.x + s.w + m.w && s.y < 0) m.y = Math.min(m.y, s.y - 1);
    W.mobs.push(m); if (boss) env.log(`${m.name} stirs in the ${ZL[z]} ring.`, '#ff9a3a');
    return m;
  }
  function mobTick(m, dt) {
    m.cd -= dt; m.flash -= dt; m.jumpCd -= dt; m.aggroT -= dt; m.walk += dt * (m.moving ? 1 : 0);
    statusTick(m, dt); if (m.dead) return;
    const P = W.player, sp = m.spd * (m.chill > 0 ? .6 : 1);
    if (m.stun > 0) { m.stun -= dt; m.vx *= Math.max(0, 1 - 8 * dt); moveBody(m, dt, lv); return; }
    // can it see you? (checked a few times a second)
    m.seeT -= dt;
    if (m.seeT <= 0) {
      m.seeT = .25;
      const dx = P.x - m.x, dy = (P.y - P.h / 2) - (m.y - m.h / 2);
      m.sees = !P.dead && Math.abs(dx) < SIDE.aggroX * (m.boss ? 1.4 : 1) + (m.aggroT > 0 ? 120 : 0) && Math.abs(dy) < SIDE.aggroY && clearLine(lv, m.x, m.y - m.h * .7, P.x, P.y - P.h * .6);
      if (m.sees) m.aggroT = 3;
    }
    const chase = !P.dead && (m.sees || m.aggroT > 0), dx = P.x - m.x, dir = Math.sign(dx) || 1;
    let want = 0;
    if (m.wind > 0) { // winding up a blow: it's committed, and you can see it coming
      m.wind -= dt; want = 0;
      if (m.wind <= 0) { m.cd = m.ranged ? 1.8 + rnd(.6) : 1.1 + rnd(.5); swingAt(m); }
    } else if (chase) {
      m.face = dir;
      if (m.ranged) {
        const d = Math.abs(dx);
        want = d < 110 ? -dir : d > m.range * .8 ? dir : 0;
        if (m.cd <= 0 && d < m.range && m.sees) { m.wind = .4; m.cd = 9; m.shoot = true; }
      } else {
        const reach = 18 + m.w * .6;
        if (Math.abs(dx) > reach) want = dir;
        else if (m.cd <= 0 && Math.abs((P.y - P.h / 2) - (m.y - m.h / 2)) < m.h * .8 + 10) { m.wind = .32; m.shoot = false; }
        // you're up on a ledge right above it: hop up
        if (m.onGround && m.jumpCd <= 0 && P.y < m.y - 30 && Math.abs(dx) < 70) { m.vy = -MOB_JUMP_V; m.jumpCd = 1; }
      }
    } else { // wandering near home
      m.patrolT -= dt;
      if (m.patrolT <= 0) { m.patrolT = rnd(1.2, 3); m.patrolDir = Math.abs(m.x - m.home) > 90 ? Math.sign(m.home - m.x) : Math.random() < .35 ? 0 : (Math.random() < .5 ? -1 : 1); }
      want = m.patrolDir * .4; if (want) m.face = Math.sign(want);
    }
    const target = want * sp, acc = m.onGround ? 900 : 500;
    m.vx += clamp(target - m.vx, -acc * dt, acc * dt);
    moveBody(m, dt, lv);
    // blocked by a step: jump it
    if (want && m.hitWall === Math.sign(want) && m.onGround && m.jumpCd <= 0) { m.vy = -MOB_JUMP_V; m.jumpCd = .7; }
    m.moving = Math.abs(m.vx) > 6;
  }
  function swingAt(m) {
    const P = W.player; if (P.dead) return;
    if (m.ranged) { // a fired arrow or bolt, aimed so it arcs onto you
      const x = m.x + m.face * 6, y = m.y - m.h * .62, tx = P.x, ty = P.y - P.h * .6, g = m.float ? 0 : 260, speed = m.float ? 300 : 380;
      const t = Math.max(.2, Math.abs(tx - x) / speed), vx = (tx - x) / t, vy = (ty - y - .5 * g * t * t) / t;
      W.proj.push({ id: nextId++, x, y, vx, vy, g, kind: m.float ? 'orb' : 'arrow', from: m, dmg: m.dmg, life: 2.5, c: m.float ? '#6dffb0' : '#d8c8a0', hostile: true });
      env.sfx(m.float ? 'cast' : 'bow', m); return;
    }
    env.sfx('swing', m);
    const reach = 22 + m.w * .7, box = { x: m.face > 0 ? m.x : m.x - reach, y: m.y - m.h, w: reach, h: m.h };
    env.fx({ type: 'arc', x: m.x + m.face * 6, y: m.y - m.h * .55, face: m.face, r: reach, c: '#c04040' });
    if (overlap(box, bodyBox(P))) hurtPlayer(m.dmg, m, false);
  }

  /* ---------- the player getting hurt ---------- */
  function hurtPlayer(dmg, src, proj) {
    const P = W.player; if (P.dead) return 'none';
    if (Math.random() < dodge(P, proj)) { env.text(P, 'dodged', '#9fe0ff'); statGain(P, 'luck', .02); return 'dodged'; }
    const fromSide = Math.sign(src.x - P.x) || P.face;
    if (P.blocking && fromSide === P.face) {
      if (P.blockT <= BLOCK.parryWindow) { parry(src, dmg, proj); return 'parry'; }
      dmg *= 1 - BLOCK.reduce; P.stam -= dmg / (1 - BLOCK.reduce) * BLOCK.staminaPerDmg; env.sfx('block', P); env.fx({ type: 'spark', x: P.x + P.face * 7, y: P.y - P.h * .6 });
      if (P.stam <= 0) { P.stam = 0; P.blocking = false; env.text(P, 'guard broken', '#ff7a5a'); }
    }
    if (P.armor > 0) { dmg *= .55 * (1 - (P.amg?.def || 0) / 100); P.armor--; if (!P.armor) env.log('Your armor shatters!', '#c9ced6'); }
    P.hp -= dmg; P.flash = .12; P.hurtT = .25; env.hit(dmg); env.text(P, Math.round(dmg), '#ff5a4a', 15); env.blood(P, Math.sign(P.x - src.x) || 1, dmg);
    P.vx += (Math.sign(P.x - src.x) || 1) * 90;
    if (P.hp <= 0) killPlayer(src);
    return 'hit';
  }
  function parry(src, dmg, proj) {
    const P = W.player;
    env.sfx('parry', P); env.fx({ type: 'parry', x: P.x, y: P.y - P.h / 2, r: 70 }); env.hitstop?.(.12); env.text(P, 'PARRY', '#ffd36b', 18);
    statGain(P, 'dex', .1);
    for (const m of W.mobs) if (!m.dead && Math.hypot(m.x - P.x, m.y - P.y) < 80) { m.stun = .7; m.wind = 0; m.vx = Math.sign(m.x - P.x) * 220; m.vy = -160; }
    if (proj) { proj.vx *= -1.2; proj.vy *= -.3; proj.hostile = false; proj.from = P; proj.dmg = dmg * 1.5; proj.life = 1.5; }
    else if (!src.dead) hurtMob(src, dmg * BLOCK.guardBreak, P, { dir: Math.sign(src.x - P.x) || 1, knock: 200 });
  }
  function killPlayer(src) {
    const P = W.player; P.dead = true; P.deaths++; P.hp = 0; P.blocking = false; P.burn = P.poison = null;
    W.corpses.push({ x: P.x, y: P.y, ash: true, pal: P.pal, face: P.face, t: W.t, keys: ['player-' + P.cls, 'player'], armor: P.armor > 0 ? (P.amg?.r || 0) : null, seed: (W.t * 1000) | 0 });
    // weapon and potions drop around you
    const around = () => ({ id: nextId++, x: P.x + rnd(-30, 30), y: P.y - 10, vx: rnd(-80, 80), vy: -rnd(120, 220), w: 6, h: 6 });
    W.items.push({ k: 'w', wp: P.weapon, ...around() });
    for (let i = 0; i < P.potH; i++) W.items.push({ k: 'potH', ...around() });
    env.sfx('die', P); env.died(src?.name || 'the dark');
  }

  /* ---------- burning, poison and chill ---------- */
  function statusTick(e, dt) {
    if (e.chill > 0) e.chill -= dt;
    for (const k of ['burn', 'poison']) {
      const s = e[k]; if (!s) continue;
      s.t -= dt; s.acc = (s.acc || 0) + s.dps * dt;
      if (s.acc >= 3 || s.t <= 0) { const d = s.acc; s.acc = 0; if (e.kind === 'm') hurtMob(e, d, s.src, { dot: k }); }
      if (s.t <= 0 && e[k] === s) e[k] = null;
    }
  }

  /* ---------- projectiles and items ---------- */
  function projTick(p, dt) {
    p.life -= dt; if (p.stuck) return;
    p.vy += p.g * dt; const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
    if (!clearLine(lv, p.x, p.y, nx, ny) || ny > 0) { // into a wall or the floor: arrows stick, magic fizzles
      if (p.kind === 'arrow') { p.stuck = true; p.life = Math.min(p.life, 3); } else { p.life = 0; env.fx({ type: 'fizzle', x: p.x, y: p.y, c: p.c }); }
      env.sfx('thunk', p); return;
    }
    p.x = nx; p.y = ny;
    const pt = { x: p.x - 2, y: p.y - 2, w: 4, h: 4 };
    if (p.hostile) {
      const P = W.player;
      if (!P.dead && overlap(pt, bodyBox(P))) { const r = hurtPlayer(p.dmg, p.from, p); if (r !== 'parry') p.life = 0; }
    } else for (const m of W.mobs) if (!m.dead && overlap(pt, bodyBox(m))) { strike(p.from, m, p.w || { type: 'bow', tier: 0, lvl: 0 }, p); p.life = 0; break; }
  }
  function itemTick(it, dt) { if (it.vy === 0 && it.rest) return; moveBody(it, dt, lv); it.vx *= Math.max(0, 1 - 5 * dt); if (it.onGround && Math.abs(it.vx) < 4) { it.vx = 0; it.rest = true; } }
  function nearestItem(h) { let best = null, bd = 26; for (const it of W.items) { const d = Math.hypot(it.x - h.x, it.y - h.y + 4); if (d < bd) { bd = d; best = it; } } return best; }
  function pickup(h) {
    const it = nearestItem(h); if (!it || h.dead) return;
    W.items.splice(W.items.indexOf(it), 1); env.sfx('pick', h);
    if (it.k === 'potH') { h.potH++; env.log('You take a health potion.', '#ff8a8a'); }
    else if (it.k === 'potM') { h.potM++; env.log('You take a mana potion.', '#8aa8ff'); }
    else if (it.k === 'w') { W.items.push({ k: 'w', wp: h.weapon, id: nextId++, x: h.x, y: h.y - 8, vx: -h.face * 60, vy: -120, w: 6, h: 6 }); h.weapon = it.wp; env.log(`You wield the ${wlabel(it.wp)}.` + (it.wp.mg ? ' ' + describeMagic(it.wp.mg, 'w').join(', ') + '.' : ''), it.wp.mg ? RAR_C[it.wp.mg.r] : '#e8dcc4'); }
    else if (it.k === 'armor') {
      if (it.mg || (!h.amg && it.v > h.armorMax)) { h.armorMax = h.armor = it.v; h.amg = it.mg || null; env.log(`You strap on new armor (${it.v} hits).` + (it.mg ? ' ' + describeMagic(it.mg, 'a').join(', ') + '.' : ''), it.mg ? RAR_C[it.mg.r] : '#d0d0d0'); }
      else { h.armor = Math.min(h.armorMax, h.armor + 3); env.log('You patch your armor with the scraps.', '#d0d0d0'); }
    }
  }
  const wlabel = w => (w.mg ? ['', 'Magic', 'Rare', 'Legendary'][w.mg.r] + ' ' : '') + WP[w.type].names[w.tier] + (w.mg?.fx ? ' ' + ELEM[w.mg.fx].of : '') + (w.lvl ? ' +' + w.lvl : '');
  function drink(h, k) {
    if (h.dead || h.potCd > 0) return;
    if (k === 'potH' && h.potH > 0 && h.hp < h.maxHp) { h.potH--; h.potCd = .8; const a = 30 + h.skills.healing * .7; h.hp = Math.min(h.maxHp, h.hp + a); env.text(h, '+' + Math.round(a), '#7dff7d'); gainSkill(h, 'healing', 2); env.sfx('drink', h); }
    if (k === 'potM' && h.potM > 0 && h.mana < h.maxMana) { h.potM--; h.potCd = .8; h.mana = Math.min(h.maxMana, h.mana + 40); env.text(h, '+40', '#7da8ff'); env.sfx('drink', h); }
  }

  /* ---------- the world ---------- */
  let spawnT = 0;
  function populate() {
    for (let i = 0; i < SIDE.mobs50; i++) spawnMob(0, 1);
    for (const s of [-1, 1]) { for (let i = 0; i < SIDE.mobsPerSide; i++) spawnMob(1, s); spawnMob(1, s, true); }
  }
  function update(dt, inp) {
    W.t += dt;
    const P = W.player;
    playerTick(P, inp, dt);
    for (const m of W.mobs) if (!m.dead) mobTick(m, dt);
    W.mobs = W.mobs.filter(m => !m.dead);
    for (const p of W.proj) projTick(p, dt);
    W.proj = W.proj.filter(p => p.life > 0);
    for (const it of W.items) itemTick(it, dt);
    if (W.items.length > 60) W.items.splice(0, W.items.length - 60);
    W.corpses = W.corpses.filter(c => W.t - c.t < 50);
    // keep the rings stocked, out of sight
    spawnT -= dt;
    if (spawnT <= 0) {
      spawnT = SIDE.respawn;
      const count = (z, s) => W.mobs.filter(m => m.z === z && (z === 0 || Math.sign(m.x) === s) && !m.boss).length;
      if (count(0, 0) < SIDE.mobs50) spawnMob(0, 1);
      for (const s of [-1, 1]) {
        if (count(1, s) < SIDE.mobsPerSide) spawnMob(1, s);
        if (!W.mobs.some(m => m.boss && Math.sign(m.x) === s) && (W.bossT ??= {})[s] === undefined) W.bossT[s] = W.t + 60;
        if (W.bossT?.[s] !== undefined && W.t > W.bossT[s]) { spawnMob(1, s, true); delete W.bossT[s]; }
      }
    }
  }

  W.player = makePlayer(opts.cls || 'brawler', opts.name);
  populate();
  return {
    W, update, lv,
    act(a) { const P = W.player; if (a === 'pickup') pickup(P); else if (a === 'potH' || a === 'potM') drink(P, a); },
    respawnPlayer(wtype) { const P = W.player; if (wtype) P.pref = wtype; respawn(P); },
    nearestItem: () => nearestItem(W.player), wlabel, sightLen: () => sightLen(W.player),
  };
}
