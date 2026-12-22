// Every balance number lives here (TE-5). Seconds, metres, health points.

export const PLAYER = {
  health: 100,
  stamina: 100,
  staminaRegen: 25,
  staminaDelay: 0.8,
  radius: 0.35,
  eyeHeight: 1.65,
  crouchHeight: 1.05,
  walk: 2.8,
  sprint: 4.8,
  crouch: 1.4,
  aim: 1.5,
  sprintCost: 14, // per second
};

/** The share of every speed above that is left with a weapon in hand. A dash is as fast with all of them. */
export const WEIGHT = { hands: 1, knife: 1, revolver: 0.95, axe: 0.9, shotgun: 0.85 };

export const BANDAGE = { heal: 40, time: 3, max: 2 };
export const BOB = { rise: 0.055, side: 0.022, tilt: 0.006, aiming: 0.3 }; // how far the view moves with each step at a full run, less when slower; the share left while aiming
export const JUMP = { cost: 10, speed: 6.2, gravity: 15 }; // about 1.25 m, enough to climb the low walls
export const SIDESTEP = { cost: 20, invulnerable: 0.25, duration: 0.28, speed: 8.5, cooldown: 0.45 };
export const SHOVE = { cost: 15, range: 1.7, push: 4.5, stagger: 0.7, cooldown: 0.7 };
export const FINISHER = { healthShare: 0.25, range: 2, time: 0.5 };
export const BLOCK = {
  shock: 4, // metres around the player within which a perfect parry stuns everyone who is fighting
  reduction: 0.7,
  cost: 25,
  parryWindow: 0.2,
  parryRearm: 0.5, // a new block within this time of the last one cannot parry, so mashing fails
  arc: Math.PI * 0.6, // total frontal angle covered
};

export interface Blow { damage: number; cost: number; recover: number; stagger: number; windup?: number } // windup: where it differs from the weapon's
export interface MeleeSpec {
  range: number;
  reach: number; // forgiveness around the aim line
  windup: number; // from release to impact
  light: Blow;
  heavy?: Blow;
  chargeTime: number;
  maxHold: number;
  tapTime: number; // held longer than this, enemies see a charge coming
}

export const KNIFE: MeleeSpec = {
  range: 1.5, reach: 0.3, windup: 0.09, chargeTime: Infinity, maxHold: 0, tapTime: Infinity,
  light: { damage: 20, cost: 6, recover: 0.24, stagger: 0.2 },
};
export const AXE: MeleeSpec & { heavy: Blow } = {
  range: 2.2, reach: 0.35, windup: 0.16, chargeTime: 1.08, maxHold: 2.1, tapTime: 0.22,
  light: { damage: 70, cost: 14, windup: 0.48, recover: 0.47, stagger: 0.35 }, // lands three times as slowly as a released heavy blow, but returns 50% faster
  heavy: { damage: 100, cost: 32, recover: 0.7, stagger: 1.1 },
};
/** After a parry the axe is drawn back faster: how long after it the charge can begin, and what share of the usual time it takes. */
export const RIPOSTE = { window: 1.2, charge: 0.4 };

export interface GunSpec { capacity: number; maxSpare: number; reloadPerRound: number; fireDelay: number; range: number; hipSpread: number; aimSpread: number; stagger: number }
export const REVOLVER: GunSpec = { capacity: 6, maxSpare: 12, reloadPerRound: 0.7, fireDelay: 0.42, range: 40, hipSpread: 0.045, aimSpread: 0.002, stagger: 0.45 };
export const SHOTGUN: GunSpec = { capacity: 2, maxSpare: 6, reloadPerRound: 1.25, fireDelay: 0.35, range: 18, hipSpread: 0.2, aimSpread: 0.13, stagger: 1.0 };
export const REVOLVER_DAMAGE = { head: 150, body: 60, limb: 45 };
export const PELLETS = {
  count: 12, damage: 14, fullRange: 8, maxRange: 18,
  tough: { fullRange: 5, maxRange: 12 }, // against those who take only a share of it: slowed pellets do not get through
  toSever: 5, severRange: 5,
};

export const SENSES = {
  sight: 18, // metres, player's lantern lit
  dark: 7, // lantern out
  crouched: 0.6, // multiplies sight
  cone: Math.PI * 0.62,
  notice: 0.35, // seconds in view before reacting
  walkNoise: 5,
  sprintNoise: 9,
  firstSteps: 0.6, // how far steps carry in the cells: nobody new is heard running past the guardroom
  callOut: 9, // an alarmed enemy alerts others this close; monsters only those they can see
  monsterHears: 7, // metres at which a shot rouses a monster behind a wall; humans always come
  forget: 5, // seconds out of sight before it starts searching
  search: 8,
};

/** How many may attack at the same moment (EN-3). */
export const SQUAD = { melee: 2, ranged: 1, active: 5 };

/** What lies around the temple. Outside the sanctum that is 14 rounds and 6 shells (LV-3). */
export const PICKUPS = { inRevolver: 6, rounds: 4, inShotgun: 2, shells: 2, arenaRounds: 6, arenaShells: 4, relief: 50 };

export type Kind = 'cultist' | 'rifleman' | 'brute' | 'thrall' | 'priest' | 'changed';
export interface EnemySpec {
  health: number;
  damage: number;
  radius: number;
  walk: number;
  run: number;
  windup: number; // warning before the hit lands (EN-2)
  recover: number;
  attackRange: number; // starts a swing inside this
  hitRange: number; // the swing connects inside this
  hitArc: number;
  parryStagger: number;
  monster: boolean;
  buckshot: number; // share of shotgun damage that gets through
  headshot: number; // share of revolver headshot damage that gets through
  bullet: number; // the same for every other revolver hit
  sturdy: boolean; // ignores shoves and everything but heavy blows, buckshot and parries
}
const human = { hitArc: Math.PI * 0.5, monster: false, sturdy: false, buckshot: 1, headshot: 1, bullet: 1 };

export const ENEMIES: Record<Kind, EnemySpec> = {
  cultist: { ...human, health: 100, damage: 20, radius: 0.4, walk: 1.5, run: 3.9, windup: 0.62, recover: 0.75, attackRange: 1.7, hitRange: 2.0, parryStagger: 1.7 },
  rifleman: { ...human, health: 80, damage: 14, radius: 0.4, walk: 1.6, run: 3.4, windup: 0.5, recover: 0.8, attackRange: 1.5, hitRange: 1.9, parryStagger: 1.7 },
  brute: { ...human, health: 220, damage: 45, radius: 0.55, walk: 1.2, run: 2.6, windup: 0.95, recover: 1.1, attackRange: 2.0, hitRange: 2.5, parryStagger: 0.75, sturdy: true, buckshot: 0.375, headshot: 0.25 },
  priest: { ...human, health: 300, damage: 30, radius: 0.4, walk: 2.4, run: 4.2, windup: 0.55, recover: 0.85, attackRange: 1.8, hitRange: 2.1, parryStagger: 1.7, sturdy: true, buckshot: 0.3, headshot: 0.35, bullet: 0.7 },
  changed: { ...human, health: 600, damage: 30, radius: 0.7, walk: 1.8, run: 3.7, windup: 0.9, recover: 1.5, attackRange: 2.7, hitRange: 3.2, hitArc: Math.PI * 0.6, parryStagger: 2.2, monster: true, sturdy: true, buckshot: 0.3, bullet: 0.7 },
  thrall: { ...human, health: 150, damage: 25, radius: 0.4, walk: 1.8, run: 5.0, windup: 0.44, recover: 0.6, attackRange: 1.6, hitRange: 1.95, parryStagger: 2.5, monster: true },
};

/** Cultists and brutes: circling, feinting, rushing. */
export const DUEL = {
  cultist: { distance: 3.2, waitMin: 0.7, waitMax: 2.0, feint: 0.22, rush: 0.5, evade: 0.5 },
  brute: { distance: 3.4, waitMin: 0.4, waitMax: 1.2, feint: 0, rush: 0.8, evade: 0 },
  priest: { distance: 3.4, waitMin: 0.3, waitMax: 1, feint: 0.3, rush: 0.6, evade: 0.6 },
};
export const RIFLE = {
  aim: 1.0, // the warning before each shot; the direction is fixed as it begins
  width: 0.32, // how close to the player's centre a bullet must pass
  near: 6, far: 15,
  reload: 1.8,
  butt: 6,
};
export const THRALL = {
  leapMin: 2.8, leapMax: 5.2, leapChance: 0.5, leapWarning: 0.55, leapSpeed: 9.5, leapTime: 0.42, leapReach: 1.05,
  distance: 3.6,
  headless: 0.4, // share of its full speed once the head is gone
  headlessLeap: false, // whether it still leaps then
  crawl: 1.15, crawlDamage: 15, crawlRange: 1.25,
  bite: 12, // all it has left with both arms gone
  size: 1,
  slam: 0, slamWarning: 0, slamDamage: 0, // chance of a two-armed blow
};
/** The High Priest, before and after. */
export const PRIEST = {
  blows: [0.55, 0.55, 0.85], second: 0.45, combo: 0.45, // the warning before each blow, one of these at random, so that no two need come in the same time; before a second one straight after it, and how often there is one
  pain: 80, away: 0.5, spring: 7, // damage taken while reeling before it tears itself loose; then seconds and speed of getting clear
  flank: 0.55, flankSpeed: 5.2, // how often it runs around the player before a blow, and how fast
  draw: 0.6, sidle: 3.4, // how often it draws the pistol once clear, and its speed sideways between shots
  charge: 0.5, // how often it comes out of cover straight at the player
  opening: 0.9, // seconds until the first shot may come
  aim: 0.85, shots: 2, damage: 30, every: 4, hide: 1.4, reveal: 8.5, notice: 0.3, dodge: 1.5, cover: 5, // seconds under the player's gun before a dodge, between dodges, and between dives for cover
};
export const CHANGED: typeof THRALL = {
  leapMin: 4.5, leapMax: 11, leapChance: 0.55, leapWarning: 0.85, leapSpeed: 11, leapTime: 0.75, leapReach: 1.8,
  distance: 4,
  headless: 0.85,
  headlessLeap: true,
  crawl: 1.6, crawlDamage: 30, crawlRange: 2.4,
  bite: 30,
  size: 1.75,
  slam: 0.35, slamWarning: 1.15, slamDamage: 45,
};
/** The High Priest rules the flames of the sanctum. Seconds: for them to catch one by one as the fight begins, before the boss first takes them and between times, for them to go out one by one, and in the dark. Then to go out for good as the changed form rises. */
export const FLAMES = { kindle: 6.4, first: 5, every: [8, 12], take: 1.3, dark: [4, 6], rise: 1.6, scene: 0.35 }; // scene: how bright it is while the mask is off
/** Chosen for a whole game when it begins. Each multiplies what is normal. */
export const HARDCORE = {
  thick: 1.5, // enemies' health
  boss: 3, // the High Priest's in both forms, and the damage each limb takes
  harm: 1.5, // what every blow, bullet and falling stone does to the player
  ears: 1.4, // how far off steps are heard; farther, and one shot in the ossuary would bring everybody at once
};
export const WOUNDS = {
  limb: 90, // damage that takes any limb of the changed priest; without a leg it only crawls
  core: 1.5, // what blades do to the body once a limb is off
  stun: 3, rise: 1.6, // seconds it reels, and takes to stand up
  crawl: 6, // seconds from losing a leg until it rages, reeling included
};
/** Once in the fight the changed priest grows everything back, with a new heart, and comes on faster. It cannot die before. */
export const RAGE = { below: 0.25, speed: 1.35, recover: 0.65, leapChance: 0.8 }; // the share of its health at which it rages at the latest; then times its speed, its rest after a blow, and its leaps


/** Three hearts grow on the pillars as the High Priest changes. While they beat, little can hurt it; without them it is weaker than ever. */
export const HEARTS = {
  health: 90, radius: 0.34, height: 1.35,
  guard: [1.3, 0.5, 0.25, 0.1], // the share of damage that gets through to the boss with 0, 1, 2 and 3 of them beating
  stun: 3, // seconds it reels when one breaks
};

/** The way out: falling stone. */
export const COLLAPSE = {
  health: 60, damage: 8,
  width: 0.7, slabWidth: 1.5, // how near a stone hurts, and how much wider a slab reaches
  gravity: 9.8, loose: 0.35, // dust trickles for this long before the stone follows
  reach: 12, ahead: 1.6, // metres around a point this many seconds in front of the player
  spread: 1.1, // 1 falls thickest in the middle, 0.5 evenly everywhere
  wave: [20, 45] as const, gap: 0.05, lull: [0.8, 2] as const, // stones in a wave, seconds between them, seconds between waves
  soonest: 0.55, hurry: 120, // those times shrink to this share after so many seconds
  slabs: 0.12, grit: 0.35, shafts: 0.5, // shares that are great slabs or only grit, and what is left of it in the stairway
  open: 5, // a roof lower than this holds
  shown: 5, // no ring for what lands further away
};
export const MORALE = { waver: 0.6, waverTime: 1.1, seen: 9, fleeBelow: 0.3, flee: 0.35, fleeTime: 4 };
