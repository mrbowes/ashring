import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSim, validateBuild } from '../shared/sim.js';
import { RAD, hyp } from '../shared/constants.js';

const build = { name: 'Tester', cls: 'brawler', skills: { swords: 50, macing: 50 }, stats: { str: 50, dex: 25, speed: 25 }, wep: 'sword' };

test('character builds are clamped to 100 points and 50 per skill', () => {
  const b = validateBuild({ skills: { swords: 90, macing: 90, archery: 90 }, stats: { str: 999 } });
  assert.equal(b.skills.swords, 50);
  assert.equal(Object.values(b.skills).reduce((a, v) => a + v, 0), 100);
  assert.equal(b.stats.str, 50);
});

test('two minutes of play with bots runs and keeps players inside the outer wall', () => {
  const sim = createSim({}, { bots: 6 });
  const p = sim.addPlayer({ ...validateBuild(build), name: 'Tester' });
  p.input = { mx: 1, my: .3, sp: 0, at: 1, a: 0, tx: 0, ty: 0 };
  for (let i = 0; i < 20 * 120; i++) {
    if (i % 40 === 0) p.input.a = Math.random() * 6.28;
    sim.update(.05);
    if (p.dead) sim.act(p, 'respawn', 'mace');
  }
  assert.ok(sim.W.mobs.length > 50);
  for (const h of sim.W.humans) assert.ok(hyp(h.x, h.y) <= RAD[6], `${h.name} escaped the map`);
});

test('players cannot walk through a ring wall away from its doors', () => {
  const sim = createSim({}, { bots: 0 });
  const p = sim.addPlayer({ ...validateBuild(build), name: 'Walker' });
  const away = sim.W.doors[1][0].a + Math.PI / 2 + .3; // well clear of both doors
  p.x = Math.cos(away) * 300; p.y = Math.sin(away) * 300;
  p.input = { mx: Math.cos(away), my: Math.sin(away), sp: 0, at: 0, a: away, tx: 0, ty: 0 };
  const other = sim.W.doors[1][1].a;
  if (Math.abs(Math.atan2(Math.sin(away - other), Math.cos(away - other))) < .3) return; // rare: second door is here
  for (let i = 0; i < 60; i++) sim.update(.05);
  assert.ok(hyp(p.x, p.y) < RAD[1], 'player passed through the 50/60 wall');
});

import { buildGeo, blockedByObs } from '../shared/geo.js';
import { BLOCK } from '../shared/geo.js';

test('the same seed builds the same doorways and obstacles', () => {
  const a = buildGeo(12345), b = buildGeo(12345);
  assert.equal(a.obs.length, b.obs.length);
  assert.deepEqual(a.obs.slice(0, 20).map(o => [o.x, o.y, o.k]), b.obs.slice(0, 20).map(o => [o.x, o.y, o.k]));
  assert.deepEqual(a.doors[3].map(d => d.a), b.doors[3].map(d => d.a));
  assert.ok(a.obs.length > 300);
  const o = a.obs[50];
  assert.ok(blockedByObs(a, o.x, o.y, 4), 'an obstacle blocks a shot passing through it');
});

function duel(blockStartedAgo) {
  const sim = createSim({}, { bots: 0 });
  sim.W.mobs = [];
  const p = sim.addPlayer({ ...validateBuild(build), name: 'Guard' });
  p.x = 300; p.y = 0; p.aim = 0;
  p.stats.dex = p.stats.luck = p.stats.speed = 0; // no random dodges in this test
  p.input = { mx: 0, my: 0, sp: 0, at: 0, bl: 1, a: 0, tx: 0, ty: 0 };
  sim.W.geo.grid = new Map(); // no obstacles in the way
  // A goblin in front of the player, 0.05 s from landing its swing.
  const m = { id: 999, kind: 'm', type: 'goblin', z: 0, name: 'Goblin', x: 330, y: 0, rad: 11, hp: 500, maxHp: 500, dmg: 20, spd: 0, armor: 0, armorMax: 0, cd: 5, wind: .05, tgt: p, stun: 0, scale: 1, aggro: 400, face: 1, walk: 0, act: true, blood: '#800' };
  sim.W.mobs.push(m);
  p.blocking = true; p.blockT0 = sim.W.t - blockStartedAgo;
  const hp0 = p.hp, stam0 = p.stam;
  for (let i = 0; i < 3; i++) { sim.W.t += 0; sim.update(.05); }
  return { p, m, hp0, stam0 };
}

test('a block tapped just before a hit parries: no damage, attacker thrown back and hurt', () => {
  const { p, m, hp0 } = duel(.05);
  assert.ok(p.hp >= hp0 - .01, 'parry took no damage');
  assert.ok(m.hp < 500, 'attacker took reflected damage');
  assert.ok(m.x > 330 + BLOCK.parryKnock * .5, 'attacker was knocked back');
});

test('a held block reduces damage and costs stamina', () => {
  const { p, hp0, stam0 } = duel(2);
  const taken = hp0 - p.hp;
  assert.ok(taken > 0 && taken < 20 * .5, `blocked hit should be small, took ${taken}`);
  assert.ok(p.stam < stam0, 'blocking used stamina');
});

import { mobPoints, pkPoints, hofRecord, hofClean, HOF_SIZE } from '../shared/scores.js';

test('scoring: rings, bosses and players', () => {
  assert.equal(mobPoints({ type: 'skeleton', z: 0 }), 10);
  assert.equal(mobPoints({ type: 'dk', z: 5 }), 720);
  assert.equal(mobPoints({ type: 'dk', z: 5, boss: true }), 3600);
  const fresh = { skills: { swords: 50, macing: 50, archery: 0, magery: 0, healing: 0, sight: 0 } };
  const vet = { skills: { swords: 100, macing: 100, archery: 100, magery: 100, healing: 100, sight: 100 } };
  assert.equal(pkPoints(fresh), 500);
  assert.equal(pkPoints(vet), 3000);
  assert.equal(pkPoints(vet, 1), 1500);
  assert.equal(pkPoints(vet, 9), 375); // floors at an eighth
});

test('leaderboard keeps the top 10, one entry per character per wipe', () => {
  const list = [], sk = { swords: 60, macing: 40, archery: 0, magery: 10, healing: 5, sight: 0 };
  for (let i = 0; i < 12; i++) hofRecord(list, { name: 'P' + i, score: (i + 1) * 100, skills: sk }, 'w1');
  assert.equal(list.length, HOF_SIZE);
  assert.equal(list[0].n, 'P11');
  assert.equal(list.at(-1).s, 300);
  assert.equal(hofRecord(list, { name: 'Low', score: 50, skills: sk }, 'w1'), 0);
  assert.equal(hofRecord(list, { name: 'P0', score: 5000, skills: sk }, 'w1'), 1); // climbs back on
  hofRecord(list, { name: 'P0', score: 5100, skills: sk }, 'w1');
  assert.equal(list.filter(e => e.n === 'P0').length, 1);
  hofRecord(list, { name: 'P0', score: 6000, skills: sk }, 'w2'); // a new wipe is a new entry
  assert.equal(list.filter(e => e.n === 'P0').length, 2);
  assert.deepEqual(list[0].k, [['swords', 60], ['macing', 40], ['magery', 10]]);
  assert.equal(hofClean([...list, ...list]).length, HOF_SIZE);
});

test('killing a monster scores points for its ring', () => {
  const scored = [];
  const sim = createSim({ score: (h, pts) => { scored.push(pts); return 3; } }, { bots: 0 });
  sim.W.mobs = []; sim.W.geo.grid = new Map();
  const p = sim.addPlayer({ ...validateBuild(build), name: 'Slayer' });
  p.x = 1600; p.y = 0; p.aim = 0; // the 70 ring
  p.skills.swords = 100;
  p.input = { mx: 0, my: 0, sp: 0, at: 1, bl: 0, a: 0, tx: 1630, ty: 0 };
  const m = { id: 999, kind: 'm', type: 'orc', z: 2, name: 'Orc Brute', x: 1630, y: 0, rad: 16, hp: 1, maxHp: 1, dmg: 0, spd: 0, armor: 0, armorMax: 0, cd: 99, wind: 0, stun: 9, scale: 1, aggro: 0, face: 1, walk: 0, act: true, blood: '#800' };
  sim.W.mobs.push(m);
  for (let i = 0; i < 60 && !m.dead; i++) sim.update(.05);
  assert.ok(m.dead, 'the orc died');
  assert.equal(p.score, 50); // orc 25 × 2 in the 70 ring
  assert.deepEqual(scored, [50]);
  assert.equal(p.bestRank, 3);
  sim.wipe();
  assert.equal(p.score, 0);
});

import { rollRarity, rollWeaponMagic, rollArmorMagic } from '../shared/magic.js';

test('magic drops: none in the 50 ring, rarer kinds only further out, about 20/10/5%', () => {
  const count = z => { const n = [0, 0, 0, 0]; for (let i = 0; i < 40000; i++) n[rollRarity(z)]++; return n.map(v => v / 40000); };
  assert.deepEqual(count(0), [1, 0, 0, 0]);
  const z1 = count(1); assert.equal(z1[2] + z1[3], 0); assert.ok(Math.abs(z1[1] - .2) < .015);
  const z2 = count(2); assert.equal(z2[3], 0); assert.ok(Math.abs(z2[2] - .1) < .01);
  const z5 = count(5); assert.ok(Math.abs(z5[1] - .2) < .015 && Math.abs(z5[2] - .1) < .01 && Math.abs(z5[3] - .05) < .008);
  const w3 = rollWeaponMagic(3); assert.ok(w3.pow >= 20 && w3.fx && Object.values(w3.sk)[0] <= 20 && Object.values(w3.st)[0] >= 1);
  const a2 = rollArmorMagic(2); assert.ok(a2.def >= 5 && a2.mv >= 4 && ['hp', 'mp'].includes(a2.reg));
});

test('gear bonuses are added while worn and left out of saves', () => {
  const sim = createSim({}, { bots: 0 });
  const p = sim.addPlayer({ ...validateBuild(build), name: 'Wearer' });
  const sw0 = p.skills.swords, str0 = p.stats.str;
  p.weapon = { type: 'sword', tier: 0, lvl: 0, mg: { r: 3, pow: 30, spd: 20, fx: 'fire', st: { str: 15 }, sk: { swords: 12 } } };
  sim.applyGear(p);
  assert.equal(p.skills.swords, sw0 + 12); assert.equal(p.stats.str, str0 + 15);
  assert.equal(sim.baseOf(p).skills.swords, sw0); assert.equal(sim.baseOf(p).stats.str, str0);
  p.weapon = { type: 'sword', tier: 0, lvl: 0 }; sim.applyGear(p);
  assert.equal(p.skills.swords, sw0); assert.equal(p.stats.str, str0);
  // magic armor only counts while it holds
  p.amg = { r: 1, def: 5, mv: 5, st: { speed: 6 } }; sim.applyGear(p);
  const sp = p.stats.speed; p.armor = 0; sim.update(.05);
  assert.equal(p.stats.speed, sp - 6);
});

test('a fire weapon bursts, then burns without stacking', () => {
  const sim = createSim({}, { bots: 0 });
  sim.W.mobs = []; sim.W.geo.grid = new Map();
  const p = sim.addPlayer({ ...validateBuild(build), name: 'Pyro' });
  p.x = 1600; p.y = 0; p.skills.swords = 100; p.stats.dex = 100;
  p.weapon = { type: 'sword', tier: 0, lvl: 0, mg: { r: 3, pow: 20, spd: 20, fx: 'fire' } }; sim.applyGear(p);
  const m = { id: 999, kind: 'm', type: 'troll', z: 2, name: 'Cave Troll', x: 1630, y: 0, rad: 22, hp: 5000, maxHp: 5000, dmg: 0, spd: 0, armor: 0, armorMax: 0, cd: 99, wind: 0, stun: 99, scale: 1, aggro: 0, face: 1, walk: 0, act: true, blood: '#800' };
  sim.W.mobs.push(m);
  p.input = { mx: 0, my: 0, sp: 0, at: 1, bl: 0, a: 0, tx: 1630, ty: 0 };
  for (let i = 0; i < 200 && !m.burn; i++) sim.update(.05);
  assert.ok(m.burn, 'set alight');
  const first = m.burn;
  p.input.at = 0;
  for (let i = 0; i < 70; i++) sim.update(.05);
  assert.equal(m.burn, null, 'burning wears off after 3 s');
  assert.ok(first.dps > 0);
});
