// The list of weapons on the right of the screen. Its pictures are drawn once from the models themselves.
import * as THREE from 'three';
import { bound, keyName } from './controls.ts';
import type { Player, Weapon } from './player.ts';
import type { Models } from './rig.ts';

const SLOTS: { key: string; name: string; weapon?: Weapon }[] = [
  { key: '1', name: 'Knife', weapon: 'knife' }, { key: '2', name: 'Axe', weapon: 'axe' }, { key: '3', name: 'Revolver', weapon: 'revolver' }, { key: '4', name: 'Shotgun', weapon: 'shotgun' },
  { key: 'Q', name: 'Bandage' }, { key: 'L', name: 'Lantern' },
];

export class Hotbar {
  private rows: { row: HTMLElement; label: HTMLElement; count: HTMLElement }[];
  private shown = '';

  constructor(renderer: THREE.WebGLRenderer, models: Models) {
    const root = document.getElementById('hotbar')!;
    this.rows = SLOTS.map(({ key, name, weapon }) => {
      const row = document.createElement('div'), label = document.createElement('b'), count = document.createElement('span');
      const middle = document.createElement('i');
      if (weapon) middle.append(picture(renderer, models[weapon as 'knife']));
      middle.append(name);
      row.append(label, middle, count);
      row.dataset.key = `${weapon ? 'Digit' : 'Key'}${key}`; // for thumbs
      if (!weapon) row.className = 'small';
      root.append(row);
      return { row, label, count };
    });
    this.name();
  }

  /** Writes the player's own keys on it. */
  name(): void { for (const { row, label } of this.rows) label.textContent = keyName(bound.get(row.dataset.key!)!); }

  /** Touches the page only when something has changed. */
  show({ weapon, owned, guns, fighter, taken, lit }: Player): void {
    const now = [weapon, owned, guns.revolver.loaded, guns.revolver.spare, guns.shotgun.loaded, guns.shotgun.spare, fighter.bandages, taken.has('lantern'), lit].join();
    if (now === this.shown) return;
    this.shown = now;
    SLOTS.forEach((slot, i) => {
      const { row, count } = this.rows[i], w = slot.weapon, gun = w === 'revolver' || w === 'shotgun' ? guns[w] : undefined;
      const have = w ? owned.includes(w) : slot.key === 'Q' ? fighter.bandages > 0 : taken.has('lantern');
      row.classList.toggle('none', !have);
      row.classList.toggle('held', w === weapon || (slot.key === 'L' && lit));
      row.classList.toggle('out', !!gun && have && gun.loaded + gun.spare === 0);
      count.textContent = !have ? '' : gun ? String(gun.loaded + gun.spare) : slot.key === 'Q' ? String(fighter.bandages) : slot.key === 'L' ? (lit ? 'lit' : 'out') : '';
    });
  }
}

/** The outline of the whole model seen from its side, filled in. */
function picture(renderer: THREE.WebGLRenderer, model: THREE.Object3D): HTMLCanvasElement {
  const W = 432, H = 144, scene = new THREE.Scene(), o = model.clone(), turned = new THREE.Group(), flat = new THREE.Group();
  scene.background = new THREE.Color(0);
  scene.overrideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
  scene.add(flat.add(turned.add(o)));
  o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.setScalar(1);
  const box = new THREE.Box3().setFromObject(o), size = box.getSize(new THREE.Vector3());
  if (size.y > Math.max(size.x, size.z)) turned.rotation.z = -Math.PI / 2; else if (size.z > size.x) turned.rotation.y = -Math.PI / 2; // lying down, all pointing right
  box.setFromObject(flat).getSize(size);
  if (size.z > size.y * 1.5) flat.rotation.x = -Math.PI / 2; // the axe shows its flat side, blade down
  box.setFromObject(flat).getCenter(flat.position).negate();
  box.getSize(size);
  const half = Math.max(size.x / 2, (size.y / 2) * (W / H)) * 1.03, camera = new THREE.OrthographicCamera(-half, half, (half * H) / W, (-half * H) / W, 0.01, 100);
  camera.position.z = 50;
  renderer.setSize(W, H, false);
  renderer.render(scene, camera);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.drawImage(renderer.domElement, 0, 0);
  const image = g.getImageData(0, 0, W, H), d = image.data;
  for (let i = 0; i < d.length; i += 4) { d[i + 3] = d[i]; d[i] = 0xe9; d[i + 1] = 0xdc; d[i + 2] = 0xc0; } // white becomes solid, black becomes clear
  g.putImageData(image, 0, 0);
  return c;
}
