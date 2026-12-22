// What is in the temple: doors, things to pick up, enemies and stages. No graphics, so it can be tested.
import { BANDAGE, PICKUPS, REVOLVER, SHOTGUN, type Kind } from './data.ts';
import type { Area, Box } from './layout.ts';

export type ItemKind = 'knife' | 'axe' | 'revolver' | 'shotgun' | 'rounds' | 'shells' | 'bandage' | 'key' | 'seal' | 'note' | 'lantern';
export interface Item { id: string; kind: ItemKind; stage: number; at: [x: number, y: number, z: number]; label: string; count: number; turn: number }
export interface Door { id: string; box: Box; label: string; stage?: number; needs: string[]; refusal: string }
export interface Stage { area: Area; name: string; objective: string; at: [x: number, z: number, yaw: number]; foes: [kind: Kind, x: number, z: number, turn: number][]; relief: [x: number, y: number, z: number] }

const NORTH = 0, EAST = -Math.PI / 2, WEST = Math.PI / 2, SOUTH = Math.PI; // for the player
const toNorth = Math.PI, toEast = Math.PI / 2, toWest = -Math.PI / 2, toSouth = 0; // for enemies

export const STAGES: Stage[] = [
  { area: 'cells', name: 'The Cells', objective: 'Get out of the cells', at: [-29.4, 37.5, EAST], relief: [-23.5, 0, 38], foes: [['cultist', -14.4, 33.3, toNorth]] },
  { area: 'crypt', name: 'The Crypt', objective: 'Find a way up through the crypt', at: [-24, 25, NORTH], relief: [-24.6, 0, 22], foes: [['cultist', -13.4, 14, toWest], ['cultist', -17.4, 21.4, toNorth]] },
  { area: 'nave', name: 'The Nave', objective: 'Find a way out of the nave', at: [-8.9, 15, EAST], relief: [-7.4, 0, 12.6], foes: [['cultist', 0, 5, toNorth], ['cultist', 6.6, -3.5, toSouth], ['rifleman', -6.6, -14, toSouth], ['rifleman', 6.6, -18, toSouth], ['brute', 0, -13, toNorth]] },
  { area: 'library', name: 'The Library', objective: 'Search the library for a seal and a key', at: [-9.4, -5, WEST], relief: [-11, 0, -7.4], foes: [['rifleman', -16.6, 1.8, toEast], ['brute', -22, -5, toWest]] },
  { area: 'ossuary', name: 'The Ossuary', objective: 'Take the second seal from the ossuary', at: [9.8, 1, EAST], relief: [12, 0, 6.6], foes: [['cultist', 13, -11.5, toWest], ['thrall', 18.5, -9, toSouth], ['thrall', 18.5, 5.6, toNorth], ['thrall', 25, 0.6, toNorth], ['thrall', 23.5, -10, toSouth]] },
  { area: 'sanctum', name: 'The Sanctum', objective: 'Get past the High Priest', at: [0, -22.3, NORTH], relief: [-1.4, 0, -24.4], foes: [['priest', 0, -39.5, toNorth]] },
  { area: 'ascent', name: 'The Way Up', objective: 'Run for the great doors', at: [0, -36, SOUTH], relief: [1.5, 0, -30], foes: [] },
];
export const [CELLS, CRYPT, NAVE, LIBRARY, OSSUARY, SANCTUM, ESCAPE] = STAGES.keys() as Iterable<number> as number[];

const door = (id: string, minX: number, minZ: number, maxX: number, maxZ: number, top: number, label: string, more: Partial<Door> = {}): Door =>
  ({ id, label, needs: [], refusal: 'It will not open', ...more, box: { minX, minZ, maxX, maxZ, base: 0, top, look: 'door', area: 'cells' } });

export const DOORS: Door[] = [
  door('cell', -25.6, 37, -25.4, 39, 2.2, 'Try the door', { needs: ['lantern'] }),
  door('crypt', -25, 26, -23, 26.2, 2.4, 'Open the gate', { stage: CRYPT, needs: ['knife', 'guardKey'], refusal: 'Locked. The guard must have the key' }),
  door('nave', -9.8, 14, -9.6, 16, 2.6, 'Open the door', { stage: NAVE, needs: ['axe'] }),
  door('library', -9, -6, -8.8, -4, 2.6, 'Open the library', { stage: LIBRARY, needs: ['revolver'] }),
  door('ossuary', 9, 0, 9.2, 2, 2.6, 'Unlock the ossuary', { stage: OSSUARY, needs: ['shotgun', 'ossuaryKey'], refusal: 'Locked. It needs a bone key' }),
  door('sanctum', -2, -21.4, 2, -21.1, 3.2, 'Set the two seals', { stage: SANCTUM, needs: ['seal1', 'seal2'], refusal: 'Two round hollows, cut to hold seals' }),
  door('great', -2, 20.3, 2, 20.6, 3.4, 'Try the great doors', { needs: ['ellis'], refusal: 'Barred from the outside. There must be another way, past the sealed door' }),
];

const item = (stage: number, id: string, kind: ItemKind, at: Item['at'], label: string, more: Partial<Item> = {}): Item =>
  ({ id, kind, stage, at, label, turn: 0, count: kind === 'rounds' ? PICKUPS.rounds : kind === 'shells' ? PICKUPS.shells : kind === 'revolver' ? PICKUPS.inRevolver : kind === 'shotgun' ? PICKUPS.inShotgun : 1, ...more });

export const ITEMS: Item[] = [
  item(CELLS, 'lantern', 'lantern', [-26.5, 0.72, 36.5], 'Take the lantern'),
  item(CELLS, 'knife', 'knife', [-22.45, 0.72, 38.1], 'Take the knife', { turn: 0.7 }),
  item(CELLS, 'guardKey', 'key', [-14.5, 0.87, 32], 'Take the key'),
  item(CELLS, 'complaint', 'note', [-14.5, 0.87, 31.1], 'Read the guard\'s complaint'),
  item(CELLS, 'bandage1', 'bandage', [-28.4, 0.47, 30.7], 'Take the bandage'),

  item(CRYPT, 'axe', 'axe', [-27.5, 1.06, 11.4], 'Take the axe', { turn: 1.4 }),
  item(CRYPT, 'mason', 'note', [-23, 0.92, 13], 'Read the mason\'s record'),
  item(CRYPT, 'bandage2', 'bandage', [-12, 0, 11], 'Take the bandage'),

  item(NAVE, 'revolver', 'revolver', [-6.7, 1.06, 18.6], 'Take the revolver', { turn: 0.4 }),
  item(NAVE, 'rounds1', 'rounds', [3.2, 1.07, -16.5], 'Take the rounds'),
  item(NAVE, 'hymn', 'note', [2.4, 0.87, 5], 'Read the hymn sheet'),
  item(NAVE, 'bandage3', 'bandage', [7.3, 0, 18.8], 'Take the bandage'),
  item(NAVE, 'bandage4', 'bandage', [-7.2, 0, -18.8], 'Take the bandage'),

  item(LIBRARY, 'shotgun', 'shotgun', [-25.6, 0.96, -5], 'Take the shotgun', { turn: 0.15 }),
  item(LIBRARY, 'shells1', 'shells', [-24.9, 0.92, 1.35], 'Take the shells'),
  item(LIBRARY, 'ossuaryKey', 'key', [-25.6, 0.92, 1.35], 'Take the bone key'),
  item(LIBRARY, 'seal1', 'seal', [-25.6, 1.07, -13.4], 'Take the first seal'),
  item(LIBRARY, 'sermon', 'note', [-25.6, 0.92, -4.1], 'Read the sermon draft'),
  item(LIBRARY, 'rounds2', 'rounds', [-11, 0, 2.2], 'Take the rounds'),
  item(LIBRARY, 'bandage5', 'bandage', [-11, 0, -14.2], 'Take the bandage'),

  item(OSSUARY, 'diary', 'note', [12, 0.92, -5], 'Read the follower\'s diary'),
  item(OSSUARY, 'shells2', 'shells', [18.5, 0.92, -3], 'Take the shells'),
  item(OSSUARY, 'bandage6', 'bandage', [20.2, 0, 7.2], 'Take the bandage'),
  item(OSSUARY, 'seal2', 'seal', [24.5, 1.07, -14.6], 'Take the second seal'),
  item(OSSUARY, 'bandage7', 'bandage', [26.2, 0, -15.2], 'Take the bandage'),

  item(SANCTUM, 'unsent', 'note', [0, 0, -38], 'Read the letter'), // falls where the High Priest dies; reading it begins the escape
  item(SANCTUM, 'arenaRounds', 'rounds', [-11, 0, -34], 'Take the rounds', { count: PICKUPS.arenaRounds }),
  item(SANCTUM, 'arenaShells', 'shells', [11, 0, -34], 'Take the shells', { count: PICKUPS.arenaShells }),
  item(SANCTUM, 'bandage8', 'bandage', [11, 0, -42.8], 'Take the bandage'),
];

/** Things the stage before should have been left with, for starting anywhere while testing. */
export const before = (stage: number) => ({
  taken: ITEMS.filter((i) => i.stage < stage && i.kind !== 'note').map((i) => i.id),
  open: DOORS.filter((d) => d.id === 'cell' ? stage > CELLS : d.id === 'great' ? stage === ESCAPE : d.stage! <= stage).map((d) => d.id),
});

// ---- saving (LV-1, TE-4)

/** Everything held on arrival at a stage. Weapons, keys and seals are simply things taken. Only games begun at the start have a run, for the leaderboard: `at` holds how long it had taken by the end of each stage. Hardcore is chosen with a new game and stays (HARDCORE). */
export interface Save { stage: number; health: number; bandages: number; revolver: [loaded: number, spare: number]; shotgun: [loaded: number, spare: number]; taken: string[]; open: string[]; run?: { seconds: number; deaths: number; at?: number[] }; hardcore?: boolean }

export function newSave(stage = 0, hardcore = false): Save {
  const { taken, open } = before(stage);
  if (stage === ESCAPE) taken.push('ellis');
  const some = stage > NAVE ? 4 : 0; // when testing from a later stage, about what a player would have left
  return { stage, health: 100, bandages: stage ? 1 : 0, revolver: stage > NAVE ? [6, some] : [0, 0], shotgun: stage > LIBRARY ? [2, 2] : [0, 0], taken, open, ...(stage ? {} : { run: { seconds: 0, deaths: 0, at: [] } }), ...(hardcore && { hardcore }) };
}

/** A missing or damaged save gives nothing, and the game starts anew. */
export function parseSave(text: string | null): Save | undefined {
  try {
    const s = JSON.parse(text ?? '') as Save;
    const whole = (n: unknown, max: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;
    const gun = (g: unknown, loaded: number, spare: number) => Array.isArray(g) && g.length === 2 && whole(g[0], loaded) && whole(g[1], spare);
    const list = (l: unknown) => Array.isArray(l) && l.every((v) => typeof v === 'string');
    const good = whole(s.stage, STAGES.length - 1) && s.health > 0 && s.health <= 100 && whole(s.bandages, BANDAGE.max)
      && gun(s.revolver, REVOLVER.capacity, REVOLVER.maxSpare) && gun(s.shotgun, SHOTGUN.capacity, SHOTGUN.maxSpare) && list(s.taken) && list(s.open)
      && (s.hardcore === undefined || typeof s.hardcore === 'boolean')
      && (s.run === undefined || (s.run?.seconds >= 0 && whole(s.run.deaths, 1e5) && (s.run.at === undefined || (Array.isArray(s.run.at) && s.run.at.length === s.stage && s.run.at.every((t) => whole(t, 1e7))))));
    return good ? s : undefined;
  } catch { return undefined; }
}

/** What to do next (LV-4). */
export function objective(stage: number, has: (id: string) => boolean): string {
  if (stage === CELLS) return !has('lantern') ? 'Take the lantern' : !has('knife') ? 'Get out, and take the knife from the crate across from your cell' : has('guardKey') ? 'Unlock the gate at the north end of the corridor' : 'Find the key to the gate. The guardroom is to the east';
  if (stage === CRYPT) return has('axe') ? 'Leave by the door in the east wall' : 'Find something better than a knife. Candles burn on an altar to the north';
  if (stage === NAVE && !has('revolver')) return 'Something was left on the lectern in the south-west corner of the nave';
  if (stage === NAVE) return 'The great doors are barred. Try the library, through the west wall';
  if (stage === LIBRARY && !has('shotgun')) return 'Something was left on the desk by the west wall';
  if (stage === LIBRARY && has('seal1') && has('ossuaryKey')) return 'Cross the nave and unlock the ossuary, in the east wall';
  if (stage === OSSUARY && has('seal2')) return 'Set both seals in the great stone door at the north end of the nave';
  if (stage === SANCTUM && has('ellis')) return 'Read the letter that fell beside the body';
  return STAGES[stage].objective;
}

// ---- words

/** Said at a door by somebody about to leave one of these behind. */
export const MISSING: Record<string, string> = {
  lantern: 'It is black out there. Take the lantern first',
  knife: 'Not with empty hands. There was a knife on the crate across from your cell',
  axe: 'Not with only a knife. Something was left on the altar',
  revolver: 'Something was left for you on the lectern, by the door you came in',
  shotgun: 'Something was left for you on the library desk',
};

/** Shown when something is first picked up. */
export const HINTS: Record<string, string> = {
  lantern: 'L: put the lantern out or light it. Guards see its light from further away',
  knife: 'Left mouse: stab. Ctrl: crouch. A person who has not noticed you dies at the first stab',
  axe: 'Hold the left mouse until the axe is drawn back, then let go. Right mouse just before a blow lands: parry',
  revolver: 'Right mouse: aim. R: reload. Everyone hears a shot',
  shotgun: 'Best within five metres. It takes off arms and legs',
  bandage1: 'Q: use a bandage. It takes three seconds',
};

/** Under 80 words each (LV-5). Nobody's gender is given (ST-6), and the thing below has no known name (ST-5). */
export const LETTER = `You were right about this place and I was too proud to write it.

They do not let us leave. I hear them deciding things about me. I still have my ring. Tell me you still have yours.

Come by the north road, and come alone. If you come with others they will hide me where you cannot find me.

I know what I am asking. You never could leave a door shut.

Ellis`;
export const NOTES: Record<string, { title: string; text: string }> = {
  complaint: { title: 'A guard\'s complaint', text: `To whoever keeps the rota.

I was told to leave the new one's door off the bolt tonight. I asked was that a mistake and was told to face the wall and mind my table.

There is a good knife missing from the kitchen, and I have seen it lying in the empty cell. I did not touch it, as told.

I would like this written down, in case it is me they blame.` },
  mason: { title: 'From the mason\'s record, 1871', text: `Ninth week. Struck no bedrock. What we struck is warm, and the frost does not lie on it.

Two men swear it knocks. I put my ear down to shame them, and counted. Slow. Forty to the hour.

There was a fight over wages at noon and a man was cut badly. After that I counted ninety.

We have been told to build on it regardless.` },
  hymn: { title: 'Hymn sheet', text: `We are built upon it,
stone on stone on bone.
We are built upon it,
and we do not build alone.

Lay no quiet lamb here,
bring no folded hand.
Only what will not lie down
will teach the floor to stand.` },
  sermon: { title: 'A sermon, much corrected', text: `It does not stir for those who lie down.

A hundred years we gave it the willing, and it slept. They went like lambs, and it does not know what a lamb is.

It must be somebody who will not stop. Somebody who will open every door. We shall not drag them to it. We need only leave the doors.

(The handwriting is familiar. You have a letter in the same hand.)` },
  diary: { title: 'A follower\'s diary', text: `Tuesday. My teeth are coming through in new places. I was afraid until the singing.

Friday. Cut my arm on the shelf and it did not seem to be my arm.

Sunday. Somebody asked my name today and I was so happy, because I had to think.

I do not sleep now but I am never alone. I can feel it turn over, below. Thank you. Thank you. Thank you.` },
  unsent: { title: 'A letter, never sent', text: `By the time you read this you will have done it, and you will be good at it. You always were.

I am sorry about the cell. I am sorry about the guards, who were not told. I am not sorry for the rest.

It wants the last blow to be from somebody who loved me. I could think of only one.

Do not stop now. I left everything open for you.

Ellis` },
};

/** Wall torches, and candles beside the weapons somebody left out for you. */
export const LIGHTS: [x: number, y: number, z: number, power: number][] = [
  [-26.25, 1.02, 36.25, 0.5], [-22.3, 2, 36, 1], [-24.7, 2, 29.5, 1], [-13.3, 2, 35.5, 1],
  [-26.6, 1.25, 11.2, 0.45], [-28.4, 1.25, 11.2, 0.45], [-18.7, 2.2, 17, 1], [-11.3, 2.2, 12.5, 1],
  ...[17, 7, -3, -13].flatMap((z): [number, number, number, number][] => [[-7.7, 2.6, z, 2], [7.7, 2.6, z - 3, 2]]),
  [-6.2, 1.25, 18.8, 0.45], [-2.4, 2.6, -19.7, 1.4], [2.4, 2.6, -19.7, 1.4],
  [-10.3, 2.4, -9, 1], [-26.7, 2.4, -8, 1], [-22, 2.4, 2.7, 1], [-26, 1.15, -6, 0.45],
  [14.7, 2.2, 5, 1], [11.3, 2.2, -13, 0.7], [20.7, 2.2, -6, 0.7], [22.3, 2.2, -14, 0.8],
  ...[-37, -31, -26].flatMap((z): [number, number, number, number][] => [[-11.7, 2.6, z, 1.4], [11.7, 2.6, z, 1.4]]), [-3, 1.3, -42.3, 0.6], [3, 1.3, -42.3, 0.6],
  [-1.7, 2.4, 26, 1], [12, 3.6, 27.3, 1], [21.7, 4, 32, 1], [16, 5.4, 43.7, 1], [2, 7, 41.3, 1],
];
