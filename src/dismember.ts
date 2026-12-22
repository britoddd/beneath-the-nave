// Cuts a limb off any skinned model: bakes the triangles that follow a bone into
// a loose mesh, then shrinks that bone so the original limb disappears.
import * as THREE from 'three';

const raw = new THREE.MeshLambertMaterial({ color: 0x6b0a0a });
const boneWhite = new THREE.MeshLambertMaterial({ color: 0xcbbf9f });

/** Copies the chosen triangles into a loose mesh, and removes them from the original. */
function bake(mesh: THREE.Mesh, keep: (vertex: number) => boolean): { piece: THREE.Mesh; restore(): void } | undefined {
  const src = mesh.geometry;
  const index = src.index;
  const count = index ? index.count : src.attributes.position.count;
  const position: number[] = [], uv: number[] = [], color: number[] = [];
  const left: number[] = [], took: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i += 3) {
    const tri = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
    if (!tri.every(keep)) { left.push(...tri); continue; }
    took.push(...tri);
    for (const j of tri) {
      mesh.getVertexPosition(j, v).applyMatrix4(mesh.matrixWorld);
      position.push(v.x, v.y, v.z);
      if (src.attributes.uv) uv.push(src.attributes.uv.getX(j), src.attributes.uv.getY(j));
      if (src.attributes.color) color.push(src.attributes.color.getX(j), src.attributes.color.getY(j), src.attributes.color.getZ(j));
    }
  }
  if (!position.length) return;
  // other cultists share these vertices, so only the triangle list is replaced
  const only = (triangles: number[]) => {
    const rest = new THREE.BufferGeometry();
    Object.assign(rest.attributes, src.attributes);
    rest.setIndex(triangles);
    mesh.geometry = rest;
  };
  only(left);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  if (uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (color.length) g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.computeVertexNormals();
  return { piece: new THREE.Mesh(g, mesh.material), restore: () => only([...mesh.geometry.index!.array, ...took]) }; // others may have been cut since
}

function wound(radius: number): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 0), raw), new THREE.Mesh(new THREE.IcosahedronGeometry(radius * 0.45, 0), boneWhite));
  g.children[1].position.y = radius * 0.7;
  return g;
}

export interface Cut { limb: THREE.Group; size: THREE.Vector3; stump: THREE.Object3D; restore(): void }

/** @param bones the first is where the cut is made; the rest go with it */
export function sever(root: THREE.Object3D, bones: THREE.Object3D[], woundRadius: number): Cut {
  const [bone] = bones;
  // updateMatrixWorld, not updateWorldMatrix: only the first refreshes skinned meshes
  root.parent?.updateWorldMatrix(true, false);
  root.updateMatrixWorld(true);
  const cutAt = bone.getWorldPosition(new THREE.Vector3());
  const gone = new Set<THREE.Object3D>();
  for (const b of bones) b.traverse((o) => gone.add(o));

  const pieces: THREE.Mesh[] = [], restores: (() => void)[] = [];
  const add = (cut: ReturnType<typeof bake>) => { if (cut) { pieces.push(cut.piece); restores.push(cut.restore); } };
  root.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) {
      if (!o.visible) return;
      const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
      add(bake(o, (i) => {
        let best = 0;
        for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k;
        return gone.has(o.skeleton.bones[si.getComponent(i, best)]);
      }));
    } else if (o instanceof THREE.Mesh && gone.has(o)) {
      add(bake(o, () => true));
    }
  });

  const bounds = new THREE.Box3();
  for (const p of pieces) bounds.expandByObject(p);
  if (bounds.isEmpty()) bounds.setFromCenterAndSize(cutAt, new THREE.Vector3(0.1, 0.1, 0.1));
  const centre = bounds.getCenter(new THREE.Vector3());
  const limb = new THREE.Group();
  limb.position.copy(centre);
  for (const p of pieces) { p.geometry.translate(-centre.x, -centre.y, -centre.z); p.castShadow = true; limb.add(p); }
  const end = wound(woundRadius * 0.9);
  end.position.copy(cutAt).sub(centre);
  limb.add(end);

  const parent = bone.parent!;
  const stump = wound(woundRadius);
  stump.position.copy(bone.position);
  stump.scale.setScalar(1 / parent.getWorldScale(new THREE.Vector3()).x);
  parent.add(stump);
  for (const b of bones) b.scale.setScalar(1e-4);
  // the bones are left small, for the limb to grow from
  const restore = () => { for (const r of restores) r(); stump.removeFromParent(); };
  return { limb, size: bounds.getSize(new THREE.Vector3()), stump, restore };
}
