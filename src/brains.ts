// How each enemy fights.
import * as THREE from 'three';
import { CHANGED, DUEL, MORALE, PRIEST, RAGE, RIFLE, THRALL, WOUNDS } from './data.ts';
import { between, Enemy, flatTo, type Arena, type Hit } from './enemy.ts';
import type { Gore } from './gore.ts';
import { spots } from './nav.ts';
import type { Clip, Models } from './rig.ts';
import { another, type Attack, type Limb, type Zone } from './rules.ts';
import { sound } from './sound.ts';
import { sees, wallDistance } from './world.ts';

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

/** Fear shared by cultists and riflemen (EN-5). Returns true while it is in charge. */
abstract class Human extends Enemy {
  private fled = false;
  private refuge = new THREE.Vector3();
  protected spot = new THREE.Vector3();
  private aimAt = new THREE.Vector3();
  private glint?: THREE.Mesh;

  protected afraid(dt: number, { target }: Arena): boolean {
    if (!this.spec.sturdy && !this.fled && this.state !== 'stagger' && !this.isAttacking && this.health < this.spec.health * this.thick * MORALE.fleeBelow) {
      this.fled = true; // only considered once
      if (Math.random() < MORALE.flee) { this.refuge.copy(farthest(this.position, target.position)); this.enter('flee', MORALE.fleeTime); sound.pain(this.position); }
    }
    if (this.state === 'waver') {
      this.face(this.toTarget, 8, dt);
      this.slide(this.toTarget.clone().negate(), 1.1, dt);
      this.play('walk', { speed: -1 });
    } else if (this.state === 'flee') {
      this.go(this.refuge, this.spec.run * 1.1, dt);
      this.play('run', { speed: 1.15 });
    } else return false;
    if (this.timer > this.wait) this.enter('approach');
    return true;
  }

  // ---- shooting, for those with a gun
  protected pick(target: THREE.Vector3, eye: THREE.Vector3, visible: boolean): void {
    let best = Infinity;
    this.spot.copy(this.position);
    const places = spots(this.position);
    for (let i = 0; i < 40; i++) {
      const c = places[(Math.random() * places.length) | 0];
      const p = new THREE.Vector3(c.x, 1.6, c.z);
      const d = Math.hypot(c.x - target.x, c.z - target.z);
      if (d < RIFLE.near || d > RIFLE.far || sees(p, eye) !== visible) continue;
      const way = flatTo(this.position, p), score = way.length();
      if (score > this.distance * 0.7 && way.angleTo(flatTo(this.position, target)) < 0.9) continue; // never past the player
      if (score < best) { best = score; this.spot.copy(p).setY(0); }
    }
  }

  protected shine(size: number): void {
    if (!this.glint) {
      this.glint = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), new THREE.MeshBasicMaterial({ color: 0xffe2b0, fog: false }));
      this.root.add(this.glint);
      this.glint.position.set(0.12, 1.5, 0.95);
    }
    this.glint.visible = size > 0;
    this.glint.scale.setScalar(Math.max(0.01, size * Math.max(1, this.distance / 4))); // as easy to see from afar (EN-2)
  }

  override enter(state: string, wait = 0): void {
    super.enter(state, wait);
    if (state !== 'aim') this.shine(0);
  }

  /** The direction is fixed from here on. */
  protected takeAim(target: Arena['target']): void {
    this.enter('aim');
    this.aimAt.copy(target.eye).y -= 0.3;
    sound.takeAim(this.position);
  }

  protected shoot(arena: Arena, damage: number): void {
    const from = this.position.clone().addScaledVector(this.facing, 0.7).setY(1.48);
    const ray = new THREE.Ray(from, this.aimAt.clone().sub(from).normalize());
    const wall = wallDistance(ray);
    const { target } = arena;
    const feet = target.position.clone(), on = new THREE.Vector3(), head = target.eye.clone();
    head.y += 0.1;
    const miss = Math.sqrt(ray.distanceSqToSegment(feet, head, on));
    const reaches = on.distanceTo(from);
    arena.tracer(from, ray.at(Math.min(wall, 40), new THREE.Vector3()));
    sound.rifle(this.position);
    this.play('shoot', { once: true, fade: 0.04, seconds: 0.6 });
    this.enter('fired');
    if (miss < RIFLE.width && reaches < wall) arena.strike(this, damage, 'bullet');
  }
}

function farthest(from: THREE.Vector3, danger: THREE.Vector3): THREE.Vector3 {
  let best = from.clone(), score = -Infinity;
  const places = spots(from);
  for (let i = 0; i < 24; i++) {
    const c = places[(Math.random() * places.length) | 0];
    const s = Math.hypot(c.x - danger.x, c.z - danger.z) - Math.hypot(c.x - from.x, c.z - from.z) * 0.6;
    if (s > score) { score = s; best = new THREE.Vector3(c.x, 0, c.z); }
  }
  return best;
}

const BLOWS: Clip[] = ['slash', 'punchR', 'kick'];

/** Cultists and brutes: approach, circle, feint, rush, strike. */
export class Duelist extends Human {
  protected readonly attacking: string[] = ['rush', 'feint', 'windup'];
  private turn = Math.random() < 0.5 ? 1 : -1;
  private sawCharge = false;
  private get style() { return DUEL[this.kind as 'cultist' | 'brute' | 'priest']; }
  private last: Clip = 'slash';
  /** Seconds between a blow being drawn back and landing. */
  protected get warning(): number { return this.spec.windup; }
  protected strike(warning: number): void {
    this.enter('windup', warning);
    this.last = this.kind === 'brute' ? 'slash' : another(BLOWS, this.last); // they differ only in looks; a hammer that is not swung is hard to see coming
    this.playBlow(this.last, warning);
    sound.warn(this.position);
  }

  protected fight(dt: number, arena: Arena): void {
    const { target } = arena, { spec, style, toTarget: to, distance } = this;
    const side = new THREE.Vector3(to.z, 0, -to.x).multiplyScalar(this.turn);
    if (!target.charging) this.sawCharge = false;
    if (this.afraid(dt, arena)) return;
    const circle = (min = style.waitMin, max = style.waitMax) => this.enter('circle', between(min, max));

    switch (this.state) {
      case 'circle': {
        this.face(to, 9, dt);
        const before = this.position.clone();
        this.slide(side.clone().addScaledVector(to, THREE.MathUtils.clamp(distance - style.distance, -1, 1)).normalize(), spec.walk, dt);
        if (this.position.distanceTo(before) < spec.walk * dt * 0.4) this.turn *= -1; // walked into something
        this.play('walk', { speed: Math.max(1, spec.walk / 1.7) });
        if (distance > style.distance + 2 || !this.canSee) this.enter('approach');
        else if (!this.mayAttack(arena)) break;
        else if (target.charging && !this.sawCharge && distance < style.distance + 0.4) {
          this.sawCharge = true;
          if (Math.random() < style.evade) { this.impulse(to, -6); this.impulse(side, 3); this.enter('evade'); }
          else this.enter('rush');
        } else if (target.busy || this.timer > this.wait) {
          this.turn = Math.random() < 0.5 ? 1 : -1;
          if (!target.busy && Math.random() < style.feint) { this.enter('feint'); this.play('slash', { once: true, seconds: 1.6 }); }
          else this.enter('rush');
        }
        break;
      }
      case 'evade':
        this.face(to, 9, dt);
        this.play('walk', { speed: -1.6 });
        if (this.timer > 0.4) circle(0.1, 0.5);
        break;
      case 'feint':
        this.face(to, 9, dt);
        this.slide(to.clone().multiplyScalar(this.timer < 0.32 ? 1 : -1), 1.7, dt);
        if (this.timer > 0.32) this.play('walk', { speed: -1 });
        if (this.timer > 0.75) circle(0.3, 0.9);
        break;
      case 'rush':
        if (distance < spec.attackRange && this.canSee) {
          this.strike(this.warning);
          break;
        }
        this.go(this.lastKnown, spec.run, dt, 11);
        this.play('run', { speed: spec.run / 3.9 });
        if (this.timer > 4) this.enter('approach');
        break;
      case 'windup':
        // stops tracking just before the hit, so a sidestep works
        if (this.timer < this.wait * 0.7) this.face(to, 7, dt);
        if (distance > 1.1) this.slide(this.facing, 1.3, dt);
        if (this.timer >= this.wait) {
          this.enter('recover');
          sound.swing(this.position);
          if (this.inReach(spec.hitRange)) arena.strike(this, spec.damage, 'melee');
        }
        break;
      case 'recover':
        if (this.timer > spec.recover) circle();
        break;
      default: // approach
        this.go(this.lastKnown, spec.run, dt);
        this.play('run', { speed: spec.run / 3.9 });
        if (distance < style.distance && this.canSee) {
          if (this.mayAttack(arena) && Math.random() < style.rush) this.enter('rush'); else circle();
        }
    }
  }
}

/** Keeps its distance: finds a firing spot, aims visibly, shoots, hides to reload. */
export class Rifleman extends Human {
  protected readonly attacking = ['aim'];
  override readonly ranged = true;
  private loaded = true;

  protected fight(dt: number, arena: Arena): void {
    const { target } = arena, { spec, toTarget: to, distance } = this;
    if (this.afraid(dt, arena)) return;
    const near = distance < spec.attackRange;

    switch (this.state) {
      case 'move':
        this.go(this.spot, spec.run, dt);
        this.play('run', { speed: 0.9 });
        if (near && this.timer > 0.9) this.butt(); // first tries to get away
        else if (flatTo(this.position, this.spot).length() < 0.5 || this.timer > 5) this.enter(this.loaded ? 'ready' : 'reload');
        break;
      case 'ready': // waiting for a clear shot and its turn
        this.face(to, 9, dt);
        this.play('aim');
        if (near) this.butt();
        else if (!this.canSee || distance < RIFLE.near * 0.6) { if (this.timer > 0.5) this.enter('approach'); }
        else if (this.mayAttack(arena) && this.facing.angleTo(to) < 0.05) { // fully turned first: the aim is fixed from here on
          this.takeAim(target);
        }
        break;
      case 'aim':
        this.play('aim');
        this.shine(0.4 + (this.timer / RIFLE.aim) * 1.8);
        if (this.timer >= RIFLE.aim) { this.loaded = false; this.shoot(arena, spec.damage); }
        break;
      case 'fired':
        if (this.timer > 0.45) { this.pick(target.position, target.eye, false); this.enter('move'); }
        break;
      case 'reload':
        this.face(to, 5, dt);
        this.play('idle');
        if (near) this.butt();
        else if (this.timer > RIFLE.reload) { this.loaded = true; this.enter('approach'); sound.round(); }
        break;
      case 'butt':
        if (this.timer < spec.windup * 0.7) this.face(to, 8, dt);
        if (this.timer >= spec.windup) {
          this.enter('recover');
          sound.swing(this.position);
          if (this.inReach(spec.hitRange)) arena.strike(this, RIFLE.butt, 'melee');
        }
        break;
      case 'recover':
        if (this.timer > spec.recover) { this.pick(target.position, target.eye, this.loaded); this.enter('move'); }
        break;
      default: // approach: choose where to go next
        if (this.loaded && this.canSee && distance > RIFLE.near * 0.8 && distance < RIFLE.far) this.enter('ready');
        else { this.pick(this.lastKnown, target.eye, this.loaded); this.enter('move'); }
    }
  }

  private butt(): void {
    this.enter('butt');
    this.playBlow('punchR', this.spec.windup);
    sound.warn(this.position);
  }

}

/** Fast and erratic. Losing an arm removes an attack; losing a leg makes it crawl (GO-4). */
export class Thrall extends Enemy {
  protected readonly attacking = ['leapWarning', 'leap', 'windup'];
  protected style = THRALL;
  protected phase = Math.random() * 10;
  private landed = false;
  private blow = 0;
  private slamming = false;
  private raised = 0;
  protected drop = 0;
  raging = false;
  private hunch = 0;
  protected get crawling(): boolean { return this.lost.has('legL') || this.lost.has('legR'); }
  private get headless(): boolean { return this.lost.has('head'); }

  protected override slide(direction: THREE.Vector3, speed: number, dt: number): void {
    super.slide(direction, this.headless && !this.crawling ? speed * this.style.headless : speed, dt); // crawling is slow enough already
  }

  protected fight(dt: number, arena: Arena): void {
    const { spec, style, toTarget: to, distance } = this;
    this.phase += dt;
    const side = new THREE.Vector3(to.z, 0, -to.x);
    const reach = this.crawling ? style.crawlRange : spec.attackRange;

    switch (this.state) {
      case 'leapWarning':
        this.face(to, 8, dt);
        this.play('idle', { speed: 3 });
        if (this.timer >= style.leapWarning) { this.enter('leap'); this.landed = false; this.play('run', { speed: 0.2 }); sound.swing(this.position); }
        break;
      case 'leap':
        this.slide(this.facing, style.leapSpeed, dt);
        if (!this.landed && distance < style.leapReach) { this.landed = true; arena.strike(this, spec.damage, 'melee'); }
        if (this.state === 'leap' && (this.timer > style.leapTime || this.landed)) this.enter('recover', spec.recover * 1.3);
        break;
      case 'windup':
        if (this.timer < this.wait * 0.7) this.face(to, 9, dt);
        if (distance > 0.9 * style.size && !this.crawling) this.slide(this.facing, 2, dt);
        if (this.timer >= this.wait) {
          this.enter('recover', this.slamming ? spec.recover * 1.5 : spec.recover);
          sound.swing(this.position);
          if (this.slamming) sound.slam(this.position);
          if (this.inReach(this.crawling ? style.crawlRange * 1.3 : spec.hitRange)) arena.strike(this, this.blow, 'melee');
        }
        break;
      case 'recover':
        this.play('idle', { speed: 2 });
        if (this.timer > this.wait) this.enter('approach');
        break;
      default: { // approach
        const may = this.mayAttack(arena);
        if (may && this.canSee && distance < reach) { this.swipe(); break; }
        if (this.crawling) { this.go(this.lastKnown, style.crawl, dt, 5); this.play('walk', { speed: 1.5 }); break; }
        if (may && (!this.headless || style.headlessLeap) && this.canSee && distance > style.leapMin && distance < style.leapMax && this.timer > this.wait) {
          this.wait = this.timer + 1.2;
          if (Math.random() < style.leapChance) { this.enter('leapWarning'); sound.screech(this.position); break; }
        }
        const twitch = Math.sin(this.phase * 2.3) * Math.sin(this.phase * 5.1);
        if (twitch > 0.72 && !this.raging) { this.face(to, 12, dt); this.play('idle', { speed: 4 }); break; } // stops dead for a moment
        if (!may && distance < style.distance) {
          this.face(to, 9, dt);
          this.slide(side.multiplyScalar(Math.sin(this.phase * 1.3) > 0 ? 1 : -1), spec.walk * 1.4, dt);
          this.play('walk', { speed: 1.8 });
          break;
        }
        if (this.canSee && distance > 2.4) this.slide(side, Math.sin(this.phase * 4) * 2.4, dt); // weaves
        this.go(this.lastKnown, spec.run * (0.75 + 0.25 * Math.sin(this.phase * 3.1)), dt);
        if (this.headless && !style.headlessLeap) this.play('walk', { speed: 1.4 }); else this.play('run', { speed: 1.35 });
      }
    }
  }

  private swipe(): void {
    const arms = (['armL', 'armR'] as const).filter((a) => !this.lost.has(a));
    const arm = arms[(Math.random() * arms.length) | 0];
    const kicks = !this.crawling && this.kind === 'changed' && Math.random() < 0.25;
    const clip: Clip = kicks ? 'kick' : arm === 'armL' ? 'punchL' : arm === 'armR' ? (Math.random() < 0.5 && !this.crawling ? 'slash' : 'punchR') : 'hit';
    const { style } = this;
    this.slamming = arms.length === 2 && !this.crawling && Math.random() < style.slam;
    this.blow = this.slamming ? style.slamDamage : !arm ? style.bite : this.crawling ? style.crawlDamage : this.spec.damage;
    this.enter('windup', this.slamming ? style.slamWarning : this.spec.windup);
    if (this.slamming) this.play('idle', { speed: 0.5 }); else this.playBlow(clip, this.spec.windup);
    sound.warn(this.position);
  }

  protected override lose(zone: Limb, along: THREE.Vector3, burst = false): void {
    super.lose(zone, along, burst);
    if (this.crawling && this.health > 0) this.enter('approach');
  }

  protected override pose(dt: number): void {
    // bent forward, head up; flat on its front once a leg is gone
    const ease = 1 - Math.exp(-9 * dt);
    this.drop += ((this.crawling ? 1 : 0) - this.drop) * ease;
    this.hunch += ((this.alive && !this.crawling ? (this.state === 'leapWarning' ? 0.95 : 0.6) : 0) - this.hunch) * ease;
    this.bend('Abdomen', X, this.hunch * 0.6);
    this.bend('Torso', X, this.hunch * 0.5);
    this.bend('Neck', X, -this.hunch * 0.5 - (this.alive ? this.drop * 0.7 : 0));
    const up = this.slamming && this.state === 'windup' ? 1 : 0;
    this.raised += (up - this.raised) * (1 - Math.exp(-(up ? 5 : 22) * dt));
    if (this.raised > 0.01) for (const arm of ['L', 'R']) this.bend(`UpperArm${arm}`, X, -this.raised * 2.6); // both arms overhead: a slam is coming
    if (this.alive) this.bend('Head', Y, Math.sin(this.phase * 31) * 0.06);
    if (this.crawling || this.drop > 0.001) { // or getting up again
      this.body.rotation.x = this.drop * 1.38;
      this.body.position.set(0, this.drop * 0.2 * this.style.size, -this.drop * 0.75 * this.style.size);
      for (const arm of ['L', 'R']) this.bend(`UpperArm${arm}`, X, this.drop * (-1.9 + Math.sin(this.phase * 5 + (arm === 'L' ? 0 : Math.PI)) * 0.35 * (this.alive ? 1 : 0)));
    }
  }

  protected override die(along: THREE.Vector3, force: number): void {
    const crawling = this.crawling;
    super.die(along, force);
    if (crawling) this.play('idle', { speed: 0 }); // already down
  }
}

/** The High Priest: a blade up close, a pistol from afar, and pillars to hide behind. */
export class Priest extends Duelist {
  protected override readonly attacking = ['rush', 'feint', 'windup', 'aim', 'flank', 'broken']; // broken: never loses track of the player and gets up again
  private shots = 0;
  private rest = PRIEST.opening; // seconds until the pistol comes out again
  private covered = 0; // seconds the player's gun has been on them
  private dodge = 0;
  private cover = 0;
  private shot = false;
  private kneel = 0;
  private unmasked = false;
  private pain = 0; // taken since it began to reel
  private combo = false;
  private way = new THREE.Vector3(); // where it springs to
  private round = 1; // which way it runs around the player

  get beaten(): boolean { return this.state === 'broken'; }
  /** The mask is off, the ring has been seen, and the Foundation takes over. */
  get finished(): boolean { return this.beaten && this.timer > PRIEST.reveal; }

  protected override get warning(): number {
    this.combo = Math.random() < PRIEST.combo;
    return PRIEST.blows[(Math.random() * PRIEST.blows.length) | 0];
  }

  /** The way with the most room, of those that lead from the player. */
  private clear(): void {
    let best = -1;
    for (const angle of [0, 0.7, -0.7, 1.3, -1.3]) {
      const way = this.toTarget.clone().negate().applyAxisAngle(Y, angle), room = Math.min(5, wallDistance(new THREE.Ray(this.eye, way))) + Math.random();
      if (room > best) { best = room; this.way.copy(way); }
    }
  }

  override enter(state: string, wait = 0): void {
    if (state === 'approach' && this.state === 'stagger') state = 'away'; // never straight back into the same exchange
    if (state === 'rush' && (this.state === 'circle' || this.state === 'approach') && Math.random() < PRIEST.flank) { state = 'flank'; wait = between(0.45, 0.9); this.round = Math.random() < 0.5 ? 1 : -1; }
    if (state === 'away') this.clear();
    super.enter(state, wait);
    const pistol = state === 'aim' || state === 'fired';
    this.bone('Pistol').visible = pistol;
    if (!this.beaten) this.bone('Weapon').visible = !pistol;
  }

  protected override fight(dt: number, arena: Arena): void {
    const { target } = arena, { toTarget: to, distance } = this;
    this.rest -= dt;
    this.dodge -= dt;
    this.cover -= dt;
    this.covered = target.covers(this.position) && this.canSee ? this.covered + dt : 0;
    if (['circle', 'approach', 'feint'].includes(this.state) && distance > 2.5) {
      if (this.shot && this.cover <= 0) { this.cover = PRIEST.cover; this.pick(target.position, target.eye, false); this.enter('hide'); }
      else if (this.covered > PRIEST.notice && this.dodge <= 0) {
        this.dodge = PRIEST.dodge;
        this.impulse(new THREE.Vector3(to.z, 0, -to.x), Math.random() < 0.5 ? 7 : -7);
        this.enter('evade');
      }
    }
    this.shot = false;
    switch (this.state) {
      case 'broken': return this.reveal(dt);
      case 'aim':
        this.play('aim');
        this.shine(0.4 + (this.timer / PRIEST.aim) * 1.8);
        if (this.timer >= PRIEST.aim) { this.shots++; this.shoot(arena, PRIEST.damage); }
        return;
      case 'away':
        this.face(to, 9, dt);
        this.slide(this.way, PRIEST.spring * (1 - this.timer / PRIEST.away * 0.6), dt);
        this.play('run', { speed: -1.4 });
        if (this.timer < PRIEST.away) return;
        if (Math.random() < PRIEST.draw) this.rest = 0;
        this.enter('circle', between(0.2, 0.7));
        return;
      case 'flank': { // around the player, who has to turn to meet the blow
        const side = new THREE.Vector3(to.z, 0, -to.x).multiplyScalar(this.round), before = this.position.clone();
        const run = side.addScaledVector(to, THREE.MathUtils.clamp(distance - 2.6, -1, 1)).normalize();
        this.face(run, 12, dt);
        this.slide(run, PRIEST.flankSpeed, dt);
        this.play('run', { speed: PRIEST.flankSpeed / 3.9 });
        if (this.timer > this.wait || this.position.distanceTo(before) < PRIEST.flankSpeed * dt * 0.4) this.enter('rush');
        return;
      }
      case 'recover':
        if (!this.combo || this.timer < 0.2) break;
        this.combo = false;
        if (distance > 3) break;
        this.strike(PRIEST.second);
        return;
      case 'fired':
        this.face(to, 9, dt);
        this.slide(new THREE.Vector3(to.z, 0, -to.x).multiplyScalar(this.round), PRIEST.sidle, dt);
        if (this.timer < 0.45) return;
        if (this.shots < PRIEST.shots && this.canSee && distance > 3) { this.takeAim(target); return; }
        this.shots = 0;
        this.rest = PRIEST.every;
        this.pick(target.position, target.eye, false);
        this.enter('hide');
        return;
      case 'hide':
        if (distance < 2.5 || this.timer > 3 + PRIEST.hide) { this.enter(Math.random() < PRIEST.charge ? 'rush' : 'approach'); return; }
        if (flatTo(this.position, this.spot).length() > 0.5) { this.go(this.spot, this.spec.run, dt); this.play('run'); }
        else { this.play('idle'); this.face(to, 6, dt); if (this.timer > PRIEST.hide) this.enter(Math.random() < PRIEST.charge ? 'rush' : 'approach'); }
        return;
      case 'circle': case 'approach':
        if (this.rest > 0 || !this.canSee || distance < 3) break;
        this.face(to, 10, dt);
        this.play('aim');
        if (this.facing.angleTo(to) < 0.06) this.takeAim(target);
        return;
    }
    super.fight(dt, arena);
  }

  private break(along: THREE.Vector3): void {
    this.health = 1;
    this.enter('broken');
    this.gore.spray(this.position.clone().setY(1.2), along, 50, 3);
    this.dropWeapon(along);
    sound.pain(this.position);
  }

  override stagger(seconds: number, along: THREE.Vector3, force: number): void { if (this.state !== 'stagger') this.pain = 0; if (!this.beaten) super.stagger(seconds, along, force); }
  override execute(_limb: Limb | undefined, along: THREE.Vector3): void { if (!this.beaten) this.break(along); }
  override hit(attack: Attack, hits: Hit[], along: THREE.Vector3, stagger: number, distance: number, enemies: Enemy[]): 'hurt' | 'glanced' | 'killed' | 'severed' {
    this.shot ||= attack === 'revolver' || attack === 'shotgun';
    const damage = hits.reduce((sum, h) => sum + h.damage, 0), reeling = this.state === 'stagger';
    if (!this.beaten && damage < this.health) {
      const result = super.hit(attack, hits, along, stagger, distance, enemies);
      if (reeling && (this.pain += damage) >= PRIEST.pain && !this.finishable) this.enter('away');
      return result;
    }
    if (!this.beaten) this.break(along);
    return 'hurt';
  }

  /** Comes to the player, lets the mask fall, kneels and holds out the ring (ST-1). */
  private reveal(dt: number): void {
    this.face(this.toTarget, 5, dt);
    if (this.timer < 3 && this.distance > 1.9) { this.go(this.lastKnown, this.distance > 6 ? 3.4 : 1.5, dt); this.play('walk', { speed: this.distance > 6 ? 2 : 0.9 }); return; }
    this.play('idle', { speed: 0.6 });
    if (this.unmasked) return;
    this.unmasked = true;
    const mask = this.bone('Mask');
    this.scene.attach(mask);
    this.gore.throwLimb(mask, new THREE.Vector3(0.2, 0.26, 0.1), this.facing.multiplyScalar(0.6).setY(1));
    this.bone('Ring').scale.setScalar(2.6); // larger than life, to be seen from a step away
  }

  /** Points the whole right arm at the player's face, whatever the animation makes of it. */
  private offer(): void {
    for (const [name, end] of [['UpperArmR', 'LowerArmR'], ['LowerArmR', 'WristR']]) {
      this.root.updateMatrixWorld(true);
      const bone = this.bone(name), from = bone.getWorldPosition(new THREE.Vector3());
      const now = this.bone(end).getWorldPosition(new THREE.Vector3()).sub(from).normalize();
      const want = this.facing.multiplyScalar(0.9).add(new THREE.Vector3(0, 0.42, 0)).normalize();
      const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
      const turn = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(now, want), this.kneel);
      this.bend(name, X, 0); // remembers the pose, so it is put back before the next frame
      bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
    }
  }

  protected override pose(dt: number): void {
    super.pose(dt);
    this.kneel += ((this.unmasked ? 1 : 0) - this.kneel) * (1 - Math.exp(-2.2 * dt));
    if (this.kneel < 0.01) return;
    this.body.position.y = -0.5 * this.kneel; // the robe hides that the legs go through the floor
    this.offer();
    this.bend('Head', X, -0.25 * this.kneel);
  }
}

/** What the Foundation makes of the priest. Losing limbs costs it attacks and opens its chest. */
export class Changed extends Thrall {
  protected override style = CHANGED;
  guard = 1; // the share of damage its hearts let through
  private wounds = new Map<Zone, number>();
  private age = 0;
  private down = 0; // seconds since it lost its legs
  private rising = 0;
  private growing: Limb[] = [];

  protected override fight(dt: number, arena: Arena): void {
    this.age += dt;
    this.body.scale.setScalar(THREE.MathUtils.clamp(0.6 + this.age / WOUNDS.rise * 0.4, 0.6, 1));
    if (!this.raging && this.down > WOUNDS.crawl) this.rage();
    if (this.age < WOUNDS.rise || this.rising > 0) this.play('hit', { speed: 0.6 }); else super.fight(dt, arena);
  }

  /** Whole again, and faster. */
  private rage(): void {
    this.growing = [...this.lost] as Limb[];
    for (const limb of this.growing) this.regrow(limb);
    this.wounds.clear();
    this.bone('Core').visible = false;
    this.rising = WOUNDS.rise;
    this.raging = true;
    this.style = { ...CHANGED, leapChance: RAGE.leapChance };
    this.enter('approach');
    sound.screech(this.position);
    this.gore.spray(this.position.clone().setY(0.5), new THREE.Vector3(0, 1, 0), 60, 3);
  }

  protected override pose(dt: number): void {
    super.pose(dt);
    if (this.crawling) this.down += dt;
    if (this.rising <= 0) return;
    this.rising -= dt;
    const grown = THREE.MathUtils.clamp(1 - this.rising / WOUNDS.rise, 0.01, 1);
    for (const limb of this.growing) if (!this.lost.has(limb)) this.swell(limb, grown);
    if (this.growing.some((limb) => limb.startsWith('leg'))) this.body.position.y = -(1 - grown) * (1 - this.drop) * 0.8 * this.style.size; // stands on them as they lengthen
  }

  override enter(state: string, wait = 0): void { super.enter(state, this.raging && state === 'recover' ? wait * RAGE.recover : wait); }
  protected override play(clip: Clip, how: Parameters<Thrall['play']>[1] = {}): void { super.play(clip, this.raging && (clip === 'run' || clip === 'walk') ? { ...how, speed: (how.speed ?? 1) * RAGE.speed } : how); }
  protected override slide(direction: THREE.Vector3, speed: number, dt: number): void { super.slide(direction, this.raging && this.state !== 'leap' ? speed * RAGE.speed : speed, dt); }

  protected override get guarded(): boolean { return this.guard < 0.5; }

  protected override yields(zone: Zone, damage: number): boolean {
    this.wounds.set(zone, (this.wounds.get(zone) ?? 0) + damage);
    return this.wounds.get(zone)! >= WOUNDS.limb * this.thick;
  }

  protected override lose(zone: Limb, along: THREE.Vector3, burst = false): void {
    super.lose(zone, along, burst);
    this.bone('Core').visible = true;
  }

  override hit(attack: Attack, hits: Hit[], along: THREE.Vector3, stagger: number, distance: number, enemies: Enemy[]): 'hurt' | 'glanced' | 'killed' | 'severed' {
    if (this.lost.size && attack !== 'revolver' && attack !== 'shotgun') for (const h of hits) if (h.zone === 'body') h.damage *= WOUNDS.core;
    if (attack === 'shotgun') for (const h of hits) this.wounds.set(h.zone, (this.wounds.get(h.zone) ?? 0) + h.damage * this.guard); // half damage, but limbs come off as easily as before
    const least = this.raging ? +(this.guard < 1) : this.spec.health * this.thick * RAGE.below; // it cannot die while a heart beats, nor before it has raged
    const most = least ? Math.max(0, this.health - least) / hits.reduce((sum, h) => sum + h.damage, 0) : Infinity;
    for (const h of hits) h.damage *= Math.min(this.guard, most);
    const result = super.hit(attack, hits, along, stagger, distance, enemies);
    if (!this.raging && this.health <= least + 0.01) this.rage();
    else if (result === 'severed') this.stagger(WOUNDS.stun, along, 1); // time enough for a bandage
    return result;
  }
}

export function spawn(kind: Enemy['kind'], models: Models, scene: THREE.Scene, gore: Gore, at: THREE.Vector3): Enemy {
  const Brain = { cultist: Duelist, brute: Duelist, rifleman: Rifleman, thrall: Thrall, priest: Priest, changed: Changed }[kind];
  return new Brain(kind, models, scene, gore, at);
}
