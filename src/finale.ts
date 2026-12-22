// The way out: falling stone, then what waits at the surface.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLLAPSE, FLAMES, HEARTS } from './data.ts';
import { SOLIDS, SURFACE, roomAt } from './layout.ts';
import type { Models } from './rig.ts';
import { sound } from './sound.ts';
import { LIGHTS } from './temple.ts';
import { SANCTUM_LIGHTS, ceilingOver, collide, ruled } from './world.ts';

const ROCKS = 320, RINGS = 24, GRAINS = 400; // pools: the oldest is used again
const REST = 3, SHRINK = 0.7, SETTLE = 1.8; // seconds a stone lies, sinks away, and its dust hangs
const { lerp, randFloat, smoothstep } = THREE.MathUtils;
const ground = SOLIDS.filter((b) => b.look === 'floor');
const at = new THREE.Vector3(), aside = new THREE.Vector3(), size = new THREE.Vector3();
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Euler(), tint = new THREE.Color();

/** Sets the height of the open floor a stone this wide would land on, and returns how far it falls: 0 where it cannot. */
export function landing(p: THREE.Vector3, radius: number): number {
  const area = roomAt(p.x, p.z)?.area;
  if (area !== 'sanctum' && area !== 'nave' && area !== 'ascent') return 0;
  p.y = 0;
  for (const b of ground) if (p.x > b.minX - radius && p.x < b.maxX + radius && p.z > b.minZ - radius && p.z < b.maxZ + radius) p.y = Math.max(p.y, b.top);
  collide(aside.copy(p), radius);
  return aside.equals(p) ? ceilingOver(p, radius) - p.y : 0;
}

/** `size` 0 is unused, `harm` is how far from its middle it hurts, and below 0 `time` is what is left before it breaks loose. */
interface Rock { p: THREE.Vector3; v: THREE.Vector3; size: number; flat: number; harm: number; floor: number; angle: number; spin: number; fall: number; time: number; down: boolean }

/** A small picture made in code: `value` gives channel `c` of dot `i`, 16 to a row. */
function picture(value: (i: number, c: number) => number, filter: THREE.MagnificationTextureFilter): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(1024).map((_, k) => value(k >> 2, k % 4)), 16, 16);
  t.magFilter = filter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

export class Collapse {
  private rocks: Rock[] = Array.from({ length: ROCKS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), size: 0, flat: 1, harm: 0, floor: 0, angle: 0, spin: 0, fall: 1, time: 0, down: false }));
  private grains = Array.from({ length: GRAINS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), thick: 0, time: SETTLE }));
  private stones = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 1.7, 1.7), new THREE.MeshLambertMaterial({ flatShading: true }), ROCKS);
  // rings are added to the light of the floor, so a darker one is a fainter one
  private rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.66, 1, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), RINGS);
  private dust: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private all = new THREE.Group();
  private nextRock = 0;
  private nextGrain = 0;
  private time = 0;
  private next = 2;
  private wave = 0; // stones left in this one
  private last = new THREE.Vector3();
  private heading = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const corner = this.stones.geometry.attributes.position; // broken masonry: a block with every corner knocked about
    for (let i = 0; i < corner.count; i++) {
      const c = (corner.getX(i) > 0 ? 4 : 0) + (corner.getY(i) > 0 ? 2 : 0) + (corner.getZ(i) > 0 ? 1 : 0);
      corner.setXYZ(i, corner.getX(i) * (0.5 + (c * 5 % 8) / 13), corner.getY(i) * (0.5 + (c * 3 % 8) / 13), corner.getZ(i) * (0.5 + (c * 7 % 8) / 13));
    }
    const speck = Array.from({ length: 256 }, () => 0.6 + Math.random() * 0.4);
    this.stones.material.map = picture((i, c) => [0x7c, 0x6e, 0x5f, 0xff][c] * (c < 3 ? speck[i] : 1), THREE.NearestFilter);
    this.stones.material.map.colorSpace = THREE.SRGBColorSpace;
    this.stones.material.map.repeat.set(2, 2);
    const map = picture((i, c) => (c < 3 ? 255 : 255 * Math.max(0, 1 - Math.hypot((i % 16) - 7.5, (i >> 4) - 7.5) / 8)), THREE.LinearFilter);
    this.dust = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 1.7, map, vertexColors: true, transparent: true, depthWrite: false }));
    this.dust.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GRAINS * 3), 3));
    this.dust.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(GRAINS * 4), 4));
    this.rings.setColorAt(0, tint); // makes room for the colours
    for (const o of [this.stones, this.rings, this.dust]) { o.frustumCulled = false; this.all.add(o); }
    scene.add(this.all);
    this.reset();
  }

  reset(): void {
    this.time = this.wave = 0;
    this.next = 2;
    this.all.visible = false;
    for (const r of this.rocks) r.size = 0;
    for (const g of this.grains) g.time = SETTLE;
  }

  private throwRock(p: THREE.Vector3, floor: number, width: number, wait: number): Rock {
    const r = this.rocks[this.nextRock++ % ROCKS];
    r.p.copy(p);
    r.v.set(0, 0, 0);
    r.size = width; r.floor = floor; r.time = -wait;
    r.flat = 0.75; r.harm = 0; r.down = false;
    r.angle = Math.random() * 6; r.spin = randFloat(-4, 4);
    return r;
  }

  private puff(p: THREE.Vector3, count: number, speed: number, lift = 0): void {
    for (let i = 0; i < count; i++) {
      const g = this.grains[this.nextGrain++ % GRAINS], a = Math.random() * 6.28;
      g.v.set(Math.cos(a) * speed * Math.random(), (Math.random() + lift) * speed * 0.5, Math.sin(a) * speed * Math.random());
      g.p.copy(p).addScaledVector(g.v, 0.35);
      g.thick = randFloat(0.1, 0.3);
      g.time = 0;
    }
  }

  /** Something breaks loose at random: anywhere within reach, thinning out with distance from where the player is heading. */
  private loosen(player: THREE.Vector3): void {
    const far = Math.random() ** COLLAPSE.spread * COLLAPSE.reach, a = Math.random() * 6.28, kind = Math.random();
    const slab = kind < COLLAPSE.slabs, width = slab ? randFloat(0.75, 1.05) : randFloat(0.25, 0.52);
    at.copy(player).addScaledVector(this.heading, COLLAPSE.ahead);
    at.x += Math.cos(a) * far; at.z += Math.sin(a) * far;
    const height = landing(at, width), floor = at.y;
    if (!height) return;
    at.y += height;
    if (height < COLLAPSE.open || kind > 1 - COLLAPSE.grit) { // a low roof holds, and only lets its dirt through
      for (let i = 0; i < 4; i++) this.throwRock(at, floor, randFloat(0.03, 0.09), i * 0.12).v.set(randFloat(-0.2, 0.2), 0, randFloat(-0.2, 0.2));
      return this.puff(at, 2, 0.4, -4);
    }
    if (roomAt(at.x, at.z)!.area === 'ascent' && Math.random() > COLLAPSE.shafts) return;
    const r = this.throwRock(at, floor, width, COLLAPSE.loose);
    r.harm = COLLAPSE.width * (slab ? COLLAPSE.slabWidth : 1);
    r.fall = Math.sqrt(2 * height / COLLAPSE.gravity);
    if (slab) { r.flat = 0.35; r.spin *= 0.4; }
    this.puff(at, slab ? 8 : 4, 0.6, -5);
  }

  /** Breaks on the floor: what is left lies there for a while, and nothing of it is in the way. */
  private land(r: Rock): void {
    r.down = true;
    r.time = r.angle = 0;
    r.p.y = r.floor + r.size * r.flat * 0.4;
    if (!r.harm) return;
    at.copy(r.p);
    this.puff(at, 5 + r.size * 12, 1.2 + r.size * 1.5);
    if (r.size > 0.35) sound.crack(r.p); // the small ones would drown everything else
    if (r.size > 0.6) sound.slam(r.p);
    for (let i = 2 + r.size * 7; i > 0; i--) {
      const out = randFloat(0.4, 1.1 + r.size), a = Math.random() * 6.28, up = randFloat(1.5, 3.5), flight = 2 * up / COLLAPSE.gravity;
      at.copy(r.p); at.x += Math.cos(a) * out; at.z += Math.sin(a) * out;
      if (landing(at, 0.1)) this.throwRock(r.p, at.y, r.size * randFloat(0.15, 0.42), 0).v.set(Math.cos(a) * out / flight, up, Math.sin(a) * out / flight);
    }
    r.size *= 0.6;
  }

  /** Stone falls in waves, thicker the longer the way out takes. */
  update(dt: number, player: THREE.Vector3, struck: (from: THREE.Vector3) => void): void {
    this.heading.subVectors(player, this.last).setY(0).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 6);
    this.last.copy(player);
    this.time += dt;
    this.next -= dt;
    if (this.next <= 0 && roomAt(player.x, player.z)?.area !== 'surface') {
      const hurry = lerp(1, COLLAPSE.soonest, Math.min(1, this.time / COLLAPSE.hurry));
      if (this.wave <= 0) { this.wave = Math.round(randFloat(...COLLAPSE.wave)); sound.rumble(0.7); }
      this.loosen(player);
      this.next = hurry * (--this.wave ? COLLAPSE.gap * 2 * Math.random() : randFloat(...COLLAPSE.lull));
    }

    let stones = 0, rings = 0, grains = 0;
    this.rocks.forEach((r, i) => {
      if (!r.size) return;
      r.time += dt;
      if (r.harm && !r.down && rings < RINGS) { // a ring for what may still reach the player, or be walked into
        const near = 1 - smoothstep(Math.hypot(player.x - r.p.x, player.z - r.p.z), COLLAPSE.shown * 0.5, COLLAPSE.shown);
        const soon = (r.time + COLLAPSE.loose) / (r.fall + COLLAPSE.loose);
        if (near > 0) {
          this.rings.setMatrixAt(rings, m.makeScale(r.harm, 1, r.harm).setPosition(r.p.x, r.floor + 0.03, r.p.z));
          this.rings.setColorAt(rings++, tint.set(0xd9b98a).multiplyScalar(near * (0.12 + 0.33 * soon)));
        }
      }
      if (r.time < 0) return;
      if (!r.down) {
        r.v.y -= COLLAPSE.gravity * dt;
        r.p.addScaledVector(r.v, dt);
        r.angle += r.spin * dt;
        if (r.p.y <= r.floor + r.size * r.flat * 0.4) {
          if (r.harm && Math.hypot(player.x - r.p.x, player.z - r.p.z) < r.harm && Math.abs(player.y - r.floor) < 1.5) struck(r.p);
          this.land(r);
        }
      } else if (r.time > REST) { r.size = 0; return; }
      const left = r.size * (r.down ? Math.min(1, (REST - r.time) / SHRINK) : 1);
      m.compose(r.p, q.setFromEuler(turn.set(r.angle, i + r.angle * 0.6, 0)), size.set(left, left * r.flat, left * 0.8));
      this.stones.setMatrixAt(stones++, m);
    });
    const { position, color } = this.dust.geometry.attributes;
    for (const g of this.grains) {
      if ((g.time += dt) > SETTLE) continue;
      g.p.addScaledVector(g.v, dt);
      g.v.multiplyScalar(Math.exp(-2 * dt));
      position.setXYZ(grains, g.p.x, g.p.y, g.p.z);
      color.setXYZW(grains++, 0.13, 0.08, 0.05, g.thick * (1 - g.time / SETTLE));
    }
    this.all.visible = true;
    this.stones.count = stones;
    this.rings.count = rings;
    this.dust.geometry.setDrawRange(0, grains);
    this.stones.instanceMatrix.needsUpdate = this.rings.instanceMatrix.needsUpdate = this.rings.instanceColor!.needsUpdate = position.needsUpdate = color.needsUpdate = true;
  }
}

/**
 * The High Priest's hold on the flames. The side torches are dark until the fight begins, then catch one by one from the altar to the door.
 * From then on the boss takes them now and again, and whatever staggers it breaks the hold. Once changed, it keeps them in its hearts.
 */
export class Hold {
  state: 'waiting' | 'kindling' | 'lit' | 'taking' | 'dark' = 'lit';
  private timer = 0;
  private wait = 0;
  private boss?: object;
  private form = '';
  private opening = false; // the first time, the altar candles are burning already
  private count = 0;

  /** @returns whether the first torch has just gone out */
  update(dt: number, boss?: { kind: string; state: string; mood: string; position: THREE.Vector3; facing: THREE.Vector3 }): boolean {
    const n = ruled.levels.length, before = this.state, changed = boss?.kind === 'changed';
    const enter = (state: Hold['state'], wait: number) => { this.state = state; this.timer = this.count = 0; this.wait = wait; };
    const between = ([from, to]: number[]) => randFloat(from, to);
    this.timer += dt;
    if (!boss || boss.state === 'dead') { this.boss = undefined; if (before !== 'lit') enter('lit', 0); }
    else {
      if (boss !== this.boss || boss.kind !== this.form) {
        this.boss = boss;
        this.form = boss.kind;
        if (changed) enter('taking', FLAMES.rise); else enter('waiting', 0);
      } else if (before === 'waiting') { if (boss.mood === 'fighting') { this.opening = true; enter('kindling', FLAMES.kindle); } }
      else if (boss.state === 'broken') { if (before !== 'lit') enter('lit', FLAMES.first); }
      else if (before !== 'lit' && boss.state === 'stagger' && !changed) enter('lit', between(FLAMES.every)); // the hold is broken: all at once
      else if (this.timer > this.wait) {
        if (before === 'lit') enter('taking', FLAMES.take);
        else if (before === 'taking') enter('dark', changed ? Infinity : between(FLAMES.dark));
        else if (before === 'dark') enter('kindling', FLAMES.take);
        else { enter('lit', this.opening ? FLAMES.first : between(FLAMES.every)); this.opening = false; }
      }
      ruled.at.copy(boss.position).addScaledVector(boss.facing, 0.9).setY(changed ? 2.9 : 2.2);
    }
    if (before !== 'lit' && before !== 'kindling' && this.state === 'lit' && boss) sound.flare();
    const count = this.state === 'taking' || this.state === 'kindling' ? Math.min(n, Math.floor((this.timer / this.wait) * n) + (this.state === 'taking' ? 1 : 0)) : 0;
    const candle = (i: number) => LIGHTS[SANCTUM_LIGHTS[i]][3] < 0.7;
    if (count > this.count) if (this.state === 'taking') sound.snuff(); else if (!this.opening || !candle(count - 1)) sound.kindle(new THREE.Vector3(...(LIGHTS[SANCTUM_LIGHTS[count - 1]].slice(0, 3) as [number, number, number])));
    this.count = count;
    const full = boss?.state === 'broken' ? FLAMES.scene : 1;
    ruled.levels.forEach((level, i) => {
      const burns = { waiting: candle(i), kindling: i < count || (this.opening && candle(i)), lit: true, taking: i >= count, dark: changed && !candle(i) && !ruled.hearts[i >> 1].alive }[this.state]; // every heart that breaks gives two torches back
      ruled.levels[i] += ((burns ? full : 0) - level) * Math.min(1, dt * (this.state === 'kindling' ? 5 : 9));
    });
    ruled.red += ((changed && boss?.state !== 'dead' ? 1 : 0) - ruled.red) * Math.min(1, dt * 3);
    return before === 'lit' && this.state === 'taking' && !changed;
  }
}

const PILLARS = [-40, -34, -28], SIDE = 6.5, FACE = 0.6; // of the sanctum: the rows, how far they stand from the middle, and half their width
/** Where a heart can grow: any face of either pillar in its row. */
export const heartSpots = (row: number) => [-SIDE, SIDE].flatMap((x) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([nx, nz]) => ({ x: x + nx * FACE, z: PILLARS[row] + nz * FACE, nx, nz })));

/** What the High Priest's change grows on the pillars. While they beat, the boss is all but whole; each that breaks weakens it. */
export class Hearts {
  private hearts: { root: THREE.Group; body: THREE.Mesh; skin: THREE.MeshLambertMaterial; health: number; size: number; flinch: number }[];
  private threads = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  private time = 0;

  constructor(scene: THREE.Scene) {
    const body = new THREE.IcosahedronGeometry(HEARTS.radius, 2), p = body.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = at.fromBufferAttribute(p, i), lump = 1 + Math.sin(v.x * 17 + v.y * 9) * 0.09 + Math.sin(v.y * 21 - v.x * 13) * 0.07;
      p.setXYZ(i, v.x * lump * (0.82 + v.y * 0.5), v.y * lump * 1.15, v.z * lump * 0.8);
    }
    body.computeVertexNormals();
    const roots: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 11; i++) { // flat against the stone, thinner and more crooked the farther they reach
      let angle = (i / 11) * Math.PI * 2 + Math.sin(i * 5) * 0.2, x = Math.cos(angle) * 0.2, y = Math.sin(angle) * 0.25, thick = 0.05;
      for (let k = 0; k < 5; k++) {
        const long = 0.2 + ((i * 7 + k * 3) % 5) * 0.05, dx = Math.cos(angle) * long, dy = Math.sin(angle) * long;
        if (Math.abs(x + dx) > FACE - 0.03) break;
        roots.push(new THREE.CylinderGeometry(thick * 0.72, thick, long * 1.1, 5).rotateZ(angle - Math.PI / 2).translate(x + dx / 2, y + dy / 2, 0));
        x += dx; y += dy; thick *= 0.72;
        angle += Math.sin(i * 3.7 + k * 2.3) * 0.7;
      }
    }
    const veins = mergeGeometries(roots), sinew = new THREE.MeshLambertMaterial({ color: 0x5a1410, emissive: 0x240300 });
    this.hearts = PILLARS.map(() => {
      const root = new THREE.Group(), skin = new THREE.MeshLambertMaterial({ color: 0x6e120c, emissive: 0xd81400, flatShading: true }), mesh = new THREE.Mesh(body, skin);
      mesh.position.z = 0.12;
      root.add(mesh, new THREE.Mesh(veins, sinew));
      root.visible = false;
      scene.add(root);
      return { root, body: mesh, skin, health: 0, size: 0, flinch: 0 };
    });
    this.threads.frustumCulled = false;
    this.threads.visible = false;
    scene.add(this.threads);
  }

  get beating(): number { return this.hearts.filter((h) => h.health > 0).length; }
  /** The middle of each that still beats, and which way it faces. */
  get places(): { n: number; at: THREE.Vector3; out: THREE.Vector3 }[] { return this.hearts.map((h, i) => ({ ...h, n: i + 1 })).filter((h) => h.health > 0).map(({ n, root }) => ({ n, at: root.position, out: new THREE.Vector3(0, 0, 1).applyQuaternion(root.quaternion) })); }

  reset(grow: boolean): void {
    this.threads.visible = false; // or those of a lost fight would hang in the next
    this.hearts.forEach((_, row) => this.place(row, grow));
  }

  /** One more, where none beats. */
  sprout(): void {
    const free = [0, 1, 2].filter((row) => this.hearts[row].health <= 0);
    if (free.length) this.place(free[Math.floor(Math.random() * free.length)], true);
  }

  private place(row: number, grow: boolean): void {
    const h = this.hearts[row], spots = heartSpots(row), { x, z, nx, nz } = spots[Math.floor(Math.random() * spots.length)];
    h.health = grow ? HEARTS.health : 0;
    h.size = h.flinch = 0;
    h.root.position.set(x, HEARTS.height, z);
    h.root.rotation.y = Math.atan2(nx, nz);
    h.root.visible = ruled.hearts[row].alive = grow;
    ruled.hearts[row].at.set(x + nx * 1.1, HEARTS.height + 0.3, z + nz * 1.1);
    ruled.hearts[row].beat = 0;
  }

  /** The heart this line meets first, if any. */
  aim(ray: THREE.Ray, range: number, reach: number): { index: number; distance: number; point: THREE.Vector3 } | undefined {
    let best: ReturnType<Hearts['aim']>;
    this.hearts.forEach((h, index) => {
      if (h.health <= 0) return;
      h.body.getWorldPosition(at);
      const point = ray.closestPointToPoint(at, new THREE.Vector3()), distance = Math.max(0, point.distanceTo(ray.origin) - HEARTS.radius);
      if (point.distanceTo(at) - HEARTS.radius > reach || distance > range || (best && best.distance <= distance)) return;
      best = { index, distance, point: point.sub(at).clampLength(0, HEARTS.radius).add(at) };
    });
    return best;
  }

  /** @returns whether it broke */
  hurt(index: number, damage: number): boolean {
    const h = this.hearts[index];
    if (h.health <= 0) return false;
    h.health -= damage;
    h.flinch = 1;
    if (h.health > 0) return false;
    ruled.hearts[index].alive = false;
    return true;
  }

  update(dt: number, boss?: THREE.Vector3): void {
    if (!this.hearts.some((h) => h.root.visible)) return;
    this.time += dt;
    const line: number[] = [], colour: number[] = [];
    this.hearts.forEach((h, i) => {
      const alive = h.health > 0, phase = (this.time * 1.15 + i * 0.31) % 1, beat = Math.exp(-phase * 7) + 0.7 * Math.exp(-Math.max(0, phase - 0.24) * 9) * +(phase > 0.24);
      h.size = Math.min(1, Math.max(0, h.size + (alive ? dt / FLAMES.rise : -dt * 5)));
      h.flinch = Math.max(0, h.flinch - dt * 4);
      h.body.scale.setScalar(Math.max(0.01, h.size * (0.92 + beat * 0.16 - h.flinch * 0.2)));
      h.skin.emissiveIntensity = alive ? 0.16 + beat * 0.5 + h.flinch * 0.6 : 0;
      h.root.children[1].scale.setScalar(Math.max(0.01, alive ? h.size : 1)); // the dead roots stay on the stone
      h.body.visible = h.size > 0;
      ruled.hearts[i].beat = alive ? h.size * (0.75 + beat * 0.6 + h.flinch) : 0;
      if (!alive || !boss) return;
      const from = h.body.getWorldPosition(new THREE.Vector3()), n = 14;
      for (let k = 0; k <= n; k++) { // what it feeds the boss runs along a hanging thread
        const u = k / n, slack = Math.sin(u * Math.PI);
        aside.lerpVectors(from, boss, u);
        aside.y += -slack * 0.5 + Math.sin(this.time * 5 + k * 1.9 + i) * 0.05 * slack;
        aside.x += Math.sin(this.time * 3.7 + k * 2.3 + i * 2) * 0.06 * slack;
        const bright = h.size * (0.22 + 0.9 * Math.max(0, 1 - Math.abs(((this.time * 0.9 + i * 0.4) % 1.3) - u) * 7));
        for (let twice = 0; twice < (k && k < n ? 2 : 1); twice++) { line.push(aside.x, aside.y, aside.z); colour.push(bright, bright * 0.12, bright * 0.05); }
      }
    });
    this.threads.visible = line.length > 0;
    if (!line.length) return;
    this.threads.geometry.dispose(); // ponytail: rebuilt each frame, 42 short lines
    this.threads.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(line, 3)).setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  }
}

const KNEEL = 57.5, OPEN = 3.5, END = 13; // where it begins, when the ground opens, when it cuts to black

/** The inner circle kneels, and what they knelt for begins to rise. It is never seen whole (ST-5). */
export class Dawn {
  private circle: { body: THREE.Object3D; mixer: THREE.AnimationMixer }[] = [];
  private cracks: THREE.Mesh[] = [];
  private shape = new THREE.Group();
  private root = new THREE.Group();
  private time = -1;
  private beat = 0;

  constructor(scene: THREE.Scene, models: Models, cloneBody: (o: THREE.Object3D) => THREE.Object3D) {
    for (let i = 0; i < 7; i++) {
      const a = (i - 3) * 0.33, body = cloneBody(models.bodies.cultist);
      body.position.set(Math.sin(a) * 9, SURFACE, 61 + Math.cos(a) * 9);
      body.rotation.y = Math.PI + a;
      body.traverse((o) => { if (o.name === 'Weapon') o.visible = false; if (o instanceof THREE.Mesh) o.frustumCulled = false; });
      const mixer = new THREE.AnimationMixer(body);
      mixer.clipAction(models.clips.idle).play();
      mixer.update(i * 0.7);
      this.circle.push({ body, mixer });
      this.root.add(body);
    }
    const glow = new THREE.MeshBasicMaterial({ color: 0xc22a0c, fog: false });
    for (let i = 0; i < 16; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.16 + i * 0.05, 0.02, 1.1), glow);
      c.position.set(Math.sin(i * 2.1) * 0.35, SURFACE + 0.01, 54.4 + i * 0.75);
      c.rotation.y = Math.cos(i * 2.1) * 0.6;
      this.cracks.push(c);
      this.root.add(c);
    }
    const dark = new THREE.MeshBasicMaterial({ color: 0x170b0b });
    for (let i = 0; i < 9; i++) { // bent limbs, or roots, or fingers, taller than the temple
      let joint: THREE.Object3D = this.shape;
      const lean = (i - 4) * 0.16, thick = 1.5 - Math.abs(i - 4) * 0.17;
      for (let k = 0; k < 4; k++) {
        const bone = new THREE.Group(), length = 6.5 - k * 0.9;
        bone.position.set(k ? 0 : (i - 4) * 2.6, k ? 6.5 - (k - 1) * 0.9 : 0, k ? 0 : (i % 3) * 2.5);
        bone.rotation.set(k ? 0.24 : 0.05, 0, k ? -lean * 0.9 : -lean * 1.6);
        const part = new THREE.Mesh(new THREE.CylinderGeometry(thick * (0.72 - k * 0.17), thick * (0.9 - k * 0.17), length * 1.06, 6), dark);
        part.position.y = length / 2;
        bone.add(part);
        joint.add(bone);
        joint = bone;
      }
    }
    this.root.add(this.shape);
    scene.add(this.root);
    this.reset(false);
  }

  reset(shown: boolean): void {
    this.root.visible = shown;
    this.time = -1;
    this.beat = 0;
    this.shape.position.set(0, -26, 38);
    this.shape.visible = false;
    for (const c of this.cracks) c.visible = false;
    for (const { body } of this.circle) body.position.y = SURFACE;
  }

  /** Returns how hard the ground shakes, or undefined when it is over. */
  update(dt: number, player: THREE.Vector3): number | undefined {
    if (this.time < 0) { if (player.z < KNEEL) { if (player.z > 40) for (const { mixer } of this.circle) mixer.update(dt); return 0; } this.time = 0; }
    this.time += dt;
    const t = this.time;
    this.circle.forEach(({ body, mixer }, i) => {
      const k = THREE.MathUtils.smoothstep(t, 0.4 + Math.abs(i - 3) * 0.35, 1.8 + Math.abs(i - 3) * 0.35);
      body.position.y = SURFACE - 0.55 * k; // under the robe the legs go into the ground
      if (k < 1) mixer.update(dt);
    });
    const opening = t - OPEN;
    if (opening < 0) return 0;
    this.cracks.forEach((c, i) => { if (!c.visible && opening > i * 0.16) { c.visible = true; sound.crack(c.position); } });
    this.shape.visible = opening > 1.2;
    const rise = THREE.MathUtils.smootherstep(opening, 1.2, 11);
    this.shape.position.y = -26 + rise * 31;
    this.shape.rotation.z = Math.sin(t * 0.6) * 0.03;
    if ((this.beat -= dt) <= 0) { this.beat = 1.7; sound.pulse(1.2); sound.rumble(1); }
    return t > END ? undefined : 0.25 + rise * 0.6;
  }
}
