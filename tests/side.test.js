import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLevel, moveBody, sideRing, SIDE_RING_END } from '../shared/side/level.js';
import { createSideSim } from '../shared/side/sim.js';

test('side level: same seed, same level; gates at each ring edge', () => {
  const a = buildLevel(7), b = buildLevel(7);
  assert.deepEqual(a.solids, b.solids);
  assert.equal(a.gates.length, 2);
  assert.equal(sideRing(0), 0); assert.equal(sideRing(SIDE_RING_END[0] + 1), 1); assert.equal(sideRing(-SIDE_RING_END[0] - 1), 1);
});

test('side physics: you land on the floor and on ledges, and walls stop you', () => {
  const lv = buildLevel(3), e = { x: 0, y: -100, vx: 0, vy: 0, w: 12, h: 30 };
  for (let i = 0; i < 60; i++) moveBody(e, 1 / 60, lv);
  assert.equal(e.y, 0); assert.ok(e.onGround);
  const p = lv.plats[0], f = { x: p.x + p.w / 2, y: p.y - 40, vx: 0, vy: 0, w: 12, h: 30 };
  for (let i = 0; i < 60; i++) moveBody(f, 1 / 60, lv);
  assert.equal(f.y, p.y);
  const wall = lv.solids.find(s => s.end), g = { x: wall.x - 20, y: 0, vx: 300, vy: 0, w: 12, h: 30 };
  for (let i = 0; i < 30; i++) moveBody(g, 1 / 60, lv);
  assert.ok(g.x + 6 <= wall.x + .1);
});

test('side sim: a minute of play without errors, and the player can die and rise again', () => {
  let died = false;
  const s = createSideSim({ died: () => { died = true; } }, { cls: 'brawler', seed: 11 });
  for (let i = 0; i < 1200; i++) s.update(.05, { mx: i % 200 < 100 ? 1 : -1, attack: true, jump: i % 40 < 5, jumpPressed: i % 40 === 0, aim: 0, faceAim: false });
  const P = s.W.player; P.hp = 1; P.armor = 0; P.stats.dex = P.stats.luck = P.stats.speed = 0;
  const m = s.W.mobs.find(m => !m.ranged) || s.W.mobs[0];
  m.x = P.x + 20; m.y = P.y; m.cd = 0; m.wind = 0; m.stun = 0; m.aggroT = 5; m.sees = true;
  for (let i = 0; i < 200 && !P.dead; i++) s.update(.05, { mx: 0 });
  assert.ok(P.dead && died);
  s.respawnPlayer(); assert.ok(!P.dead && P.hp === P.maxHp);
});
