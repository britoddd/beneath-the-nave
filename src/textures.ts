// Every surface of the temple, painted pixel by pixel when the game loads. One function gives a height and
// a colour for each pixel, and light from the upper left then carves the heights. All pictures repeat.
import * as THREE from 'three';

const N = 256;
type Pixel = [height: number, r: number, g: number, b: number];
let seed = 7;
const TABLE = Float32Array.from({ length: 65536 }, () => (seed = (seed * 16807) % 2147483647) / 2147483647); // always the same temple
export const hash = (a: number, b = 0): number => TABLE[((a & 255) << 8) | (b & 255)];
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (n: number) => { const k = clamp(n); return k * k * (3 - 2 * k); };

/** Soft lumps, so many across and so many down. */
function noise(x: number, y: number, across: number, down: number, s: number): number {
  const u = (x / N) * across, v = (y / N) * down, i = Math.floor(u), j = Math.floor(v), f = smooth(u - i), g = smooth(v - j);
  const at = (a: number, b: number) => hash((((a % across) + across) % across) + s * 13, (((b % down) + down) % down) + s * 29);
  return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
}
const rough = (x: number, y: number, across: number, down: number, s: number) =>
  noise(x, y, across, down, s) * 0.55 + noise(x, y, across * 2, down * 2, s + 1) * 0.3 + noise(x, y, across * 4, down * 4, s + 2) * 0.15;

function paint(relief: number, pixel: (x: number, y: number) => Pixel, w = N): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = N;
  const g = c.getContext('2d')!, image = g.createImageData(w, N), height = new Float32Array(w * N);
  for (let i = 0; i < w * N; i++) {
    const [h, ...rgb] = pixel(i % w, (i / w) | 0);
    height[i] = h;
    image.data.set([...rgb, 255], i * 4);
  }
  for (let i = 0; i < w * N; i++) {
    const x = i % w, y = (i / w) | 0, lit = clamp((1 + relief * (height[i] - height[((y + N - 1) % N) * w + ((x + w - 1) % w)])) / 2) * 2;
    for (let k = 0; k < 3; k++) image.data[i * 4 + k] *= lit;
  }
  g.putImageData(image, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Courses of uneven stones. Gives which stone a point is in, and how many pixels it is from the edge. */
function courses(rows: number, stones: number, jitter: number, s: number) {
  const cut = (n: number, uneven: number, k: number, shift: number) => Array.from({ length: n }, (_, i) => ((i + hash(i, k) * uneven + shift) * N) / n);
  const tops = cut(rows, 0.3, s, 0), joints = tops.map((_, r) => cut(stones, jitter, s + r + 1, (r % 2) / 2));
  const place = (list: number[], at: number): [number, number] => {
    const p = at < list[0] ? at + N : at >= list[0] + N ? at - N : at, i = list.findLastIndex((e) => e <= p);
    return [i, Math.min(p - list[i], (list[i + 1] ?? list[0] + N) - p)];
  };
  return (x: number, y: number) => {
    const [row, dy] = place(tops, y), [stone, dx] = place(joints[row], x), r = 7; // corners are worn round
    return { id: row * 16 + stone, edge: dx < r && dy < r ? r - Math.hypot(r - dx, r - dy) : Math.min(dx, dy) };
  };
}

function masonry(rows: number, stones: number, jitter: number, s: number, wear: number): THREE.CanvasTexture {
  const at = courses(rows, stones, jitter, s);
  return paint(1.5, (x, y) => {
    const chips = rough(x, y, 14, 14, s) - 0.5, { id, edge } = at(x + chips * wear, y + chips * wear);
    const grain = rough(x, y, 32, 32, s + 3), stain = rough(x, y, 3, 2, s + 6), own = hash(id, s);
    const crack = own > 0.75 && Math.abs(rough(x, y, 5, 5, s + 9) - 0.5) < 0.004 + grain * 0.008;
    const tone = edge < 2 ? 62 + grain * 40 : (118 + own * 62) * (0.72 + grain * 0.5) * (0.72 + stain * 0.5) * (crack ? 0.6 : 1) * (0.75 + smooth(edge / 9) * 0.25);
    const hue = (hash(id, s + 40) - 0.5) * 0.16; // some stones warmer, some colder
    return [smooth((edge - 1) / 5) * 0.75 + grain * 0.35 + chips * 0.3 - (crack ? 0.15 : 0), tone * (1.03 + hue), tone, tone * (0.95 - hue)];
  });
}

/** A length of old cloth with a gold edge and the two joined rings. */
const cloth = (dye: number[]) => paint(0.9, (x, y) => {
  const ring = Math.min(...[50, 78].map((cx) => Math.abs(Math.hypot(x - cx, y - 104) - 21))), side = Math.min(x, 127 - x), weave = ((x + y) & 1) * 0.12, worn = rough(x, y, 6, 6, 130);
  const gold = ring < 2.6 || (side > 6 && side < 10) || Math.abs(y - 60) < 1.5 || Math.abs(y - 148) < 1.5, tone = (0.55 + worn * 0.75) * (0.85 + 0.15 * Math.sin(x * 0.2));
  const c = gold ? [172, 128, 56] : dye;
  return [worn + weave, c[0] * tone, c[1] * tone, c[2] * tone];
}, 128);
const SHELVES = 6, BOOKS = [[96, 38, 28], [52, 66, 48], [110, 78, 44], [58, 44, 58], [132, 108, 70], [44, 52, 72], [74, 42, 26]];

export const paintAll = () => ({
  blocks: masonry(8, 5, 0.45, 3, 6),
  flags: masonry(5, 5, 0.25, 21, 4),
  rock: paint(2.2, (x, y) => { // hacked into tilted facets with dark clefts between them
    const n = 9, grain = rough(x, y, 28, 28, 57), px = ((x + (rough(x, y, 9, 9, 50) - 0.5) * 26) / N) * n, py = ((y + (rough(x, y, 9, 9, 53) - 0.5) * 26) / N) * n;
    let near = 9, next = 9, id = 0, tilt = 0;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const cx = Math.floor(px) + i, cy = Math.floor(py) + j, k = ((cx + n) % n) + ((cy + n) % n) * n, dx = px - cx - hash(k, 60), dy = py - cy - hash(k, 61), d = Math.hypot(dx, dy);
      if (d < near) { next = near; near = d; id = k; tilt = dx * (hash(k, 62) - 0.5) + dy * (hash(k, 63) - 0.5); } else next = Math.min(next, d);
    }
    const cleft = smooth((next - near) * 10), tone = (88 + hash(id, 64) * 46 + tilt * 70) * (0.6 + grain * 0.8) * (0.55 + cleft * 0.45);
    return [cleft * 0.5 + tilt * 4 + grain * 0.6, tone * 0.98, tone, tone * 1.03];
  }),
  carved: paint(1.6, (x, y) => { // one metre around, two up: fluted drums
    const drum = y % 128, seam = Math.min(drum, 128 - drum), flute = Math.abs(((x + 16) % 32) - 16) / 16, grain = rough(x, y, 20, 20, 70), stain = rough(x, y, 4, 2, 73);
    const plain = seam < 14, tone = seam < 1.5 ? 60 : 165 * (0.72 + grain * 0.5) * (0.7 + stain * 0.55) * (plain ? 1 : 0.62 + 0.42 * smooth(1.5 - flute * 1.4)); // the hollows hold dirt
    return [(plain ? 0.9 : Math.sqrt(1 - flute * flute) * 0.8) + grain * 0.4 - (seam < 1.5 ? 0.6 : 0), tone * 1.02, tone, tone * 0.95];
  }),
  trim: paint(1.4, (x, y) => {
    const grain = rough(x, y, 24, 24, 80), tone = 205 * (0.7 + grain * 0.45) * (0.75 + rough(x, y, 3, 3, 84) * 0.45);
    return [grain, tone, tone, tone];
  }),
  planks: paint(1.6, (x, y) => {
    const board = x >> 5, off = x % 32, edge = Math.min(off, 31 - off), end = (y + hash(board, 90) * N) % N;
    const grain = rough(x + noise(x, y, 8, 4, 95) * 14, y, 40, 3, 91), tone = edge < 1 || end < 2 ? 22 : (74 + hash(board, 92) * 44) * (0.55 + grain * 0.85);
    const nail = end > 5 && end < 9 && (Math.abs(off - 7) < 2 || Math.abs(off - 24) < 2);
    return [smooth(edge / 3) * 0.6 + grain * 0.7, nail ? 30 : tone * 1.02, nail ? 28 : tone * 0.83, nail ? 28 : tone * 0.64];
  }),
  books: (() => {
    const rows = Array.from({ length: SHELVES }, (_, r) => { // which book stands at each pixel along each shelf
      const line: { id: number; k: number }[] = [];
      for (let b = 0; line.length < N; b++) { const w = 6 + Math.floor(hash(b, 100 + r) * 8); for (let i = 0; i < w; i++) line.push({ id: b + r * 40, k: (i + 0.5) / w }); }
      return line;
    });
    return paint(1.8, (x, y) => {
      const tall = N / SHELVES, r = Math.min(SHELVES - 1, Math.floor(y / tall)), up = tall - (y - r * tall), { id, k } = rows[r][x], grain = rough(x, y, 30, 30, 110);
      if (up < 5) return [0.9, 86 * (0.6 + grain * 0.7), 58 * (0.6 + grain * 0.7), 36 * (0.6 + grain * 0.7)];
      const top = 24 + hash(id, 111) * 13;
      if (up > top || hash(id, 112) < 0.07) return [0, 12, 8, 6];
      const round = Math.sqrt(1 - (2 * k - 1) ** 2), band = hash(id, 113) > 0.45 && [top - 5, top - 7, 11].some((b) => Math.abs(up - b) < 0.8), tone = (0.45 + round * 0.65) * (0.7 + grain * 0.6);
      const c = band ? [168, 126, 58] : BOOKS[Math.floor(hash(id, 114) * BOOKS.length)];
      return [round, c[0] * tone, c[1] * tone, c[2] * tone];
    });
  })(),
  bone: paint(1.5, (x, y) => { // a row of skulls, then the ends of eight rows of long bones, every metre
    const row = y % 128, grain = rough(x, y, 28, 28, 120), old = rough(x, y, 4, 4, 123);
    let far: number, id: number, dark = 1;
    if (row < 40) {
      id = (x >> 5) + (y >> 7) * 8;
      const a = (x % 32) - 15.5 + (hash(id, 126) - 0.5) * 3, b = row - 18 + (hash(id, 127) - 0.5) * 3;
      far = Math.min((a / 14) ** 2 + ((b + 2) / 15) ** 2, (a / 9.5) ** 2 + ((b - 11) / 9) ** 2);
      if (((Math.abs(a) - 5.6) / 3.7) ** 2 + ((b - 2) / 3.9) ** 2 < 1 || (Math.abs(a) < 1.8 && b > 6 && b < 10) || (b > 13 && b < 17 && Math.round(a) % 3 === 0)) dark = 0.16;
    } else {
      const line = Math.floor((row - 40) / 11), a = (x + (line % 2) * 8) % N, size = 0.98 + hash((a >> 4) + line * 16, 129 + (y >> 7)) * 0.25;
      id = (a >> 4) + line * 16 + (y >> 7) * 128;
      const across = (a % 16) - 7.5 + (hash(id, 131) - 0.5) * 3, up = ((row - 40) % 11) - 5 + (hash(id, 132) - 0.5) * 3; // two knuckles, or nothing where one has fallen out
      far = hash(id, 133) < 0.03 ? 1 : (((Math.abs(across) - 3.4) / 4.4) ** 2 + (up / 5.4) ** 2) / size ** 2;
      if (Math.hypot(across / 1.6, (up + 2) / 3) < 1) dark = 0.55;
    }
    const h = far < 1 ? Math.sqrt(1 - far) : 0, tone = far < 1 ? (128 + hash(id, 128) * 66) * (0.45 + h * 0.6) * (0.75 + grain * 0.5) * (0.6 + old * 0.7) * dark : 32;
    return [h * 0.9 * (0.5 + dark / 2), tone * 1.05, tone * 0.96, tone * 0.78];
  }),
  banner: cloth([122, 22, 20]),
  runner: cloth([86, 80, 88]), // not red: people in red walk on it
});
export type Skin = keyof ReturnType<typeof paintAll>;

/** A cobweb for a corner: threads from one corner, and slack ones across. */
export function web(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!, spoke = (i: number, r: number) => [Math.cos((i / 6) * Math.PI / 2) * r, Math.sin((i / 6) * Math.PI / 2) * r] as const;
  g.strokeStyle = 'rgba(215,215,225,.6)';
  for (let i = 0; i <= 6; i++) { g.moveTo(0, 0); g.lineTo(...spoke(i, 100 + hash(i, 140) * 28)); }
  for (let r = 16; r < 110; r += 13) for (let i = 0; i < 6; i++) if (hash(i, r) > 0.12) { g.moveTo(...spoke(i, r)); g.quadraticCurveTo(...spoke(i + 0.5, r * 0.8), ...spoke(i + 1, r)); }
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
