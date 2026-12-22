// How the plain boxes of the layout are drawn, and everything hung on them. Nothing here is solid: below
// head height it stays within a few centimetres of something that is. All of it is found from the layout.
import * as THREE from 'three';
import { ROOMS, SOLIDS, roomAt, type Area, type Box, type Room } from './layout.ts';
import { LIGHTS } from './temple.ts';
import { hash, type Skin } from './textures.ts';

export type Add = (area: Area, skin: Skin | 'web', g: THREE.BufferGeometry, colour?: number, open?: boolean) => void;
const HEAD = 2.2;
export const IRON = 0x34302c, GOLD = 0xe6b050, WAX = 0xd8c8a4;
/** What the stone of each area is stained with. */
export const STONE: Record<Area, number> = { cells: 0xa8b8c4, crypt: 0xa8c8b6, nave: 0xe0d0b4, library: 0xd8c8ac, ossuary: 0xd4ccb8, sanctum: 0xd4c6c6, ascent: 0xacacb8, surface: 0xc8b8a8 };
/** Metres covered by one repeat of a picture. */
const SPAN: Record<Skin, [number, number]> = { blocks: [4, 4], flags: [4, 4], rock: [4, 4], carved: [1, 2], trim: [2, 2], planks: [2, 2], books: [2.6, 2.6], bone: [2, 2], banner: [1, 1], runner: [1, 1] };

const columns = new Map<number, Box[]>();
for (const b of SOLIDS) for (let x = Math.floor(b.minX); x < b.maxX; x++) for (let z = Math.floor(b.minZ); z < b.maxZ; z++) {
  const key = x * 1000 + z;
  if (!columns.has(key)) columns.set(key, []);
  columns.get(key)!.push(b);
}
const filled = (x: number, y: number, z: number): boolean => y < 0 || !!columns.get(Math.floor(x) * 1000 + Math.floor(z))?.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && y > b.base && y < b.top);
/** The highest thing to stand on at a place. */
const ground = (x: number, z: number): number => SOLIDS.reduce((y, b) => (b.look !== 'ceiling' && b.top < 6 && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ ? Math.max(y, b.top) : y), 0);

/** The visible part of a solid, cut into pieces of a metre so that shadows can be painted on the corners. */
export function shell(b: Box, side?: boolean): THREE.BufferGeometry {
  const low = [b.minX, b.base, b.minZ], high = [b.maxX, b.top, b.maxZ], position: number[] = [], normal: number[] = [], index: number[] = [];
  const step = b.area === 'surface' ? 3 : 1;
  const cuts = (a: number) => { const list = [low[a]]; for (let n = Math.floor(low[a]) + step; n < high[a]; n += step) list.push(n); return [...list, high[a]]; };
  for (const a of side === undefined ? [0, 1, 2] : side ? [0, 2] : [1]) for (const s of [-1, 1]) {
    const u = (a + 1) % 3, v = (a + 2) % 3, us = cuts(u), vs = cuts(v);
    for (let i = 1; i < us.length; i++) for (let j = 1; j < vs.length; j++) {
      const at = (p: number, q: number, out: number) => { const c = [0, 0, 0]; c[a] = (s > 0 ? high : low)[a] + s * out; c[u] = us[i - 1] + (us[i] - us[i - 1]) * p; c[v] = vs[j - 1] + (vs[j] - vs[j - 1]) * q; return c as [number, number, number]; };
      const seen = [[0.5, 0.5], [0.04, 0.04], [0.96, 0.04], [0.04, 0.96], [0.96, 0.96]].some(([p, q]) => { const c = at(p, q, 0.02); return c[1] < 12 && roomAt(c[0], c[2]) && !filled(...c); }); // nobody sees the top of the roof
      if (!seen) continue;
      const n = position.length / 3;
      for (const [p, q] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { position.push(...at(p, q, 0)); normal.push(...[0, 1, 2].map((k) => (k === a ? s : 0))); }
      index.push(...(s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((k) => n + k));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  g.setIndex(index);
  return g;
}

/** Lays a picture over a shape from the side each face looks to, so that neighbours line up. */
export function wrap(g: THREE.BufferGeometry, skin: Skin): THREE.BufferGeometry {
  const { uv, position: p, normal: n } = g.attributes, [across, up] = SPAN[skin];
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i)), flat = y > x && y > z;
    uv.setXY(i, (flat || z >= x ? p.getX(i) : p.getZ(i)) / across, (flat ? p.getZ(i) : p.getY(i)) / up);
  }
  return g;
}

const AROUND = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => new THREE.Vector3(x, y, z)))).filter((d) => d.lengthSq()).map((d) => d.normalize());
const DAMP: Partial<Record<Area, number>> = { cells: 0.5, crypt: 0.9, ossuary: 0.25 }, MOSS = new THREE.Color(0x5a7038);
/** Gives a shape its colour: uneven over a few metres, green near a damp floor, and dark in corners. */
export function stain(g: THREE.BufferGeometry, colour: number, area?: Area): THREE.BufferGeometry {
  const { position: p, normal: n } = g.attributes, out = new Float32Array(p.count * 3), base = new THREE.Color(colour), c = new THREE.Color(), v = new THREE.Vector3(), w = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); w.fromBufferAttribute(n, i);
    const { x, y, z } = v, patch = Math.sin(x * 0.9 + z * 0.4 + y) * Math.sin(z * 0.8 - x * 0.3 + y * 0.6);
    c.copy(base).multiplyScalar(1 + patch * 0.2);
    if (area) {
      c.lerp(MOSS, (DAMP[area] ?? 0) * Math.min(1, base.g * 3) * Math.max(0, 1 - y / 1.6) * Math.max(0, 0.45 + patch * 0.6));
      let shut = 0, all = 0;
      v.addScaledVector(w, 0.03);
      for (const d of AROUND) {
        if (d.dot(w) < 0.3) continue;
        for (const far of [0.35, 0.9]) { all++; if (filled(v.x + d.x * far, v.y + d.y * far, v.z + d.z * far)) shut++; }
      }
      c.multiplyScalar((1 - (shut / all) * 0.85) ** 1.3);
    }
    c.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
}

/** Leaves out the triangles that lie inside or against something solid. */
export function expose(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const { position: p, normal: n } = g.attributes, old = g.index?.array ?? Uint32Array.from({ length: p.count }, (_, i) => i), index: number[] = [];
  const mix = (get: (i: number) => number, i: number, w: number[]) => get(old[i]) * w[0] + get(old[i + 1]) * w[1] + get(old[i + 2]) * w[2];
  for (let i = 0; i < old.length; i += 3) {
    const seen = [[0.34, 0.33, 0.33], [0.9, 0.05, 0.05], [0.05, 0.9, 0.05], [0.05, 0.05, 0.9]].some((w) => !filled(
      mix((k) => p.getX(k) + n.getX(k) * 0.02, i, w), mix((k) => p.getY(k) + n.getY(k) * 0.02, i, w), mix((k) => p.getZ(k) + n.getZ(k) * 0.02, i, w)));
    if (seen) index.push(old[i], old[i + 1], old[i + 2]);
  }
  return g.setIndex(index);
}

export const cube = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
/** A block that narrows; the widths are half widths. */
function taper(x: number, y: number, z: number, top: number, bottom: number, high: number, sides = 4): THREE.BufferGeometry {
  const k = sides === 4 ? Math.SQRT2 : 1, g = new THREE.CylinderGeometry(top * k, bottom * k, high, sides).rotateY(Math.PI / 4).translate(x, y + high / 2, z).toNonIndexed();
  g.computeVertexNormals();
  return g;
}

type Spot = [x: number, z: number];
const pointed = (s: THREE.Path, x: number, w: number, from: number, apex: number) => { // the outline of a pointed arch, left to right
  s.lineTo(x, from);
  s.quadraticCurveTo(x + w * 0.06, from + (apex - from) * 0.75, x + w / 2, apex);
  s.quadraticCurveTo(x + w * 0.94, from + (apex - from) * 0.75, x + w, from);
};
const extrude = (s: THREE.Shape, thick: number) => new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, -thick / 2);
/** Stone filling the space between two places above a pointed arch. */
function arch(a: Spot, b: Spot, spring: number, apex: number, top: number, thick: number): THREE.BufferGeometry {
  const w = Math.hypot(b[0] - a[0], b[1] - a[1]), s = new THREE.Shape();
  s.moveTo(0, top);
  pointed(s, 0, w, spring, apex);
  s.lineTo(w, top);
  return between(extrude(s, thick), a, b);
}
/** The dressed stones along the edge of such an arch, standing a little proud. */
function rib(a: Spot, b: Spot, spring: number, apex: number, thick: number): THREE.BufferGeometry {
  const w = Math.hypot(b[0] - a[0], b[1] - a[1]), s = new THREE.Shape(), over = new THREE.Path();
  s.moveTo(0, spring - 0.02);
  pointed(s, 0, w, spring - 0.02, apex - 0.02);
  over.moveTo(0, spring + 0.3);
  pointed(over, 0, w, spring + 0.3, apex + 0.28);
  for (const p of over.getPoints(5).reverse()) s.lineTo(p.x, p.y);
  return between(extrude(s, thick), a, b);
}
const between = (g: THREE.BufferGeometry, a: Spot, b: Spot) => g.rotateY(a[0] === b[0] ? -Math.PI / 2 : 0).translate(a[0], 0, a[1]);

/** One side of a room: a line along x or z, and which way the room lies from it. */
interface Side { room: Room; alongX: boolean; line: number; into: number; from: number; to: number }
const sides = (r: Room): Side[] => [
  { room: r, alongX: true, line: r.minZ, into: 1, from: r.minX, to: r.maxX }, { room: r, alongX: true, line: r.maxZ, into: -1, from: r.minX, to: r.maxX },
  { room: r, alongX: false, line: r.minX, into: 1, from: r.minZ, to: r.maxZ }, { room: r, alongX: false, line: r.maxX, into: -1, from: r.minZ, to: r.maxZ },
];
const spot = (s: Side, along: number, out: number): Spot => (s.alongX ? [along, s.line + s.into * out] : [s.line + s.into * out, along]);
/** The parts of a side that are still wall at some height. */
function walled(s: Side, y: number): Side[] {
  const out: Side[] = [];
  for (let m = s.from; m < s.to; m++) {
    if ((roomAt(...spot(s, m + 0.5, -0.5))?.height ?? 0) > y) continue;
    if (out.at(-1)?.to === m) out.at(-1)!.to = m + 1; else out.push({ ...s, from: m, to: m + 1 });
  }
  return out;
}
const strip = (s: Side, from: number, to: number, y0: number, y1: number, deep: number) => {
  const [a, b] = spot(s, from, 0), [c, d] = spot(s, to, deep), e = s.alongX ? 0.004 : 0; // where two meet in a corner they may not share a face, or it flickers
  return cube(Math.min(a, c), y0 - e, Math.min(b, d), Math.max(a, c), y1 + e, Math.max(b, d));
};
/** Stands a flat shape, drawn around x = 0, against a wall. */
const hang = (g: THREE.BufferGeometry, s: Side, along: number, y: number, out: number) => {
  const [x, z] = spot(s, along, out);
  return g.rotateY(s.alongX ? (s.into > 0 ? 0 : Math.PI) : (s.into * Math.PI) / 2).translate(x, y, z);
};

/** Two joined rings, the sign of the cult. */
const rings = (size: number) => [-0.68, 0.68].map((x) => new THREE.TorusGeometry(size, size * 0.1, 5, 24).rotateY(x * 0.25).translate(x * size, 0, 0));

export function decorate(add: Add): void {
  const stone = (area: Area, g: THREE.BufferGeometry) => add(area, 'trim', g, STONE[area]);
  const torchNear = (x: number, z: number, r: number) => LIGHTS.some((l) => Math.hypot(l[0] - x, l[2] - z) < r);

  for (const r of ROOMS) {
    const { area, height: h } = r, wide = r.maxX - r.minX, deep = r.maxZ - r.minZ, grand = h > 6 && area !== 'ascent';
    if (area === 'surface') continue;

    // the frame around every narrower way out of this room
    for (const other of ROOMS) for (const s of sides(r)) {
      const [lo, hi] = s.alongX ? [Math.max(r.minX, other.minX), Math.min(r.maxX, other.maxX)] : [Math.max(r.minZ, other.minZ), Math.min(r.maxZ, other.maxZ)];
      const meets = s.alongX ? (s.into > 0 ? other.maxZ : other.minZ) : s.into > 0 ? other.maxX : other.minX;
      if (other.area === 'surface' || (area === 'ascent' && other.area === area) || meets !== s.line || hi - lo < 1 || hi - lo >= s.to - s.from) continue;
      const top = Math.min(other.height, h);
      for (const [a, b] of [[lo - 0.3, lo + 0.006], [hi - 0.006, hi + 0.3]]) { stone(area, strip(s, a, b, 0, top, 0.08)); stone(area, strip(s, a - 0.05, b + 0.05, 0, 0.4, 0.1)); }
      if (h > top + 0.3) { stone(area, strip(s, lo - 0.42, hi + 0.42, top, top + 0.28, 0.16)); stone(area, strip(s, lo - 0.5, hi + 0.5, top + 0.22, top + 0.32, 0.22)); }
      if (h > top + 2) {
        const hood = new THREE.Shape(), w = hi - lo + 0.6;
        hood.moveTo(-w / 2, 0);
        pointed(hood, -w / 2, w, 0, Math.min(w * 0.6, h - top - 1));
        stone(area, hang(extrude(hood, 0.2), s, (lo + hi) / 2, top + 0.3, 0));
        for (const g of rings(w * 0.11)) add(area, 'trim', hang(g, s, (lo + hi) / 2, top + 0.3 + w * 0.2, 0.12), GOLD);
      }
    }
    if (Math.min(wide, deep) < 3 || wide * deep < 13) continue; // only a doorway

    for (const s of sides(r)) {
      if (area !== 'ascent') {
        for (const w of walled(s, 0.1)) stone(area, strip(w, w.from + 0.004, w.to - 0.004, 0, 0.3, 0.05));
        for (const w of walled(s, h - 0.1)) { stone(area, strip(w, w.from, w.to, h - 0.14, h, grand ? 0.3 : 0.14)); if (grand) stone(area, strip(w, w.from, w.to, h - 0.4, h - 0.14, 0.16)); }
      }
      // tall blind windows in the great halls, low burial shelves in the crypt
      for (const w of walled(s, 0.1)) for (let m = w.from + 1.75; m < w.to - 1.5; m += 2.5) {
        const [x, z] = spot(w, m, 0.2);
        if (torchNear(x, z, 1.3) || (area === 'sanctum' && w.alongX && Math.abs(m) < 4)) continue;
        if (grand) {
          const frame = new THREE.Shape(), hole = new THREE.Path(), pane = new THREE.Shape();
          frame.moveTo(-0.62, 2.5); pointed(frame, -0.62, 1.24, 4.6, 5.9); frame.lineTo(0.62, 2.5);
          for (const p of [hole, pane]) { p.moveTo(-0.45, 2.66); pointed(p, -0.45, 0.9, 4.55, 5.65); p.lineTo(0.45, 2.66); }
          frame.holes.push(hole);
          stone(area, hang(extrude(frame, 0.24), w, m, 0, 0));
          stone(area, hang(cube(-0.04, 2.66, 0, 0.04, 5.3, 0.08), w, m, 0, 0));
          add(area, 'trim', hang(new THREE.ShapeGeometry(pane, 5), w, m, 0, 0.015), 0x14100e);
        } else if (area === 'crypt') for (const y of [0.5, 1.5]) {
          add(area, 'bone', hang(cube(-0.95, 0, 0, 0.95, 0.5, 0.012), w, m, y, 0), 0x8c9080);
          stone(area, strip(w, m - 1.05, m + 1.05, y - 0.08, y, 0.07)); stone(area, strip(w, m - 1.05, m + 1.05, y + 0.5, y + 0.57, 0.05));
          for (const e of [-1.05, 0.95]) stone(area, strip(w, m + e, m + e + 0.1, y, y + 0.5, 0.05));
        }
      }
    }

    // beams or ribs across a low room, wherever nobody could hit their head
    if (!grand) {
      const across = wide > deep, length = across ? wide : deep, count = Math.max(1, Math.round(length / 2.8)), timber = area !== 'crypt' && area !== 'ossuary';
      for (let i = 1; i <= count; i++) {
        const step = (n: number): Spot[] => (across ? [[n, r.minZ], [n, r.maxZ]] : [[r.minX, n], [r.maxX, n]]);
        let at = (across ? r.minX : r.minZ) + (i - 0.5) * (length / count);
        if (step(at).some(([x, z]) => torchNear(x, z, 0.7))) at += 0.9;
        const ends = step(at);
        const [[ax, az], [bx, bz]] = ends, floor = Math.max(...[0.1, 0.5, 0.9].map((k) => ground(ax + (bx - ax) * k, az + (bz - az) * k)));
        if (h - 0.24 < floor + HEAD || h > floor + 5) continue;
        const t = timber ? 0.12 : 0.17, beam = (y0: number, y1: number, k: number, w: number) => add(area, timber ? 'planks' : 'trim', across ? cube(at - w, y0, az + k, at + w, y1, bz - k) : cube(ax + k, y0, at - w, bx - k, y1, at + w), timber ? 0xffffff : STONE[area]);
        if (area === 'crypt') stone(area, arch(ends[0], ends[1], HEAD + 0.1, h - 0.25, h, 0.34)); else beam(h - 0.24, h, 0, t);
        for (const e of ends) { // a post or a corbel under each end
          const inX = across ? 0 : e[0] === r.minX ? 1 : -1, inZ = across ? (e[1] === r.minZ ? 1 : -1) : 0, post = (y0: number, y1: number, d: number, w: number) =>
            add(area, timber ? 'planks' : 'trim', cube(Math.min(e[0], e[0] + inX * d) - Math.abs(inZ) * w, y0, Math.min(e[1], e[1] + inZ * d) - Math.abs(inX) * w, Math.max(e[0], e[0] + inX * d) + Math.abs(inZ) * w, y1, Math.max(e[1], e[1] + inZ * d) + Math.abs(inX) * w), timber ? 0xffffff : STONE[area]);
          if ([-t, t].some((k) => roomAt(e[0] - inX * 0.5 + inZ * k, e[1] - inZ * 0.5 + inX * k))) continue; // a doorway
          post(0, h, 0.08, t * 0.95);
          if (h - 0.5 > floor + HEAD) post(h - 0.5, h - 0.2, 0.28, t * 0.9);
        }
      }
    }

    // cobwebs in the upper corners, and small stones along the walls
    for (const [x, dx] of [[r.minX, 1], [r.maxX, -1]]) for (const [z, dz] of [[r.minZ, 1], [r.maxZ, -1]]) {
      const size = 0.7 + hash(x, z) * 0.5;
      if (grand || area === 'ascent' || roomAt(x - dx * 0.5, z + dz * 0.5) || roomAt(x + dx * 0.5, z - dz * 0.5)) continue;
      const g = new THREE.BufferGeometry().setFromPoints([[0, 0, 0], [size, 0, 0], [0, 0, size], [0, -size, 0]].map(([a, b, c]) => new THREE.Vector3(x + dx * (a + 0.02), h - 0.3 + b, z + dz * (c + 0.02))));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 0.7, 0.3], 2));
      g.setIndex([0, 1, 2, 1, 3, 2]);
      g.computeVertexNormals();
      add(area, 'web', g, 0xffffff, true);
    }
    for (const s of sides(r)) for (const w of walled(s, 0.1)) for (let m = w.from + 0.3; m < w.to; m += 0.35 + hash(m * 9, s.line) * 1.6) {
      const size = 0.03 + hash(m * 31, s.line + 7) ** 3 * 0.12, [x, z] = spot(w, m, 0.08 + hash(m * 17, s.line) * 0.3), y = ground(x, z);
      if (y > 5 || (y && area !== 'ascent') || filled(x, y + 0.05, z)) continue;
      const g = new THREE.OctahedronGeometry(1).scale(size * 1.3, size, size).rotateY(m * 7).translate(x, y + size * 0.4, z);
      add(area, 'trim', g, area === 'ossuary' ? 0xe8dcc0 : STONE[area]);
    }
  }

  // pillars, and the arches they carry in the great halls
  const pillars = SOLIDS.filter((b) => b.look === 'pillar').map((b) => ({ ...b, x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, half: (b.maxX - b.minX) / 2, room: roomAt((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2)! }));
  for (const p of pillars) {
    const { x, z, half, area, top, room } = p, tall = top > 6, spring = tall ? top * 0.62 : top, e = half - 0.09, s = new THREE.Shape();
    s.moveTo(-e, -half);
    for (const [a, b] of [[e, -half], [half, -e], [half, e], [e, half], [-e, half], [-half, e], [-half, -e]]) s.lineTo(a, b);
    const shaft = new THREE.ExtrudeGeometry(s, { depth: top, steps: Math.ceil(top), bevelEnabled: false }).rotateX(-Math.PI / 2);
    add(area, 'carved', wrap(shaft, 'carved').translate(x, 0, z), STONE[area], true);
    stone(area, taper(x, 0, z, half + 0.08, half + 0.08, 0.28));
    stone(area, taper(x, 0.28, z, half + 0.01, half + 0.07, 0.14));
    stone(area, taper(x, spring - 0.55, z, half + (tall ? 0.24 : 0.12), half, 0.4));
    stone(area, taper(x, spring - 0.15, z, half + (tall ? 0.28 : 0.15), half + (tall ? 0.28 : 0.15), 0.15));
    if (!tall) continue;
    for (const alongX of [true, false]) for (const way of [1, -1]) {
      const next = pillars.filter((q) => q.room === room && (alongX ? q.z === z && (q.x - x) * way > 0 : q.x === x && (q.z - z) * way > 0)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      if (next && way < 0) continue; // drawn from the other pillar
      const end: Spot = next ? [next.x, next.z] : alongX ? [way > 0 ? room.maxX : room.minX, z] : [x, way > 0 ? room.maxZ : room.minZ];
      const [a, b] = way > 0 ? [[x, z] as Spot, end] : [end, [x, z] as Spot];
      add(area, 'blocks', arch(a, b, spring, top - 0.7, top, half * 0.9), STONE[area]);
      stone(area, rib(a, b, spring, top - 0.7, half * 1.3));
      if (!next) stone(area, taper(end[0], spring - 0.5, end[1], half * 0.7, 0.1, 0.5));
    }
    const toward = Math.sign((room.minX + room.maxX) / 2 - x), out = x + toward * (half + 0.03); // a banner over the aisle
    add(area, 'banner', new THREE.PlaneGeometry(half * 1.3, spring - 3.1).rotateY((toward * Math.PI) / 2).translate(out, (spring - 0.8 + 2.3) / 2, z), 0xffffff);
    add(area, 'trim', cube(out - 0.03, spring - 0.82, z - half * 0.75, out + 0.03, spring - 0.77, z + half * 0.75), IRON);
  }

  // tops and feet for tables, altars and pews, and a crown on each bookcase
  for (const b of SOLIDS) if (b.look === 'wood' || b.look === 'low' || b.look === 'shelf') {
    const skin = b.look === 'low' ? 'trim' : 'planks', colour = b.look === 'low' ? STONE[b.area] : 0xffffff, o = 0.05;
    add(b.area, skin, cube(b.minX - o, b.top - (b.look === 'low' ? 0.12 : 0.06), b.minZ - o, b.maxX + o, b.top + 0.003, b.maxZ + o), colour);
    add(b.area, skin, cube(b.minX - o / 2, 0, b.minZ - o / 2, b.maxX + o / 2, 0.1, b.maxZ + o / 2), colour);
    if (b.area === 'nave' && b.look === 'wood') for (const x of [b.minX, b.maxX]) add(b.area, skin, cube(x - 0.06, 0, b.minZ - 0.07, x + 0.06, b.top + 0.08, b.maxZ + 0.07), colour); // pew ends
  }

  // a runner up the middle of each great hall, and lights that nobody lit above the nave
  for (const r of ROOMS) if (r.area === 'nave' && r.height > 6 || r.area === 'sanctum' && r.height > 6) {
    const altar = SOLIDS.find((b) => b.area === 'sanctum' && b.look === 'low')!, x = (r.minX + r.maxX) / 2, from = r.area === 'sanctum' ? altar.maxZ : r.minZ, length = r.maxZ - from, n = Math.round(length / 4);
    for (let i = 0; i < n; i++) add(r.area, 'runner', new THREE.PlaneGeometry(2, length / n, 2, 4).rotateX(-Math.PI / 2).translate(x, 0.003, from + (i + 0.5) * (length / n)), 0xffffff);
    if (r.area === 'sanctum') {
      const s = sides(r)[0], cx = (altar.minX + altar.maxX) / 2;
      add('sanctum', 'trim', cube(altar.minX + 0.5, 0.12, altar.maxZ, altar.maxX - 0.5, altar.top, altar.maxZ + 0.06), 0xc8c0b0); // a pale cloth, so that whoever stands before it is seen
      for (const g of rings(1.25)) add('sanctum', 'trim', hang(g, s, cx, 4.3, 0.2), GOLD);
      for (const k of [-3, 3]) add('sanctum', 'banner', hang(new THREE.PlaneGeometry(1.5, 4.4, 1, 4), s, cx + k, 4.6, 0.05), 0xffffff);
      continue;
    }
    for (let z = r.minZ + 6; z < r.maxZ - 4; z += 10) {
      add('nave', 'trim', new THREE.TorusGeometry(0.85, 0.045, 5, 16).rotateX(Math.PI / 2).translate(x, 4.6, z), IRON);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add('nave', 'trim', taper(x + Math.cos(a) * 0.85, 4.62, z + Math.sin(a) * 0.85, 0.025, 0.03, 0.12 + hash(i, z) * 0.12), WAX); }
      for (const a of [0, 2.1, 4.2]) add('nave', 'trim', cube(-0.012, 0, -0.012, 0.012, 1.6, 0.012).rotateZ(0.5).rotateY(a).translate(x + Math.cos(a) * 0.8, 4.6, z - Math.sin(a) * 0.8), IRON);
      add('nave', 'trim', cube(x - 0.02, 5.95, z - 0.02, x + 0.02, r.height, z + 0.02), IRON);
    }
  }

  for (const [x, y, z, power] of LIGHTS) {
    const area = roomAt(x, z)!.area;
    if (power < 0.7) { // a candle, with shorter ones that have gone out around it
      const foot = ground(x, z);
      add(area, 'trim', taper(x, foot, z, 0.035, 0.045, y - 0.25 - foot, 6), WAX);
      for (let i = 0; i < 4; i++) { const a = i * 1.7 + x, d = 0.09 + hash(i, x * 9) * 0.06; add(area, 'trim', taper(x + Math.cos(a) * d, foot, z + Math.sin(a) * d, 0.025, 0.035, 0.04 + hash(i, z * 9) * 0.1, 5), WAX); }
      continue;
    }
    const [dx, dz] = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).find(([a, b]) => filled(x + a * 0.5, y, z + b * 0.5)) ?? [0, 0];
    add(area, 'trim', taper(x, y - 0.4, z, 0.09, 0.05, 0.16, 6), IRON);
    add(area, 'trim', taper(x, y - 0.75, z, 0.03, 0.02, 0.36), IRON);
    add(area, 'trim', cube(Math.min(x, x + dx * 0.5) - 0.02, y - 0.6, Math.min(z, z + dz * 0.5) - 0.02, Math.max(x, x + dx * 0.5) + 0.02, y - 0.56, Math.max(z, z + dz * 0.5) + 0.02), IRON);
  }
}
