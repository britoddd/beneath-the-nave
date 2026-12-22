// What every enemy shares: body, wounds, senses and movement. How each one fights is in brains.ts.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ENEMIES, FINISHER, MORALE, SENSES, SQUAD, type EnemySpec, type Kind } from './data.ts';
import { sever } from './dismember.ts';
import type { Gore } from './gore.ts';
import { nextStep } from './nav.ts';
import { RIG, type Clip, type Models } from './rig.ts';
import { canFinish, interrupts, maims, type Attack, type Limb, type Zone } from './rules.ts';
import { sound } from './sound.ts';
import { collide, sees } from './world.ts';

export interface Target { position: THREE.Vector3; eye: THREE.Vector3; busy: boolean; charging: boolean; alive: boolean; lit: boolean; crouched: boolean; covers(at: THREE.Vector3): boolean }
export interface Arena {
  target: Target;
  enemies: Enemy[];
  strike(from: Enemy, damage: number, kind: 'melee' | 'bullet'): void;
  tracer(from: THREE.Vector3, to: THREE.Vector3): void;
}
export interface Aim { zone: Zone; point: THREE.Vector3; distance: number }
export interface Hit { zone: Zone; damage: number; point: THREE.Vector3; pellets?: number }

export const between = (a: number, b: number) => a + Math.random() * (b - a);
export const flatTo = (from: THREE.Vector3, to: THREE.Vector3) => to.clone().sub(from).setY(0);
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export abstract class Enemy {
  readonly root = new THREE.Group();
  readonly spec: EnemySpec;
  thick = 1; // see HARDCORE
  health: number;
  state = 'idle';
  mood: 'unaware' | 'searching' | 'fighting' = 'unaware';
  /** States in which this enemy holds one of the squad's attack turns. */
  protected abstract readonly attacking: string[];
  readonly ranged: boolean = false;
  timer = 0;
  wait = 0;
  lost = new Set<Zone>();
  private cuts = new Map<Zone, () => void>(); // each puts the limb back
  protected distance = 0;
  protected toTarget = new THREE.Vector3(0, 0, 1);
  protected canSee = false;
  lastKnown = new THREE.Vector3();
  protected body: THREE.Object3D;
  private bones = new Map<string, THREE.Object3D>();
  private mixer: THREE.AnimationMixer;
  private current?: THREE.AnimationAction;
  private push = new THREE.Vector3();
  private step = new THREE.Vector3();
  private stepAge = Infinity;
  private meshes: THREE.Mesh[] = [];
  private stride = 0;
  private noticed = 0;
  private unseen = 0;
  private searched = 0;
  private bleeding: { from: THREE.Object3D; time: number; next: number }[] = [];
  private weapon?: THREE.Object3D;
  private bent: [bone: THREE.Object3D, before: THREE.Quaternion][] = [];

  constructor(readonly kind: Kind, private models: Models, protected scene: THREE.Scene, protected gore: Gore, at: THREE.Vector3) {
    this.spec = ENEMIES[kind];
    this.health = this.spec.health;
    this.body = clone(models.bodies[kind]);
    this.body.traverse((o) => {
      this.bones.set(o.name, o);
      if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = true; this.meshes.push(o); }
    });
    this.root.add(this.body);
    this.root.updateMatrixWorld(true);
    for (const o of this.meshes) { // drawn only where it can be seen; the ball is wide enough for any pose, lying down too
      const ball = new THREE.Sphere(new THREE.Vector3(0, this.body.scale.y, 0), 2.2 * this.body.scale.y).applyMatrix4(o.matrixWorld.clone().invert());
      if (o instanceof THREE.SkinnedMesh) o.boundingSphere = ball; else o.frustumCulled = false;
    }
    this.weapon = this.spec.monster ? undefined : this.bone(RIG.weapon);
    this.mixer = new THREE.AnimationMixer(this.body);
    this.root.position.copy(at);
    scene.add(this.root);
    this.play('idle');
    this.mixer.update(Math.random() * 2);
  }

  get alive(): boolean { return this.state !== 'dead'; }
  get position(): THREE.Vector3 { return this.root.position; }
  get isAttacking(): boolean { return this.alive && this.attacking.includes(this.state); }
  get finishable(): boolean { return canFinish(this.health, this.spec.health * this.thick, this.state === 'stagger', this.spec.monster); }
  get eye(): THREE.Vector3 { return this.position.clone().setY(1.6); }
  get facing(): THREE.Vector3 { return new THREE.Vector3(Math.sin(this.root.rotation.y), 0, Math.cos(this.root.rotation.y)); }

  dispose(): void {
    this.scene.remove(this.root);
    this.mixer.stopAllAction();
    this.body.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose();
      if (o instanceof THREE.Mesh) o.geometry.dispose(); // shared shapes are simply uploaded again
    });
  }

  protected bone(name: string): THREE.Object3D {
    const b = this.bones.get(name);
    if (!b) throw new Error(`Model has no bone called ${name}`);
    return b;
  }

  protected play(clip: Clip, { once = false, seconds = 0, fade = 0.14, speed = 1 } = {}): void {
    const action = this.mixer.clipAction(this.models.clips[clip]);
    if (this.current === action && !once) { action.timeScale = speed; return; }
    action.reset();
    action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    action.clampWhenFinished = once;
    action.timeScale = seconds ? this.models.clips[clip].duration / seconds : speed;
    action.enabled = true;
    if (this.current && this.current !== action) { this.current.fadeOut(fade); action.fadeIn(fade); }
    action.play();
    this.current = action;
  }

  /** Plays a blow so that it lands when the warning time is over. */
  protected playBlow(clip: Clip, windup: number): void {
    this.play(clip, { once: true, fade: 0.08, seconds: windup / (RIG.contact[clip] ?? 0.4) });
  }

  enter(state: string, wait = 0): void { this.state = state; this.timer = 0; this.wait = wait; }

  protected impulse(direction: THREE.Vector3, speed: number): void { this.push.addScaledVector(direction, speed); }

  // ---- each frame

  update(dt: number, arena: Arena): void {
    this.timer += dt;
    const lit = this.position.distanceTo(arena.target.position) < 18; // farther than that the lantern does not reach
    for (const o of this.meshes) o.castShadow = lit;
    this.stepAge += dt;
    this.position.addScaledVector(this.push, dt);
    this.push.multiplyScalar(Math.exp(-6 * dt));
    if (this.alive) {
      this.sense(dt, arena);
      if (this.state === 'stagger') { if (this.timer > this.wait) this.enter('approach'); }
      else if (!arena.target.alive) { this.play('idle'); }
      else if (this.mood === 'fighting') this.fight(dt, arena);
      else if (this.mood === 'searching') this.look(dt);
      else this.play('idle');
    }
    collide(this.position, this.spec.radius);
    for (const [b, q] of this.bent) b.quaternion.copy(q); // the mixer skips bones whose animation stands still
    this.bent.length = 0;
    this.mixer.update(dt);
    this.pose(dt);
    this.bleed(dt);
  }

  protected abstract fight(dt: number, arena: Arena): void;
  /** Adjusts bones after the animation has been applied. */
  protected pose(_dt: number): void { this.steady(); }

  /** Two-handed weapons: swings the left arm so its hand meets the weapon. */
  private steady(): void {
    if (!this.weapon || !RIG.secondGrip[this.kind] || !this.alive || this.lost.has('armL')) return;
    const upper = this.bone('UpperArmL'), wrist = this.bone('WristL');
    this.bent.unshift([upper, upper.quaternion.clone()]);
    this.root.updateMatrixWorld(true);
    const shoulder = upper.getWorldPosition(new THREE.Vector3());
    const now = wrist.getWorldPosition(new THREE.Vector3()).sub(shoulder).normalize();
    const want = this.weapon.localToWorld(new THREE.Vector3(...RIG.secondGrip[this.kind]!)).sub(shoulder).normalize();
    const parent = upper.parent!.getWorldQuaternion(new THREE.Quaternion());
    const turn = new THREE.Quaternion().setFromUnitVectors(now, want);
    upper.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
  }

  protected bend(name: string, axis: THREE.Vector3, angle: number): void {
    const b = this.bone(name);
    this.bent.unshift([b, b.quaternion.clone()]); // newest first, so the original is restored last
    b.rotateOnAxis(axis, angle);
  }

  private sense(dt: number, { target, enemies }: Arena): void {
    const to = flatTo(this.position, target.position);
    this.distance = to.length();
    if (this.distance > 1e-3) this.toTarget.copy(to).normalize();
    if (!target.alive) { this.canSee = false; return; }
    const fighting = this.mood === 'fighting';
    const range = (target.lit || fighting ? SENSES.sight : SENSES.dark) * (target.crouched && !fighting ? SENSES.crouched : 1);
    const inView = fighting || this.distance < 1 || this.facing.angleTo(this.toTarget) < SENSES.cone / 2;
    this.canSee = inView && this.distance < (fighting ? 60 : range) && sees(this.eye, target.eye);
    if (this.canSee) {
      this.lastKnown.copy(target.position);
      this.unseen = 0;
      if (fighting) return;
      this.noticed += dt * (this.distance < 4 ? 2 : 1);
      if (this.noticed >= SENSES.notice) this.alarm(enemies);
      return;
    }
    this.noticed = Math.max(0, this.noticed - dt);
    if (!fighting) return;
    this.unseen += dt;
    if (this.unseen < 1.5) this.lastKnown.copy(target.position); // it guesses right for a moment
    if (this.unseen > SENSES.forget && !this.isAttacking) { this.mood = 'searching'; this.searched = 0; this.enter('idle'); }
  }

  /** Starts fighting, and calls others nearby to do the same. */
  alarm(enemies: Enemy[]): void {
    if (this.mood === 'fighting' || !this.alive) return;
    this.mood = 'fighting';
    this.unseen = 0;
    this.enter('approach');
    if (this.spec.monster) sound.screech(this.position); else sound.call(this.position);
    for (const e of enemies) if (e !== this && e.mood !== 'fighting' && e.position.distanceTo(this.position) < SENSES.callOut && (!this.spec.monster || sees(this.eye, e.eye))) { e.lastKnown.copy(this.lastKnown); e.alarm(enemies); }
  }

  hear(at: THREE.Vector3, loud: boolean, enemies: Enemy[]): void {
    if (!this.alive || this.mood === 'fighting') return;
    if (loud && this.spec.monster && this.position.distanceTo(at) > SENSES.monsterHears && !sees(this.eye, at)) return; // a shot does not empty the whole ossuary
    this.lastKnown.copy(at);
    if (loud) { this.alarm(enemies); return; }
    if (this.mood === 'unaware') this.enter('idle');
    this.mood = 'searching';
    this.searched = 0;
  }

  private look(dt: number): void {
    if (flatTo(this.position, this.lastKnown).length() > 1.2) { this.go(this.lastKnown, this.spec.walk * 1.3, dt); this.play('walk', { speed: 1.2 }); return; }
    this.play('idle');
    this.searched += dt;
    this.root.rotation.y += Math.sin(this.searched * 1.7) * 1.5 * dt;
    if (this.searched > SENSES.search) { this.mood = 'unaware'; this.noticed = 0; }
  }

  /** Whether the squad has a free attack turn (EN-3). */
  protected mayAttack({ enemies }: Arena): boolean {
    return enemies.filter((e) => e !== this && e.ranged === this.ranged && e.isAttacking).length < (this.ranged ? SQUAD.ranged : SQUAD.melee);
  }

  // ---- movement

  protected face(direction: THREE.Vector3, rate: number, dt: number): void {
    this.root.rotation.y += wrapAngle(Math.atan2(direction.x, direction.z) - this.root.rotation.y) * Math.min(1, rate * dt);
  }

  protected slide(direction: THREE.Vector3, speed: number, dt: number): void {
    this.position.addScaledVector(direction, speed * dt);
    collide(this.position, this.spec.radius);
    this.stride += speed * dt;
    if (this.stride > 1.35) { this.stride = 0; sound.step(this.position); }
  }

  /** Walks towards a place, around whatever is in the way. */
  protected go(goal: THREE.Vector3, speed: number, dt: number, turn = 9): void {
    if (this.stepAge > 0.3 || flatTo(this.position, this.step).length() < 0.3) {
      const s = nextStep(this.position, goal, this.spec.radius);
      this.step.set(s.x, 0, s.z);
      this.stepAge = 0;
    }
    const d = flatTo(this.position, this.step);
    if (d.lengthSq() < 1e-4) return;
    d.normalize();
    this.face(d, turn, dt);
    this.slide(d, speed, dt);
  }

  protected inReach(range: number): boolean {
    return this.distance <= range && this.facing.angleTo(this.toTarget) <= this.spec.hitArc / 2;
  }

  // ---- being hurt

  stagger(seconds: number, along: THREE.Vector3, force: number): void {
    if (!this.alive) return;
    this.push.addScaledVector(along.clone().setY(0).normalize(), force);
    if (this.state === 'stagger' && this.wait - this.timer > seconds) return;
    this.enter('stagger', seconds);
    this.play('hit', { once: true, fade: 0.05, seconds: Math.max(0.45, seconds) });
  }

  /** The body part this line hits. With `reach`, a near miss takes the closest part. */
  aim(ray: THREE.Ray, range: number, reach: number): Aim | undefined {
    if (!this.alive) return;
    const to = this.position.clone().setY(1).sub(ray.origin);
    if (to.length() > range + 2 || to.dot(ray.direction) < -1.5) return;
    this.root.updateWorldMatrix(true, true);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), onRay = new THREE.Vector3(), onLimb = new THREE.Vector3();
    let best: Aim | undefined, bestScore = Infinity;
    for (const [zone, from, end, thickness] of RIG.zones) {
      if (this.lost.has(zone)) continue;
      const radius = thickness * this.models.bodies[this.kind].children[0].scale.x;
      this.bone(from).getWorldPosition(a);
      this.bone(end).getWorldPosition(b);
      const miss = Math.sqrt(ray.distanceSqToSegment(a, b, onRay, onLimb)) - radius;
      const distance = Math.max(0, onRay.distanceTo(ray.origin) - radius);
      const score = miss <= 0 ? distance - 100 : miss;
      if (miss > reach || distance > range || score >= bestScore) continue;
      bestScore = score;
      best = { zone, distance, point: onLimb.clone().addScaledVector(ray.direction, -radius) };
    }
    return best;
  }

  /** One attack, which may strike several body parts at once (buckshot). */
  hit(attack: Attack, hits: Hit[], along: THREE.Vector3, stagger: number, distance: number, enemies: Enemy[]): 'hurt' | 'glanced' | 'killed' | 'severed' {
    const main = hits.reduce((a, b) => (b.damage > a.damage ? b : a));
    this.health -= hits.reduce((sum, h) => sum + h.damage, 0);
    const killed = this.health <= 0;
    const glanced = !killed && (this.guarded || (attack === 'revolver' && main.zone === 'head' && this.spec.headshot < 1)); // the helmet takes most of it
    if (glanced) { this.gore.sparks(main.point, along); sound.helmet(this.position); }
    else for (const h of hits) this.gore.spray(h.point, along, Math.round((attack === 'axeLight' || attack === 'knife' ? 14 : 30) / hits.length) + 4, attack === 'revolver' || attack === 'shotgun' ? 4 : 2.6);

    const taken = hits.filter((h) => h.zone !== 'body' && !this.lost.has(h.zone) && maims(attack, h.zone, killed, this.spec.monster, distance, h.pellets) && this.yields(h.zone, h.damage));
    if (!this.spec.monster) taken.length = Math.min(taken.length, 2);
    for (const h of taken) this.lose(h.zone as Limb, along, attack === 'revolver');

    if (killed) { this.die(along, attack === 'axeLight' || attack === 'knife' ? 1.2 : 3); this.upset(enemies, taken.length > 0); return taken.length ? 'severed' : 'killed'; }
    if (this.mood !== 'fighting') this.alarm(enemies);
    if (interrupts(attack, this.spec.sturdy, this.isAttacking && this.timer > 0) || taken.length) this.stagger(stagger, along, this.spec.sturdy ? 1 : attack === 'axeHeavy' || attack === 'shotgun' ? 3 : 1.4);
    if (glanced) return 'glanced';
    if (this.spec.monster) sound.screech(main.point); else sound.pain(this.position);
    return taken.length ? 'severed' : 'hurt';
  }

  /** Whether something keeps most of every blow from it. */
  protected get guarded(): boolean { return false; }

  /** Whether a blow that could take a limb really does. */
  protected yields(_zone: Zone, _damage: number): boolean { return true; }

  /** Loses the use of a limb; in reduced gore it stays attached (GO-6). A burst one leaves only blood. */
  protected lose(zone: Limb, along: THREE.Vector3, burst = false): void {
    this.lost.add(zone);
    if (this.gore.reduced) return;
    const width = this.models.bodies[this.kind].children[0].scale.x;
    const { limb, size, stump, restore } = sever(this.body, RIG.cut[zone].map((b) => this.bone(b)), (zone === 'head' ? 0.075 : zone.startsWith('leg') ? 0.095 : 0.07) * width);
    this.cuts.set(zone, restore);
    const sideways = new THREE.Vector3(between(-1, 1), 0, between(-1, 1));
    if (burst) this.gore.spray(stump.getWorldPosition(new THREE.Vector3()).setY(1.6), along, 90, 5);
    else this.gore.throwLimb(limb, size, along.clone().setY(0).normalize().multiplyScalar(2.2).add(sideways).setY(zone === 'head' ? 3.6 : 2.2));
    this.bleeding.push({ from: stump, time: 2.4, next: 0 });
    this.gore.spray(stump.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(along.x * 0.5, 0.8, along.z * 0.5), 50, 3.4);
    sound.sever(this.position);
  }

  /** Gives a lost limb back, to be grown from nothing with `swell`. */
  protected regrow(zone: Limb): void {
    this.lost.delete(zone);
    this.cuts.get(zone)?.();
    this.cuts.delete(zone);
  }
  protected swell(zone: Limb, size: number): void { for (const b of RIG.cut[zone]) this.bone(b).scale.setScalar(size); }

  protected die(along: THREE.Vector3, force: number): void {
    this.enter('dead');
    this.push.addScaledVector(along.clone().setY(0).normalize(), force);
    this.play('death', { once: true, fade: 0.08 });
    if (!this.lost.has('head')) sound.death(this.position);
    this.dropWeapon(along);
  }

  private watches(other: Enemy): boolean {
    const inView = this.mood === 'fighting' || this.facing.angleTo(flatTo(this.position, other.position)) < SENSES.cone / 2;
    return inView && sees(this.eye, other.eye);
  }

  /** Humans who see a violent death lose their nerve for a moment (EN-5). */
  private upset(enemies: Enemy[], violent: boolean): void {
    for (const e of enemies) {
      if (e === this || !e.alive || e.spec.monster || e.spec.sturdy || e.position.distanceTo(this.position) > MORALE.seen || !e.watches(this)) continue;
      e.lastKnown.copy(this.lastKnown);
      e.alarm(enemies);
      if (violent && !e.isAttacking && Math.random() < MORALE.waver) e.enter('waver', MORALE.waverTime);
    }
  }

  /** Killed by a finisher, or by a knife before noticing anything. */
  execute(limb: Limb | undefined, along: THREE.Vector3, enemies: Enemy[]): void {
    this.health = 0;
    const at = this.bone('Neck').getWorldPosition(new THREE.Vector3());
    this.gore.spray(at, along, 40, 2.4);
    if (limb) this.lose(limb, along);
    this.die(along, 0.8);
    this.upset(enemies, limb !== undefined && !this.gore.reduced);
  }

  get inFinisherReach(): boolean { return this.finishable && this.distance < FINISHER.range; }

  protected dropWeapon(along: THREE.Vector3): void {
    if (!this.weapon) return;
    const w = this.weapon;
    this.weapon = undefined;
    if (w.getWorldScale(new THREE.Vector3()).x < 0.01) { w.removeFromParent(); return; } // went with the severed arm
    const size = new THREE.Box3().setFromObject(w).getSize(new THREE.Vector3());
    this.scene.attach(w);
    this.gore.throwLimb(w, size, along.clone().setY(0).normalize().multiplyScalar(1.4).setY(1.6));
  }

  private bleed(dt: number): void {
    for (const b of this.bleeding) {
      b.time -= dt; b.next -= dt;
      if (b.time <= 0 || b.next > 0) continue;
      b.next = 0.035;
      const pulse = 0.6 + Math.abs(Math.sin(b.time * 9));
      this.gore.spray(b.from.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(between(-0.25, 0.25), 1, between(-0.25, 0.25)), 3, 2.4 * pulse * Math.min(1, b.time));
    }
  }
}
