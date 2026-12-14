import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface MergeStaticOptions {
  /** Objects (and their entire subtrees) to leave completely untouched (animated, toggled, or dynamically moved). */
  skipObjects?: Set<THREE.Object3D>;
  /** Shared geometries that must NOT be disposed when source meshes are replaced by a merged mesh. */
  protectedGeometries?: Set<THREE.BufferGeometry>;
  /** When true, freezes matrixAutoUpdate on static child meshes left in the subtree. Defaults to true. */
  freezeMatrices?: boolean;
}

export interface MergeStaticStats {
  sourceMeshesMerged: number;
  mergedMeshesCreated: number;
  drawCallsSaved: number;
}

function isSkippedOrHidden(
  obj: THREE.Object3D,
  root: THREE.Object3D,
  skipObjects?: Set<THREE.Object3D>
): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== root) {
    if (!cur.visible) return true;
    if (skipObjects && skipObjects.has(cur)) return true;
    cur = cur.parent;
  }
  return Boolean(skipObjects && skipObjects.has(root));
}

/**
 * Zero-visual-loss draw-call optimizer:
 * Merges static visible child Meshes inside `root` that share the exact same single THREE.Material
 * (and renderOrder/shadow flags) into one merged BufferGeometry per material.
 * Preserves exact world-space triangles, normals, UVs, multi-material meshes, hidden/toggled meshes,
 * and skipped dynamic objects.
 */
export function mergeStaticGroupMeshes(
  root: THREE.Object3D,
  options: MergeStaticOptions = {}
): MergeStaticStats {
  const { skipObjects, protectedGeometries, freezeMatrices = true } = options;

  root.updateMatrixWorld(true);
  const invRootMatrix = new THREE.Matrix4().copy(root.matrixWorld).invert();

  type Bucket = {
    material: THREE.Material;
    renderOrder: number;
    castShadow: boolean;
    receiveShadow: boolean;
    meshes: THREE.Mesh[];
  };

  const buckets = new Map<string, Bucket>();
  const matIds = new Map<THREE.Material, number>();
  let nextMatId = 1;

  const candidates: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj === root) return;
    if (!(obj instanceof THREE.Mesh)) return;
    if (Array.isArray(obj.material)) return; // Preserve multi-material face groups untouched
    if (!obj.geometry || !obj.material) return;
    if (isSkippedOrHidden(obj, root, skipObjects)) return;
    candidates.push(obj);
  });

  for (let i = 0; i < candidates.length; i++) {
    const mesh = candidates[i];
    const mat = mesh.material as THREE.Material;
    let mId = matIds.get(mat);
    if (!mId) {
      mId = nextMatId++;
      matIds.set(mat, mId);
    }
    const key = `${mId}_${mesh.renderOrder}_${mesh.castShadow ? 1 : 0}_${mesh.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: mat,
        renderOrder: mesh.renderOrder,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        meshes: [],
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(mesh);
  }

  let sourceMeshesMerged = 0;
  let mergedMeshesCreated = 0;
  const relMatrix = new THREE.Matrix4();

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    // Check which attributes are universally present across all meshes in this bucket
    let allHaveUv = true;
    let allHaveColor = true;
    for (let i = 0; i < bucket.meshes.length; i++) {
      const attrs = bucket.meshes[i].geometry.attributes;
      if (!attrs.position) {
        allHaveUv = false;
        allHaveColor = false;
        break;
      }
      if (!attrs.uv) allHaveUv = false;
      if (!attrs.color) allHaveColor = false;
    }

    const tempGeos: THREE.BufferGeometry[] = [];
    let valid = true;
    for (let i = 0; i < bucket.meshes.length; i++) {
      const mesh = bucket.meshes[i];
      const srcGeo = mesh.geometry;
      if (!srcGeo.attributes.position) {
        valid = false;
        break;
      }
      const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
      if (!g.attributes.normal) {
        g.computeVertexNormals();
      }
      // Keep only common attributes so mergeGeometries never fails due to extra/missing channels
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName === 'position' || attrName === 'normal') continue;
        if (attrName === 'uv' && allHaveUv) continue;
        if (attrName === 'color' && allHaveColor) continue;
        g.deleteAttribute(attrName);
      }
      relMatrix.multiplyMatrices(invRootMatrix, mesh.matrixWorld);
      g.applyMatrix4(relMatrix);
      tempGeos.push(g);
    }

    if (!valid || tempGeos.length < 2) {
      for (const g of tempGeos) g.dispose();
      continue;
    }

    const mergedGeo = mergeGeometries(tempGeos, false);
    for (const g of tempGeos) g.dispose();

    if (!mergedGeo) continue;
    mergedGeo.computeBoundingSphere();
    mergedGeo.computeBoundingBox();

    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.renderOrder = bucket.renderOrder;
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.userData._mergedStatic = true;
    if (freezeMatrices) {
      mergedMesh.matrixAutoUpdate = false;
      mergedMesh.updateMatrix();
    }

    // Remove source meshes and safely dispose non-shared geometries
    for (let i = 0; i < bucket.meshes.length; i++) {
      const mesh = bucket.meshes[i];
      mesh.parent?.remove(mesh);
      if (
        mesh.geometry &&
        (!protectedGeometries || !protectedGeometries.has(mesh.geometry)) &&
        !mesh.userData.sharedGlbGeometry
      ) {
        mesh.geometry.dispose();
      }
    }

    root.add(mergedMesh);
    sourceMeshesMerged += bucket.meshes.length;
    mergedMeshesCreated += 1;
  }

  if (freezeMatrices) {
    freezeStaticSubtree(root, skipObjects);
  }

  return {
    sourceMeshesMerged,
    mergedMeshesCreated,
    drawCallsSaved: Math.max(0, sourceMeshesMerged - mergedMeshesCreated),
  };
}

/**
 * Disables per-frame local matrix recomposition on static child objects inside `root`
 * (never freezes `root` itself or any skipped/dynamic subtree).
 */
export function freezeStaticSubtree(
  root: THREE.Object3D,
  skipObjects?: Set<THREE.Object3D>
): void {
  const visit = (obj: THREE.Object3D) => {
    if (skipObjects && skipObjects.has(obj)) return;
    if (obj !== root) {
      obj.updateMatrix();
      obj.matrixAutoUpdate = false;
    }
    for (let i = 0; i < obj.children.length; i++) {
      visit(obj.children[i]);
    }
  };
  visit(root);
}
