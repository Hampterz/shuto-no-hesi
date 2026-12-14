import * as THREE from 'three';
import { BlindSpotAssessment, ImpactCornerZone } from './blindSpotRadar';
import { mergeStaticGroupMeshes } from './meshOptimizer';
import {
  ONCOMING_MEDIAN_CENTER_X,
  ONCOMING_OUTER_WALL_X,
  getRoadBoundsAtZ,
  getRoadHazardAtZ,
  RoadHazardOptions,
} from './roadLayout';
import {
  FLOW_TIER_LABELS,
  FlowTier,
  HIGHWAY_CONFIG,
  MapId,
  NPC_DIMENSIONS,
  NpcVehicle,
  PLAYER_CAR_PRESETS,
  PlayerCarModel,
  PlayerPhysicsState,
  PlayerRole,
  RemoteRacerState,
  kmhToMph,
} from './types';

export interface CarInteriorProfile {
  dashBaseHex: number;
  dashTrimHex: number;
  doorTrimHex: number;
  headlinerHex: number;
  stitchHex: number;
  wheelMarkerHex: number;
  wheelSpokeHex: number;
  dialAccentHex: string;
  dialFaceHex: string;
  dialTextHex: string;
  needleHex: string;
  redlineRpm: number;
  clusterLabel: string;
}

const CAR_INTERIOR_PROFILES: Record<PlayerCarModel, CarInteriorProfile> = {
  ferrari_f40: {
    dashBaseHex: 0x161214,
    dashTrimHex: 0x261d20,
    doorTrimHex: 0x1c1416,
    headlinerHex: 0x1a1517,
    stitchHex: 0xef4444,
    wheelMarkerHex: 0xfacc15,
    wheelSpokeHex: 0x1e293b,
    dialAccentHex: '#facc15',
    dialFaceHex: '#1c1709',
    dialTextHex: '#fef08a',
    needleHex: '#ef4444',
    redlineRpm: 7.8,
    clusterLabel: 'MARANELLO // F40',
  },
  grotti_cheetah: {
    dashBaseHex: 0x1c1612,
    dashTrimHex: 0x4a3423,
    doorTrimHex: 0x3b281a,
    headlinerHex: 0x1f1916,
    stitchHex: 0xf59e0b,
    wheelMarkerHex: 0xf59e0b,
    wheelSpokeHex: 0xd4d4d8,
    dialAccentHex: '#f59e0b',
    dialFaceHex: '#140e09',
    dialTextHex: '#fde68a',
    needleHex: '#fb923c',
    redlineRpm: 7.6,
    clusterLabel: 'CLASSIC 80s // V12',
  },
  rx7_yellow: {
    dashBaseHex: 0x111621,
    dashTrimHex: 0x1e2636,
    doorTrimHex: 0x141a26,
    headlinerHex: 0x131925,
    stitchHex: 0xfacc15,
    wheelMarkerHex: 0xfacc15,
    wheelSpokeHex: 0xcbd5e1,
    dialAccentHex: '#fbbf24',
    dialFaceHex: '#0a0e17',
    dialTextHex: '#fef9c3',
    needleHex: '#f97316',
    redlineRpm: 8.5,
    clusterLabel: '13B-REW // ROTARY',
  },
  ae86_panda: {
    dashBaseHex: 0x181c24,
    dashTrimHex: 0x2a3140,
    doorTrimHex: 0x1e2430,
    headlinerHex: 0x202633,
    stitchHex: 0xe2e8f0,
    wheelMarkerHex: 0xf8fafc,
    wheelSpokeHex: 0x94a3b8,
    dialAccentHex: '#4ade80',
    dialFaceHex: '#07140d',
    dialTextHex: '#bbf7d0',
    needleHex: '#facc15',
    redlineRpm: 8.0,
    clusterLabel: '4A-GE // TRUENO',
  },
  jdm_sport_99: {
    dashBaseHex: 0x0d1424,
    dashTrimHex: 0x172542,
    doorTrimHex: 0x111d36,
    headlinerHex: 0x0f172a,
    stitchHex: 0x38bdf8,
    wheelMarkerHex: 0x38bdf8,
    wheelSpokeHex: 0xcbd5e1,
    dialAccentHex: '#38bdf8',
    dialFaceHex: '#06101f',
    dialTextHex: '#e0f2fe',
    needleHex: '#f43f5e',
    redlineRpm: 8.2,
    clusterLabel: 'RB26 // MFD SPEC',
  },
  kiri_94_racemod: {
    dashBaseHex: 0x0e1318,
    dashTrimHex: 0x18232d,
    doorTrimHex: 0x111920,
    headlinerHex: 0x0d1217,
    stitchHex: 0x22d3ee,
    wheelMarkerHex: 0x34d399,
    wheelSpokeHex: 0x475569,
    dialAccentHex: '#22d3ee',
    dialFaceHex: '#050d14',
    dialTextHex: '#a5f3fc',
    needleHex: '#34d399',
    redlineRpm: 8.4,
    clusterLabel: 'TRACK // TELEMETRY',
  },
  low_poly_car: {
    dashBaseHex: 0x151b24,
    dashTrimHex: 0x232d3b,
    doorTrimHex: 0x19202b,
    headlinerHex: 0x1b222e,
    stitchHex: 0x34d399,
    wheelMarkerHex: 0x34d399,
    wheelSpokeHex: 0xcbd5e1,
    dialAccentHex: '#34d399',
    dialFaceHex: '#071411',
    dialTextHex: '#d1fae5',
    needleHex: '#fbbf24',
    redlineRpm: 7.4,
    clusterLabel: '90s // STREET SPEC',
  },
  nfr_90: {
    dashBaseHex: 0x161022,
    dashTrimHex: 0x291a42,
    doorTrimHex: 0x1f1433,
    headlinerHex: 0x140f21,
    stitchHex: 0xc084fc,
    wheelMarkerHex: 0xe879f9,
    wheelSpokeHex: 0xd8b4fe,
    dialAccentHex: '#c084fc',
    dialFaceHex: '#0f081c',
    dialTextHex: '#f3e8ff',
    needleHex: '#f472b6',
    redlineRpm: 8.0,
    clusterLabel: 'NFR-90 // DRIFT',
  },
  thunderbolt_96: {
    dashBaseHex: 0x161418,
    dashTrimHex: 0x2c2426,
    doorTrimHex: 0x1f1a1c,
    headlinerHex: 0x181519,
    stitchHex: 0xf97316,
    wheelMarkerHex: 0xf97316,
    wheelSpokeHex: 0xe2e8f0,
    dialAccentHex: '#fb923c',
    dialFaceHex: '#140c07',
    dialTextHex: '#ffedd5',
    needleHex: '#ef4444',
    redlineRpm: 7.2,
    clusterLabel: 'THUNDERBOLT // GT',
  },
  r32_blue: {
    dashBaseHex: 0x0f1626,
    dashTrimHex: 0x1c2942,
    doorTrimHex: 0x131d33,
    headlinerHex: 0x111827,
    stitchHex: 0x38bdf8,
    wheelMarkerHex: 0x38bdf8,
    wheelSpokeHex: 0xcbd5e1,
    dialAccentHex: '#38bdf8',
    dialFaceHex: '#070e1c',
    dialTextHex: '#e0f2fe',
    needleHex: '#fb923c',
    redlineRpm: 8.0,
    clusterLabel: 'WANGAN // R32',
  },
  nsx_red: {
    dashBaseHex: 0x181214,
    dashTrimHex: 0x2e1c20,
    doorTrimHex: 0x211518,
    headlinerHex: 0x171214,
    stitchHex: 0xf43f5e,
    wheelMarkerHex: 0xf43f5e,
    wheelSpokeHex: 0xcbd5e1,
    dialAccentHex: '#fb7185',
    dialFaceHex: '#14090c',
    dialTextHex: '#ffe4e6',
    needleHex: '#facc15',
    redlineRpm: 8.2,
    clusterLabel: 'MIDSHIP // VTEC',
  },
  supra_white: {
    dashBaseHex: 0x141821,
    dashTrimHex: 0x252d3d,
    doorTrimHex: 0x1a202c,
    headlinerHex: 0x171d29,
    stitchHex: 0xef4444,
    wheelMarkerHex: 0xf8fafc,
    wheelSpokeHex: 0xe2e8f0,
    dialAccentHex: '#f8fafc',
    dialFaceHex: '#0a0f18',
    dialTextHex: '#f1f5f9',
    needleHex: '#ef4444',
    redlineRpm: 7.8,
    clusterLabel: '2JZ-GTE // TWIN',
  },
  evo_purple: {
    dashBaseHex: 0x151121,
    dashTrimHex: 0x271e3d,
    doorTrimHex: 0x1c152e,
    headlinerHex: 0x151121,
    stitchHex: 0xa855f7,
    wheelMarkerHex: 0xa855f7,
    wheelSpokeHex: 0xcbd5e1,
    dialAccentHex: '#c084fc',
    dialFaceHex: '#0d0919',
    dialTextHex: '#f3e8ff',
    needleHex: '#22d3ee',
    redlineRpm: 7.8,
    clusterLabel: '4G63T // RALLY',
  },
};

export interface CockpitRadarUpdateParams {
  player: PlayerPhysicsState;
  npcs: NpcVehicle[];
  remoteRacers: RemoteRacerState[];
  selfId: string;
  viewerRole?: PlayerRole;
  mapId?: MapId;
  oncomingTraffic?: boolean;
  roadSplitsEnabled?: boolean;
  constructionZonesEnabled?: boolean;
  elapsedSec: number;
}

export interface MirrorUvSlice {
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
}

/**
 * Unified panoramic rear render target (1024x224, aspect 4.57) UV cutouts for all 3 cockpit mirrors.
 * Backward-facing camera looking along +Z projects world -X (left lanes) onto high U and +X (right lanes) onto low U.
 * Each slice is aspect-matched to its physical mirror glass so all 3 mirrors render in ONE rear GPU pass at full 60+ FPS.
 */
export const UNIFIED_MIRROR_SLICES: Record<'left' | 'rear' | 'right', MirrorUvSlice> = {
  left: { uMin: 0.64, uMax: 1.0, vMin: 0.03, vMax: 0.96 },
  rear: { uMin: 0.22, uMax: 0.78, vMin: 0.22, vMax: 0.8 },
  right: { uMin: 0.0, uMax: 0.36, vMin: 0.03, vMax: 0.96 },
};

export interface CockpitRig {
  group: THREE.Group;
  steeringWheel: THREE.Group;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
  unifiedMirrorMat: THREE.MeshBasicMaterial;
  hazardBtnMat: THREE.MeshBasicMaterial;
  dashCanvas: HTMLCanvasElement;
  dashCtx: CanvasRenderingContext2D;
  dashTexture: THREE.CanvasTexture;
  radarTexture: THREE.CanvasTexture;
  windshieldHudTexture: THREE.CanvasTexture;
  paintMat: THREE.MeshStandardMaterial;
  updateDashboard: (params: {
    speedKmh: number;
    rpm: number;
    gear: number;
    nos: number;
    maxNos: number;
    isBoosting: boolean;
    hazardsOn: boolean;
    highBeamsOn: boolean;
    hazardBlink: boolean;
    flowTier: FlowTier;
    turboBoostPsi?: number;
    engineTemp?: number;
    nosOverheated?: boolean;
    isDrafting?: boolean;
    empDisabledTimer?: number;
  }) => void;
  updateDashRadar: (params: CockpitRadarUpdateParams) => void;
  updateWindshieldHud: (assessment: BlindSpotAssessment, elapsedSec: number) => void;
  setWindshieldHudVisible: (visible: boolean) => void;
  setCarColor: (model: PlayerCarModel, paintHex?: string, role?: PlayerRole) => void;
  setInteriorNeon: (enabled: boolean, hex: string) => void;
  setCopMode: (isCop: boolean, sirenActive: boolean, blink: boolean) => void;
  setHandbrake: (active: boolean) => void;
  dispose: () => void;
}

export function createMirroredSlicePlaneGeo(
  w: number,
  h: number,
  slice: MirrorUvSlice
): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  const uSpan = slice.uMax - slice.uMin;
  const vSpan = slice.vMax - slice.vMin;
  for (let i = 0; i < uv.count; i++) {
    const origU = uv.getX(i);
    const origV = uv.getY(i);
    // Flip horizontally inside the slice so the reflection matches a real mirror
    uv.setXY(i, slice.uMax - origU * uSpan, slice.vMin + origV * vSpan);
  }
  uv.needsUpdate = true;
  return geo;
}

function createCarbonWeaveTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#181e2c';
  ctx.fillRect(0, 0, 32, 32);
  for (let y = 0; y < 32; y += 4) {
    for (let x = 0; x < 32; x += 4) {
      ctx.fillStyle = (x + y) % 8 === 0 ? '#232d42' : '#121826';
      ctx.fillRect(x, y, 2, 2);
      ctx.fillStyle = '#2d3a54';
      ctx.fillRect(x + 2, y + 2, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildPixelDriverHand(
  side: -1 | 1,
  cuffMat: THREE.MeshBasicMaterial,
  gloveDarkMat: THREE.MeshStandardMaterial,
  glovePadMat: THREE.MeshStandardMaterial,
  sleeveMat: THREE.MeshStandardMaterial
): THREE.Group {
  const hand = new THREE.Group();

  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.072, 0.050), gloveDarkMat);
  palm.position.set(side * 0.144, 0.054, 0.012);
  palm.rotation.z = side * -0.22;
  hand.add(palm);

  const knuckles = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.020, 0.024), glovePadMat);
  knuckles.position.set(side * 0.142, 0.074, 0.032);
  knuckles.rotation.z = side * -0.22;
  hand.add(knuckles);

  for (let f = 0; f < 4; f++) {
    const finger = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.014, 0.036), gloveDarkMat);
    finger.position.set(side * 0.142, 0.076 - f * 0.017, -0.014);
    hand.add(finger);
  }

  const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.017, 0.022), glovePadMat);
  thumb.position.set(side * 0.112, 0.070, 0.024);
  thumb.rotation.z = side * -0.32;
  hand.add(thumb);

  const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.028, 0.044), gloveDarkMat);
  cuff.position.set(side * 0.166, 0.002, 0.034);
  cuff.rotation.z = side * 0.35;
  cuff.rotation.x = 0.28;
  hand.add(cuff);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.010, 0.046), cuffMat);
  stripe.position.set(side * 0.168, -0.002, 0.036);
  stripe.rotation.z = side * 0.35;
  stripe.rotation.x = 0.28;
  hand.add(stripe);

  const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.18, 0.060), sleeveMat);
  forearm.position.set(side * 0.215, -0.070, 0.095);
  forearm.rotation.z = side * 0.45;
  forearm.rotation.x = 0.62;
  hand.add(forearm);

  return hand;
}

/**
 * Polished First-Person Motorsport Cockpit with per-car interior themes,
 * working analog+digital gauges (RPM, MPH, Turbo PSI, Engine Temp, NOS, Gear, Shift Strip),
 * 3D left-dash proximity radar, transparent windshield blind-spot HUD,
 * slim A-pillars for clear outward sightlines, and 3 real-time working mirrors sliced from ONE rear render pass!
 */
export function buildJdmCockpit(
  initialModel: PlayerCarModel,
  unifiedMirrorTex: THREE.Texture
): CockpitRig {
  const preset = PLAYER_CAR_PRESETS[initialModel] ?? PLAYER_CAR_PRESETS.jdm_sport_99;
  let activeProfile: CarInteriorProfile =
    CAR_INTERIOR_PROFILES[initialModel] ?? CAR_INTERIOR_PROFILES.jdm_sport_99;
  const group = new THREE.Group();

  const carbonTex = createCarbonWeaveTexture();
  const paintMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(preset.bodyHex),
    roughness: 0.26,
    metalness: 0.50,
  });
  const dashMat = new THREE.MeshStandardMaterial({
    color: activeProfile.dashBaseHex,
    roughness: 0.86,
    metalness: 0.12,
  });
  const dashTopMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: carbonTex,
    roughness: 0.68,
    metalness: 0.22,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: activeProfile.dashTrimHex,
    roughness: 0.42,
    metalness: 0.44,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: activeProfile.wheelSpokeHex,
    roughness: 0.22,
    metalness: 0.84,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e16,
    roughness: 0.88,
    metalness: 0.08,
  });
  const ventMat = new THREE.MeshStandardMaterial({
    color: 0x060911,
    roughness: 0.9,
    metalness: 0.2,
  });
  const stitchAccentMat = new THREE.MeshBasicMaterial({
    color: activeProfile.stitchHex,
    toneMapped: false,
  });
  const wheelMarkerMat = new THREE.MeshBasicMaterial({
    color: activeProfile.wheelMarkerHex,
    toneMapped: false,
  });
  const cyanGlowMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    toneMapped: false,
  });
  const amberGlowMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    toneMapped: false,
  });
  const hazardBtnMat = new THREE.MeshBasicMaterial({
    color: 0x5c1111,
    toneMapped: false,
  });
  const headlinerMat = new THREE.MeshStandardMaterial({
    color: activeProfile.headlinerHex,
    roughness: 0.92,
    metalness: 0.06,
  });
  const doorTrimMat = new THREE.MeshStandardMaterial({
    color: activeProfile.doorTrimHex,
    roughness: 0.84,
    metalness: 0.14,
  });
  const interiorNeonMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    toneMapped: false,
  });

  // 1. Exterior Sculpted Low-Profile Hood + Fender Shoulders + Hood Vent
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.075, 1.88), paintMat);
  hood.position.set(0, 0.665, -1.74);
  hood.rotation.x = -0.036;
  group.add(hood);

  for (const fx of [-0.74, 0.74]) {
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.052, 1.72), paintMat);
    ridge.position.set(fx, 0.70, -1.68);
    ridge.rotation.x = -0.036;
    group.add(ridge);
  }
  const nacaVent = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.26), dashMat);
  nacaVent.position.set(0, 0.708, -1.52);
  group.add(nacaVent);

  // 2. Lowered, Clean-Sightline Sculpted Dashboard with Car-Matched Trim & Contrast Stitching
  const dashBase = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.30, 0.60), dashMat);
  dashBase.position.set(0, 0.50, -0.66);
  group.add(dashBase);

  const dashUpper = new THREE.Mesh(new THREE.BoxGeometry(2.00, 0.056, 0.54), dashTopMat);
  dashUpper.position.set(0, 0.672, -0.68);
  group.add(dashUpper);

  const fasciaStrip = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.04, 0.024), carbonMat);
  fasciaStrip.position.set(0, 0.632, -0.39);
  group.add(fasciaStrip);

  const stitchLine = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.008, 0.012), stitchAccentMat);
  stitchLine.position.set(0, 0.696, -0.415);
  group.add(stitchLine);

  // Flush Recessed AC Air Vents (no top-of-dash protruding pods)
  for (const vx of [0.48, 0.64]) {
    const ventFrame = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.062, 0.036), carbonMat);
    ventFrame.position.set(vx, 0.632, -0.41);
    group.add(ventFrame);
    const ventHole = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.044, 0.04), ventMat);
    ventHole.position.set(vx, 0.632, -0.405);
    group.add(ventHole);
    for (const ly of [-0.012, 0.012]) {
      const louver = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.007, 0.044), metalMat);
      louver.position.set(vx, 0.632 + ly, -0.402);
      group.add(louver);
    }
  }

  // Low-Profile Instrument Cluster Binnacle (elevated slightly so full cluster clears wheel rim & viewport edge)
  const binnacleTop = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.028, 0.24), dashTopMat);
  binnacleTop.position.set(0, 0.876, -0.56);
  group.add(binnacleTop);

  for (const bx of [-0.255, 0.255]) {
    const bSide = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.165, 0.22), dashTopMat);
    bSide.position.set(bx, 0.796, -0.56);
    group.add(bSide);
  }

  // High-res Live Analog + Digital Motorsport Instrument Cluster Screen (512x168 crisp LinearFilter)
  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 512;
  dashCanvas.height = 168;
  const dashCtx = dashCanvas.getContext('2d')!;
  const dashTexture = new THREE.CanvasTexture(dashCanvas);
  dashTexture.colorSpace = THREE.SRGBColorSpace;
  dashTexture.minFilter = THREE.LinearFilter;
  dashTexture.magFilter = THREE.LinearFilter;
  dashTexture.generateMipmaps = false;
  dashTexture.anisotropy = 4;

  const clusterScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.152),
    new THREE.MeshBasicMaterial({ map: dashTexture, toneMapped: false })
  );
  clusterScreen.position.set(0, 0.794, -0.470);
  clusterScreen.rotation.x = -0.10;
  group.add(clusterScreen);

  // 2b. Compact 3D Left-Dash Normal Proximity Radar Screen (mounted into the car's left dash deck!)
  const radarCanvas = document.createElement('canvas');
  radarCanvas.width = 320;
  radarCanvas.height = 320;
  const radarCtx = radarCanvas.getContext('2d')!;
  const radarTexture = new THREE.CanvasTexture(radarCanvas);
  radarTexture.colorSpace = THREE.SRGBColorSpace;
  radarTexture.minFilter = THREE.LinearFilter;
  radarTexture.magFilter = THREE.LinearFilter;
  radarTexture.generateMipmaps = false;
  radarTexture.anisotropy = 4;

  const leftDashRadarPod = new THREE.Group();
  // Mounted high enough on the left dash deck so 100% of the screen & player car sit clear above bottom controls
  leftDashRadarPod.position.set(-0.475, 0.842, -0.505);
  leftDashRadarPod.rotation.set(-0.12, 0.24, 0);

  const radarPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.088, 0.088), dashMat);
  radarPedestal.position.set(0, -0.122, -0.02);
  leftDashRadarPod.add(radarPedestal);

  const radarShell = new THREE.Mesh(new THREE.BoxGeometry(0.194, 0.176, 0.034), dashMat);
  radarShell.position.set(0, 0, -0.015);
  leftDashRadarPod.add(radarShell);

  const radarBezel = new THREE.Mesh(new THREE.BoxGeometry(0.186, 0.168, 0.022), carbonMat);
  radarBezel.position.set(0, 0, -0.004);
  leftDashRadarPod.add(radarBezel);

  // Slim top glare hood over the left-dash radar screen
  const radarHood = new THREE.Mesh(new THREE.BoxGeometry(0.192, 0.014, 0.052), dashTopMat);
  radarHood.position.set(0, 0.090, 0.008);
  leftDashRadarPod.add(radarHood);

  const radarScreenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.172, 0.156),
    new THREE.MeshBasicMaterial({ map: radarTexture, toneMapped: false })
  );
  radarScreenMesh.position.set(0, 0, 0.009);
  leftDashRadarPod.add(radarScreenMesh);
  group.add(leftDashRadarPod);

  // 2c. Transparent Optical Windshield Blind-Spot Heads-Up Display (projected on lower glass above gauge hood!)
  const hudCanvas = document.createElement('canvas');
  hudCanvas.width = 512;
  hudCanvas.height = 256;
  const hudCtx = hudCanvas.getContext('2d')!;
  const windshieldHudTexture = new THREE.CanvasTexture(hudCanvas);
  windshieldHudTexture.colorSpace = THREE.SRGBColorSpace;
  windshieldHudTexture.minFilter = THREE.LinearFilter;
  windshieldHudTexture.magFilter = THREE.LinearFilter;
  windshieldHudTexture.generateMipmaps = false;
  windshieldHudTexture.anisotropy = 4;

  const windshieldHudMat = new THREE.MeshBasicMaterial({
    map: windshieldHudTexture,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
    toneMapped: false,
  });
  const windshieldHudMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.41, 0.20), windshieldHudMat);
  // Lower windshield cleanly above the gauge binnacle & wiper cowl, staying well below the road horizon
  windshieldHudMesh.position.set(0, 1.015, -0.65);
  windshieldHudMesh.rotation.x = -0.10;
  windshieldHudMesh.renderOrder = 8;
  group.add(windshieldHudMesh);

  // 3. Animated 3-Spoke Deep-Dish Sport Steering Wheel + Gloved Driver Hands (lowered cleanly below cluster)
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, 0.598, -0.375);
  steeringWheel.rotation.x = -0.18;

  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.017, 10, 28), leatherMat);
  steeringWheel.add(wheelRim);

  const topStripe = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.034, 0.036), wheelMarkerMat);
  topStripe.position.set(0, 0.148, 0);
  steeringWheel.add(topStripe);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.043, 0.038, 14), carbonMat);
  hub.rotation.x = Math.PI / 2;
  steeringWheel.add(hub);
  const hornCap = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.042, 12), stitchAccentMat);
  hornCap.rotation.x = Math.PI / 2;
  steeringWheel.add(hornCap);

  const spokeL = new THREE.Mesh(new THREE.BoxGeometry(0.138, 0.023, 0.013), metalMat);
  spokeL.position.set(-0.080, -0.011, -0.008);
  spokeL.rotation.z = 0.14;
  steeringWheel.add(spokeL);

  const spokeR = new THREE.Mesh(new THREE.BoxGeometry(0.138, 0.023, 0.013), metalMat);
  spokeR.position.set(0.080, -0.011, -0.008);
  spokeR.rotation.z = -0.14;
  steeringWheel.add(spokeR);

  const spokeB = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.138, 0.013), metalMat);
  spokeB.position.set(0, -0.084, -0.008);
  steeringWheel.add(spokeB);

  for (const side of [-1, 1] as const) {
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.066, 0.008), metalMat);
    paddle.position.set(side * 0.090, 0.020, -0.028);
    paddle.rotation.z = side * -0.14;
    steeringWheel.add(paddle);
  }

  const gloveDarkMat = new THREE.MeshStandardMaterial({ color: 0x161c28, roughness: 0.88, metalness: 0.08 });
  const glovePadMat = new THREE.MeshStandardMaterial({ color: 0x2a354b, roughness: 0.78, metalness: 0.14 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.92, metalness: 0.05 });
  steeringWheel.add(buildPixelDriverHand(-1, stitchAccentMat, gloveDarkMat, glovePadMat, sleeveMat));
  steeringWheel.add(buildPixelDriverHand(1, stitchAccentMat, gloveDarkMat, glovePadMat, sleeveMat));
  // Merge all 29 steering-wheel + gloved-hand meshes down to ~7 meshes (1 per material) while wheel still rotates smoothly!
  mergeStaticGroupMeshes(steeringWheel);

  const colShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.24, 10), dashMat);
  colShaft.rotation.x = Math.PI / 2;
  colShaft.position.set(0, 0.648, -0.50);
  group.add(colShaft);

  for (const sx of [-0.105, 0.105]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.013, 0.013), dashMat);
    stalk.position.set(sx, 0.658, -0.44);
    stalk.rotation.z = sx < 0 ? -0.16 : 0.16;
    group.add(stalk);
  }
  group.add(steeringWheel);

  // 4. Sculpted Center Console Tunnel (below sightline: Shifter + Drift Handbrake)
  const consoleBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.90), dashMat);
  consoleBase.position.set(-0.42, 0.37, -0.16);
  group.add(consoleBase);

  const consoleTopTrim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.028, 0.84), carbonMat);
  consoleTopTrim.position.set(-0.42, 0.505, -0.16);
  group.add(consoleTopTrim);

  const audioPanel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 0.028), carbonMat);
  audioPanel.position.set(-0.41, 0.56, -0.44);
  audioPanel.rotation.y = 0.18;
  group.add(audioPanel);
  for (let d = 0; d < 3; d++) {
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 10), metalMat);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(-0.475 + d * 0.065, 0.555, -0.422);
    group.add(dial);
  }

  const shiftBoot = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.07, 8), leatherMat);
  shiftBoot.position.set(-0.41, 0.54, -0.22);
  group.add(shiftBoot);
  const shiftRod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.10, 8), metalMat);
  shiftRod.position.set(-0.41, 0.605, -0.22);
  group.add(shiftRod);
  const shiftKnob = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), metalMat);
  shiftKnob.position.set(-0.41, 0.655, -0.22);
  group.add(shiftKnob);
  const shiftRing = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.007, 0.032), stitchAccentMat);
  shiftRing.position.set(-0.41, 0.635, -0.22);
  group.add(shiftRing);

  const handbrakeGroup = new THREE.Group();
  handbrakeGroup.position.set(-0.31, 0.52, -0.06);
  const hbGrip = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.026, 0.18), leatherMat);
  hbGrip.position.set(0, 0.02, -0.08);
  hbGrip.rotation.x = 0.22;
  handbrakeGroup.add(hbGrip);
  const hbButton = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.02), stitchAccentMat);
  hbButton.position.set(0, 0.04, -0.17);
  handbrakeGroup.add(hbButton);
  group.add(handbrakeGroup);

  // 5. Ultra-Slim Outboard A-Pillars & Raised Roof Header (panoramic unobstructed windshield!)
  const pillarGeo = new THREE.BoxGeometry(0.028, 0.96, 0.052);
  const leftPillar = new THREE.Mesh(pillarGeo, dashMat);
  leftPillar.position.set(-0.94, 1.15, -0.46);
  leftPillar.rotation.set(0.38, 0, -0.14);
  group.add(leftPillar);

  const rightPillar = new THREE.Mesh(pillarGeo, dashMat);
  rightPillar.position.set(0.94, 1.15, -0.46);
  rightPillar.rotation.set(0.38, 0, 0.14);
  group.add(rightPillar);

  const roofBar = new THREE.Mesh(new THREE.BoxGeometry(2.20, 0.068, 0.28), dashMat);
  roofBar.position.set(0, 1.565, -0.36);
  group.add(roofBar);

  const roofHeadliner = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.07, 1.88), headlinerMat);
  roofHeadliner.position.set(0, 1.60, 0.16);
  group.add(roofHeadliner);

  const interiorNeonMeshes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    const upperRail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.068, 1.48), dashMat);
    upperRail.position.set(side * 0.95, 1.545, 0.20);
    group.add(upperRail);

    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.94, 0.14), dashMat);
    bPillar.position.set(side * 0.96, 1.09, 0.30);
    group.add(bPillar);

    const doorCard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, 1.24), doorTrimMat);
    doorCard.position.set(side * 0.98, 0.58, -0.02);
    group.add(doorCard);

    const doorTopPad = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.052, 1.20), dashTopMat);
    doorTopPad.position.set(side * 0.96, 0.785, -0.04);
    group.add(doorTopPad);

    const armrest = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.06, 0.54), leatherMat);
    armrest.position.set(side * 0.92, 0.60, -0.12);
    group.add(armrest);

    const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.09), metalMat);
    doorHandle.position.set(side * 0.90, 0.68, -0.22);
    group.add(doorHandle);

    const speaker = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.018, 10), ventMat);
    speaker.rotation.z = Math.PI / 2;
    speaker.position.set(side * 0.91, 0.50, -0.34);
    group.add(speaker);

    const doorNeon = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.010, 1.06), interiorNeonMat);
    doorNeon.position.set(side * 0.90, 0.73, -0.06);
    group.add(doorNeon);
    interiorNeonMeshes.push(doorNeon);
  }

  const rearBulkhead = new THREE.Mesh(new THREE.BoxGeometry(2.04, 1.14, 0.14), dashMat);
  rearBulkhead.position.set(0, 1.06, 0.94);
  group.add(rearBulkhead);

  const dashNeon = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.010, 0.012), interiorNeonMat);
  dashNeon.position.set(0, 0.628, -0.388);
  group.add(dashNeon);
  interiorNeonMeshes.push(dashNeon);

  // 5b. Keishicho Police Interceptor Slim Flush Visor Strobe (tucked cleanly against roof header)
  const copCockpitGroup = new THREE.Group();
  const copStrobeRedMat = new THREE.MeshBasicMaterial({ color: 0x3b0a0a, toneMapped: false });
  const copStrobeBlueMat = new THREE.MeshBasicMaterial({ color: 0x0a1c3b, toneMapped: false });
  const visorBar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.024, 0.036), dashMat);
  visorBar.position.set(0.48, 1.525, -0.43);
  copCockpitGroup.add(visorBar);
  const vRed = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.040), copStrobeRedMat);
  vRed.position.set(0.39, 1.525, -0.43);
  copCockpitGroup.add(vRed);
  const vBlue = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.040), copStrobeBlueMat);
  vBlue.position.set(0.57, 1.525, -0.43);
  copCockpitGroup.add(vBlue);

  copCockpitGroup.visible = false;
  group.add(copCockpitGroup);

  // 6. Animated Dual Rain Windshield Wipers (tucked flush on cowl below windshield HUD projection)
  const wiperLeft = new THREE.Group();
  wiperLeft.position.set(-0.34, 0.682, -0.86);
  const bladeL = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.012, 0.015), leatherMat);
  bladeL.position.set(0.23, 0.016, 0);
  bladeL.rotation.z = 0.09;
  wiperLeft.add(bladeL);
  group.add(wiperLeft);

  const wiperRight = new THREE.Group();
  wiperRight.position.set(0.16, 0.682, -0.86);
  const bladeR = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.012, 0.015), leatherMat);
  bladeR.position.set(0.21, 0.016, 0);
  bladeR.rotation.z = 0.09;
  wiperRight.add(bladeR);
  group.add(wiperRight);

  // 7. THREE CRISP 60+ FPS WORKING MIRRORS SLICED FROM ONE UNIFIED REAR RENDER TARGET (1 draw call for all 3 panes!)
  const unifiedMirrorMat = new THREE.MeshBasicMaterial({ map: unifiedMirrorTex, toneMapped: false });

  const rearGroup = new THREE.Group();
  rearGroup.position.set(0, 1.445, -0.43);
  const rearStem = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.075, 0.020), dashMat);
  rearStem.position.set(0, 0.075, -0.016);
  rearGroup.add(rearStem);
  const rearBezel = new THREE.Mesh(new THREE.BoxGeometry(0.436, 0.108, 0.022), dashMat);
  rearGroup.add(rearBezel);
  const rearFrameRim = new THREE.Mesh(new THREE.BoxGeometry(0.428, 0.100, 0.024), carbonMat);
  rearGroup.add(rearFrameRim);
  const rearGlass = new THREE.Mesh(
    createMirroredSlicePlaneGeo(0.420, 0.094, UNIFIED_MIRROR_SLICES.rear),
    unifiedMirrorMat
  );
  rearGlass.position.z = 0.014;
  rearGroup.add(rearGlass);
  group.add(rearGroup);

  const leftWing = new THREE.Group();
  leftWing.position.set(-0.84, 0.85, -0.64);
  leftWing.rotation.y = 0.28;
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.032, 0.042), dashMat);
  leftArm.position.set(-0.09, -0.045, -0.02);
  leftWing.add(leftArm);
  const leftShell = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.142, 0.052), paintMat);
  leftShell.position.z = -0.018;
  leftWing.add(leftShell);
  const leftHousing = new THREE.Mesh(new THREE.BoxGeometry(0.232, 0.136, 0.034), dashMat);
  leftWing.add(leftHousing);
  const leftGlass = new THREE.Mesh(
    createMirroredSlicePlaneGeo(0.220, 0.124, UNIFIED_MIRROR_SLICES.left),
    unifiedMirrorMat
  );
  leftGlass.position.z = 0.019;
  leftWing.add(leftGlass);
  group.add(leftWing);

  const rightWing = new THREE.Group();
  rightWing.position.set(0.84, 0.85, -0.64);
  rightWing.rotation.y = -0.28;
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.032, 0.042), dashMat);
  rightArm.position.set(0.09, -0.045, -0.02);
  rightWing.add(rightArm);
  const rightShell = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.142, 0.052), paintMat);
  rightShell.position.z = -0.018;
  rightWing.add(rightShell);
  const rightHousing = new THREE.Mesh(new THREE.BoxGeometry(0.232, 0.136, 0.034), dashMat);
  rightWing.add(rightHousing);
  const rightGlass = new THREE.Mesh(
    createMirroredSlicePlaneGeo(0.220, 0.124, UNIFIED_MIRROR_SLICES.right),
    unifiedMirrorMat
  );
  rightGlass.position.z = 0.019;
  rightWing.add(rightGlass);
  group.add(rightWing);

  // Shared helper: Crisp top-down player sports car silhouette (used on both windshield HUD & left-dash radar!)
  const drawPlayerCarSilhouette = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    w: number,
    h: number,
    options: {
      bodyFill: string;
      bodyStroke: string;
      glassFill: string;
      lineWidth?: number;
      showTaillights?: boolean;
      showHeadlights?: boolean;
    }
  ) => {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const r = Math.min(w * 0.24, 7);

    ctx.save();
    ctx.translate(cx, cy);

    // Subtle wheel arches protruding slightly from fenders
    const wheelW = Math.max(2.2, w * 0.13);
    const wheelH = Math.max(5.5, h * 0.22);
    ctx.fillStyle = options.bodyStroke;
    ctx.globalAlpha = 0.75;
    ctx.fillRect(-hw - wheelW * 0.45, -hh + h * 0.14, wheelW, wheelH);
    ctx.fillRect(hw - wheelW * 0.55, -hh + h * 0.14, wheelW, wheelH);
    ctx.fillRect(-hw - wheelW * 0.45, hh - h * 0.36, wheelW, wheelH);
    ctx.fillRect(hw - wheelW * 0.55, hh - h * 0.36, wheelW, wheelH);
    ctx.globalAlpha = 1;

    // Tapered sports-coupe body outline (front at -hh, rear at +hh)
    ctx.beginPath();
    ctx.moveTo(-hw + r, -hh);
    ctx.lineTo(hw - r, -hh);
    ctx.quadraticCurveTo(hw, -hh, hw, -hh + r);
    ctx.lineTo(hw, hh - r * 0.7);
    ctx.quadraticCurveTo(hw, hh, hw - r * 0.7, hh);
    ctx.lineTo(-hw + r * 0.7, hh);
    ctx.quadraticCurveTo(-hw, hh, -hw, hh - r * 0.7);
    ctx.lineTo(-hw, -hh + r);
    ctx.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    ctx.closePath();

    ctx.fillStyle = options.bodyFill;
    ctx.fill();
    ctx.strokeStyle = options.bodyStroke;
    ctx.lineWidth = options.lineWidth ?? 2;
    ctx.stroke();

    // Windshield & rear glass cabin silhouette
    ctx.fillStyle = options.glassFill;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.70, -hh * 0.28);
    ctx.lineTo(hw * 0.70, -hh * 0.28);
    ctx.lineTo(hw * 0.56, -hh * 0.02);
    ctx.lineTo(-hw * 0.56, -hh * 0.02);
    ctx.closePath();
    ctx.fill();

    // Rear window & deck
    ctx.beginPath();
    ctx.moveTo(-hw * 0.56, hh * 0.22);
    ctx.lineTo(hw * 0.56, hh * 0.22);
    ctx.lineTo(hw * 0.66, hh * 0.54);
    ctx.lineTo(-hw * 0.66, hh * 0.54);
    ctx.closePath();
    ctx.fill();

    // Hood crease & rear spoiler bar
    ctx.strokeStyle = options.bodyStroke;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.42, -hh * 0.80);
    ctx.lineTo(-hw * 0.52, -hh * 0.36);
    ctx.moveTo(hw * 0.42, -hh * 0.80);
    ctx.lineTo(hw * 0.52, -hh * 0.36);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Rear wing bar
    ctx.fillStyle = options.bodyStroke;
    ctx.fillRect(-hw * 0.86, hh - 4.2, w * 0.86, 2.2);

    if (options.showHeadlights) {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(-hw + 2.5, -hh + 1, w * 0.24, 2.6);
      ctx.fillRect(hw - 2.5 - w * 0.24, -hh + 1, w * 0.24, 2.6);
    }
    if (options.showTaillights) {
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(-hw + 2.5, hh - 2.6, w * 0.26, 2.4);
      ctx.fillRect(hw - 2.5 - w * 0.26, hh - 2.6, w * 0.26, 2.4);
    }

    ctx.restore();
  };

  // Live Working Analog + Digital Motorsport Gauge Cluster Renderer (512x168 crisp sole 1st-person dash!)
  const updateDashboard = (params: {
    speedKmh: number;
    rpm: number;
    gear: number;
    nos: number;
    maxNos: number;
    isBoosting: boolean;
    hazardsOn: boolean;
    highBeamsOn: boolean;
    hazardBlink: boolean;
    flowTier: FlowTier;
    turboBoostPsi?: number;
    engineTemp?: number;
    nosOverheated?: boolean;
    isDrafting?: boolean;
    empDisabledTimer?: number;
  }) => {
    const ctx = dashCtx;
    const W = dashCanvas.width;
    const H = dashCanvas.height;
    const prof = activeProfile;
    const boostPsi = params.turboBoostPsi ?? 0;
    const tempC = params.engineTemp ?? 84;
    const overheated = Boolean(params.nosOverheated);
    const empJammed = (params.empDisabledTimer ?? 0) > 0;

    // Background & outer bezel
    ctx.fillStyle = '#04070f';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = empJammed
      ? '#38bdf8'
      : overheated
        ? '#ef4444'
        : params.flowTier >= 3
          ? '#22d3ee'
          : '#1e293b';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, W - 4, H - 4);

    // Top Shift Light LED Strip (12 sequential LEDs)
    const rpmFrac = Math.max(0, Math.min(1, params.rpm / 9.2));
    const litLeds = Math.round(rpmFrac * 12);
    for (let i = 0; i < 12; i++) {
      const lx = 140 + i * 20;
      const lit = i < litLeds;
      ctx.fillStyle = lit
        ? i >= 9
          ? '#ef4444'
          : i >= 6
            ? '#facc15'
            : prof.dialAccentHex
        : '#141e30';
      ctx.fillRect(lx, 9, 14, 8);
    }

    // 1. LEFT ANALOG DIAL: Working RPM Tachometer (0..9 x1000)
    const tachCx = 74;
    const tachCy = 90;
    const tachR = 58;
    ctx.fillStyle = prof.dialFaceHex;
    ctx.beginPath();
    ctx.arc(tachCx, tachCy, tachR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.stroke();

    const startAng = Math.PI * 0.78;
    const sweepAng = Math.PI * 1.44;
    const redlineFrac = Math.min(0.95, prof.redlineRpm / 9.0);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(tachCx, tachCy, tachR - 8, startAng + sweepAng * redlineFrac, startAng + sweepAng);
    ctx.stroke();

    for (let r = 0; r <= 9; r++) {
      const a = startAng + (r / 9) * sweepAng;
      const isRed = r >= Math.floor(prof.redlineRpm);
      ctx.strokeStyle = isRed ? '#ef4444' : prof.dialTextHex;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(tachCx + Math.cos(a) * (tachR - 13), tachCy + Math.sin(a) * (tachR - 13));
      ctx.lineTo(tachCx + Math.cos(a) * (tachR - 4), tachCy + Math.sin(a) * (tachR - 4));
      ctx.stroke();

      if (r % 2 === 0 || r === 9) {
        ctx.fillStyle = isRed ? '#fca5a5' : prof.dialTextHex;
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(
          String(r),
          tachCx + Math.cos(a) * (tachR - 22),
          tachCy + Math.sin(a) * (tachR - 22) + 4
        );
      }
    }

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('RPM x1000', tachCx, tachCy + 26);
    const rpmAng = startAng + Math.min(1, params.rpm / 9.0) * sweepAng;
    ctx.strokeStyle = prof.needleHex;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(tachCx - Math.cos(rpmAng) * 8, tachCy - Math.sin(rpmAng) * 8);
    ctx.lineTo(tachCx + Math.cos(rpmAng) * (tachR - 10), tachCy + Math.sin(rpmAng) * (tachR - 10));
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(tachCx, tachCy, 6, 0, Math.PI * 2);
    ctx.fill();

    // 2. CENTER DIGITAL SPEEDO + GEAR + CAR CLUSTER SIGNATURE + STATUS
    ctx.fillStyle = '#09101d';
    ctx.fillRect(144, 24, 158, 132);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.strokeRect(144, 24, 158, 132);

    ctx.fillStyle = prof.dialAccentHex;
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(prof.clusterLabel, 223, 40);

    // Extra-large, ultra-crisp MPH readout (primary speedometer in 1st-person!)
    ctx.fillStyle = params.isBoosting
      ? params.flowTier >= 3
        ? '#22d3ee'
        : '#fb923c'
      : '#f8fafc';
    ctx.font = 'bold 50px monospace';
    ctx.fillText(String(kmhToMph(params.speedKmh)).padStart(3, '0'), 223, 90);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('MPH', 223, 106);

    // Gear badge + Status indicator inside center pod
    ctx.fillStyle = '#111b2e';
    ctx.fillRect(152, 114, 40, 34);
    ctx.strokeStyle = prof.dialAccentHex;
    ctx.lineWidth = 2;
    ctx.strokeRect(152, 114, 40, 34);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(String(params.gear), 172, 140);

    ctx.textAlign = 'left';
    if (empJammed) {
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 13px monospace';
      ctx.fillText('EMP JAM!', 200, 129);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('NOS OFF', 200, 144);
    } else if (overheated) {
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 13px monospace';
      ctx.fillText('OVERHEAT', 200, 129);
      ctx.fillStyle = '#fca5a5';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('NOS LOCK', 200, 144);
    } else if (params.isDrafting) {
      ctx.fillStyle = '#22d3ee';
      ctx.font = 'bold 13px monospace';
      ctx.fillText('DRAFT +', 200, 129);
      ctx.fillStyle = '#a5f3fc';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('SLIPSTRM', 200, 144);
    } else {
      ctx.fillStyle = params.flowTier > 0 ? '#c084fc' : '#cbd5e1';
      ctx.font = 'bold 12px monospace';
      ctx.fillText(
        params.flowTier > 0 ? FLOW_TIER_LABELS[params.flowTier].slice(0, 9) : 'CRUISE',
        200,
        129
      );
      ctx.fillStyle = params.highBeamsOn ? '#38bdf8' : '#64748b';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(params.highBeamsOn ? 'HI-BEAM' : 'LO-BEAM', 200, 144);
    }

    // 3. CENTER-RIGHT ANALOG DIAL: Working TURBO BOOST PSI Gauge (-6..+26 PSI)
    const boostCx = 360;
    const boostCy = 68;
    const boostR = 39;
    ctx.fillStyle = prof.dialFaceHex;
    ctx.beginPath();
    ctx.arc(boostCx, boostCy, boostR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.strokeStyle = boostPsi > 16 ? '#fb923c' : '#38bdf8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(boostCx, boostCy, boostR - 6, startAng + sweepAng * 0.3, startAng + sweepAng);
    ctx.stroke();

    const boostNorm = Math.max(0, Math.min(1, (boostPsi + 6) / 32));
    const boostAng = startAng + boostNorm * sweepAng;
    ctx.strokeStyle = boostPsi > 16 ? '#f97316' : '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(boostCx, boostCy);
    ctx.lineTo(boostCx + Math.cos(boostAng) * (boostR - 8), boostCy + Math.sin(boostAng) * (boostR - 8));
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(boostCx, boostCy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${boostPsi >= 0 ? '+' : ''}${Math.round(boostPsi)} PSI`, boostCx, boostCy + 25);

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('TURBO', boostCx, 126);
    ctx.fillStyle = params.isBoosting ? '#fb923c' : '#475569';
    ctx.fillText(params.isBoosting ? 'ACTIVE' : 'READY', boostCx, 144);

    // 4. RIGHT TELEMETRY BARS: ENGINE TEMP (°C) + PROMINENT NOS CHARGE BAR
    const barX = 412;
    const barW = 86;
    ctx.textAlign = 'left';
    ctx.fillStyle = overheated ? '#ef4444' : tempC > 105 ? '#f59e0b' : '#cbd5e1';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(`TMP ${Math.round(tempC)}C`, barX, 44);
    ctx.fillStyle = '#141e30';
    ctx.fillRect(barX, 51, barW, 15);
    const tempFrac = Math.max(0, Math.min(1, (tempC - 75) / 50));
    ctx.fillStyle = overheated ? '#ef4444' : tempC > 105 ? '#f59e0b' : '#34d399';
    ctx.fillRect(barX, 51, Math.round(tempFrac * barW), 15);

    // Prominent NOS Charge bar + numeric %
    const fillFrac = Math.max(0, Math.min(1, params.nos / Math.max(100, params.maxNos)));
    ctx.fillStyle = overheated || empJammed ? '#ef4444' : params.nos > 100 ? '#22d3ee' : '#38bdf8';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(
      overheated ? 'NOS LOCK' : empJammed ? 'EMP OFF' : `NOS ${Math.round(params.nos)}%`,
      barX,
      98
    );
    ctx.fillStyle = '#141e30';
    ctx.fillRect(barX, 105, barW, 20);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(barX, 105, barW, 20);
    ctx.fillStyle =
      overheated || empJammed
        ? '#7f1d1d'
        : params.nos > 100
          ? '#22d3ee'
          : params.isBoosting
            ? '#f97316'
            : '#38bdf8';
    ctx.fillRect(barX + 1, 106, Math.max(0, Math.round(fillFrac * (barW - 2))), 18);

    // Subtle divider ticks on NOS bar
    ctx.fillStyle = '#04070f';
    for (let k = 1; k < 4; k++) {
      ctx.fillRect(barX + Math.round((barW * k) / 4), 106, 1.5, 18);
    }

    dashTexture.needsUpdate = true;
  };

  // 2. Compact 3D Left-Dash NORMAL PROXIMITY RADAR Renderer (general surrounding highway & vehicle awareness)
  const updateDashRadar = (params: CockpitRadarUpdateParams) => {
    const ctx = radarCtx;
    const W = radarCanvas.width;
    const H = radarCanvas.height;
    const {
      player,
      npcs,
      remoteRacers,
      selfId,
      viewerRole,
      mapId = 'shuto_c1',
      oncomingTraffic = false,
      roadSplitsEnabled,
      constructionZonesEnabled,
      elapsedSec,
    } = params;

    const hazardOpts: RoadHazardOptions = { roadSplitsEnabled, constructionZonesEnabled };
    const cx = W * 0.5;
    // Balanced center so driver sees ~64m ahead AND ~50m behind with player car comfortably framed
    const cy = H * 0.54;
    const pxPerMeterX = 7.2;
    const pxPerMeterZ = 2.65;

    ctx.fillStyle = '#040812';
    ctx.fillRect(0, 0, W, H);

    // Subtle radial radar vignette & range rings
    const bgGrad = ctx.createRadialGradient(cx, cy, 14, cx, cy, W * 0.62);
    bgGrad.addColorStop(0, '#0a1628');
    bgGrad.addColorStop(1, '#040812');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Draw highway road surface relative to player
    const bounds = getRoadBoundsAtZ(player.z, mapId, hazardOpts);
    const roadLeftPx = cx + (bounds.leftEdgeX - player.x) * pxPerMeterX;
    const roadRightPx = cx + (bounds.rightEdgeX - player.x) * pxPerMeterX;
    ctx.fillStyle = 'rgba(30, 41, 59, 0.52)';
    ctx.fillRect(roadLeftPx, 0, Math.max(4, roadRightPx - roadLeftPx), H);

    if (oncomingTraffic) {
      const oncLeftPx = cx + (ONCOMING_OUTER_WALL_X - player.x) * pxPerMeterX;
      const oncRightPx = cx + (-10.8 - player.x) * pxPerMeterX;
      ctx.fillStyle = 'rgba(127, 29, 29, 0.25)';
      ctx.fillRect(oncLeftPx, 0, Math.max(4, oncRightPx - oncLeftPx), H);

      const medPx = cx + (ONCOMING_MEDIAN_CENTER_X - player.x) * pxPerMeterX;
      ctx.fillStyle = 'rgba(251, 191, 36, 0.5)';
      ctx.fillRect(medPx - 2, 0, 4, H);

      // Oncoming outer guardrail
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(oncLeftPx, 0);
      ctx.lineTo(oncLeftPx, H);
      ctx.stroke();
    }

    // Highway outer guardrails
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.68)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(roadLeftPx, 0);
    ctx.lineTo(roadLeftPx, H);
    ctx.moveTo(roadRightPx, 0);
    ctx.lineTo(roadRightPx, H);
    ctx.stroke();

    // Dashed scrolling lane dividers
    const dashOffset = ((player.z * pxPerMeterZ) % 24 + 24) % 24;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([10, 14]);
    ctx.lineDashOffset = -dashOffset;
    const laneW = HIGHWAY_CONFIG.LANE_WIDTH;
    for (let l = 1; l <= 4; l++) {
      const divX = -9.0 + l * laneW;
      if (divX <= bounds.leftEdgeX + 0.5 || divX >= bounds.rightEdgeX - 0.5) continue;
      const xPx = cx + (divX - player.x) * pxPerMeterX;
      ctx.beginPath();
      ctx.moveTo(xPx, 0);
      ctx.lineTo(xPx, H);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Road hazards (construction closures & JCT fork dividers) along visible Z window
    for (let dz = -40; dz <= 65; dz += 10) {
      const h = getRoadHazardAtZ(player.z + dz, mapId, hazardOpts);
      const yPx = cy - dz * pxPerMeterZ;
      if (h.construction?.active) {
        const x1 = cx + (h.construction.blockedMinX - player.x) * pxPerMeterX;
        const x2 = cx + (h.construction.blockedMaxX - player.x) * pxPerMeterX;
        ctx.fillStyle = 'rgba(245, 158, 11, 0.32)';
        ctx.fillRect(x1, yPx - 14, Math.max(4, x2 - x1), 28);
      }
      if (h.fork?.active && h.fork.dividerRightX > 0.35) {
        const x1 = cx + (h.fork.dividerLeftX - player.x) * pxPerMeterX;
        const x2 = cx + (h.fork.dividerRightX - player.x) * pxPerMeterX;
        ctx.fillStyle = 'rgba(250, 204, 21, 0.52)';
        ctx.fillRect(x1, yPx - 14, Math.max(3, x2 - x1), 28);
      }
    }

    // Concentric range rings (20m and 42m)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 1.2;
    for (const rPx of [56, 112]) {
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw surrounding NPC traffic as scaled top-down car blips
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      const dz = npc.z - player.z;
      if (dz < -50 || dz > 74) continue;
      const dx = npc.x - player.x;
      if (Math.abs(dx) > 22) continue;

      const xPx = cx + dx * pxPerMeterX;
      const yPx = cy - dz * pxPerMeterZ;
      const dims = NPC_DIMENSIONS[npc.type] ?? { width: 1.9, length: 4.4 };
      const bw = Math.max(7, dims.width * pxPerMeterX * 0.72);
      const bh = Math.max(10, dims.length * pxPerMeterZ * 0.85);

      ctx.fillStyle = npc.isOncoming
        ? '#f97316'
        : npc.isRoadblock
          ? '#ef4444'
          : '#94a3b8';
      ctx.fillRect(xPx - bw * 0.5, yPx - bh * 0.5, bw, bh);
      // Tiny brake/tail light bar for readability
      ctx.fillStyle = npc.isOncoming ? '#fef08a' : '#f43f5e';
      ctx.fillRect(xPx - bw * 0.42, npc.isOncoming ? yPx + bh * 0.32 : yPx + bh * 0.34, bw * 0.84, 2);
    }

    // Draw remote rivals & police units
    const strobeRed = Math.floor(elapsedSec * 7) % 2 === 0;
    for (let i = 0; i < remoteRacers.length; i++) {
      const r = remoteRacers[i];
      if (r.id === selfId || r.bustedOut || r.inLobby) continue;
      if (viewerRole === 'cop' && r.role !== 'cop' && r.jammerActive) continue;
      const dz = r.z - player.z;
      if (dz < -52 || dz > 76) continue;
      const dx = r.x - player.x;
      if (Math.abs(dx) > 22) continue;

      const xPx = cx + dx * pxPerMeterX;
      const yPx = cy - dz * pxPerMeterZ;
      const bw = 11;
      const bh = 16;

      if (r.role === 'cop') {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(xPx - bw * 0.5, yPx - bh * 0.5, bw, bh);
        ctx.fillStyle = strobeRed ? '#ef4444' : '#3b82f6';
        ctx.fillRect(xPx - bw * 0.5, yPx - 2.5, bw * 0.5, 4);
        ctx.fillStyle = strobeRed ? '#3b82f6' : '#ef4444';
        ctx.fillRect(xPx, yPx - 2.5, bw * 0.5, 4);
      } else {
        ctx.fillStyle = r.tagColor || '#38bdf8';
        ctx.fillRect(xPx - bw * 0.5, yPx - bh * 0.5, bw, bh);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.strokeRect(xPx - bw * 0.5, yPx - bh * 0.5, bw, bh);
      }
    }

    // Draw player's own top-down CAR SILHOUETTE (NOT an arrow!)
    drawPlayerCarSilhouette(ctx, cx, cy, 15, 28, {
      bodyFill: 'rgba(56, 189, 248, 0.36)',
      bodyStroke: '#e0f2fe',
      glassFill: 'rgba(15, 23, 42, 0.85)',
      lineWidth: 1.8,
      showHeadlights: true,
      showTaillights: true,
    });

    // Clean top scope header & subtle bezel frame
    ctx.fillStyle = 'rgba(4, 8, 18, 0.78)';
    ctx.fillRect(0, 0, W, 24);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('RADAR', 12, 16);
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText(oncomingTraffic ? 'ONC ON' : '360 PROX', W - 12, 16);

    ctx.strokeStyle = '#1e3a5f';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, W - 4, H - 4);

    radarTexture.needsUpdate = true;
  };

  // 3. Transparent Lower-Windshield BLIND-SPOT HEADS-UP DISPLAY Renderer
  // Pure transparent glass projection (zero dark background card!), car silhouette shifted forward to show more behind,
  // with swept-turn rear-corner & front-corner clip warnings!
  const updateWindshieldHud = (assessment: BlindSpotAssessment, elapsedSec: number) => {
    const ctx = hudCtx;
    const W = hudCanvas.width;
    const H = hudCanvas.height;
    ctx.clearRect(0, 0, W, H);

    const cx = W * 0.5;
    // Shifted forward (~36% from top) so ~64% of the windshield HUD displays the rear quarters & behind your car!
    const carCy = H * 0.36;
    const carW = 48;
    const carH = 92;
    const pxPerMeterX = 21.5;
    const pxPerMeterZ = 6.2;

    const pulse = 0.55 + 0.45 * Math.sin(elapsedSec * 14);
    const anyDanger = assessment.left.status === 'danger' || assessment.right.status === 'danger';

    // Zero-shadowBlur optical pass (avoids slow per-frame CPU Gaussian blur while keeping crisp contrast!)
    ctx.save();

    // Subtle optical lane separator rails flanking our lane (faint translucent glass etch)
    const laneHalfPx = (HIGHWAY_CONFIG.LANE_WIDTH * 0.5) * pxPerMeterX;
    ctx.save();
    ctx.strokeStyle = anyDanger ? 'rgba(226, 232, 240, 0.36)' : 'rgba(226, 232, 240, 0.22)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([8, 8]);
    for (const s of [-1, 1] as const) {
      const lx = cx + s * laneHalfPx;
      ctx.beginPath();
      ctx.moveTo(lx, 16);
      ctx.lineTo(lx, H - 14);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // Draw translucent nearby adjacent/rear vehicles so driver visually sees what would clip their rear/front corner!
    for (let i = 0; i < assessment.nearbyVehicles.length; i++) {
      const v = assessment.nearbyVehicles[i];
      // Show adjacent-lane cars & rear-quarter cars cleanly within the HUD window
      if (Math.abs(v.dx) < 1.15 && v.dz > 0) continue; // skip cars directly ahead in our own lane (already visible through windshield!)
      const vx = cx + v.dx * pxPerMeterX;
      const vy = carCy - v.dz * pxPerMeterZ;
      const vw = Math.max(24, v.halfW * 2 * pxPerMeterX * 0.84);
      const vh = Math.max(34, v.halfL * 2 * pxPerMeterZ * 0.94);

      if (vx + vw * 0.5 < 16 || vx - vw * 0.5 > W - 16 || vy + vh * 0.5 < 8 || vy - vh * 0.5 > H - 6) {
        continue;
      }

      if (v.isThreat) {
        // Active collision-course vehicle glows crisp optical crimson with danger halo!
        ctx.save();
        ctx.fillStyle = `rgba(244, 63, 94, ${0.38 + pulse * 0.26})`;
        ctx.strokeStyle = `rgba(255, 130, 152, ${0.88 + pulse * 0.12})`;
        ctx.lineWidth = 3.0;
        ctx.fillRect(vx - vw * 0.5, vy - vh * 0.5, vw, vh);
        ctx.strokeRect(vx - vw * 0.5, vy - vh * 0.5, vw, vh);

        // Front bumper highlight bar on approaching/rear-quarter threat car
        ctx.fillStyle = '#fff1f2';
        ctx.fillRect(vx - vw * 0.42, vy - vh * 0.5, vw * 0.84, 3.5);
        ctx.restore();
      } else {
        // Non-threatening nearby car renders as a quiet translucent ghost outline
        ctx.save();
        ctx.fillStyle = v.isOncoming
          ? 'rgba(251, 146, 60, 0.20)'
          : 'rgba(148, 163, 184, 0.18)';
        ctx.strokeStyle = v.isOncoming
          ? 'rgba(251, 146, 60, 0.56)'
          : 'rgba(226, 232, 240, 0.46)';
        ctx.lineWidth = 1.8;
        ctx.fillRect(vx - vw * 0.5, vy - vh * 0.5, vw, vh);
        ctx.strokeRect(vx - vw * 0.5, vy - vh * 0.5, vw, vh);
        ctx.restore();
      }
    }

    // Draw player's translucent optical CAR SILHOUETTE (front upper, long rear visibility below!)
    drawPlayerCarSilhouette(ctx, cx, carCy, carW, carH, {
      bodyFill: 'rgba(226, 232, 240, 0.20)',
      bodyStroke: anyDanger ? 'rgba(255, 255, 255, 0.96)' : 'rgba(241, 245, 249, 0.84)',
      glassFill: 'rgba(56, 189, 248, 0.28)',
      lineWidth: 2.8,
      showHeadlights: true,
      showTaillights: true,
    });

    // Helper: Highlight exact endangered corner (rear corner, front corner, or full side) directly on player car silhouette!
    const drawCornerClipGlow = (side: -1 | 1, corner: ImpactCornerZone) => {
      if (corner === 'none') return;
      const hx = cx + side * (carW * 0.5 + 3);
      let hy = carCy;
      let rOuter = 26;
      if (corner === 'rear') {
        hy = carCy + carH * 0.45;
        rOuter = 30;
      } else if (corner === 'front') {
        hy = carCy - carH * 0.44;
        rOuter = 28;
      } else {
        hy = carCy + 4;
        rOuter = 32;
      }

      ctx.save();
      ctx.shadowBlur = 0;
      const grad = ctx.createRadialGradient(hx, hy, 2, hx, hy, rOuter);
      grad.addColorStop(0, `rgba(255, 70, 95, ${0.88 * pulse + 0.12})`);
      grad.addColorStop(0.55, `rgba(244, 63, 94, ${0.46 * pulse})`);
      grad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(hx, hy, rOuter, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Sharp corner clip bracket right on the affected bumper/flank
      ctx.strokeStyle = '#fff1f2';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      if (corner === 'rear') {
        const bx = cx + side * (carW * 0.5 + 7);
        const by = carCy + carH * 0.5 + 5;
        ctx.moveTo(bx, by - 20);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx - side * 18, by);
      } else if (corner === 'front') {
        const bx = cx + side * (carW * 0.5 + 7);
        const by = carCy - carH * 0.5 - 5;
        ctx.moveTo(bx, by + 20);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx - side * 18, by);
      } else {
        const bx = cx + side * (carW * 0.5 + 8);
        ctx.moveTo(bx, carCy - 24);
        ctx.lineTo(bx, carCy + 28);
      }
      ctx.stroke();
    };

    // Draw Left & Right Optical Turn-Safety Arcs (clean pure-visual HUD — zero text clutter!)
    const drawSideIndicator = (side: -1 | 1, lane: BlindSpotAssessment['left']) => {
      const arcCx = cx;
      const arcCy = carCy + 14;
      const arcR = 114;
      const startA = side === -1 ? Math.PI * 0.72 : -Math.PI * 0.28;
      const endA = side === -1 ? Math.PI * 1.28 : Math.PI * 0.28;

      if (lane.status === 'danger') {
        // Bold crimson danger arc with dark optical contrast backing + corner highlight
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(2, 6, 16, 0.72)';
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.arc(arcCx, arcCy, arcR, startA, endA);
        ctx.stroke();

        ctx.strokeStyle = `rgba(251, 68, 98, ${0.90 + pulse * 0.10})`;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(arcCx, arcCy, arcR, startA, endA);
        ctx.stroke();

        // Outer secondary optical alert wave
        ctx.strokeStyle = `rgba(255, 160, 178, ${0.42 + pulse * 0.38})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(arcCx, arcCy, arcR + 12, startA + 0.08, endA - 0.08);
        ctx.stroke();
        ctx.restore();

        drawCornerClipGlow(side, lane.impactCorner);
      } else if (lane.status === 'wall') {
        ctx.save();
        ctx.lineWidth = 8.5;
        ctx.strokeStyle = 'rgba(2, 6, 16, 0.65)';
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.arc(arcCx, arcCy, arcR, startA, endA);
        ctx.stroke();

        ctx.strokeStyle =
          lane.reason === 'barrier'
            ? 'rgba(203, 213, 225, 0.78)'
            : 'rgba(251, 191, 36, 0.90)';
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.arc(arcCx, arcCy, arcR, startA, endA);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else {
        // SAFE TO TURN RIGHT NOW: Clean translucent optical emerald arc
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(2, 6, 16, 0.62)';
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(arcCx, arcCy, arcR, startA, endA);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(52, 211, 153, 0.84)';
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.arc(arcCx, arcCy, arcR, startA, endA);
        ctx.stroke();
        ctx.restore();
      }
    };

    drawSideIndicator(-1, assessment.left);
    drawSideIndicator(1, assessment.right);
    ctx.restore();

    windshieldHudTexture.needsUpdate = true;
  };

  const applyCarTheme = (model: PlayerCarModel, paintHex?: string, role?: PlayerRole) => {
    const p = PLAYER_CAR_PRESETS[model] ?? PLAYER_CAR_PRESETS.jdm_sport_99;
    activeProfile = CAR_INTERIOR_PROFILES[model] ?? CAR_INTERIOR_PROFILES.jdm_sport_99;
    paintMat.color.set(role === 'cop' ? '#f8fafc' : paintHex || p.bodyHex);
    dashMat.color.setHex(activeProfile.dashBaseHex);
    carbonMat.color.setHex(activeProfile.dashTrimHex);
    doorTrimMat.color.setHex(activeProfile.doorTrimHex);
    headlinerMat.color.setHex(activeProfile.headlinerHex);
    stitchAccentMat.color.setHex(activeProfile.stitchHex);
    wheelMarkerMat.color.setHex(activeProfile.wheelMarkerHex);
    metalMat.color.setHex(activeProfile.wheelSpokeHex);
  };

  updateDashboard({
    speedKmh: 182,
    rpm: 6.2,
    gear: 4,
    nos: 55,
    maxNos: 100,
    isBoosting: false,
    hazardsOn: false,
    highBeamsOn: false,
    hazardBlink: false,
    flowTier: 0,
    turboBoostPsi: 12,
    engineTemp: 88,
    nosOverheated: false,
    isDrafting: false,
    empDisabledTimer: 0,
  });

  // Prime windshield HUD with clean safe state before first live frame
  updateWindshieldHud(
    {
      left: {
        status: 'safe',
        reason: 'clear',
        impactCorner: 'none',
        timeToImpactSec: null,
        nearestGapMeters: null,
        threatIds: [],
        targetLaneX: -3.6,
      },
      right: {
        status: 'safe',
        reason: 'clear',
        impactCorner: 'none',
        timeToImpactSec: null,
        nearestGapMeters: null,
        threatIds: [],
        targetLaneX: 3.6,
      },
      threatIds: new Set(),
      nearbyVehicles: [],
    },
    0
  );

  // Zero-visual-loss draw-call merge for static cockpit interior panels/trim/pillars/bezels
  mergeStaticGroupMeshes(group, {
    skipObjects: new Set<THREE.Object3D>([
      steeringWheel,
      wiperLeft,
      wiperRight,
      handbrakeGroup,
      copCockpitGroup,
      windshieldHudMesh,
      ...interiorNeonMeshes,
    ]),
  });

  return {
    group,
    steeringWheel,
    wiperLeft,
    wiperRight,
    unifiedMirrorMat,
    hazardBtnMat,
    dashCanvas,
    dashCtx,
    dashTexture,
    radarTexture,
    windshieldHudTexture,
    paintMat,
    updateDashboard,
    updateDashRadar,
    updateWindshieldHud,
    setWindshieldHudVisible: (visible: boolean) => {
      windshieldHudMesh.visible = visible;
    },
    setCarColor: applyCarTheme,
    setInteriorNeon: (enabled: boolean, hex: string) => {
      interiorNeonMat.color.set(hex || '#38bdf8');
      for (const m of interiorNeonMeshes) {
        m.visible = enabled;
      }
    },
    setCopMode: (isCop: boolean, sirenActive: boolean, blink: boolean) => {
      copCockpitGroup.visible = isCop;
      if (isCop) {
        copStrobeRedMat.color.setHex(sirenActive && blink ? 0xff1e27 : 0x3b0a0a);
        copStrobeBlueMat.color.setHex(sirenActive && !blink ? 0x2563eb : 0x0a1c3b);
      }
    },
    setHandbrake: (active: boolean) => {
      handbrakeGroup.rotation.x = active ? 0.55 : 0;
    },
    dispose: () => {
      carbonTex.dispose();
      dashTexture.dispose();
      radarTexture.dispose();
      windshieldHudTexture.dispose();
      windshieldHudMat.dispose();
      unifiedMirrorMat.dispose();
    },
  };
}
