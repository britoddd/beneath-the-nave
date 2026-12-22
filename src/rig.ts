// Everything specific to the chosen models. Swapping a model means changing this file only.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Kind } from './data.ts';
import type { Limb, Zone } from './rules.ts';

export type Clip = 'idle' | 'walk' | 'run' | 'slash' | 'punchL' | 'punchR' | 'kick' | 'aim' | 'shoot' | 'hit' | 'death';
export interface Models {
  bodies: Record<Kind, THREE.Object3D>;
  clips: Record<Clip, THREE.AnimationClip>;
  knife: THREE.Object3D;
  axe: THREE.Object3D;
  revolver: THREE.Object3D;
  shotgun: THREE.Object3D;
  lantern: THREE.Object3D;
}

const CLIPS: Record<Clip, string> = {
  idle: 'Idle_Sword', walk: 'Walk', run: 'Run', slash: 'Sword_Slash', punchL: 'Punch_Left', punchR: 'Punch_Right', kick: 'Kick_Right',
  aim: 'Idle_Gun_Pointing', shoot: 'Gun_Shoot', hit: 'HitRecieve', death: 'Death',
};

export const RIG = {
  contact: { slash: 0.35, punchL: 0.6, punchR: 0.6, kick: 0.5 } as Partial<Record<Clip, number>>, // fraction of the clip at which the blow lands
  weapon: 'Weapon',
  secondGrip: { rifleman: [0, -0.03, -0.38], brute: [0, -0.3, 0] } as Partial<Record<Kind, [number, number, number]>>, // where the left hand holds, on the weapon
  zones: [
    ['head', 'Head', 'Head_end', 0.15], // rounded ends, so it also covers the chin
    ['body', 'Hips', 'Chest', 0.19], // stops here, or it would cover the lower face
    ['armL', 'UpperArmL', 'LowerArmL', 0.075], ['armL', 'LowerArmL', 'WristL', 0.07],
    ['armR', 'UpperArmR', 'LowerArmR', 0.075], ['armR', 'LowerArmR', 'WristR', 0.07],
    ['legL', 'UpperLegL', 'LowerLegL', 0.11], ['legL', 'LowerLegL', 'FootL', 0.09],
    ['legR', 'UpperLegR', 'LowerLegR', 0.11], ['legR', 'LowerLegR', 'FootR', 0.09],
  ] as [zone: Zone, from: string, to: string, radius: number][],
  // the first bone is where the cut is made; the feet are separate bones in this skeleton
  cut: {
    head: ['Head'],
    armL: ['UpperArmL'], armR: ['UpperArmR'],
    legL: ['UpperLegL', 'FootL'], legR: ['UpperLegR', 'FootR'],
  } as Record<Limb, string[]>,
};

const PAINT: Record<string, number> = {
  Black: 0x15110f, Brown: 0x15110f, LightBrown: 0x33211a, Skin: 0xa58468, White: 0x0c0a09,
  Metal: 0x211f1d, Metal_Dark: 0x2c2b2a, Gold: 0x8a6424, Brown2: 0x3a281a,
  'M_PCL_Flat_Brown.Taupe': 0x4a3322, M_PCL_Flat_Grey_Light: 0x77777a, M_PCL_Flat_White: 0xa9abad,
  M_PCL_Flat_Yellow_Light: 0x5e3f24, M_PCL_Flat_Black: 0x2b2019, 'M_PCL_Flat_Red.Maroon': 0x611511,
  Grey: 0x3d2a1b, LightMetal: 0x55585e, // on the revolver: grip and barrel
};
const FLESH = 0x857d74, SPINE = 0x2e0f0d;

interface Look { cloth: number; robe: boolean; mask: 'plain' | 'slit' | 'iron' | 'maw' | 'gold'; scale: [x: number, y: number, z: number]; paint?: Record<string, number> }
const LOOKS: Record<Kind, Look> = {
  cultist: { cloth: 0x381a16, robe: true, mask: 'plain', scale: [1, 1, 1] },
  rifleman: { cloth: 0x6b6a50, robe: true, mask: 'slit', scale: [1, 1.02, 1] },
  brute: { cloth: 0x3a302a, robe: true, mask: 'iron', scale: [1.42, 1.2, 1.42], paint: { Metal: 0x4c4742 } },
  thrall: { cloth: 0x2a1512, robe: false, mask: 'maw', scale: [1, 1.06, 1], paint: { Skin: FLESH, Black: 0x1f1714, LightBrown: 0x4a3f38, Gold: 0x1f1714 } },
  priest: { cloth: 0x4a0d10, robe: true, mask: 'gold', scale: [1.04, 1.07, 1.04], paint: { Black: 0x2a0f10, Metal: 0x6b4f1e } },
  changed: { cloth: 0x4a0d10, robe: false, mask: 'maw', scale: [1.95, 1.75, 1.95], paint: { Skin: FLESH, Black: 0x4a0d10, LightBrown: 0x3a1512, Gold: 0x8a6424 } },
};

// Flat colours live in the vertices, so a whole body is one mesh and one draw call.
const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
const bodies = material.clone();
bodies.color.setScalar(1.8); // they catch more light than stone does, or dark robes would vanish in dark rooms

function coloured(source: THREE.BufferGeometry, color: number, skinned: boolean): THREE.BufferGeometry {
  const s = source.index ? source.toNonIndexed() : source;
  const g = new THREE.BufferGeometry();
  const n = s.attributes.position.count;
  const c = new THREE.Color(color), colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  const position = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) position[i * 3 + k] = s.attributes.position.getComponent(i, k);
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (skinned) {
    const index = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) {
      index[i] = s.attributes.skinIndex.getComponent(i >> 2, i & 3);
      weight[i] = s.attributes.skinWeight.getComponent(i >> 2, i & 3);
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  }
  return g;
}

/** Any group of plain meshes as one coloured mesh. */
function flatten(root: THREE.Object3D): THREE.Mesh {
  root.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshLambertMaterial;
    parts.push(coloured(o.geometry, PAINT[m.name] ?? m.color.getHex(), false).applyMatrix4(o.matrixWorld));
  });
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

type Part = [w: number, h: number, d: number, x: number, y: number, z: number, color: number, tiltX?: number];
function blocks(parts: Part[], tubes: [radius: number, length: number, x: number, y: number, z: number, color: number][] = [], more: THREE.Mesh[] = []): THREE.Mesh {
  const g = new THREE.Group();
  if (more.length) g.add(...more);
  for (const [w, h, d, x, y, z, color, tilt] of parts) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
    m.position.set(x, y, z);
    m.rotation.x = tilt ?? 0;
    g.add(m);
  }
  for (const [r, l, x, y, z, color] of tubes) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 7), new THREE.MeshLambertMaterial({ color }));
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z);
    g.add(m);
  }
  return flatten(g);
}
const WOOD = 0x4d3019, STEEL = 0x45484d, BRIGHT = 0x8f9398, LEATHER = 0x241a14;

// built pointing along -Z, the way the player looks
const makeKnife = () => {
  const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([[0.04, 0.017], [0.19, 0.017], [0.275, -0.004], [0.24, -0.016], [0.2, -0.021], [0.04, -0.019]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.007, bevelEnabled: false }), new THREE.MeshLambertMaterial({ color: BRIGHT }));
  blade.rotation.y = Math.PI / 2;
  blade.position.x = -0.0035;
  return blocks([
    [0.028, 0.034, 0.12, 0, 0, 0.03, LEATHER], [0.05, 0.05, 0.014, 0, 0, -0.035, STEEL],
  ], [], [blade]);
};
const makeShotgun = () => blocks([
  [0.045, 0.07, 0.16, 0, -0.005, 0, STEEL], [0.042, 0.09, 0.3, 0, -0.06, 0.2, WOOD, 0.28],
  [0.055, 0.035, 0.24, 0, -0.022, -0.23, WOOD], [0.006, 0.012, 0.012, 0, 0.04, -0.66, BRIGHT], [0.01, 0.03, 0.03, 0, -0.055, 0.02, STEEL],
], [[0.0165, 0.62, -0.0175, 0.015, -0.37, STEEL], [0.0165, 0.62, 0.0175, 0.015, -0.37, STEEL]]);
const makeRifle = () => blocks([
  [0.04, 0.06, 0.55, 0, -0.015, -0.2, WOOD], [0.04, 0.1, 0.32, 0, -0.06, 0.24, WOOD, 0.22],
  [0.03, 0.04, 0.2, 0, 0.025, 0, STEEL], [0.07, 0.014, 0.014, 0.04, 0.03, 0.05, BRIGHT],
], [[0.013, 0.8, 0, 0.022, -0.5, STEEL]]);
// built pointing along -Y, the way this skeleton holds a sword
const makeHammer = () => blocks([[0.045, 1.05, 0.045, 0, -0.3, 0, WOOD], [0.17, 0.17, 0.34, 0, -0.84, 0, STEEL], [0.19, 0.05, 0.05, 0, -0.84, 0.15, BRIGHT], [0.19, 0.05, 0.05, 0, -0.84, -0.15, BRIGHT]]);

const makeBlade = () => blocks([[0.035, 0.16, 0.035, 0, 0, 0, LEATHER], [0.03, 0.03, 0.16, 0, -0.09, 0, 0x8a6424], [0.012, 0.42, 0.05, 0, -0.3, 0, BRIGHT], [0.01, 0.16, 0.03, 0, -0.57, 0.008, BRIGHT, 0.12]]);
const makePistol = () => blocks([[0.028, 0.045, 0.2, 0, 0.03, -0.1, STEEL], [0.03, 0.12, 0.05, 0, -0.03, 0.02, WOOD, 0.25]]);
const makeLantern = () => blocks([[0.13, 0.03, 0.13, 0, 0.015, 0, STEEL], [0.09, 0.15, 0.09, 0, 0.105, 0, 0xffc070], [0.12, 0.03, 0.12, 0, 0.195, 0, STEEL], [0.02, 0.05, 0.08, 0, 0.23, 0, STEEL]]);

// this model's bind pose lies on its back in centimetres; the matrix turns upright metres into it
const toModel = new THREE.Matrix4().set(100, 0, 0, 0, 0, 0, 100, 0, 0, -100, 0, 0, 0, 0, 0, 1).invert();

/** A skirt that follows hips, thighs and shins, built in the skeleton's bind pose. */
function robeGeometry(skeleton: THREE.Skeleton, color: number): THREE.BufferGeometry {
  const at = (name: string) => {
    const i = skeleton.bones.findIndex((b) => b.name === name);
    if (i < 0) throw new Error(`Model has no bone called ${name}`);
    return { i, p: new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[i].clone().invert()).applyMatrix4(toModel.clone().invert()) };
  };
  const hips = at('Hips'), waist = at('Abdomen');
  const thigh = [at('UpperLegL'), at('UpperLegR')], shin = [at('LowerLegL'), at('LowerLegR')];
  const middle = thigh[0].p.clone().add(thigh[1].p).multiplyScalar(0.5);
  const top = hips.p.y + 0.16, hem = 0.17, knee = shin[0].p.y;
  const rows = 9, sides = 14;
  const position: number[] = [], skinIndex: number[] = [], skinWeight: number[] = [], index: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const down = r / rows, y = top + (hem - top) * down;
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const x = Math.sin(a), z = Math.cos(a);
      const ragged = r === rows ? ((s * 7) % 5) * 0.022 : 0;
      position.push(middle.x + x * (0.165 + 0.15 * down), y + ragged, middle.z + z * (0.13 + 0.17 * down));
      const leg = 1 - THREE.MathUtils.smoothstep(y, middle.y - 0.3, middle.y + 0.02);
      const low = (1 - THREE.MathUtils.smoothstep(y, knee - 0.12, knee + 0.12)) * 0.85;
      const left = THREE.MathUtils.smoothstep(x, -0.6, 0.6);
      const near = left >= 0.5 ? 0 : 1;
      // four influences: hips, both thighs, and the nearer shin
      const w = [1 - leg, leg * left, leg * (1 - left), 0];
      w[3] = w[1 + near] * low;
      w[1 + near] -= w[3];
      skinIndex.push(y > hips.p.y + 0.08 ? waist.i : hips.i, thigh[0].i, thigh[1].i, shin[near].i);
      skinWeight.push(...w);
      if (r < rows && s < sides) {
        const k = r * (sides + 1) + s;
        index.push(k, k + sides + 1, k + 1, k + 1, k + sides + 1, k + sides + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  g.setIndex(index);
  return coloured(g.applyMatrix4(toModel), color, true);
}

function makeMask(kind: Look['mask']): THREE.Mesh {
  const g = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    g.add(m);
    return m;
  };
  if (kind === 'iron') {
    add(new THREE.CylinderGeometry(0.125, 0.14, 0.31, 9), 0x3b3835, 0, 0.02, -0.06);
    add(new THREE.BoxGeometry(0.17, 0.018, 0.03), 0x050303, 0, 0.05, 0.068);
    for (const x of [-0.04, 0, 0.04]) add(new THREE.BoxGeometry(0.012, 0.07, 0.03), 0x050303, x, -0.05, 0.068);
  } else if (kind === 'gold') { // a calm face, with rays
    add(new THREE.SphereGeometry(0.105, 10, 8, 0, Math.PI), 0xa67a2c, 0, 0, 0, 0.95, 1.4, 0.75);
    for (const x of [-0.036, 0.036]) add(new THREE.BoxGeometry(0.036, 0.01, 0.03), 0x050303, x, 0.024, 0.064);
    for (let i = -3; i <= 3; i++) add(new THREE.ConeGeometry(0.012, 0.16, 4), 0xa67a2c, Math.sin(i * 0.36) * 0.17, Math.cos(i * 0.36) * 0.2, -0.01).rotation.z = -i * 0.36;
  } else if (kind === 'maw') { // the face has closed over and split again from brow to chin
    add(new THREE.SphereGeometry(0.115, 10, 9), FLESH, 0, 0.02, -0.07, 0.98, 1.38, 1.25);
    add(new THREE.SphereGeometry(0.05, 6, 8), 0x120303, 0, -0.005, 0.045, 0.75, 2.3, 0.75);
    for (let i = 0; i < 6; i++) for (const side of [-1, 1]) {
      add(new THREE.ConeGeometry(0.009, 0.05, 4), 0xb5aa93, side * (0.034 - Math.abs(i - 2.5) * 0.006), 0.085 - i * 0.037, 0.075).rotation.z = side * 1.7;
    }
  } else {
    add(new THREE.SphereGeometry(0.1, 9, 7, 0, Math.PI), kind === 'plain' ? 0x8d836c : 0x6b665c, 0, 0, 0, 0.92, 1.3, 0.72);
    if (kind === 'slit') add(new THREE.BoxGeometry(0.12, 0.014, 0.05), 0x050303, 0, 0.025, 0.055);
    else for (const x of [-0.036, 0.036]) add(new THREE.SphereGeometry(0.018, 6, 5), 0x050303, x, 0.022, 0.066, 1.15, 0.8, 0.6).rotation.z = x * 9;
  }
  return flatten(g);
}

/** Spines and claws: what the Foundation does to people. */
function addGrowths(root: THREE.Object3D): void {
  const spike = (bone: string, x: number, y: number, z: number, length: number, tiltX: number, tiltZ: number, color: number) => {
    const m = flatten(new THREE.Mesh(new THREE.ConeGeometry(length * 0.16, length, 5), new THREE.MeshLambertMaterial({ color })));
    m.position.set(x, y, z);
    m.rotation.set(tiltX, 0, tiltZ);
    root.updateMatrixWorld(true);
    root.getObjectByName(bone)!.attach(m);
  };
  for (let i = 0; i < 5; i++) spike('Chest', (i % 2 ? 0.05 : -0.06), 1.24 + i * 0.055, -0.09, 0.2 + (i % 3) * 0.07, -2 + i * 0.12, (i % 2 ? -0.35 : 0.35), SPINE);
  spike('Head', 0.05, 1.8, 0.06, 0.16, -0.5, -0.4, SPINE);
  for (const side of ['L', 'R'] as const) {
    const wrist = root.getObjectByName(`Wrist${side}`)!.getWorldPosition(new THREE.Vector3());
    for (let i = 0; i < 3; i++) spike(`Middle1${side}`, wrist.x, wrist.y - 0.14, wrist.z + (i - 1) * 0.035, 0.2, Math.PI + (i - 1) * 0.18, 0, 0xb5aa93);
  }
}

function makeBody(kind: Kind, base: THREE.Object3D, clips: Record<Clip, THREE.AnimationClip>, sickle: THREE.Object3D): THREE.Object3D {
  const look = LOOKS[kind];
  const monster = kind === 'thrall' || kind === 'changed';
  const root = clone(base);
  const skins: THREE.SkinnedMesh[] = [];
  root.traverse((o) => { if (o instanceof THREE.SkinnedMesh) skins.push(o); });
  const { skeleton } = skins.reduce((a, b) => (b.skeleton.bones.length > a.skeleton.bones.length ? b : a));
  const parts: THREE.BufferGeometry[] = [];
  for (const o of skins) {
    const name = (o.material as THREE.Material).name, head = o.name.startsWith('Medieval_Head');
    const hood = head && name === 'DarkBrown';
    if (monster && (hood || (head && name !== 'Skin') || name === 'Metal')) continue;
    const emptyHood = head && name === 'Skin' && !monster && kind !== 'priest'; // no face behind a mask
    const color = emptyHood ? 0x0c0a09 : (look.paint?.[name] ?? (name === 'DarkBrown' ? look.cloth : PAINT[name] ?? 0x888888));
    const g = coloured(o.geometry, color, true);
    const map = o.skeleton.bones.map((b) => skeleton.bones.indexOf(b));
    const si = g.attributes.skinIndex as THREE.BufferAttribute;
    for (let i = 0; i < si.array.length; i++) {
      const to = map[si.array[i]];
      if (to < 0 && g.attributes.skinWeight.getComponent(i >> 2, i & 3) > 0) throw new Error('Model parts use different skeletons');
      si.array[i] = Math.max(0, to);
    }
    parts.push(g);
  }
  if (look.robe) parts.push(robeGeometry(skeleton, look.cloth));
  const body = new THREE.SkinnedMesh(mergeGeometries(parts), bodies);
  body.geometry.computeVertexNormals();
  body.name = 'Body mesh';
  skins[0].parent!.add(body);
  body.bind(skeleton, new THREE.Matrix4());
  for (const o of skins) o.removeFromParent();

  const mask = makeMask(look.mask);
  mask.name = 'Mask';
  mask.position.set(-0.013, 1.625, 0.178);
  root.updateMatrixWorld(true);
  root.getObjectByName('Head')!.attach(mask);

  const sword = root.getObjectByName('Sword')!;
  const grip = new THREE.Object3D(); // the sword's own mesh is left behind
  grip.position.copy(sword.position);
  grip.quaternion.copy(sword.quaternion);
  grip.scale.copy(sword.scale);
  sword.parent!.add(grip);
  sword.removeFromParent();
  const weapon = monster ? new THREE.Group() : kind === 'cultist' ? flatten(sickle) : kind === 'brute' ? makeHammer() : kind === 'priest' ? makeBlade() : makeRifle();
  weapon.name = RIG.weapon;
  weapon.scale.setScalar(kind === 'cultist' ? 0.0125 : 0.01);
  if (kind === 'cultist') weapon.rotation.x = Math.PI;
  grip.add(weapon);
  if (kind === 'priest') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.006, 5, 10), new THREE.MeshBasicMaterial({ color: 0xd07800 }));
    ring.name = 'Ring';
    const finger = root.getObjectByName('Middle1R')!;
    ring.scale.setScalar(1 / finger.getWorldScale(new THREE.Vector3()).x);
    const holder = new THREE.Group(); // keeps the bone's scale out of the way
    holder.scale.copy(ring.scale);
    ring.scale.setScalar(1);
    holder.add(ring);
    finger.add(holder);
  }
  const gun = kind === 'rifleman' ? weapon : kind === 'priest' ? makePistol() : undefined;
  if (gun && gun !== weapon) { gun.name = 'Pistol'; gun.scale.setScalar(0.01); gun.visible = false; grip.add(gun); }
  if (gun) {
    // level the barrel for the moment it is aimed, whatever the hand is doing
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(clips.aim).play();
    mixer.update(0.1);
    root.updateMatrixWorld(true);
    gun.quaternion.copy(grip.getWorldQuaternion(new THREE.Quaternion()).invert()).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)));
    mixer.stopAllAction();
  }
  if (monster) {
    addGrowths(root);
    for (const n of ['LowerArmL', 'LowerArmR']) root.getObjectByName(n)!.scale.set(0.9, 1.35, 0.9);
  }
  if (kind === 'changed') { // the open chest, seen once a limb is gone
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.085, 0), new THREE.MeshBasicMaterial({ color: 0xff3a1c, fog: false }));
    core.name = 'Core';
    core.position.set(0, 1.3, 0.13);
    core.visible = false;
    root.updateMatrixWorld(true);
    root.getObjectByName('Chest')!.attach(core);
  }
  const wrap = new THREE.Group();
  root.scale.set(...look.scale);
  wrap.add(root);
  return wrap;
}

export async function loadModels(): Promise<Models> {
  const loader = new GLTFLoader();
  const [person, sickle, axe, revolver] = await Promise.all(['cultist', 'sickle', 'axe', 'revolver'].map((n) => loader.loadAsync(`${import.meta.env.BASE_URL}models/${n}.glb`)));
  const clips = {} as Record<Clip, THREE.AnimationClip>;
  for (const [key, name] of Object.entries(CLIPS) as [Clip, string][]) {
    const clip = person.animations.find((a) => a.name.endsWith(`|${name}`));
    if (!clip) throw new Error(`Model has no animation called ${name}`);
    clip.tracks = clip.tracks.filter((t) => !t.name.endsWith('.scale')); // severed bones must stay shrunk
    clips[key] = clip;
  }
  axe.scene.rotation.y = Math.PI; // it comes with its spike in front
  const body = (kind: Kind) => makeBody(kind, person.scene, clips, sickle.scene);
  return {
    bodies: { cultist: body('cultist'), rifleman: body('rifleman'), brute: body('brute'), thrall: body('thrall'), priest: body('priest'), changed: body('changed') },
    clips, knife: makeKnife(), axe: flatten(axe.scene), revolver: flatten(revolver.scene), shotgun: makeShotgun(), lantern: makeLantern(),
  };
}
