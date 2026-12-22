import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ENEMIES, PELLETS, REVOLVER, SHOTGUN } from './data.ts';
import * as R from './rules.ts';

test('stamina drains to zero, blocks actions, then refills after the delay', () => {
  const f = R.newFighter();
  f.stamina = 5;
  assert.equal(R.spend(f, 20), true);
  assert.equal(f.stamina, 0);
  assert.equal(R.spend(f, 1), false);
  assert.equal(R.startBlock(f), false);
  assert.equal(R.startSidestep(f), false);
  R.tick(f, 0.7);
  assert.equal(f.stamina, 0);
  R.tick(f, 0.2);
  assert.ok(f.stamina > 0);
});

test('a phone draws as finely as it can keep up with', () => {
  const run = (ms: (height: number) => number) => { const p = new R.Pace(); for (let i = 0; i < 80; i++) p.feed(ms(p.height)); return p.height; };
  assert.equal(run(() => 16.7), 600, 'a fast one goes up');
  assert.equal(run((h) => Math.max(16.7, h / 18)), 330, 'a slow one goes down until it is smooth');
  assert.equal(run(() => 33), 480, 'one held at 30 to save power loses nothing');
  const p = new R.Pace(); p.feed(40); for (let i = 0; i < 20; i++) p.feed(16.7);
  assert.equal(p.height, 600, 'one hitch is forgiven');
});

test('block timing decides between parry, block and hit', () => {
  const f = R.newFighter();
  R.startBlock(f);
  R.tick(f, 0.15);
  assert.equal(R.receive(f, 20, 'melee', 0), 'parried');
  assert.equal(f.health, 100);
  R.tick(f, 0.2);
  assert.equal(R.receive(f, 20, 'melee', 0), 'blocked');
  assert.ok(Math.abs(f.health - 94) < 1e-9);
  assert.equal(f.stamina, 75);
  assert.equal(R.receive(f, 20, 'melee', Math.PI), 'hit', 'attacks from behind ignore the block');
  assert.equal(R.receive(f, 35, 'bullet', 0), 'hit', 'bullets ignore the block');
});

test('mashing block does not parry', () => {
  const f = R.newFighter();
  R.startBlock(f);
  f.blocking = false;
  R.tick(f, 0.1);
  R.startBlock(f);
  assert.equal(R.receive(f, 20, 'melee', 0), 'blocked');
});

test('sidestep avoids damage only while invulnerable', () => {
  const f = R.newFighter();
  R.startSidestep(f);
  R.tick(f, 0.2);
  assert.equal(R.receive(f, 20, 'melee', 0), 'dodged');
  R.tick(f, 0.1);
  assert.equal(R.receive(f, 20, 'melee', 0), 'hit');
  assert.equal(f.health, 80);
});

test('running out of stamina while blocking drops the guard', () => {
  const f = R.newFighter();
  f.stamina = 20;
  R.startBlock(f);
  R.tick(f, 0.3);
  R.receive(f, 20, 'melee', 0);
  R.tick(f, 0.01);
  assert.equal(f.blocking, false);
});

const human = { monster: false, unaware: false }, monster = { monster: true, unaware: false };

test('humans lose limbs only to a killing blow, monsters lose them alive', () => {
  assert.equal(R.maims('axeHeavy', 'armL', true, false), true);
  assert.equal(R.maims('axeHeavy', 'armL', false, false), false);
  assert.equal(R.maims('axeHeavy', 'armL', false, true), true);
  assert.equal(R.maims('axeHeavy', 'body', true, true), false);
  assert.equal(R.maims('axeLight', 'head', true, false), false);
  assert.equal(R.maims('revolver', 'head', true, false), false);
  assert.equal(R.maims('revolver', 'head', false, true), true);
  assert.equal(R.maims('revolver', 'armL', false, true), false);
});

test('buckshot severs only up close and with enough pellets on one limb', () => {
  assert.equal(R.maims('shotgun', 'legL', false, true, 4, 5), true);
  assert.equal(R.maims('shotgun', 'legL', false, true, 6, 9), false);
  assert.equal(R.maims('shotgun', 'legL', false, true, 4, 2), false);
});

test('revolver reloads one round at a time and keeps them when interrupted', () => {
  const g = R.newGun(REVOLVER, 0, 3);
  assert.equal(R.fire(g), 'empty');
  assert.equal(R.startReload(g), true);
  assert.equal(R.tickGun(g, 0.7), true);
  assert.equal(R.tickGun(g, 0.3), false);
  assert.equal(R.fire(g), 'fired');
  assert.deepEqual([g.loaded, g.spare, g.reloading], [0, 2, false]);
  assert.equal(R.fire(g), 'wait');
  R.startReload(g);
  for (let i = 0; i < 30; i++) R.tickGun(g, 0.1);
  assert.deepEqual([g.loaded, g.spare, g.reloading], [2, 0, false]);
});

test('shotgun reloads both shells in 2.5 seconds', () => {
  const g = R.newGun(SHOTGUN, 0, 6);
  R.startReload(g);
  let t = 0;
  while (g.reloading) { R.tickGun(g, 0.05); t += 0.05; }
  assert.deepEqual([g.loaded, g.spare], [2, 4]);
  assert.ok(Math.abs(t - 2.5) < 0.11);
});

test('damage matches the requirements', () => {
  assert.equal(R.damageFor('revolver', 'head', human), 150);
  assert.equal(R.damageFor('revolver', 'head', monster), 60);
  assert.equal(R.damageFor('revolver', 'head', { ...human, headshot: ENEMIES.brute.headshot }), 37.5);
  assert.equal(R.damageFor('revolver', 'body', human), 60);
  assert.equal(R.damageFor('revolver', 'body', { ...human, bullet: ENEMIES.priest.bullet }), 42);
  assert.equal(R.damageFor('axeLight', 'head', human), 70);
  assert.equal(R.damageFor('axeHeavy', 'legR', human), 100);
  assert.equal(R.damageFor('shotgun', 'body', human) * PELLETS.count, 168);
  assert.equal(R.damageFor('shotgun', 'body', human, 8) * PELLETS.count, 168);
  assert.equal(R.damageFor('shotgun', 'body', human, 18), 0);
  assert.equal(R.damageFor('shotgun', 'body', { ...human, buckshot: ENEMIES.brute.buckshot }, 12), 0);
  assert.equal(R.damageFor('shotgun', 'body', { ...human, buckshot: ENEMIES.brute.buckshot }, 5) * PELLETS.count, 63);
  assert.equal(R.damageFor('knife', 'body', human), 20);
  assert.equal(R.damageFor('knife', 'body', { monster: false, unaware: true }), Infinity);
  assert.equal(R.damageFor('knife', 'body', { monster: true, unaware: true }), 20);
});

test('brutes shrug off everything but heavy blows and buckshot', () => {
  assert.equal(R.interrupts('revolver', true, false), false);
  assert.equal(R.interrupts('axeLight', true, false), false);
  assert.equal(R.interrupts('axeHeavy', true, true), true);
  assert.equal(R.interrupts('axeLight', false, true), false);
  assert.equal(R.interrupts('axeLight', false, false), true);
});

test('a bandage heals only when finished, and a hit cancels it unspent', () => {
  const f = R.newFighter();
  assert.equal(R.startHeal(f), false, 'nothing to heal');
  f.health = 30;
  R.startHeal(f);
  R.tick(f, 2.9);
  R.receive(f, 10, 'melee', 0);
  R.tick(f, 1);
  assert.deepEqual([f.health, f.bandages], [20, 2]);
  R.startHeal(f);
  R.tick(f, 3.1);
  assert.deepEqual([f.health, f.bandages, f.healing], [60, 1, 0]);
});

test('finishers need a staggered, badly hurt human', () => {
  assert.equal(R.canFinish(24, 100, true, false), true);
  assert.equal(R.canFinish(25, 100, true, false), false);
  assert.equal(R.canFinish(10, 100, false, false), false);
  assert.equal(R.canFinish(10, 150, true, true), false);
});

test('false jumps of the mouse are told from quick turns', () => {
  for (const half of [683, 960, 1280]) for (const ms of [7, 16.7, 50, 100]) assert.ok(R.flung(half, 0, ms, 1) && R.flung(-half, 3, ms, 1), `${half} px in ${ms} ms`);
  for (const ms of [16.7, 33, 50]) assert.ok(!R.flung(ms * 12, ms * 5, ms, 1)); // half a turn in an eighth of a second
  assert.ok(!R.flung(1000, 0, 40, 0.4)); // a slower setting needs a longer way
});
