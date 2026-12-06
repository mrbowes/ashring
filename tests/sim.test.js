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
