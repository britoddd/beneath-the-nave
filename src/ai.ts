// Lets a program play, at ?ai: a language model with words, or a model in training with numbers. See wiki/AI-players.md.
// The world stands still between commands, and every step of it is 1/60 s, so that nobody has to be quick, only right.
import * as THREE from 'three';
import { AXE, CHANGED, KNIFE, PRIEST, RIFLE, THRALL } from './data.ts';
import type { Enemy } from './enemy.ts';
import { keys, lift, mouse, press, stick } from './input.ts';
import { ROOMS, roomAt, type Box } from './layout.ts';
import type { Inside } from './main.ts';
import { DOORS, ESCAPE, SANCTUM, STAGES, type Item } from './temple.ts';
import { STEP, blocks, isShut, sees, wallDistance } from './world.ts';

const TICK = 1 / 60, FASTEST = 0.35; // radians the view can turn in one tick
type Point = { x: number; z: number };

/** What a player can do. The first row is held down, the second pressed once; turning is in radians, to the left and up. */
export interface Moves {
  ahead?: number; side?: number; turn?: number; tilt?: number;
  attack?: boolean; block?: boolean; run?: boolean; crouch?: boolean;
  use?: boolean; jump?: boolean; shove?: boolean; reload?: boolean; heal?: boolean; lantern?: boolean; weapon?: number;
}
const HELD = { attack: 'left', block: 'right', run: 'ShiftLeft', crouch: 'ControlLeft' } as const;
const ONCE = { use: 'KeyE', jump: 'Space', shove: 'KeyF', reload: 'KeyR', heal: 'KeyQ', lantern: 'KeyL' } as const;
const WEAPONS = ['knife', 'axe', 'revolver', 'shotgun'];

export function connect(g: Inside): void {
  const p = g.player, f = () => p.fighter;
  const cap = (v: number, most: number) => Math.max(-most, Math.min(most, v)) || 0;
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const flat = (a: Point, b: Point = p.position) => Math.hypot(a.x - b.x, a.z - b.z);
  const bearing = (to: Point) => wrap(Math.atan2(p.position.x - to.x, p.position.z - to.z) - p.yaw); // to the left is positive

  // ---- time

  let dice: (() => number) | undefined; // chance in a game with a seed always falls the same way
  const seeded = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  function chance<T>(what: () => T): T {
    const real = Math.random;
    if (dice) Math.random = dice;
    try { return what(); } finally { Math.random = real; }
  }
  const down = (key: string) => (key === 'left' || key === 'right' ? mouse[key] : keys.has(key));

  function tick(m: Moves, first = true): void {
    stick.x = cap(m.side ?? 0, 1);
    stick.y = cap(m.ahead ?? 0, 1);
    p.yaw = wrap(p.yaw + cap(m.turn ?? 0, FASTEST));
    p.pitch += cap(m.tilt ?? 0, FASTEST);
    if (m.run && p['run'] === 'off' && f().stamina > 25) lift('ShiftLeft'); // out of breath a while ago: pressed again
    for (const [what, key] of Object.entries(HELD)) { const on = !!m[what as keyof typeof HELD]; if (on !== down(key)) (on ? press : lift)(key); }
    const once = first ? Object.entries(ONCE).filter(([what]) => m[what as keyof typeof ONCE]).map(([, key]) => key as string) : [];
    if (first && m.weapon) once.push(`Digit${m.weapon}`);
    once.forEach(press);
    chance(() => g.step(TICK));
    once.forEach(lift);
  }

  // ---- finding the way: a grid of half metres, also over the stairs and around the fallen roof

  const N = 0.5, X0 = -32, Z0 = -46, COLS = 122, ROWS = 262;
  const middle = (i: number) => ({ x: X0 + ((i % COLS) + 0.5) * N, z: Z0 + (Math.floor(i / COLS) + 0.5) * N });
  const cellAt = (x: number, z: number) => Math.floor((z - Z0) / N) * COLS + Math.floor((x - X0) / N);
  const gap = (b: Box, x: number, z: number) => Math.hypot(x - Math.max(b.minX, Math.min(x, b.maxX)), z - Math.max(b.minZ, Math.min(z, b.maxZ)));
  interface Ground { key: string; free: Uint8Array; high: Float32Array }
  const grounds = new Map<string, Ground>(), fields = new Map<string, Float32Array>();
  let latest: readonly Box[] | undefined, ground: Ground;
  function floor(): Ground {
    const all = blocks();
    if (all === latest) return ground;
    latest = all;
    const key = DOORS.filter((d) => isShut(d.id)).map((d) => d.id).join() + all.some((b) => b.look === 'rubble');
    ground = grounds.get(key) ?? { key, free: new Uint8Array(COLS * ROWS), high: new Float32Array(COLS * ROWS) };
    if (grounds.has(key)) return ground;
    grounds.set(key, ground);
    for (let i = 0; i < COLS * ROWS; i++) {
      const { x, z } = middle(i);
      if (!roomAt(x, z)) continue;
      const y = all.reduce((h, b) => (b.look === 'floor' && gap(b, x, z) === 0 ? Math.max(h, b.top) : h), 0);
      ground.high[i] = y;
      ground.free[i] = +!all.some((b) => b.look !== 'floor' && b.top > y + STEP && b.base < y + 1.8 && gap(b, x, z) < 0.42);
    }
    return ground;
  }
  const around = (i: number, visit: (n: number, length: number) => void) => {
    const { free, high } = ground;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const n = i + dr * COLS + dc;
      if (n === i || !free[n] || Math.abs(high[n] - high[i]) > 0.45 || (dr && dc && !(free[i + dc] && free[i + dr * COLS]))) continue;
      visit(n, dr && dc ? 0.707 : 0.5);
    }
  };
  /** How far it is on foot from everywhere to the nearest of these cells. */
  function field(ends: number[], name?: string): Float32Array {
    const key = `${floor().key} ${name}`, known = name && fields.get(key);
    if (known) return known;
    const far = new Float32Array(COLS * ROWS).fill(Infinity), queue = [...ends];
    for (const i of ends) far[i] = 0;
    for (const i of queue) around(i, (n, length) => { if (far[i] + length < far[n] - 1e-4) { far[n] = far[i] + length; queue.push(n); } });
    if (name) fields.set(key, far);
    return far;
  }
  /** Where to stand to reach something. */
  function reach(t: Target, closest = 1.1): number[] {
    const { free, high } = floor(), { x, y, z } = t.at();
    for (const far of [closest, closest + 0.4, closest + 0.8]) {
      const found: number[] = [], span = Math.ceil((far + 2) / N);
      for (let dr = -span; dr <= span; dr++) for (let dc = -span; dc <= span; dc++) {
        const i = cellAt(x, z) + dr * COLS + dc, c = middle(i);
        if (free[i] && (t.door ? gap(t.door.box, c.x, c.z) : flat(t.at(), c)) < far && (t.door || sees(new THREE.Vector3(c.x, high[i] + 1.65, c.z), new THREE.Vector3(x, y, z)))) found.push(i);
      }
      if (found.length) return found;
    }
    return [];
  }
  /** The next point on the way, and how much of the way is left. */
  function onward(far: Float32Array, look = 24): (Point & { left: number }) | undefined {
    const { free } = floor(), at = cellAt(p.position.x, p.position.z);
    let i = -1;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) { const n = at + dr * COLS + dc; if (free[n] && far[n] < Infinity && (i < 0 || far[n] + flat(middle(n)) * 1.5 < far[i] + flat(middle(i)) * 1.5)) i = n; }
    if (i < 0) return;
    const left = far[i];
    let best = i;
    for (let k = 0; k < look; k++) {
      let n = i;
      around(i, (j) => { if (far[j] < far[n]) n = j; });
      if (n === i) break;
      i = n;
      const c = middle(i), d = flat(c);
      let clear = true;
      for (let s = 0.4; s < d && clear; s += 0.2) clear = !!free[cellAt(p.position.x + ((c.x - p.position.x) * s) / d, p.position.z + ((c.z - p.position.z) * s) / d)];
      if (clear || k < 1) best = i;
    }
    return { ...middle(best), left };
  }

  // ---- what there is

  interface Target { name: string; at(): THREE.Vector3; foe?: Enemy; item?: Item; door?: (typeof DOORS)[number]; heart?: THREE.Vector3 }
  const names = new WeakMap<Enemy, string>();
  let counted: Record<string, number> = {};
  const nameOf = (e: Enemy) => { if (!names.has(e)) names.set(e, `${e.kind} ${(counted[e.kind] = (counted[e.kind] ?? 0) + 1)}`); return names.get(e)!; };
  const visible = (at: THREE.Vector3) => sees(p.eye, at) && (flat(at) < 9 || Math.abs(bearing(at)) < 1);
  /** Only those a player would know of: in sight, or fighting close by. */
  const noticed = (e: Enemy) => visible(e.eye) || (e.alive && e.mood === 'fighting' && flat(e.position) < 9);
  const foes = () => g.enemies.filter((e) => e.alive && noticed(e)).sort((a, b) => flat(a.position) - flat(b.position));
  const ofFoe = (e: Enemy): Target => ({ name: nameOf(e), at: () => e.position.clone().setY(1.15), foe: e });
  const ofItem = (item: Item): Target => ({ name: item.id, at: () => new THREE.Vector3(...item.at), item });
  const ofDoor = (door: (typeof DOORS)[number]): Target => ({ name: `${door.id} door`, at: () => new THREE.Vector3(Math.max(door.box.minX, Math.min(p.position.x, door.box.maxX)), 1.2, Math.max(door.box.minZ, Math.min(p.position.z, door.box.maxZ))), door }); // its nearest part
  const ofPoint = (x: number, z: number): Target => ({ name: `${x},${z}`, at: () => new THREE.Vector3(x, 1.2, z) });
  const hearts = (): Target[] => (g.hearts.beating ? g.hearts.places.map(({ n, at, out }) => ({ name: `heart ${n}`, at: () => at.clone(), heart: at.clone().addScaledVector(out, 0.95) })) : []);
  const items = () => [...g.things.values()].map((t) => t.item);
  const spotted = new Set<Item>(); // only these can be named or are on the map, besides what the goal is
  const inSight = (i: Item) => visible(new THREE.Vector3(...i.at).setY(Math.max(0.3, i.at[1] + 0.1)));
  const found = () => items().filter((i) => spotted.has(i) || i === goal().item);

  /** What has to be done next to get out, by the shortest way. */
  function goal(): Target {
    if (g.save.stage === ESCAPE) return ofPoint(0, 60);
    const nearest = (ids: string[]) => items().filter((i) => ids.includes(i.id)).map(ofItem).sort((a, b) => flat(a.at()) - flat(b.at()))[0];
    if (g.save.stage === SANCTUM) {
      const boss = g.enemies.find((e) => e.alive);
      return nearest(['unsent']) ?? hearts().sort((a, b) => flat(a.at()) - flat(b.at()))[0] ?? (boss ? ofFoe(boss) : ofPoint(0, -28));
    }
    const door = DOORS.find((d) => d.id !== 'great' && !g.open(d.id))!;
    return nearest(door.needs.filter((id) => !g.has(id))) ?? ofDoor(door);
  }
  const wayTo = (t: Target) => field(t.heart ? [cellAt(t.heart.x, t.heart.z)] : t.item || t.door ? reach(t) : [cellAt(t.at().x, t.at().z)], t.foe || t.item?.id === 'unsent' ? undefined : t.heart ? `heart ${t.heart.x} ${t.heart.z}` : t.name);

  /** Seconds until a blow, leap or bullet that has been announced arrives. */
  function lands(e: Enemy): number | undefined {
    const style = e.kind === 'changed' ? CHANGED : THRALL, flight = Math.max(0, (flat(e.position) - style.leapReach) / style.leapSpeed);
    const total = { windup: e.wait || e.spec.windup, butt: e.spec.windup, aim: e.kind === 'priest' ? PRIEST.aim : RIFLE.aim, leapWarning: style.leapWarning + flight, leap: e.timer + flight }[e.state];
    return e.alive && total !== undefined ? Math.max(0, total - e.timer) : undefined;
  }
  const reeling = (e: Enemy) => (e.state === 'stagger' ? Math.max(0, e.wait - e.timer) : 0);

  // ---- numbers, for a model in training

  const RAYS = 16, CROWD = 5, KINDS = ['cultist', 'rifleman', 'brute', 'thrall', 'priest', 'changed'];
  /** What the model sees, each about -1 to 1, with a name. Directions are as the player faces: ahead, and to the left. */
  function observe(): [string, number][] {
    const out: [string, number][] = [], add = (name: string, v: number | boolean) => { out.push([name, Math.round(+v * 1e4) / 1e4]); };
    const toward = (name: string, at: Point | undefined) => { const a = at ? bearing(at) : 0; add(`${name} ahead`, at ? Math.cos(a) : 0); add(`${name} left`, at ? Math.sin(a) : 0); };
    const { revolver: r, shotgun: s } = p.guns, t = goal(), next = onward(wayTo(t));
    add('health', f().health / 100); add('stamina', f().stamina / 100); add('bandages', f().bandages / 2); add('healing', f().healing > 0);
    add('pitch', p.pitch); add('height', p.position.y / 5); add('on the ground', p['grounded']); add('crouched', p.crouched); add('running', p['run'] === 'running'); add('dash ready', p['dashCooldown'] <= 0); add('lantern', p.lit);
    for (const w of ['hands', ...WEAPONS]) add(`holds ${w}`, p.weapon === w);
    for (const w of WEAPONS) add(`owns ${w}`, g.has(w));
    for (const w of ['idle', 'hold', 'windup', 'recover']) add(`swing ${w}`, p.swing === w);
    add('swing time', Math.min(2, p['timer'])); add('blocking', f().blocking); add('switching', p['switching'] > 0);
    add('revolver loaded', r.loaded / 6); add('revolver spare', r.spare / 12); add('shotgun loaded', s.loaded / 2); add('shotgun spare', s.spare / 6); add('reloading', !!p.gun?.reloading);
    STAGES.forEach((_, i) => add(`stage ${i}`, g.save.stage === i));
    add('goal is an item', !!t.item); add('goal is a door', !!t.door); add('goal is a foe', !!t.foe); add('goal is a heart', !!t.heart); add('goal in reach', !!g.reachable());
    add('way distance', Math.min(2, (next?.left ?? 0) / 40)); toward('way', next); toward('goal', t.at()); add('goal distance', Math.min(2, flat(t.at()) / 20)); add('goal height', (t.at().y - p.eye.y) / 3);
    const low = p.position.clone().setY(p.position.y + 0.5);
    for (let i = 0; i < RAYS; i++) { const a = p.yaw + (i / RAYS) * Math.PI * 2; add(`wall ${Math.round((i / RAYS) * 360)}`, Math.min(1, wallDistance(new THREE.Ray(low, new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a)))) / 15)); }
    const near = foes();
    for (let i = 0; i < CROWD; i++) {
      const e = near[i] as Enemy | undefined, n = `foe ${i + 1}`, due = e && lands(e);
      add(n, !!e); toward(n, e?.position); add(`${n} distance`, e ? Math.min(2, flat(e.position) / 15) : 0); add(`${n} health`, e ? e.health / (e.spec.health * e.thick) : 0);
      for (const k of KINDS) add(`${n} ${k}`, e?.kind === k);
      add(`${n} fighting`, e?.mood === 'fighting'); add(`${n} attacks`, due !== undefined); add(`${n} lands in`, due ?? 0); add(`${n} shoots`, e?.state === 'aim'); add(`${n} reels`, e ? reeling(e) / 3 : 0); add(`${n} finishable`, !!e?.inFinisherReach);
    }
    return out;
  }

  /** What each thing is worth. Change them freely; `parts` in the info gives the amounts they are multiplied by. */
  const worth = { closer: 0.2, found: 5, stage: 20, escaped: 100, harm: 0.05, hurt: -0.05, death: -20, second: -0.2 };
  let last = STAGES.length - 1, seconds = 0, was = { goal: '', left: 0, foe: 0 };
  const bossHealth = () => g.enemies.reduce((n, e) => n + (e.kind === 'priest' || e.kind === 'changed' ? Math.max(0, e.health) : 0), 0);
  const measure = () => { const t = goal(); return { goal: t.name, left: Math.min(999, onward(wayTo(t))?.left ?? 999), foe: bossHealth() }; };
  const values = () => observe().map(([, v]) => v);

  /** A practice game: nothing of it is saved or sent. The same seed and moves always give the same game. `last` is the stage after which it ends. */
  function reset({ stage = 0, hard = false, seed = (Math.random() * 2 ** 31) | 0, last: end = STAGES.length - 1, draw = false } = {}): number[] {
    dice = seeded(seed);
    panel.hidden = true;
    g.drawn = draw;
    last = end;
    seconds = 0;
    mouse.dx = mouse.dy = mouse.wheel = 0;
    for (const key of Object.values(HELD)) lift(key);
    chance(() => g.practise(stage, hard));
    tick({});
    was = measure();
    return values();
  }
  function step(m: Moves = {}, ticks = 4) {
    const stage = g.save.stage, health = f().health;
    let done = false, n = 0;
    for (; n < ticks && !done; n++) {
      tick({ ...m, turn: (m.turn ?? 0) / ticks, tilt: (m.tilt ?? 0) / ticks }, n === 0);
      if (g.reading) tick({ use: true }); // nothing to be learnt from reading
      done = f().health <= 0 || g.ended || g.save.stage > last;
    }
    seconds += n * TICK;
    const now = g.ended ? { ...was, left: 0 } : measure();
    const parts = {
      closer: now.goal === was.goal ? cap(was.left - now.left, 5) : 0, found: +(now.goal !== was.goal && !now.goal.startsWith('heart') && !was.goal.startsWith('heart')), stage: g.save.stage - stage, escaped: +g.ended,
      harm: Math.max(0, was.foe - now.foe), hurt: Math.max(0, health - f().health), death: +(f().health <= 0), second: n * TICK,
    };
    was = now;
    const reward = Object.entries(parts).reduce((sum, [k, v]) => sum + v * worth[k as keyof typeof worth], 0);
    return { obs: values(), reward, done, info: { stage: g.save.stage, seconds, health: f().health, escaped: g.ended, goal: now.goal, parts } };
  }
  /** Plays a recorded practice game again, to be watched. */
  async function replay({ moves, ticks = 4, speed = 1, ...from }: { moves: Moves[]; ticks?: number; speed?: number; stage?: number; hard?: boolean; seed: number; last?: number }) {
    reset({ ...from, draw: true });
    begun = performance.now(); played = 0;
    let end;
    for (const m of moves) { end = step(m, ticks); played += ticks * TICK; await pace(speed); if (end.done) break; }
    return end?.info;
  }

  // ---- words, for a language model

  let begun = 0, played = 0, speed = 1; // so that whoever watches sees it move as a player would
  async function pace(times = speed): Promise<void> {
    while (times && !document.hidden && played > ((performance.now() - begun) / 1000) * times) await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 50); });
  }

  let told: string[] = [], stopped = false;
  let before = { health: 0, message: '', stage: -1, dead: false };
  const known = new WeakMap<Enemy, { health: number; seen: boolean; fights: boolean; blow: string; state: string; alive: boolean }>();
  const place = (at: Point) => { const a = Math.round((bearing(at) * 180) / Math.PI); return `${flat(at).toFixed(1)} m ${Math.abs(a) < 12 ? 'ahead' : Math.abs(a) > 168 ? 'behind' : `${Math.abs(a)}° ${a > 0 ? 'left' : 'right'}`}`; };
  const text = (id: string) => document.getElementById(id)!.textContent!.trim();
  /** Tells what has changed. Anything that a player would react to stops what is being done. */
  function news(): void {
    const say = (what: string, urgent = true) => { told.push(what); stopped ||= urgent; };
    for (const i of items()) if (!spotted.has(i) && inSight(i)) spotted.add(i);
    for (const e of g.enemies) {
      const n = nameOf(e), k = known.get(e) ?? { health: e.health, seen: false, fights: false, blow: '', state: '', alive: e.alive };
      const near = noticed(e), due = lands(e);
      if (e.health < k.health && e.alive) say(`${n} takes ${Math.round(k.health - e.health)}, ${Math.round(e.health)} left`, false);
      if (near && e.alive && !k.seen) say(`${n} comes into sight, ${place(e.position)}, ${e.mood === 'fighting' ? 'fighting' : 'unaware of you'}`);
      else if (near && e.mood === 'fighting' && !k.fights && e.alive) say(`${n} has noticed you, ${place(e.position)}`);
      const blow = due === undefined ? '' : e.state === 'leap' ? 'leapWarning' : e.state;
      if (blow && blow !== k.blow && near && (e.state === 'aim' || flat(e.position) < e.spec.hitRange + 2.5 || blow === 'leapWarning')) say(`${n} ${{ windup: 'draws back to strike', butt: 'swings the rifle butt', aim: 'aims at where you stand', leapWarning: 'is about to leap' }[blow]}: arrives in ${due!.toFixed(2)} s, ${place(e.position)}`);
      if (e.state === 'stagger' && k.state !== 'stagger' && reeling(e) > 0.6) say(`${n} reels for ${reeling(e).toFixed(1)} s`, false);
      if (!e.alive && k.alive) say(`${n} is dead`);
      known.set(e, { health: e.health, seen: k.seen || near, fights: e.mood === 'fighting' && (k.fights || near), blow, state: e.state, alive: e.alive });
    }
    const health = Math.round(f().health), dead = f().health <= 0, message = text('message');
    if (health < before.health) say(`You are hit for ${before.health - health}, ${health} left`);
    if (message && message !== before.message) say(`"${message}"`, false);
    if (dead && !before.dead) say('You died. "retry" starts this part again');
    if (g.save.stage !== before.stage && before.stage >= 0) say(`You have reached ${STAGES[g.save.stage].name}. The game is saved`);
    before = { health, message, stage: g.save.stage, dead };
    if (g.reading) { say(`You read: ${text('noteTitle')}. ${text('noteText')}`, false); tick({ use: true }); }
    if (g.ended) say(`You have escaped. ${[...document.getElementById('final')!.childNodes].map((n) => n.textContent!.trim()).filter(Boolean).join(' ')}`);
  }
  /** Lets time pass as long as there are moves to make, until something happens or the time is up. */
  async function pass(limit: number, moves: (t: number) => Moves | undefined, heed = true): Promise<boolean> {
    for (let t = 0; t < limit && g.playing; t += TICK) {
      const m = moves(t);
      if (!m) return true;
      tick(m);
      played += TICK;
      news();
      if (stopped && (heed || before.dead)) return false;
      await pace();
    }
    return true;
  }
  /** Turns the view smoothly towards a point. */
  const facing = (at: THREE.Vector3, level = false): Moves => {
    const turn = bearing(at), tilt = (level ? 0 : Math.atan2(at.y - p.eye.y, Math.max(0.3, flat(at)))) - p.pitch;
    return { turn: Math.abs(turn) < 0.03 ? turn : turn * 0.3, tilt: Math.abs(tilt) < 0.03 ? tilt : tilt * 0.3 };
  };
  const off = (at: THREE.Vector3) => Math.abs(bearing(at)) + Math.abs(Math.atan2(at.y - p.eye.y, Math.max(0.3, flat(at))) - p.pitch);
  const face = (t: Target) => pass(0.6, () => (off(t.at()) < 0.02 ? undefined : facing(t.at())));

  function find(words: string[]): Target | undefined {
    const name = words.join(' ').toLowerCase();
    if (!name) return;
    if (name === 'goal') return goal();
    const [x, z] = name.split(/[ ,]+/).map(Number);
    if (Number.isFinite(x) && Number.isFinite(z)) return ofPoint(x, z);
    const all = [...foes().map(ofFoe), ...hearts(), ...found().map(ofItem), ...DOORS.filter((d) => isShut(d.id)).map(ofDoor)];
    const near = (list: Target[]) => list.sort((a, b) => flat(a.at()) - flat(b.at()))[0];
    return all.find((t) => t.name.toLowerCase() === name) ?? near(all.filter((t) => t.name.toLowerCase().startsWith(name) || t.item?.kind === name));
  }
  const nearestFoe = (words: string[]) => find(words) ?? [...foes().map(ofFoe), ...hearts()].sort((a, b) => flat(a.at()) - flat(b.at()))[0];

  async function go(t: Target, how: string[], stop = 1.7): Promise<string | void> {
    let way = wayTo(t), age = 0, still = 0, stood = p.position.clone(), here: ReturnType<typeof onward>;
    const there = () => (t.foe ? flat(t.at()) < stop : t.heart ? flat(t.heart) < 0.35 : (here?.left ?? 1) === 0 && (t.door ? gap(t.door.box, p.position.x, p.position.z) < 1.55 : flat(t.at()) < (t.item ? 1.85 : 0.4)));
    let lost = false;
    await pass(90, () => {
      if (t.foe && ++age % 20 === 0) way = wayTo(t);
      still = stood.distanceTo(p.position) < 0.4 ? still + 1 : (stood = p.position.clone(), 0);
      here = onward(way, still > 45 ? 1 : 24);
      lost = !here || still > 240;
      if (there() || lost) return;
      const to = here!.left === 0 ? t.heart ?? t.at() : new THREE.Vector3(here!.x, 0, here!.z), turn = facing(to, true);
      const straight = Math.abs(bearing(to)) < 0.5, sneaks = how.includes('sneak');
      return { ...turn, ahead: straight ? 1 : 0, run: how.includes('run') && !sneaks && here!.left > 2.5 && f().stamina > 3, // a run begins with a dash, which would overshoot
        crouch: sneaks };
    });
    if (lost) return `There is no way to ${t.name} from here`;
    if (!stopped) await face(t);
  }

  /** Runs one command. */
  async function obey(line: string): Promise<string | void> {
    const [verb, ...words] = line.trim().toLowerCase().split(/\s+/);
    if (!verb) return;
    if (verb === 'help') return HELP;
    if (verb === 'speed') { speed = Math.max(0, +words[0] || 0); return; }
    if (verb === 'start') {
      const hard = words[0] === 'hardcore', name = line.trim().split(/\s+/).slice(words[0] === 'hardcore' || words[0] === 'normal' ? 2 : 1).join(' ');
      if (name && !(await g.rename(name))) return 'Somebody already has this name';
      dice = undefined; g.drawn = true; counted = {}; spotted.clear(); before.stage = -1;
      document.getElementById('end')!.hidden = true;
      g.begin(hard);
    } else if (verb === 'continue') {
      const slot = g.playing || !g.slot() ? undefined : g.slot();
      if (!g.playing && !slot) return 'There is no saved game. Try "start"';
      if (slot) { dice = undefined; g.drawn = true; counted = {}; spotted.clear(); before.stage = -1; g.play(slot); }
    }
    if (verb === 'start' || verb === 'continue') { panel.hidden = false; before = { health: Math.round(f().health), message: '', stage: g.save.stage, dead: false }; await pass(0.1, () => ({})); return; }
    if (!g.playing) return 'No game is under way. Try "start normal" or "continue"';
    if (verb === 'look') return;
    if (verb === 'map') return map();
    if (verb === 'retry') {
      if (!before.dead) return 'You are alive';
      counted = {};
      await pass(3, () => (before.dead && f().health <= 0 ? { use: true } : undefined), false);
      return;
    }
    if (before.dead) return 'You are dead. "retry" starts this part again';
    if (verb === 'wait') { await pass(Math.min(30, +words[0] || 0.5), () => ({ crouch: down('ControlLeft') })); return; }
    if (verb === 'go' || verb === 'use' || verb === 'take' || verb === 'read') {
      const how: string[] = words.filter((w) => w === 'run' || w === 'sneak'), t = find(words.filter((w) => !how.includes(w)));
      if (!t) return `There is no "${words.join(' ')}" that you know of`;
      const trouble = await go(t, how);
      if (trouble || stopped || verb === 'go') return trouble;
      if (!t.item && !t.door) { await pass(1, () => ({})); return; } // a place: stays there a moment
      if (!g.reachable()) return `${t.name} is out of reach`;
      await pass(0.05, (time) => ({ use: time === 0 }));
      return;
    }
    if (verb === 'face') { const t = find(words); return t ? void (await face(t)) : 'Face what?'; }
    if (verb === 'step' || verb === 'dash') {
      const way = { left: [-1, 0], right: [1, 0], back: [0, -1], ahead: [0, 1] }[words[0]];
      if (!way) return `${verb} left, right, back or ahead`;
      const [side, ahead] = way, from = p.position.clone(), far = Math.min(10, +words[1] || 1), eyes = foes()[0];
      if (verb === 'dash') await pass(0.3, () => ({ side, ahead, run: true }), false);
      else await pass(far, () => (from.distanceTo(p.position) >= far ? undefined : { side, ahead, ...(eyes ? facing(ofFoe(eyes).at()) : {}) }));
      return;
    }
    if (verb === 'weapon') {
      const n = WEAPONS.findIndex((w) => w === words[0]) + 1;
      if (!n || !g.has(words[0])) return `You have ${WEAPONS.filter((w) => g.has(w)).join(', ') || 'nothing'}`;
      await pass(0.4, (t) => ({ weapon: t < 0.05 ? n : undefined }));
      return;
    }
    if (verb === 'reload' || verb === 'bandage') {
      if (verb === 'reload' && !p.gun) return 'Take a gun in hand first';
      const heal = verb === 'bandage';
      await pass(8, (t) => (t < TICK / 2 ? { [heal ? 'heal' : 'reload']: true } : (heal ? f().healing > 0 : p.gun?.reloading) || t < 0.05 ? {} : undefined));
      return;
    }
    if (verb === 'lantern') { await pass(0.05, (t) => ({ lantern: t === 0 })); return; }
    if (verb === 'shove') { const t = nearestFoe([]); if (t) await pass(0.3, () => (off(t.at()) < 0.1 ? undefined : facing(t.at())), false); await pass(0.1, (time) => ({ shove: time === 0 }), false); return; }
    if (verb === 'finish') { const e = foes().find((v) => v.inFinisherReach); if (!e) return 'Nobody here can be finished'; await face(ofFoe(e)); await pass(1.2, (t) => ({ use: t === 0 }), false); return; }
    if (verb === 'parry' || verb === 'dodge') {
      if (verb === 'parry' && !['knife', 'axe'].includes(p.weapon)) return `Only a knife or an axe can parry, not ${p.weapon === 'hands' ? 'bare hands' : `the ${p.weapon}`}. Dodge, or change weapon`;
      const next = () => foes().filter((e) => lands(e) !== undefined).sort((a, b) => lands(a)! - lands(b)!)[0];
      const e = next();
      if (!e) return 'Nobody is striking';
      if (verb === 'parry' && e.state === 'aim') return 'A bullet cannot be parried. Dodge it';
      const at = () => ofFoe(e).at(), early = verb === 'parry' ? 0.1 : 0.17;
      const drawn = p.swing === 'hold'; // kept so until the guard goes up, or the blow would fly first
      await pass(2, () => ((lands(e) ?? 0) <= early ? undefined : { ...facing(at()), attack: drawn }), false);
      const side = Math.random() < 0.5 ? 1 : -1;
      await pass(0.3, (t) => (verb === 'parry' ? { ...facing(at()), block: true, attack: drawn && t === 0 } : { side, run: true }), false);
      stopped = false; // what was announced has been answered
      return;
    }
    if (verb === 'block') { if (p.gun) return 'A gun cannot block'; const e = foes()[0]; await pass(Math.min(5, +words[0] || 0.5), () => ({ ...(e ? facing(ofFoe(e).at()) : {}), block: true }), false); return; }
    if (verb === 'attack' || verb === 'charge' || verb === 'shoot') {
      const zone = words.find((w) => ['head', 'legs'].includes(w)), t = nearestFoe(words.filter((w) => w !== zone));
      if (!t) return 'Nobody to attack is in sight';
      const at = () => (t.foe && zone === 'head' ? t.foe['bone']('Head').getWorldPosition(new THREE.Vector3()) : zone === 'legs' ? t.at().setY(0.5) : t.foe?.kind === 'changed' ? t.at().setY(1.9) : t.at());
      if (p.gun) {
        if (p.gun.loaded === 0) return p.gun.spare ? 'It is empty: "reload"' : 'It is empty, and there are no rounds left';
        if (!sees(p.eye, at())) return `${t.name} is behind something: wait, or go to where you can see it`;
        await pass(1.5, (time) => (time > 0.3 && off(at()) < 0.02 && p.gun!.cooldown <= 0 ? undefined : { ...facing(at()), block: true }));
        if (!stopped) await pass(0.12, (time) => ({ block: true, attack: time === 0 }), false);
        return;
      }
      if (p.weapon === 'hands') return 'You have no weapon';
      const heavy = verb === 'charge' && p.weapon === 'axe', range = (p.weapon === 'axe' ? AXE.range : KNIFE.range) - 0.1;
      if (t.heart && flat(t.heart) > 0.5) { const trouble = await go(t, ['run']); if (trouble || stopped) return trouble; }
      const close = () => flat(t.at()) <= range;
      if (flat(t.at()) > range + 4) return `${t.name} is ${place(t.at())}: go there first`;
      if (!heavy) await pass(3, () => (close() && off(at()) < 0.15 ? undefined : { ...facing(at()), ahead: close() ? 0 : 1 }));
      if (stopped) return;
      if (heavy) { // drawn back on the way, and let go in reach
        await pass(4, () => (p.swing === 'hold' && p['timer'] >= p['chargeTime'] && close() && off(at()) < 0.2 ? undefined : { ...facing(at()), attack: true, ahead: close() ? 0 : 1 }));
        if (stopped) return; // still drawn: "charge" goes on, "parry" lets it down
      } else await pass(TICK, () => ({ ...facing(at()), attack: true }), false);
      await pass(1.6, (time) => (time > 0.05 && p.swing === 'idle' ? undefined : facing(at())), false);
      return;
    }
    return `"${verb}" is not a command. Try "help"`;
  }

  function map(): string {
    const { free } = floor(), area = roomAt(p.position.x, p.position.z)?.area, rooms = ROOMS.filter((r) => r.area === area);
    const x0 = Math.min(...rooms.map((r) => r.minX)) - 1, x1 = Math.max(...rooms.map((r) => r.maxX)) + 1, z0 = Math.min(...rooms.map((r) => r.minZ)) - 1, z1 = Math.max(...rooms.map((r) => r.maxZ)) + 1;
    const marks = new Map<string, string>(), mark = (at: Point, c: string) => marks.set(`${Math.floor(at.x)},${Math.floor(at.z)}`, c);
    for (const d of DOORS) if (isShut(d.id)) mark({ x: (d.box.minX + d.box.maxX) / 2, z: (d.box.minZ + d.box.maxZ) / 2 }, 'D');
    for (const i of found()) mark(ofItem(i).at(), 'i');
    for (const h of hearts()) mark(h.at(), 'H');
    for (const e of foes()) mark(e.position, 'E');
    mark(p.position, '@');
    const rows = [`North is up, one sign is a metre. The first column is x = ${x0}. @ you, E foe, i thing, D shut door, H heart, # wall`];
    for (let z = z0; z < z1; z++) {
      let row = '';
      for (let x = x0; x < x1; x++) row += marks.get(`${x},${z}`) ?? ([[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].some(([a, b]) => free[cellAt(x + a, z + b)]) ? '.' : '#');
      rows.push(`${row} z ${z}`);
    }
    return rows.join('\n');
  }

  function look(): string {
    if (!g.playing) return g.ended ? 'The game is over. "start normal" begins another' : 'No game is under way. "start normal Your Name", "start hardcore Your Name", "continue" or "help"';
    const gun = p.gun, t = goal(), left = onward(wayTo(t))?.left, area = roomAt(p.position.x, p.position.z)?.area;
    const compass = ['north', 'north-west', 'west', 'south-west', 'south', 'south-east', 'east', 'north-east'][(Math.round(p.yaw / (Math.PI / 4)) + 8) % 8];
    const list = (title: string, all: string[]) => (all.length ? `\n${title}: ${all.join('; ')}` : '');
    const seen = items().filter(inSight);
    return `${STAGES[g.save.stage].name}, ${text('timer') || 'untimed'}. Health ${Math.round(f().health)}, stamina ${Math.round(f().stamina)}, bandages ${f().bandages}. In hand: ${p.weapon}${gun ? `, ${gun.loaded} loaded and ${gun.spare} spare` : ''}${p.swing === 'hold' ? ', drawn back' : ''}. Lantern ${p.lit ? 'lit' : 'out'}.`
      + `\nYou are at ${p.position.x.toFixed(1)},${p.position.z.toFixed(1)}, facing ${compass}.`
      + `\nGoal: ${g.goal()}. Next: ${t.name}, ${place(t.at())}${left !== undefined ? `, ${left.toFixed(0)} m on foot` : ''}.`
      + list('Foes', foes().map((e) => `${nameOf(e)} ${place(e.position)}, ${Math.round(e.health)} health${e.kind === 'changed' && g.hearts.beating ? ' (cannot die while a heart beats)' : ''}, ${e.mood === 'fighting' ? e.inFinisherReach ? 'can be finished' : reeling(e) ? `reels ${reeling(e).toFixed(1)} s more` : lands(e) !== undefined ? `strikes in ${lands(e)!.toFixed(2)} s` : 'fighting' : 'has not noticed you'}`))
      + list('Hearts', hearts().map((h) => `${h.name} ${place(h.at())}`))
      + list('Things in sight', seen.map((i) => `${i.id} ${place(ofItem(i).at())}`))
      + list('Shut doors', DOORS.filter((d) => isShut(d.id) && flat(ofDoor(d).at()) < 30 && [d.box.minX - 1, d.box.maxX + 1].some((x) => [d.box.minZ - 1, d.box.maxZ + 1].some((z) => roomAt(x, z)?.area === area))).map((d) => `${d.id} door ${place(ofDoor(d).at())}`));
  }

  const HELP = `Time stands still between commands. Several can be sent at once with ";" between them; when something happens that a player would react to, the rest are dropped and you are told.
start normal|hardcore [name], continue, retry (after dying)
look, map, wait SECONDS, speed TIMES (how fast it is shown; 0 does not wait)
go THING|FOE|DOOR|goal|X,Z [run|sneak]; use THING|DOOR|goal [run|sneak] (goes there, then takes, reads or opens it)
face THING, step left|right|back|ahead [METRES], dash left|right|back|ahead
weapon knife|axe|revolver|shotgun, attack [FOE|heart] [head|legs] (steps closer, then strikes once, or fires once), charge [FOE] (a full axe blow)
parry (waits for the blow that was announced and turns it aside), dodge (jumps clear at the last moment, also of bullets), block SECONDS, shove, finish (somebody who reels and is nearly dead)
reload, bandage (3 s), lantern
Somebody who has not noticed you dies at one stab: weapon knife; go FOE sneak; attack. After a parry there is time for a charge.`;

  let busy: Promise<unknown> = Promise.resolve();
  /** Runs commands and answers with what happened and what can be seen now. */
  function command(script: string): Promise<string> {
    const run = async () => {
      told = []; stopped = false; begun = performance.now(); played = 0;
      write(`> ${script}`);
      for (const line of script.split(/[;\n]/)) {
        const answer = await obey(line).catch((e: Error) => `That failed: ${e.message}`);
        if (answer) { told.push(answer); break; }
        if (stopped) break;
      }
      const answer = [...told, look()].join('\n');
      write(answer);
      return answer;
    };
    const turn = busy.then(run);
    busy = turn;
    return turn;
  }

  // ---- the same words on the page, for those who can only type and read

  const panel = document.createElement('form'), log = document.createElement('pre'), box = document.createElement('input');
  panel.id = 'ai';
  log.setAttribute('role', 'log');
  box.setAttribute('aria-label', 'Command');
  box.placeholder = 'Command, or help';
  box.autocomplete = 'off';
  panel.append(log, box);
  document.body.append(panel);
  function write(what: string): void { log.textContent = `${log.textContent}\n${what}`.slice(-6000).trim(); log.scrollTop = log.scrollHeight; }
  panel.addEventListener('submit', (e) => { e.preventDefault(); const line = box.value; box.value = ''; command(line); });
  write(look());

  Object.assign(window, { nave: { command, look, map, help: HELP, reset, step, replay, worth, names: () => observe().map(([name]) => name), get stage() { return g.save.stage; } } });
}
