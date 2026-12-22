import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { decorate, expose, shell } from './decor.ts';
import { ROOMS, SOLIDS } from './layout.ts';
import { DOORS } from './temple.ts';

type P = [number, number];
const side = (p: P, q: P, r: P) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
/** How much of triangle a lies on triangle b. */
function shared(a: P[], b: P[]): number {
  const c = side(b[0], b[1], b[2]) < 0 ? [b[0], b[2], b[1]] : b;
  let poly = a;
  for (let i = 0; i < 3; i++) {
    const p = c[i], q = c[(i + 1) % 3], out: P[] = [];
    poly.forEach((v, k) => {
      const w = poly[(k + 1) % poly.length], s = side(p, q, v), t = side(p, q, w), m = s / (s - t);
      if (s >= 0) out.push(v);
      if (s * t < 0) out.push([v[0] + (w[0] - v[0]) * m, v[1] + (w[1] - v[1]) * m]);
    });
    poly = out;
  }
  return Math.abs(poly.reduce((sum, v, i) => { const w = poly[(i + 1) % poly.length]; return sum + v[0] * w[1] - w[0] * v[1]; }, 0)) / 2;
}

test('no two surfaces share a place, which would flicker', () => {
  const planes = new Map<string, { p: P[]; shape: number; what: string; d: number }[]>();
  let shape = 0;
  const take = (what: string, g: THREE.BufferGeometry) => {
    shape++;
    const at = g.attributes.position, index = g.index ? [...g.index.array] : Array.from({ length: at.count }, (_, i) => i);
    for (let i = 0; i < index.length; i += 3) {
      const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(at, index[i + k])), n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
      if (n.length() < 1e-5) continue;
      const lie = n.normalize().toArray(), flat = lie.map(Math.abs), axis = flat.indexOf(Math.max(...flat)), [a, b] = [0, 1, 2].filter((k) => k !== axis), d = n.dot(v[0]);
      const face = { p: v.map((q): P => [q.getComponent(a), q.getComponent(b)]), shape, what: `${what} near ${v[0].toArray().map((k) => k.toFixed(1))}`, d };
      for (const near of new Set([Math.floor(d / 0.01), Math.round(d / 0.01)])) { // in two overlapping rows, so that no pair falls between
        const key = [...lie.map((k) => Math.round(k * 200) + 0), near].join();
        if (!planes.has(key)) planes.set(key, []);
        planes.get(key)!.push(face);
      }
    }
  };
  for (const b of SOLIDS) if (b.look !== 'pillar' && b.area !== 'surface') take(`${b.area} ${b.look}`, shell(b));
  for (const r of ROOMS) if (r.area !== 'surface') take(`${r.area} floor`, shell({ ...r, base: -0.2, top: 0, look: 'floor' }));
  for (const { id, box: b } of DOORS) take(`${id} door`, new THREE.BoxGeometry(b.maxX - b.minX, b.top, b.maxZ - b.minZ).translate((b.minX + b.maxX) / 2, b.top / 2, (b.minZ + b.maxZ) / 2));
  decorate((area, skin, g) => { if (skin !== 'web') take(`${area} ${skin}`, expose(g)); });
  const clashes = new Set<string>();
  for (const list of planes.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.shape !== b.shape && Math.abs(a.d - b.d) < 0.002 && shared(a.p, b.p) > 1e-3) clashes.add(`${a.what} | ${b.what}`);
  }
  assert.deepEqual([...clashes].slice(0, 25), [], `${clashes.size} clashes`);
});
