import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FREE, clearWalk, nextStep, spots, type Point } from './nav.ts';

function walk(from: Point, to: Point): number {
  const p = { ...from };
  let travelled = 0;
  while (Math.hypot(p.x - to.x, p.z - to.z) > 0.3) {
    const s = nextStep(p, to, 0.4);
    const d = Math.hypot(s.x - p.x, s.z - p.z) || 1;
    const step = Math.min(0.1, d);
    p.x += ((s.x - p.x) / d) * step;
    p.z += ((s.z - p.z) / d) * step;
    travelled += step;
    assert.ok(travelled < 260, `lost between ${JSON.stringify(from)} and ${JSON.stringify(to)}`);
  }
  return travelled;
}

test('the nave has a clear line of at least 35 metres, and pillars block others', () => {
  assert.equal(clearWalk({ x: 0, z: 19 }, { x: 0, z: -19 }, 0.2), true);
  assert.equal(clearWalk({ x: -5, z: 19 }, { x: -5, z: -19 }, 0.4), false);
});

test('any place in the temple can be reached from any other', () => {
  const at = (k: number) => FREE[(k * 1597) % FREE.length];
  for (let k = 0; k < 40; k++) walk(at(k), at(k * 7 + 3));
});

test('every part of the temple has places to stand', () => {
  for (const p of [{ x: -28, z: 38 }, { x: -24, z: 21 }, { x: 0, z: 0 }, { x: -12, z: -5 }, { x: 13, z: 0 }, { x: 0, z: -30 }]) assert.ok(spots(p).length > 80);
});
