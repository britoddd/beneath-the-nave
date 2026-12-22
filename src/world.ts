import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GOLD, IRON, STONE, cube, decorate, expose, shell, stain, wrap } from './decor.ts';
import { DEBRIS, ROOMS, SOLIDS, SURFACE, roomAt, type Area, type Box, type Look } from './layout.ts';
import { DOORS, LIGHTS } from './temple.ts';
import { paintAll, web, type Skin } from './textures.ts';

export const STEP = 0.25; // the highest step that is simply walked up
let solids: Box[] = SOLIDS, feet: Box[] = [], overhead: Box[] = [];
const doors = new Map<string, THREE.Object3D>();
const shut = new Set<string>();
const rubble = new THREE.Group();

function refresh(): void {
  solids = [...SOLIDS, ...DOORS.filter((d) => shut.has(d.id)).map((d) => d.box), ...(rubble.visible ? DEBRIS : [])];
  feet = solids.filter((b) => b.base < 1.9);
  overhead = solids.filter((b) => b.base >= 1.9);
}

/** Puts every door, and the fallen stone, in its place: at once, or with the doors sliding while somebody watches. */
export function setTemple(open: Iterable<string>, collapsed: boolean, slide = false): void {
  const opened = new Set(open);
  for (const d of DOORS) { if (opened.has(d.id)) shut.delete(d.id); else shut.add(d.id); }
  if (!slide) for (const [id, mesh] of doors) mesh.position.y = shut.has(id) ? 0 : -SUNK;
  rubble.visible = collapsed;
  refresh();
}
export function setDoor(id: string, open: boolean): void {
  if (open) shut.delete(id); else shut.add(id);
  refresh();
}
export const isShut = (id: string): boolean => shut.has(id);
/** Everything that stands in somebody's way now. A new list whenever a door or the roof moves. */
export const blocks = (): readonly Box[] => feet;

// ponytail: circle against flat boxes. Stairs are boxes a small step apart; move to Three's Octree for slopes or round rooms.
export function collide(p: THREE.Vector3, radius: number): void {
  for (const b of feet) {
    if (b.top <= p.y + STEP) continue; // standing on it or jumping over it
    const nx = Math.max(b.minX, Math.min(p.x, b.maxX));
    const nz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
    const dx = p.x - nx, dz = p.z - nz;
    const d = Math.hypot(dx, dz);
    if (d >= radius) continue;
    if (d > 1e-6) { p.x = nx + (dx / d) * radius; p.z = nz + (dz / d) * radius; continue; }
    // centre is inside the box: leave by the nearest side
    const out = [p.x - b.minX, b.maxX - p.x, p.z - b.minZ, b.maxZ - p.z];
    const side = out.indexOf(Math.min(...out));
    if (side === 0) p.x = b.minX - radius;
    else if (side === 1) p.x = b.maxX + radius;
    else if (side === 2) p.z = b.minZ - radius;
    else p.z = b.maxZ + radius;
  }
}

const touches = (b: Box, p: THREE.Vector3, radius: number) =>
  Math.hypot(p.x - Math.max(b.minX, Math.min(p.x, b.maxX)), p.z - Math.max(b.minZ, Math.min(p.z, b.maxZ))) < radius;

/** Height of whatever is under someone's feet, and of whatever is above their head. */
export const floorUnder = (p: THREE.Vector3, radius: number): number =>
  feet.reduce((y, b) => (b.top <= p.y + STEP && touches(b, p, radius) ? Math.max(y, b.top) : y), 0);
export const ceilingOver = (p: THREE.Vector3, radius: number): number =>
  overhead.reduce((y, b) => (touches(b, p, radius) ? Math.min(y, b.base) : y), Infinity);

/** The surface a small thing has just entered: moves the point onto it and returns its direction. */
export function surfaceAt(p: THREE.Vector3): THREE.Vector3 | undefined {
  if (p.y <= 0) { p.y = 0; return new THREE.Vector3(0, 1, 0); }
  for (const b of solids) {
    if (p.x <= b.minX || p.x >= b.maxX || p.z <= b.minZ || p.z >= b.maxZ || p.y <= b.base || p.y >= b.top) continue;
    const out = [p.x - b.minX, b.maxX - p.x, p.z - b.minZ, b.maxZ - p.z, b.top - p.y];
    const side = out.indexOf(Math.min(...out));
    if (side === 0) { p.x = b.minX; return new THREE.Vector3(-1, 0, 0); }
    if (side === 1) { p.x = b.maxX; return new THREE.Vector3(1, 0, 0); }
    if (side === 2) { p.z = b.minZ; return new THREE.Vector3(0, 0, -1); }
    if (side === 3) { p.z = b.maxZ; return new THREE.Vector3(0, 0, 1); }
    p.y = b.top;
    return new THREE.Vector3(0, 1, 0);
  }
}

const hit = new THREE.Vector3(), solid = new THREE.Box3();
const volume = (b: Box) => { solid.min.set(b.minX, b.base, b.minZ); solid.max.set(b.maxX, b.top, b.maxZ); return solid; };

/** Distance along a ray to the nearest surface. */
export function wallDistance(ray: THREE.Ray): number {
  const { origin: o, direction: d } = ray;
  let best = d.y < -1e-6 ? -o.y / d.y : Infinity;
  for (const b of solids) if (ray.intersectBox(volume(b), hit)) best = Math.min(best, hit.distanceTo(o));
  return best;
}

const line = new THREE.Ray();
export function sees(from: THREE.Vector3, to: THREE.Vector3): boolean {
  line.origin.copy(from);
  line.direction.copy(to).sub(from);
  const distance = line.direction.length();
  line.direction.normalize();
  const x0 = Math.min(from.x, to.x), x1 = Math.max(from.x, to.x), z0 = Math.min(from.z, to.z), z1 = Math.max(from.z, to.z);
  return !solids.some((b) => b.maxX >= x0 && b.minX <= x1 && b.maxZ >= z0 && b.minZ <= z1 && line.intersectBox(volume(b), hit) && hit.distanceTo(from) < distance - 0.05);
}

/** The flames of the sanctum, from the altar to the door, then the candles. The High Priest rules them (finale.ts): how high each burns, how red, and where the fire goes that is taken from them. */
export const SANCTUM_LIGHTS = LIGHTS.flatMap(([x, , z], i) => (roomAt(x, z)?.area === 'sanctum' ? [i] : []));
export const ruled = { levels: SANCTUM_LIGHTS.map(() => 1), red: 0, at: new THREE.Vector3(), hearts: [0, 1, 2].map(() => ({ at: new THREE.Vector3(), beat: 0, alive: false })) };
const BLOOD = new THREE.Color(0xff2a10);
const SUNK = 3.5;
const TORCH = 13, LAMPS = 9, GLOOM = 0.15; // GLOOM: what can be seen without any flame
const BRIGHT = 5; // the sanctum is lit better than the rest, as long as its flames burn
let shine = 0;
const lamps: { light: THREE.PointLight; torch: number; glow: number }[] = [];
const sky = new THREE.HemisphereLight(0x5a6478, 0x241a12, GLOOM);
/** Daylight seen from the last stairs, before the world outside is shown. */
const exit = new THREE.Mesh(new THREE.PlaneGeometry(4, 3).rotateY(Math.PI).translate(0, SURFACE + 1.5, 54.1), new THREE.MeshBasicMaterial({ color: 0xe0a888, transparent: true, fog: false }));
const fog = new THREE.FogExp2(0x070504, 0.06), background = new THREE.Color(0x050403);
const NIGHT = new THREE.Color(0x050403), DAWN = { fog: new THREE.Color(0x8d6a5e), sky: new THREE.Color(0xc08a70) };

/** Which picture a solid wears. */
function skinOf({ area, look }: Box): Skin {
  if (look === 'wood' || look === 'door' || (look === 'ceiling' && area === 'library')) return 'planks';
  if (look === 'shelf') return 'books';
  if (look === 'bone' || (look === 'wall' && area === 'ossuary')) return 'bone';
  if (area === 'ascent' || area === 'surface') return 'rock';
  return look === 'floor' ? 'flags' : 'blocks';
}
const PLAIN: Skin[] = ['planks', 'books', 'bone']; // these have their own colours

// Every flame is one square that turns to the eye: a tongue of fire that wavers, and the glow around it.
const fire = new THREE.ShaderMaterial({
  uniforms: { time: { value: 0 }, dim: { value: 1 }, red: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute vec4 at; varying vec2 q; varying float s;
    void main() { q = position.xy; s = at.x * 3.1 + at.z * 1.7; vec4 v = viewMatrix * vec4(at.xyz, 1.); v.xy += q * at.w; v.xyz *= 1. - .3 * at.w / length(v.xyz); gl_Position = projectionMatrix * v; }`,
  fragmentShader: `uniform float time, dim, red; varying vec2 q; varying float s;
    void main() {
      vec2 p = (floor(q * 26.) + .5) / 26.; // as coarse as the stone
      vec2 f = vec2(p.x * 5., p.y * 2.2 + .28); // the tongue stands from 0 to 1
      f.x += (sin(f.y * 5. - time * 9. + s) * .16 + sin(f.y * 11. - time * 16. + s * 2.) * .08) * f.y;
      float tall = .85 + .15 * sin(time * 7. + s * 3.), y = clamp(f.y / tall, 0., 1.);
      float body = (sqrt(y) * (1. - y) * 1.5 - abs(f.x) * .75) * step(0., f.y);
      vec3 c = vec3(1., .42, .12) * pow(max(0., 1. - length(q)), 3.) * .4;
      c += body > .22 ? vec3(1.6, 1.1, .5) : body > .08 ? vec3(1.3, .55, .1) : body > 0. ? vec3(.7, .14, .02) : vec3(0.);
      gl_FragColor = vec4(c * dim * mix(vec3(1.), vec3(1., .4, .25), red), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
/** The air of each area: the dim light from nowhere, the fog, and the colour of its torches. */
const AIR = Object.fromEntries(Object.entries({
  cells: [0x5a6672, 0x06080a, 0xffa05c], crypt: [0x4e7466, 0x050a08, 0xffb060], nave: [0x66647c, 0x0a0706, 0xff9a50], library: [0x6a6058, 0x0a0705, 0xffa05c],
  ossuary: [0x74746c, 0x0a0a08, 0xffb878], sanctum: [0x7c606c, 0x0a0506, 0xff9450], ascent: [0x5a6678, 0x07080b, 0xffa060], surface: [0x5a6478, 0x070504, 0xffa060],
}).map(([area, colours]) => [area, colours.map((c) => new THREE.Color(c))])) as Record<Area, THREE.Color[]>;
const haze = AIR.cells[1].clone(); // the fog of the area, before any daylight
const MOTES = 14; // specks of dust around each burning lamp
const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(LAMPS * MOTES * 3), 3)),
  new THREE.PointsMaterial({ color: 0xffc48a, size: 0.012, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending }));

let tongues: THREE.InstancedBufferAttribute; // where each flame is, and its size

export function buildTemple(scene: THREE.Scene): void {
  scene.background = background;
  scene.fog = fog;
  scene.add(sky, exit);

  const pictures = paintAll();
  const material = Object.fromEntries([...Object.entries(pictures).map(([skin, map]) => [skin, new THREE.MeshLambertMaterial({ map, vertexColors: true })]),
    ['web', new THREE.MeshLambertMaterial({ map: web(), vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide })]]) as Record<Skin | 'web', THREE.Material>;

  // one mesh for each kind of surface in each part of the temple
  const parts = new Map<string, { skin: Skin | 'web'; solid: boolean; list: THREE.BufferGeometry[] }>();
  const put = (area: Area, skin: Skin | 'web', solid: boolean, g: THREE.BufferGeometry, colour: number) => {
    const key = `${area} ${skin} ${solid}`;
    if (!parts.has(key)) parts.set(key, { skin, solid, list: [] });
    parts.get(key)!.list.push(stain(g, colour, area));
  };
  const seen: Box[] = [...SOLIDS.filter((b) => b.look !== 'pillar' && !(b.area === 'surface' && b.look === 'wall' && b.maxZ > 54)), // no wall is seen around the world outside
    ...ROOMS.filter((r) => r.area !== 'surface').map((r): Box => ({ ...r, base: -0.2, top: 0, look: 'floor' }))];
  for (const b of seen) {
    const colour = (look: Look, skin: Skin) => new THREE.Color(PLAIN.includes(skin) ? 0xffffff : STONE[b.area]).multiplyScalar(look === 'ceiling' ? 0.5 : look === 'floor' ? 0.8 : 1).getHex();
    const lay = (look: Look, skin: Skin, side?: boolean) => { const g = shell(b, side); if (g.index!.count) put(b.area, skin, look !== 'ceiling' && look !== 'floor', wrap(g, skin), colour(look, skin)); };
    if (b.look === 'ceiling') { lay('ceiling', skinOf(b), false); lay('wall', skinOf({ ...b, look: 'wall' }), true); } // the side of a ceiling is the wall over a doorway
    else lay(b.look, skinOf(b));
  }
  decorate((area, skin, g, colour = 0xffffff, own) => put(area, skin, skin === 'carved', expose(own || skin === 'banner' || skin === 'runner' || skin === 'web' ? g : wrap(g, skin)), colour));
  for (const { skin, solid, list } of parts.values()) {
    const m = new THREE.Mesh(mergeGeometries(list), material[skin]);
    m.castShadow = solid;
    m.receiveShadow = true;
    scene.add(m);
  }

  for (const b of DEBRIS) { // a heap of tilted blocks inside each fallen pile
    const heap = Array.from({ length: 7 }, (_, i) => {
      const w = (b.maxX - b.minX) / 3.2, d = b.maxZ - b.minZ, h = (b.top - b.base) * (i < 4 ? 0.62 : 0.42);
      const g = new THREE.BoxGeometry(w, h, d).rotateX(((i * 37) % 7) * 0.05 - 0.15).rotateY(((i * 53) % 9) * 0.04 - 0.16).rotateZ(((i * 29) % 5) * 0.08 - 0.16);
      return g.translate(b.minX + w / 2 + (i < 4 ? i / 3 : (i - 3.6) / 3) * (b.maxX - b.minX - w), b.base + h / 2 + (i < 4 ? 0 : (b.top - b.base) * 0.55), (b.minZ + b.maxZ) / 2);
    });
    const skin = skinOf(b), m = new THREE.Mesh(stain(wrap(mergeGeometries(heap), skin), STONE[b.area]), material[skin]);
    m.castShadow = m.receiveShadow = true;
    rubble.add(m);
  }
  scene.add(rubble);

  for (const { id, box: b } of DOORS) {
    const sealed = id === 'sanctum', skin = sealed ? 'trim' : 'planks', m = new THREE.Mesh(stain(wrap(cube(b.minX, b.base, b.minZ, b.maxX, b.top, b.maxZ), skin), sealed ? 0xa89080 : 0xffffff), material[skin]);
    m.castShadow = m.receiveShadow = true;
    const iron: THREE.BufferGeometry[] = [], wide = b.maxX - b.minX > b.maxZ - b.minZ, out = (n: number) => (wide ? [0, n] : [n, 0]);
    const plate = (from: number, to: number, y0: number, y1: number, n: number) => iron.push(stain(wide ? cube(b.minX + from, y0, b.minZ - n, b.minX + to, y1, b.maxZ + n) : cube(b.minX - n, y0, b.minZ + from, b.maxX + n, y1, b.minZ + to), sealed ? GOLD : IRON));
    const width = wide ? b.maxX - b.minX : b.maxZ - b.minZ, middle = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
    if (sealed) {
      for (const x of [-0.6, 0.6]) iron.push(stain(new THREE.TorusGeometry(0.24, 0.05, 6, 14).translate(x, 1.5, b.maxZ + 0.02), GOLD));
      for (const y of [0.35, b.top - 0.4]) plate(0.1, width - 0.1, y, y + 0.06, 0.02);
    } else { // iron bands, studs and a ring, so it reads as a door in the dark
      for (const y of [0.45, b.top - 0.55]) { plate(0, width, y, y + 0.13, 0.03); for (let k = 0.2; k < width; k += 0.4) plate(k - 0.025, k + 0.025, y + 0.04, y + 0.09, 0.05); }
      for (const n of [-1, 1]) { const [dx, dz] = out(n * ((wide ? b.maxZ - b.minZ : b.maxX - b.minX) / 2 + 0.04)); iron.push(stain(new THREE.TorusGeometry(0.09, 0.016, 5, 12).rotateY(wide ? 0 : Math.PI / 2).translate(middle[0] + dx + (wide ? width * 0.32 : 0), 1.1, middle[1] + dz + (wide ? 0 : width * 0.32)), 0x8a7a60)); }
    }
    m.add(new THREE.Mesh(mergeGeometries(iron), material.trim));
    doors.set(id, m);
    scene.add(m);
  }

  const flames = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2, 2) as never);
  flames.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(LIGHTS.flatMap(([x, y, z, power]) => (power < 0.7 ? [x, y - 0.2, z, 0.28] : [x, y - 0.1, z, 0.75]))), 4));
  flames.instanceCount = LIGHTS.length;
  tongues = flames.attributes.at as THREE.InstancedBufferAttribute;
  const flame = new THREE.Mesh(flames, fire);
  flame.frustumCulled = dust.frustumCulled = false;
  scene.add(flame, dust);
  for (let i = 0; i < LAMPS; i++) {
    const light = new THREE.PointLight(0xff8a3c, 0, 11, 1.8);
    scene.add(light);
    lamps.push({ light, torch: -1, glow: 0 });
  }
  setTemple([], false);
}

/**
 * Torches, doors and daylight. Only the nearest flames in the player's part of the temple really give light:
 * a lamp whose torch is no longer wanted fades out before it moves to another.
 */
export function light(dt: number, time: number, at: THREE.Vector3, dim: number): void {
  const area = roomAt(at.x, at.z)?.area, arena = area === 'sanctum';
  const burning = (torch: number) => ruled.levels[SANCTUM_LIGHTS.indexOf(torch)] ?? 1, burn = arena ? ruled.levels.reduce((a, b) => a + b) / ruled.levels.length : 0;
  const near = LIGHTS.map(([x, , z], i) => ({ i, d: Math.hypot(x - at.x, z - at.z) })).filter(({ i }) => roomAt(LIGHTS[i][0], LIGHTS[i][2])?.area === area);
  const wanted = new Set(near.sort((a, b) => a.d - b.d).slice(0, LAMPS).map(({ i }) => i));
  for (const l of lamps) wanted.delete(l.torch) ? (l.glow = Math.min(1, l.glow + dt * 2.5)) : (l.glow = Math.max(0, l.glow - dt * 2.5));
  const waiting = [...wanted];
  lamps.forEach((l, i) => {
    if (l.glow === 0) {
      l.torch = waiting.shift() ?? -1;
    }
    if (l.torch >= 0) l.light.position.set(...(LIGHTS[l.torch].slice(0, 3) as [number, number, number]));
    if (area && l.torch >= 0) l.light.color.copy(AIR[area][2]).lerp(BLOOD, ruled.red * 0.5);
    const power = LIGHTS[l.torch]?.[3] ?? 0;
    l.light.distance = arena ? 9 + 19 * burn ** 1.5 : 11; // a few flames light only their own corner, all of them the whole hall
    l.light.intensity = l.glow * power * dim * (arena ? BRIGHT * burning(l.torch) : 1) * (TORCH + Math.sin(time * 9 + i * 4) * 1.1 + Math.sin(time * 23 + i) * 0.9);
  });
  if (arena) ruled.hearts.forEach(({ at: heart, beat }, i) => { // each heart glows by the lamp of a torch that is out
    const l = lamps.find((v) => v.torch === SANCTUM_LIGHTS[i * 2]);
    if (!beat || !l || burning(l.torch) > 0.02) return;
    l.light.position.copy(heart);
    l.light.color.copy(BLOOD);
    l.light.distance = 7;
    l.light.intensity = beat * 9;
  });
  const spare = arena && burn < 0.98 ? lamps.find((l) => l.torch < 0 && !l.glow) : undefined;
  if (spare) { // the fire that was taken gathers around the one who took it
    spare.light.position.copy(ruled.at);
    spare.light.color.copy(BLOOD);
    spare.light.distance = 9 + ruled.red * 9;
    spare.light.intensity = (1 - burn) * (1 + ruled.red * 0.7) * (16 + Math.sin(time * 7) * 2);
  }
  SANCTUM_LIGHTS.forEach((i) => tongues.setW(i, (LIGHTS[i][3] < 0.7 ? 0.28 : 0.75) * burning(i))); // also seen from the nave, through the open door
  tongues.needsUpdate = true;
  fire.uniforms.red.value = ruled.red;
  fire.uniforms.time.value = time;
  fire.uniforms.dim.value = dim;
  const specks = dust.geometry.attributes.position;
  for (let i = 0; i < specks.count; i++) { // they drift around burning torches, where there is light to see them by
    const { light: { position: p }, glow, torch } = lamps[(i / MOTES) | 0], a = i * 2.4 + time * 0.05, r = 0.4 + (i % 7) * 0.3;
    specks.setXYZ(i, p.x + Math.cos(a) * r, glow && LIGHTS[torch]?.[3] >= 0.7 && burning(torch) > 0.5 ? p.y - 1.4 + ((i * 0.37 + time * 0.06) % 2.4) : -9, p.z + Math.sin(a * 1.3) * r);
  }
  specks.needsUpdate = true;
  for (const [id, m] of doors) m.position.y += ((shut.has(id) ? 0 : -SUNK) - m.position.y) * Math.min(1, dt * 2.5);

  const day = area === 'surface' || area === 'ascent' ? THREE.MathUtils.clamp((at.z - 45) / 9, 0, 1) : 0;
  const [air, mist] = AIR[area ?? 'cells'], k = Math.min(1, dt * 1.5);
  if (area) { sky.color.lerp(air, k); haze.lerp(mist, k); }
  fog.color.lerpColors(haze, DAWN.fog, day);
  background.lerpColors(NIGHT, DAWN.sky, day);
  fog.density = 0.06 - day * 0.046;
  shine += ((arena ? burn ** 2 * 1.6 : 0) - shine) * Math.min(1, dt * 4);
  sky.intensity = GLOOM + shine + day * 7;
  exit.material.opacity = 1 - day;
  exit.visible = day < 1;
}
