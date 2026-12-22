// The temple as plain boxes: collision, sight, bullets, pathfinding and drawing all read this one list.
// North is -z. One unit is one metre.
export type Area = 'cells' | 'crypt' | 'nave' | 'library' | 'ossuary' | 'sanctum' | 'ascent' | 'surface';
export type Look = 'wall' | 'ceiling' | 'floor' | 'pillar' | 'low' | 'wood' | 'shelf' | 'bone' | 'rubble' | 'door';
export interface Box { minX: number; maxX: number; minZ: number; maxZ: number; base: number; top: number; look: Look; area: Area }
export interface Room { area: Area; minX: number; minZ: number; maxX: number; maxZ: number; height: number }

/** The height of the world outside, reached by the stairs of the ascent. */
export const SURFACE = 4.8;
const ROOF = 12;

// whole metres only, because walls are filled in around these on a one-metre grid
export const ROOMS: Room[] = ([
  ['cells', -30, 36, -26, 40, 2.8], // where you wake
  ['cells', -26, 37, -25, 39, 2.2],
  ['cells', -25, 28, -22, 40, 3], // corridor
  ['cells', -26, 31, -25, 33, 2.2],
  ['cells', -30, 30, -26, 34, 2.8], // the open cell
  ['cells', -22, 33, -21, 35, 2.2],
  ['cells', -21, 30, -13, 38, 3], // guardroom
  ['crypt', -25, 24, -23, 28, 2.4],
  ['crypt', -30, 10, -11, 24, 3.4],
  ['nave', -11, 14, -8, 16, 2.6],
  ['nave', -8, -20, 8, 20, 7.5],
  ['library', -10, -6, -8, -4, 2.6],
  ['library', -27, -15, -10, 3, 4],
  ['ossuary', 8, 0, 11, 2, 2.6],
  ['ossuary', 11, -16, 27, 8, 3],
  ['sanctum', -2, -23, 2, -20, 3.2],
  ['sanctum', -12, -44, 12, -23, 8],
  // low passages that hold, and tall shafts where the roof has come down
  ['ascent', -2, 20, 2, 27, 3.4],
  ['ascent', -2, 27, 6, 30, 3.4],
  ['ascent', 6, 27, 16, 30, 10.5],
  ['ascent', 16, 27, 22, 30, 4.4],
  ['ascent', 19, 30, 22, 33, 4.4],
  ['ascent', 19, 33, 22, 41, 11],
  ['ascent', 14, 41, 22, 44, 6],
  ['ascent', 3, 41, 14, 44, 11],
  ['ascent', -2, 41, 3, 44, 7.4],
  ['ascent', -2, 44, 2, 54, 7.8],
  ['surface', -24, 54, 24, 84, Infinity],
] as [Area, number, number, number, number, number][]).map(([area, minX, minZ, maxX, maxZ, height]) => ({ area, minX, minZ, maxX, maxZ, height }));

export const roomAt = (x: number, z: number): Room | undefined => ROOMS.find((r) => x >= r.minX && x < r.maxX && z >= r.minZ && z < r.maxZ);

const span = (area: Area, look: Look, minX: number, minZ: number, maxX: number, maxZ: number, top: number, base = 0): Box => ({ area, look, minX, maxX, minZ, maxZ, base, top });
const block = (area: Area, look: Look, x: number, z: number, w: number, d: number, top: number, base = 0) => span(area, look, x - w / 2, z - d / 2, x + w / 2, z + d / 2, top, base);

/** Fills in one metre of wall around every room, merged into as few boxes as is easy. */
function walls(): Box[] {
  const lowX = -32, lowZ = -46, cols = 62, rows = 132;
  const area: (Area | undefined)[] = [], solid = new Set<number>();
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) area.push(roomAt(lowX + c + 0.5, lowZ + r + 0.5)?.area);
  const near = new Map<number, Area>();
  for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) {
    const i = r * cols + c;
    if (area[i]) continue;
    for (const k of [-1, 1, -cols, cols, -cols - 1, -cols + 1, cols - 1, cols + 1]) if (area[i + k]) { solid.add(i); near.set(i, area[i + k]!); break; }
  }
  const out: Box[] = [];
  for (const i of [...solid].sort((a, b) => a - b)) {
    if (!solid.has(i)) continue;
    const kind = near.get(i)!, is = (j: number) => solid.has(j) && near.get(j) === kind;
    let w = 1, h = 1;
    while (is(i + w)) w++;
    while (Array.from({ length: w }, (_, k) => i + h * cols + k).every(is)) h++;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) solid.delete(i + y * cols + x);
    const x = lowX + (i % cols), z = lowZ + Math.floor(i / cols);
    out.push(span(kind, 'wall', x, z, x + w, z + h, ROOF));
  }
  return out;
}

/** Steps of 20 cm, each reaching back to the end of the flight, so the last is also the floor beyond. */
const flight = (step: (i: number) => [minX: number, minZ: number, maxX: number, maxZ: number], from: number): Box[] =>
  Array.from({ length: 8 }, (_, i) => span('ascent', 'floor', ...step(i), from + (i + 1) * 0.2));

const each = <T>(list: number[], make: (n: number) => T) => list.map(make);

export const SOLIDS: Box[] = [
  ...walls(),
  ...ROOMS.filter((r) => r.height < ROOF).map((r) => span(r.area, 'ceiling', r.minX, r.minZ, r.maxX, r.maxZ, ROOF, r.height)),

  // cells
  block('cells', 'wood', -28.9, 39.4, 1.9, 0.9, 0.45), // bunk
  block('cells', 'wood', -28.6, 30.6, 1.9, 0.9, 0.45),
  block('cells', 'wood', -26.5, 36.5, 0.7, 0.7, 0.7), // the crate with the lantern, in sight on waking
  block('cells', 'wood', -22.45, 38.1, 0.7, 0.7, 0.7), // the crate with the knife, across from the cell door
  block('cells', 'wood', -14.2, 31.4, 1.2, 2.2, 0.85), // the guard's table
  block('cells', 'wood', -20.2, 37.2, 1.2, 1.2, 0.95),
  // crypt
  span('crypt', 'wall', -20, 10, -19, 19, 3.4),
  block('crypt', 'low', -27.5, 11.4, 2.4, 1, 1), // the altar with the axe
  ...[[-28, 16], [-28, 20], [-23, 13], [-23, 18]].map(([x, z]) => block('crypt', 'low', x, z, 2.2, 1, 0.9)),
  ...[[-16, 12.5], [-16, 17]].map(([x, z]) => block('crypt', 'low', x, z, 1, 2.2, 0.9)),
  block('crypt', 'pillar', -21.5, 21, 0.8, 0.8, 3.4), block('crypt', 'pillar', -14, 20.5, 0.8, 0.8, 3.4),
  // nave: the middle aisle stays clear from end to end
  ...each([-16, -11, -6, -1, 4, 9, 14], (z) => block('nave', 'pillar', -5, z, 1, 1, 7.5)),
  ...each([-16, -11, -6, -1, 4, 9, 14], (z) => block('nave', 'pillar', 5, z, 1, 1, 7.5)),
  ...each([-7, -4, -1, 2, 5, 8, 11], (z) => block('nave', 'wood', -2.75, z, 2.3, 0.5, 0.85)),
  ...each([-7, -4, -1, 2, 5, 8, 11], (z) => block('nave', 'wood', 2.75, z, 2.3, 0.5, 0.85)),
  block('nave', 'low', -6.7, 18.6, 1.4, 1, 1), // the lectern with the revolver
  block('nave', 'low', -3.2, -16.5, 2, 0.8, 1.05), block('nave', 'low', 3.2, -16.5, 2, 0.8, 1.05),
  // library
  ...[[-20, -11.5], [-13.5, -11.5], [-20, -8.5], [-20, -1.5], [-13.5, -1.5], [-20, 1]].map(([x, z]) => block('library', 'shelf', x, z, 4.4, 0.6, 2.6)),
  block('library', 'wood', -25.6, -5, 1.1, 2.4, 0.9), // the desk with the shotgun
  block('library', 'low', -25.6, -13.4, 0.8, 0.8, 1.05), block('library', 'wood', -25.4, 1.6, 1.8, 1, 0.9),
  // ossuary: one winding way through
  span('ossuary', 'bone', 15, -8, 16, 8, 3), span('ossuary', 'bone', 21, -16, 22, 2, 3),
  block('ossuary', 'bone', 12, -5, 1.6, 0.9, 0.9), block('ossuary', 'bone', 18.5, -3, 1, 2, 0.9), block('ossuary', 'bone', 24.5, -2, 2, 0.9, 0.9),
  block('ossuary', 'pillar', 18.5, -12.5, 0.9, 0.9, 3), block('ossuary', 'pillar', 24.5, 4.5, 0.9, 0.9, 3),
  block('ossuary', 'low', 24.5, -14.6, 1, 1, 1.05),
  // sanctum
  ...[-28, -34, -40].flatMap((z) => [-6.5, 6.5].map((x) => block('sanctum', 'pillar', x, z, 1.2, 1.2, 8))),
  block('sanctum', 'low', 0, -42.3, 4.4, 1.2, 1),
  // the stairs to the surface
  ...flight((i) => [5 + i * 0.5, 27, 22, 30], 0),
  span('ascent', 'floor', 19, 30, 22, 44, 1.6), ...flight((i) => [19, 33 + i * 0.5, 22, 44], 1.6),
  span('ascent', 'floor', -2, 41, 19, 44, 3.2), ...flight((i) => [-2, 41, 14 - i * 0.5, 44], 3.2),
  // what is left of the roof around the shafts
  ...[
    [6, 27, 7.4, 28.4, 5.2], [6, 28.4, 6.6, 30, 4.3], [14.6, 28.8, 16, 30, 6.1], [15.3, 27, 16, 28.8, 5.3],
    [19, 33, 20.3, 34.2, 6.2], [20.3, 33, 22, 33.6, 5.3], [20.8, 39.6, 22, 41, 8], [19, 40.3, 20.8, 41, 7],
    [12.8, 41, 14, 42.2, 7.8], [13.4, 42.2, 14, 44, 6.8], [3, 42.6, 4.3, 44, 9.2], [3, 41, 3.7, 42.6, 8.3],
  ].map(([minX, minZ, maxX, maxZ, base]) => span('ascent', 'ceiling', minX, minZ, maxX, maxZ, ROOF, base)),
  span('ascent', 'floor', -2, 44, 2, 54, SURFACE), span('surface', 'floor', -24, 54, 24, 84, SURFACE),
];

/** Fallen stone that turns the nave into a zigzag once the temple starts to collapse. */
export const DEBRIS: Box[] = [
  span('nave', 'rubble', -8, -12.6, 1.5, -10.9, 3.2), span('nave', 'rubble', 0.1, -3, 8, -1.4, 3),
  span('nave', 'rubble', -8, 6.2, 0, 7.4, 3.4), span('nave', 'rubble', -1.2, 13.4, 8, 14.8, 2.8),
  span('ascent', 'rubble', 9, 27, 11, 28.6, 3.2), span('ascent', 'rubble', 20.4, 38.4, 22, 39.6, 4.4), span('ascent', 'rubble', 4, 42.4, 6, 44, 6),
];
