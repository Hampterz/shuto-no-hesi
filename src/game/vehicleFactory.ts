import * as THREE from 'three';
import { mergeStaticGroupMeshes } from './meshOptimizer';
import {
  getBoxTruckRearTexture,
  getBoxTruckSideTexture,
  getBusSideTexture,
  getJapanesePlateTexture,
  getJdmSidePanelTexture,
  getVanSideTexture,
  getWheelTexture,
} from './carTextures';
import {
  GLB_MODEL_SPECS,
  GlbModelKey,
  createGlbCarInstance,
  resolveGlbKeyForCar,
  tryCreateGlbCarInstanceSync,
} from './glbCarLoader';
import { createCarGroundGlowTexture, createFullCarUnderglowTexture } from './pixelTextures';
import {
  NPC_DIMENSIONS,
  PLAYER_CAR_PRESETS,
  PlayerCarCustomization,
  PlayerCarModel,
  PlayerRole,
  ProceduralVehicleSpec,
  TaillightStyle,
  WheelStyle,
  createDefaultCustomization,
} from './types';

export interface VehicleRig {
  group: THREE.Group;
  chassisGroup: THREE.Group;
  brakeMats: THREE.MeshStandardMaterial[];
  leftSignalMat: THREE.MeshStandardMaterial;
  rightSignalMat: THREE.MeshStandardMaterial;
  leftSignalMats?: THREE.MeshStandardMaterial[];
  rightSignalMats?: THREE.MeshStandardMaterial[];
  flameGroup?: THREE.Group;
  overdriveFlameMats?: THREE.MeshBasicMaterial[];
  bodyGroup: THREE.Group;
  detailGroup?: THREE.Group;
  baseBodyY?: number;
  beaconLeftMat?: THREE.MeshBasicMaterial;
  beaconRightMat?: THREE.MeshBasicMaterial;
  beaconLeftMats?: THREE.MeshStandardMaterial[];
  beaconRightMats?: THREE.MeshStandardMaterial[];
  fogLightMat?: THREE.MeshStandardMaterial;
  underglowMat?: THREE.MeshBasicMaterial;
  role?: PlayerRole;
  glbKey?: GlbModelKey | null;
  setPassiveGhost?: (enabled: boolean) => void;
  wheelSpinPivots?: THREE.Object3D[];
  frontWheelSteerPivots?: THREE.Object3D[];
  wheelRadius?: number;
  hasBuiltInInterior?: boolean;
  cockpitEyeOffset?: THREE.Vector3;
  setCockpitWindshieldMode?: (inCockpit: boolean) => void;
  markDisposed?: () => void;
}

const groundGlowCache = new Map<string, THREE.MeshBasicMaterial>();
function getGroundGlowMaterial(hex = '#ff182c', additive = false): THREE.MeshBasicMaterial {
  const key = `${hex}_${additive ? 'add' : 'norm'}`;
  let mat = groundGlowCache.get(key);
  if (!mat) {
    const tex = createCarGroundGlowTexture(hex);
    mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: additive ? 0.85 : 0.92,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: false,
    });
    groundGlowCache.set(key, mat);
  }
  return mat;
}

// 12-sided cylindrical retro wheels (gameplay fast-path) & open-barrel 3D wheels (showroom!)
const wheelTreadGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.27, 12);
wheelTreadGeo.rotateZ(Math.PI / 2);
const wheelFaceGeo = new THREE.CircleGeometry(0.31, 12);
const showroomTireGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.27, 16, 1, true);
showroomTireGeo.rotateZ(Math.PI / 2);
const showroomSidewallGeo = new THREE.RingGeometry(0.22, 0.32, 16);
const showroomRotorGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.03, 14);
showroomRotorGeo.rotateZ(Math.PI / 2);
const showroomLipGeo = new THREE.TorusGeometry(0.225, 0.018, 6, 16);
showroomLipGeo.rotateY(Math.PI / 2);
const showroomHubGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.045, 10);
showroomHubGeo.rotateZ(Math.PI / 2);
const showroomCaliperGeo = new THREE.BoxGeometry(0.055, 0.095, 0.065);
const showroomDiscGeo = new THREE.CylinderGeometry(0.215, 0.215, 0.025, 16);
showroomDiscGeo.rotateZ(Math.PI / 2);

const tireMat = new THREE.MeshStandardMaterial({
  color: 0x11151d,
  roughness: 0.92,
  metalness: 0.05,
  side: THREE.DoubleSide,
});
const rotorMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.82 });
const caliperMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.28, metalness: 0.45 });

const wheelFaceMats = new Map<WheelStyle, THREE.MeshStandardMaterial>();
function getWheelFaceMat(style: WheelStyle): THREE.MeshStandardMaterial {
  let mat = wheelFaceMats.get(style);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getWheelTexture(style),
      roughness: 0.38,
      metalness: style === 'steelie' || style === 'heavy_truck' ? 0.35 : 0.62,
    });
    wheelFaceMats.set(style, mat);
  }
  return mat;
}

const glassMat = new THREE.MeshStandardMaterial({
  color: 0x0b1629,
  roughness: 0.08,
  metalness: 0.68,
});
const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x141923, roughness: 0.80, metalness: 0.22 });
const carbonFiberMat = new THREE.MeshStandardMaterial({ color: 0x111620, roughness: 0.42, metalness: 0.38 });
const policeBlackMat = new THREE.MeshStandardMaterial({ color: 0x0a0d14, roughness: 0.26, metalness: 0.44 });
const policeGoldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.35, roughness: 0.28, metalness: 0.72 });
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.20, metalness: 0.86 });
const grilleMat = new THREE.MeshStandardMaterial({ color: 0x0b0f17, roughness: 0.72, metalness: 0.38 });
const cargoCrateMat = new THREE.MeshStandardMaterial({ color: 0xb47b44, roughness: 0.85, metalness: 0.06 });
const cargoTarpMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.78, metalness: 0.1 });
const steelPipeMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.75 });
const redCrossMat = new THREE.MeshBasicMaterial({ color: 0xef4444, toneMapped: false });

const reverseLampMat = new THREE.MeshStandardMaterial({
  color: 0xf8fafc,
  emissive: 0xe2e8f0,
  emissiveIntensity: 0.7,
  roughness: 0.25,
  toneMapped: false,
});
const headlightMat = new THREE.MeshStandardMaterial({
  color: 0xfffbe6,
  emissive: 0xfff0b3,
  emissiveIntensity: 2.9,
  roughness: 0.14,
  toneMapped: false,
});
const fogLightMat = new THREE.MeshStandardMaterial({
  color: 0xfef08a,
  emissive: 0xfacc15,
  emissiveIntensity: 2.2,
  roughness: 0.18,
  toneMapped: false,
});
const taxiSignMat = new THREE.MeshBasicMaterial({
  color: 0xfef08a,
  toneMapped: false,
});

const SHARED_GEOMETRIES = new Set<THREE.BufferGeometry>([
  wheelTreadGeo,
  wheelFaceGeo,
  showroomTireGeo,
  showroomSidewallGeo,
  showroomRotorGeo,
  showroomLipGeo,
  showroomHubGeo,
  showroomCaliperGeo,
  showroomDiscGeo,
]);
const SHARED_MATERIALS = new Set<THREE.Material>([
  tireMat,
  rotorMat,
  caliperMat,
  glassMat,
  darkTrimMat,
  carbonFiberMat,
  policeBlackMat,
  policeGoldMat,
  chromeMat,
  grilleMat,
  cargoCrateMat,
  cargoTarpMat,
  steelPipeMat,
  redCrossMat,
  reverseLampMat,
  headlightMat,
  fogLightMat,
  taxiSignMat,
]);

function isSharedMaterial(m: THREE.Material): boolean {
  if (SHARED_MATERIALS.has(m)) return true;
  for (const wm of wheelFaceMats.values()) {
    if (wm === m) return true;
  }
  for (const gm of groundGlowCache.values()) {
    if (gm === m) return true;
  }
  return false;
}

/**
 * Safely toggles translucent passive-mode ghosting on a player/rival rig WITHOUT ever mutating
 * module-level SHARED_MATERIALS (such as tireMat, glassMat, darkTrimMat, chromeMat, wheelFaceMats).
 * Any mesh referencing a shared material gets a lazy per-rig cloned ghost material swapped in
 * during ghost mode and cleanly restored + disposed on disable/cleanup.
 */
function createSafePassiveGhostController(
  roots: THREE.Object3D[],
  excludedMats: Set<THREE.Material>
): {
  setPassiveGhost: (enabled: boolean) => void;
  applyToDynamicRoot: (root: THREE.Object3D) => void;
  disposeGhostMaterials: () => void;
} {
  let ghostActive = false;
  const swappedMeshes = new Map<
    THREE.Mesh,
    { original: THREE.Material | THREE.Material[]; ghost: THREE.Material | THREE.Material[] }
  >();
  const clonedGhostMats: THREE.Material[] = [];

  const buildGhostMaterial = (orig: THREE.Material): THREE.Material => {
    if (excludedMats.has(orig)) return orig;
    const cloned = orig.clone();
    cloned.transparent = true;
    cloned.opacity = 0.42;
    cloned.needsUpdate = true;
    clonedGhostMats.push(cloned);
    return cloned;
  };

  const applyToRoot = (root: THREE.Object3D, enabled: boolean) => {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.material) return;
      if (enabled) {
        let entry = swappedMeshes.get(obj);
        if (!entry) {
          const orig = obj.material;
          if (Array.isArray(orig)) {
            const ghostArr = orig.map((m) => (m ? buildGhostMaterial(m) : m));
            entry = { original: orig, ghost: ghostArr };
          } else {
            entry = { original: orig, ghost: buildGhostMaterial(orig) };
          }
          swappedMeshes.set(obj, entry);
        }
        obj.material = entry.ghost;
      } else {
        const entry = swappedMeshes.get(obj);
        if (entry) {
          obj.material = entry.original;
        }
      }
    });
  };

  const setPassiveGhost = (enabled: boolean) => {
    if (enabled === ghostActive) return;
    ghostActive = enabled;
    for (let i = 0; i < roots.length; i++) {
      applyToRoot(roots[i], enabled);
    }
  };

  const applyToDynamicRoot = (root: THREE.Object3D) => {
    if (ghostActive) {
      applyToRoot(root, true);
    }
  };

  const disposeGhostMaterials = () => {
    // Restore originals first so disposeVehicleRig sees the true ownership of each material
    for (const [mesh, entry] of swappedMeshes.entries()) {
      mesh.material = entry.original;
    }
    swappedMeshes.clear();
    for (let i = 0; i < clonedGhostMats.length; i++) {
      clonedGhostMats[i].dispose();
    }
    clonedGhostMats.length = 0;
  };

  return { setPassiveGhost, applyToDynamicRoot, disposeGhostMaterials };
}

export function disposeVehicleRig(rig: VehicleRig): void {
  rig.markDisposed?.();
  rig.group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !SHARED_GEOMETRIES.has(obj.geometry) && !obj.userData.sharedGlbGeometry) {
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && !isSharedMaterial(m)) {
          m.dispose();
        }
      }
    }
  });
}

/**
 * Creates a clean, mathematically exact tapered 3D frustum/trapezoid BufferGeometry
 * with 6 material groups matching BoxGeometry face order:
 *   [0: +X Right, 1: -X Left, 2: +Y Top, 3: -Y Bottom, 4: +Z Rear, 5: -Z Front].
 */
function createTaperedBoxGeometry(
  bottomW: number,
  bottomL: number,
  topW: number,
  topL: number,
  height: number,
  topOffsetZ: number = 0,
  frontTopDrop: number = 0
): THREE.BufferGeometry {
  const bW = bottomW * 0.5;
  const bL = bottomL * 0.5;
  const tW = topW * 0.5;
  const tF = topOffsetZ - topL * 0.5;
  const tR = topOffsetZ + topL * 0.5;
  const hFront = Math.max(0.02, height - frontTopDrop);
  const hRear = height;

  const bFL: [number, number, number] = [-bW, 0, -bL];
  const bFR: [number, number, number] = [bW, 0, -bL];
  const bRR: [number, number, number] = [bW, 0, bL];
  const bRL: [number, number, number] = [-bW, 0, bL];

  const tFL: [number, number, number] = [-tW, hFront, tF];
  const tFR: [number, number, number] = [tW, hFront, tF];
  const tRR: [number, number, number] = [tW, hRear, tR];
  const tRL: [number, number, number] = [-tW, hRear, tR];

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number]
  ) => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    uvs.push(0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0);
  };

  pushQuad(bFR, tFR, tRR, bRR);
  pushQuad(bRL, tRL, tFL, bFL);
  pushQuad(tFL, tRL, tRR, tFR);
  pushQuad(bFL, bFR, bRR, bRL);
  pushQuad(bRR, tRR, tRL, bRL);
  pushQuad(bFL, tFL, tFR, bFR);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  for (let g = 0; g < 6; g++) {
    geo.addGroup(g * 6, 6, g);
  }
  geo.computeVertexNormals();
  return geo;
}

function addPillarStrut(
  parent: THREE.Group,
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  thicknessX: number,
  thicknessZ: number,
  mat: THREE.Material
): void {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = dir.length();
  if (len < 0.01) return;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(thicknessX, len, thicknessZ), mat);
  mesh.position.copy(p0).add(p1).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(mesh);
}

function addSculptedGreenhouse(
  bodyGroup: THREE.Group,
  opts: {
    baseY: number;
    centerZ: number;
    bottomW: number;
    bottomL: number;
    topW: number;
    topL: number;
    height: number;
    topOffsetZ: number;
    roofMat: THREE.Material;
    pillarMat: THREE.Material;
    glassMatOverride?: THREE.Material;
    thickCPillar?: boolean;
    addCenterBPillar?: boolean;
  }
): void {
  const {
    baseY,
    centerZ,
    bottomW,
    bottomL,
    topW,
    topL,
    height,
    topOffsetZ,
    roofMat,
    pillarMat,
    glassMatOverride,
    thickCPillar = false,
    addCenterBPillar = true,
  } = opts;

  const winMat = glassMatOverride ?? glassMat;
  const cabinGeo = createTaperedBoxGeometry(bottomW, bottomL, topW, topL, height, topOffsetZ);
  const cabinMats = [winMat, winMat, roofMat, darkTrimMat, winMat, winMat];
  const cabinMesh = new THREE.Mesh(cabinGeo, cabinMats);
  cabinMesh.position.set(0, baseY, centerZ);
  bodyGroup.add(cabinMesh);

  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(topW + 0.02, 0.055, topL + 0.02),
    roofMat
  );
  roofCap.position.set(0, baseY + height + 0.01, centerZ + topOffsetZ);
  bodyGroup.add(roofCap);

  const bW = bottomW * 0.5;
  const tW = topW * 0.5;
  const bF = centerZ - bottomL * 0.5;
  const bR = centerZ + bottomL * 0.5;
  const tF = centerZ + topOffsetZ - topL * 0.5;
  const tR = centerZ + topOffsetZ + topL * 0.5;

  for (const side of [-1, 1] as const) {
    addPillarStrut(
      bodyGroup,
      new THREE.Vector3(side * (bW - 0.02), baseY, bF + 0.02),
      new THREE.Vector3(side * (tW - 0.01), baseY + height, tF + 0.02),
      0.075,
      0.08,
      pillarMat
    );
    addPillarStrut(
      bodyGroup,
      new THREE.Vector3(side * (bW - 0.02), baseY, bR - 0.02),
      new THREE.Vector3(side * (tW - 0.01), baseY + height, tR - 0.02),
      thickCPillar ? 0.13 : 0.095,
      thickCPillar ? 0.15 : 0.11,
      pillarMat
    );
    if (addCenterBPillar) {
      const bZ = centerZ + topOffsetZ * 0.25;
      addPillarStrut(
        bodyGroup,
        new THREE.Vector3(side * (bW - 0.01), baseY, bZ),
        new THREE.Vector3(side * (tW - 0.01), baseY + height, bZ),
        0.055,
        0.085,
        darkTrimMat
      );
    }
  }
}

function addShowroom3DRim(
  wGroup: THREE.Group,
  side: -1 | 1,
  style: WheelStyle
): void {
  // Open-ended tire barrel + front/back rubber sidewalls (zero solid face covering the spokes!)
  const tireBarrel = new THREE.Mesh(showroomTireGeo, tireMat);
  wGroup.add(tireBarrel);

  for (const s of [-1, 1] as const) {
    const sw = new THREE.Mesh(showroomSidewallGeo, tireMat);
    sw.position.x = s * 0.134;
    sw.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
    wGroup.add(sw);
  }

  // Drilled Brake Rotor + Red Brembo Caliper recessed inside barrel
  const rotor = new THREE.Mesh(showroomRotorGeo, rotorMat);
  rotor.position.x = side * 0.04;
  wGroup.add(rotor);

  const caliper = new THREE.Mesh(showroomCaliperGeo, caliperMat);
  caliper.position.set(side * 0.05, 0.06, -0.105);
  wGroup.add(caliper);

  const rimHex =
    style === 'bbs_mesh'
      ? 0xfacc15
      : style === 'watanabe'
        ? 0x475569
        : style === 'advan_3'
          ? 0xef4444
          : style === 'aero_disc'
            ? 0xe2e8f0
            : style === 'deep_dish'
              ? 0xf8fafc
              : 0xd97706;
  const spokeMat = new THREE.MeshStandardMaterial({
    color: rimHex,
    roughness: style === 'watanabe' ? 0.45 : 0.22,
    metalness: 0.84,
  });

  // Outer alloy barrel lip
  const lip = new THREE.Mesh(showroomLipGeo, style === 'deep_dish' ? chromeMat : spokeMat);
  lip.position.x = side * (style === 'deep_dish' ? 0.125 : 0.118);
  wGroup.add(lip);

  // Inner barrel recess
  const hub = new THREE.Mesh(showroomHubGeo, chromeMat);
  hub.position.x = side * 0.105;
  wGroup.add(hub);

  const faceX = side * (style === 'deep_dish' ? 0.088 : 0.112);
  if (style === 'aero_disc') {
    const fan = new THREE.Mesh(showroomDiscGeo, spokeMat);
    fan.position.x = side * 0.12;
    wGroup.add(fan);
    const finGeo = new THREE.BoxGeometry(0.025, 0.20, 0.028);
    for (let i = 0; i < 6; i++) {
      const fin = new THREE.Mesh(finGeo, darkTrimMat);
      fin.position.x = side * 0.132;
      fin.rotation.x = (i * Math.PI) / 6;
      wGroup.add(fin);
    }
  } else {
    const spokeCount =
      style === 'advan_3'
        ? 3
        : style === 'watanabe'
          ? 8
          : style === 'bbs_mesh'
            ? 10
            : style === 'deep_dish'
              ? 5
              : 6;
    const spokeGeo = new THREE.BoxGeometry(
      0.028,
      0.41,
      style === 'advan_3' ? 0.068 : style === 'bbs_mesh' ? 0.022 : 0.036
    );
    const halfCount = Math.max(1, Math.floor(spokeCount / 2));
    if (spokeCount === 3) {
      const triGeo = new THREE.BoxGeometry(0.03, 0.21, 0.072);
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        const sp = new THREE.Mesh(triGeo, spokeMat);
        sp.position.set(faceX, Math.cos(a) * 0.105, Math.sin(a) * 0.105);
        sp.rotation.x = a;
        wGroup.add(sp);
      }
    } else if (spokeCount === 5) {
      const starGeo = new THREE.BoxGeometry(0.028, 0.21, 0.038);
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        const sp = new THREE.Mesh(starGeo, spokeMat);
        sp.position.set(faceX, Math.cos(a) * 0.105, Math.sin(a) * 0.105);
        sp.rotation.x = a;
        wGroup.add(sp);
      }
    } else {
      for (let i = 0; i < halfCount; i++) {
        const sp = new THREE.Mesh(spokeGeo, spokeMat);
        sp.position.x = faceX;
        sp.rotation.x = (i * Math.PI) / halfCount;
        wGroup.add(sp);
      }
    }
  }
}

function addWheelPair(
  parent: THREE.Group,
  halfTrackX: number,
  wz: number,
  wheelY: number,
  scale: number,
  style: WheelStyle,
  showroom3D: boolean = false,
  isFront: boolean = false,
  spinOut?: THREE.Object3D[],
  steerOut?: THREE.Object3D[]
): void {
  const faceMat = getWheelFaceMat(style);
  for (const side of [-1, 1] as const) {
    const steerGroup = new THREE.Group();
    steerGroup.position.set(side * halfTrackX, wheelY, wz);
    steerGroup.scale.setScalar(scale);

    const wGroup = new THREE.Group();
    if (showroom3D) {
      addShowroom3DRim(wGroup, side, style);
    } else {
      const tread = new THREE.Mesh(wheelTreadGeo, tireMat);
      wGroup.add(tread);

      const face = new THREE.Mesh(wheelFaceGeo, faceMat);
      face.position.x = side * 0.138;
      face.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      wGroup.add(face);
    }

    steerGroup.add(wGroup);
    parent.add(steerGroup);

    spinOut?.push(wGroup);
    if (isFront) {
      steerOut?.push(steerGroup);
    }
  }
}

function addFourWheels(
  parent: THREE.Group,
  halfTrackX: number,
  wheelZFront: number,
  wheelZRear: number,
  wheelY = 0.32,
  scale = 1.0,
  style: WheelStyle = 'alloy_5',
  showroom3D: boolean = false
): { spinPivots: THREE.Object3D[]; frontSteerPivots: THREE.Object3D[] } {
  const spinPivots: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  addWheelPair(parent, halfTrackX, wheelZFront, wheelY, scale, style, showroom3D, true, spinPivots, frontSteerPivots);
  addWheelPair(parent, halfTrackX, wheelZRear, wheelY, scale, style, showroom3D, false, spinPivots, frontSteerPivots);
  return { spinPivots, frontSteerPivots };
}

function addGroundGlow(parent: THREE.Group, width: number, length: number, shadowOnly = false): void {
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 1.42, length * 1.42),
    getGroundGlowMaterial(shadowOnly ? '#000000' : '#ff182c', false)
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(0, 0.025, shadowOnly ? 0 : length * 0.08);
  parent.add(plane);
}

const fullUnderglowTexCache = new Map<string, THREE.CanvasTexture>();
function getFullUnderglowTexture(hex: string): THREE.CanvasTexture {
  let tex = fullUnderglowTexCache.get(hex);
  if (!tex) {
    tex = createFullCarUnderglowTexture(hex);
    fullUnderglowTexCache.set(hex, tex);
  }
  return tex;
}

function addFullCarUnderglow(
  chassisGroup: THREE.Group,
  _bodyGroup: THREE.Group,
  W: number,
  L: number,
  glowHex: string,
  isCop: boolean
): THREE.MeshBasicMaterial {
  const underglowMat = new THREE.MeshBasicMaterial({
    map: getFullUnderglowTexture(glowHex),
    transparent: true,
    depthWrite: false,
    opacity: isCop ? 0.82 : 0.96,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const underglowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 2.68, L * 1.72),
    underglowMat
  );
  underglowPlane.rotation.x = -Math.PI / 2;
  underglowPlane.position.set(0, 0.038, 0);
  chassisGroup.add(underglowPlane);

  return underglowMat;
}

function addFrontFascia(
  bodyGroup: THREE.Group,
  width: number,
  frontZ: number,
  lampY: number,
  bumperY: number,
  leftSignalMat: THREE.MeshStandardMaterial,
  rightSignalMat: THREE.MeshStandardMaterial,
  opts?: {
    sportIntercooler?: boolean;
    fogLights?: boolean;
    fogMatOverride?: THREE.MeshStandardMaterial;
    headlightMatOverride?: THREE.MeshStandardMaterial;
    chromeBumper?: boolean;
  }
): void {
  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.44, 0.16, 0.07),
    grilleMat
  );
  grille.position.set(0, lampY - 0.01, frontZ - 0.01);
  bodyGroup.add(grille);

  const slat = new THREE.Mesh(new THREE.BoxGeometry(width * 0.40, 0.03, 0.08), chromeMat);
  slat.position.set(0, lampY - 0.01, frontZ - 0.02);
  bodyGroup.add(slat);

  const headGeo = new THREE.BoxGeometry(width * 0.20, 0.13, 0.08);
  const headX = width * 0.33;
  const activeHeadMat = opts?.headlightMatOverride ?? headlightMat;
  for (const sx of [-headX, headX]) {
    const h = new THREE.Mesh(headGeo, activeHeadMat);
    h.position.set(sx, lampY + 0.01, frontZ - 0.015);
    bodyGroup.add(h);
  }

  // Sleek flush wrap-around front amber turn-signals so approaching merges are crystal clear without protruding pegs
  const fSigGeo = new THREE.BoxGeometry(0.11, 0.11, 0.15);
  const fSigL = new THREE.Mesh(fSigGeo, leftSignalMat);
  fSigL.position.set(-width * 0.455, lampY, frontZ + 0.05);
  bodyGroup.add(fSigL);
  const fSigR = new THREE.Mesh(fSigGeo, rightSignalMat);
  fSigR.position.set(width * 0.455, lampY, frontZ + 0.05);
  bodyGroup.add(fSigR);

  const frontBumper = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.03, 0.19, 0.22),
    opts?.chromeBumper ? chromeMat : darkTrimMat
  );
  frontBumper.position.set(0, bumperY, frontZ + 0.04);
  bodyGroup.add(frontBumper);

  if (opts?.sportIntercooler) {
    const ic = new THREE.Mesh(new THREE.BoxGeometry(width * 0.46, 0.15, 0.06), chromeMat);
    ic.position.set(0, bumperY + 0.01, frontZ - 0.06);
    bodyGroup.add(ic);
  }
  if (opts?.fogLights) {
    const fogGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.06, 8);
    fogGeo.rotateX(Math.PI / 2);
    const activeFogMat = opts.fogMatOverride ?? fogLightMat;
    for (const fx of [-width * 0.33, width * 0.33]) {
      const fog = new THREE.Mesh(fogGeo, activeFogMat);
      fog.position.set(fx, bumperY + 0.01, frontZ - 0.06);
      bodyGroup.add(fog);
    }
  }
}

function addProceduralTaillights(
  bodyGroup: THREE.Group,
  style: TaillightStyle,
  width: number,
  rearZ: number,
  lampY: number,
  brakeMat: THREE.MeshStandardMaterial,
  leftSignalMat: THREE.MeshStandardMaterial,
  rightSignalMat: THREE.MeshStandardMaterial
): void {
  const outerX = width * 0.42;
  const innerX = width * 0.30;

  if (style === 'quad_round') {
    const ringGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.06, 10);
    ringGeo.rotateX(Math.PI / 2);
    for (const lx of [-innerX - 0.12, -innerX + 0.11, innerX - 0.11, innerX + 0.12]) {
      const lamp = new THREE.Mesh(ringGeo, brakeMat);
      lamp.position.set(lx, lampY, rearZ + 0.02);
      bodyGroup.add(lamp);
    }
  } else if (style === 'wide_led') {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.11, 0.07), brakeMat);
    bar.position.set(0, lampY, rearZ + 0.02);
    bodyGroup.add(bar);
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.07), reverseLampMat);
    rev.position.set(0, lampY - 0.09, rearZ + 0.02);
    bodyGroup.add(rev);
  } else if (style === 'vertical') {
    const vGeo = new THREE.BoxGeometry(0.16, 0.38, 0.08);
    for (const lx of [-outerX, outerX]) {
      const t = new THREE.Mesh(vGeo, brakeMat);
      t.position.set(lx, lampY + 0.12, rearZ + 0.02);
      bodyGroup.add(t);
    }
  } else if (style === 'bar') {
    const bGeo = new THREE.BoxGeometry(width * 0.25, 0.16, 0.07);
    for (const lx of [-innerX, innerX]) {
      const b = new THREE.Mesh(bGeo, brakeMat);
      b.position.set(lx, lampY, rearZ + 0.02);
      bodyGroup.add(b);
    }
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.06), reverseLampMat);
    rev.position.set(0, lampY, rearZ + 0.02);
    bodyGroup.add(rev);
  } else {
    const sGeo = new THREE.BoxGeometry(width * 0.22, 0.17, 0.07);
    for (const lx of [-innerX, innerX]) {
      const s = new THREE.Mesh(sGeo, brakeMat);
      s.position.set(lx, lampY, rearZ + 0.02);
      bodyGroup.add(s);
      const rev = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.08), reverseLampMat);
      rev.position.set(lx * 0.56, lampY, rearZ + 0.02);
      bodyGroup.add(rev);
    }
  }

  // HIGH-VISIBILITY wrap-around rear amber turn-signal bars + side-quarter repeaters!
  const sigGeo = new THREE.BoxGeometry(0.24, 0.20, 0.16);
  const sigY = style === 'vertical' ? lampY - 0.15 : lampY;
  const sl = new THREE.Mesh(sigGeo, leftSignalMat);
  sl.position.set(-outerX - 0.05, sigY, rearZ + 0.04);
  bodyGroup.add(sl);
  const sr = new THREE.Mesh(sigGeo, rightSignalMat);
  sr.position.set(outerX + 0.05, sigY, rearZ + 0.04);
  bodyGroup.add(sr);

  // Side fender amber signal repeaters so cars adjacent to you clearly telegraph merges!
  const sideRepGeo = new THREE.BoxGeometry(0.08, 0.10, 0.36);
  const sRepL = new THREE.Mesh(sideRepGeo, leftSignalMat);
  sRepL.position.set(-width * 0.51, sigY + 0.02, rearZ - 0.35);
  bodyGroup.add(sRepL);
  const sRepR = new THREE.Mesh(sideRepGeo, rightSignalMat);
  sRepR.position.set(width * 0.51, sigY + 0.02, rearZ - 0.35);
  bodyGroup.add(sRepR);
}

/**
 * Builds 6 DISTINCT iconic 3D JDM player & rival chassis models with FULL custom garage
 * support (paint, livery, spoiler, wheels, neon underglow, flame colors, fog lights),
 * plus dedicated Tokyo Keishicho Police Interceptor & Street Outlaw skins for Cops & Robbers!
 */
export function buildJdmPlayerCar(
  model: PlayerCarModel,
  customization?: PlayerCarCustomization,
  role: PlayerRole = 'racer',
  detailMode: 'showroom' | 'gameplay' = 'gameplay',
  variantHint?: string
): VehicleRig {
  const preset = PLAYER_CAR_PRESETS[model] ?? PLAYER_CAR_PRESETS.r32_blue;
  const custom = customization ?? createDefaultCustomization(model);
  const style = preset.style;
  const isCop = role === 'cop';
  const isRobber = role === 'robber';
  const isShowroom = detailMode === 'showroom';

  const group = new THREE.Group();
  const chassisGroup = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const detailGroup = new THREE.Group();
  group.add(chassisGroup);
  chassisGroup.add(bodyGroup);
  bodyGroup.add(detailGroup);

  const primaryHex = isCop ? '#f8fafc' : custom.paintHex || preset.bodyHex;
  const secondaryAccent = isCop ? '#facc15' : custom.accentHex || preset.accentHex;
  const roofChoice = custom.roofStyle ?? 'body';
  const roofHex = isCop
    ? '#f8fafc'
    : roofChoice === 'gloss_black'
      ? '#090d16'
      : roofChoice === 'carbon'
        ? '#141a26'
        : custom.livery === 'two_tone'
          ? '#111827'
          : preset.roofHex === preset.bodyHex
            ? primaryHex
            : preset.roofHex;

  const paintMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(primaryHex),
    roughness: 0.24,
    metalness: 0.48,
  });
  const hoodChoice = custom.hoodStyle ?? 'stock';
  const hoodMat =
    !isCop && (hoodChoice === 'carbon_scoop' || custom.livery === 'carbon_hood')
      ? carbonFiberMat.clone()
      : paintMat;
  const roofMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(roofHex),
    roughness: roofChoice === 'gloss_black' ? 0.12 : roofChoice === 'carbon' ? 0.42 : 0.26,
    metalness: roofChoice === 'gloss_black' ? 0.65 : 0.46,
  });

  // Custom window tint material
  const tintChoice = custom.windowTint ?? 'clear';
  const customGlassMat =
    tintChoice === 'dark'
      ? new THREE.MeshStandardMaterial({ color: 0x050a14, roughness: 0.06, metalness: 0.78 })
      : tintChoice === 'mirror_cyan'
        ? new THREE.MeshStandardMaterial({
            color: 0x0e2a4a,
            emissive: new THREE.Color(secondaryAccent),
            emissiveIntensity: 0.24,
            roughness: 0.04,
            metalness: 0.92,
          })
        : glassMat;

  // Custom headlight tint material
  const headTint = custom.headlightTint ?? 'white';
  const customHeadlightMat =
    headTint === 'jdm_yellow'
      ? new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 3.1, roughness: 0.14, toneMapped: false })
      : headTint === 'ice_blue'
        ? new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x38bdf8, emissiveIntensity: 3.1, roughness: 0.14, toneMapped: false })
        : headTint === 'crimson'
          ? new THREE.MeshStandardMaterial({ color: 0xfecdd3, emissive: 0xf43f5e, emissiveIntensity: 3.1, roughness: 0.14, toneMapped: false })
          : headlightMat;

  const glbKey = resolveGlbKeyForCar(model, role, variantHint);

  // Stance ride-height drop (lowers bodyGroup smoothly over the wheels!)
  const stanceDrop =
    glbKey !== null
      ? custom.stance === 'slammed'
        ? -0.052
        : custom.stance === 'lowered'
          ? -0.026
          : 0
      : custom.stance === 'slammed'
        ? -0.095
        : custom.stance === 'lowered'
          ? -0.050
          : 0;
  bodyGroup.position.y = stanceDrop;

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(secondaryAccent),
    emissive: new THREE.Color(secondaryAccent),
    emissiveIntensity: custom.livery === 'itasha_cyber' ? 0.65 : 0.12,
    roughness: 0.30,
    metalness: 0.45,
  });

  const sideLivery = isCop
    ? 'two_tone'
    : custom.livery === 'two_tone' || style === 'ae86'
      ? 'two_tone'
      : custom.livery === 'racing_stripe' || custom.livery === 'itasha_cyber'
        ? 'stripe'
        : 'clean';

  const sideMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getJdmSidePanelTexture(
      primaryHex,
      isCop ? '#090d14' : secondaryAccent,
      sideLivery
    ),
    roughness: 0.30,
    metalness: 0.44,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getJapanesePlateTexture(isCop ? '11-00' : preset.plateCode, false),
    emissive: 0x64748b,
    emissiveIntensity: 0.25,
    roughness: 0.45,
  });

  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0xff081f,
    emissive: 0xff0019,
    emissiveIntensity: 1.75,
    roughness: 0.18,
    toneMapped: false,
  });
  const leftSignalMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xff9900,
    emissiveIntensity: 0.14,
    roughness: 0.22,
    toneMapped: false,
  });
  const rightSignalMat = leftSignalMat.clone();

  const playerFogMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: custom.fogLightsOn ? 2.4 : 0.05,
    roughness: 0.18,
    toneMapped: false,
  });

  let beaconLeftMat: THREE.MeshBasicMaterial | undefined;
  let beaconRightMat: THREE.MeshBasicMaterial | undefined;

  // Dedicated high-detail GLB path for all 9 GLB player cars + dedicated Cop Cruisers!
  if (glbKey) {
    const glbSpec = GLB_MODEL_SPECS[glbKey];
    const W = 1.98;
    const L = glbSpec.targetLength;
    const rearZ = L * 0.5;


    const flamePalette =
      custom.flameColor === 'cyan'
        ? [0x0284c7, 0x38bdf8, 0xe0f2fe]
        : custom.flameColor === 'purple'
          ? [0x7e22ce, 0xc084fc, 0xf5d0fe]
          : custom.flameColor === 'emerald'
            ? [0x059669, 0x34d399, 0xd1fae5]
            : [0xff3b0a, 0xff921c, 0xfff8b0];

    const flameGroup = new THREE.Group();
    flameGroup.position.set(0, 0.28, rearZ + 0.04);
    const isHighPowerBuild =
      custom.tuning?.engine === 'twin_turbo' || custom.tuning?.engine === 'wangan_build';
    const effectiveFlamePalette =
      isHighPowerBuild && (!custom.flameColor || custom.flameColor === 'orange')
        ? [0x7c3aed, 0x38bdf8, 0xf8fafc]
        : flamePalette;

    const tailFlameMat = new THREE.MeshBasicMaterial({
      color: effectiveFlamePalette[0],
      transparent: true,
      opacity: isHighPowerBuild ? 0.92 : 0.84,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const midFlameMat = new THREE.MeshBasicMaterial({
      color: effectiveFlamePalette[1],
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const coreFlameMat = new THREE.MeshBasicMaterial({
      color: effectiveFlamePalette[2],
      transparent: true,
      opacity: 0.98,
      toneMapped: false,
    });

    const fScale = isHighPowerBuild ? 1.38 : 1.0;
    const coneTailGeo = new THREE.ConeGeometry(0.12 * fScale, 1.08 * fScale, 6);
    coneTailGeo.rotateX(Math.PI / 2);
    const coneMidGeo = new THREE.ConeGeometry(0.085 * fScale, 0.72 * fScale, 6);
    coneMidGeo.rotateX(Math.PI / 2);
    const coneCoreGeo = new THREE.ConeGeometry(0.055 * fScale, 0.44 * fScale, 6);
    coneCoreGeo.rotateX(Math.PI / 2);

    const flameXs = glbKey === 'ferrari_f40' ? [-0.14, 0, 0.14] : [-0.52, 0.52];
    for (const fx of flameXs) {
      const fTail = new THREE.Mesh(coneTailGeo, tailFlameMat);
      fTail.position.set(fx, 0, 0.54 * fScale);
      flameGroup.add(fTail);
      const fMid = new THREE.Mesh(coneMidGeo, midFlameMat);
      fMid.position.set(fx, 0, 0.34 * fScale);
      flameGroup.add(fMid);
      const fCore = new THREE.Mesh(coneCoreGeo, coreFlameMat);
      fCore.position.set(fx, 0, 0.18 * fScale);
      flameGroup.add(fCore);
    }
    flameGroup.visible = false;
    bodyGroup.add(flameGroup);

    addGroundGlow(chassisGroup, W + 0.12, L + 0.08, true);

    let underglowMat: THREE.MeshBasicMaterial | undefined;
    const glowHex = isCop ? '#38bdf8' : custom.underglowHex;
    if (glowHex && glowHex !== 'none') {
      underglowMat = addFullCarUnderglow(chassisGroup, bodyGroup, W, L, glowHex, isCop);
    }

    let isDisposed = false;
    const ghostCtrl = createSafePassiveGhostController(
      [bodyGroup, chassisGroup],
      new Set<THREE.Material>([tailFlameMat, midFlameMat, coreFlameMat])
    );
    const setPassiveGhost = ghostCtrl.setPassiveGhost;

    const glbRig: VehicleRig = {
      group,
      chassisGroup,
      bodyGroup,
      detailGroup,
      baseBodyY: stanceDrop,
      brakeMats: [brakeMat],
      leftSignalMat,
      rightSignalMat,
      leftSignalMats: [],
      rightSignalMats: [],
      flameGroup,
      overdriveFlameMats: [tailFlameMat, midFlameMat, coreFlameMat],
      beaconLeftMat,
      beaconRightMat,
      beaconLeftMats: [],
      beaconRightMats: [],
      fogLightMat: playerFogMat,
      underglowMat,
      role,
      glbKey,
      setPassiveGhost,
      wheelSpinPivots: [],
      frontWheelSteerPivots: [],
      wheelRadius: 0.32,
      hasBuiltInInterior: glbSpec.hasBuiltInInterior,
      cockpitEyeOffset: new THREE.Vector3(-0.34, 0.94, -0.18),
      markDisposed: () => {
        isDisposed = true;
        ghostCtrl.disposeGhostMaterials();
      },
    };

    const attachGlbInstance = (inst: Awaited<ReturnType<typeof createGlbCarInstance>>) => {
      const markSharedGeo = (root: THREE.Object3D) => {
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.userData.sharedGlbGeometry = true;
          }
        });
      };
      markSharedGeo(inst.bodyPartsGroup);
      markSharedGeo(inst.wheelContainerGroup);

      bodyGroup.add(inst.bodyPartsGroup);
      chassisGroup.add(inst.wheelContainerGroup);
      flameGroup.position.set(0, 0.28, inst.rearZ + 0.04);

      glbRig.brakeMats.push(...inst.brakeMats);
      glbRig.leftSignalMats?.push(...inst.leftSignalMats);
      glbRig.rightSignalMats?.push(...inst.rightSignalMats);
      glbRig.beaconLeftMats?.push(...inst.beaconLeftMats);
      glbRig.beaconRightMats?.push(...inst.beaconRightMats);
      glbRig.wheelSpinPivots = inst.spinPivots;
      glbRig.frontWheelSteerPivots = inst.frontSteerPivots;
      glbRig.wheelRadius = inst.wheelRadius;
      glbRig.hasBuiltInInterior = inst.hasBuiltInInterior;
      glbRig.cockpitEyeOffset = inst.driverEyeLocalPos;
      glbRig.setCockpitWindshieldMode = inst.setCockpitWindshieldMode;

      ghostCtrl.applyToDynamicRoot(inst.bodyPartsGroup);
      ghostCtrl.applyToDynamicRoot(inst.wheelContainerGroup);
    };

    // Fast synchronous path once template is cached
    const syncInst = tryCreateGlbCarInstanceSync(glbKey, custom, role);
    if (syncInst) {
      attachGlbInstance(syncInst);
      return glbRig;
    }

    // Brief fallback silhouette while GLB downloads & parses
    const placeholderGroup = new THREE.Group();
    const placeholderWheelsGroup = new THREE.Group();
    const phLowerHull = new THREE.Mesh(
      createTaperedBoxGeometry(W * 0.96, L * 0.96, W * 0.90, L * 0.84, 0.34, 0.14, 0.14),
      paintMat
    );
    phLowerHull.position.set(0, 0.25, 0);
    placeholderGroup.add(phLowerHull);

    const phCabin = new THREE.Mesh(
      createTaperedBoxGeometry(W * 0.74, L * 0.44, W * 0.58, L * 0.28, 0.34, 0.08, 0.05),
      customGlassMat
    );
    phCabin.position.set(0, 0.56, -0.10);
    placeholderGroup.add(phCabin);

    const phRoof = new THREE.Mesh(new THREE.BoxGeometry(W * 0.58, 0.04, L * 0.26), roofMat);
    phRoof.position.set(0, 0.90, -0.02);
    placeholderGroup.add(phRoof);

    if (isCop) {
      beaconLeftMat = new THREE.MeshBasicMaterial({ color: 0xff1e27, toneMapped: false });
      beaconRightMat = new THREE.MeshBasicMaterial({ color: 0x2563eb, toneMapped: false });
      glbRig.beaconLeftMat = beaconLeftMat;
      glbRig.beaconRightMat = beaconRightMat;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.09, 0.20), beaconLeftMat);
      bar.position.set(0, 0.98, 0.02);
      placeholderGroup.add(bar);
    }

    const phWheelGeoSpinPivots: THREE.Object3D[] = [];
    const phFrontSteerPivots: THREE.Object3D[] = [];
    const phWheelPositions: Array<[number, number, boolean]> = [
      [-W * 0.45, -1.26, true],
      [W * 0.45, -1.26, true],
      [-W * 0.46, 1.24, false],
      [W * 0.46, 1.24, false],
    ];
    const phFaceMat = getWheelFaceMat('alloy_5');
    for (const [wx, wz, isFront] of phWheelPositions) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wx, 0.33, wz);
      const spinPivot = new THREE.Group();
      const tread = new THREE.Mesh(wheelTreadGeo, tireMat);
      const face = new THREE.Mesh(wheelFaceGeo, phFaceMat);
      face.rotation.y = wx < 0 ? -Math.PI / 2 : Math.PI / 2;
      face.position.x = wx < 0 ? -0.14 : 0.14;
      spinPivot.add(tread);
      spinPivot.add(face);
      steerPivot.add(spinPivot);
      placeholderWheelsGroup.add(steerPivot);
      phWheelGeoSpinPivots.push(spinPivot);
      if (isFront) phFrontSteerPivots.push(steerPivot);
    }
    glbRig.wheelSpinPivots = phWheelGeoSpinPivots;
    glbRig.frontWheelSteerPivots = phFrontSteerPivots;

    bodyGroup.add(placeholderGroup);
    chassisGroup.add(placeholderWheelsGroup);

    void createGlbCarInstance(glbKey, custom, role)
      .then((inst) => {
        if (isDisposed) {
          inst.bodyPartsGroup.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              mats.forEach((m) => m?.dispose());
            }
          });
          inst.wheelContainerGroup.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              mats.forEach((m) => m?.dispose());
            }
          });
          return;
        }

        bodyGroup.remove(placeholderGroup);
        chassisGroup.remove(placeholderWheelsGroup);
        placeholderGroup.traverse((obj) => {
          if (obj instanceof THREE.Mesh && !SHARED_GEOMETRIES.has(obj.geometry)) {
            obj.geometry.dispose();
          }
        });

        attachGlbInstance(inst);
      })
      .catch((err) => {
        console.error(`[GLB Car:${glbKey}] Failed to attach model; keeping fallback silhouette:`, err);
      });

    return glbRig;
  }

  // Dimensions tuned uniquely per chassis
  const W = style === 'ae86' ? 1.78 : style === 'nsx' || style === 'supra' ? 1.94 : 1.90;
  const L = style === 'ae86' ? 4.30 : style === 'rx7' ? 4.42 : 4.56;
  const lowerH = style === 'nsx' || style === 'rx7' ? 0.42 : style === 'evo' ? 0.50 : 0.46;
  const beltY = 0.26 + lowerH;

  // 1. Main lower widebody hull
  const hullMats = [sideMat, sideMat, paintMat, darkTrimMat, paintMat, isCop ? policeBlackMat : paintMat];
  const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(W, lowerH, L), hullMats);
  lowerHull.position.set(0, 0.26 + lowerH * 0.5, 0);
  bodyGroup.add(lowerHull);

  // Keishicho Police Panda Black Lower Belt Wrap & Gold Door Emblem
  if (isCop) {
    const lowerPanda = new THREE.Mesh(new THREE.BoxGeometry(W + 0.025, lowerH * 0.44, L + 0.015), policeBlackMat);
    lowerPanda.position.set(0, 0.26 + lowerH * 0.22, 0);
    bodyGroup.add(lowerPanda);
    for (const sx of [-W * 0.508, W * 0.508]) {
      const emblem = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.07, 1.35), policeGoldMat);
      emblem.position.set(sx, 0.26 + lowerH * 0.62, -0.05);
      bodyGroup.add(emblem);
    }
    // Heavy Matte-Black Steel Police Front Push Bullbar!
    const bullBarMain = new THREE.Mesh(new THREE.BoxGeometry(W * 0.62, 0.10, 0.12), policeBlackMat);
    bullBarMain.position.set(0, 0.46, -L * 0.5 - 0.12);
    bodyGroup.add(bullBarMain);
    const bullBarLow = new THREE.Mesh(new THREE.BoxGeometry(W * 0.58, 0.08, 0.10), policeBlackMat);
    bullBarLow.position.set(0, 0.29, -L * 0.5 - 0.12);
    bodyGroup.add(bullBarLow);
    for (const bx of [-W * 0.26, W * 0.26]) {
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.36, 0.14), policeBlackMat);
      upright.position.set(bx, 0.39, -L * 0.5 - 0.10);
      bodyGroup.add(upright);
    }
  }

  // Sculpted downward-sloping nose/hood (top rises from beltY+0.00 at front to beltY+0.12 at cowl)
  const noseLen = style === 'nsx' ? 1.30 : style === 'supra' || style === 'rx7' ? 1.65 : 1.48;
  const noseGeo = createTaperedBoxGeometry(
    W * 0.96,
    noseLen,
    W * 0.90,
    noseLen * 0.96,
    0.16,
    0.03,
    0.12
  );
  const noseCenterZ = -L * 0.5 + noseLen * 0.5;
  const nose = new THREE.Mesh(noseGeo, hoodMat);
  nose.position.set(0, beltY - 0.04, noseCenterZ);
  bodyGroup.add(nose);

  // Exact hood surface height & downward slope angle (negative rotation.x slopes front -Z down!)
  const noseSlopeAngle = -Math.atan2(0.12, noseLen * 0.96);
  const noseSurfaceY = (wz: number): number => {
    const zFront = noseCenterZ + 0.03 - noseLen * 0.48;
    const t = Math.max(0, Math.min(1, (wz - zFront) / (noseLen * 0.96)));
    return beltY + t * 0.12;
  };

  // Custom Livery Overlays (Racing Stripes / Cyber Itasha Neon Accents — seated flush on sloped hood!)
  if (!isCop && custom.livery === 'racing_stripe') {
    for (const sx of [-0.17, 0.17]) {
      const stripeZ = noseCenterZ + 0.03;
      const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.014, noseLen * 0.88), accentMat);
      hoodStripe.position.set(sx, noseSurfaceY(stripeZ) + 0.004, stripeZ);
      hoodStripe.rotation.x = noseSlopeAngle;
      bodyGroup.add(hoodStripe);
      const trunkStripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.016, 0.85), accentMat);
      trunkStripe.position.set(sx, beltY + 0.006, L * 0.5 - 0.45);
      bodyGroup.add(trunkStripe);
    }
  } else if (!isCop && custom.livery === 'itasha_cyber') {
    const cyberNeon = new THREE.MeshBasicMaterial({ color: secondaryAccent, toneMapped: false });
    for (const sx of [-W * 0.506, W * 0.506]) {
      const bolt1 = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.06, L * 0.68), cyberNeon);
      bolt1.position.set(sx, beltY - 0.14, 0.05);
      bodyGroup.add(bolt1);
    }
    const hoodNeonZ = noseCenterZ + 0.03;
    const hoodNeon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.014, noseLen * 0.84), cyberNeon);
    hoodNeon.position.set(0, noseSurfaceY(hoodNeonZ) + 0.004, hoodNeonZ);
    hoodNeon.rotation.x = noseSlopeAngle;
    bodyGroup.add(hoodNeon);
  }

  // Custom Hood Builder Options (Vented Heat Extractors / Turbo Power Scoop — flush with hood angle!)
  if (!isCop && hoodChoice === 'vented') {
    const louverZ = -1.24;
    for (const vx of [-0.36, 0.36]) {
      const louver = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.028, 0.42), carbonFiberMat);
      louver.position.set(vx, noseSurfaceY(louverZ) + 0.008, louverZ);
      louver.rotation.x = noseSlopeAngle;
      bodyGroup.add(louver);
    }
  } else if (!isCop && hoodChoice === 'carbon_scoop') {
    const scoopZ = -1.20;
    const scoopY = noseSurfaceY(scoopZ);
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.09, 0.54), hoodMat);
    scoop.position.set(0, scoopY + 0.035, scoopZ);
    scoop.rotation.x = noseSlopeAngle;
    bodyGroup.add(scoop);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.065, 0.06), grilleMat);
    mouth.position.set(0, noseSurfaceY(-1.46) + 0.035, -1.46);
    mouth.rotation.x = noseSlopeAngle;
    bodyGroup.add(mouth);
  } else if (style === 'ae86') {
    for (const px of [-0.56, 0.56]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.07, 0.30), darkTrimMat);
      pod.position.set(px, noseSurfaceY(-L * 0.5 + 0.34) + 0.02, -L * 0.5 + 0.34);
      pod.rotation.x = noseSlopeAngle;
      bodyGroup.add(pod);
    }
  } else if (style === 'evo' || style === 'gtr') {
    const ventZ = -1.18;
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.024, 0.34), darkTrimMat);
    vent.position.set(0, noseSurfaceY(ventZ) + 0.006, ventZ);
    vent.rotation.x = noseSlopeAngle;
    bodyGroup.add(vent);
  } else if (style === 'supra') {
    const ventZ = -1.16;
    for (const vx of [-0.42, 0.42]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.024, 0.36), darkTrimMat);
      vent.position.set(vx, noseSurfaceY(ventZ) + 0.006, ventZ);
      vent.rotation.x = noseSlopeAngle;
      bodyGroup.add(vent);
    }
  }

  // Body Kit System (Stock / Street Lip / Widebody GT / Time Attack Aero!)
  const kitChoice = isCop ? 'stock' : (custom.bodyKit ?? 'stock');
  const isWideKit = kitChoice === 'widebody_gt' || kitChoice === 'time_attack';
  const fenderThick = isWideKit ? 0.19 : 0.10;
  const fenderGeo = new THREE.BoxGeometry(fenderThick, lowerH * (isWideKit ? 0.84 : 0.72), isWideKit ? 1.28 : 1.12);
  const fenderMat = isCop ? policeBlackMat : isWideKit && kitChoice === 'time_attack' ? carbonFiberMat : style === 'ae86' ? darkTrimMat : paintMat;
  for (const side of [-1, 1] as const) {
    const fx = side * (W * 0.5 + (isWideKit ? 0.045 : 0));
    const fFront = new THREE.Mesh(fenderGeo, fenderMat);
    fFront.position.set(fx, 0.48, -L * 0.30);
    bodyGroup.add(fFront);
    const fRear = new THREE.Mesh(fenderGeo, fenderMat);
    fRear.position.set(fx, 0.50, L * 0.30);
    bodyGroup.add(fRear);
    const sk = new THREE.Mesh(
      new THREE.BoxGeometry(isWideKit ? 0.18 : 0.11, isWideKit ? 0.15 : 0.12, L * 0.54),
      kitChoice === 'stock' ? darkTrimMat : carbonFiberMat
    );
    sk.position.set(side * (W * 0.5 + (isWideKit ? 0.05 : 0)), 0.23, 0);
    bodyGroup.add(sk);

    // Front bumper aero canards on Widebody GT & Time Attack!
    if (isWideKit) {
      const canard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.28), carbonFiberMat);
      canard.position.set(side * (W * 0.5 + 0.06), 0.34, -L * 0.5 + 0.16);
      canard.rotation.z = side * -0.22;
      detailGroup.add(canard);
    }
  }

  const lipExtraW = kitChoice === 'time_attack' ? 0.26 : kitChoice === 'widebody_gt' ? 0.18 : kitChoice === 'street_lip' ? 0.12 : 0.06;
  const lipExtraL = kitChoice === 'time_attack' ? 0.48 : kitChoice === 'widebody_gt' ? 0.38 : kitChoice === 'street_lip' ? 0.36 : 0.30;
  const frontLip = new THREE.Mesh(
    new THREE.BoxGeometry(W + lipExtraW, 0.11, lipExtraL),
    kitChoice === 'stock' ? darkTrimMat : carbonFiberMat
  );
  frontLip.position.set(0, 0.215, -L * 0.5 + 0.04 - (lipExtraL - 0.30) * 0.45);
  bodyGroup.add(frontLip);
  if (kitChoice === 'time_attack') {
    for (const sx of [-0.46, 0.46]) {
      const rod = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.22, 0.025), accentMat);
      rod.position.set(sx, 0.32, -L * 0.5 - 0.12);
      bodyGroup.add(rod);
    }
  }

  const diffuser = new THREE.Mesh(
    new THREE.BoxGeometry(W + (isWideKit ? 0.14 : 0.02), 0.18, isWideKit ? 0.46 : 0.38),
    kitChoice === 'stock' ? darkTrimMat : carbonFiberMat
  );
  diffuser.position.set(0, 0.24, L * 0.5 - 0.12);
  bodyGroup.add(diffuser);
  for (const sx of isWideKit ? [-0.46, -0.16, 0.16, 0.46] : [-0.30, 0, 0.30]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, isWideKit ? 0.36 : 0.28), kitChoice === 'time_attack' ? accentMat : chromeMat);
    fin.position.set(sx, 0.21, L * 0.5);
    bodyGroup.add(fin);
  }

  // 2. Properly Tapered Chassis-Specific Greenhouse Cabin
  let roofTopY = beltY + 0.48;
  let roofCenterZ = 0.12;
  if (style === 'nsx') {
    roofTopY = beltY + 0.44;
    roofCenterZ = -0.25;
    addSculptedGreenhouse(bodyGroup, {
      baseY: beltY,
      centerZ: -0.22,
      bottomW: W * 0.86,
      bottomL: 2.18,
      topW: W * 0.70,
      topL: 1.10,
      height: 0.44,
      topOffsetZ: -0.05,
      roofMat,
      pillarMat: darkTrimMat,
      glassMatOverride: customGlassMat,
      addCenterBPillar: false,
    });
    const deckGeo = createTaperedBoxGeometry(W * 0.76, 1.15, W * 0.68, 0.75, 0.14, -0.18, -0.10);
    const deck = new THREE.Mesh(deckGeo, darkTrimMat);
    deck.position.set(0, beltY, 1.38);
    bodyGroup.add(deck);
  } else if (style === 'rx7' || style === 'supra') {
    roofTopY = beltY + 0.45;
    roofCenterZ = 0.10;
    addSculptedGreenhouse(bodyGroup, {
      baseY: beltY,
      centerZ: 0.24,
      bottomW: W * 0.86,
      bottomL: 2.38,
      topW: W * 0.68,
      topL: 1.16,
      height: 0.45,
      topOffsetZ: -0.14,
      roofMat,
      pillarMat: paintMat,
      glassMatOverride: customGlassMat,
      addCenterBPillar: false,
    });
  } else if (style === 'ae86') {
    roofTopY = beltY + 0.50;
    roofCenterZ = 0.18;
    addSculptedGreenhouse(bodyGroup, {
      baseY: beltY,
      centerZ: 0.34,
      bottomW: W * 0.88,
      bottomL: 2.50,
      topW: W * 0.76,
      topL: 1.46,
      height: 0.50,
      topOffsetZ: -0.16,
      roofMat,
      pillarMat: paintMat,
      glassMatOverride: customGlassMat,
      thickCPillar: true,
    });
  } else if (style === 'evo') {
    roofTopY = beltY + 0.52;
    roofCenterZ = 0.12;
    addSculptedGreenhouse(bodyGroup, {
      baseY: beltY,
      centerZ: 0.08,
      bottomW: W * 0.88,
      bottomL: 2.48,
      topW: W * 0.75,
      topL: 1.56,
      height: 0.52,
      topOffsetZ: 0.04,
      roofMat,
      pillarMat: paintMat,
      glassMatOverride: customGlassMat,
    });
  } else {
    roofTopY = beltY + 0.48;
    roofCenterZ = 0.14;
    addSculptedGreenhouse(bodyGroup, {
      baseY: beltY,
      centerZ: 0.12,
      bottomW: W * 0.86,
      bottomL: 2.32,
      topW: W * 0.73,
      topL: 1.38,
      height: 0.48,
      topOffsetZ: 0.02,
      roofMat,
      pillarMat: paintMat,
      glassMatOverride: customGlassMat,
      thickCPillar: true,
    });
  }

  // Keishicho Police Roof V-Bar Red/Blue Strobe Lightbar!
  if (isCop) {
    beaconLeftMat = new THREE.MeshBasicMaterial({ color: 0xff1e27, toneMapped: false });
    beaconRightMat = new THREE.MeshBasicMaterial({ color: 0x2563eb, toneMapped: false });
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.07, 0.24), policeBlackMat);
    barBase.position.set(0, roofTopY + 0.06, roofCenterZ - 0.05);
    bodyGroup.add(barBase);
    const leftStrobe = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.20), beaconLeftMat);
    leftStrobe.position.set(-0.34, roofTopY + 0.13, roofCenterZ - 0.05);
    bodyGroup.add(leftStrobe);
    const rightStrobe = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.20), beaconRightMat);
    rightStrobe.position.set(0.34, roofTopY + 0.13, roofCenterZ - 0.05);
    bodyGroup.add(rightStrobe);
    const centerCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.10, 0.22), chromeMat);
    centerCap.position.set(0, roofTopY + 0.12, roofCenterZ - 0.05);
    bodyGroup.add(centerCap);
    // Rear window deck mini police strobes
    const deckL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.06), beaconLeftMat);
    deckL.position.set(-0.32, beltY + 0.12, L * 0.5 - 0.78);
    bodyGroup.add(deckL);
    const deckR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.06), beaconRightMat);
    deckR.position.set(0.32, beltY + 0.12, L * 0.5 - 0.78);
    bodyGroup.add(deckR);
  }

  // Side mirrors with amber repeaters
  for (const side of [-1, 1] as const) {
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 0.14), paintMat);
    mir.position.set(side * (W * 0.56), beltY + 0.08, -0.52);
    bodyGroup.add(mir);
    const rep = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.05, 0.08),
      side < 0 ? leftSignalMat : rightSignalMat
    );
    rep.position.set(side * (W * 0.65), beltY + 0.08, -0.54);
    bodyGroup.add(rep);
  }

  // 3. Customizable Rear Spoiler / Wing
  const rearZ = L * 0.5;
  const spoilerChoice = custom.spoiler;
  if (spoilerChoice === 'ducktail') {
    const ducktail = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.12, 0.22), carbonFiberMat);
    ducktail.position.set(0, beltY + 0.06, rearZ - 0.12);
    ducktail.rotation.x = 0.24;
    bodyGroup.add(ducktail);
  } else if (spoilerChoice === 'gt_wing') {
    const wingY = beltY + 0.44;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(W + 0.18, 0.06, 0.34), carbonFiberMat);
    blade.position.set(0, wingY, rearZ - 0.18);
    blade.rotation.x = 0.09;
    bodyGroup.add(blade);
    for (const ex of [-(W * 0.5 + 0.09), W * 0.5 + 0.09]) {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.38), accentMat);
      ep.position.set(ex, wingY - 0.02, rearZ - 0.18);
      bodyGroup.add(ep);
    }
    for (const sx of [-0.52, 0.52]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.18), darkTrimMat);
      strut.position.set(sx, beltY + 0.22, rearZ - 0.22);
      bodyGroup.add(strut);
    }
  } else if (spoilerChoice === 'stock') {
    if (style === 'ae86') {
      const ducktail = new THREE.Mesh(new THREE.BoxGeometry(W * 0.90, 0.10, 0.18), darkTrimMat);
      ducktail.position.set(0, beltY + 0.05, rearZ - 0.12);
      bodyGroup.add(ducktail);
    } else if (style === 'supra') {
      const wingY = beltY + 0.34;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(W * 0.98, 0.07, 0.26), paintMat);
      blade.position.set(0, wingY, rearZ - 0.24);
      bodyGroup.add(blade);
      for (const ex of [-W * 0.47, W * 0.47]) {
        const arch = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.36, 0.26), paintMat);
        arch.position.set(ex, beltY + 0.17, rearZ - 0.24);
        bodyGroup.add(arch);
      }
    } else if (style === 'nsx') {
      const wingY = beltY + 0.26;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.07, 0.24), paintMat);
      blade.position.set(0, wingY, rearZ - 0.18);
      bodyGroup.add(blade);
      for (const ex of [-W * 0.49, W * 0.49]) {
        const side = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.28, 0.32), paintMat);
        side.position.set(ex, beltY + 0.13, rearZ - 0.22);
        bodyGroup.add(side);
      }
    } else if (style === 'evo') {
      const wingY = beltY + 0.42;
      const bladeTop = new THREE.Mesh(new THREE.BoxGeometry(W * 0.98, 0.06, 0.28), paintMat);
      bladeTop.position.set(0, wingY, rearZ - 0.22);
      bodyGroup.add(bladeTop);
      const bladeMid = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.04, 0.18), darkTrimMat);
      bladeMid.position.set(0, wingY - 0.11, rearZ - 0.20);
      bodyGroup.add(bladeMid);
      for (const ex of [-W * 0.47, W * 0.47]) {
        const ep = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.34), paintMat);
        ep.position.set(ex, beltY + 0.21, rearZ - 0.22);
        bodyGroup.add(ep);
      }
    } else if (style === 'rx7') {
      const wingY = beltY + 0.22;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(W * 0.94, 0.06, 0.24), paintMat);
      blade.position.set(0, wingY, rearZ - 0.22);
      bodyGroup.add(blade);
      for (const sx of [-0.66, 0.66]) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.22, 0.22), paintMat);
        st.position.set(sx, beltY + 0.10, rearZ - 0.22);
        bodyGroup.add(st);
      }
    } else {
      const wingY = beltY + 0.34;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(W * 0.98, 0.07, 0.28), paintMat);
      blade.position.set(0, wingY, rearZ - 0.24);
      bodyGroup.add(blade);
      for (const ex of [-W * 0.49, W * 0.49]) {
        const ep = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.32), paintMat);
        ep.position.set(ex, wingY - 0.04, rearZ - 0.24);
        bodyGroup.add(ep);
      }
      for (const sx of [-0.68, 0.68]) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.34, 0.22), paintMat);
        st.position.set(sx, beltY + 0.16, rearZ - 0.24);
        bodyGroup.add(st);
      }
    }
  }

  // 4. Recessed Rear Fascia & Iconic Chassis-Specific Taillights
  const rearPanel = new THREE.Mesh(new THREE.BoxGeometry(W - 0.06, 0.26, 0.08), darkTrimMat);
  rearPanel.position.set(0, 0.55, rearZ - 0.01);
  bodyGroup.add(rearPanel);

  if (style === 'gtr' || style === 'supra') {
    const ringGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 10);
    ringGeo.rotateX(Math.PI / 2);
    const coreGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.07, 8);
    coreGeo.rotateX(Math.PI / 2);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xff8a80, toneMapped: false });
    const xs = style === 'gtr' ? [-0.66, -0.39, 0.39, 0.66] : [-0.72, -0.49, 0.49, 0.72];
    for (const lx of xs) {
      const lamp = new THREE.Mesh(ringGeo, brakeMat);
      lamp.position.set(lx, 0.56, rearZ + 0.02);
      bodyGroup.add(lamp);
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.set(lx, 0.56, rearZ + 0.03);
      bodyGroup.add(core);
    }
    for (const rx of [-0.14, 0.14]) {
      const rev = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.06), reverseLampMat);
      rev.position.set(rx, 0.56, rearZ + 0.02);
      bodyGroup.add(rev);
    }
  } else if (style === 'nsx') {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.14, 0.07), brakeMat);
    bar.position.set(0, 0.56, rearZ + 0.02);
    bodyGroup.add(bar);
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.07, 0.08), reverseLampMat);
    rev.position.set(0, 0.50, rearZ + 0.02);
    bodyGroup.add(rev);
  } else if (style === 'rx7') {
    for (const lx of [-0.68, -0.46, -0.24, 0.24, 0.46, 0.68]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.11, 0.07), brakeMat);
      pod.position.set(lx, 0.56, rearZ + 0.02);
      bodyGroup.add(pod);
    }
  } else {
    for (const lx of [-0.52, 0.52]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.16, 0.07), brakeMat);
      bar.position.set(lx, 0.57, rearZ + 0.02);
      bodyGroup.add(bar);
    }
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.06), reverseLampMat);
    rev.position.set(0, 0.57, rearZ + 0.02);
    bodyGroup.add(rev);
  }

  const sigGeo = new THREE.BoxGeometry(0.13, 0.16, 0.08);
  const sigL = new THREE.Mesh(sigGeo, leftSignalMat);
  sigL.position.set(-W * 0.45, 0.56, rearZ + 0.03);
  bodyGroup.add(sigL);
  const sigR = new THREE.Mesh(sigGeo, rightSignalMat);
  sigR.position.set(W * 0.45, 0.56, rearZ + 0.03);
  bodyGroup.add(sigR);

  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.21, 0.04), plateMat);
  plate.position.set(0, 0.36, rearZ + 0.02);
  bodyGroup.add(plate);

  // 5. Sleek Front Fascia with toggleable JDM Yellow Fog Lights & Headlight Tint
  addFrontFascia(bodyGroup, W, -L * 0.5, 0.54, 0.31, leftSignalMat, rightSignalMat, {
    sportIntercooler: style !== 'nsx',
    fogLights: true,
    fogMatOverride: playerFogMat,
    headlightMatOverride: customHeadlightMat,
  });

  // 6. Customizable Exhaust Styles & Multi-Stage Afterburner Flames!
  const exhaustChoice = custom.exhaustStyle ?? 'dual';
  const tipMat =
    exhaustChoice === 'titanium_angled'
      ? new THREE.MeshStandardMaterial({ color: 0x93c5fd, emissive: 0x1d4ed8, emissiveIntensity: 0.25, roughness: 0.18, metalness: 0.9 })
      : chromeMat;
  const tipGeo = new THREE.CylinderGeometry(
    exhaustChoice === 'titanium_angled' ? 0.095 : 0.078,
    exhaustChoice === 'titanium_angled' ? 0.095 : 0.078,
    exhaustChoice === 'titanium_angled' ? 0.38 : 0.28,
    8
  );
  tipGeo.rotateX(Math.PI / 2);

  const exhaustXs =
    exhaustChoice === 'quad'
      ? [-0.60, -0.42, 0.42, 0.60]
      : exhaustChoice === 'center_twin'
        ? [-0.14, 0.14]
        : exhaustChoice === 'titanium_angled'
          ? [0.56]
          : [-0.54, 0.54];
  for (const tx of exhaustXs) {
    const tip = new THREE.Mesh(tipGeo, tipMat);
    tip.position.set(tx, 0.24, rearZ + (exhaustChoice === 'titanium_angled' ? 0.12 : 0.07));
    if (exhaustChoice === 'titanium_angled') {
      tip.rotation.y = 0.22;
      tip.rotation.x = 0.10;
    }
    detailGroup.add(tip);
  }

  const flamePalette =
    custom.flameColor === 'cyan'
      ? [0x0284c7, 0x38bdf8, 0xe0f2fe]
      : custom.flameColor === 'purple'
        ? [0x7e22ce, 0xc084fc, 0xf5d0fe]
        : custom.flameColor === 'emerald'
          ? [0x059669, 0x34d399, 0xd1fae5]
          : [0xff3b0a, 0xff921c, 0xfff8b0];

  const flameGroup = new THREE.Group();
  flameGroup.position.set(0, 0.24, rearZ + 0.15);
  const tailFlameMat = new THREE.MeshBasicMaterial({
    color: flamePalette[0],
    transparent: true,
    opacity: 0.84,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const midFlameMat = new THREE.MeshBasicMaterial({
    color: flamePalette[1],
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const coreFlameMat = new THREE.MeshBasicMaterial({
    color: flamePalette[2],
    transparent: true,
    opacity: 0.98,
    toneMapped: false,
  });

  const flameXs = exhaustXs.length === 4 ? [-0.22, 0.22] : exhaustXs;
  const coneTailGeo = new THREE.ConeGeometry(0.14, 1.08, 6);
  coneTailGeo.rotateX(Math.PI / 2);
  const coneMidGeo = new THREE.ConeGeometry(0.10, 0.72, 6);
  coneMidGeo.rotateX(Math.PI / 2);
  const coneCoreGeo = new THREE.ConeGeometry(0.065, 0.42, 6);
  coneCoreGeo.rotateX(Math.PI / 2);

  for (const fx of flameXs) {
    const fTail = new THREE.Mesh(coneTailGeo, tailFlameMat);
    fTail.position.set(fx, 0, 0.56);
    flameGroup.add(fTail);
    const fMid = new THREE.Mesh(coneMidGeo, midFlameMat);
    fMid.position.set(fx, 0, 0.36);
    flameGroup.add(fMid);
    const fCore = new THREE.Mesh(coneCoreGeo, coreFlameMat);
    fCore.position.set(fx, 0, 0.20);
    flameGroup.add(fCore);
    // Shock diamond ring burst near exhaust nozzle
    const shock = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.12), coreFlameMat);
    shock.position.set(fx, 0, 0.10);
    flameGroup.add(shock);
  }
  flameGroup.visible = false;
  bodyGroup.add(flameGroup);

  const wheelHandles = addFourWheels(
    chassisGroup,
    W * 0.46 + (isWideKit ? 0.03 : 0),
    -L * 0.30,
    L * 0.30,
    0.332,
    1.0,
    custom.wheels ?? (style === 'evo' ? 'alloy_5' : 'deep_dish'),
    isShowroom
  );
  addGroundGlow(chassisGroup, W + 0.16, L + 0.08, true);

  // 7. Full-Car 360° Neon Underglow Kit (vibrant colored wet-asphalt reflection around entire chassis!)
  let underglowMat: THREE.MeshBasicMaterial | undefined;
  const glowHex = isCop ? '#38bdf8' : custom.underglowHex;
  if (glowHex && glowHex !== 'none') {
    underglowMat = addFullCarUnderglow(chassisGroup, bodyGroup, W, L, glowHex, isCop);
  }

  const ghostCtrl = createSafePassiveGhostController(
    [bodyGroup],
    new Set<THREE.Material>([tailFlameMat, midFlameMat, coreFlameMat])
  );

  return {
    group,
    chassisGroup,
    bodyGroup,
    detailGroup,
    baseBodyY: stanceDrop,
    brakeMats: [brakeMat],
    leftSignalMat,
    rightSignalMat,
    flameGroup,
    overdriveFlameMats: [tailFlameMat, midFlameMat, coreFlameMat],
    beaconLeftMat,
    beaconRightMat,
    fogLightMat: playerFogMat,
    underglowMat,
    role,
    setPassiveGhost: ghostCtrl.setPassiveGhost,
    markDisposed: () => {
      ghostCtrl.disposeGhostMaterials();
    },
    wheelSpinPivots: wheelHandles.spinPivots,
    frontWheelSteerPivots: wheelHandles.frontSteerPivots,
    wheelRadius: 0.32,
  };
}

/**
 * Procedural 3D Vehicle Builder supporting ALL 16 archetypes with mathematically clean
 * inward-tapered cabins, aerodynamic noses, front+rear amber turn-signal blinkers, and varied cargo!
 */
export function buildProceduralNpcVehicle(spec: ProceduralVehicleSpec): VehicleRig {
  const { type, bodyHex, accentHex, roofHex, livery, spoiler, roofAccessory, taillightStyle, wheelStyle, plateCode } = spec;
  const dims = NPC_DIMENSIONS[type];

  const group = new THREE.Group();
  const chassisGroup = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const detailGroup = new THREE.Group();
  group.add(chassisGroup);
  chassisGroup.add(bodyGroup);
  bodyGroup.add(detailGroup);

  const isHeavy = type === 'box_truck' || type === 'semi_truck' || type === 'bus' || type === 'flatbed_truck';
  const isCommercial = isHeavy || type === 'taxi' || type === 'van' || type === 'kei_truck' || type === 'ambulance';

  const paintMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(bodyHex),
    roughness: isHeavy ? 0.58 : 0.34,
    metalness: isHeavy ? 0.22 : 0.38,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(roofHex),
    roughness: 0.36,
    metalness: 0.34,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    roughness: 0.52,
    metalness: 0.24,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getJapanesePlateTexture(plateCode, isCommercial),
    roughness: 0.48,
  });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0xff0f22,
    emissive: 0xff0016,
    emissiveIntensity: 1.15,
    roughness: 0.22,
    toneMapped: false,
  });
  const leftSignalMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xff9f00,
    emissiveIntensity: 0.12,
    roughness: 0.24,
    toneMapped: false,
  });
  const rightSignalMat = leftSignalMat.clone();

  let beaconLeftMat: THREE.MeshBasicMaterial | undefined;
  let beaconRightMat: THREE.MeshBasicMaterial | undefined;

  if (type === 'semi_truck') {
    const sideMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getBoxTruckSideTexture(bodyHex, accentHex),
      roughness: 0.62,
      metalness: 0.24,
    });
    const rearMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getBoxTruckRearTexture(bodyHex, accentHex),
      roughness: 0.62,
      metalness: 0.24,
    });

    const trailerMats = [sideMat, sideMat, roofMat, darkTrimMat, rearMat, roofMat];
    const trailer = new THREE.Mesh(new THREE.BoxGeometry(2.46, 2.66, 8.85), trailerMats);
    trailer.position.set(0, 2.26, 1.56);
    bodyGroup.add(trailer);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.36, 11.4), darkTrimMat);
    frame.position.set(0, 0.72, 0.2);
    bodyGroup.add(frame);

    const rearStep = new THREE.Mesh(new THREE.BoxGeometry(2.40, 0.18, 0.24), chromeMat);
    rearStep.position.set(0, 0.54, 6.02);
    bodyGroup.add(rearStep);

    // Cab-Over Tractor with PROPERLY backward-sloping roof aero fairing (+frontTopDrop!)
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.32, 2.06, 2.32), roofMat);
    cab.position.set(0, 1.70, -4.65);
    bodyGroup.add(cab);

    const fairingGeo = createTaperedBoxGeometry(2.22, 1.85, 2.16, 1.50, 0.78, 0.14, 0.68);
    const aeroFairing = new THREE.Mesh(fairingGeo, roofMat);
    aeroFairing.position.set(0, 2.72, -4.55);
    bodyGroup.add(aeroFairing);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.80, 0.10), glassMat);
    windshield.position.set(0, 2.12, -5.81);
    bodyGroup.add(windshield);

    const cabSideWin = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.72, 1.45), glassMat);
    cabSideWin.position.set(0, 2.10, -4.80);
    bodyGroup.add(cabSideWin);

    for (const sx of [-1.05, 1.05]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 8), chromeMat);
      stack.position.set(sx, 2.2, -3.35);
      bodyGroup.add(stack);
    }

    addFrontFascia(bodyGroup, 2.28, -5.82, 1.05, 0.62, leftSignalMat, rightSignalMat);

    for (const mx of [-1.04, 0, 1.04]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.1), leftSignalMat);
      m.position.set(mx, 3.52, 6.00);
      bodyGroup.add(m);
    }

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.05), plateMat);
    plate.position.set(0, 0.78, 6.05);
    bodyGroup.add(plate);

    addProceduralTaillights(bodyGroup, 'bar', 2.36, 6.02, 0.76, brakeMat, leftSignalMat, rightSignalMat);
    addWheelPair(chassisGroup, 1.12, -4.65, 0.474, 1.44, 'heavy_truck');
    addWheelPair(chassisGroup, 1.12, -2.55, 0.474, 1.44, 'heavy_truck');
    addWheelPair(chassisGroup, 1.12, 3.25, 0.474, 1.44, 'heavy_truck');
    addWheelPair(chassisGroup, 1.12, 4.65, 0.474, 1.44, 'heavy_truck');
    addGroundGlow(chassisGroup, 2.6, 11.8);
  } else if (type === 'box_truck') {
    const sideMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getBoxTruckSideTexture(bodyHex, accentHex),
      roughness: 0.64,
      metalness: 0.22,
    });
    const rearMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getBoxTruckRearTexture(bodyHex, accentHex),
      roughness: 0.64,
      metalness: 0.22,
    });

    const cargoMats = [sideMat, sideMat, paintMat, darkTrimMat, rearMat, paintMat];
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.36, 2.28, 5.25), cargoMats);
    cargo.position.set(0, 2.02, 0.92);
    bodyGroup.add(cargo);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.40, 7.15), darkTrimMat);
    chassis.position.set(0, 0.68, 0.05);
    bodyGroup.add(chassis);

    const rearStep = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.16, 0.22), chromeMat);
    rearStep.position.set(0, 0.54, 3.60);
    bodyGroup.add(rearStep);

    for (const fx of [-0.94, 0.94]) {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.06), darkTrimMat);
      flap.position.set(fx, 0.36, 3.32);
      bodyGroup.add(flap);
    }

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.14, 1.62, 1.78), paintMat);
    cab.position.set(0, 1.50, -2.68);
    bodyGroup.add(cab);

    // Properly sloped aero cab deflector (low at front, tall at back toward box!)
    const defGeo = createTaperedBoxGeometry(1.98, 1.10, 1.92, 0.85, 0.52, 0.12, 0.45);
    const cabDeflector = new THREE.Mesh(defGeo, paintMat);
    cabDeflector.position.set(0, 2.30, -2.42);
    bodyGroup.add(cabDeflector);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.72, 0.10), glassMat);
    windshield.position.set(0, 1.84, -3.56);
    bodyGroup.add(windshield);

    const cabSideWin = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.64, 1.15), glassMat);
    cabSideWin.position.set(0, 1.82, -2.75);
    bodyGroup.add(cabSideWin);

    addFrontFascia(bodyGroup, 2.10, -3.58, 1.02, 0.62, leftSignalMat, rightSignalMat);

    for (const mx of [-0.96, 0, 0.96]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.1), leftSignalMat);
      m.position.set(mx, 3.08, 3.57);
      bodyGroup.add(m);
    }

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.20, 0.04), plateMat);
    plate.position.set(0, 0.72, 3.63);
    bodyGroup.add(plate);

    addProceduralTaillights(bodyGroup, 'split', 2.28, 3.62, 0.70, brakeMat, leftSignalMat, rightSignalMat);
    addFourWheels(chassisGroup, 1.05, -2.58, 2.05, 0.455, 1.38, 'heavy_truck');
    addGroundGlow(chassisGroup, 2.5, 7.2);
  } else if (type === 'flatbed_truck') {
    // Medium Industrial Flatbed / Tanker Hauler (super distinct silhouette!)
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.36, 6.95), darkTrimMat);
    chassis.position.set(0, 0.70, 0.02);
    bodyGroup.add(chassis);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.20, 5.10), accentMat);
    deck.position.set(0, 0.96, 0.95);
    bodyGroup.add(deck);

    // Cab-over front cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.16, 1.66, 1.78), paintMat);
    cab.position.set(0, 1.54, -2.56);
    bodyGroup.add(cab);
    const winF = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.72, 0.09), glassMat);
    winF.position.set(0, 1.88, -3.45);
    bodyGroup.add(winF);
    const winS = new THREE.Mesh(new THREE.BoxGeometry(2.20, 0.64, 1.12), glassMat);
    winS.position.set(0, 1.86, -2.62);
    bodyGroup.add(winS);

    // Distinct cargo variants on flatbed: chrome fuel tanker OR steel I-beams OR shipping crates!
    if (spec.cargoVariant % 2 === 0) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 4.75, 12), chromeMat);
      tank.rotation.x = Math.PI / 2;
      tank.position.set(0, 1.88, 0.95);
      bodyGroup.add(tank);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.90, 0.90, 0.9, 12), accentMat);
      stripe.rotation.x = Math.PI / 2;
      stripe.position.set(0, 1.88, 0.95);
      bodyGroup.add(stripe);
    } else {
      // Stacked steel pipes + headache rack + wooden freight pallets
      const rack = new THREE.Mesh(new THREE.BoxGeometry(2.18, 1.25, 0.14), darkTrimMat);
      rack.position.set(0, 1.68, -1.52);
      bodyGroup.add(rack);
      for (let p = 0; p < 3; p++) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 4.65, 8), steelPipeMat);
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(-0.62 + p * 0.62, 1.32, 0.98);
        bodyGroup.add(pipe);
      }
      const topCrate = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.68, 1.65), cargoCrateMat);
      topCrate.position.set(0, 1.82, 0.25);
      bodyGroup.add(topCrate);
    }

    addFrontFascia(bodyGroup, 2.12, -3.46, 1.04, 0.62, leftSignalMat, rightSignalMat);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.20, 0.04), plateMat);
    plate.position.set(0, 0.72, 3.52);
    bodyGroup.add(plate);
    addProceduralTaillights(bodyGroup, 'bar', 2.26, 3.51, 0.72, brakeMat, leftSignalMat, rightSignalMat);
    addFourWheels(chassisGroup, 1.05, -2.45, 2.02, 0.455, 1.38, 'heavy_truck');
    addGroundGlow(chassisGroup, 2.45, 7.1);
  } else if (type === 'bus') {
    const busSideMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getBusSideTexture(bodyHex, accentHex),
      roughness: 0.48,
      metalness: 0.22,
    });
    const busMats = [busSideMat, busSideMat, roofMat, darkTrimMat, paintMat, paintMat];
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.48, 2.48, 10.4), busMats);
    hull.position.set(0, 1.74, 0);
    bodyGroup.add(hull);

    for (const az of [-2.2, 1.8]) {
      const ac = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.28, 2.2), accentMat);
      ac.position.set(0, 3.10, az);
      bodyGroup.add(ac);
    }

    const frontWin = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.12, 0.08), glassMat);
    frontWin.position.set(0, 2.15, -5.22);
    bodyGroup.add(frontWin);
    addFrontFascia(bodyGroup, 2.42, -5.22, 0.96, 0.56, leftSignalMat, rightSignalMat);

    const rearWin = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.92, 0.08), glassMat);
    rearWin.position.set(0, 2.22, 5.21);
    bodyGroup.add(rearWin);

    const routeBox = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.26, 0.08), headlightMat);
    routeBox.position.set(0, 2.78, 5.23);
    bodyGroup.add(routeBox);

    const rearStripe = new THREE.Mesh(new THREE.BoxGeometry(2.50, 0.62, 0.06), accentMat);
    rearStripe.position.set(0, 1.18, 5.21);
    bodyGroup.add(rearStripe);

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.50, 0.34, 0.24), darkTrimMat);
    bumper.position.set(0, 0.56, 5.16);
    bodyGroup.add(bumper);

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.05), plateMat);
    plate.position.set(0, 0.84, 5.25);
    bodyGroup.add(plate);

    addProceduralTaillights(bodyGroup, 'vertical', 2.40, 5.22, 0.98, brakeMat, leftSignalMat, rightSignalMat);
    addFourWheels(chassisGroup, 1.15, -3.3, 3.1, 0.468, 1.42, 'heavy_truck');
    addGroundGlow(chassisGroup, 2.7, 10.2);
  } else if (type === 'van' || type === 'ambulance') {
    const isAmb = type === 'ambulance';
    const vW = isAmb ? 2.00 : 1.90;
    const vH = isAmb ? 1.84 : 1.56;
    const vL = isAmb ? 5.36 : 4.86;

    const vanSideMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getVanSideTexture(bodyHex, accentHex),
      roughness: 0.42,
      metalness: 0.24,
    });
    const vanMats = [vanSideMat, vanSideMat, roofMat, darkTrimMat, paintMat, paintMat];
    const body = new THREE.Mesh(new THREE.BoxGeometry(vW, vH, vL), vanMats);
    body.position.set(0, 0.38 + vH * 0.5, 0);
    bodyGroup.add(body);

    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(vW - 0.14, 0.12, vL - 0.30), roofMat);
    roofCap.position.set(0, 0.38 + vH + 0.04, 0.04);
    bodyGroup.add(roofCap);

    // Properly sloped forward windshield (+0.18 tilts top BACKWARD toward +Z!)
    const frontWin = new THREE.Mesh(new THREE.BoxGeometry(vW - 0.22, 0.66, 0.08), glassMat);
    frontWin.position.set(0, 0.38 + vH * 0.72, -vL * 0.5 + 0.02);
    frontWin.rotation.x = 0.18;
    bodyGroup.add(frontWin);

    addFrontFascia(bodyGroup, vW - 0.02, -vL * 0.5, 0.86, 0.44, leftSignalMat, rightSignalMat);

    const rearWin = new THREE.Mesh(new THREE.BoxGeometry(vW - 0.36, 0.62, 0.08), glassMat);
    rearWin.position.set(0, 0.38 + vH * 0.70, vL * 0.5 + 0.01);
    bodyGroup.add(rearWin);

    if (isAmb) {
      // Tokyo Fire Dept Red Stripe + Flashing Red Emergency Roof Lightbar + Rear Cross
      const redBand = new THREE.Mesh(new THREE.BoxGeometry(vW + 0.04, 0.22, vL + 0.02), redCrossMat);
      redBand.position.set(0, 1.05, 0);
      bodyGroup.add(redBand);

      beaconLeftMat = new THREE.MeshBasicMaterial({ color: 0xff1e27, toneMapped: false });
      beaconRightMat = new THREE.MeshBasicMaterial({ color: 0xff5252, toneMapped: false });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.14, 0.28), darkTrimMat);
      bar.position.set(0, 0.38 + vH + 0.14, -vL * 0.28);
      bodyGroup.add(bar);
      const bL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.24), beaconLeftMat);
      bL.position.set(-0.36, 0.38 + vH + 0.18, -vL * 0.28);
      bodyGroup.add(bL);
      const bR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.24), beaconRightMat);
      bR.position.set(0.36, 0.38 + vH + 0.18, -vL * 0.28);
      bodyGroup.add(bR);

      // Rear roof warning pods
      const rPod = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.14, 0.14), beaconLeftMat);
      rPod.position.set(0, 0.38 + vH + 0.12, vL * 0.44);
      bodyGroup.add(rPod);
    } else if (roofAccessory === 'rack') {
      for (const rx of [-0.74, 0.74]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 3.6), darkTrimMat);
        rail.position.set(rx, 0.38 + vH + 0.14, 0.1);
        bodyGroup.add(rail);
      }
      for (const rz of [-1.1, 0.1, 1.3]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.06, 0.08), chromeMat);
        bar.position.set(0, 0.38 + vH + 0.18, rz);
        bodyGroup.add(bar);
      }
    }

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(vW + 0.04, 0.26, 0.24), darkTrimMat);
    bumper.position.set(0, 0.38, vL * 0.5 - 0.04);
    bodyGroup.add(bumper);

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.20, 0.05), plateMat);
    plate.position.set(0, 0.84, vL * 0.5 + 0.03);
    bodyGroup.add(plate);

    for (const mx of [-vW * 0.54, vW * 0.54]) {
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.12), darkTrimMat);
      mir.position.set(mx, 1.42, -vL * 0.40);
      bodyGroup.add(mir);
    }

    addProceduralTaillights(bodyGroup, 'vertical', vW - 0.02, vL * 0.5 + 0.01, 0.90, brakeMat, leftSignalMat, rightSignalMat);
    const vanWheelScale = isAmb ? 1.12 : 1.06;
    addFourWheels(chassisGroup, vW * 0.46, -vL * 0.31, vL * 0.30, 0.32 * vanWheelScale + 0.012, vanWheelScale, wheelStyle);
    addGroundGlow(chassisGroup, vW + 0.2, vL + 0.1);
  } else if (type === 'pickup' || type === 'kei_truck') {
    const isKei = type === 'kei_truck';
    const W = isKei ? 1.54 : 1.94;
    const L = isKei ? 3.60 : 5.14;
    const lowerH = isKei ? 0.44 : 0.56;
    const beltY = 0.28 + lowerH;

    const sideMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getJdmSidePanelTexture(bodyHex, accentHex, livery),
      roughness: 0.42,
      metalness: 0.28,
    });
    const hullMats = [sideMat, sideMat, paintMat, darkTrimMat, paintMat, paintMat];
    const lower = new THREE.Mesh(new THREE.BoxGeometry(W, lowerH, L), hullMats);
    lower.position.set(0, 0.28 + lowerH * 0.5, 0);
    bodyGroup.add(lower);

    // Properly tapered pickup cab (Kei truck is cab-over flush with front; full pickup has sculpted hood!)
    addSculptedGreenhouse(bodyGroup, {
      baseY: beltY,
      centerZ: isKei ? -L * 0.28 : -0.68,
      bottomW: W * 0.92,
      bottomL: isKei ? 1.32 : 1.76,
      topW: W * 0.82,
      topL: isKei ? 1.02 : 1.24,
      height: isKei ? 0.82 : 0.72,
      topOffsetZ: isKei ? 0.12 : 0.14,
      roofMat: paintMat,
      pillarMat: paintMat,
      addCenterBPillar: false,
    });

    if (!isKei) {
      const noseGeo = createTaperedBoxGeometry(W * 0.94, 1.38, W * 0.88, 1.32, 0.15, 0.02, 0.10);
      const nose = new THREE.Mesh(noseGeo, paintMat);
      nose.position.set(0, beltY - 0.03, -L * 0.5 + 0.70);
      bodyGroup.add(nose);
    }

    // Bed walls & tailgate
    const bedLen = isKei ? 1.95 : 2.28;
    const bedZ = L * 0.5 - bedLen * 0.5 - 0.04;
    const bedWallH = isKei ? 0.34 : 0.42;
    const bedL = new THREE.Mesh(new THREE.BoxGeometry(0.12, bedWallH, bedLen), paintMat);
    bedL.position.set(-W * 0.46, beltY + bedWallH * 0.5, bedZ);
    bodyGroup.add(bedL);
    const bedR = bedL.clone();
    bedR.position.x = W * 0.46;
    bodyGroup.add(bedR);
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(W * 0.96, bedWallH, 0.12), paintMat);
    tailgate.position.set(0, beltY + bedWallH * 0.5, L * 0.5 - 0.08);
    bodyGroup.add(tailgate);

    // Randomized cargo in the bed!
    if (spec.cargoVariant === 0) {
      const crate1 = new THREE.Mesh(new THREE.BoxGeometry(W * 0.42, 0.54, 0.85), cargoCrateMat);
      crate1.position.set(-W * 0.16, beltY + 0.28, bedZ - 0.20);
      bodyGroup.add(crate1);
      const crate2 = new THREE.Mesh(new THREE.BoxGeometry(W * 0.34, 0.44, 0.72), cargoCrateMat);
      crate2.position.set(W * 0.20, beltY + 0.22, bedZ + 0.32);
      bodyGroup.add(crate2);
    } else if (spec.cargoVariant === 1) {
      const tarp = new THREE.Mesh(new THREE.BoxGeometry(W * 0.80, 0.44, bedLen * 0.84), cargoTarpMat);
      tarp.position.set(0, beltY + 0.24, bedZ);
      bodyGroup.add(tarp);
    } else if (spec.cargoVariant === 2) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.54, 0.12), chromeMat);
      bar.position.set(0, beltY + 0.42, bedZ - bedLen * 0.42);
      bodyGroup.add(bar);
      const toolbox = new THREE.Mesh(new THREE.BoxGeometry(W * 0.82, 0.36, 0.52), chromeMat);
      toolbox.position.set(0, beltY + 0.20, bedZ - bedLen * 0.24);
      bodyGroup.add(toolbox);
    }

    addFrontFascia(bodyGroup, W, -L * 0.5, beltY - 0.10, 0.40, leftSignalMat, rightSignalMat);

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.22, 0.22), chromeMat);
    rearBumper.position.set(0, 0.42, L * 0.5 - 0.02);
    bodyGroup.add(rearBumper);

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.20, 0.05), plateMat);
    plate.position.set(0, 0.68, L * 0.5 + 0.03);
    bodyGroup.add(plate);

    addProceduralTaillights(bodyGroup, isKei ? 'split' : 'vertical', W - 0.04, L * 0.5 + 0.01, beltY - 0.04, brakeMat, leftSignalMat, rightSignalMat);
    const wScale = isKei ? 0.84 : 1.16;
    addFourWheels(chassisGroup, W * 0.47, -L * 0.31, L * 0.30, 0.32 * wScale + 0.012, wScale, wheelStyle);
    addGroundGlow(chassisGroup, W + 0.2, L + 0.1);
  } else {
    // Unified sleek sculpted passenger/sport/classic/kei/hatch/suv/wagon/taxi generator
    // Built with mathematically exact inward-tapered greenhouse & sloped nose (ZERO inverted roofs!)
    const W = dims.width * spec.widthScale;
    const L = dims.length * spec.lengthScale;
    const H = dims.height * spec.heightScale;

    const isTallBox = type === 'kei_car' || type === 'suv';
    const isHatch = type === 'hatchback' || type === 'wagon' || type === 'suv' || type === 'kei_car';
    const isSport = type === 'coupe' || type === 'muscle_classic';
    const isClassic = type === 'muscle_classic';

    const sideMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getJdmSidePanelTexture(bodyHex, accentHex, livery),
      roughness: 0.34,
      metalness: 0.38,
    });
    const hullMats = [sideMat, sideMat, paintMat, darkTrimMat, paintMat, paintMat];

    const lowerH = isTallBox ? H * 0.40 : H * 0.39;
    const beltY = 0.26 + lowerH;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(W, lowerH, L), hullMats);
    lower.position.set(0, 0.26 + lowerH * 0.5, 0);
    bodyGroup.add(lower);

    // Aerodynamic downward-sloping front hood/nose (long hood for classic GT/coupe, short stubby hood for kei!)
    const hoodFrac = isClassic ? 0.38 : isSport ? 0.35 : type === 'kei_car' ? 0.18 : 0.29;
    const hoodLen = L * hoodFrac;
    const hoodDrop = isSport ? 0.11 : isTallBox ? 0.06 : 0.09;
    const noseGeo = createTaperedBoxGeometry(
      W * 0.96,
      hoodLen,
      W * 0.90,
      hoodLen * 0.95,
      0.13,
      0.03,
      hoodDrop
    );
    const nose = new THREE.Mesh(noseGeo, paintMat);
    nose.position.set(0, beltY - 0.03, -L * 0.5 + hoodLen * 0.5);
    bodyGroup.add(nose);

    // Subtle sculpted trunk lip on sedans & coupes
    if (!isHatch) {
      const trunkLen = L * 0.20;
      const trunk = new THREE.Mesh(new THREE.BoxGeometry(W * 0.95, 0.06, trunkLen), paintMat);
      trunk.position.set(0, beltY + 0.02, L * 0.5 - trunkLen * 0.5);
      bodyGroup.add(trunk);
    }

    // Flared wheel-arch blisters on sport coupes, classic GTs, & SUVs
    if (isSport || type === 'suv') {
      const flareGeo = new THREE.BoxGeometry(0.09, lowerH * 0.65, L * 0.25);
      for (const sx of [-W * 0.5, W * 0.5]) {
        const ff = new THREE.Mesh(flareGeo, type === 'suv' ? darkTrimMat : paintMat);
        ff.position.set(sx, 0.26 + lowerH * 0.5, -L * 0.30);
        bodyGroup.add(ff);
        const fr = new THREE.Mesh(flareGeo, type === 'suv' ? darkTrimMat : paintMat);
        fr.position.set(sx, 0.26 + lowerH * 0.5, L * 0.30);
        bodyGroup.add(fr);
      }
    }

    // Properly Tapered Greenhouse Cabin!
    const cabinH = Math.max(0.42, H - beltY);
    const cabinBottomL = isHatch
      ? L * (type === 'kei_car' ? 0.78 : type === 'wagon' || type === 'suv' ? 0.68 : 0.65)
      : isClassic
        ? L * 0.48
        : L * 0.54;
    const cabinTopL = isHatch
      ? cabinBottomL * (type === 'kei_car' ? 0.80 : 0.72)
      : isSport
        ? cabinBottomL * 0.54
        : cabinBottomL * 0.62;
    const cabinCenterZ = isHatch
      ? L * 0.11
      : isClassic
        ? L * 0.12
        : L * 0.05;
    const topOffsetZ = isHatch ? -cabinBottomL * 0.04 : isSport ? -0.04 : 0.02;

    addSculptedGreenhouse(bodyGroup, {
      baseY: beltY,
      centerZ: cabinCenterZ,
      bottomW: W * (isTallBox ? 0.90 : 0.86),
      bottomL: cabinBottomL,
      topW: W * (isTallBox ? 0.80 : isSport ? 0.69 : 0.74),
      topL: cabinTopL,
      height: cabinH,
      topOffsetZ,
      roofMat,
      pillarMat: roofMat,
      thickCPillar: isSport || type === 'sedan' || type === 'taxi',
    });

    const roofY = beltY + cabinH;

    // Side mirrors (classic Japanese fender mirrors on muscle_classic!)
    for (const side of [-1, 1] as const) {
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.09, 0.12), isClassic ? chromeMat : paintMat);
      mir.position.set(
        side * (isClassic ? W * 0.45 : W * 0.54),
        beltY + 0.08,
        isClassic ? -L * 0.32 : cabinCenterZ - cabinBottomL * 0.36
      );
      bodyGroup.add(mir);
    }

    // Modular Spoiler (lip or GT wing)
    if (spoiler === 'wing') {
      const wy = beltY + 0.28;
      const wz = L * 0.44;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(W * 0.96, 0.06, 0.24), paintMat);
      blade.position.set(0, wy, wz);
      bodyGroup.add(blade);
      for (const sx of [-W * 0.34, W * 0.34]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.28, 0.16), darkTrimMat);
        strut.position.set(sx, beltY + 0.14, wz);
        bodyGroup.add(strut);
      }
    } else if (spoiler === 'lip') {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(W * 0.88, 0.07, 0.16), accentMat);
      lip.position.set(
        0,
        isHatch ? roofY - 0.01 : beltY + 0.06,
        isHatch ? cabinCenterZ + topOffsetZ + cabinTopL * 0.48 : L * 0.46
      );
      bodyGroup.add(lip);
    }

    // Modular Roof Accessories (Tokyo Taxi Lantern, Police Lightbar, Roof Rack, Ski Cargo Box)
    if (roofAccessory === 'taxi_sign') {
      const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.18, 0.22), taxiSignMat);
      lantern.position.set(0, roofY + 0.11, cabinCenterZ + topOffsetZ - 0.05);
      bodyGroup.add(lantern);
    } else if (roofAccessory === 'police_bar') {
      beaconLeftMat = new THREE.MeshBasicMaterial({ color: 0xff1e27, toneMapped: false });
      beaconRightMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, toneMapped: false });
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.08, 0.22), darkTrimMat);
      barBase.position.set(0, roofY + 0.06, cabinCenterZ + topOffsetZ);
      bodyGroup.add(barBase);
      const bL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.18), beaconLeftMat);
      bL.position.set(-0.28, roofY + 0.14, cabinCenterZ + topOffsetZ);
      bodyGroup.add(bL);
      const bR = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.18), beaconRightMat);
      bR.position.set(0.28, roofY + 0.14, cabinCenterZ + topOffsetZ);
      bodyGroup.add(bR);
    } else if (roofAccessory === 'rack') {
      for (const rx of [-W * 0.30, W * 0.30]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, cabinTopL * 0.85), chromeMat);
        rail.position.set(rx, roofY + 0.07, cabinCenterZ + topOffsetZ);
        bodyGroup.add(rail);
      }
    } else if (roofAccessory === 'cargo_box') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(W * 0.44, 0.22, cabinTopL * 0.78), darkTrimMat);
      box.position.set(0, roofY + 0.14, cabinCenterZ + topOffsetZ);
      bodyGroup.add(box);
    }

    // SUV rear spare tire
    if (type === 'suv' && spec.cargoVariant % 2 === 0) {
      const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.18, 10), tireMat);
      spare.rotation.x = Math.PI / 2;
      spare.position.set(0.22, 0.26 + lowerH * 0.70, L * 0.5 + 0.09);
      bodyGroup.add(spare);
    }

    // Front fascia (headlights + grille + front turn-signals + chrome bumper on classics!)
    addFrontFascia(bodyGroup, W, -L * 0.5, 0.26 + lowerH * 0.56, 0.32, leftSignalMat, rightSignalMat, {
      chromeBumper: isClassic,
      fogLights: type === 'suv' || isClassic,
    });

    // Rear bumper + fascia + plate + exhaust + modular taillights & amber blinkers
    const rearBumper = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.04, 0.21, 0.22),
      isClassic ? chromeMat : darkTrimMat
    );
    rearBumper.position.set(0, 0.33, L * 0.5 - 0.04);
    bodyGroup.add(rearBumper);

    const rearTrim = new THREE.Mesh(new THREE.BoxGeometry(W * 0.96, 0.20, 0.06), darkTrimMat);
    rearTrim.position.set(0, 0.26 + lowerH * 0.58, L * 0.5);
    bodyGroup.add(rearTrim);

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.19, 0.05), plateMat);
    plate.position.set(type === 'suv' ? -0.34 : 0, 0.26 + lowerH * 0.46, L * 0.5 + 0.03);
    bodyGroup.add(plate);

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.22, 6), chromeMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(W * 0.30, 0.24, L * 0.5 + 0.06);
    bodyGroup.add(exhaust);

    addProceduralTaillights(
      bodyGroup,
      taillightStyle,
      W,
      L * 0.5,
      0.26 + lowerH * 0.60,
      brakeMat,
      leftSignalMat,
      rightSignalMat
    );

    const wheelScale = type === 'suv' ? 1.16 : type === 'kei_car' ? 0.86 : 0.98;
    const wheelY = 0.32 * wheelScale + 0.012;
    addFourWheels(chassisGroup, W * 0.46, -L * 0.30, L * 0.30, wheelY, wheelScale, wheelStyle);
    addGroundGlow(chassisGroup, W * 1.08, L);
  }

  // Zero-visual-loss draw-call merge: combine static sub-meshes per material inside detailGroup,
  // bodyGroup (keeping detailGroup separate for LOD visibility), and chassisGroup (merging 4 static wheels -> 2 draw calls!)
  mergeStaticGroupMeshes(detailGroup, { protectedGeometries: SHARED_GEOMETRIES });
  mergeStaticGroupMeshes(bodyGroup, {
    skipObjects: new Set<THREE.Object3D>([detailGroup]),
    protectedGeometries: SHARED_GEOMETRIES,
  });
  mergeStaticGroupMeshes(chassisGroup, {
    skipObjects: new Set<THREE.Object3D>([bodyGroup]),
    protectedGeometries: SHARED_GEOMETRIES,
  });

  return {
    group,
    chassisGroup,
    bodyGroup,
    detailGroup,
    brakeMats: [brakeMat],
    leftSignalMat,
    rightSignalMat,
    beaconLeftMat,
    beaconRightMat,
  };
}
