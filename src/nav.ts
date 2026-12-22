// Finding a way around walls (EN-4).
import { SOLIDS, roomAt, type Area } from './layout.ts';

export interface Point { x: number; z: number }

const BOUNDS = { minX: -32, maxX: 29, minZ: -46, maxZ: 41 }; // the level floors where enemies live
const CELL = 0.5;
const MARGIN = 0.5; // how far walkers keep from walls
const COLS = Math.round((BOUNDS.maxX - BOUNDS.minX) / CELL);
const ROWS = Math.round((BOUNDS.maxZ - BOUNDS.minZ) / CELL);
const solid = SOLIDS.filter((b) => b.base < 1.9 && b.top > 0.3); // doors are left out: they stand open by the time anyone chases through

const centre = (i: number): Point => ({ x: BOUNDS.minX + ((i % COLS) + 0.5) * CELL, z: BOUNDS.minZ + (Math.floor(i / COLS) + 0.5) * CELL });
const inside = (p: Point, margin: number) => solid.some((b) => p.x > b.minX - margin && p.x < b.maxX + margin && p.z > b.minZ - margin && p.z < b.maxZ + margin);

// only cells that can actually be reached; the ground between the rooms is outside the building
const open = new Uint8Array(COLS * ROWS);
const neighbours = (i: number): number[] => {
  const c = i % COLS, r = Math.floor(i / COLS), out: number[] = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if ((!dr && !dc) || c + dc < 0 || c + dc >= COLS || r + dr < 0 || r + dr >= ROWS) continue;
    // never cut a corner diagonally
    if (dr && dc && (!open[i + dc] || !open[i + dr * COLS])) continue;
    if (open[i + dc + dr * COLS]) out.push(i + dc + dr * COLS);
  }
  return out;
};
for (let i = 0; i < open.length; i++) open[i] = inside(centre(i), MARGIN) ? 0 : 1;
const reached = new Set([cellAt({ x: 0, z: 0 })]);
for (const i of reached) for (const n of neighbours(i)) reached.add(n);
for (let i = 0; i < open.length; i++) if (!reached.has(i)) open[i] = 0;
export const FREE: Point[] = [...reached].map(centre);
const byArea = new Map<Area, Point[]>();
for (const p of FREE) { const { area } = roomAt(p.x, p.z)!; byArea.set(area, [...(byArea.get(area) ?? []), p]); }
/** Places to stand in the same part of the temple. */
export const spots = (p: Point): Point[] => byArea.get(roomAt(p.x, p.z)?.area ?? 'nave') ?? FREE;

function cellAt(p: Point): number {
  const c = Math.min(COLS - 1, Math.max(0, Math.floor((p.x - BOUNDS.minX) / CELL)));
  const r = Math.min(ROWS - 1, Math.max(0, Math.floor((p.z - BOUNDS.minZ) / CELL)));
  return r * COLS + c;
}

function openCell(p: Point): number {
  const i = cellAt(p);
  if (open[i]) return i;
  let best = i, bestD = Infinity;
  for (const j of reached) {
    const q = centre(j), d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
    if (d < bestD) { bestD = d; best = j; }
  }
  return best;
}

/** Can someone this wide walk straight from a to b? */
export function clearWalk(a: Point, b: Point, radius: number): boolean {
  const dx = b.x - a.x, dz = b.z - a.z;
  return !solid.some((s) => {
    let t0 = 0, t1 = 1;
    for (const [o, d, lo, hi] of [[a.x, dx, s.minX - radius, s.maxX + radius], [a.z, dz, s.minZ - radius, s.maxZ + radius]]) {
      if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) return false; continue; }
      const u = (lo - o) / d, v = (hi - o) / d;
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
    }
    return t0 < t1;
  });
}

const parent = new Int32Array(COLS * ROWS);
const cost = new Float32Array(COLS * ROWS);

/** The next point to walk towards on the way to `goal`. */
export function nextStep(from: Point, goal: Point, radius: number): Point {
  if (clearWalk(from, goal, radius)) return goal;
  // ponytail: plain search outwards from the goal until it meets the walker. Use A* if long chases get slow.
  const start = openCell(from), end = openCell(goal);
  cost.fill(Infinity);
  cost[end] = 0;
  parent[end] = end;
  const queue = [end];
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    if (i === start) break;
    for (const n of neighbours(i)) {
      const c = cost[i] + (n - i === 1 || i - n === 1 || Math.abs(n - i) === COLS ? 1 : 1.414);
      if (c < cost[n] - 1e-4) { cost[n] = c; parent[n] = i; queue.push(n); }
    }
  }
  if (cost[start] === Infinity) return goal;
  // skip ahead to the furthest cell in a straight line
  let i = start, target = centre(parent[start]);
  for (let k = 0; k < 40 && i !== end; k++) {
    i = parent[i];
    const p = centre(i);
    if (!clearWalk(from, p, radius)) break;
    target = p;
  }
  return target;
}
