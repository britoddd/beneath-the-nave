import * as THREE from 'three';
import { AXE, BLOCK, BOB, FINISHER, JUMP, KNIFE, PLAYER, REVOLVER, RIPOSTE, SENSES, SHOTGUN, SHOVE, SIDESTEP, type MeleeSpec, WEIGHT } from './data.ts';
import { keys, mouse, pressed, released, stick } from './input.ts';
import type { Models } from './rig.ts';
import * as R from './rules.ts';
import { sound } from './sound.ts';
import type { Save } from './temple.ts';
import { ceilingOver, collide, floorUnder, STEP, wallDistance } from './world.ts';

export type Weapon = 'hands' | 'knife' | 'axe' | 'revolver' | 'shotgun';
const WEAPONS: Weapon[] = ['hands', 'knife', 'axe', 'revolver', 'shotgun'];
type Swing = 'idle' | 'hold' | 'windup' | 'recover' | 'finish';

export interface Actions {
  melee(attack: 'knife' | 'axeLight' | 'axeHeavy'): void;
  shoot(weapon: 'revolver' | 'shotgun', spread: number): void;
  shove(): void;
  /** Claims a victim for a finisher, or says there is none. */
  finisher(): boolean;
  finish(weapon: 'knife' | 'axe'): void;
  noise(radius: number): void;
  say(text: string, seconds?: number): void;
}

const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
const DARK = mat(0x2a2c31), SKIN = mat(0x5f4433), SLEEVE = mat(0x1d1a17), GOLD = mat(0xc09028);

function box(parent: THREE.Object3D, material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

const ELBOW = { right: new THREE.Vector3(0.42, -0.62, 0.05), left: new THREE.Vector3(-0.42, -0.66, 0.05) };
const arms: { fist: THREE.Mesh; sleeve: THREE.Mesh; elbow: THREE.Vector3 }[] = [];

function hand(parent: THREE.Object3D, x: number, y: number, z: number, right: boolean): void {
  const fist = box(parent, SKIN, 0.055, 0.075, 0.07, x, y, z);
  for (let i = 0; i < 4; i++) box(fist, SKIN, 0.064, 0.015, 0.03, 0, 0.028 - i * 0.0185, -0.028); // knuckles
  if (right) box(fist, GOLD, 0.068, 0.012, 0.034, 0, 0.0095, -0.028); // the ring matching Ellis's (ST-1)
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.062, 1, 7), SLEEVE);
  arms.push({ fist, sleeve, elbow: right ? ELBOW.right : ELBOW.left });
}

/** Sleeves run from each hand to a fixed elbow, whatever the weapon is doing. */
function placeArms(view: THREE.Object3D): void {
  const wrist = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  view.updateWorldMatrix(true, true);
  for (const { fist, sleeve, elbow } of arms) {
    if (!sleeve.parent) view.add(sleeve);
    sleeve.visible = fist.parent!.visible;
    view.worldToLocal(fist.getWorldPosition(wrist));
    const along = wrist.clone().sub(elbow);
    sleeve.scale.y = along.length();
    sleeve.position.copy(wrist).add(elbow).multiplyScalar(0.5);
    sleeve.quaternion.setFromUnitVectors(up, along.normalize());
  }
}

function hold(model: THREE.Object3D, scale: number, place: (o: THREE.Object3D) => void, right: [number, number, number], left?: [number, number, number]): THREE.Group {
  const g = new THREE.Group();
  model.scale.setScalar(scale);
  place(model);
  g.add(model);
  hand(g, ...right, true);
  if (left) hand(g, ...left, false);
  return g;
}

type Pose = [x: number, y: number, z: number, rx: number, ry: number, rz: number];
const DRAW = AXE.light.windup! - AXE.windup; // how long a plain swing pulls back, before it strikes as fast as a heavy one
type Stance = 'down' | 'idle' | 'block' | 'aim' | 'reload';
const POSES: Record<Weapon, Partial<Record<Stance, Pose>> & { down: Pose; idle: Pose }> = {
  hands: { down: [0, -0.8, 0, 0, 0, 0], idle: [0, 0, 0, 0, 0, 0] },
  knife: {
    down: [0.3, -0.8, -0.3, -0.9, 0, 0],
    idle: [0.23, -0.21, -0.42, 0.45, 0.25, 0.1],
    block: [0.06, -0.12, -0.42, 0.5, 1.25, 0.2],
  },
  axe: {
    down: [0.3, -1, -0.4, -1, 0, 0],
    idle: [0.26, -0.36, -0.55, -0.35, -0.25, -0.3],
    block: [0.16, -0.2, -0.52, -0.15, 0.1, 1.3],
  },
  revolver: {
    down: [0.25, -0.8, -0.3, -0.9, 0, 0],
    idle: [0.21, -0.2, -0.42, 0, 0.04, 0],
    aim: [0, -0.125, -0.36, 0, 0, 0],
    reload: [0.1, -0.2, -0.36, 0.75, 0.5, 0.35],
  },
  shotgun: {
    down: [0.25, -0.9, -0.2, -0.9, 0, 0],
    idle: [0.2, -0.19, -0.34, 0.03, 0.05, 0],
    aim: [0, -0.075, -0.3, 0, 0, 0],
    reload: [0.12, -0.2, -0.32, -0.55, 0.35, 0.25],
  },
};

/** Each blow is one of these at random: drawn back, then landing. They differ only in looks. */
type Move = { hold: Pose; strike: Pose };
const MOVES: Record<'knife' | 'axe', Move[]> = {
  knife: [
    { hold: [0.3, -0.1, -0.3, 0.9, 0.3, 0.2], strike: [0.02, -0.13, -0.68, -0.1, 0.25, 0.7] }, // slash to the left
    { hold: [-0.04, -0.12, -0.36, 0.2, 1.2, 0.6], strike: [0.24, -0.11, -0.62, 0.1, -1.25, -0.6] }, // backhand
    { hold: [0.26, -0.18, -0.2, 0.05, 0.15, 0], strike: [0.05, -0.12, -0.84, 0.1, 0.1, 0.35] }, // thrust
    { hold: [0.16, 0.12, -0.34, 1.2, 0.1, 0.1], strike: [0.05, -0.18, -0.68, -0.75, 0.1, 0.15] }, // downward
  ],
  axe: [
    { hold: [0.3, -0.06, -0.44, 0.95, -0.25, -0.5], strike: [-0.12, -0.42, -0.72, -1.75, 0.25, 0.65] }, // from the right shoulder
    { hold: [-0.22, -0.1, -0.46, 0.85, 0.25, 0.6], strike: [0.26, -0.42, -0.72, -1.7, -0.25, -0.7] }, // from the left
    { hold: [0.08, 0.04, -0.4, 1.15, 0, -0.05], strike: [0.04, -0.46, -0.74, -1.9, 0, 0.04] }, // overhead
    { hold: [0.28, -0.14, -0.5, 0.3, -0.5, -1.05], strike: [-0.22, -0.26, -0.72, -1.2, 0.5, 1.35] }, // level, across
  ],
};

export class Player {
  fighter = R.newFighter();
  guns = { revolver: R.newGun(REVOLVER), shotgun: R.newGun(SHOTGUN) };
  position = new THREE.Vector3(0, 0, 5);
  yaw = 0;
  pitch = 0;
  sensitivity = 1;
  shake = 0;
  bobbing = true; // can be switched off in the menu
  weapon: Weapon = 'hands';
  lit = false;
  lowered = false; // weapon put down while the priest kneels
  taken = new Set<string>(); // everything picked up, weapons included

  swing: Swing = 'idle';
  private timer = 0;
  riposte = 0; // seconds left in which a charge is a quick one, see RIPOSTE
  private chargeTime: number = AXE.chargeTime; // of the swing under way
  private guardQueued = false; // block pressed mid-swing, raised as soon as the swing ends
  private blow: Move = MOVES.axe[0];
  private attack: 'knife' | 'axeLight' | 'axeHeavy' = 'axeLight';
  private dash = new THREE.Vector3();
  private dashTime = 0;
  private dashCooldown = 0;
  private run: 'off' | 'queued' | 'running' = 'off'; // a run is queued until its opening dash can start
  private rise = 0; // vertical speed
  private pace = 1; // what the weight of the weapon leaves of the speed
  private grounded = true;
  private shoveCooldown = 0;
  private switching = 0;
  private reloadHeld = -1;
  private eyeHeight = PLAYER.eyeHeight;
  private stride = 0;
  private bob = 0; // 0 standing still, 1 at a full run
  private heartbeat = 0;
  private kick = 0;
  private flashTime = 0;
  private view: Record<Weapon, THREE.Group>;
  private flash: THREE.Mesh;
  private hands = new THREE.Group();
  private lantern = new THREE.PointLight(0xffb066, 9, 14, 1.7);
  private lanternBody = new THREE.Group();

  constructor(private camera: THREE.PerspectiveCamera, private act: Actions, models: Models) {
    const none = () => {};
    this.view = {
      hands: new THREE.Group(),
      knife: hold(models.knife, 1, none, [0, 0, 0.03]),
      axe: hold(models.axe, 1.12, (o) => { o.position.y = 0.2; }, [0, 0.12, 0], [0, -0.2, 0]),
      revolver: hold(models.revolver, 0.17, (o) => { o.rotation.y = Math.PI / 2; }, [0, -0.03, 0.01]),
      shotgun: hold(models.shotgun, 1, none, [0, -0.05, 0.08], [0, -0.045, -0.25]),
    };
    this.flash = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), new THREE.MeshBasicMaterial({ color: 0xffdf9a, fog: false }));
    camera.rotation.order = 'YXZ';
    this.lantern.castShadow = true;
    this.lantern.shadow.mapSize.set(512, 512);
    this.lantern.shadow.bias = -0.004;
    this.lantern.shadow.camera.near = 0.15;
    box(this.lanternBody, DARK, 0.09, 0.02, 0.09, 0, 0.08, 0);
    box(this.lanternBody, DARK, 0.1, 0.03, 0.1, 0, -0.08, 0);
    this.lanternBody.add(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.13, 6), new THREE.MeshBasicMaterial({ color: 0xffc070, fog: false })));
    hand(this.lanternBody, 0, 0.15, 0.02, false);
    this.hands.add(...Object.values(this.view), this.lanternBody);
    camera.add(this.hands, this.lantern);
    // Whatever is in the hands is drawn nearer than everything else, or it would vanish into a wall close by.
    for (const held of [this.hands, this.flash]) held.traverse((o) => {
      o.onBeforeRender = (renderer) => { renderer.getContext().depthRange(0, 0.05); };
      o.onAfterRender = (renderer) => { renderer.getContext().depthRange(0, 1); };
    });
  }

  load(save: Save, [x, z, yaw]: [x: number, z: number, yaw: number]): void {
    this.fighter = { ...R.newFighter(), health: save.health, bandages: save.bandages };
    this.taken = new Set(save.taken);
    this.position.set(x, 0, z);
    this.eyeHeight = PLAYER.eyeHeight;
    this.pitch = this.shake = this.dashTime = this.dashCooldown = this.shoveCooldown = this.switching = 0;
    this.yaw = yaw;
    this.lowered = false;
    this.run = 'off';
    this.rise = 0;
    this.grounded = true;
    this.riposte = this.timer = this.stride = this.bob = this.kick = this.heartbeat = this.flashTime = 0;
    this.pace = 1;
    this.blow = MOVES.axe[0];
    this.swing = 'idle';
    this.guardQueued = false;
    this.weapon = this.owned.at(-1)!;
    this.lit = this.taken.has('lantern');
    this.reloadHeld = -1;
    this.guns = { revolver: R.newGun(REVOLVER, ...save.revolver), shotgun: R.newGun(SHOTGUN, ...save.shotgun) };
    for (const w of WEAPONS) this.pose(this.view[w], POSES[w].down, 1);
  }

  /** Weapons found so far; bare hands only until the first. */
  get owned(): Weapon[] { const found = WEAPONS.filter((w) => this.taken.has(w)); return found.length ? found : ['hands']; }
  get executing(): boolean { return this.swing === 'finish'; }
  get gun(): R.Gun | undefined { return this.weapon === 'revolver' || this.weapon === 'shotgun' ? this.guns[this.weapon] : undefined; }
  private get melee(): MeleeSpec | undefined { return this.weapon === 'knife' ? KNIFE : this.weapon === 'axe' ? AXE : undefined; }
  private get twoHanded(): boolean { return this.weapon === 'axe' || this.weapon === 'shotgun'; }
  get busy(): boolean { return !!this.gun?.reloading || this.swing === 'recover' || this.fighter.healing > 0; }
  get charging(): boolean { return this.swing === 'hold' && this.timer > AXE.tapTime; }
  get gunReady(): boolean { return !!this.gun && this.gun.loaded > 0 && !this.gun.reloading && this.switching <= 0; }
  get aiming(): boolean { return !!this.gun && mouse.right && !this.gun.reloading && this.switching <= 0 && this.fighter.healing <= 0; }
  get crouched(): boolean { return this.eyeHeight < (PLAYER.eyeHeight + PLAYER.crouchHeight) / 2; }
  get eye(): THREE.Vector3 { return this.position.clone().setY(this.position.y + this.eyeHeight); }

  /** Being hit breaks off a reload or a charged blow. */
  interrupt(): void {
    if (this.gun) this.gun.reloading = false;
    if (this.swing === 'hold') this.swing = 'idle';
  }

  forward(): THREE.Vector3 { return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }

  /** Signed angle between the view direction and a point, for blocking. */
  angleTo(p: THREE.Vector3): number {
    const a = Math.atan2(-(p.x - this.position.x), -(p.z - this.position.z)) - this.yaw;
    return Math.atan2(Math.sin(a), Math.cos(a));
  }

  update(dt: number, time: number): void {
    const f = this.fighter;
    const slow = this.aiming ? 0.45 : 1;
    this.yaw -= mouse.dx * 0.0022 * this.sensitivity * slow;
    this.pitch = THREE.MathUtils.clamp(this.pitch - mouse.dy * 0.0022 * this.sensitivity * slow, -1.45, 1.45);
    const wasHealing = f.healing > 0;
    R.tick(f, dt);
    if (wasHealing && f.healing === 0) { sound.healed(); this.act.say(`${f.bandages} bandage${f.bandages === 1 ? '' : 's'} left`, 1.5); }
    this.dashCooldown -= dt; this.shoveCooldown -= dt; this.switching -= dt; this.flashTime -= dt;

    this.fall(dt);
    if (this.swing === 'finish') this.finishing(dt);
    else {
      this.move(dt);
      this.switchWeapon();
      if (pressed.has('KeyL') && this.taken.has('lantern')) this.lit = !this.lit;
      if (pressed.has('KeyQ')) this.bandage();
      if (f.healing <= 0 && !this.lowered) {
        if (pressed.has('KeyE') && this.melee && this.swing === 'idle' && this.act.finisher()) { this.blow = MOVES[this.weapon as 'knife' | 'axe'][0]; this.swing = 'finish'; this.timer = 0; f.blocking = false; f.invulnerable = FINISHER.time + 0.3; }
        if (pressed.has('KeyF') && this.shoveCooldown <= 0 && this.swing === 'idle' && R.spend(f, SHOVE.cost)) {
          this.shoveCooldown = SHOVE.cooldown;
          if (this.gun) this.gun.reloading = false;
          this.kick = 1;
          this.act.shove();
        }
        if (this.melee) this.useMelee(dt, this.melee); else if (this.gun) this.useGun(this.gun);
      }
      if (this.gun && f.healing <= 0 && this.switching <= 0) this.reload(dt, this.gun); // also while the weapon is down
    }
    if (this.gun && R.tickGun(this.gun, dt)) { sound.round(); this.kick = 0.35; }

    this.show(dt, time);
    if (f.health > 0 && f.health <= 35) {
      this.heartbeat -= dt;
      if (this.heartbeat <= 0) { sound.heart(); this.heartbeat = 0.45 + f.health / 70; }
    }
  }

  private bandage(): void {
    const f = this.fighter;
    if (this.swing !== 'idle') return;
    if (R.startHeal(f)) { if (this.gun) this.gun.reloading = false; sound.bandage(); this.act.say('Bandaging…', 3); }
    else if (f.healing <= 0) this.act.say(f.bandages ? 'You are not hurt' : 'No bandages left', 1.2);
  }

  private move(dt: number): void {
    const f = this.fighter;
    const side = +keys.has('KeyD') - +keys.has('KeyA') + stick.x;
    const ahead = +keys.has('KeyW') - +keys.has('KeyS') + stick.y;
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const want = this.forward().multiplyScalar(ahead).addScaledVector(right, side);
    if (want.lengthSq() > 0) want.normalize();

    this.pace += (WEIGHT[this.weapon] - this.pace) * Math.min(1, dt * 8);
    const crouching = keys.has('ControlLeft') || keys.has('KeyC');
    const free = this.swing === 'idle' && !f.blocking && !this.aiming && !crouching && !this.gun?.reloading && f.healing <= 0;
    const moving = want.lengthSq() > 0;

    // every run opens with a dash: Shift queues it, a direction sets it off, and stopping queues the next
    if (pressed.has('ShiftLeft') || (this.run === 'running' && !moving)) this.run = 'queued';
    if (f.stamina <= 0) this.run = 'off'; // out of breath: press Shift again
    if (this.run === 'queued' && moving && this.grounded && this.dashCooldown <= 0 && this.swing !== 'windup' && R.startSidestep(f)) {
      this.run = 'running';
      this.dash.copy(want);
      this.dashTime = SIDESTEP.duration;
      this.dashCooldown = SIDESTEP.cooldown;
      if (this.swing === 'hold') this.swing = 'idle';
      sound.swing();
    }
    if (!keys.has('ShiftLeft')) this.run = 'off';
    const sprinting = this.run === 'running' && this.dashTime <= 0 && ahead > 0 && free && R.spend(f, PLAYER.sprintCost * dt);

    if (pressed.has('Space') && this.grounded && this.swing !== 'windup' && f.healing <= 0 && R.spend(f, JUMP.cost)) {
      this.rise = JUMP.speed;
      this.grounded = false;
      sound.step();
    }

    let gait = 0;
    if (this.dashTime > 0) {
      const flow = this.run === 'running' && ahead > 0 && free ? PLAYER.sprint * this.pace : 0; // runs on without slowing down
      this.position.addScaledVector(this.dash, Math.max(flow, SIDESTEP.speed * (this.dashTime / SIDESTEP.duration)) * dt);
      this.dashTime -= dt;
    } else {
      const base = crouching ? PLAYER.crouch : sprinting ? PLAYER.sprint : this.aiming || f.blocking || f.healing > 0 ? PLAYER.aim : PLAYER.walk;
      const speed = (this.swing === 'idle' ? base : Math.min(base, PLAYER.walk * 0.75)) * this.pace;
      this.position.addScaledVector(want, speed * dt);
      if (moving && this.grounded) {
        gait = speed / PLAYER.sprint;
        const before = Math.floor(this.stride);
        this.stride += (speed * dt) / 1.5;
        if (Math.floor(this.stride) !== before && !crouching) { sound.step(); this.act.noise(sprinting ? SENSES.sprintNoise : SENSES.walkNoise); }
      }
    }
    this.bob += (gait - this.bob) * Math.min(1, dt * 7);
    collide(this.position, PLAYER.radius);
    this.eyeHeight += ((crouching ? PLAYER.crouchHeight : PLAYER.eyeHeight) - this.eyeHeight) * Math.min(1, dt * 11);
  }

  private fall(dt: number): void {
    const floor = floorUnder(this.position, PLAYER.radius);
    if (this.grounded && Math.abs(floor - this.position.y) <= STEP) { // level ground or one stair; the eyes follow smoothly
      this.eyeHeight += this.position.y - floor;
      this.position.y = floor;
      return;
    }
    this.grounded = false;
    this.position.y += this.rise * dt;
    this.rise -= JUMP.gravity * dt;
    const highest = ceilingOver(this.position, PLAYER.radius) - this.eyeHeight - 0.15;
    if (this.position.y > highest) { this.position.y = highest; this.rise = Math.min(0, this.rise); }
    if (this.rise > 0 || this.position.y > floor) return;
    this.position.y = floor;
    this.grounded = true;
    this.eyeHeight += this.rise * 0.03; // knees bend on landing
    this.rise = 0;
    sound.step();
    this.act.noise(SENSES.walkNoise);
  }

  private switchWeapon(): void {
    const { owned } = this;
    const digit = WEAPONS.find((_, i) => pressed.has(`Digit${i}`)); // the keys start at 1, after bare hands
    const to = digit ?? owned[(owned.indexOf(this.weapon) + mouse.wheel + owned.length * 4) % owned.length];
    if (owned.includes(to)) this.equip(to);
  }

  equip(to: Weapon): void {
    if (to === this.weapon || this.swing !== 'idle' || this.fighter.healing > 0) return;
    if (this.gun) this.gun.reloading = false;
    this.weapon = to;
    this.switching = 0.35;
    this.guardQueued = false;
    this.fighter.blocking = false;
  }

  private get recovery(): number { return this.attack === 'knife' ? KNIFE.light.recover : this.attack === 'axeHeavy' ? AXE.heavy.recover : AXE.light.recover; }

  private useMelee(dt: number, spec: MeleeSpec): void {
    const f = this.fighter;
    this.timer += dt;
    this.riposte -= dt;
    if (this.swing === 'recover' && this.timer >= this.recovery) this.swing = 'idle';
    if (pressed.has('right')) this.guardQueued = true;
    if (this.guardQueued && (this.swing === 'idle' || this.swing === 'hold') && this.switching <= 0) {
      this.guardQueued = false;
      this.swing = 'idle';
      R.startBlock(f);
      return;
    }
    // a quick click keeps the guard up for the whole parry window; an attack ends it early
    if (f.blocking && (mouse.right || (f.blockTime < BLOCK.parryWindow && !pressed.has('left')))) return;
    f.blocking = false;
    if (this.swing === 'idle' && pressed.has('left') && this.switching <= 0) { this.swing = 'hold'; this.timer = 0; this.blow = R.another(MOVES[spec === KNIFE ? 'knife' : 'axe'], this.blow); this.chargeTime = spec.chargeTime * (this.riposte > 0 ? RIPOSTE.charge : 1); }
    if (this.swing === 'hold') {
      const heavy = this.timer >= this.chargeTime && f.stamina > 0;
      if (heavy && this.timer - dt < this.chargeTime) sound.ready();
      if (!mouse.left || this.timer >= spec.maxHold) { // let go early and it is a light blow
        this.attack = spec === KNIFE ? 'knife' : heavy ? 'axeHeavy' : 'axeLight';
        R.spend(f, (heavy ? spec.heavy! : spec.light).cost); // light attacks still work when exhausted
        this.swing = 'windup';
        this.timer = 0;
        if (this.attack !== 'axeLight') sound.swing();
      }
    } else if (this.swing === 'windup' && this.attack === 'axeLight' && this.timer >= DRAW && this.timer - dt < DRAW) sound.swing(); // as it comes forward
    else if (this.swing === 'windup' && this.timer >= (this.attack === 'axeLight' ? spec.light.windup! : spec.windup)) {
      this.swing = 'recover';
      this.timer = 0;
      this.act.melee(this.attack);
    }
  }

  private finishing(dt: number): void {
    const before = this.timer;
    this.timer += dt;
    if (before < FINISHER.time && this.timer >= FINISHER.time) this.act.finish(this.weapon as 'knife' | 'axe');
    if (this.timer > FINISHER.time + 0.3) this.swing = 'idle';
  }

  private useGun(gun: R.Gun): void {
    if (this.switching > 0) return;
    if (pressed.has('left')) {
      const result = R.fire(gun);
      if (result === 'fired') {
        const big = this.weapon === 'shotgun';
        this.act.shoot(this.weapon as 'revolver' | 'shotgun', this.aiming ? gun.spec.aimSpread : gun.spec.hipSpread);
        if (big) sound.boom(); else sound.shot();
        this.flashTime = big ? 0.07 : 0.05;
        this.kick = big ? 1.8 : 1;
        this.shake = Math.max(this.shake, big ? 0.9 : 0.35);
        this.pitch += big ? 0.05 : 0.022;
      } else if (result === 'empty') sound.dry();
    }
  }

  private reload(dt: number, gun: R.Gun): void {
    // a tap reloads, holding checks what is loaded (CR-4)
    if (pressed.has('KeyR')) this.reloadHeld = 0;
    if (this.reloadHeld >= 0) {
      this.reloadHeld += dt;
      if (this.reloadHeld > 0.35) this.act.say(`${gun.loaded} loaded, ${gun.spare} spare`, 0.3);
      if (released.has('KeyR') || !keys.has('KeyR')) {
        if (this.reloadHeld <= 0.35) R.startReload(gun);
        this.reloadHeld = -1;
      }
    }
  }

  private pose(o: THREE.Object3D, [x, y, z, rx, ry, rz]: Pose, k: number): void {
    o.position.lerp(new THREE.Vector3(x, y, z), k);
    o.quaternion.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), k);
  }

  private stance(time: number): [pose: Pose, speed: number] {
    const p = POSES[this.weapon], f = this.fighter;
    if (this.lowered && this.gun?.reloading) return [p.reload!.map((v, i) => (i === 1 ? v - 0.12 : v)) as Pose, 8]; // low, so that the ring stays in sight
    if (f.healing > 0 || this.lowered) return [p.down, this.lowered ? 3 : 9];
    if (this.gun) return [(this.gun.reloading || this.reloadHeld > 0.35 ? p.reload : this.aiming ? p.aim : p.idle)!, 14];
    if (this.swing === 'finish') return this.timer < FINISHER.time * 0.7 ? [this.blow.hold, 14] : [this.blow.strike, 30];
    if (this.swing === 'windup' && this.attack === 'axeLight' && this.timer < DRAW) return [p.idle.map((v, i) => v + (this.blow.hold[i] - v) * 0.75) as Pose, 8]; // pulled back first
    if (this.swing === 'windup' || (this.swing === 'recover' && this.timer < this.recovery - 0.24 + (this.attack === 'knife' ? 0.12 : 0))) return [this.blow.strike, this.attack === 'knife' ? 34 : 24]; // returns just as control does
    if (f.blocking) return [p.block!, 26];
    if (this.swing !== 'hold' || this.weapon === 'knife') return [p.idle, 11];
    // the axe is drawn back over the whole charge, then trembles while it is held ready
    const drawn = Math.min(1, this.timer / this.chargeTime);
    const k = 1 - (1 - drawn) ** 1.7;
    const pose = p.idle.map((v, i) => v + (this.blow.hold[i] - v) * k) as Pose;
    if (drawn === 1) { pose[0] += Math.sin(time * 47) * 0.004; pose[1] += Math.sin(time * 61) * 0.004; }
    return [pose, 20];
  }

  private show(dt: number, time: number): void {
    const ease = (speed: number) => 1 - Math.exp(-speed * dt);
    for (const w of WEAPONS) {
      const v = this.view[w];
      const [pose, speed] = w === this.weapon ? this.stance(time) : [POSES[w].down, 14];
      this.pose(v, pose, ease(speed));
      v.visible = v.position.y > POSES[w].down[1] + 0.06; // fully lowered weapons are not drawn
    }
    this.kick *= Math.exp(-11 * dt);
    this.hands.position.set(Math.sin(this.stride * Math.PI) * 0.016 * this.bob, Math.abs(Math.cos(this.stride * Math.PI)) * -0.016 * this.bob, this.kick * 0.06);
    this.hands.rotation.x = this.gun ? this.kick * 0.09 : 0;
    this.flash.visible = this.flashTime > 0;
    if (this.gun && this.flash.parent !== this.view[this.weapon]) this.view[this.weapon].add(this.flash);
    this.flash.position.set(0, this.weapon === 'shotgun' ? 0.02 : 0.09, this.weapon === 'shotgun' ? -0.75 : -0.36);
    this.flash.scale.setScalar(this.weapon === 'shotgun' ? 1.8 : 1);

    // two-handed weapons leave the lantern on the belt, where it lights less (PL-5)
    const belt = this.twoHanded || !this.lit || this.fighter.healing > 0;
    this.lanternBody.position.lerp(new THREE.Vector3(-0.34, belt ? -0.9 : -0.36, -0.5), ease(10));
    this.lanternBody.visible = this.lanternBody.position.y > -0.85;
    this.lantern.position.set(belt ? -0.25 : -0.3, belt ? -0.5 : 0, belt ? -0.2 : -1);
    // the light is drawn back from a wall close by, and dimmed: inside the wall it would light nothing, just before it it would glare
    const reach = this.lantern.position.length(), way = this.lantern.position.clone().applyEuler(this.camera.rotation).normalize();
    const out = Math.min(1, Math.max(0, wallDistance(new THREE.Ray(this.eye, way)) - 0.3) / reach);
    this.lantern.position.multiplyScalar(out);
    const glow = (belt ? 6.5 : 10.5) * (0.2 + 0.8 * out) * (1 + Math.sin(time * 11) * 0.04 + Math.sin(time * 29) * 0.03);
    this.lantern.intensity = this.flashTime > 0 ? 38 : this.lit ? glow : 0;

    placeArms(this.hands);

    this.shake *= Math.exp(-7 * dt);
    const s = this.shake * 0.05;
    // the view is lowest as each foot lands, and leans from one foot to the other
    const bob = this.bobbing ? this.bob * (this.aiming ? BOB.aiming : 1) : 0, sway = Math.sin(this.stride * Math.PI) * bob;
    this.camera.position.set(this.position.x + Math.cos(this.yaw) * sway * BOB.side, this.position.y + this.eyeHeight - Math.cos(this.stride * Math.PI * 2) * bob * BOB.rise / 2, this.position.z - Math.sin(this.yaw) * sway * BOB.side);
    this.camera.rotation.set(this.pitch + (Math.random() - 0.5) * s, this.yaw + (Math.random() - 0.5) * s, (Math.random() - 0.5) * s - sway * BOB.tilt);
    const fov = this.aiming ? (this.weapon === 'shotgun' ? 60 : 48) : 74;
    this.camera.fov += (fov - this.camera.fov) * ease(13);
    this.camera.updateProjectionMatrix();
  }
}
