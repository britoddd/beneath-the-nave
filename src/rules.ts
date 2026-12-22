// Combat rules with no graphics, so they can be tested on their own (TE-6).
import { AXE, BANDAGE, BLOCK, FINISHER, KNIFE, PELLETS, PLAYER, REVOLVER_DAMAGE, SIDESTEP, type GunSpec } from './data.ts';

export type Limb = 'head' | 'armL' | 'armR' | 'legL' | 'legR';
export type Zone = Limb | 'body';

/**
 * How finely a phone draws: as finely as it can while it keeps up. Fed the average time of a frame now and then.
 * It goes back up unless that has failed twice, and gives up lowering where that does not help, as when a phone saves power.
 */
export class Pace {
  static readonly HEIGHTS = [600, 480, 400, 330, 270]; // lines on the screen
  level = 1;
  private failed = Pace.HEIGHTS.map(() => 0); // how often each level was too slow
  private worst = Pace.HEIGHTS.length - 1;
  private before = 0; // the time of a frame before the last step down
  private easy = 0;
  get height(): number { return Pace.HEIGHTS[this.level]; }

  /** @returns whether the height has changed */
  feed(ms: number): boolean {
    const was = this.level;
    if (this.before && ms > this.before * 0.93) this.worst = --this.level; // no faster: it is not the drawing that takes the time
    else if (ms > 20 && this.level < this.worst) this.failed[this.level++]++;
    this.before = this.level > was ? ms : 0;
    this.easy = ms < 17.5 && this.level === was ? this.easy + 1 : 0;
    if (this.easy >= 6 && this.level && this.failed[this.level - 1] < 2) { this.level--; this.easy = 0; }
    return this.level !== was;
  }
}

/**
 * Whether the mouse claims to have moved faster than a hand turns anybody, about 2000 degrees a second. Browsers that put the hidden
 * pointer back in the middle of the window sometimes report that jump as movement, above all when frames are slow.
 */
export function flung(dx: number, dy: number, ms: number, sensitivity: number): boolean {
  const most = 16 * Math.min(40, Math.max(8, ms)) / Math.min(1, sensitivity);
  return Math.abs(dx) > most || Math.abs(dy) > most * 0.6;
}

/** Any of them but the last one, so that nothing comes twice running. */
export function another<T>(all: readonly T[], last: T): T { const others = all.filter((x) => x !== last); return others[Math.floor(Math.random() * others.length)]; }
export type Attack = 'knife' | 'axeLight' | 'axeHeavy' | 'revolver' | 'shotgun';

export interface Fighter {
  health: number;
  stamina: number;
  sinceSpend: number; // seconds since stamina was last used
  blocking: boolean;
  blockTime: number; // seconds since this block began
  canParry: boolean;
  sinceBlockStart: number; // seconds since any block began
  invulnerable: number; // seconds left
  bandages: number;
  healing: number; // seconds left on the bandage being applied, 0 when idle
}

export const newFighter = (): Fighter => ({
  health: PLAYER.health,
  stamina: PLAYER.stamina,
  sinceSpend: Infinity,
  blocking: false,
  blockTime: 0,
  canParry: false,
  sinceBlockStart: Infinity,
  invulnerable: 0,
  bandages: BANDAGE.max,
  healing: 0,
});

export function tick(f: Fighter, dt: number): void {
  f.sinceSpend = f.blocking ? 0 : f.sinceSpend + dt; // holding a block counts as use
  f.blockTime += dt;
  f.sinceBlockStart += dt;
  f.invulnerable = Math.max(0, f.invulnerable - dt);
  if (f.sinceSpend >= PLAYER.staminaDelay) {
    f.stamina = Math.min(PLAYER.stamina, f.stamina + PLAYER.staminaRegen * dt);
  }
  if (f.stamina <= 0) f.blocking = false;
  if (f.healing > 0 && (f.healing -= dt) <= 0) {
    f.healing = 0;
    f.bandages--; // only spent once it is on (PL-2)
    f.health = Math.min(PLAYER.health, f.health + BANDAGE.heal);
  }
}

/** Any stamina at all is enough to act; the cost can drain it to zero, never below (PL-4). */
export function spend(f: Fighter, cost: number): boolean {
  if (f.stamina <= 0) return false;
  f.stamina = Math.max(0, f.stamina - cost);
  f.sinceSpend = 0;
  return true;
}

export function startBlock(f: Fighter): boolean {
  if (f.blocking) return true;
  if (f.stamina <= 0) return false;
  f.canParry = f.sinceBlockStart > BLOCK.parryRearm;
  f.blocking = true;
  f.blockTime = 0;
  f.sinceBlockStart = 0;
  return true;
}

export function startSidestep(f: Fighter): boolean {
  if (!spend(f, SIDESTEP.cost)) return false;
  f.invulnerable = SIDESTEP.invulnerable;
  f.blocking = false;
  f.healing = 0;
  return true;
}

export function startHeal(f: Fighter): boolean {
  if (f.healing > 0 || f.bandages <= 0 || f.health <= 0 || f.health >= PLAYER.health) return false;
  f.healing = BANDAGE.time;
  f.blocking = false;
  return true;
}

export type Outcome = 'dodged' | 'parried' | 'blocked' | 'hit';

/** @param angle radians between where the player looks and where the attack comes from */
export function receive(f: Fighter, damage: number, kind: 'melee' | 'bullet', angle: number): Outcome {
  if (f.invulnerable > 0) return 'dodged';
  if (kind === 'melee' && f.blocking && Math.abs(angle) <= BLOCK.arc / 2) {
    if (f.canParry && f.blockTime <= BLOCK.parryWindow) return 'parried';
    spend(f, BLOCK.cost);
    f.health = Math.max(0, f.health - damage * (1 - BLOCK.reduction));
    return 'blocked';
  }
  f.healing = 0;
  f.health = Math.max(0, f.health - damage);
  return 'hit';
}

export interface Victim { monster: boolean; unaware: boolean; buckshot?: number; headshot?: number; bullet?: number }

/** Damage of one hit, or of one shotgun pellet. */
export function damageFor(attack: Attack, zone: Zone, victim: Victim, distance = 0): number {
  switch (attack) {
    case 'knife': return victim.unaware && !victim.monster ? Infinity : KNIFE.light.damage;
    case 'axeLight': return AXE.light.damage;
    case 'axeHeavy': return AXE.heavy.damage;
    case 'shotgun': {
      const share = victim.buckshot ?? 1, { fullRange, maxRange } = share < 1 ? PELLETS.tough : PELLETS;
      return PELLETS.damage * share * Math.min(1, Math.max(0, (maxRange - distance) / (maxRange - fullRange)));
    }
    case 'revolver':
      if (zone === 'head' && !victim.monster) return REVOLVER_DAMAGE.head * (victim.headshot ?? 1); // monsters do not need theirs
      return (zone === 'head' || zone === 'body' ? REVOLVER_DAMAGE.body : REVOLVER_DAMAGE.limb) * (victim.bullet ?? 1);
  }
}

/**
 * Whether a hit takes the limb (GO-2). Humans lose one only on the killing blow (GO-3);
 * monsters lose them alive (GO-4). Reduced gore changes how it looks, not this answer (GO-6).
 */
export function maims(attack: Attack, zone: Zone, killed: boolean, monster: boolean, distance = 0, pellets = 0): boolean {
  if (zone === 'body' || !(killed || monster)) return false;
  if (attack === 'revolver') return monster && zone === 'head'; // the first bullet bursts it
  return attack === 'axeHeavy' || (attack === 'shotgun' && distance <= PELLETS.severRange && pellets >= PELLETS.toSever);
}

/** Light blows and small shots do not stop a swing under way; sturdy enemies ignore them always. */
export function interrupts(attack: Attack, sturdy: boolean, swinging: boolean): boolean {
  if (attack === 'axeHeavy' || attack === 'shotgun') return true;
  if (sturdy) return false;
  return attack === 'revolver' || !swinging;
}

export function canFinish(health: number, maxHealth: number, staggered: boolean, monster: boolean): boolean {
  return staggered && !monster && health > 0 && health < maxHealth * FINISHER.healthShare;
}

export interface Gun {
  spec: GunSpec;
  loaded: number;
  spare: number;
  reloading: boolean;
  timer: number;
  cooldown: number;
}

export const newGun = (spec: GunSpec, loaded = spec.capacity, spare = spec.maxSpare): Gun => ({ spec, loaded, spare, reloading: false, timer: 0, cooldown: 0 });

export function fire(g: Gun): 'fired' | 'empty' | 'wait' {
  if (g.cooldown > 0) return 'wait';
  g.reloading = false; // firing interrupts a reload; rounds already in stay in (CR-3)
  if (g.loaded === 0) return 'empty';
  g.loaded--;
  g.cooldown = g.spec.fireDelay;
  return 'fired';
}

export function startReload(g: Gun): boolean {
  if (g.reloading || g.spare === 0 || g.loaded === g.spec.capacity) return false;
  g.reloading = true;
  g.timer = g.spec.reloadPerRound;
  return true;
}

/** Returns true on the frame a round goes in. */
export function tickGun(g: Gun, dt: number): boolean {
  g.cooldown = Math.max(0, g.cooldown - dt);
  if (!g.reloading) return false;
  g.timer -= dt;
  if (g.timer > 0) return false;
  g.loaded++;
  g.spare--;
  g.timer += g.spec.reloadPerRound;
  if (g.spare === 0 || g.loaded === g.spec.capacity) g.reloading = false;
  return true;
}
