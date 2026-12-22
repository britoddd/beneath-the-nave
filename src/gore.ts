import * as THREE from 'three';
import { collide, surfaceAt } from './world.ts';
import { sound } from './sound.ts';

const DROPS = 260, STAINS = 320, LIMBS = 16, SPARKS = 16, SPARK_TIME = 0.28;
const GRAVITY = 12;
const blood = new THREE.MeshLambertMaterial({ color: 0x5e0707 });
const flat = new THREE.MeshLambertMaterial({ color: 0x420505, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
const zero = new THREE.Matrix4().makeScale(0, 0, 0);
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);

interface Limb { mesh: THREE.Object3D; velocity: THREE.Vector3; spin: THREE.Vector3; axis: THREE.Vector3; thickness: number; bounced: boolean; rest: boolean; drip: number }

export class Gore {
  reduced = false;
  private drops: THREE.InstancedMesh;
  private stains: THREE.InstancedMesh;
  private live: { p: THREE.Vector3; v: THREE.Vector3; size: number }[] = [];
  private nextStain = 0;
  private limbs: Limb[] = [];
  private sparkLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffd88a, fog: false }));
  private sparkFly: { p: THREE.Vector3; v: THREE.Vector3 }[] = [];
  private sparkAge = Infinity;

  constructor(private scene: THREE.Scene) {
    this.drops = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), blood, DROPS);
    this.stains = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 7), flat, STAINS);
    for (const mesh of [this.drops, this.stains]) mesh.frustumCulled = false;
    this.stains.receiveShadow = true;
    this.clear();
    this.sparkLines.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 6), 3));
    this.sparkLines.frustumCulled = this.sparkLines.visible = false;
    scene.add(this.drops, this.stains, this.sparkLines);
  }

  clear(): void {
    for (let i = 0; i < DROPS; i++) this.drops.setMatrixAt(i, zero);
    for (let i = 0; i < STAINS; i++) this.stains.setMatrixAt(i, zero);
    this.drops.instanceMatrix.needsUpdate = this.stains.instanceMatrix.needsUpdate = true;
    this.live.length = 0;
    this.sparkAge = Infinity;
    this.sparkLines.visible = false;
    while (this.limbs.length) this.dropOldest();
  }

  private dropOldest(): void {
    const { mesh } = this.limbs.shift()!;
    mesh.removeFromParent();
    mesh.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  }

  spray(at: THREE.Vector3, along: THREE.Vector3, count: number, speed: number): void {
    if (this.reduced) count = Math.ceil(count * 0.1);
    for (let i = 0; i < count && this.live.length < DROPS; i++) {
      const v = along.clone().multiplyScalar(speed * (0.3 + Math.random()));
      v.x += (Math.random() - 0.5) * 2.6; v.y += Math.random() * 2.6; v.z += (Math.random() - 0.5) * 2.6;
      this.live.push({ p: at.clone(), v, size: 0.012 + Math.random() * 0.03 });
    }
  }

  /** A bullet striking metal: sparks fly back towards the shooter. A new burst replaces the last. */
  sparks(at: THREE.Vector3, along: THREE.Vector3): void {
    this.sparkAge = 0;
    this.sparkFly = Array.from({ length: SPARKS }, () => ({
      p: at.clone(),
      v: along.clone().multiplyScalar(-1.5 - Math.random() * 2).add(new THREE.Vector3((Math.random() - 0.5) * 7, Math.random() * 4.5 - 0.5, (Math.random() - 0.5) * 7)),
    }));
  }

  /** The oldest stain is reused once the limit is reached (GO-5). */
  stain(at: THREE.Vector3, normal: THREE.Vector3, size: number): void {
    q.setFromUnitVectors(up, normal);
    s.set(size * (0.7 + Math.random() * 0.7), size * (0.7 + Math.random() * 0.7), 1);
    m.compose(at.clone().addScaledVector(normal, 0.004 + (this.nextStain % 9) * 0.0008), q, s);
    this.stains.setMatrixAt(this.nextStain, m);
    this.nextStain = (this.nextStain + 1) % STAINS;
    this.stains.instanceMatrix.needsUpdate = true;
  }

  /** Blood sinks into the floor (ST-3). Call every frame while it lasts; `keep` is what is left of its width. */
  drain(keep: number): void {
    for (let i = 0; i < STAINS; i++) { this.stains.getMatrixAt(i, m); this.stains.setMatrixAt(i, m.scale(s.set(keep, keep, 1))); }
    this.stains.instanceMatrix.needsUpdate = true;
  }

  throwLimb(mesh: THREE.Object3D, size: THREE.Vector3, velocity: THREE.Vector3): void {
    if (this.limbs.length >= LIMBS) this.dropOldest();
    this.scene.add(mesh);
    const axis = size.y >= size.x && size.y >= size.z ? new THREE.Vector3(0, 1, 0) : size.x >= size.z ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    this.limbs.push({
      mesh, velocity, axis, thickness: Math.min(size.x / 2, size.y / 2, size.z / 2, 0.09), bounced: false, rest: false, drip: 0,
      spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14),
    });
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const d = this.live[i];
      d.v.y -= GRAVITY * dt;
      d.p.addScaledVector(d.v, dt);
      const n = surfaceAt(d.p);
      if (n) {
        this.stain(d.p, n, d.size * 3.2);
        this.live.splice(i, 1);
      }
    }
    for (let i = 0; i < DROPS; i++) {
      const d = this.live[i];
      if (d) this.drops.setMatrixAt(i, m.makeScale(d.size, d.size, d.size).setPosition(d.p));
      else this.drops.setMatrixAt(i, zero);
    }
    this.drops.instanceMatrix.needsUpdate = true;

    this.sparkAge += dt;
    this.sparkLines.visible = this.sparkAge < SPARK_TIME;
    if (this.sparkLines.visible) {
      const at = this.sparkLines.geometry.attributes.position, tail = 0.05 * (1 - this.sparkAge / SPARK_TIME);
      this.sparkFly.forEach(({ p, v }, i) => {
        v.y -= GRAVITY * dt;
        p.addScaledVector(v, dt);
        at.setXYZ(i * 2, p.x, p.y, p.z);
        at.setXYZ(i * 2 + 1, p.x - v.x * tail, p.y - v.y * tail, p.z - v.z * tail);
      });
      at.needsUpdate = true;
    }

    for (const l of this.limbs) {
      if (l.rest) continue;
      const { mesh, velocity: v } = l;
      v.y -= GRAVITY * dt;
      mesh.position.addScaledVector(v, dt);
      collide(mesh.position, 0.15);
      l.drip -= dt;
      if (l.drip <= 0 && !l.bounced) { l.drip = 0.03; this.spray(mesh.position, v.clone().normalize(), 2, 0.4); }
      if (mesh.position.y > l.thickness) {
        const spin = l.bounced ? 0.35 : 1;
        mesh.rotateX(l.spin.x * dt * spin); mesh.rotateY(l.spin.y * dt * spin); mesh.rotateZ(l.spin.z * dt * spin);
        continue;
      }
      mesh.position.y = l.thickness;
      if (!l.bounced) { l.bounced = true; sound.thud(mesh.position); this.stain(new THREE.Vector3(mesh.position.x, 0, mesh.position.z), new THREE.Vector3(0, 1, 0), 0.16); }
      v.set(v.x * 0.86, Math.abs(v.y) > 1.2 ? -v.y * 0.28 : 0, v.z * 0.86);
      // settle flat along its longest side
      const now = l.axis.clone().applyQuaternion(mesh.quaternion);
      const lying = now.clone().setY(0);
      if (lying.lengthSq() < 1e-4) lying.set(1, 0, 0);
      const turn = new THREE.Quaternion().setFromUnitVectors(now, lying.normalize());
      mesh.quaternion.premultiply(new THREE.Quaternion().slerp(turn, Math.min(1, dt * 14)));
      if (v.lengthSq() < 0.01 && Math.abs(now.y) < 0.03) l.rest = true;
    }
  }
}
