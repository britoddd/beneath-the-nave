import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BoxGeometry, Group, Mesh, MeshBasicMaterial, Ray, Scene, Vector3 } from 'three';
import { COLLAPSE, FLAMES, HARDCORE, HEARTS, SENSES } from './data.ts';
import { sever } from './dismember.ts';
import { Hearts, Hold, heartSpots, landing } from './finale.ts';
import { DEBRIS, ROOMS, SOLIDS, SURFACE, roomAt } from './layout.ts';
import { FREE } from './nav.ts';
import { CRYPT, DOORS, ITEMS, HINTS, LETTER, MISSING, NOTES, SANCTUM, STAGES, newSave, objective, parseSave } from './temple.ts';
import { reworded } from './touch.ts';
import { ruled, setTemple } from './world.ts';

const reach = (x: number, z: number) => Math.min(...FREE.map((p) => Math.hypot(p.x - x, p.z - z)));
const total = (kinds: string[], arena: boolean) => ITEMS.filter((i) => kinds.includes(i.kind) && (i.stage === SANCTUM) === arena).reduce((n, i) => n + i.count, 0);

test('ammunition matches the budget (LV-3 and the boss arena)', () => {
  assert.equal(total(['revolver', 'rounds'], false), 14);
  assert.equal(total(['shotgun', 'shells'], false), 6);
  assert.equal(total(['rounds'], true), 6);
  assert.equal(total(['shells'], true), 4);
});

test('enemy numbers match the requirements, with never more than five at once', () => {
  const count: Record<string, number> = {};
  for (const s of STAGES) { assert.ok(s.foes.length <= 5); for (const [k] of s.foes) count[k] = (count[k] ?? 0) + 1; }
  assert.deepEqual(count, { cultist: 6, rifleman: 3, brute: 2, thrall: 4, priest: 1 });
});

test('the knife comes before the guardroom, and running past does not rouse the guard', () => {
  const { at: [x, z], foes: [[, fx, fz]] } = STAGES[0], knife = ITEMS.find((i) => i.id === 'knife')!.at, from = (px: number, pz: number) => Math.hypot(px - x, pz - z);
  assert.ok(from(knife[0], knife[2]) < from(-22, 34) - 1);
  for (let pz = 28; pz <= 40; pz++) { const far = Math.hypot(fx + 22, fz - pz), heard = SENSES.sprintNoise * SENSES.firstSteps; assert.ok(far > heard + 1 && far > heard * HARDCORE.ears); }
});

test('everything can be reached and lies in its own part of the temple', () => {
  for (const i of ITEMS) {
    assert.ok(reach(i.at[0], i.at[2]) < 1.5, `${i.id} is out of reach`);
    assert.equal(roomAt(i.at[0], i.at[2])?.area, STAGES[i.stage].area, i.id);
    const under = SOLIDS.filter((b) => b.base === 0 && b.top < 2 && i.at[0] > b.minX && i.at[0] < b.maxX && i.at[2] > b.minZ && i.at[2] < b.maxZ);
    assert.ok(Math.abs(i.at[1] - Math.max(0, ...under.map((b) => b.top))) < 0.1, `${i.id} floats or is buried`);
  }
  for (const s of STAGES) {
    for (const [kind, x, z] of s.foes) assert.ok(reach(x, z) < 0.4, `${kind} in ${s.name} stands inside something`);
    assert.ok(reach(s.at[0], s.at[1]) < 0.6, `${s.name} starts inside something`);
    assert.ok(reach(s.relief[0], s.relief[2]) < 0.8, `the spare bandage in ${s.name} is out of reach`);
  }
});

test('the way out can be walked past the fallen stone and up the stairs', () => {
  const boxes = [...SOLIDS, ...DEBRIS].filter((b) => b.look !== 'ceiling'), R = 0.4, STEP = 0.25, CELL = 0.25;
  const stand = (x: number, z: number, y: number): number | undefined => {
    let floor = 0;
    for (const b of boxes) {
      if (Math.hypot(x - Math.max(b.minX, Math.min(x, b.maxX)), z - Math.max(b.minZ, Math.min(z, b.maxZ))) >= R) continue;
      if (b.top > y + STEP) return undefined;
      floor = Math.max(floor, b.top);
    }
    return floor;
  };
  const queue: [number, number, number][] = [[0, -36, 0]], seen = new Set(['0,-36']);
  let out = false;
  for (const [x, z, y] of queue) {
    if (z > 60 && Math.abs(y - SURFACE) < 0.01) { out = true; break; }
    for (const [dx, dz] of [[CELL, 0], [-CELL, 0], [0, CELL], [0, -CELL]]) {
      const key = `${x + dx},${z + dz}`, floor = seen.has(key) || !roomAt(x + dx, z + dz) ? undefined : stand(x + dx, z + dz, y);
      if (floor === undefined) continue;
      seen.add(key);
      queue.push([x + dx, z + dz, floor]);
    }
  }
  assert.ok(out);
});

test('there is headroom over every step of the way up', () => {
  const over = (look: string) => SOLIDS.filter((b) => b.area === 'ascent' && b.look === look);
  for (const roof of over('ceiling')) for (const step of over('floor')) {
    if (step.minX < roof.maxX && step.maxX > roof.minX && step.minZ < roof.maxZ && step.maxZ > roof.minZ) assert.ok(roof.base - step.top >= 2.4, `${roof.base} over ${step.top}`);
  }
});

test('stone falls only onto open floor, and only where the roof is high', () => {
  setTemple(['great', 'sanctum'], true);
  const p = new Vector3(), radius = 0.4, things = [...SOLIDS, ...DEBRIS].filter((b) => b.look !== 'floor' && b.look !== 'ceiling');
  for (const r of ROOMS) {
    let deepest = 0;
    for (let x = r.minX - 0.9; x < r.maxX + 1; x += 0.31) for (let z = r.minZ - 0.9; z < r.maxZ + 1; z += 0.31) {
      const fall = landing(p.set(x, 0, z), radius), room = roomAt(x, z);
      if (!fall) continue;
      if (room === r) deepest = Math.max(deepest, fall);
      assert.ok(room && ['sanctum', 'nave', 'ascent'].includes(room.area) && p.y + fall <= room.height, `${x},${z}`);
      for (const b of things) assert.ok(b.top <= p.y || Math.hypot(x - Math.max(b.minX, Math.min(x, b.maxX)), z - Math.max(b.minZ, Math.min(z, b.maxZ))) >= radius - 1e-6, `${x},${z} is inside ${b.look}`);
    }
    if (r.area === 'ascent') assert.equal(deepest > COLLAPSE.open, r.height > 10, `the passage at ${r.minX},${r.minZ}`);
  }
});

test('the side torches catch one by one, the High Priest takes them, and the changed one keeps them', () => {
  const hold = new Hold(), boss = { kind: 'priest', state: 'circle', mood: 'unaware', position: new Vector3(), facing: new Vector3(0, 0, 1) };
  const least = () => Math.min(...ruled.levels), most = () => Math.max(...ruled.levels), burning = () => ruled.levels.filter((l) => l > 0.5).length;
  const run = (seconds: number, until = () => false) => { for (let t = 0; t < seconds; t += 1 / 60) { hold.update(1 / 60, boss); if (until()) return t; } return Infinity; };
  assert.equal(ruled.levels.length, 8);
  run(10);
  assert.equal(burning(), 2, 'only the altar candles before the fight');
  boss.mood = 'fighting';
  for (let torches = 1; torches <= 6; torches++) assert.ok(run(1.6, () => burning() === 2 + torches) < 1.6, `torch ${torches}`);
  boss.mood = 'searching'; run(0.1); boss.mood = 'fighting'; // losing sight of the player does not start it over
  for (let i = 0; i < 20; i++) {
    assert.ok(run(20, () => hold.state === 'taking') < 15, 'they go out again');
    assert.ok(run(5, () => hold.state === 'dark') >= FLAMES.take - 0.1, 'with a warning');
    run(1);
    assert.ok(most() < 0.01);
    if (i % 2) { boss.state = 'stagger'; run(0.1); boss.state = 'circle'; assert.equal(hold.state, 'lit'); } else assert.ok(run(20, () => hold.state === 'lit') < FLAMES.dark[1] + FLAMES.take + 0.1);
    run(1);
    assert.ok(least() > 0.95);
  }
  for (const h of ruled.hearts) h.alive = true;
  boss.kind = 'changed';
  run(3);
  assert.equal(run(60, () => most() > 0.01), Infinity, 'dark for good');
  boss.state = 'stagger';
  assert.equal(run(5, () => most() > 0.01), Infinity, 'even while it reels');
  for (let broken = 1; broken <= 3; broken++) { ruled.hearts[broken - 1].alive = false; run(2); assert.equal(burning(), broken * 2, 'each heart gives two torches back'); }
  boss.state = 'dead';
  run(3);
  assert.ok(least() > 0.95 && ruled.red < 0.01);
});

test('every heart can be reached and broken, wherever it grows', () => {
  for (const row of [0, 1, 2]) for (const { x, z, nx, nz } of heartSpots(row)) {
    assert.ok(reach(x + nx, z + nz) < 0.4, `a heart at ${x},${z} is out of reach`);
    assert.ok(SOLIDS.some((b) => b.look === 'pillar' && Math.abs(x - nx * 0.1 - (b.minX + b.maxX) / 2) < 0.6 && Math.abs(z - nz * 0.1 - (b.minZ + b.maxZ) / 2) < 0.6), 'on a pillar');
  }
  const hearts = new Hearts(new Scene());
  hearts.reset(true);
  assert.equal(hearts.beating, 3);
  for (let left = 2; left >= 0; left--) {
    const { at, out } = hearts.places[0], from = at.clone().addScaledVector(out, 1.4), found = hearts.aim(new Ray(from, out.clone().negate()), 1.5, 0)!;
    assert.ok(found.distance < 1.2);
    assert.ok(!hearts.hurt(found.index, HEARTS.health - 1));
    assert.ok(hearts.hurt(found.index, 1));
    assert.equal(hearts.beating, left);
  }
  const scene = new Scene(), lost = new Hearts(scene);
  lost.reset(true);
  lost.update(0.1, new Vector3(0, 1.9, -34));
  assert.ok(scene.children.some((o) => o.visible));
  lost.reset(false);
  lost.update(0.1);
  assert.ok(scene.children.every((o) => !o.visible) && ruled.hearts.every((h) => !h.alive && !h.beat), 'nothing of a lost fight is left in the next');
  assert.ok(HEARTS.guard.every((g, i) => i === 0 ? g >= 1 : g < HEARTS.guard[i - 1]));
});

test('a cut limb grows back whole, even if another came off since', () => {
  const root = new Group(), limbs = [0, 1].map((x) => { const bone = new Bone(), mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial()); bone.position.x = x; bone.add(mesh); root.add(bone); return { bone, mesh }; });
  const left = () => limbs.map(({ mesh }) => mesh.geometry.index!.count), before = root.children.length;
  const leg = sever(root, [limbs[0].bone], 0.1);
  sever(root, [limbs[1].bone], 0.1);
  assert.deepEqual(left(), [0, 0]);
  leg.restore();
  assert.deepEqual(left(), [36, 0]);
  assert.equal(root.children.length, before + 1, 'only the other stump is left');
  sever(root, [limbs[0].bone], 0.1);
  assert.deepEqual(left(), [0, 0], 'it can be cut again');
  const hearts = new Hearts(new Scene());
  hearts.reset(false);
  hearts.sprout();
  assert.equal(hearts.beating, 1);
});

test('on a phone no hint names a key', () => {
  for (const hint of Object.values(HINTS)) assert.doesNotMatch(reworded(hint), /mouse|Ctrl|\b[A-Z]:/);
  assert.equal(reworded('E: Take the axe'), 'Take the axe');
});

test('a save survives a round trip, and damaged ones are refused', () => {
  for (const i of STAGES.keys()) assert.deepEqual(parseSave(JSON.stringify(newSave(i))), newSave(i));
  assert.equal(parseSave(JSON.stringify(newSave(4, true)))?.hardcore, true);
  const good = newSave(4);
  for (const bad of [null, '', '{', 'null', '[]', '5']) assert.equal(parseSave(bad), undefined);
  for (const change of [{ stage: 9 }, { stage: 1.5 }, { health: 0 }, { health: 'x' }, { revolver: [7, 0] }, { shotgun: 3 }, { taken: [1] }, { open: undefined }, { run: null }, { hardcore: 'yes' }, { run: { seconds: 'x', deaths: 0 } }, { run: { seconds: 1, deaths: -1 } }, { run: { seconds: 9, deaths: 0, at: [1, 2, 3] } }, { run: { seconds: 9, deaths: 0, at: [1, 2, 3, 'x'] } }]) assert.equal(parseSave(JSON.stringify({ ...good, ...change })), undefined);
});

test('every note has its text, under 80 words', () => {
  assert.match(objective(SANCTUM, (id) => id === 'ellis'), /letter/, 'the last one begins the escape, so it is asked for');
  for (const i of ITEMS) if (i.kind === 'note') assert.ok(NOTES[i.id], i.id);
  for (const [id, text] of [['letter', LETTER], ...Object.entries(NOTES).map(([id, n]) => [id, n.text])]) assert.ok(text.split(/\s+/).length < 80, `${id}: ${text.split(/\s+/).length} words`);
});

test('what a door needs is found before it', () => {
  for (const id of ['lantern', 'knife', 'axe', 'revolver', 'shotgun']) assert.ok(MISSING[id] && DOORS.some((d) => d.needs.includes(id)), `${id} can be left behind`);
  for (const d of DOORS) for (const id of d.needs) if (id !== 'ellis') assert.ok(ITEMS.find((i) => i.id === id)!.stage < (d.stage ?? CRYPT), d.id);
});
