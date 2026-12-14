import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PlayerCarCustomization, PlayerCarModel, PlayerRole } from './types';

export type GlbModelKey =
  | 'ferrari_f40'
  | 'rx7_yellow'
  | 'ae86_panda'
  | 'grotti_cheetah'
  | 'jdm_sport_99'
  | 'kiri_94_racemod'
  | 'low_poly_car'
  | 'nfr_90'
  | 'thunderbolt_96'
  | 'cop_gallo_99'
  | 'cop_thunderbolt_96';

export interface GlbModelSpec {
  key: GlbModelKey;
  url: string;
  label: string;
  family: 'f40' | 'ucb' | 'cheetah' | 'lowpoly' | 'rx7' | 'ae86';
  rotationY: number;
  targetLength: number;
  hasBuiltInInterior: boolean;
  isCopCruiser: boolean;
  preserveLiveryTexture: boolean;
}

export const GLB_MODEL_SPECS: Record<GlbModelKey, GlbModelSpec> = {
  ferrari_f40: {
    key: 'ferrari_f40',
    url: '/models/ferrari-f40.glb',
    label: 'FERRARI F40',
    family: 'f40',
    rotationY: Math.PI,
    targetLength: 4.60,
    hasBuiltInInterior: false,
    isCopCruiser: false,
    preserveLiveryTexture: false,
  },
  rx7_yellow: {
    key: 'rx7_yellow',
    url: '/models/mazda-rx7.glb',
    label: 'RX-7 FD3S',
    family: 'rx7',
    rotationY: -Math.PI / 2,
    targetLength: 4.56,
    hasBuiltInInterior: false,
    isCopCruiser: false,
    preserveLiveryTexture: false,
  },
  ae86_panda: {
    key: 'ae86_panda',
    url: '/models/toyota-ae86.glb',
    label: 'AE86 TRUENO',
    family: 'ae86',
    rotationY: 0,
    targetLength: 4.52,
    hasBuiltInInterior: false,
    isCopCruiser: false,
    preserveLiveryTexture: true,
  },
  grotti_cheetah: {
    key: 'grotti_cheetah',
    url: '/models/grotti-cheetah-classic.glb',
    label: 'GROTTI CHEETAH',
    family: 'cheetah',
    rotationY: Math.PI,
    targetLength: 4.58,
    hasBuiltInInterior: false,
    isCopCruiser: false,
    preserveLiveryTexture: false,
  },
  jdm_sport_99: {
    key: 'jdm_sport_99',
    url: '/models/jdm-sport-99.glb',
    label: 'GALLO 99 GT',
    family: 'ucb',
    rotationY: Math.PI / 2,
    targetLength: 4.58,
    hasBuiltInInterior: false,
    isCopCruiser: false,
    preserveLiveryTexture: false,
  },
  kiri_94_racemod: {
    key: 'kiri_94_racemod',
    url: '/models/kiri-94-racemod.glb',
    label: 'KIRI 94 RACE',
    family: 'ucb',
    rotationY: Math.PI / 2,
    targetLength: 4.56,
    hasBuiltInInterior: false,
    isCopCruiser: false,
    preserveLiveryTexture: false,
  },
  low_poly_car: {
    key: 'low_poly_car',
    url: '/models/low-poly-car.glb',
    label: 'RETRO WANGAN',
    family: 'lowpoly',
    rotationY: Math.PI,
    targetLength: 4.56,
    hasBuiltInInterior: false,
    isCopCruiser: false,
    preserveLiveryTexture: true,
  },
  nfr_90: {
    key: 'nfr_90',
    url: '/models/nfr-90.glb',
    label: 'NFR 90 TURBO',
    family: 'ucb',
    rotationY: Math.PI / 2,
    targetLength: 4.58,
    hasBuiltInInterior: false,
    isCopCruiser: false,
    preserveLiveryTexture: false,
  },
  thunderbolt_96: {
    key: 'thunderbolt_96',
    url: '/models/thunderbolt-96.glb',
    label: 'THUNDERBOLT 96',
    family: 'ucb',
    rotationY: Math.PI / 2,
    targetLength: 4.66,
    hasBuiltInInterior: false,
    isCopCruiser: false,
    preserveLiveryTexture: false,
  },
  cop_gallo_99: {
    key: 'cop_gallo_99',
    url: '/models/cop-car-gallo-99.glb',
    label: 'POLICE GALLO 99',
    family: 'ucb',
    rotationY: Math.PI / 2,
    targetLength: 4.58,
    hasBuiltInInterior: false,
    isCopCruiser: true,
    preserveLiveryTexture: true,
  },
  cop_thunderbolt_96: {
    key: 'cop_thunderbolt_96',
    url: '/models/cop-car-thunderbolt-96.glb',
    label: 'POLICE THUNDERBOLT 96',
    family: 'ucb',
    rotationY: Math.PI / 2,
    targetLength: 4.68,
    hasBuiltInInterior: false,
    isCopCruiser: true,
    preserveLiveryTexture: true,
  },
};

export interface LoadedGlbCarInstance {
  key: GlbModelKey;
  hasBuiltInInterior: boolean;
  bodyPartsGroup: THREE.Group;
  wheelContainerGroup: THREE.Group;
  spinPivots: THREE.Object3D[];
  frontSteerPivots: THREE.Object3D[];
  wheelRadius: number;
  brakeMats: THREE.MeshStandardMaterial[];
  headlightMats: THREE.MeshStandardMaterial[];
  leftSignalMats: THREE.MeshStandardMaterial[];
  rightSignalMats: THREE.MeshStandardMaterial[];
  beaconLeftMats: THREE.MeshStandardMaterial[];
  beaconRightMats: THREE.MeshStandardMaterial[];
  driverEyeLocalPos: THREE.Vector3;
  rearZ: number;
  width: number;
  setCockpitWindshieldMode: (inCockpit: boolean) => void;
}

export type GlbLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface GlbLoadStateSnapshot {
  key: GlbModelKey;
  status: GlbLoadStatus;
  errorMessage: string | null;
}

interface WheelTemplate {
  cx: number;
  cy: number;
  cz: number;
  isFront: boolean;
  radius: number;
  spinRoot: THREE.Group;
  caliperRoot: THREE.Group;
}

interface CachedGlbTemplate {
  spec: GlbModelSpec;
  bodyRoot: THREE.Group;
  wheels: WheelTemplate[];
  wheelRadius: number;
  driverEyeLocalPos: THREE.Vector3;
  rearZ: number;
  width: number;
  ae86DiffuseTexture: THREE.Texture | null;
  rx7EmissiveColors: Map<string, [number, number, number]>;
}

export const F40_GLB_URL = GLB_MODEL_SPECS.ferrari_f40.url;
const DRACO_DECODER_PATH = '/draco/gltf/';
const GLB_MAGIC_UINT32 = 0x46546c67;
export const MAX_CACHED_GLB_TEMPLATES = 4;

const templatePromises = new Map<GlbModelKey, Promise<CachedGlbTemplate>>();
const cachedTemplates = new Map<GlbModelKey, CachedGlbTemplate>();
const templateLruOrder: GlbModelKey[] = [];
const protectedTemplateKeys = new Set<GlbModelKey>();
const loadStatuses = new Map<GlbModelKey, GlbLoadStateSnapshot>();
const modelListeners = new Map<GlbModelKey, Set<(snap: GlbLoadStateSnapshot) => void>>();
const globalListeners = new Set<(snap: GlbLoadStateSnapshot) => void>();

function touchTemplateLru(key: GlbModelKey): void {
  const idx = templateLruOrder.indexOf(key);
  if (idx !== -1) templateLruOrder.splice(idx, 1);
  templateLruOrder.push(key);
}

function disposeTextureSafe(tex: THREE.Texture | null | undefined, seen: Set<THREE.Texture>): void {
  if (!tex || seen.has(tex)) return;
  seen.add(tex);
  const img = tex.image as { close?: () => void } | undefined;
  tex.dispose();
  if (img && typeof img.close === 'function') {
    try {
      img.close();
    } catch {
      // Ignore already-closed ImageBitmap
    }
  }
}

function disposeCachedTemplate(key: GlbModelKey, tpl: CachedGlbTemplate): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  const disposeBranch = (root: THREE.Object3D) => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry && !disposedGeos.has(obj.geometry)) {
          disposedGeos.add(obj.geometry);
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m || disposedMats.has(m)) continue;
          disposedMats.add(m);
          const rec = m as unknown as Record<string, unknown>;
          for (const prop of [
            'map',
            'normalMap',
            'roughnessMap',
            'metalnessMap',
            'emissiveMap',
            'aoMap',
            'alphaMap',
            'bumpMap',
            'specularMap',
            'envMap',
          ]) {
            const val = rec[prop];
            if (val instanceof THREE.Texture) {
              disposeTextureSafe(val, disposedTex);
            }
          }
          m.dispose();
        }
      }
    });
  };

  disposeBranch(tpl.bodyRoot);
  for (const w of tpl.wheels) {
    disposeBranch(w.spinRoot);
    disposeBranch(w.caliperRoot);
  }
  disposeTextureSafe(tpl.ae86DiffuseTexture, disposedTex);

  cachedTemplates.delete(key);
  templatePromises.delete(key);
  const idx = templateLruOrder.indexOf(key);
  if (idx !== -1) templateLruOrder.splice(idx, 1);
  setLoadStatus(key, 'idle', null);
}

export function setProtectedGlbKeys(keys: Iterable<GlbModelKey>): void {
  protectedTemplateKeys.clear();
  for (const k of keys) {
    protectedTemplateKeys.add(k);
  }
}

export function evictUnusedGlbTemplates(
  extraProtectedKeys?: Iterable<GlbModelKey>,
  maxCached: number = MAX_CACHED_GLB_TEMPLATES
): number {
  const protectedSet = new Set<GlbModelKey>(protectedTemplateKeys);
  if (extraProtectedKeys) {
    for (const k of extraProtectedKeys) {
      protectedSet.add(k);
    }
  }
  let evicted = 0;
  for (let i = 0; i < templateLruOrder.length && cachedTemplates.size > maxCached; ) {
    const candidate = templateLruOrder[i];
    if (protectedSet.has(candidate)) {
      i++;
      continue;
    }
    const tpl = cachedTemplates.get(candidate);
    if (tpl) {
      disposeCachedTemplate(candidate, tpl);
      evicted += 1;
    } else {
      templateLruOrder.splice(i, 1);
    }
  }
  return evicted;
}

export function getCachedGlbTemplateCount(): number {
  return cachedTemplates.size;
}

export function resolveGlbKeyForCar(
  model: PlayerCarModel,
  role: PlayerRole,
  variantHint?: string
): GlbModelKey | null {
  if (role === 'cop') {
    if (model === 'thunderbolt_96' || model === 'supra_white' || model === 'evo_purple') {
      return 'cop_thunderbolt_96';
    }
    if (variantHint) {
      let hash = 0;
      for (let i = 0; i < variantHint.length; i++) {
        hash = (hash * 31 + variantHint.charCodeAt(i)) | 0;
      }
      return Math.abs(hash) % 2 === 1 ? 'cop_thunderbolt_96' : 'cop_gallo_99';
    }
    return 'cop_gallo_99';
  }

  switch (model) {
    case 'ferrari_f40':
    case 'rx7_yellow':
    case 'ae86_panda':
    case 'grotti_cheetah':
    case 'jdm_sport_99':
    case 'kiri_94_racemod':
    case 'low_poly_car':
    case 'nfr_90':
    case 'thunderbolt_96':
      return model;
    default:
      return null;
  }
}

export function getGlbModelLoadStatus(key: GlbModelKey): GlbLoadStateSnapshot {
  return (
    loadStatuses.get(key) ?? {
      key,
      status: cachedTemplates.has(key) ? 'ready' : 'idle',
      errorMessage: null,
    }
  );
}

function setLoadStatus(key: GlbModelKey, status: GlbLoadStatus, errorMessage: string | null): void {
  const snap: GlbLoadStateSnapshot = { key, status, errorMessage };
  loadStatuses.set(key, snap);
  const perKey = modelListeners.get(key);
  if (perKey) {
    for (const cb of perKey) cb(snap);
  }
  for (const cb of globalListeners) cb(snap);
}

export function subscribeGlbModelLoadStatus(
  key: GlbModelKey,
  listener: (snap: GlbLoadStateSnapshot) => void
): () => void {
  let set = modelListeners.get(key);
  if (!set) {
    set = new Set();
    modelListeners.set(key, set);
  }
  set.add(listener);
  listener(getGlbModelLoadStatus(key));
  return () => {
    set?.delete(listener);
  };
}

export function subscribeAnyGlbLoadStatus(
  listener: (snap: GlbLoadStateSnapshot) => void
): () => void {
  globalListeners.add(listener);
  return () => {
    globalListeners.delete(listener);
  };
}

export function getFerrariF40LoadStatus(): GlbLoadStateSnapshot {
  return getGlbModelLoadStatus('ferrari_f40');
}

export function subscribeFerrariF40LoadStatus(
  listener: (snap: GlbLoadStateSnapshot) => void
): () => void {
  return subscribeGlbModelLoadStatus('ferrari_f40', listener);
}

export function validateGlbBuffer(buffer: ArrayBuffer): void {
  if (!buffer || buffer.byteLength < 20) {
    throw new Error(`Invalid GLB response: expected binary header, received ${buffer?.byteLength ?? 0} bytes`);
  }
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  if (magic !== GLB_MAGIC_UINT32) {
    const prefixBytes = new Uint8Array(buffer, 0, Math.min(48, buffer.byteLength));
    const preview = Array.from(prefixBytes)
      .map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.'))
      .join('');
    throw new Error(`Invalid GLB magic header (got "${preview}")`);
  }
  const version = view.getUint32(4, true);
  if (version !== 2) {
    throw new Error(`Unsupported glTF binary version ${version}`);
  }
  const declaredLen = view.getUint32(8, true);
  if (declaredLen > buffer.byteLength) {
    throw new Error(
      `Truncated GLB payload: expected ${declaredLen} bytes, received ${buffer.byteLength} bytes`
    );
  }
}

interface ParsedGlbChunks {
  gltfJson: Record<string, unknown>;
  binOffset: number;
  binLength: number;
}

function parseGlbHeaderChunks(buffer: ArrayBuffer): ParsedGlbChunks | null {
  try {
    const view = new DataView(buffer);
    const jsonLen = view.getUint32(12, true);
    const jsonType = view.getUint32(16, true);
    if (jsonType !== 0x4e4f534a) return null; // "JSON"
    const jsonBytes = new Uint8Array(buffer, 20, jsonLen);
    const gltfJson = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes));

    let offset = 20 + jsonLen;
    // Align to 4-byte boundary
    offset = (offset + 3) & ~3;
    let binOffset = 0;
    let binLength = 0;
    if (offset + 8 <= buffer.byteLength) {
      const cLen = view.getUint32(offset, true);
      const cType = view.getUint32(offset + 4, true);
      if (cType === 0x004e4942) {
        binOffset = offset + 8;
        binLength = cLen;
      }
    }
    return { gltfJson, binOffset, binLength };
  } catch {
    return null;
  }
}

async function extractImageFromGlbBuffer(
  buffer: ArrayBuffer,
  chunks: ParsedGlbChunks | null,
  imageIndex: number
): Promise<THREE.Texture | null> {
  if (!chunks || chunks.binLength <= 0) return null;
  const images = chunks.gltfJson.images as Array<{ bufferView?: number; mimeType?: string }> | undefined;
  const bufferViews = chunks.gltfJson.bufferViews as Array<{ byteOffset?: number; byteLength: number }> | undefined;
  if (!images || !bufferViews || !images[imageIndex]) return null;
  const imgDef = images[imageIndex];
  if (imgDef.bufferView === undefined) return null;
  const bv = bufferViews[imgDef.bufferView];
  if (!bv) return null;

  const start = chunks.binOffset + (bv.byteOffset ?? 0);
  const slice = new Uint8Array(buffer, start, bv.byteLength);
  const blob = new Blob([slice], { type: imgDef.mimeType || 'image/png' });

  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(blob);
    const tex = new THREE.Texture(bmp);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  return await new Promise<THREE.Texture | null>((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const tex = new THREE.Texture(img);
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

function extractRx7EmissiveMap(chunks: ParsedGlbChunks | null): Map<string, [number, number, number]> {
  const map = new Map<string, [number, number, number]>();
  if (!chunks) return map;
  const mats = chunks.gltfJson.materials as Array<{ name?: string; emissiveFactor?: number[] }> | undefined;
  if (!mats) return map;
  for (const m of mats) {
    if (m.name && Array.isArray(m.emissiveFactor) && m.emissiveFactor.length >= 3) {
      map.set(m.name.toLowerCase(), [
        Number(m.emissiveFactor[0]) || 0,
        Number(m.emissiveFactor[1]) || 0,
        Number(m.emissiveFactor[2]) || 0,
      ]);
    }
  }
  return map;
}

function getMeshMaterialNames(mesh: THREE.Mesh): string[] {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.map((m) => (m && m.name ? m.name : ''));
}

function isCaliperMaterialName(name: string): boolean {
  const lower = name.toLowerCase();
  return lower === 'brake' || lower === 'brembo';
}

function isFloorShadowPlane(obj: THREE.Object3D, normRoot: THREE.Object3D): boolean {
  const name = (obj.name || '').toLowerCase();
  if (name === 'floor' || name.startsWith('floor_') || name.startsWith('plane.008') || name.startsWith('plane008')) {
    return true;
  }
  if (obj instanceof THREE.Mesh) {
    normRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const sz = new THREE.Vector3();
    box.getSize(sz);
    if (sz.y < 0.025 && sz.x * sz.z > 1.2) {
      return true;
    }
  }
  return false;
}

/**
 * Splits a BufferGeometry into Left (x < splitX) and Right (x >= splitX) geometries
 * in the mesh's world/normRoot frame. Returns null if all triangles are on one side.
 */
function splitMeshGeometryLeftRight(
  mesh: THREE.Mesh,
  normRoot: THREE.Object3D
): { leftGeo: THREE.BufferGeometry; rightGeo: THREE.BufferGeometry } | null {
  normRoot.updateMatrixWorld(true);
  const srcGeo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  const posAttr = srcGeo.getAttribute('position') as THREE.BufferAttribute;
  if (!posAttr || posAttr.count < 3) return null;

  const normAttr = srcGeo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const uvAttr = srcGeo.getAttribute('uv') as THREE.BufferAttribute | undefined;

  const invRoot = new THREE.Matrix4().copy(normRoot.matrixWorld).invert();
  const toNorm = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  const leftPos: number[] = [];
  const leftNorm: number[] = [];
  const leftUv: number[] = [];
  const rightPos: number[] = [];
  const rightNorm: number[] = [];
  const rightUv: number[] = [];

  for (let i = 0; i < posAttr.count; i += 3) {
    vA.fromBufferAttribute(posAttr, i).applyMatrix4(toNorm);
    vB.fromBufferAttribute(posAttr, i + 1).applyMatrix4(toNorm);
    vC.fromBufferAttribute(posAttr, i + 2).applyMatrix4(toNorm);
    const cx = (vA.x + vB.x + vC.x) / 3;

    const pOut = cx < 0 ? leftPos : rightPos;
    const nOut = cx < 0 ? leftNorm : rightNorm;
    const uOut = cx < 0 ? leftUv : rightUv;

    for (let k = 0; k < 3; k++) {
      const vi = i + k;
      pOut.push(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi));
      if (normAttr) nOut.push(normAttr.getX(vi), normAttr.getY(vi), normAttr.getZ(vi));
      if (uvAttr) uOut.push(uvAttr.getX(vi), uvAttr.getY(vi));
    }
  }

  if (leftPos.length === 0 || rightPos.length === 0) {
    srcGeo.dispose();
    return null;
  }

  const buildGeo = (p: number[], n: number[], u: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    if (n.length > 0) g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    if (u.length > 0) g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  };

  srcGeo.dispose();
  return {
    leftGeo: buildGeo(leftPos, leftNorm, leftUv),
    rightGeo: buildGeo(rightPos, rightNorm, rightUv),
  };
}

interface MeshComponentPartition {
  triCount: number;
  srcPos: Float32Array;
  srcNorm: Float32Array | null;
  srcUv: Float32Array | null;
  normPos: Float32Array;
  normNorm: Float32Array | null;
  components: Array<{
    triIndices: number[];
    box: THREE.Box3;
    center: THREE.Vector3;
    size: THREE.Vector3;
  }>;
}

/**
 * Splits a merged GLB mesh into vertex-connected triangle components while keeping
 * both original local-space buffers (for kept chassis parts) and normRoot-space buffers
 * (for wheel extraction and straightening).
 */
function partitionMeshConnectedComponents(
  mesh: THREE.Mesh,
  normRoot: THREE.Object3D
): MeshComponentPartition | null {
  normRoot.updateMatrixWorld(true);
  const srcGeo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  const posAttr = srcGeo.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!posAttr || posAttr.count < 3) {
    srcGeo.dispose();
    return null;
  }
  const normAttr = srcGeo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const uvAttr = srcGeo.getAttribute('uv') as THREE.BufferAttribute | undefined;

  const vertCount = posAttr.count;
  const triCount = Math.floor(vertCount / 3);
  const srcPos = new Float32Array(vertCount * 3);
  const srcNorm = normAttr ? new Float32Array(vertCount * 3) : null;
  const srcUv = uvAttr ? new Float32Array(vertCount * 2) : null;
  const normPos = new Float32Array(vertCount * 3);
  const normNorm = normAttr ? new Float32Array(vertCount * 3) : null;

  const invRoot = new THREE.Matrix4().copy(normRoot.matrixWorld).invert();
  const toNorm = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld);
  const normMat = new THREE.Matrix3().getNormalMatrix(toNorm);

  const vTmp = new THREE.Vector3();
  const nTmp = new THREE.Vector3();
  const parent = new Int32Array(vertCount).fill(-1);
  const find = (x: number): number => (parent[x] < 0 ? x : (parent[x] = find(parent[x])));
  const unite = (a: number, b: number) => {
    let ra = find(a);
    let rb = find(b);
    if (ra === rb) return;
    if (parent[ra] > parent[rb]) {
      const t = ra;
      ra = rb;
      rb = t;
    }
    parent[ra] += parent[rb];
    parent[rb] = ra;
  };

  const spatialMap = new Map<string, number>();
  for (let i = 0; i < vertCount; i++) {
    const sx = posAttr.getX(i);
    const sy = posAttr.getY(i);
    const sz = posAttr.getZ(i);
    srcPos[i * 3] = sx;
    srcPos[i * 3 + 1] = sy;
    srcPos[i * 3 + 2] = sz;

    vTmp.set(sx, sy, sz).applyMatrix4(toNorm);
    normPos[i * 3] = vTmp.x;
    normPos[i * 3 + 1] = vTmp.y;
    normPos[i * 3 + 2] = vTmp.z;

    const k = `${Math.round(vTmp.x * 1000)},${Math.round(vTmp.y * 1000)},${Math.round(vTmp.z * 1000)}`;
    const first = spatialMap.get(k);
    if (first === undefined) {
      spatialMap.set(k, i);
    } else {
      unite(i, first);
    }

    if (normAttr && srcNorm && normNorm) {
      const nx = normAttr.getX(i);
      const ny = normAttr.getY(i);
      const nz = normAttr.getZ(i);
      srcNorm[i * 3] = nx;
      srcNorm[i * 3 + 1] = ny;
      srcNorm[i * 3 + 2] = nz;
      nTmp.set(nx, ny, nz).applyMatrix3(normMat).normalize();
      normNorm[i * 3] = nTmp.x;
      normNorm[i * 3 + 1] = nTmp.y;
      normNorm[i * 3 + 2] = nTmp.z;
    }
    if (uvAttr && srcUv) {
      srcUv[i * 2] = uvAttr.getX(i);
      srcUv[i * 2 + 1] = uvAttr.getY(i);
    }
  }

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    unite(i0, i0 + 1);
    unite(i0, i0 + 2);
  }

  const compMap = new Map<number, { triIndices: number[]; box: THREE.Box3 }>();
  for (let t = 0; t < triCount; t++) {
    const r = find(t * 3);
    let comp = compMap.get(r);
    if (!comp) {
      comp = { triIndices: [], box: new THREE.Box3() };
      compMap.set(r, comp);
    }
    comp.triIndices.push(t);
    for (let k = 0; k < 3; k++) {
      const vi = t * 3 + k;
      vTmp.set(normPos[vi * 3], normPos[vi * 3 + 1], normPos[vi * 3 + 2]);
      comp.box.expandByPoint(vTmp);
    }
  }

  srcGeo.dispose();

  const components = Array.from(compMap.values()).map((c) => {
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    c.box.getCenter(center);
    c.box.getSize(size);
    return { triIndices: c.triIndices, box: c.box, center, size };
  });

  return { triCount, srcPos, srcNorm, srcUv, normPos, normNorm, components };
}

/**
 * Splits a single merged tire mesh (such as low-poly-car.glb's `tire__0`)
 * into 4 independent corner wheel meshes centered on each wheel's axle centroid.
 */
function splitMergedTiresIntoFourCorners(
  tireMesh: THREE.Mesh,
  normRoot: THREE.Object3D
): WheelTemplate[] {
  normRoot.updateMatrixWorld(true);
  const srcGeo = tireMesh.geometry.index ? tireMesh.geometry.toNonIndexed() : tireMesh.geometry.clone();
  const posAttr = srcGeo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = srcGeo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const uvAttr = srcGeo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!posAttr || posAttr.count < 12) return [];

  const invRoot = new THREE.Matrix4().copy(normRoot.matrixWorld).invert();
  const toNorm = new THREE.Matrix4().multiplyMatrices(invRoot, tireMesh.matrixWorld);
  const normMat = new THREE.Matrix3().getNormalMatrix(toNorm);

  const buckets: Array<{ pos: number[]; norm: number[]; uv: number[]; minY: number; maxY: number; sumX: number; sumY: number; sumZ: number; count: number }> = [
    { pos: [], norm: [], uv: [], minY: Infinity, maxY: -Infinity, sumX: 0, sumY: 0, sumZ: 0, count: 0 }, // 0: FL
    { pos: [], norm: [], uv: [], minY: Infinity, maxY: -Infinity, sumX: 0, sumY: 0, sumZ: 0, count: 0 }, // 1: FR
    { pos: [], norm: [], uv: [], minY: Infinity, maxY: -Infinity, sumX: 0, sumY: 0, sumZ: 0, count: 0 }, // 2: RL
    { pos: [], norm: [], uv: [], minY: Infinity, maxY: -Infinity, sumX: 0, sumY: 0, sumZ: 0, count: 0 }, // 3: RR
  ];

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const nTmp = new THREE.Vector3();

  for (let i = 0; i < posAttr.count; i += 3) {
    vA.fromBufferAttribute(posAttr, i).applyMatrix4(toNorm);
    vB.fromBufferAttribute(posAttr, i + 1).applyMatrix4(toNorm);
    vC.fromBufferAttribute(posAttr, i + 2).applyMatrix4(toNorm);
    const cx = (vA.x + vB.x + vC.x) / 3;
    const cz = (vA.z + vB.z + vC.z) / 3;
    const isRight = cx >= 0;
    const isRear = cz >= 0;
    const bIdx = (isRear ? 2 : 0) + (isRight ? 1 : 0);
    const b = buckets[bIdx];

    const verts = [vA, vB, vC];
    for (let k = 0; k < 3; k++) {
      const v = verts[k];
      b.pos.push(v.x, v.y, v.z);
      if (v.y < b.minY) b.minY = v.y;
      if (v.y > b.maxY) b.maxY = v.y;
      b.sumX += v.x;
      b.sumY += v.y;
      b.sumZ += v.z;
      b.count++;

      if (normAttr) {
        nTmp.fromBufferAttribute(normAttr, i + k).applyMatrix3(normMat).normalize();
        b.norm.push(nTmp.x, nTmp.y, nTmp.z);
      }
      if (uvAttr) {
        b.uv.push(uvAttr.getX(i + k), uvAttr.getY(i + k));
      }
    }
  }

  srcGeo.dispose();

  const out: WheelTemplate[] = [];
  for (let i = 0; i < 4; i++) {
    const b = buckets[i];
    if (b.count === 0) continue;
    const cx = b.sumX / b.count;
    const cy = (b.minY + b.maxY) * 0.5;
    const cz = b.sumZ / b.count;
    const radius = Math.max(0.24, (b.maxY - b.minY) * 0.5);

    const localPos = new Float32Array(b.pos.length);
    for (let j = 0; j < b.pos.length; j += 3) {
      localPos[j] = b.pos[j] - cx;
      localPos[j + 1] = b.pos[j + 1] - cy;
      localPos[j + 2] = b.pos[j + 2] - cz;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(localPos, 3));
    if (b.norm.length > 0) geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    if (b.uv.length > 0) geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    const subMesh = new THREE.Mesh(geo, tireMesh.material);
    subMesh.name = `SplitWheel_${i}`;
    subMesh.castShadow = true;

    const spinRoot = new THREE.Group();
    spinRoot.add(subMesh);
    const caliperRoot = new THREE.Group();

    out.push({
      cx,
      cy,
      cz,
      isFront: i < 2,
      radius,
      spinRoot,
      caliperRoot,
    });
  }

  if (out.length === 4) {
    tireMesh.removeFromParent();
  }
  return out;
}

const GLB_IDB_NAME = 'shuto_glb_models_v1';
const GLB_IDB_STORE = 'models';
const GLB_CACHE_STORAGE_NAME = 'shuto-glb-models-v1';

let manifestPromise: Promise<Record<string, string>> | null = null;
let idbPromise: Promise<IDBDatabase | null> | null = null;

function getModelManifest(): Promise<Record<string, string>> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve({});
  }
  if (!manifestPromise) {
    manifestPromise = fetch('/api/model-manifest', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!res.ok) return {};
        const data = (await res.json()) as { models?: Record<string, string> };
        return data && typeof data.models === 'object' && data.models ? data.models : {};
      })
      .catch(() => ({}));
  }
  return manifestPromise;
}

function openGlbIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (!idbPromise) {
    idbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(GLB_IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(GLB_IDB_STORE)) {
            db.createObjectStore(GLB_IDB_STORE, { keyPath: 'url' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return idbPromise;
}

interface StoredGlbRecord {
  url: string;
  version: string;
  buffer: ArrayBuffer;
  updatedAt: number;
}

async function readGlbFromDeviceStorage(
  url: string,
  expectedVersion: string
): Promise<ArrayBuffer | null> {
  const db = await openGlbIdb();
  if (db) {
    const rec = await new Promise<StoredGlbRecord | null>((resolve) => {
      try {
        const tx = db.transaction(GLB_IDB_STORE, 'readonly');
        const store = tx.objectStore(GLB_IDB_STORE);
        const getReq = store.get(url);
        getReq.onsuccess = () => resolve((getReq.result as StoredGlbRecord | undefined) ?? null);
        getReq.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (rec && rec.buffer instanceof ArrayBuffer) {
      if (!expectedVersion || rec.version === expectedVersion) {
        return rec.buffer;
      }
    }
  }

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(GLB_CACHE_STORAGE_NAME);
      const cachedRes = await cache.match(url);
      if (cachedRes) {
        const cachedVer = cachedRes.headers.get('X-Shuto-Model-Version') ?? '';
        if (!expectedVersion || cachedVer === expectedVersion) {
          return await cachedRes.arrayBuffer();
        }
      }
    } catch {
      // Ignore CacheStorage failures on insecure/restricted contexts
    }
  }
  return null;
}

async function writeGlbToDeviceStorage(
  url: string,
  version: string,
  buffer: ArrayBuffer
): Promise<void> {
  const db = await openGlbIdb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(GLB_IDB_STORE, 'readwrite');
        const store = tx.objectStore(GLB_IDB_STORE);
        store.put({
          url,
          version,
          buffer: buffer.slice(0),
          updatedAt: Date.now(),
        } satisfies StoredGlbRecord);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(GLB_CACHE_STORAGE_NAME);
      await cache.put(
        url,
        new Response(buffer.slice(0), {
          headers: {
            'Content-Type': 'model/gltf-binary',
            'X-Shuto-Model-Version': version,
          },
        })
      );
    } catch {
      // Ignore CacheStorage quota/context errors
    }
  }
}

async function fetchGlbArrayBufferCached(
  url: string,
  opts?: { onSource?: (fromNetwork: boolean) => void; bypassCache?: boolean }
): Promise<ArrayBuffer> {
  if (typeof window === 'undefined') {
    const res = await fetch(url, { credentials: 'same-origin', cache: 'default' });
    if (!res.ok) {
      const cType = res.headers.get('content-type') || 'unknown';
      throw new Error(`Failed to fetch ${url}: HTTP ${res.status} (${cType})`);
    }
    const buf = await res.arrayBuffer();
    validateGlbBuffer(buf);
    return buf;
  }

  const manifest = await getModelManifest();
  const expectedVersion = manifest[url] ?? '';

  if (!opts?.bypassCache) {
    try {
      const cachedBuf = await readGlbFromDeviceStorage(url, expectedVersion);
      if (cachedBuf) {
        validateGlbBuffer(cachedBuf);
        opts?.onSource?.(false);
        return cachedBuf;
      }
    } catch {
      // Corrupted cached entry -> fall through and re-download fresh copy
    }
  }

  opts?.onSource?.(true);
  const fetchUrl = expectedVersion
    ? `${url}?v=${encodeURIComponent(expectedVersion)}`
    : opts?.bypassCache
      ? `${url}?v=${Date.now()}`
      : url;
  const res = await fetch(fetchUrl, {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!res.ok) {
    const cType = res.headers.get('content-type') || 'unknown';
    throw new Error(`Failed to fetch ${url}: HTTP ${res.status} (${cType})`);
  }
  const arrayBuffer = await res.arrayBuffer();
  validateGlbBuffer(arrayBuffer);
  await writeGlbToDeviceStorage(url, expectedVersion || 'v1', arrayBuffer);
  return arrayBuffer;
}

export interface GlbPrewarmProgress {
  active: boolean;
  done: number;
  total: number;
  networkDownloads: number;
  currentLabel: string;
  percent: number;
  reloading: boolean;
}

const prewarmSpecs = Array.from(
  new Map(Object.values(GLB_MODEL_SPECS).map((s) => [s.url, s])).values()
);
let prewarmProgress: GlbPrewarmProgress = {
  active: false,
  done: 0,
  total: prewarmSpecs.length,
  networkDownloads: 0,
  currentLabel: '',
  percent: 0,
  reloading: false,
};
const prewarmListeners = new Set<(snap: GlbPrewarmProgress) => void>();

function emitPrewarmProgress(): void {
  const snap = { ...prewarmProgress };
  for (const cb of prewarmListeners) {
    cb(snap);
  }
}

export function getGlbPrewarmProgress(): GlbPrewarmProgress {
  return { ...prewarmProgress };
}

export function subscribeGlbPrewarmProgress(
  listener: (snap: GlbPrewarmProgress) => void
): () => void {
  prewarmListeners.add(listener);
  listener(getGlbPrewarmProgress());
  return () => {
    prewarmListeners.delete(listener);
  };
}

let prewarmRunToken = 0;
let prewarmStarted = false;
/**
 * Quietly caches all 11 GLB models into device IndexedDB/CacheStorage one-by-one while on menus,
 * pausing immediately whenever the player enters a live race so slow Wi-Fi gameplay never stalls.
 */
export function startBackgroundGlbDeviceCache(
  canContinue: () => boolean,
  forceReload: boolean = false
): void {
  if (typeof window === 'undefined') return;
  if (prewarmStarted && !forceReload) return;
  prewarmStarted = true;
  const runToken = ++prewarmRunToken;
  prewarmProgress = {
    active: true,
    done: 0,
    total: prewarmSpecs.length,
    networkDownloads: forceReload ? 1 : 0,
    currentLabel: prewarmSpecs[0]?.label ?? '',
    percent: 0,
    reloading: forceReload,
  };
  emitPrewarmProgress();

  (async () => {
    let doneCount = 0;
    let netCount = forceReload ? 1 : 0;
    for (const spec of prewarmSpecs) {
      if (runToken !== prewarmRunToken) return;
      while (!canContinue()) {
        if (runToken !== prewarmRunToken) return;
        await new Promise((r) => window.setTimeout(r, 1200));
      }
      prewarmProgress = {
        active: true,
        done: doneCount,
        total: prewarmSpecs.length,
        networkDownloads: netCount,
        currentLabel: spec.label,
        percent: Math.round((doneCount / Math.max(1, prewarmSpecs.length)) * 100),
        reloading: forceReload,
      };
      emitPrewarmProgress();
      try {
        await fetchGlbArrayBufferCached(spec.url, {
          bypassCache: forceReload,
          onSource: (fromNet) => {
            if (fromNet) {
              netCount += 1;
              prewarmProgress = {
                ...prewarmProgress,
                networkDownloads: netCount,
              };
              emitPrewarmProgress();
            }
          },
        });
      } catch {
        // Skip failed prewarm silently
      }
      if (runToken !== prewarmRunToken) return;
      doneCount += 1;
      prewarmProgress = {
        active: doneCount < prewarmSpecs.length,
        done: doneCount,
        total: prewarmSpecs.length,
        networkDownloads: netCount,
        currentLabel: doneCount < prewarmSpecs.length ? spec.label : 'READY',
        percent: Math.round((doneCount / Math.max(1, prewarmSpecs.length)) * 100),
        reloading: forceReload && doneCount < prewarmSpecs.length,
      };
      emitPrewarmProgress();
      await new Promise((r) => window.setTimeout(r, 150));
    }
    prewarmProgress = {
      active: false,
      done: prewarmSpecs.length,
      total: prewarmSpecs.length,
      networkDownloads: netCount,
      currentLabel: 'READY',
      percent: 100,
      reloading: false,
    };
    emitPrewarmProgress();
  })();
}

/**
 * Deletes all locally cached .glb models (IndexedDB + CacheStorage + manifest cache)
 * and immediately re-downloads every model fresh with live progress updates.
 */
export async function reloadAllCachedGlbModels(
  canContinue: () => boolean = () => true
): Promise<void> {
  if (typeof window === 'undefined') return;
  prewarmRunToken += 1;
  manifestPromise = null;

  const db = await openGlbIdb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(GLB_IDB_STORE, 'readwrite');
        tx.objectStore(GLB_IDB_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  if (typeof caches !== 'undefined') {
    try {
      await caches.delete(GLB_CACHE_STORAGE_NAME);
    } catch {
      // Ignore
    }
  }

  startBackgroundGlbDeviceCache(canContinue, true);
}

async function fetchAndParseGlb(url: string): Promise<{
  gltf: GLTF;
  ae86DiffuseTexture: THREE.Texture | null;
  rx7EmissiveColors: Map<string, [number, number, number]>;
}> {
  const arrayBuffer = await fetchGlbArrayBufferCached(url);

  const chunks = parseGlbHeaderChunks(arrayBuffer);
  let ae86DiffuseTexture: THREE.Texture | null = null;
  if (url.includes('toyota-ae86')) {
    ae86DiffuseTexture = await extractImageFromGlbBuffer(arrayBuffer, chunks, 0);
  }
  const rx7EmissiveColors = url.includes('mazda-rx7')
    ? extractRx7EmissiveMap(chunks)
    : new Map<string, [number, number, number]>();

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(DRACO_DECODER_PATH);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(dracoLoader);

  try {
    const gltf = await new Promise<GLTF>((resolve, reject) => {
      loader.parse(arrayBuffer, '/models/', resolve, (err) => {
        reject(err instanceof Error ? err : new Error(String(err)));
      });
    });
    return { gltf, ae86DiffuseTexture, rx7EmissiveColors };
  } finally {
    dracoLoader.dispose();
  }
}

function getFloorGroundingMinY(
  normRoot: THREE.Object3D,
  spec: GlbModelSpec
): number {
  let lowestWheelMinY = Infinity;

  if (spec.family === 'ucb') {
    normRoot.traverse((obj) => {
      if (/_Wheel(?:Stock|Sport)_(?:FL|FR|RL|RR)$/i.test(obj.name)) {
        const b = new THREE.Box3().setFromObject(obj);
        if (Number.isFinite(b.min.y)) lowestWheelMinY = Math.min(lowestWheelMinY, b.min.y);
      }
    });
  } else if (spec.family === 'cheetah') {
    normRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh && /wheel_lf\.?child/i.test(obj.name)) {
        const b = new THREE.Box3().setFromObject(obj);
        if (Number.isFinite(b.min.y)) lowestWheelMinY = Math.min(lowestWheelMinY, b.min.y);
      }
    });
  } else if (spec.family === 'f40') {
    normRoot.traverse((obj) => {
      if (/^Tire\.\d+/i.test(obj.name)) {
        const b = new THREE.Box3().setFromObject(obj);
        if (Number.isFinite(b.min.y)) lowestWheelMinY = Math.min(lowestWheelMinY, b.min.y);
      }
    });
  } else if (spec.family === 'lowpoly') {
    normRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh && /^tire/i.test(obj.name)) {
        const b = new THREE.Box3().setFromObject(obj);
        if (Number.isFinite(b.min.y)) lowestWheelMinY = Math.min(lowestWheelMinY, b.min.y);
      }
    });
  } else if (spec.family === 'rx7') {
    normRoot.traverse((obj) => {
      if (
        obj instanceof THREE.Mesh &&
        getMeshMaterialNames(obj).some((n) => n.toLowerCase() === 'material_7')
      ) {
        const part = partitionMeshConnectedComponents(obj, normRoot);
        if (part) {
          for (const c of part.components) {
            if (c.triIndices.length >= 40 && c.size.y > 0.35) {
              lowestWheelMinY = Math.min(lowestWheelMinY, c.box.min.y);
            }
          }
        }
      }
    });
  }

  if (Number.isFinite(lowestWheelMinY)) {
    return lowestWheelMinY;
  }
  const fullBox = new THREE.Box3().setFromObject(normRoot);
  return fullBox.min.y;
}

function extractWheelsForModel(
  raw: THREE.Object3D,
  normRoot: THREE.Object3D,
  spec: GlbModelSpec
): WheelTemplate[] {
  const wheels: WheelTemplate[] = [];

  const attachCornerMeshes = (
    wheelObjs: THREE.Object3D[],
    caliperObjs: THREE.Object3D[],
    forceFront?: boolean
  ) => {
    const unionBox = new THREE.Box3();
    for (const o of wheelObjs) unionBox.expandByObject(o);
    if (unionBox.isEmpty()) return;

    const center = new THREE.Vector3();
    unionBox.getCenter(center);
    const radius = Math.max(0.24, (unionBox.max.y - unionBox.min.y) * 0.5);

    const pivotAnchor = new THREE.Group();
    pivotAnchor.position.copy(center);
    normRoot.add(pivotAnchor);
    pivotAnchor.updateMatrixWorld(true);

    const spinRoot = new THREE.Group();
    const caliperRoot = new THREE.Group();
    pivotAnchor.add(spinRoot);
    pivotAnchor.add(caliperRoot);
    pivotAnchor.updateMatrixWorld(true);

    for (const o of wheelObjs) {
      spinRoot.attach(o);
    }
    for (const c of caliperObjs) {
      caliperRoot.attach(c);
    }

    normRoot.remove(pivotAnchor);
    wheels.push({
      cx: center.x,
      cy: center.y,
      cz: center.z,
      isFront: forceFront !== undefined ? forceFront : center.z < 0,
      radius,
      spinRoot,
      caliperRoot,
    });
  };

  if (spec.family === 'f40') {
    const tireGroups: THREE.Object3D[] = [];
    raw.traverse((obj) => {
      if (/^Tire\.\d+/i.test(obj.name)) tireGroups.push(obj);
    });
    for (const tg of tireGroups) {
      const meshes: THREE.Mesh[] = [];
      let tireMesh: THREE.Mesh | null = null;
      tg.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          meshes.push(child);
          if (!tireMesh && getMeshMaterialNames(child).some((n) => n.toLowerCase() === 'tires')) {
            tireMesh = child;
          }
        }
      });
      const wheelBox = new THREE.Box3().setFromObject(tireMesh ?? tg);
      const center = new THREE.Vector3();
      wheelBox.getCenter(center);
      const radius = Math.max(0.24, (wheelBox.max.y - wheelBox.min.y) * 0.5);

      const pivotAnchor = new THREE.Group();
      pivotAnchor.position.copy(center);
      normRoot.add(pivotAnchor);
      pivotAnchor.updateMatrixWorld(true);

      const spinRoot = new THREE.Group();
      const caliperRoot = new THREE.Group();
      pivotAnchor.add(spinRoot);
      pivotAnchor.add(caliperRoot);
      pivotAnchor.updateMatrixWorld(true);

      for (const m of meshes) {
        if (getMeshMaterialNames(m).some(isCaliperMaterialName)) caliperRoot.attach(m);
        else spinRoot.attach(m);
      }
      tg.removeFromParent();
      normRoot.remove(pivotAnchor);
      wheels.push({
        cx: center.x,
        cy: center.y,
        cz: center.z,
        isFront: center.z < 0,
        radius,
        spinRoot,
        caliperRoot,
      });
    }
    return wheels;
  }

  if (spec.family === 'ucb') {
    const corners: Array<'FL' | 'FR' | 'RL' | 'RR'> = ['FL', 'FR', 'RL', 'RR'];
    const wheelMap = new Map<string, THREE.Object3D[]>();
    const caliperMap = new Map<string, THREE.Object3D[]>();
    for (const c of corners) {
      wheelMap.set(c, []);
      caliperMap.set(c, []);
    }

    raw.traverse((obj) => {
      const wm = obj.name.match(/_Wheel(?:Stock|Sport)_(FL|FR|RL|RR)$/i);
      if (wm) {
        wheelMap.get(wm[1].toUpperCase())?.push(obj);
      }
      const cm = obj.name.match(/_Caliper(?:Stock|Sport)_(FL|FR|RL|RR)$/i);
      if (cm) {
        caliperMap.get(cm[1].toUpperCase())?.push(obj);
      }
    });

    for (const c of corners) {
      const wList = wheelMap.get(c) ?? [];
      const cList = caliperMap.get(c) ?? [];
      if (wList.length > 0) {
        attachCornerMeshes(wList, cList, c === 'FL' || c === 'FR');
      }
    }
    return wheels;
  }

  if (spec.family === 'cheetah') {
    const wheelMeshes: THREE.Mesh[] = [];
    const caliperMeshes: THREE.Mesh[] = [];
    raw.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (/wheel_lf\.?child/i.test(obj.name)) {
          wheelMeshes.push(obj);
        } else {
          const b = new THREE.Box3().setFromObject(obj);
          const sz = new THREE.Vector3();
          b.getSize(sz);
          const ctr = new THREE.Vector3();
          b.getCenter(ctr);
          // Match brake calipers near wheels (Object_97/99/101/103: ~0.06 x 0.26 x 0.08)
          if (sz.x < 0.14 && sz.y > 0.18 && sz.y < 0.36 && sz.z < 0.16 && Math.abs(ctr.x) > 0.65 && Math.abs(ctr.z) > 0.9) {
            caliperMeshes.push(obj);
          }
        }
      }
    });

    for (const wm of wheelMeshes) {
      const wb = new THREE.Box3().setFromObject(wm);
      const wc = new THREE.Vector3();
      wb.getCenter(wc);
      const matchingCals = caliperMeshes.filter((cm) => {
        const cc = new THREE.Vector3();
        new THREE.Box3().setFromObject(cm).getCenter(cc);
        return Math.sign(cc.x) === Math.sign(wc.x) && Math.sign(cc.z) === Math.sign(wc.z);
      });
      attachCornerMeshes([wm], matchingCals, wc.z < 0);
    }
    return wheels;
  }

  if (spec.family === 'lowpoly') {
    let tireMesh: THREE.Mesh | null = null;
    raw.traverse((obj) => {
      if (!tireMesh && obj instanceof THREE.Mesh && /^tire/i.test(obj.name)) {
        tireMesh = obj;
      }
    });
    if (tireMesh) {
      return splitMergedTiresIntoFourCorners(tireMesh, normRoot);
    }
    return [];
  }

  if (spec.family === 'ae86') {
    // Group AE86 cylinder/circle wheel assemblies by 4 quadrants & equalize tire floor contact!
    const corners: Array<Array<{ mesh: THREE.Mesh; minY: number }>> = [[], [], [], []];
    const tmpBox = new THREE.Box3();
    const tmpSize = new THREE.Vector3();
    const tmpCenter = new THREE.Vector3();

    raw.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (!/^(Cylinder|Circle)/i.test(obj.name)) return;
      // Exclude windshield wipers / exhaust / steering column
      if (/^(Cylinder\.?0?(11|12|16|17))/i.test(obj.name)) return;

      tmpBox.setFromObject(obj);
      tmpBox.getSize(tmpSize);
      tmpBox.getCenter(tmpCenter);
      if (
        Math.abs(tmpCenter.x) > 0.48 &&
        Math.abs(tmpCenter.z) > 0.65 &&
        tmpCenter.y < 0.62 &&
        tmpSize.y < 0.85
      ) {
        const idx = (tmpCenter.z >= 0 ? 2 : 0) + (tmpCenter.x >= 0 ? 1 : 0);
        corners[idx].push({ mesh: obj, minY: tmpBox.min.y });
      }
    });

    for (let i = 0; i < 4; i++) {
      const bucket = corners[i];
      if (bucket.length === 0) continue;
      let bucketMinY = Infinity;
      for (const item of bucket) {
        if (item.minY < bucketMinY) bucketMinY = item.minY;
      }
      // Lift or drop each corner assembly so every AE86 tire bottom sits cleanly at y = +0.012
      const dy = 0.012 - bucketMinY;
      if (Math.abs(dy) > 0.002) {
        const wrap = new THREE.Group();
        normRoot.add(wrap);
        normRoot.updateMatrixWorld(true);
        for (const item of bucket) {
          wrap.attach(item.mesh);
        }
        wrap.position.y += dy;
        wrap.updateMatrixWorld(true);
        attachCornerMeshes(bucket.map((b) => b.mesh), [], i < 2);
        wrap.removeFromParent();
      } else {
        attachCornerMeshes(bucket.map((b) => b.mesh), [], i < 2);
      }
    }
    return wheels;
  }

  if (spec.family === 'rx7') {
    // Low Poly RX-7 merges wheels, brakes, and body trim by material AND bakes ~39° steering onto the front wheels.
    // Partition wheel/brake meshes into connected components, un-steer each corner via minimal tire lateral width,
    // and attach each straightened wheel + rotor + caliper assembly to independent spin/steer pivots.
    let tireMesh: THREE.Mesh | null = null;
    const wheelCandidateMeshes: THREE.Mesh[] = [];
    const wheelMatSet = new Set([
      'material_6',
      'material_7',
      'material_8',
      'material_9',
      'material_0',
      'material_1',
      'material_19',
    ]);

    raw.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const matNames = getMeshMaterialNames(obj).map((n) => n.toLowerCase());
      if (matNames.some((n) => wheelMatSet.has(n))) {
        wheelCandidateMeshes.push(obj);
        if (!tireMesh && matNames.includes('material_7')) {
          tireMesh = obj;
        }
      }
    });

    if (!tireMesh) return [];
    const tirePartition = partitionMeshConnectedComponents(tireMesh, normRoot);
    if (!tirePartition) return [];

    const tireComps = tirePartition.components.filter(
      (c) => c.triIndices.length >= 40 && c.size.y > 0.35 && c.size.y < 1.15
    );
    if (tireComps.length !== 4) return [];

    interface Rx7Corner {
      cx: number;
      cy: number;
      cz: number;
      radius: number;
      isFront: boolean;
      thetaStraight: number;
      spinRoot: THREE.Group;
      caliperRoot: THREE.Group;
    }

    const corners: Rx7Corner[] = tireComps.map((tc) => {
      const cx = tc.center.x;
      const cy = (tc.box.min.y + tc.box.max.y) * 0.5;
      const cz = tc.center.z;
      const radius = Math.max(0.24, tc.size.y * 0.5);

      // Scan yaw angles [-60°, +60°] to find exact rotation that aligns the tire tread straight along Z
      let bestTheta = 0;
      let minWidth = Infinity;
      const stepRad = (0.25 * Math.PI) / 180;
      const maxRad = (60 * Math.PI) / 180;
      for (let theta = -maxRad; theta <= maxRad + 1e-6; theta += stepRad) {
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        let minX = Infinity;
        let maxX = -Infinity;
        for (const tIdx of tc.triIndices) {
          for (let k = 0; k < 3; k++) {
            const vi = tIdx * 3 + k;
            const lx = tirePartition.normPos[vi * 3] - cx;
            const lz = tirePartition.normPos[vi * 3 + 2] - cz;
            const rx = lx * cosT + lz * sinT;
            if (rx < minX) minX = rx;
            if (rx > maxX) maxX = rx;
          }
        }
        const width = maxX - minX;
        if (width < minWidth) {
          minWidth = width;
          bestTheta = theta;
        }
      }

      return {
        cx,
        cy,
        cz,
        radius,
        isFront: cz < 0,
        thetaStraight: Math.abs(bestTheta) < 0.02 ? 0 : bestTheta,
        spinRoot: new THREE.Group(),
        caliperRoot: new THREE.Group(),
      };
    });

    for (const mesh of wheelCandidateMeshes) {
      const matNames = getMeshMaterialNames(mesh).map((n) => n.toLowerCase());
      const isTireMesh = matNames.includes('material_7');
      const isCaliperMesh = matNames.includes('material_1') || matNames.includes('material_19');
      const part = isTireMesh ? tirePartition : partitionMeshConnectedComponents(mesh, normRoot);
      if (!part) continue;

      const extractedTris = new Set<number>();
      const cornerBuckets: number[][] = corners.map(() => []);

      for (const comp of part.components) {
        if (isTireMesh && comp.triIndices.length < 40) continue;
        const maxDim = Math.max(comp.size.x, comp.size.y, comp.size.z);
        let matchedIdx = -1;
        let bestDist = Infinity;
        for (let ci = 0; ci < corners.length; ci++) {
          const corner = corners[ci];
          if (maxDim > corner.radius * 2.45) continue;
          const dx = comp.center.x - corner.cx;
          const dy = comp.center.y - corner.cy;
          const dz = comp.center.z - corner.cz;
          const dist = Math.hypot(dx, dy, dz);
          if (dist <= corner.radius * 0.62 && dist < bestDist) {
            bestDist = dist;
            matchedIdx = ci;
          }
        }
        if (matchedIdx >= 0) {
          for (const tIdx of comp.triIndices) {
            extractedTris.add(tIdx);
            cornerBuckets[matchedIdx].push(tIdx);
          }
        }
      }

      if (extractedTris.size === 0) continue;

      // Build straightened corner sub-meshes (centered on wheel axle and rotated by thetaStraight)
      for (let ci = 0; ci < corners.length; ci++) {
        const triList = cornerBuckets[ci];
        if (triList.length === 0) continue;
        const corner = corners[ci];
        const cosT = Math.cos(corner.thetaStraight);
        const sinT = Math.sin(corner.thetaStraight);
        const vCount = triList.length * 3;
        const posOut = new Float32Array(vCount * 3);
        const normOut = part.normNorm ? new Float32Array(vCount * 3) : null;
        const uvOut = part.srcUv ? new Float32Array(vCount * 2) : null;

        let cursor = 0;
        for (const tIdx of triList) {
          for (let k = 0; k < 3; k++) {
            const vi = tIdx * 3 + k;
            const lx = part.normPos[vi * 3] - corner.cx;
            const ly = part.normPos[vi * 3 + 1] - corner.cy;
            const lz = part.normPos[vi * 3 + 2] - corner.cz;
            posOut[cursor * 3] = lx * cosT + lz * sinT;
            posOut[cursor * 3 + 1] = ly;
            posOut[cursor * 3 + 2] = -lx * sinT + lz * cosT;

            if (part.normNorm && normOut) {
              const nx = part.normNorm[vi * 3];
              const ny = part.normNorm[vi * 3 + 1];
              const nz = part.normNorm[vi * 3 + 2];
              normOut[cursor * 3] = nx * cosT + nz * sinT;
              normOut[cursor * 3 + 1] = ny;
              normOut[cursor * 3 + 2] = -nx * sinT + nz * cosT;
            }
            if (part.srcUv && uvOut) {
              uvOut[cursor * 2] = part.srcUv[vi * 2];
              uvOut[cursor * 2 + 1] = part.srcUv[vi * 2 + 1];
            }
            cursor++;
          }
        }

        const wGeo = new THREE.BufferGeometry();
        wGeo.setAttribute('position', new THREE.BufferAttribute(posOut, 3));
        if (normOut) wGeo.setAttribute('normal', new THREE.BufferAttribute(normOut, 3));
        if (uvOut) wGeo.setAttribute('uv', new THREE.BufferAttribute(uvOut, 2));
        wGeo.computeBoundingBox();
        wGeo.computeBoundingSphere();

        const wMesh = new THREE.Mesh(wGeo, mesh.material);
        wMesh.name = `${mesh.name}_Wheel_${ci}`;
        wMesh.castShadow = true;
        if (isCaliperMesh) {
          corner.caliperRoot.add(wMesh);
        } else {
          corner.spinRoot.add(wMesh);
        }
      }

      // Rebuild remaining non-wheel triangles on the original body mesh in original local coordinates
      const keptTriCount = part.triCount - extractedTris.size;
      if (keptTriCount <= 0) {
        mesh.removeFromParent();
      } else {
        const keepPos = new Float32Array(keptTriCount * 9);
        const keepNorm = part.srcNorm ? new Float32Array(keptTriCount * 9) : null;
        const keepUv = part.srcUv ? new Float32Array(keptTriCount * 6) : null;
        let kCursor = 0;
        for (let t = 0; t < part.triCount; t++) {
          if (extractedTris.has(t)) continue;
          for (let k = 0; k < 3; k++) {
            const vi = t * 3 + k;
            keepPos[kCursor * 3] = part.srcPos[vi * 3];
            keepPos[kCursor * 3 + 1] = part.srcPos[vi * 3 + 1];
            keepPos[kCursor * 3 + 2] = part.srcPos[vi * 3 + 2];
            if (part.srcNorm && keepNorm) {
              keepNorm[kCursor * 3] = part.srcNorm[vi * 3];
              keepNorm[kCursor * 3 + 1] = part.srcNorm[vi * 3 + 1];
              keepNorm[kCursor * 3 + 2] = part.srcNorm[vi * 3 + 2];
            }
            if (part.srcUv && keepUv) {
              keepUv[kCursor * 2] = part.srcUv[vi * 2];
              keepUv[kCursor * 2 + 1] = part.srcUv[vi * 2 + 1];
            }
            kCursor++;
          }
        }
        const keepGeo = new THREE.BufferGeometry();
        keepGeo.setAttribute('position', new THREE.BufferAttribute(keepPos, 3));
        if (keepNorm) keepGeo.setAttribute('normal', new THREE.BufferAttribute(keepNorm, 3));
        if (keepUv) keepGeo.setAttribute('uv', new THREE.BufferAttribute(keepUv, 2));
        keepGeo.computeBoundingBox();
        keepGeo.computeBoundingSphere();
        mesh.geometry.dispose();
        mesh.geometry = keepGeo;
      }
    }

    for (const c of corners) {
      wheels.push({
        cx: c.cx,
        cy: c.cy,
        cz: c.cz,
        isFront: c.isFront,
        radius: c.radius,
        spinRoot: c.spinRoot,
        caliperRoot: c.caliperRoot,
      });
    }
    return wheels;
  }

  return wheels;
}

export interface NormalizedCarAnchor {
  centerX: number;
  centerZ: number;
  source: 'wheels' | 'painted_body' | 'raw_bounds';
}

export function computeNormalizedCarAnchor(
  normRoot: THREE.Object3D,
  family: GlbModelSpec['family']
): NormalizedCarAnchor {
  normRoot.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(normRoot);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  const wheelBox = new THREE.Box3();
  const paintedBodyBox = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  const tmpCenter = new THREE.Vector3();
  const tmpSize = new THREE.Vector3();

  normRoot.traverse((obj) => {
    const name = obj.name || '';

    // 1. Collect wheel assemblies for wheel-track & wheelbase midpoint centering
    if (family === 'ucb') {
      if (/_Wheel(?:Stock|Sport)_(?:FL|FR|RL|RR)$/i.test(name)) {
        wheelBox.expandByObject(obj);
      }
    } else if (family === 'f40') {
      if (
        /^Tire\.\d+/i.test(name) ||
        (obj instanceof THREE.Mesh &&
          getMeshMaterialNames(obj).some((n) => n.toLowerCase() === 'tires'))
      ) {
        wheelBox.expandByObject(obj);
      }
    } else if (family === 'cheetah') {
      if (obj instanceof THREE.Mesh && /wheel_lf\.?child/i.test(name)) {
        wheelBox.expandByObject(obj);
      }
    } else if (family === 'lowpoly') {
      if (obj instanceof THREE.Mesh && /^tire/i.test(name)) {
        wheelBox.expandByObject(obj);
      }
    } else if (family === 'ae86') {
      if (
        obj instanceof THREE.Mesh &&
        /^(Cylinder|Circle)/i.test(name) &&
        !/^(Cylinder\.?0?(11|12|16|17))/i.test(name)
      ) {
        tmpBox.setFromObject(obj);
        tmpBox.getCenter(tmpCenter);
        tmpBox.getSize(tmpSize);
        if (
          Math.abs(tmpCenter.x - rawCenter.x) > rawSize.x * 0.22 &&
          Math.abs(tmpCenter.z - rawCenter.z) > rawSize.z * 0.14 &&
          tmpCenter.y - rawBox.min.y < rawSize.y * 0.45 &&
          tmpSize.y < rawSize.y * 0.65
        ) {
          wheelBox.union(tmpBox);
        }
      }
    }

    // 2. Collect union of ALL main painted body meshes (never overwrite with single sub-meshes)
    if (obj instanceof THREE.Mesh) {
      const matNames = getMeshMaterialNames(obj).map((n) => n.toLowerCase());
      if (
        matNames.some(
          (n) =>
            n === 'paint' ||
            n.includes('bodymat') ||
            n === 'thunderbolt96_body' ||
            n.includes('smallspecmap_primary') ||
            n === '02_-_default'
        )
      ) {
        paintedBodyBox.expandByObject(obj);
      }
    }
  });

  if (!wheelBox.isEmpty()) {
    const wheelSize = new THREE.Vector3();
    const wheelCenter = new THREE.Vector3();
    wheelBox.getSize(wheelSize);
    wheelBox.getCenter(wheelCenter);
    if (wheelSize.x > rawSize.x * 0.45 && wheelSize.z > rawSize.z * 0.35) {
      return {
        centerX: wheelCenter.x,
        centerZ: wheelCenter.z,
        source: 'wheels',
      };
    }
  }

  if (!paintedBodyBox.isEmpty()) {
    const paintedSize = new THREE.Vector3();
    const paintedCenter = new THREE.Vector3();
    paintedBodyBox.getSize(paintedSize);
    paintedBodyBox.getCenter(paintedCenter);
    if (paintedSize.x > rawSize.x * 0.45) {
      return {
        centerX: paintedCenter.x,
        centerZ: paintedCenter.z,
        source: 'painted_body',
      };
    }
  }

  return {
    centerX: rawCenter.x,
    centerZ: rawCenter.z,
    source: 'raw_bounds',
  };
}

/**
 * Converts static non-animated THREE.SkinnedMesh nodes (such as Grotti Cheetah's
 * body panels) into regular THREE.Mesh nodes in bind pose so Object3D.clone(true)
 * moves body panels and wheels together as a single rigid chassis.
 */
export function bakeStaticSkinnedMeshes(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  const skinnedList: THREE.SkinnedMesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedList.push(obj as THREE.SkinnedMesh);
    }
  });
  if (skinnedList.length === 0) return 0;

  const v = new THREE.Vector3();
  let converted = 0;

  for (const sm of skinnedList) {
    const parent = sm.parent;
    if (!parent) continue;
    if (sm.skeleton) {
      sm.skeleton.update();
    }

    const srcGeo = sm.geometry;
    const bakedGeo = srcGeo.clone();
    const posAttr = bakedGeo.getAttribute('position');
    if (posAttr && typeof sm.applyBoneTransform === 'function' && sm.skeleton) {
      const nextPositions = new Float32Array(posAttr.count * 3);
      for (let i = 0; i < posAttr.count; i++) {
        v.fromBufferAttribute(posAttr, i);
        sm.applyBoneTransform(i, v);
        nextPositions[i * 3] = v.x;
        nextPositions[i * 3 + 1] = v.y;
        nextPositions[i * 3 + 2] = v.z;
      }
      bakedGeo.setAttribute('position', new THREE.BufferAttribute(nextPositions, 3));
    }
    bakedGeo.deleteAttribute('skinIndex');
    bakedGeo.deleteAttribute('skinWeight');
    bakedGeo.computeBoundingBox();
    bakedGeo.computeBoundingSphere();

    const staticMesh = new THREE.Mesh(bakedGeo, sm.material);
    staticMesh.name = sm.name;
    staticMesh.position.copy(sm.position);
    staticMesh.quaternion.copy(sm.quaternion);
    staticMesh.scale.copy(sm.scale);
    staticMesh.visible = sm.visible;
    staticMesh.castShadow = sm.castShadow;
    staticMesh.receiveShadow = sm.receiveShadow;
    staticMesh.userData = { ...sm.userData };

    while (sm.children.length > 0) {
      staticMesh.add(sm.children[0]);
    }

    parent.add(staticMesh);
    parent.remove(sm);
    converted += 1;
  }

  root.updateMatrixWorld(true);
  return converted;
}

async function loadGlbTemplate(key: GlbModelKey): Promise<CachedGlbTemplate> {
  const spec = GLB_MODEL_SPECS[key];
  const { gltf, ae86DiffuseTexture, rx7EmissiveColors } = await fetchAndParseGlb(spec.url);
  const raw = gltf.scene;

  const normRoot = new THREE.Group();
  raw.rotation.set(0, spec.rotationY, 0);
  normRoot.add(raw);
  normRoot.updateMatrixWorld(true);

  // Bake static SkinnedMesh nodes (fixes Grotti Cheetah body detaching from wheels when cloned!)
  bakeStaticSkinnedMeshes(normRoot);

  // Remove flat floor shadow planes (e.g. Floor_Material #7_0 on RX-7 & Plane.008 on AE86)
  const toRemove: THREE.Object3D[] = [];
  raw.traverse((obj) => {
    if (isFloorShadowPlane(obj, normRoot)) {
      toRemove.push(obj);
    }
  });
  for (const r of toRemove) {
    r.removeFromParent();
  }
  normRoot.updateMatrixWorld(true);

  // Split UCB shared Blinkers & Police Lightbar meshes into Left/Right halves so signals & sirens flash independently
  if (spec.family === 'ucb') {
    const splitCandidates: THREE.Mesh[] = [];
    raw.traverse((obj) => {
      if (obj instanceof THREE.Mesh && /(Blinkers|Lightbar)/i.test(obj.name)) {
        splitCandidates.push(obj);
      }
    });
    for (const m of splitCandidates) {
      const split = splitMeshGeometryLeftRight(m, normRoot);
      if (split && m.parent) {
        const leftMesh = new THREE.Mesh(split.leftGeo, m.material);
        leftMesh.name = `${m.name}_LeftHalf`;
        const rightMesh = new THREE.Mesh(split.rightGeo, m.material);
        rightMesh.name = `${m.name}_RightHalf`;
        m.parent.add(leftMesh);
        m.parent.add(rightMesh);
        m.removeFromParent();
      }
    }
    normRoot.updateMatrixWorld(true);
  }

  const rawBox = new THREE.Box3().setFromObject(normRoot);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  const anchor = computeNormalizedCarAnchor(normRoot, spec.family);

  // Uniformly scale every GLB car so its overall road footprint matches the
  // procedural reference cars (~1.94m wide x ~4.56m long) without warping X/Y/Z proportions.
  const REF_WIDTH = 1.94;
  const lengthScale = spec.targetLength / Math.max(0.5, rawSize.z);
  const footprintScale = Math.sqrt(
    (REF_WIDTH * spec.targetLength) / Math.max(0.25, rawSize.x * rawSize.z)
  );
  const scale = Math.max(lengthScale * 0.92, Math.min(lengthScale * 1.18, footprintScale));
  raw.scale.setScalar(scale);
  raw.position.set(-anchor.centerX * scale, 0, -anchor.centerZ * scale);
  normRoot.updateMatrixWorld(true);

  const floorMinY = getFloorGroundingMinY(normRoot, spec);
  raw.position.y += 0.01 - floorMinY;
  normRoot.updateMatrixWorld(true);

  const normBox = new THREE.Box3().setFromObject(normRoot);
  const normSize = new THREE.Vector3();
  normBox.getSize(normSize);

  // Locate Steering Wheel / Dials mesh for steady LHD driver eye camera alignment
  const driverEyeLocalPos = new THREE.Vector3(-0.34, 0.94, -0.18);
  normRoot.traverse((obj) => {
    const name = (obj.name || '').toLowerCase();
    const isWheel =
      name.includes('steering_wheel') ||
      name.includes('steeringwheel');
    const isDials =
      obj instanceof THREE.Mesh &&
      getMeshMaterialNames(obj).some((n) => n.toLowerCase() === 'dials');

    if (isWheel || isDials) {
      const box = new THREE.Box3().setFromObject(obj);
      const center = new THREE.Vector3();
      box.getCenter(center);
      // Keep driver camera cleanly behind steering wheel inside cabin bounds
      driverEyeLocalPos.set(
        THREE.MathUtils.clamp(center.x, -0.48, 0.48),
        THREE.MathUtils.clamp(center.y + 0.24, 0.86, 1.10),
        THREE.MathUtils.clamp(center.z + 0.42, -0.35, 0.45)
      );
    }
  });

  const wheels = extractWheelsForModel(raw, normRoot, spec);
  let radiusSum = 0;
  for (const w of wheels) radiusSum += w.radius;

  normRoot.remove(raw);
  const bodyRoot = new THREE.Group();
  bodyRoot.add(raw);
  bodyRoot.updateMatrixWorld(true);

  const tpl: CachedGlbTemplate = {
    spec,
    bodyRoot,
    wheels,
    wheelRadius: wheels.length > 0 ? radiusSum / wheels.length : 0.32,
    driverEyeLocalPos,
    rearZ: normBox.max.z,
    width: normSize.x,
    ae86DiffuseTexture,
    rx7EmissiveColors,
  };
  cachedTemplates.set(key, tpl);
  touchTemplateLru(key);
  evictUnusedGlbTemplates([key]);
  return tpl;
}

export function getGlbTemplate(key: GlbModelKey): Promise<CachedGlbTemplate> {
  const existing = cachedTemplates.get(key);
  if (existing) {
    touchTemplateLru(key);
    if (getGlbModelLoadStatus(key).status !== 'ready') {
      setLoadStatus(key, 'ready', null);
    }
    return Promise.resolve(existing);
  }
  let p = templatePromises.get(key);
  if (!p) {
    setLoadStatus(key, 'loading', null);
    p = loadGlbTemplate(key)
      .then((tpl) => {
        setLoadStatus(key, 'ready', null);
        return tpl;
      })
      .catch((err) => {
        templatePromises.delete(key);
        const msg = err instanceof Error ? err.message : String(err);
        setLoadStatus(key, 'error', msg);
        console.error(`[GLB Car:${key}] Failed to load model:`, err);
        throw err;
      });
    templatePromises.set(key, p);
  }
  return p;
}

export function preloadGlbCarModel(key: GlbModelKey): void {
  if (typeof window === 'undefined' || cachedTemplates.has(key) || templatePromises.has(key)) return;
  void getGlbTemplate(key).catch(() => {
    // Error status stored cleanly
  });
}

/**
 * Retained for backwards compatibility, but intentionally loads on-demand only
 * so unused 3D car assets do not bloat browser RAM (~1.5-2GB saved).
 */
export function preloadAllPopularGlbModels(): void {
  // No-op: GLBs stream strictly on demand with LRU eviction.
}

export function preloadFerrariF40Model(): void {
  preloadGlbCarModel('ferrari_f40');
}

function getHeadlightTintHex(tint: PlayerCarCustomization['headlightTint']): number {
  switch (tint) {
    case 'jdm_yellow':
      return 0xfacc15;
    case 'ice_blue':
      return 0x38bdf8;
    case 'crimson':
      return 0xf43f5e;
    default:
      return 0xfff4d6;
  }
}

function applyPaintGloss(mat: THREE.MeshStandardMaterial, hex: string): void {
  mat.color.set(hex);
  mat.roughness = 0.24;
  mat.metalness = 0.38;
  const phys = mat as THREE.MeshPhysicalMaterial;
  if ('clearcoat' in phys) {
    phys.clearcoat = 0.85;
    phys.clearcoatRoughness = 0.08;
  }
  mat.needsUpdate = true;
}

function configureGlassMaterial(
  mat: THREE.MeshStandardMaterial,
  colorHex: number,
  opacity: number
): void {
  const phys = mat as THREE.MeshPhysicalMaterial;
  if ('transmission' in phys) phys.transmission = 0;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.side = THREE.DoubleSide;
  mat.color.setHex(colorHex);
  mat.opacity = opacity;
  mat.roughness = 0.08;
  mat.metalness = 0.35;
  mat.needsUpdate = true;
}

function instantiateGlbFromTemplate(
  tpl: CachedGlbTemplate,
  customization: PlayerCarCustomization,
  role: PlayerRole
): LoadedGlbCarInstance {
  const spec = tpl.spec;
  const bodyPartsGroup = tpl.bodyRoot.clone(true);
  const wheelContainerGroup = new THREE.Group();

  const clonedNonSharedByMesh = new Map<string, THREE.Material>();
  const sharedClonedByUuid = new Map<string, THREE.Material>();
  const brakeMats: THREE.MeshStandardMaterial[] = [];
  const headlightMats: THREE.MeshStandardMaterial[] = [];
  const leftSignalMats: THREE.MeshStandardMaterial[] = [];
  const rightSignalMats: THREE.MeshStandardMaterial[] = [];
  const beaconLeftMats: THREE.MeshStandardMaterial[] = [];
  const beaconRightMats: THREE.MeshStandardMaterial[] = [];
  const glassMats: THREE.MeshStandardMaterial[] = [];

  const isCop = role === 'cop' || spec.isCopCruiser;
  const primaryHex = isCop && spec.isCopCruiser ? '#ffffff' : customization.paintHex || '#dc2626';
  const accentHex = customization.accentHex || '#181d28';
  const headTintHex = getHeadlightTintHex(customization.headlightTint);

  const windowTint = customization.windowTint ?? 'dark';
  const baseGlassColor =
    windowTint === 'dark' ? 0x09101d : windowTint === 'mirror_cyan' ? 0x164e63 : 0x94a3b8;
  const baseGlassOpacity =
    windowTint === 'dark' ? 0.50 : windowTint === 'mirror_cyan' ? 0.38 : 0.22;

  const cloneMatForMesh = (orig: THREE.Material, meshNameLower: string): THREE.Material => {
    const origNameLower = (orig.name || '').toLowerCase();

    // UCB_Lights_and_Glass is shared across headlights, brakelights, blinkers & lightbar — MUST clone per mesh role!
    if (origNameLower === 'ucb_lights_and_glass') {
      const roleKey =
        meshNameLower.includes('lightbar') && meshNameLower.includes('lefthalf')
          ? 'lightbar_l'
          : meshNameLower.includes('lightbar') && meshNameLower.includes('righthalf')
            ? 'lightbar_r'
            : meshNameLower.includes('lightbar')
              ? 'lightbar'
              : meshNameLower.includes('brakelight')
                ? 'brake'
                : meshNameLower.includes('headlight')
                  ? 'headlight'
                : meshNameLower.includes('blinker') && meshNameLower.includes('lefthalf')
                  ? 'blink_l'
                  : meshNameLower.includes('blinker') && meshNameLower.includes('righthalf')
                    ? 'blink_r'
                    : meshNameLower.includes('blinker')
                      ? 'blink'
                      : meshNameLower.includes('reverse')
                        ? 'reverse'
                        : 'other';

      const existingRole = clonedNonSharedByMesh.get(roleKey);
      if (existingRole) return existingRole;

      const mat = orig.clone() as THREE.MeshStandardMaterial;
      if (roleKey === 'brake') {
        mat.color.setHex(0xff1b2d);
        mat.emissive.setHex(0xff0b1c);
        mat.emissiveIntensity = 1.7;
        mat.toneMapped = false;
        brakeMats.push(mat);
      } else if (roleKey === 'headlight') {
        mat.color.setHex(0xffffff);
        mat.emissive.setHex(headTintHex);
        mat.emissiveIntensity = 1.75;
        mat.toneMapped = false;
        headlightMats.push(mat);
      } else if (roleKey === 'blink_l' || roleKey === 'blink') {
        mat.color.setHex(0xf59e0b);
        mat.emissive.setHex(0xf59e0b);
        mat.emissiveIntensity = 0.05;
        mat.toneMapped = false;
        leftSignalMats.push(mat);
      } else if (roleKey === 'blink_r') {
        mat.color.setHex(0xf59e0b);
        mat.emissive.setHex(0xf59e0b);
        mat.emissiveIntensity = 0.05;
        mat.toneMapped = false;
        rightSignalMats.push(mat);
      } else if (roleKey === 'lightbar_l') {
        mat.color.setHex(0xef4444);
        mat.emissive.setHex(0xef4444);
        mat.emissiveIntensity = 2.6;
        mat.toneMapped = false;
        beaconLeftMats.push(mat);
      } else if (roleKey === 'lightbar_r' || roleKey === 'lightbar') {
        mat.color.setHex(0x38bdf8);
        mat.emissive.setHex(0x38bdf8);
        mat.emissiveIntensity = 2.6;
        mat.toneMapped = false;
        beaconRightMats.push(mat);
      } else if (roleKey === 'reverse') {
        mat.emissive.setHex(0xe2e8f0);
        mat.emissiveIntensity = 0.15;
      }
      mat.needsUpdate = true;
      clonedNonSharedByMesh.set(roleKey, mat);
      return mat;
    }

    // Per-material shared customization
    const existing = sharedClonedByUuid.get(orig.uuid);
    if (existing) return existing;

    let mat: THREE.Material;

    if (spec.family === 'rx7') {
      // Convert KHR_materials_unlit black baseColor + emissiveFactor into responsive MeshStandardMaterial
      const em = tpl.rx7EmissiveColors.get(origNameLower) ?? [0.25, 0.25, 0.25];
      const std = new THREE.MeshStandardMaterial({
        name: orig.name,
        color: new THREE.Color(em[0], em[1], em[2]),
        roughness: 0.45,
        metalness: 0.2,
      });

      if (origNameLower === '02_-_default') {
        applyPaintGloss(std, primaryHex);
      } else if (origNameLower === 'material_14') {
        std.color.setHex(0xffffff);
        std.emissive.setHex(headTintHex);
        std.emissiveIntensity = 1.85;
        std.toneMapped = false;
        headlightMats.push(std);
      } else if (origNameLower === 'material_1' || origNameLower === 'material_19') {
        std.color.setHex(origNameLower === 'material_1' ? 0xff2b38 : 0xb91c1c);
        std.emissive.setHex(0xff1426);
        std.emissiveIntensity = origNameLower === 'material_1' ? 1.75 : 0.95;
        std.toneMapped = false;
        brakeMats.push(std);
      } else if (origNameLower === 'material_2') {
        std.color.setHex(0xf59e0b);
        std.emissive.setHex(0xf59e0b);
        std.emissiveIntensity = 0.45;
        std.toneMapped = false;
      } else if (origNameLower === 'material_3' || origNameLower === 'material_4' || origNameLower === 'material_5') {
        configureGlassMaterial(std, baseGlassColor, Math.min(0.72, baseGlassOpacity + 0.14));
        glassMats.push(std);
      } else if (origNameLower === 'material_8' || origNameLower === 'material_9') {
        std.metalness = 0.65;
        std.roughness = 0.28;
      } else if (origNameLower === 'material_7') {
        std.roughness = 0.85;
        std.metalness = 0.05;
      }
      mat = std;
    } else if (spec.family === 'ae86') {
      const std = orig.clone() as THREE.MeshStandardMaterial;
      if (tpl.ae86DiffuseTexture && origNameLower === 'body') {
        std.map = tpl.ae86DiffuseTexture;
        // Preserve authentic Panda Trueno texture by default; subtle tint only if user painted custom color
        const isDefaultPanda = primaryHex.toLowerCase() === '#f1f5f9' || isCop;
        std.color.set(isDefaultPanda ? '#ffffff' : primaryHex);
        std.roughness = 0.34;
        std.metalness = 0.16;
        std.needsUpdate = true;
      }
      mat = std;
    } else {
      const std = orig.clone() as THREE.MeshStandardMaterial;

      if (spec.family === 'f40') {
        if (origNameLower === 'paint') {
          applyPaintGloss(std, primaryHex);
        } else if (origNameLower === 'rearlights') {
          std.color.setHex(0xff1426);
          std.emissive.setHex(0xff0818);
          std.emissiveIntensity = 1.85;
          std.toneMapped = false;
          brakeMats.push(std);
        } else if (origNameLower === 'rearlightsglass') {
          configureGlassMaterial(std, 0xff2030, 0.36);
        } else if (origNameLower === 'headlight' || origNameLower === 'hl_inside' || origNameLower === 'll_shell') {
          std.emissive.setHex(headTintHex);
          std.emissiveIntensity = origNameLower === 'll_shell' ? 0.85 : 1.75;
          std.toneMapped = false;
          headlightMats.push(std);
        } else if (origNameLower === 'windows' || origNameLower === 'glass' || origNameLower === 'glassback') {
          configureGlassMaterial(
            std,
            origNameLower === 'glassback' ? 0x334155 : baseGlassColor,
            origNameLower === 'glassback' ? 0.28 : baseGlassOpacity
          );
          if (origNameLower !== 'glassback') glassMats.push(std);
        } else if (origNameLower === 'glass.front') {
          configureGlassMaterial(std, 0xe2e8f0, 0.24);
        }
      } else if (spec.family === 'ucb') {
        const isPaintMat =
          origNameLower === 'gallo99_bodymat' ||
          origNameLower === 'kiri95_bodymat' ||
          origNameLower === 'nfr90_bodymat' ||
          origNameLower === 'thunderbolt96_body';
        if (isPaintMat) {
          if (spec.preserveLiveryTexture && std.map) {
            std.color.setHex(0xffffff);
            std.roughness = 0.26;
            std.metalness = 0.25;
            std.needsUpdate = true;
          } else {
            applyPaintGloss(std, primaryHex);
          }
        } else if (origNameLower === 'ucb_lights_and_glass_transperent') {
          configureGlassMaterial(std, baseGlassColor, baseGlassOpacity);
          glassMats.push(std);
        }
      } else if (spec.family === 'cheetah') {
        if (origNameLower.includes('_primary')) {
          applyPaintGloss(std, primaryHex);
        } else if (origNameLower.includes('_secondary')) {
          applyPaintGloss(std, accentHex);
        } else if (origNameLower === 'vehicle_generic_glasswindows2') {
          configureGlassMaterial(std, baseGlassColor, baseGlassOpacity);
          glassMats.push(std);
        } else if (origNameLower === 'cheetah2_lights') {
          // Clone individually per light mesh name below
          if (meshNameLower.includes('headlight')) {
            std.emissive.setHex(headTintHex);
            std.emissiveIntensity = 1.85;
            std.toneMapped = false;
            headlightMats.push(std);
            return std;
          } else if (meshNameLower.includes('brakelight') || meshNameLower.includes('taillight')) {
            std.color.setHex(0xff1426);
            std.emissive.setHex(0xff0b1c);
            std.emissiveIntensity = 1.75;
            std.toneMapped = false;
            brakeMats.push(std);
            return std;
          }
        }
      } else if (spec.family === 'lowpoly') {
        // Low-poly car shares a baked palette texture across all meshes (`Scene_-_Root`)
        const lMesh = meshNameLower;
        if (lMesh.includes('light_front') || lMesh.includes('lamp_front')) {
          std.emissive.setHex(headTintHex);
          std.emissiveIntensity = 1.5;
          std.toneMapped = false;
          headlightMats.push(std);
          return std;
        } else if (lMesh.includes('light_back') || lMesh.includes('lamp_back')) {
          std.emissive.setHex(0xff1224);
          std.emissiveIntensity = 1.5;
          std.toneMapped = false;
          brakeMats.push(std);
          return std;
        }
        std.color.setHex(0xffffff);
        std.roughness = 0.36;
        std.metalness = 0.18;
      }

      mat = std;
    }

    sharedClonedByUuid.set(orig.uuid, mat);
    return mat;
  };

  const applyCustomMaterials = (root: THREE.Object3D) => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material) {
        const mName = (obj.name || '').toLowerCase();
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((m) => cloneMatForMesh(m, mName));
        } else {
          obj.material = cloneMatForMesh(obj.material, mName);
        }
      }
    });
  };

  applyCustomMaterials(bodyPartsGroup);

  const spinPivots: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];

  for (const w of tpl.wheels) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(w.cx, w.cy, w.cz);

    const spinClone = w.spinRoot.clone(true);
    const caliperClone = w.caliperRoot.clone(true);
    applyCustomMaterials(spinClone);
    applyCustomMaterials(caliperClone);

    steerPivot.add(spinClone);
    steerPivot.add(caliperClone);
    wheelContainerGroup.add(steerPivot);

    spinPivots.push(spinClone);
    if (w.isFront) {
      frontSteerPivots.push(steerPivot);
    }
  }

  let currentlyCockpit = false;
  const setCockpitWindshieldMode = (inCockpit: boolean) => {
    if (inCockpit === currentlyCockpit) return;
    currentlyCockpit = inCockpit;
    for (const gm of glassMats) {
      gm.opacity = inCockpit ? 0.08 : baseGlassOpacity;
      gm.color.setHex(inCockpit ? 0xe2e8f0 : baseGlassColor);
      gm.needsUpdate = true;
    }
  };

  return {
    key: spec.key,
    hasBuiltInInterior: spec.hasBuiltInInterior,
    bodyPartsGroup,
    wheelContainerGroup,
    spinPivots,
    frontSteerPivots,
    wheelRadius: tpl.wheelRadius,
    brakeMats,
    headlightMats,
    leftSignalMats,
    rightSignalMats,
    beaconLeftMats,
    beaconRightMats,
    driverEyeLocalPos: tpl.driverEyeLocalPos.clone(),
    rearZ: tpl.rearZ,
    width: tpl.width,
    setCockpitWindshieldMode,
  };
}

export function tryCreateGlbCarInstanceSync(
  key: GlbModelKey,
  customization: PlayerCarCustomization,
  role: PlayerRole
): LoadedGlbCarInstance | null {
  const tpl = cachedTemplates.get(key);
  if (!tpl) return null;
  touchTemplateLru(key);
  return instantiateGlbFromTemplate(tpl, customization, role);
}

export async function createGlbCarInstance(
  key: GlbModelKey,
  customization: PlayerCarCustomization,
  role: PlayerRole
): Promise<LoadedGlbCarInstance> {
  const tpl = await getGlbTemplate(key);
  return instantiateGlbFromTemplate(tpl, customization, role);
}

export function tryCreateFerrariF40InstanceSync(
  customization: PlayerCarCustomization,
  role: PlayerRole
): LoadedGlbCarInstance | null {
  return tryCreateGlbCarInstanceSync('ferrari_f40', customization, role);
}

export async function createFerrariF40Instance(
  customization: PlayerCarCustomization,
  role: PlayerRole
): Promise<LoadedGlbCarInstance> {
  return createGlbCarInstance('ferrari_f40', customization, role);
}
