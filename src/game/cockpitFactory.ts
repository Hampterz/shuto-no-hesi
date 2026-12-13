import * as THREE from 'three';
import { getRoadBoundsAtZ, getRoadHazardAtZ } from './roadLayout';
import {
  FLOW_TIER_LABELS,
  FlowTier,
  HIGHWAY_CONFIG,
  MapId,
  NpcVehicle,
  PLAYER_CAR_PRESETS,
  PlayerCarModel,
  PlayerPhysicsState,
  PlayerRole,
  RemoteRacerState,
  kmhToMph,
  laneToX,
  roadCurveOffset,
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

export interface CockpitRig {
  group: THREE.Group;
  steeringWheel: THREE.Group;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
  rearMirrorMat: THREE.MeshBasicMaterial;
  leftMirrorMat: THREE.MeshBasicMaterial;
  rightMirrorMat: THREE.MeshBasicMaterial;
  hazardBtnMat: THREE.MeshBasicMaterial;
  dashCanvas: HTMLCanvasElement;
  dashCtx: CanvasRenderingContext2D;
  dashTexture: THREE.CanvasTexture;
  gpsCanvas: HTMLCanvasElement;
  gpsCtx: CanvasRenderingContext2D;
  gpsTexture: THREE.CanvasTexture;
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
  updateGpsMap: (params: {
    player: PlayerPhysicsState;
    npcs: NpcVehicle[];
    remoteRacers: RemoteRacerState[];
    selfId: string;
    zoneLabel: string;
    mapId?: MapId;
    oncomingTraffic?: boolean;
    roadSplitsEnabled?: boolean;
    constructionZonesEnabled?: boolean;
  }) => void;
  setCarColor: (model: PlayerCarModel, paintHex?: string, role?: PlayerRole) => void;
  setInteriorNeon: (enabled: boolean, hex: string) => void;
  setCopMode: (isCop: boolean, sirenActive: boolean, blink: boolean) => void;
  setHandbrake: (active: boolean) => void;
  dispose: () => void;
}

function createMirroredPlaneGeo(w: number, h: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, 1 - uv.getX(i));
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

function createAuxGaugeTexture(accentHex: string, label: string, needleAngleRad: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#060a12';
  ctx.fillRect(0, 0, 64, 64);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(32, 32, 27, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(32, 32, 22, Math.PI * 0.78, Math.PI * 2.22);
  ctx.stroke();

  for (let i = 0; i <= 6; i++) {
    const a = (0.78 + (i / 6) * 1.44) * Math.PI;
    ctx.strokeStyle = i >= 5 ? '#ef4444' : '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(32 + Math.cos(a) * 17, 32 + Math.sin(a) * 17);
    ctx.lineTo(32 + Math.cos(a) * 22, 32 + Math.sin(a) * 22);
    ctx.stroke();
  }

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 9px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, 32, 52);

  ctx.strokeStyle = '#fb923c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(32, 32);
  ctx.lineTo(32 + Math.cos(needleAngleRad) * 18, 32 + Math.sin(needleAngleRad) * 18);
  ctx.stroke();

  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(32, 32, 4, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildPixelDriverHand(side: -1 | 1, cuffMat: THREE.MeshBasicMaterial): THREE.Group {
  const hand = new THREE.Group();
  const gloveDarkMat = new THREE.MeshStandardMaterial({ color: 0x161c28, roughness: 0.88, metalness: 0.08 });
  const glovePadMat = new THREE.MeshStandardMaterial({ color: 0x2a354b, roughness: 0.78, metalness: 0.14 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.92, metalness: 0.05 });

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
 * reworked high-clarity in-dash GPS showing JCT forks, roadwork closures, traffic & cops,
 * slim A-pillars for clear outward sightlines, and 3 real-time working mirrors!
 */
export function buildJdmCockpit(
  initialModel: PlayerCarModel,
  rearMirrorTex: THREE.Texture,
  leftMirrorTex: THREE.Texture,
  rightMirrorTex: THREE.Texture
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

  // 1. Exterior Sculpted Hood + Fender Shoulders + Hood Vent
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.085, 1.88), paintMat);
  hood.position.set(0, 0.72, -1.74);
  hood.rotation.x = -0.036;
  group.add(hood);

  for (const fx of [-0.74, 0.74]) {
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.062, 1.72), paintMat);
    ridge.position.set(fx, 0.76, -1.68);
    ridge.rotation.x = -0.036;
    group.add(ridge);
  }
  const nacaVent = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.038, 0.28), dashMat);
  nacaVent.position.set(0, 0.77, -1.52);
  group.add(nacaVent);

  // 2. Sculpted Multi-Tier Dashboard with Car-Matched Trim & Contrast Stitching
  const dashBase = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.34, 0.62), dashMat);
  dashBase.position.set(0, 0.58, -0.66);
  group.add(dashBase);

  const dashUpper = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.072, 0.56), dashTopMat);
  dashUpper.position.set(0, 0.762, -0.68);
  group.add(dashUpper);

  // Car-matched trim fascia strip & contrast stitching
  const fasciaStrip = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.045, 0.025), carbonMat);
  fasciaStrip.position.set(0, 0.715, -0.39);
  group.add(fasciaStrip);

  const stitchLine = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.009, 0.014), stitchAccentMat);
  stitchLine.position.set(0, 0.785, -0.41);
  group.add(stitchLine);

  // Recessed AC Air Vents
  for (const vx of [0.48, 0.64]) {
    const ventFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.072, 0.04), carbonMat);
    ventFrame.position.set(vx, 0.715, -0.41);
    group.add(ventFrame);
    const ventHole = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.052, 0.045), ventMat);
    ventHole.position.set(vx, 0.715, -0.405);
    group.add(ventHole);
    for (const ly of [-0.014, 0.014]) {
      const louver = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.008, 0.05), metalMat);
      louver.position.set(vx, 0.715 + ly, -0.402);
      group.add(louver);
    }
  }

  // Right-side Triple Motorsport Auxiliary Gauge Pod (BOOST / OIL / VOLT)
  const auxGaugeTexes: THREE.CanvasTexture[] = [
    createAuxGaugeTexture('#38bdf8', 'BAR', -0.45),
    createAuxGaugeTexture('#f59e0b', 'OIL', 0.15),
    createAuxGaugeTexture('#22d3ee', 'VOLT', -0.80),
    createAuxGaugeTexture('#a855f7', 'PSI', -0.25),
  ];
  const podGeo = new THREE.CylinderGeometry(0.032, 0.034, 0.052, 12);
  podGeo.rotateX(Math.PI / 2);
  const auxDials: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const px = 0.36 + i * 0.078;
    const pz = -0.56 + i * 0.018;
    const pod = new THREE.Mesh(podGeo, dashMat);
    pod.position.set(px, 0.835, pz);
    pod.rotation.y = -0.22;
    group.add(pod);

    const dial = new THREE.Mesh(
      new THREE.CircleGeometry(0.026, 14),
      new THREE.MeshBasicMaterial({ map: auxGaugeTexes[i], toneMapped: false })
    );
    dial.position.set(px, 0.835, pz + 0.028);
    dial.rotation.y = -0.22;
    group.add(dial);
    auxDials.push(dial);
  }

  // Instrument cluster recessed binnacle hood right behind steering wheel
  const binnacleTop = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.042, 0.28), dashTopMat);
  binnacleTop.position.set(0, 0.968, -0.56);
  group.add(binnacleTop);

  for (const bx of [-0.275, 0.275]) {
    const bSide = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.21, 0.26), dashTopMat);
    bSide.position.set(bx, 0.87, -0.56);
    group.add(bSide);
  }

  // High-res Live Analog + Digital Motorsport Instrument Cluster Screen (384x128!)
  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 384;
  dashCanvas.height = 128;
  const dashCtx = dashCanvas.getContext('2d')!;
  const dashTexture = new THREE.CanvasTexture(dashCanvas);
  dashTexture.colorSpace = THREE.SRGBColorSpace;
  dashTexture.generateMipmaps = false;

  const clusterScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.50, 0.172),
    new THREE.MeshBasicMaterial({ map: dashTexture, toneMapped: false })
  );
  clusterScreen.position.set(0, 0.865, -0.462);
  clusterScreen.rotation.x = -0.10;
  group.add(clusterScreen);

  // 3. REWORKED HIGH-CLARITY IN-DASH GPS HIGHWAY NAVIGATION DISPLAY (160x176!)
  const gpsCanvas = document.createElement('canvas');
  gpsCanvas.width = 160;
  gpsCanvas.height = 176;
  const gpsCtx = gpsCanvas.getContext('2d')!;
  const gpsTexture = new THREE.CanvasTexture(gpsCanvas);
  gpsTexture.colorSpace = THREE.SRGBColorSpace;
  gpsTexture.generateMipmaps = false;

  const gpsUnit = new THREE.Group();
  gpsUnit.position.set(-0.415, 0.825, -0.50);
  gpsUnit.rotation.y = 0.24;
  gpsUnit.rotation.x = -0.06;

  const gpsStand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.08), dashMat);
  gpsStand.position.set(0, -0.112, -0.02);
  gpsUnit.add(gpsStand);

  const gpsBezel = new THREE.Mesh(new THREE.BoxGeometry(0.228, 0.242, 0.040), dashMat);
  gpsUnit.add(gpsBezel);

  const gpsInnerRim = new THREE.Mesh(new THREE.BoxGeometry(0.214, 0.226, 0.043), carbonMat);
  gpsUnit.add(gpsInnerRim);

  const gpsScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.198, 0.210),
    new THREE.MeshBasicMaterial({ map: gpsTexture, toneMapped: false })
  );
  gpsScreen.position.set(0, 0.006, 0.023);
  gpsUnit.add(gpsScreen);

  const gpsLed = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.006, 0.01), cyanGlowMat);
  gpsLed.position.set(-0.078, -0.106, 0.024);
  gpsUnit.add(gpsLed);
  for (let b = 0; b < 3; b++) {
    const btn = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.007, 0.01), metalMat);
    btn.position.set(-0.018 + b * 0.032, -0.106, 0.024);
    gpsUnit.add(btn);
  }
  group.add(gpsUnit);

  // 4. Animated 3-Spoke Deep-Dish Sport Steering Wheel + Gloved Driver Hands
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, 0.686, -0.370);
  steeringWheel.rotation.x = -0.18;

  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.156, 0.0185, 10, 28), leatherMat);
  steeringWheel.add(wheelRim);

  const topStripe = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.038, 0.040), wheelMarkerMat);
  topStripe.position.set(0, 0.156, 0);
  steeringWheel.add(topStripe);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.04, 14), carbonMat);
  hub.rotation.x = Math.PI / 2;
  steeringWheel.add(hub);
  const hornCap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.044, 12), stitchAccentMat);
  hornCap.rotation.x = Math.PI / 2;
  steeringWheel.add(hornCap);

  const spokeL = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.025, 0.014), metalMat);
  spokeL.position.set(-0.085, -0.012, -0.008);
  spokeL.rotation.z = 0.14;
  steeringWheel.add(spokeL);

  const spokeR = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.025, 0.014), metalMat);
  spokeR.position.set(0.085, -0.012, -0.008);
  spokeR.rotation.z = -0.14;
  steeringWheel.add(spokeR);

  const spokeB = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.145, 0.014), metalMat);
  spokeB.position.set(0, -0.088, -0.008);
  steeringWheel.add(spokeB);

  for (const side of [-1, 1] as const) {
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.072, 0.008), metalMat);
    paddle.position.set(side * 0.095, 0.022, -0.028);
    paddle.rotation.z = side * -0.14;
    steeringWheel.add(paddle);
  }

  steeringWheel.add(buildPixelDriverHand(-1, stitchAccentMat));
  steeringWheel.add(buildPixelDriverHand(1, stitchAccentMat));

  const colShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.24, 10), dashMat);
  colShaft.rotation.x = Math.PI / 2;
  colShaft.position.set(0, 0.72, -0.50);
  group.add(colShaft);

  for (const sx of [-0.11, 0.11]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.014, 0.014), dashMat);
    stalk.position.set(sx, 0.73, -0.44);
    stalk.rotation.z = sx < 0 ? -0.16 : 0.16;
    group.add(stalk);
  }
  group.add(steeringWheel);

  // 4B. Sculpted Center Console Tunnel (Climate/Audio + Gated 6-Speed Shifter + Drift Handbrake)
  const consoleBase = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.92), dashMat);
  consoleBase.position.set(-0.42, 0.42, -0.16);
  group.add(consoleBase);

  const consoleTopTrim = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.03, 0.86), carbonMat);
  consoleTopTrim.position.set(-0.42, 0.565, -0.16);
  group.add(consoleTopTrim);

  const audioPanel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.03), carbonMat);
  audioPanel.position.set(-0.41, 0.62, -0.44);
  audioPanel.rotation.y = 0.18;
  group.add(audioPanel);
  for (let d = 0; d < 3; d++) {
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.022, 10), metalMat);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(-0.48 + d * 0.068, 0.615, -0.42);
    group.add(dial);
  }

  const shiftBoot = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.075, 8), leatherMat);
  shiftBoot.position.set(-0.41, 0.60, -0.22);
  group.add(shiftBoot);
  const shiftRod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.11, 8), metalMat);
  shiftRod.position.set(-0.41, 0.67, -0.22);
  group.add(shiftRod);
  const shiftKnob = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), metalMat);
  shiftKnob.position.set(-0.41, 0.725, -0.22);
  group.add(shiftKnob);
  const shiftRing = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.008, 0.034), stitchAccentMat);
  shiftRing.position.set(-0.41, 0.70, -0.22);
  group.add(shiftRing);

  const handbrakeGroup = new THREE.Group();
  handbrakeGroup.position.set(-0.31, 0.58, -0.06);
  const hbGrip = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.028, 0.19), leatherMat);
  hbGrip.position.set(0, 0.02, -0.08);
  hbGrip.rotation.x = 0.22;
  handbrakeGroup.add(hbGrip);
  const hbButton = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.022), stitchAccentMat);
  hbButton.position.set(0, 0.042, -0.175);
  handbrakeGroup.add(hbButton);
  group.add(handbrakeGroup);

  // 5. Slimmer A-Pillars & Enclosed Cabin Shell (clean wide windshield sightline!)
  const pillarGeo = new THREE.BoxGeometry(0.052, 0.88, 0.082);
  const leftPillar = new THREE.Mesh(pillarGeo, dashMat);
  leftPillar.position.set(-0.86, 1.15, -0.46);
  leftPillar.rotation.set(0.38, 0, -0.18);
  group.add(leftPillar);

  const rightPillar = new THREE.Mesh(pillarGeo, dashMat);
  rightPillar.position.set(0.86, 1.15, -0.46);
  rightPillar.rotation.set(0.38, 0, 0.18);
  group.add(rightPillar);

  const boostPod = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.058, 12), dashMat);
  boostPod.rotation.x = Math.PI / 2;
  boostPod.position.set(0.79, 1.16, -0.48);
  group.add(boostPod);
  const boostFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.024, 14),
    new THREE.MeshBasicMaterial({ map: auxGaugeTexes[3], toneMapped: false })
  );
  boostFace.position.set(0.79, 1.16, -0.45);
  group.add(boostFace);

  const roofBar = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.11, 0.34), dashMat);
  roofBar.position.set(0, 1.495, -0.36);
  group.add(roofBar);

  const roofHeadliner = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.08, 1.88), headlinerMat);
  roofHeadliner.position.set(0, 1.535, 0.16);
  group.add(roofHeadliner);

  for (const rz of [-0.04, 0.34]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.026, 0.052), dashMat);
    rib.position.set(0, 1.495, rz);
    group.add(rib);
  }
  const domeHousing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.028, 0.12), carbonMat);
  domeHousing.position.set(0, 1.495, -0.10);
  group.add(domeHousing);
  const domeLight = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 0.06), amberGlowMat);
  domeLight.position.set(0, 1.48, -0.10);
  group.add(domeLight);

  for (const vx of [-0.46, 0.46]) {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.078, 0.032), leatherMat);
    visor.position.set(vx, 1.445, -0.37);
    visor.rotation.x = 0.28;
    group.add(visor);
  }
  const sunStripMat = new THREE.MeshBasicMaterial({
    color: 0x050914,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const sunStrip = new THREE.Mesh(new THREE.PlaneGeometry(1.68, 0.095), sunStripMat);
  sunStrip.position.set(0, 1.435, -0.48);
  sunStrip.rotation.x = 0.36;
  group.add(sunStrip);

  const interiorNeonMeshes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    const upperRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.10, 1.48), dashMat);
    upperRail.position.set(side * 0.88, 1.48, 0.20);
    group.add(upperRail);

    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.88, 0.16), dashMat);
    bPillar.position.set(side * 0.90, 1.08, 0.26);
    group.add(bPillar);

    const doorCard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.46, 1.24), doorTrimMat);
    doorCard.position.set(side * 0.94, 0.63, -0.02);
    group.add(doorCard);

    const doorTopPad = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.062, 1.20), dashTopMat);
    doorTopPad.position.set(side * 0.92, 0.85, -0.04);
    group.add(doorTopPad);

    const armrest = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.56), leatherMat);
    armrest.position.set(side * 0.88, 0.65, -0.12);
    group.add(armrest);

    const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.028, 0.095), metalMat);
    doorHandle.position.set(side * 0.855, 0.74, -0.22);
    group.add(doorHandle);

    const speaker = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.02, 10), ventMat);
    speaker.rotation.z = Math.PI / 2;
    speaker.position.set(side * 0.865, 0.54, -0.34);
    group.add(speaker);

    const doorNeon = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.012, 1.06), interiorNeonMat);
    doorNeon.position.set(side * 0.855, 0.79, -0.06);
    group.add(doorNeon);
    interiorNeonMeshes.push(doorNeon);
  }

  const rearBulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.94, 1.08, 0.14), dashMat);
  rearBulkhead.position.set(0, 1.04, 0.92);
  group.add(rearBulkhead);

  const dashNeon = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.012, 0.014), interiorNeonMat);
  dashNeon.position.set(0, 0.71, -0.388);
  group.add(dashNeon);
  interiorNeonMeshes.push(dashNeon);

  // 5b. Keishicho Police Interceptor Cockpit Kit
  const copCockpitGroup = new THREE.Group();
  const copStrobeRedMat = new THREE.MeshBasicMaterial({ color: 0x3b0a0a, toneMapped: false });
  const copStrobeBlueMat = new THREE.MeshBasicMaterial({ color: 0x0a1c3b, toneMapped: false });
  const visorBar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.042, 0.05), dashMat);
  visorBar.position.set(0.44, 1.42, -0.44);
  copCockpitGroup.add(visorBar);
  const vRed = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.030, 0.056), copStrobeRedMat);
  vRed.position.set(0.34, 1.42, -0.44);
  copCockpitGroup.add(vRed);
  const vBlue = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.030, 0.056), copStrobeBlueMat);
  vBlue.position.set(0.54, 1.42, -0.44);
  copCockpitGroup.add(vBlue);

  const radarBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.08), dashMat);
  radarBox.position.set(0.56, 0.83, -0.56);
  radarBox.rotation.y = -0.26;
  copCockpitGroup.add(radarBox);
  const radarScreen = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.085, 0.015), cyanGlowMat);
  radarScreen.position.set(0.56, 0.83, -0.515);
  radarScreen.rotation.y = -0.26;
  copCockpitGroup.add(radarScreen);

  copCockpitGroup.visible = false;
  group.add(copCockpitGroup);

  // 6. Animated Dual Rain Windshield Wipers
  const wiperLeft = new THREE.Group();
  wiperLeft.position.set(-0.34, 0.80, -0.86);
  const bladeL = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.015, 0.018), leatherMat);
  bladeL.position.set(0.24, 0.04, 0);
  bladeL.rotation.z = 0.14;
  wiperLeft.add(bladeL);
  group.add(wiperLeft);

  const wiperRight = new THREE.Group();
  wiperRight.position.set(0.16, 0.80, -0.86);
  const bladeR = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.015, 0.018), leatherMat);
  bladeR.position.set(0.22, 0.04, 0);
  bladeR.rotation.z = 0.14;
  wiperRight.add(bladeR);
  group.add(wiperRight);

  // 7. THREE WORKING REAL-TIME MIRRORS
  const rearMirrorMat = new THREE.MeshBasicMaterial({ map: rearMirrorTex, toneMapped: false });
  const leftMirrorMat = new THREE.MeshBasicMaterial({ map: leftMirrorTex, toneMapped: false });
  const rightMirrorMat = new THREE.MeshBasicMaterial({ map: rightMirrorTex, toneMapped: false });

  const rearGroup = new THREE.Group();
  rearGroup.position.set(0, 1.38, -0.44);
  const rearStem = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.11, 0.026), dashMat);
  rearStem.position.set(0, 0.08, -0.02);
  rearGroup.add(rearStem);
  const rearBezel = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.112, 0.032), dashMat);
  rearGroup.add(rearBezel);
  const rearFrameRim = new THREE.Mesh(new THREE.BoxGeometry(0.362, 0.096, 0.034), carbonMat);
  rearGroup.add(rearFrameRim);
  const rearGlass = new THREE.Mesh(createMirroredPlaneGeo(0.35, 0.086), rearMirrorMat);
  rearGlass.position.z = 0.019;
  rearGroup.add(rearGlass);
  group.add(rearGroup);

  const leftWing = new THREE.Group();
  leftWing.position.set(-0.76, 0.92, -0.62);
  leftWing.rotation.y = 0.28;
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.05), dashMat);
  leftArm.position.set(-0.11, -0.05, -0.02);
  leftWing.add(leftArm);
  const leftShell = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.15, 0.06), paintMat);
  leftShell.position.z = -0.02;
  leftWing.add(leftShell);
  const leftHousing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.142, 0.04), dashMat);
  leftWing.add(leftHousing);
  const leftGlass = new THREE.Mesh(createMirroredPlaneGeo(0.215, 0.12), leftMirrorMat);
  leftGlass.position.z = 0.022;
  leftWing.add(leftGlass);
  group.add(leftWing);

  const rightWing = new THREE.Group();
  rightWing.position.set(0.76, 0.92, -0.62);
  rightWing.rotation.y = -0.28;
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.05), dashMat);
  rightArm.position.set(0.11, -0.05, -0.02);
  rightWing.add(rightArm);
  const rightShell = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.15, 0.06), paintMat);
  rightShell.position.z = -0.02;
  rightWing.add(rightShell);
  const rightHousing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.142, 0.04), dashMat);
  rightWing.add(rightHousing);
  const rightGlass = new THREE.Mesh(createMirroredPlaneGeo(0.215, 0.12), rightMirrorMat);
  rightGlass.position.z = 0.022;
  rightWing.add(rightGlass);
  group.add(rightWing);

  // Live Working Analog + Digital Motorsport Gauge Cluster Renderer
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
    ctx.fillStyle = '#050811';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = empJammed
      ? '#38bdf8'
      : overheated
        ? '#ef4444'
        : params.flowTier >= 3
          ? '#22d3ee'
          : '#1e293b';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, W - 4, H - 4);

    // Top Shift Light LED Strip (12 sequential LEDs!)
    const rpmFrac = Math.max(0, Math.min(1, params.rpm / 9.2));
    const litLeds = Math.round(rpmFrac * 12);
    for (let i = 0; i < 12; i++) {
      const lx = 104 + i * 15;
      const lit = i < litLeds;
      ctx.fillStyle = lit
        ? i >= 9
          ? '#ef4444'
          : i >= 6
            ? '#facc15'
            : prof.dialAccentHex
        : '#141e30';
      ctx.fillRect(lx, 7, 11, 6);
    }

    // 1. LEFT ANALOG DIAL: Working RPM Tachometer (0..9 x1000)
    const tachCx = 56;
    const tachCy = 69;
    const tachR = 44;
    ctx.fillStyle = prof.dialFaceHex;
    ctx.beginPath();
    ctx.arc(tachCx, tachCy, tachR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Tachometer tick marks + redline arc
    const startAng = Math.PI * 0.78;
    const sweepAng = Math.PI * 1.44;
    const redlineFrac = Math.min(0.95, prof.redlineRpm / 9.0);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(tachCx, tachCy, tachR - 6, startAng + sweepAng * redlineFrac, startAng + sweepAng);
    ctx.stroke();

    for (let r = 0; r <= 9; r++) {
      const a = startAng + (r / 9) * sweepAng;
      const isRed = r >= Math.floor(prof.redlineRpm);
      ctx.strokeStyle = isRed ? '#ef4444' : prof.dialTextHex;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tachCx + Math.cos(a) * (tachR - 10), tachCy + Math.sin(a) * (tachR - 10));
      ctx.lineTo(tachCx + Math.cos(a) * (tachR - 3), tachCy + Math.sin(a) * (tachR - 3));
      ctx.stroke();

      if (r % 2 === 0 || r === 9) {
        ctx.fillStyle = isRed ? '#fca5a5' : prof.dialTextHex;
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(
          String(r),
          tachCx + Math.cos(a) * (tachR - 17),
          tachCy + Math.sin(a) * (tachR - 17) + 3
        );
      }
    }

    // RPM label & live sweeping needle
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('RPM x1000', tachCx, tachCy + 20);
    const rpmAng = startAng + Math.min(1, params.rpm / 9.0) * sweepAng;
    ctx.strokeStyle = prof.needleHex;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(tachCx - Math.cos(rpmAng) * 6, tachCy - Math.sin(rpmAng) * 6);
    ctx.lineTo(tachCx + Math.cos(rpmAng) * (tachR - 8), tachCy + Math.sin(rpmAng) * (tachR - 8));
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(tachCx, tachCy, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // 2. CENTER DIGITAL SPEEDO + GEAR + CAR CLUSTER SIGNATURE + STATUS
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(108, 18, 118, 100);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(108, 18, 118, 100);

    ctx.fillStyle = prof.dialAccentHex;
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(prof.clusterLabel, 167, 30);

    // Big crisp MPH readout
    ctx.fillStyle = params.isBoosting
      ? params.flowTier >= 3
        ? '#22d3ee'
        : '#fb923c'
      : prof.dialTextHex;
    ctx.font = 'bold 36px monospace';
    ctx.fillText(String(kmhToMph(params.speedKmh)).padStart(3, '0'), 167, 68);

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 9px monospace';
    ctx.fillText('MPH', 167, 80);

    // Gear badge + Status indicator inside center pod
    ctx.fillStyle = '#111b2e';
    ctx.fillRect(114, 86, 30, 26);
    ctx.strokeStyle = prof.dialAccentHex;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(114, 86, 30, 26);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(String(params.gear), 129, 106);

    ctx.textAlign = 'left';
    if (empJammed) {
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('EMP JAM!', 149, 98);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 8px monospace';
      ctx.fillText('NOS OFF', 149, 109);
    } else if (overheated) {
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('OVERHEAT', 149, 98);
      ctx.fillStyle = '#fca5a5';
      ctx.font = 'bold 8px monospace';
      ctx.fillText('NOS LOCK', 149, 109);
    } else if (params.isDrafting) {
      ctx.fillStyle = '#22d3ee';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('DRAFT +', 149, 98);
      ctx.fillStyle = '#a5f3fc';
      ctx.font = 'bold 8px monospace';
      ctx.fillText('SLIPSTRM', 149, 109);
    } else {
      ctx.fillStyle = params.flowTier > 0 ? '#c084fc' : '#94a3b8';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(params.flowTier > 0 ? FLOW_TIER_LABELS[params.flowTier].slice(0, 9) : 'CRUISE', 149, 98);
      ctx.fillStyle = params.highBeamsOn ? '#38bdf8' : '#475569';
      ctx.font = 'bold 8px monospace';
      ctx.fillText(params.highBeamsOn ? 'HI-BEAM' : 'LO-BEAM', 149, 109);
    }

    // 3. CENTER-RIGHT ANALOG DIAL: Working TURBO BOOST PSI Gauge (-6..+26 PSI)
    const boostCx = 272;
    const boostCy = 52;
    const boostR = 30;
    ctx.fillStyle = prof.dialFaceHex;
    ctx.beginPath();
    ctx.arc(boostCx, boostCy, boostR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = boostPsi > 16 ? '#fb923c' : '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(boostCx, boostCy, boostR - 5, startAng + sweepAng * 0.3, startAng + sweepAng);
    ctx.stroke();

    const boostNorm = Math.max(0, Math.min(1, (boostPsi + 6) / 32));
    const boostAng = startAng + boostNorm * sweepAng;
    ctx.strokeStyle = boostPsi > 16 ? '#f97316' : '#38bdf8';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(boostCx, boostCy);
    ctx.lineTo(boostCx + Math.cos(boostAng) * (boostR - 6), boostCy + Math.sin(boostAng) * (boostR - 6));
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(boostCx, boostCy, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${boostPsi >= 0 ? '+' : ''}${Math.round(boostPsi)} PSI`, boostCx, boostCy + 19);

    // 4. RIGHT TELEMETRY BARS: ENGINE TEMP (°C) + NOS CHARGE
    // Engine Temp bar (bottom-right upper)
    const barX = 312;
    const barW = 62;
    ctx.textAlign = 'left';
    ctx.fillStyle = overheated ? '#ef4444' : tempC > 105 ? '#f59e0b' : '#94a3b8';
    ctx.font = 'bold 9px monospace';
    ctx.fillText(`TMP ${Math.round(tempC)}C`, barX, 34);
    ctx.fillStyle = '#141e30';
    ctx.fillRect(barX, 39, barW, 11);
    const tempFrac = Math.max(0, Math.min(1, (tempC - 75) / 50));
    ctx.fillStyle = overheated ? '#ef4444' : tempC > 105 ? '#f59e0b' : '#34d399';
    ctx.fillRect(barX, 39, Math.round(tempFrac * barW), 11);

    // NOS bar (bottom-right lower)
    ctx.fillStyle = overheated || empJammed ? '#ef4444' : params.nos > 100 ? '#22d3ee' : '#38bdf8';
    ctx.font = 'bold 9px monospace';
    ctx.fillText(overheated ? 'NOS LOCK' : empJammed ? 'EMP OFF' : params.nos > 100 ? 'NOS OVR' : 'NOS', barX, 74);
    ctx.fillStyle = '#141e30';
    ctx.fillRect(barX, 79, barW, 12);
    const fillFrac = Math.max(0, Math.min(1, params.nos / Math.max(100, params.maxNos)));
    ctx.fillStyle =
      overheated || empJammed
        ? '#7f1d1d'
        : params.nos > 100
          ? '#22d3ee'
          : params.isBoosting
            ? '#f97316'
            : '#38bdf8';
    ctx.fillRect(barX, 79, Math.round(fillFrac * barW), 12);

    // Bottom auxiliary telemetry text under Boost dial
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TURBO', boostCx, 95);
    ctx.fillStyle = params.isBoosting ? '#fb923c' : '#475569';
    ctx.fillText(params.isBoosting ? 'ACTIVE' : 'READY', boostCx, 108);

    // Subtle rotation on 3D aux boost dial to bring cockpit alive
    if (auxDials[0]) {
      auxDials[0].rotation.z = -boostNorm * 0.45;
    }

    dashTexture.needsUpdate = true;
  };

  // Reworked High-Clarity In-Car GPS Highway Navigation Display (shows JCT Forks, Construction, Traffic & Cops!)
  const updateGpsMap = (params: {
    player: PlayerPhysicsState;
    npcs: NpcVehicle[];
    remoteRacers: RemoteRacerState[];
    selfId: string;
    zoneLabel: string;
    mapId?: MapId;
    oncomingTraffic?: boolean;
    roadSplitsEnabled?: boolean;
    constructionZonesEnabled?: boolean;
  }) => {
    const ctx = gpsCtx;
    const W = gpsCanvas.width;
    const H = gpsCanvas.height;
    const mapId = params.mapId ?? 'shuto_c1';
    const oncomingOn = Boolean(params.oncomingTraffic);
    const hazardOpts = {
      roadSplitsEnabled: params.roadSplitsEnabled,
      constructionZonesEnabled: params.constructionZonesEnabled,
    };

    // Clean dark-navy GPS screen backing + subtle nav grid
    ctx.fillStyle = '#050c19';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#0d1b33';
    for (let gy = 22; gy < H; gy += 20) ctx.fillRect(0, gy, W, 1);
    for (let gx = 20; gx < W; gx += 20) ctx.fillRect(gx, 22, 1, H - 22);

    const player = params.player;
    const playerZ = player.z;
    const baseCurve = roadCurveOffset(playerZ, mapId);
    const roadWpx = oncomingOn ? 68 : 88;
    const centerShiftX = oncomingOn ? 14 : 0;
    const playerScreenY = Math.round(H * 0.76);
    const metersPerPx = 1.48;

    const toMapX = (roadX: number, worldZ: number) => {
      const curveDelta = (roadCurveOffset(worldZ, mapId) - baseCurve) * 0.62;
      const normX = roadX / HIGHWAY_CONFIG.ROAD_HALF_WIDTH;
      return Math.round(W * 0.5 + centerShiftX + curveDelta + normX * (roadWpx * 0.48));
    };
    const toMapY = (worldZ: number) => {
      const dz = worldZ - playerZ;
      return Math.round(playerScreenY - dz / metersPerPx);
    };

    let upcomingAlert = '';

    // Draw curved multi-lane expressway + JCT fork center island + Construction closed lane!
    for (let py = 22; py < H; py += 2) {
      const worldZ = playerZ + (playerScreenY - py) * metersPerPx;
      const bounds = getRoadBoundsAtZ(worldZ, mapId, hazardOpts);
      const haz = getRoadHazardAtZ(worldZ, mapId, hazardOpts);
      const leftX = toMapX(bounds.leftEdgeX, worldZ);
      const rightX = toMapX(bounds.rightEdgeX, worldZ);
      const curWidth = Math.max(14, rightX - leftX);

      if (worldZ > playerZ && worldZ < playerZ + 210 && !upcomingAlert) {
        if (haz.fork?.active) upcomingAlert = 'JCT FORK';
        else if (haz.construction?.active) upcomingAlert = 'ROADWORK';
      }

      if (oncomingOn) {
        const oncOuterX = toMapX(-18.0, worldZ);
        const oncInnerX = toMapX(-10.8, worldZ);
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(oncOuterX - 2, py, Math.max(6, oncInnerX - oncOuterX) + 2, 2);
        ctx.fillStyle = '#251428';
        ctx.fillRect(oncOuterX, py, Math.max(4, oncInnerX - oncOuterX), 2);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(oncInnerX, py, Math.max(2, leftX - oncInnerX), 2);
      }

      // Highway guardrail glow edges
      ctx.fillStyle = bounds.isNarrowing ? '#f59e0b' : '#38bdf8';
      ctx.fillRect(leftX - (oncomingOn ? 0 : 2), py, curWidth + (oncomingOn ? 2 : 4), 2);

      // Asphalt surface
      ctx.fillStyle = bounds.feature === 'tunnel' ? '#131d30' : '#1b2942';
      ctx.fillRect(leftX, py, curWidth, 2);

      // JCT Fork Center Gore Island (distinct amber/slate split down center lane!)
      if (haz.fork?.active) {
        const gL = toMapX(haz.fork.dividerLeftX, worldZ);
        const gR = toMapX(haz.fork.dividerRightX, worldZ);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(gL - 1, py, Math.max(4, gR - gL + 2), 2);
        ctx.fillStyle = '#0b1220';
        ctx.fillRect(gL, py, Math.max(2, gR - gL), 2);
      }

      // Dynamic Construction Closed Outer Lane (bright hatched orange block!)
      if (haz.construction?.active) {
        const cL = toMapX(haz.construction.blockedMinX, worldZ);
        const cR = toMapX(haz.construction.blockedMaxX, worldZ);
        const stripe = Math.floor(py / 4) % 2 === 0;
        ctx.fillStyle = stripe ? '#f97316' : '#431407';
        ctx.fillRect(cL, py, Math.max(4, cR - cL), 2);
      }

      // Dashed lane markings
      const dashPhase = Math.floor(((worldZ % 16) + 16) % 16);
      if (dashPhase < 8) {
        ctx.fillStyle = '#64748b';
        for (let l = 1; l <= 4; l++) {
          const divX = laneToX(l) - HIGHWAY_CONFIG.LANE_WIDTH * 0.5;
          if (divX > bounds.leftEdgeX + 0.6 && divX < bounds.rightEdgeX - 0.6) {
            ctx.fillRect(toMapX(divX, worldZ), py, 1, 2);
          }
        }
        if (oncomingOn) {
          ctx.fillStyle = '#fda4af';
          ctx.fillRect(toMapX(-14.4, worldZ), py, 1, 2);
        }
      }
    }

    // NPC vehicles (including jackknifed trucks & roadblock cruisers!)
    for (let i = 0; i < params.npcs.length; i++) {
      const npc = params.npcs[i];
      const my = toMapY(npc.z);
      if (my < 22 || my > H + 6) continue;
      const mx = toMapX(npc.x, npc.z);
      const isHeavy = npc.type === 'semi_truck' || npc.type === 'bus' || npc.type === 'box_truck' || npc.type === 'flatbed_truck';
      const w = npc.tunnelJackknife ? 10 : isHeavy ? 6 : 5;
      const h = npc.tunnelJackknife ? 6 : npc.type === 'semi_truck' ? 12 : npc.type === 'bus' ? 10 : isHeavy ? 8 : 6;
      ctx.fillStyle = '#050912';
      ctx.fillRect(mx - Math.floor(w / 2) - 1, my - Math.floor(h / 2) - 1, w + 2, h + 2);
      ctx.fillStyle = npc.isRoadblock
        ? '#38bdf8'
        : npc.tunnelJackknife
          ? '#fb923c'
          : npc.isOncoming
            ? '#f8fafc'
            : npc.isBraking
              ? '#ff5252'
              : '#ef4444';
      ctx.fillRect(mx - Math.floor(w / 2), my - Math.floor(h / 2), w, h);
    }

    // Multiplayer rivals & Cops
    for (let i = 0; i < params.remoteRacers.length; i++) {
      const r = params.remoteRacers[i];
      if (r.id === params.selfId || r.inLobby) continue;
      const my = toMapY(r.z);
      if (my < 22 || my > H + 6) continue;
      const mx = toMapX(r.x, r.z);
      const isCop = r.role === 'cop';
      ctx.fillStyle = '#050912';
      ctx.fillRect(mx - 4, my - 5, 8, 10);
      ctx.fillStyle = isCop ? '#3b82f6' : r.tagColor || '#facc15';
      ctx.fillRect(mx - 3, my - 4, 6, 8);
      if (isCop) {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(mx - 3, my - 4, 3, 4);
      }
    }

    // Player navigation chevron
    const px = toMapX(player.x, playerZ);
    const py = playerScreenY;
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.moveTo(px, py - 9);
    ctx.lineTo(px + 6, py + 6);
    ctx.lineTo(px, py + 3);
    ctx.lineTo(px - 6, py + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(px, py - 7);
    ctx.lineTo(px + 4.5, py + 4.5);
    ctx.lineTo(px, py + 2);
    ctx.lineTo(px - 4.5, py + 4.5);
    ctx.closePath();
    ctx.fill();

    // Top GPS Navigation Header Bar
    ctx.fillStyle = '#091529';
    ctx.fillRect(0, 0, W, 22);
    ctx.fillStyle = upcomingAlert ? '#f59e0b' : '#38bdf8';
    ctx.fillRect(0, 21, W, 1.5);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('NAVI', 6, 14);
    ctx.fillStyle = upcomingAlert ? '#fbbf24' : '#7dd3fc';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      upcomingAlert || params.zoneLabel.replace('-LANE ', 'L ').slice(0, 14),
      W - 6,
      14
    );

    gpsTexture.needsUpdate = true;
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

  return {
    group,
    steeringWheel,
    wiperLeft,
    wiperRight,
    rearMirrorMat,
    leftMirrorMat,
    rightMirrorMat,
    hazardBtnMat,
    dashCanvas,
    dashCtx,
    dashTexture,
    gpsCanvas,
    gpsCtx,
    gpsTexture,
    paintMat,
    updateDashboard,
    updateGpsMap,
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
      for (const tex of auxGaugeTexes) tex.dispose();
      dashTexture.dispose();
      gpsTexture.dispose();
      rearMirrorMat.dispose();
      leftMirrorMat.dispose();
      rightMirrorMat.dispose();
    },
  };
}
