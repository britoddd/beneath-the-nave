import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Changed, Priest, spawn } from './brains.ts';
import { AXE, BANDAGE, BLOCK, COLLAPSE, HARDCORE, HEARTS, KNIFE, PELLETS, PICKUPS, REVOLVER, RIPOSTE, SENSES, SHOTGUN, SHOVE, ENEMIES, type Kind } from './data.ts';
import { flatTo, type Aim, type Arena, type Enemy, type Hit } from './enemy.ts';
import { Collapse, Dawn, Hearts, Hold } from './finale.ts';
import { FightLog } from './fightlog.ts';
import { Gore } from './gore.ts';
import { Hotbar } from './hotbar.ts';
import { endFrame, keys, listen, mouse, pressed, release } from './input.ts';
import { roomAt } from './layout.ts';
import { ACTIONS, MOUSE, bound, keyName, keyed, parseKeys, rebind, usual } from './controls.ts';
import { AI, asTime, leaderboard, myName, nameLost, reached, rename, type Row } from './leaderboard.ts';
import { Player } from './player.ts';
import { loadModels } from './rig.ts';
import { Pace, damageFor, receive, type Attack } from './rules.ts';
import { placeListener, sound, startAudio } from './sound.ts';
import { CRYPT, DOORS, ESCAPE, HINTS, ITEMS, LETTER, MISSING, NOTES, SANCTUM, STAGES, newSave, objective, parseSave, type Item, type Save } from './temple.ts';
import { listenTouch, reworded, showTouch, touching } from './touch.ts';
import { buildTemple, collide, isShut, light, setDoor, sees, setTemple, wallDistance } from './world.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** Leaves the page alone when nothing has changed, or the browser would lay it out again at every frame. */
const write = (e: Element, text: string) => { if (e.textContent !== text) e.textContent = text; };
/** Phones shake a little in the hand. */
const buzz = (ms: number) => { if (touching()) navigator.vibrate?.(ms); };
const bareHud = $<HTMLInputElement>('bareHud');
const bobbing = $<HTMLInputElement>('bobbing');
const raw = $<HTMLInputElement>('raw');
const showTimer = $<HTMLInputElement>('showTimer'), showFps = $<HTMLInputElement>('showFps');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false; // see frame()
renderer.toneMapping = THREE.AgXToneMapping; // keeps the lantern from bleaching nearby things, and torchlight from turning all stone orange
renderer.toneMappingExposure = 1;
renderer.domElement.tabIndex = -1;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(74, 1, 0.05, 60);
scene.add(camera);

const PIXEL_HEIGHT = 600; // low internal resolution gives the retro look and saves work (AS-3)
const pace = new Pace(); // phones draw as finely as they can
function resize(): void {
  const k = touching() ? Math.min(devicePixelRatio, pace.height / Math.min(innerWidth, innerHeight)) : Math.min(1, PIXEL_HEIGHT / innerHeight);
  renderer.setSize(Math.round(innerWidth * k), Math.round(innerHeight * k), false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

buildTemple(scene);
const gore = new Gore(scene);
const models = await loadModels().catch((error) => {
  $('menuText').textContent = 'The models could not be loaded. Reload the page to try again.';
  throw error;
});
let enemies: Enemy[] = [];
const hotbar = new Hotbar(renderer, models);
resize();
const fightLog = import.meta.env.DEV ? new FightLog() : undefined;
let playing = false;
let save: Save = newSave();
let running = false; // a game is under way behind the menu
let practice = false; // a game of which nothing is kept, for training
let drawn = true;
let reading = false;
let ended = false;
let pulse = 0; // the torches dip while the thing below answers (ST-3)
let draining = 0;
let reminder = 0; // seconds the objective stays up
let dead = 0;
const collapse = new Collapse(scene);
const hold = new Hold();
const hearts = new Hearts(scene);
let raged = false; // whether the boss was raging when last seen
let toldHearts = false; // told once that blows are wasted while they beat
let toldHold = false; // told once what breaks the hold
const dawn = new Dawn(scene, models, clone);
let freeze = 0; // brief pause on heavy hits (GO-1)
let hurt = 0;
let messageTime = 0;
let markTime = 0;
const MARK = 0.22; // seconds the hit marker stays up
let victim: Enemy | undefined;

const worded = (text: string) => (touching() ? reworded(text) : keyed(text));
function say(text: string, seconds = 2.5): void {
  $('message').textContent = worded(text);
  messageTime = seconds;
}

const streak = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffd9a0, transparent: true, fog: false }));
streak.frustumCulled = false;
streak.material.opacity = 0;
scene.add(streak);
function tracer(from: THREE.Vector3, to: THREE.Vector3): void {
  streak.geometry.setFromPoints([from, to]);
  streak.material.opacity = 0.9;
}

function aimRay(spread = 0): THREE.Ray {
  camera.updateWorldMatrix(true, false);
  const angle = Math.random() * Math.PI * 2, off = Math.sqrt(Math.random()) * spread * 0.5; // even over a disc
  const direction = new THREE.Vector3(Math.cos(angle) * off, Math.sin(angle) * off, -1).normalize().transformDirection(camera.matrixWorld);
  return new THREE.Ray(camera.getWorldPosition(new THREE.Vector3()), direction);
}

function firstHit(ray: THREE.Ray, range: number, reach: number): { enemy: Enemy; aim: Aim } | undefined {
  let best: { enemy: Enemy; aim: Aim } | undefined;
  for (const enemy of enemies) {
    const aim = enemy.aim(ray, range, reach);
    if (aim && (!best || aim.distance < best.aim.distance)) best = { enemy, aim };
  }
  return best;
}

/** Each heart that breaks makes the boss reel, and lets more of every blow through to it. */
function hurtHeart(index: number, damage: number, point: THREE.Vector3, along: THREE.Vector3, shake: number): void {
  const broke = hearts.hurt(index, damage), left = hearts.beating;
  gore.spray(point, along.clone().multiplyScalar(-1), broke ? 130 : 24, broke ? 4.5 : 2.4);
  sound.chop(point);
  freeze = broke ? 0.13 : 0.05;
  player.shake = broke ? 1 : shake;
  if (!broke) return;
  sound.sever(point);
  sound.kindle(point);
  fightLog?.heart(left);
  for (const e of enemies) if (e instanceof Changed && e.alive) { e.stagger(HEARTS.stun, flatTo(player.position, e.position), 1); sound.screech(e.position); }
  say(left > 1 ? 'Two hearts still beat' : left ? 'One heart still beats' : 'The last heart is still. Now it can die', 4);
  showObjective(6);
}

const harm = (damage: number) => save.hardcore ? damage * HARDCORE.harm : damage;
const victimOf = (e: Enemy) => ({ monster: e.spec.monster, buckshot: e.spec.buckshot, headshot: e.spec.headshot, bullet: e.spec.bullet, unaware: e.mood === 'unaware' && e.kind !== 'priest' });

const player = new Player(camera, {
  say,
  noise(radius) { for (const e of enemies) if (e.position.distanceTo(player.position) < radius * (save.hardcore ? HARDCORE.ears : 1) * (save.stage === 0 ? SENSES.firstSteps : 1)) e.hear(player.position, false, enemies); },
  melee(attack) {
    fightLog?.swing(attack);
    const spec = attack === 'knife' ? KNIFE : AXE;
    const blow = attack === 'axeHeavy' ? AXE.heavy : spec.light;
    const ray = aimRay();
    const found = firstHit(ray, spec.range, spec.reach);
    const wall = wallDistance(ray);
    const heart = hearts.aim(ray, spec.range, spec.reach);
    if (heart && heart.distance < wall + 0.3 && !(found && found.aim.distance < heart.distance)) { hurtHeart(heart.index, damageFor(attack, 'body', { monster: true, unaware: false }), heart.point, ray.direction, attack === 'axeHeavy' ? 1 : 0.4); return; }
    if (!found || found.aim.distance > wall + 0.3) {
      if (wall < spec.range * 0.75) { sound.block(); player.shake = 0.4; }
      return;
    }
    const { enemy, aim } = found;
    const damage = damageFor(attack, aim.zone, victimOf(enemy));
    if (damage === Infinity) { enemy.execute(undefined, ray.direction, enemies); sound.stab(aim.point); freeze = 0.06; return; }
    const result = enemy.hit(attack, [{ ...aim, damage }], ray.direction, blow.stagger, aim.distance, enemies);
    if (result === 'glanced') player.shake = 0.4; else if (attack === 'knife') sound.stab(aim.point); else sound.chop(aim.point);
    freeze = result === 'severed' ? 0.13 : attack === 'axeHeavy' ? 0.09 : attack === 'knife' ? 0.02 : 0.04;
    player.shake = attack === 'axeHeavy' ? 1 : attack === 'knife' ? 0.2 : 0.45;
  },
  shoot(weapon, spread) {
    fightLog?.swing(weapon);
    const gun = weapon === 'shotgun' ? SHOTGUN : REVOLVER;
    const pellets = weapon === 'shotgun' ? PELLETS.count : 1;
    const help = weapon === 'revolver' && touching() ? 0.15 : 0; // a thumb is less exact than a mouse: bullets that pass this near still hit
    const struck = new Map<Enemy, { hits: Map<string, Hit>; distance: number }>();
    const forward = aimRay().direction, torn = new Map<number, { damage: number; point: THREE.Vector3 }>();
    for (let i = 0; i < pellets; i++) {
      const ray = aimRay(spread);
      const found = firstHit(ray, gun.range, help), heart = hearts.aim(ray, gun.range, help);
      if (heart && heart.distance < wallDistance(ray) && !(found && found.aim.distance < heart.distance)) {
        torn.set(heart.index, { damage: (torn.get(heart.index)?.damage ?? 0) + damageFor(weapon as Attack, 'body', { monster: true, unaware: false }, heart.distance), point: heart.point });
        continue;
      }
      if (!found || found.aim.distance > wallDistance(ray)) continue;
      const { enemy, aim } = found;
      const s = struck.get(enemy) ?? { hits: new Map<string, Hit>(), distance: aim.distance };
      const damage = damageFor(weapon as Attack, aim.zone, victimOf(enemy), aim.distance);
      if (!damage) continue; // spent before it got there
      const h = s.hits.get(aim.zone);
      if (h) { h.damage += damage; h.pellets!++; } else s.hits.set(aim.zone, { zone: aim.zone, point: aim.point, damage, pellets: 1 });
      s.distance = Math.min(s.distance, aim.distance);
      struck.set(enemy, s);
    }
    for (const [index, { damage, point }] of torn) if (damage) { hurtHeart(index, damage, point, forward, 0); markTime = MARK; $('hit').classList.remove('kill'); }
    let killed = false;
    for (const [enemy, { hits, distance }] of struck) {
      const result = enemy.hit(weapon, [...hits.values()], forward, gun.stagger, distance, enemies);
      if (result !== 'glanced') sound.chop(enemy.position);
      if (result === 'severed') freeze = 0.1;
      killed ||= !enemy.alive;
    }
    if (struck.size) { markTime = killed ? MARK * 2 : MARK; $('hit').classList.toggle('kill', killed); }
    for (const e of enemies) e.hear(player.position, true, enemies); // everyone hears a shot (CR-5)
  },
  shove() {
    sound.swing();
    const near = enemies.filter((e) => e.alive && e.position.distanceTo(player.position) <= SHOVE.range && Math.abs(player.angleTo(e.position)) < 0.9);
    for (const e of near) {
      sound.thud(e.position);
      player.shake = 0.3;
      if (!e.spec.sturdy) e.stagger(SHOVE.stagger, flatTo(player.position, e.position), SHOVE.push);
    }
  },
  finisher() {
    victim = enemies.find((e) => e.inFinisherReach && Math.abs(player.angleTo(e.position)) < 0.8);
    victim?.stagger(3, new THREE.Vector3(0, 0, 1), 0);
    return !!victim;
  },
  finish(weapon) {
    if (!victim?.alive) return;
    fightLog?.swing(`${weapon} finisher`);
    const along = player.forward();
    if (weapon === 'axe') sound.chop(victim.position); else sound.stab(victim.position);
    victim.execute(weapon === 'axe' ? 'head' : undefined, along, enemies);
    freeze = 0.12;
    player.shake = 1;
  },
}, models);

const arena: Arena = {
  get target() { return { position: player.position, eye: player.eye, busy: player.busy, charging: player.charging, alive: player.fighter.health > 0, lit: player.lit, crouched: player.crouched, covers: (at: THREE.Vector3) => player.gunReady && Math.abs(player.angleTo(at)) < 0.15 }; },
  get enemies() { return enemies; },
  tracer,
  strike(from, damage, kind) {
    damage = harm(damage);
    const { health } = player.fighter, { busy } = player;
    const outcome = receive(player.fighter, damage, kind, player.angleTo(from.position));
    fightLog?.struck(from, damage, kind, outcome, health - player.fighter.health, player, busy);
    if (outcome === 'parried') {
      sound.parry();
      buzz(25);
      player.riposte = RIPOSTE.window;
      for (const e of enemies) { // it throws back everyone close by, so that a group can be fought too
        if (e !== from && (!e.alive || e.mood !== 'fighting' || e.position.distanceTo(player.position) > BLOCK.shock || !sees(player.eye, e.eye))) continue;
        e.stagger(e.spec.parryStagger, flatTo(player.position, e.position), e.spec.sturdy ? 1 : 2.2);
      }
      freeze = 0.1;
      player.shake = 0.35;
    } else if (outcome === 'blocked') {
      sound.block();
      buzz(25);
      player.shake = 0.6;
    } else if (outcome === 'hit') {
      sound.hurt();
      hurt = 1;
      buzz(80);
      player.shake = 1.3;
      player.interrupt();
    }
  },
};

// ---- the temple: things to take, doors, stages

const things = new Map<string, { item: Item; mesh: THREE.Object3D }>();
const opened = new Set<string>();

const paper = new THREE.MeshLambertMaterial({ color: 0xb9ab87 });
const lump = (w: number, h: number, d: number, color: number) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), new THREE.MeshLambertMaterial({ color }));
function shapeOf({ kind }: Item): THREE.Object3D {
  const lying = (model: THREE.Object3D, scale: number, turn: (o: THREE.Object3D) => void) => {
    const o = model.clone();
    o.scale.setScalar(scale);
    o.position.set(0, 0.03, 0);
    turn(o);
    return o;
  };
  switch (kind) {
    case 'knife': return lying(models.knife, 1.2, (o) => { o.rotation.z = Math.PI / 2; });
    case 'axe': return lying(models.axe, 1.12, (o) => { o.rotation.set(Math.PI / 2, 0, Math.PI / 2, 'ZXY'); });
    case 'revolver': return lying(models.revolver, 0.17, (o) => { o.rotation.x = Math.PI / 2; });
    case 'shotgun': return lying(models.shotgun, 1, (o) => { o.rotation.z = Math.PI / 2; });
    case 'lantern': return lying(models.lantern, 1, (o) => { o.position.y = 0; });
    case 'rounds': return lump(0.16, 0.08, 0.1, 0x8a6424);
    case 'shells': return lump(0.17, 0.09, 0.12, 0x8c2418);
    case 'bandage': return lump(0.17, 0.1, 0.1, 0xc9c0ac);
    case 'key': return lump(0.05, 0.02, 0.18, 0xb8953f);
    case 'seal': return new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 12).translate(0, 0.03, 0), new THREE.MeshLambertMaterial({ color: 0xa67a2c }));
    case 'note': return new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.28).rotateX(-Math.PI / 2).translate(0, 0.012, 0), paper);
  }
}

// A glow over everything that can be taken, all in one draw. What must not be missed glows most.
const glow = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: halo(), size: 0.5, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
glow.frustumCulled = false;
scene.add(glow);
let glowStale = true;
let beacon = ''; // what a door has just asked for: it can be seen from afar until it is taken
function halo(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!, r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, '#fff'); r.addColorStop(0.15, '#777'); r.addColorStop(0.5, '#222'); r.addColorStop(1, '#000');
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
const VITAL = new Set(DOORS.flatMap((d) => d.needs));
function relight(): void {
  const at: number[] = [], colour: number[] = [];
  for (const { item: { id, kind, at: [x, y, z] } } of things.values()) {
    const vital = VITAL.has(id) || id === beacon, [r, g, b] = vital ? [1, 0.68, 0.28] : kind === 'note' ? [0.3, 0.36, 0.46] : [0.5, 0.42, 0.3];
    if (has(`read:${id}`)) continue;
    const tall = id === beacon ? 40 : vital ? 14 : 1; // close together, they run into one shaft of light
    for (let i = 0; i < tall; i++) { const k = (1 - i / tall) * (i ? 0.22 : 1); at.push(x, y + 0.12 + i * 0.05, z); colour.push(r * k, g * k, b * k); }
  }
  glow.geometry.dispose();
  glow.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  glowStale = false;
}

function place(item: Item): void {
  const mesh = new THREE.Group();
  mesh.add(shapeOf(item));
  mesh.position.set(...item.at);
  mesh.rotation.y = item.turn;
  scene.add(mesh);
  things.set(item.id, { item, mesh });
  glowStale = true;
}
function remove(id: string): void { things.get(id)?.mesh.removeFromParent(); things.delete(id); glowStale = true; }

const has = (id: string) => player.taken.has(id);
const stageArea = (p: THREE.Vector3) => roomAt(p.x, p.z)?.area;

/** How much is still to be found in this part, not counting what there is no room for. */
const unfound = () => ITEMS.filter(({ id, kind, stage }) => stage === save.stage && things.has(id) && !has(`read:${id}`)
  && !(kind === 'bandage' && player.fighter.bandages >= BANDAGE.max) && !(kind === 'rounds' && player.guns.revolver.spare >= REVOLVER.maxSpare) && !(kind === 'shells' && player.guns.shotgun.spare >= SHOTGUN.maxSpare)).length;
let warned = ''; // the door that has already said something is being left behind

const goal = () => (hearts.beating ? `Break the hearts on the pillars. Still beating: ${hearts.beating}` : objective(save.stage, has));
function showObjective(seconds = 9): void { reminder = seconds; }

/** Fills a stage with its enemies. Few of the earlier ones stay, so no more than five are ever active (EN-3). */
function populate(stage: number): void {
  const { foes, relief, area } = STAGES[stage];
  const room = Math.max(0, stage === ESCAPE ? 0 : 5 - foes.length);
  const chasing = enemies.filter((e) => e.alive && e.mood === 'fighting').sort((a, b) => a.position.distanceTo(player.position) - b.position.distanceTo(player.position)).slice(0, room);
  enemies = enemies.filter((e) => {
    const stays = e.alive ? chasing.includes(e) : stageArea(e.position) === 'nave' || stageArea(e.position) === STAGES[stage - 1]?.area || stageArea(e.position) === area;
    if (!stays) e.dispose();
    return stays;
  });
  if (!won()) for (const [kind, x, z, turn] of foes) summon(kind, x, z, turn);
  if (save.health < PICKUPS.relief) place({ id: `relief${stage}`, kind: 'bandage', stage, at: relief, label: 'Take the bandage', count: 1, turn: 0 }); // LV-2
  say(STAGES[stage].name, 4);
  showObjective();
}

function summon(kind: Kind, x: number, z: number, turn: number): Enemy {
  const e = spawn(kind, models, scene, gore, new THREE.Vector3(x, 0, z));
  e.root.rotation.y = turn;
  if (save.hardcore) e.health *= e.thick = kind === 'priest' || kind === 'changed' ? HARDCORE.boss : HARDCORE.thick;
  enemies.push(e);
  return e;
}

const SLOT = `beneath-the-nave${AI ? '-ai' : ''}`;
function readSlot(): Save | undefined { try { return parseSave(localStorage.getItem(SLOT)); } catch { return undefined; } }
function writeSlot(s: Save | undefined): void {
  if (practice) return;
  try { if (s) localStorage.setItem(SLOT, JSON.stringify(s)); else localStorage.removeItem(SLOT); } catch { /* storage is blocked: the game still runs, it just forgets */ }
}

/** The High Priest is dead, and what they left has not been read yet. */
const won = () => save.stage === SANCTUM && has('ellis');

function keep(stage: number): void {
  const { fighter: f, guns: { revolver: r, shotgun: s } } = player;
  save = { stage, health: Math.max(1, Math.round(f.health)), bandages: f.bandages, revolver: [r.loaded, r.spare], shotgun: [s.loaded, s.spare], taken: [...player.taken], open: [...opened], run: save.run, hardcore: save.hardcore };
  writeSlot(save);
}
/** The time and deaths since arriving count too, even for those who leave now. The Cells are not saved, so an older game stays. */
const keepRun = () => { if (running && save.run && save.stage) writeSlot(save); };
/** This stage has been reached, and the one before it ends now: for the leaderboard. */
function record(stage: number): void {
  if (!save.run || practice) return;
  const { at, seconds } = save.run;
  while (at && at.length < stage) at.push(Math.round(seconds));
  reached({ stage, ...save.run, device: AI ? 'AI' : touching() ? 'mobile' : 'PC', hardcore: save.hardcore });
}
/** Arriving at a stage saves the game (LV-1). */
function enter(stage: number): void {
  record(stage);
  keep(stage);
  populate(stage);
}

/** Puts everything back as it was on arrival. */
function load(s: Save): void {
  fightLog?.end('left');
  save = s;
  running = true;
  clock = 0;
  watcher?.dispose();
  watcher = undefined;
  ended = reading = false;
  $('note').hidden = $('dead').hidden = true;
  for (const e of enemies) e.dispose();
  enemies = [];
  gore.clear();
  opened.clear();
  for (const id of s.open) opened.add(id);
  setTemple(opened, s.stage === ESCAPE);
  collapse.reset();
  dawn.reset(s.stage === ESCAPE);
  hearts.reset(false);
  player.load(s, STAGES[s.stage].at);
  for (const id of [...things.keys()]) remove(id);
  for (const item of ITEMS) if (!has(item.id) && (item.id !== 'unsent' || has('ellis'))) place(item);
  if (won()) setDoor('sanctum', false);
  holdStill();
  victim = undefined;
  warned = '';
  beacon = won() ? 'unsent' : '';
  hurt = freeze = markTime = pulse = draining = dead = messageTime = 0;
  populate(s.stage);
  if (s.stage === 0) say('WASD: walk. E: use what you are looking at', 6);
}

type Use = { door?: (typeof DOORS)[number]; item?: Item; label: string };
/** What the player is looking at, within arm's reach. */
function reachable(): Use | undefined {
  const { eye } = player, look = aimRay().direction, flat = player.forward();
  let best: Use | undefined, score = 0.55; // radians off the centre of view
  for (const { item } of things.values()) {
    const to = new THREE.Vector3(...item.at).sub(eye);
    if (Math.hypot(to.x, to.z) > 2 || Math.abs(to.y) > 2.2) continue;
    const off = look.angleTo(to);
    if (off < score) { score = off; best = { item, label: item.label }; }
  }
  if (best) return best;
  for (const door of DOORS) {
    if (!isShut(door.id)) continue;
    const { box: b } = door;
    const to = new THREE.Vector3(THREE.MathUtils.clamp(eye.x, b.minX, b.maxX) - eye.x, 0, THREE.MathUtils.clamp(eye.z, b.minZ, b.maxZ) - eye.z);
    if (to.length() < 1.7 && flat.angleTo(to) < 0.8) return { door, label: door.label };
  }
}

function use({ door, item }: Use): void {
  if (item) return take(item);
  if (!door) return;
  if (save.stage === SANCTUM && door.id === 'sanctum') { say('It will not move. Something is holding it shut'); return; }
  const missing = door.needs.find((id) => !has(id));
  if (missing) { sound.latch(); say(MISSING[missing] ?? door.refusal, 4); beacon = missing; glowStale = true; return; }
  const left = door.stage !== undefined && door.stage > save.stage ? unfound() : 0;
  if (left && warned !== door.id) {
    warned = door.id;
    say(`${left === 1 ? 'Something still lies' : `${left} things still lie`} in ${STAGES[save.stage].name.replace('The', 'the')}. E again: leave ${left === 1 ? 'it' : 'them'}`, 5);
    return;
  }
  open(door.id);
  if (door.id === 'cell') say('It was not locked', 3);
  if (door.stage !== undefined && door.stage > save.stage) enter(door.stage);
}

function open(id: string): void {
  opened.add(id);
  setDoor(id, true);
  sound.door();
}

function take(item: Item): void {
  const { fighter: f, guns } = player;
  if (item.kind === 'note') { read(item.id); return; }
  if (item.kind === 'bandage') {
    if (f.bandages >= BANDAGE.max) { say('You can carry only two bandages'); return; }
    f.bandages++;
  } else if (item.kind === 'rounds' || item.kind === 'shells') {
    const gun = item.kind === 'rounds' ? guns.revolver : guns.shotgun;
    if (gun.spare >= gun.spec.maxSpare) { say('You cannot carry any more of these'); return; }
    gun.spare = Math.min(gun.spec.maxSpare, gun.spare + item.count);
  } else if (item.kind === 'revolver' || item.kind === 'shotgun') guns[item.kind].loaded = item.count;
  player.taken.add(item.id);
  remove(item.id);
  sound.take();
  if (item.kind === 'knife' || item.kind === 'axe' || item.kind === 'revolver' || item.kind === 'shotgun') player.equip(item.kind);
  if (item.kind === 'lantern') player.lit = true;
  const got = item.label.replace(/^Take the /, '');
  if (HINTS[item.id]) say(HINTS[item.id], 7); else say(item.count > 1 ? `${item.count} ${got}` : got[0].toUpperCase() + got.slice(1), 2);
  if (item.kind === 'key' || item.kind === 'seal' || item.id === 'axe' || item.id === 'knife') showObjective(7);
}

/** Notes stop the game while they are read, and stay where they lie. */
function read(id: string): void {
  reading = true;
  player.taken.add(`read:${id}`);
  glowStale = true;
  $('noteTitle').textContent = NOTES[id].title;
  $('noteText').textContent = NOTES[id].text;
  $('note').hidden = false;
  sound.page();
}

function throb(strength: number): void {
  sound.pulse(strength);
  pulse = 1;
  player.shake = Math.max(player.shake, 0.3 + strength * 0.6);
}

// ---- the High Priest and the way out

function bossFight(dt: number): void {
  if (player.fighter.health <= 0) return;
  const boss = save.stage === SANCTUM ? enemies.find((e) => e.kind === 'priest' || e.kind === 'changed') : undefined;
  if (hold.update(dt, boss) && !toldHold) { toldHold = true; say('The High Priest takes the fire. A parry, a heavy blow or buckshot breaks the hold', 5); }
  hearts.update(dt, boss?.kind === 'changed' ? boss.position.clone().setY(1.9) : undefined);
  if (!boss) return;
  if (boss.kind === 'changed' && !boss.alive) { if (!won()) leaveLetter(boss.position); return; }
  if (boss instanceof Changed) {
    if (boss.raging && !raged) {
      fightLog?.rage();
      hearts.sprout();
      sound.kindle(boss.position);
      player.shake = 1;
      say('It grows whole again, and faster. A new heart keeps it alive', 5);
      showObjective(8);
    }
    raged = boss.raging;
    boss.guard = HEARTS.guard[hearts.beating];
    if (boss.guard < 0.5 && !toldHearts && boss.health < boss.spec.health * boss.thick * 0.97) { toldHearts = true; say('It hardly feels that while the hearts beat', 4); }
  }
  const comes = boss.kind === 'changed' || player.position.z < -25.2;
  // a shot from the doorway begins the fight too; never shut with the player outside, who could not get back in
  if (!isShut('sanctum') && player.position.z < -22 && (comes || boss.mood === 'fighting')) { setDoor('sanctum', false); sound.door(); }
  if (!isShut('sanctum')) boss.position.z = Math.min(boss.position.z, -23 - boss.spec.radius); // does not follow anybody out
  if (boss.mood !== 'fighting' && comes) {
    boss.lastKnown.copy(player.position); // always knows where the player is, even behind a pillar
    boss.alarm([boss]);
  }
  player.lowered = boss instanceof Priest && boss.beaten && boss.timer > 1;
  if (boss instanceof Priest && boss.beaten && boss.timer > 4 && messageTime <= 0) say('The ring is the same as yours. Ellis', 3);
  if (boss instanceof Priest && boss.finished) {
    const { position: at, root } = boss;
    gore.spray(at.clone().setY(1.2), new THREE.Vector3(0, 1, 0), 140, 4);
    throb(1);
    sound.sever(at);
    enemies = enemies.filter((e) => e !== boss);
    boss.dispose();
    summon('changed', at.x, at.z, root.rotation.y);
    hearts.reset(true);
    say('Three hearts on the pillars keep it whole. Break them', 6);
    showObjective(12);
  }
}

/** A letter falls beside the body. Until it is read, all is quiet and the door stays shut. */
function leaveLetter(body: THREE.Vector3): void {
  const at = body.clone().addScaledVector(flatTo(body, player.position).normalize(), 1.3).setY(0);
  collide(at, 0.4);
  player.taken.add('ellis');
  beacon = 'unsent';
  place({ ...ITEMS.find((i) => i.id === 'unsent')!, at: [at.x, 0, at.z] });
  keep(SANCTUM);
  say('A letter has fallen beside the body', 5);
  showObjective(12);
}

/** The letter has been read: the door opens and the temple comes down. */
function escape(): void {
  player.fighter.health = Math.max(player.fighter.health, COLLAPSE.health); // or a narrow win would save a run nobody could survive
  opened.add('great');
  setTemple(opened, true, true);
  sound.door();
  collapse.reset();
  dawn.reset(true);
  throb(1.4);
  sound.rumble(1.6);
  enter(ESCAPE);
  say('The seals are breaking. Run', 5);
}

function finish(): void {
  ended = true;
  running = false;
  record(STAGES.length);
  const { run } = save, final = $('final');
  final.hidden = !run; // games begun at a later stage, for testing, are not timed
  if (run) {
    write(final.querySelector('b')!, asTime(Math.round(run.seconds))); // as on the leaderboard
    write(final.querySelector('small')!, `${run.deaths === 1 ? '1 death' : `${run.deaths || 'No'} deaths`}${save.hardcore ? ', hardcore' : ''}`);
  }
  writeSlot(undefined);
  $('end').hidden = false;
  if (document.pointerLockElement) document.exitPointerLock(); else setPlaying(false);
}

function keepApart(): void {
  const living = enemies.filter((e) => e.alive);
  living.forEach((a, i) => {
    for (const b of living.slice(i + 1)) {
      const gap = flatTo(a.position, b.position), over = a.spec.radius + b.spec.radius - gap.length();
      if (over <= 0) continue;
      gap.normalize().multiplyScalar(over / 2);
      b.position.add(gap);
      a.position.sub(gap);
    }
    const gap = flatTo(player.position, a.position), over = a.spec.radius + 0.4 - gap.length();
    if (over > 0 && player.fighter.health > 0) a.position.addScaledVector(gap.normalize(), over);
  });
}

// ---- lessons: the first time it matters, the world holds still until the right button is pressed

type Lesson = { id: string; button: 'left' | 'right'; title: string; text: string };
const LESSONS: Lesson[] = [
  { id: 'stab', button: 'left', title: 'They have not noticed you', text: 'Left mouse: stab. Somebody unaware dies at the first blow.' },
  { id: 'parry', button: 'right', title: 'Block now', text: 'Right mouse, just before a blow lands, turns it aside and leaves them stunned.' },
  { id: 'strike', button: 'left', title: 'They are stunned', text: 'Left mouse: strike before they recover.' },
];
const taught = new Set<string>();
let lesson: Lesson | undefined, lessonTime = 0;

/** Which lesson this very moment is for. The button then does at once what the words say. */
function due(): string | undefined {
  const { fighter: f, swing } = player;
  if (save.stage > CRYPT || f.health <= 0 || swing === 'finish' || f.blocking || (player.weapon !== 'knife' && player.weapon !== 'axe')) return;
  const e = enemies.find((v) => v.alive && v.kind === 'cultist' && v.state === 'windup' && v.timer >= v.spec.windup - BLOCK.parryWindow * 0.6);
  if (e && f.stamina > 0 && f.sinceBlockStart > BLOCK.parryRearm && e.position.distanceTo(player.position) < e.spec.hitRange && Math.abs(player.angleTo(e.position)) < BLOCK.arc / 2 - 0.1) return 'parry';
  if (swing !== 'idle') return;
  const ray = aimRay(), found = firstHit(ray, KNIFE.range - 0.15, 0.1);
  if (!found || found.aim.distance > wallDistance(ray)) return;
  if (found.enemy.mood === 'unaware' && player.weapon === 'knife') return 'stab';
  if (found.enemy.state === 'stagger' && found.enemy.timer > 0.25 && taught.has('parry')) return 'strike';
}

function holdStill(next?: Lesson): void {
  lesson = next;
  lessonTime = 0;
  document.body.classList.toggle('frozen', !!next);
  $('lesson').hidden = !next;
  if (!next) return;
  taught.add(next.id);
  if (next.id === 'parry') player.swing = 'idle'; // whatever swing is under way, the block comes at once
  $('lesson').className = next.button;
  $('lesson').querySelector('b')!.textContent = next.title;
  $('lesson').querySelector('span')!.textContent = worded(next.text);
  sound.heart();
}

let last = performance.now(), shadowAge = 0, frames = 0, frameClock = 0, clock = 0;

function step(real: number): void {
  if (save.run && player.fighter.health > 0) save.run.seconds += real;
  write($('timer'), save.run ? asTime(Math.floor(save.run.seconds)) : '');
  if (lesson) { // a moment to read before a press counts, for those who were already clicking
    if ((lessonTime += real) < 0.35 || !pressed.has(lesson.button)) { endFrame(); return; }
    holdStill();
  }
  const dt = freeze > 0 ? real * 0.06 : real;
  freeze -= real;
  clock += dt;
  if (reading) {
    if (pressed.has('KeyE') || pressed.has('left') || pressed.has('Space')) { reading = false; $('note').hidden = true; if (won() && has('read:unsent')) escape(); }
    endFrame();
    return;
  }
  const alive = player.fighter.health > 0;
  const using = alive && pressed.has('KeyE');
  if (alive) player.update(dt, clock);
  else { camera.position.y = Math.max(player.position.y + 0.3, camera.position.y - real * 2.2); camera.rotation.z = Math.min(1.1, camera.rotation.z + real * 1.6); }
  const before = enemies.some((e) => e.alive);
  for (const e of enemies) e.update(dt, arena);
  keepApart();
  gore.update(dt);
  fightLog?.step(real, enemies.find((e) => e.kind === 'priest' || e.kind === 'changed'), player);
  bossFight(dt);
  if (save.stage === ESCAPE) {
    collapse.update(dt, player.position, () => {
      if (!alive || receive(player.fighter, harm(COLLAPSE.damage), 'bullet', 0) !== 'hit') return;
      sound.hurt();
      hurt = 1;
      player.shake = 1.6;
      player.interrupt();
    });
    const shaking = alive ? dawn.update(dt, player.position) : 0;
    if (shaking === undefined) finish();
    else player.shake = Math.max(player.shake, stageArea(player.position) === 'surface' ? shaking : 0.14);
  }
  if (before && !enemies.some((e) => e.alive) && save.stage !== ESCAPE) { throb(save.stage / 6); draining = 3; } // after each fight (ST-3)
  if (draining > 0) { draining -= dt; gore.drain(Math.exp(-dt * 0.35)); }
  pulse = Math.max(0, pulse - dt * 0.55);
  const dim = 1 - Math.sin(pulse * Math.PI) * 0.65;
  if (drawn) light(dt, clock, player.position, dim);
  const seen = alive && !player.executing ? reachable() : undefined;
  if (using && seen) use(seen);
  if (glowStale) relight();
  glow.material.size = 0.5 + Math.sin(clock * 2.6) * 0.12;
  placeListener(camera);
  streak.material.opacity = Math.max(0, streak.material.opacity - real * 5);

  const finishable = alive && enemies.some((e) => e.inFinisherReach) && (player.weapon === 'axe' || player.weapon === 'knife');
  write($('prompt'), worded(finishable ? 'E: finish' : seen ? `E: ${seen.label}` : ''));
  if (touching()) showTouch(player, finishable || !!seen);
  if (!alive) {
    if (!dead && save.run) { save.run.deaths++; keepRun(); }
    dead += real;
    $('dead').hidden = dead < 1;
    if (dead > 1 && (pressed.has('KeyE') || pressed.has('left'))) { endFrame(); load(save); return; }
  }
  reminder -= real;
  $('objective').hidden = !(reminder > 0 || keys.has('Tab')) || !alive;
  if (!$('objective').hidden) { const n = unfound(); write($('objective'), goal() + (n && save.stage !== ESCAPE ? `. Still to find here: ${n}` : '')); }
  hotbar.show(player);
  hurt = Math.max(0, hurt - real * 1.6);
  const f = player.fighter;
  $('hurt').style.opacity = String(Math.max(hurt, (1 - f.health / 100) * 0.75));
  ($('health').firstElementChild as HTMLElement).style.width = `${f.health}%`;
  ($('stamina').firstElementChild as HTMLElement).style.width = `${f.stamina}%`;
  $('dot').hidden = player.aiming;
  $('hit').style.opacity = String(Math.min(1, Math.max(0, (markTime -= real)) / MARK * 1.6));
  const gun = player.gun, ammo = $('ammo');
  ammo.hidden = !gun || bareHud.checked;
  if (gun) {
    write(ammo.firstElementChild!, String(gun.loaded));
    write(ammo.lastElementChild!, `/ ${gun.spare}`);
    ammo.classList.toggle('empty', gun.loaded === 0);
  }
  if ((messageTime -= real) <= 0) write($('message'), '');
  const id = AI ? undefined : due();
  if (id && !taught.has(id)) holdStill(LESSONS.find((l) => l.id === id));
  endFrame();
}

function frame(now: number): void {
  const real = Math.min((now - last) / 1000, 1 / 20);
  frameClock += now - last;
  if (now - last > 250) mouse.dx = mouse.dy = 0; // the picture stood still: nobody saw where they were turning
  last = now;
  if (playing && touching() && upright.matches) endFrame(); // asks to be turned sideways, see index.html
  else if (playing) { if (!AI) step(real); } else if (!running && !ended) title(real);
  if (++frames === 30) {
    write($('fps'), `${Math.round(30000 / frameClock)} fps`);
    if (touching() && playing && pace.feed(frameClock / 30)) resize(); // before drawing, for it empties the picture
    frames = frameClock = 0;
  }
  // The lantern's shadows take the whole room drawn once for each side of a cube, so phones renew them at every third frame only.
  renderer.shadowMap.needsUpdate = !touching() || ++shadowAge % 3 === 0;
  renderer.render(scene, camera);

}

// ---- menus

const upright = matchMedia('(orientation: portrait) and (max-width: 600px)');
let pending: Save | undefined; // what to load once the mouse has been captured
// ---- the title screen: the nave by torchlight, and somebody in the aisle

const NEARER = [undefined, -9, 0.5, 6, 10, 12.4]; // where they stand, a step nearer each time the torches dip
const DIP = 11, still = matchMedia('(prefers-reduced-motion: reduce)');
let watcher: Enemy | undefined, idle = 0;

function title(dt: number): void {
  if (!watcher) {
    setTemple([], false);
    watcher = spawn('cultist', models, scene, gore, new THREE.Vector3());
    idle = 0;
  }
  clock += dt;
  if (!still.matches) idle += dt;
  const t = idle % DIP, z = NEARER[Math.floor(idle / DIP) % NEARER.length];
  watcher.root.visible = z !== undefined;
  watcher.root.position.set(0.15, 0, z ?? 0);
  camera.position.set(-1.1 + Math.sin(idle * 0.11) * 0.25, 1.5 + Math.sin(idle * 0.17) * 0.05, 16.4);
  camera.rotation.set(0.1, 0.3 + Math.sin(idle * 0.09) * 0.015, 0); // turned aside, so that the aisle stands clear of the words
  const lull = still.matches ? 1 : Math.min(1, Math.abs(t < DIP / 2 ? t : t - DIP) / 1.1); // slow: nothing here flashes
  light(dt, clock, camera.position, 0.06 + 1.7 * lull * lull);
}

function showMenu(): void {
  const slot = readSlot();
  $('menu').hidden = playing || ended;
  $('hud').hidden = !playing;
  $('menu').classList.toggle('paused', running);
  $('menuText').textContent = running ? `${STAGES[save.stage].name}${save.hardcore ? ', hardcore' : ''}. ${goal()}.` : 'Contains graphic violence, gore and flashing lights.';
  $('resume').hidden = !running && !slot;
  $('resume').replaceChildren('Continue');
  if (!running && slot) $('resume').append(Object.assign(document.createElement('small'), { textContent: STAGES[slot.stage].name + (slot.hardcore ? ', hardcore' : '') }));
  $('retry').hidden = $('exit').hidden = !running;
  $('exit').replaceChildren('Main menu', Object.assign(document.createElement('small'), { textContent: slot && slot.stage === save.stage ? 'Saved at the start of this part' : 'This game is not saved yet' }));
  openPanel();
  if (!$('menu').hidden) choices()[0].focus();
}

const choices = () => [...document.querySelectorAll<HTMLButtonElement>('#menu nav button:not([hidden])')];
function openPanel(id?: string): void {
  splits.hidden = true;
  nameBox.value = myName(); // not one that was refused
  nameBox.setCustomValidity('');
  for (const b of document.querySelectorAll<HTMLElement>('[data-panel]')) {
    const open = b.dataset.panel === id;
    $(b.dataset.panel!).hidden = !open;
    b.setAttribute('aria-expanded', String(open));
  }
}

function setPlaying(on: boolean): void {
  resize(); // whatever started the game decides how finely it is drawn
  playing = on;
  frames = frameClock = 0;
  if (on && pending) { load(pending); pending = undefined; }
  if (on) $('letter').hidden = true; else { release(); keepRun(); }
  showMenu();
}

function play(from?: Save): void {
  pending = from;
  startAudio();
  practice = false;
  if (AI) { setPlaying(true); return; }
  if (touching()) {
    setPlaying(true);
    // iPhones have neither of these, and then the page simply stays as it is
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => (screen.orientation as ScreenOrientation & { lock?(to: string): Promise<void> }).lock?.('landscape')).catch(() => {});
    return;
  }
  const canvas = renderer.domElement, refused = () => { $('letter').hidden = true; $('menuText').textContent = 'The browser refused to capture the mouse. Wait a second, then try again.'; };
  // straight from the mouse, where the system can: the pointer then never has to be put back in the middle (see flung)
  canvas.requestPointerLock({ unadjustedMovement: raw.checked })?.catch?.((e: Error) => { if (e.name === 'NotSupportedError') canvas.requestPointerLock()?.catch?.(refused); else refused(); });
}

listen(() => playing && !AI, () => player.sensitivity);
listenTouch(() => playing && !AI, () => reading || dead > 1, () => setPlaying(false));
resize();
if ('requestFullscreen' in document.documentElement) for (const e of document.querySelectorAll('.iphone')) e.remove();
for (const p of document.querySelectorAll('[data-worded]')) p.after(Object.assign(document.createElement(p.tagName), { className: 'thumbs', textContent: reworded(p.textContent!) }));

const splits = $('splits');
for (const [on, what] of [[document, 'pointerdown'], [$('rows').closest('.rows')!, 'scroll']] as const) on.addEventListener(what, () => { splits.hidden = true; });
/** A run's time. Pointing at it, tapping it or reaching it by keyboard shows each section's own time, and the day. */
function timed(r: Row): HTMLElement {
  const b = Object.assign(document.createElement('button'), { textContent: asTime(r.seconds) });
  b.setAttribute('aria-describedby', 'splits');
  const line = (tag: string, textContent: string) => Object.assign(document.createElement(tag), { textContent });
  const show = () => {
    splits.replaceChildren(...(r.at?.flatMap((t, i) => [line('dt', STAGES[i].name), line('dd', asTime(t - (r.at![i - 1] ?? 0)))]) ?? [line('p', 'This run is from before section times were kept')]));
    if (r.when) splits.append(line('p', `Recorded ${new Date(r.when).toLocaleDateString('en-GB', { dateStyle: 'long' })}`));
    splits.hidden = false;
    const { left, top, height } = b.getBoundingClientRect(), { offsetWidth: w, offsetHeight: h } = splits;
    splits.style.left = `${Math.max(8, left - w - 12)}px`;
    splits.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, top + height / 2 - h / 2))}px`;
  };
  for (const what of ['pointerenter', 'focus', 'click']) b.addEventListener(what, show);
  b.addEventListener('blur', () => { splits.hidden = true; });
  b.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') splits.hidden = true; }); // a finger leaves as soon as it is lifted
  return b;
}

/** A player's name, and under it what their run was played on. */
function noted(r: Row): Node {
  const cell = document.createDocumentFragment(), note = [r.device === 'mobile' ? 'Mobile' : r.device === 'PC' && 'PC', r.hardcore && 'Hardcore'].filter(Boolean).join(', ');
  cell.append(r.name);
  if (note) cell.append(Object.assign(document.createElement('small'), { textContent: note, className: r.hardcore ? 'hard' : '' }));
  return cell;
}

let runs: Row[] = [], programs = AI; // which of the two leaderboards is open
function drawBoard(): void {
  const rows = runs.filter((r) => (r.device === 'AI') === programs);
  splits.hidden = true;
  for (const b of document.querySelectorAll<HTMLElement>('#board [data-ai]')) b.setAttribute('aria-pressed', String((b.dataset.ai === 'true') === programs));
  $('rows').replaceChildren(...rows.map((r) => {
    const row = document.createElement('tr');
    row.className = r.you ? 'you' : '';
    row.append(...[r.rank, noted(r), STAGES[r.stage]?.name ?? 'Escaped', r.stage ? timed(r) : '', r.stage ? r.deaths : ''].map((v) => { const cell = document.createElement('td'); cell.append(v instanceof Node ? v : String(v)); return cell; }));
    return row;
  }));
  $('boardText').textContent = nameLost() ? 'Somebody else has your name. Choose another in Settings, and your best run appears here.' : rows.length ? '' : programs ? 'No AI has gone in yet' : 'Nobody has gone in yet';
  $('rows').querySelector('.you')?.scrollIntoView({ block: 'nearest' });
}
for (const b of document.querySelectorAll<HTMLElement>('#board [data-ai]')) b.addEventListener('click', () => { programs = b.dataset.ai === 'true'; drawBoard(); });

/** Everybody's furthest run, the best first. */
async function showBoard(): Promise<void> {
  drawBoard();
  if (!runs.length) $('boardText').textContent = 'Loading…';
  try {
    runs = await leaderboard();
    drawBoard();
  } catch { $('boardText').textContent = 'The leaderboard cannot be reached. Your best run is kept, and sent next time.'; }
}

/** Nobody goes in without a name. */
let entering = () => {};
function named(go: () => void): void {
  if (myName()) { go(); return; }
  entering = go;
  $('lostName').hidden = !nameLost();
  $('who').hidden = false;
  $('firstName').focus({ preventScroll: true });
}
const nameBox = $<HTMLInputElement>('name');
/** Takes the name in a box, unless somebody has it already. */
async function takeName(box: HTMLInputElement): Promise<boolean> {
  const name = box.value.trim(), free = await rename(name);
  if (!free && box.value.trim() === name) { box.setCustomValidity('Somebody already has this name. Choose another.'); box.reportValidity(); }
  if (free) nameBox.value = myName();
  return free;
}
for (const box of [nameBox, $<HTMLInputElement>('firstName')]) box.addEventListener('input', () => box.setCustomValidity(''));
let asking = false;
$('who').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (asking) return;
  asking = true;
  const free = await takeName($('firstName'));
  asking = false;
  if (!free || $('who').hidden) return; // gone back meanwhile
  $('who').hidden = true;
  entering();
});
$('nameless').addEventListener('click', () => { $('who').hidden = true; });
nameBox.value = myName();
nameBox.addEventListener('change', () => { if (nameBox.reportValidity()) takeName(nameBox); else { nameBox.value = myName(); nameBox.setCustomValidity(''); } });
leaderboard().then(() => { if (nameLost()) nameBox.value = ''; }, () => {}); // sends whatever could not be sent last time

for (const b of document.querySelectorAll<HTMLButtonElement>('#menu nav button')) {
  b.addEventListener('pointerenter', () => { if (document.activeElement !== nameBox) b.focus(); });
  if (b.dataset.panel) b.addEventListener('click', () => { openPanel(b.getAttribute('aria-expanded') === 'true' ? undefined : b.dataset.panel); if (!$('board').hidden) showBoard(); });
}
const wiki = $<HTMLDialogElement>('wiki');
$('wikiOpen').addEventListener('click', async () => {
  openPanel();
  wiki.showModal();
  if (wiki.querySelector('article')) return;
  await (await import('./wiki.ts')).fill(wiki); // only for those who read it
  const turnTo = (page: string) => {
    for (const a of wiki.querySelectorAll('article')) a.hidden = a.dataset.page !== page;
    for (const b of wiki.querySelectorAll<HTMLElement>('[data-to]')) b.setAttribute('aria-pressed', String(b.dataset.to === page));
    $('wikiEnding').closest('label')!.hidden = page !== 'Enemies.md';
    wiki.scrollTop = 0;
  };
  for (const b of wiki.querySelectorAll<HTMLElement>('[data-to]')) b.addEventListener('click', () => turnTo(b.dataset.to!));
  $('wikiEnding').addEventListener('change', (e) => { wiki.classList.toggle('told', (e.target as HTMLInputElement).checked); });
  wiki.addEventListener('click', (e) => { // links within a page, without a new address for each
    const to = (e.target as Element).closest('a')?.getAttribute('href');
    if (to?.startsWith('#')) { e.preventDefault(); $(to.slice(1)).scrollIntoView(); }
  });
  turnTo('Enemies.md');
});
$('menu').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { document.querySelector<HTMLElement>('[aria-expanded=true]')?.focus(); openPanel(); }
  const all = choices(), at = all.indexOf(document.activeElement as HTMLButtonElement), way = +(e.key === 'ArrowDown') - +(e.key === 'ArrowUp');
  if (way && at >= 0) { e.preventDefault(); all[(at + way + all.length) % all.length].focus(); }
});
$('letterText').textContent = LETTER;
$('resume').addEventListener('click', () => named(() => play(running ? undefined : readSlot())));
$('retry').addEventListener('click', () => play(save));
/** Normal or hardcore: asked before each new game, and kept until it ends. */
let hard = false, onward = () => {};
function choose(go: () => void): void { named(() => { onward = go; $('mode').hidden = false; $('normal').focus({ preventScroll: true }); }); }
for (const id of ['normal', 'hardcore']) $(id).addEventListener('click', () => { hard = id === 'hardcore'; $('mode').hidden = true; onward(); });
$('neither').addEventListener('click', () => { $('mode').hidden = true; });
$('new').addEventListener('click', () => choose(() => { $('letter').hidden = false; $('begin').focus({ preventScroll: true }); }));
$('begin').addEventListener('click', () => { taught.clear(); play(newSave(0, hard)); });
$('back').addEventListener('click', () => { $('letter').hidden = true; });
/** Back to the title. The game was saved on arrival at this stage, so everything can be put away as for a new one. */
function leave(): void {
  keepRun();
  load(newSave());
  running = false;
  player.update(1, 0); // time enough to lower what was in hand
  $('hurt').style.opacity = '0';
  showMenu();
}
$('exit').addEventListener('click', leave);
$('again').addEventListener('click', () => { $('end').hidden = true; leave(); });
document.addEventListener('pointerlockchange', () => {
  setPlaying(document.pointerLockElement === renderer.domElement);
  // Only in full screen may a page keep Ctrl+W, crouching forward, from closing the tab. Browsers without this ask first (input.ts).
  const { keyboard } = navigator as Navigator & { keyboard?: { lock(keys: string[]): Promise<void> } };
  if (playing && keyboard && !document.fullscreenElement) document.documentElement.requestFullscreen().then(() => keyboard.lock([...bound.values()].filter((key) => !MOUSE.includes(key)))).catch(() => {});
});
document.addEventListener('visibilitychange', () => { if (document.hidden && playing) if (touching()) setPlaying(false); else document.exitPointerLock(); });
document.addEventListener('fullscreenchange', () => { if (touching() && playing && !document.fullscreenElement) setPlaying(false); });
const sens = $<HTMLInputElement>('sens');
try { sens.value = localStorage.getItem(`${SLOT}-sens`) ?? sens.value; } catch { /* as for the save */ }
player.sensitivity = +sens.value;
sens.addEventListener('input', () => { player.sensitivity = +sens.value; try { localStorage.setItem(`${SLOT}-sens`, sens.value); } catch { /* as for the save */ } });
$<HTMLInputElement>('gore').addEventListener('change', (e) => { gore.reduced = (e.target as HTMLInputElement).checked; });
bareHud.addEventListener('change', () => { $('bars').hidden = bareHud.checked; $('hotbar').hidden = bareHud.checked && !touching(); if (bareHud.checked) $('ammo').hidden = true; });
const applyBoxes = () => { player.bobbing = bobbing.checked; $('timer').hidden = !showTimer.checked; $('fps').hidden = !showFps.checked; };
for (const box of [bobbing, raw, showTimer, showFps]) { // remembered between visits
  try { box.checked = (localStorage.getItem(`${SLOT}-${box.id}`) ?? (box.checked ? 'on' : 'off')) === 'on'; } catch { /* as for the save */ }
  box.addEventListener('change', () => { applyBoxes(); try { localStorage.setItem(`${SLOT}-${box.id}`, box.checked ? 'on' : 'off'); } catch { /* as for the save */ } });
}
applyBoxes();
$('defaults').addEventListener('click', () => { // as they stand in index.html; the name is no setting to lose
  for (const box of document.querySelectorAll<HTMLInputElement>('#settings input:not(#name)')) {
    box.value = box.defaultValue;
    box.checked = box.defaultChecked;
    box.dispatchEvent(new Event(box.type === 'range' ? 'input' : 'change'));
  }
});

// ---- the player's own keys

const binders = [...document.querySelectorAll<HTMLButtonElement>('[data-bind]')], fixed = [...document.querySelectorAll<HTMLElement>('[data-worded]')].map((o) => [o, o.textContent!] as const);
let waiting: HTMLButtonElement | undefined; // for the key that is to be pressed now
function showKeys(): void {
  for (const b of binders) {
    const action = b.dataset.bind!, key = keyName(bound.get(action)!);
    b.textContent = b === waiting ? 'Press a key' : key;
    b.setAttribute('aria-label', `${ACTIONS[action]}: ${b === waiting ? 'press a key' : key}`);
    b.classList.toggle('waiting', b === waiting);
  }
  for (const [o, text] of fixed) o.textContent = keyed(text);
  hotbar.name();
}
function setKeys(all: Map<string, string>): void {
  for (const [action, key] of all) bound.set(action, key);
  try { localStorage.setItem(`${SLOT}-keys`, JSON.stringify(Object.fromEntries([...bound].filter(([action, key]) => key !== action)))); } catch { /* as for the save */ }
  waiting = undefined;
  showKeys();
}
function moveTo(key: string): void {
  const action = waiting!.dataset.bind!, old = bound.get(action)!, moved = rebind(action, key);
  setKeys(bound);
  $('keysText').textContent = moved ? `${ACTIONS[moved]} had ${keyName(key)}, and is now on ${keyName(old)}` : `${ACTIONS[action]} is now on ${keyName(key)}`;
}
for (const b of binders) b.addEventListener('click', () => { waiting = b; showKeys(); $('keysText').textContent = 'Press a key, or click it with a mouse button. Esc cancels'; });
addEventListener('keydown', (e) => {
  if (!waiting || e.repeat || !e.code || e.code.startsWith('Meta')) return; // Meta belongs to the system
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.code !== 'Escape') return moveTo(e.code);
  waiting = undefined;
  showKeys();
  $('keysText').textContent = 'Click a key to change it';
}, true);
let swallow = false; // the click that follows, or it would ask again
addEventListener('mousedown', (e) => {
  swallow = false;
  if (!waiting) return;
  if (e.target === waiting && MOUSE[e.button]) { e.preventDefault(); swallow = true; moveTo(MOUSE[e.button]); } else { waiting = undefined; showKeys(); $('keysText').textContent = 'Click a key to change it'; }
}, true);
addEventListener('mouseup', (e) => { if (swallow) e.preventDefault(); }, true); // the side buttons would leave the page
addEventListener('click', (e) => { if (swallow && e.detail) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
$('usualKeys').addEventListener('click', () => { setKeys(usual()); $('keysText').textContent = 'Every key is back where it was'; });
try { setKeys(parseKeys(localStorage.getItem(`${SLOT}-keys`))); } catch { showKeys(); }

const picker = $<HTMLSelectElement>('stage');
picker.append(...STAGES.map(({ name }, i) => new Option(name, String(i))));
$('go').addEventListener('click', () => choose(() => { taught.clear(); play(newSave(+picker.value, hard)); }));

player.load(save, STAGES[0].at);
player.update(0, 0); // puts the empty hands out of the picture
title(1);
// Everything that will ever be drawn is prepared now, or the game would stand still at the first enemy, the first blood and each heart.
const cast = (Object.keys(ENEMIES) as Kind[]).map((kind) => spawn(kind, models, scene, gore, new THREE.Vector3()));
await renderer.compileAsync(scene, camera).catch(() => {}); // then each is prepared as it appears
for (const e of cast) e.dispose();
for (const id of ['resume', 'new', 'go']) $<HTMLButtonElement>(id).disabled = false;
showMenu();
renderer.setAnimationLoop(frame);

const inside = {
  player, gore, scene, camera, renderer, step, setPlaying, arena, THREE, use, reachable, things, has, hearts, taught, goal, play, rename,
  load: (i: number, hard?: boolean) => load(newSave(i, hard)), open: (id: string) => opened.has(id), slot: readSlot,
  /** A game of which nothing is kept. */
  practise(stage: number, hard: boolean) { practice = true; pending = undefined; $('end').hidden = true; load(newSave(stage, hard)); setPlaying(true); },
  begin: (hard: boolean) => play(newSave(0, hard)),
  get save() { return save; }, get reading() { return reading; }, get lesson() { return lesson; }, get ended() { return ended; }, get enemies() { return enemies; }, get playing() { return playing; },
  set drawn(on: boolean) { drawn = on; renderer.setAnimationLoop(on ? frame : null); },
};
export type Inside = typeof inside;
if (import.meta.env.DEV) Object.assign(window, { game: inside }); // lets automated checks drive the game without capturing the mouse
if (AI) (await import('./ai.ts')).connect(inside);
