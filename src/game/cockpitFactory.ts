import * as THREE from 'three';
import { getRoadBoundsAtZ } from './roadLayout';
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
  }) => void;
  updateGpsMap: (params: {
    player: PlayerPhysicsState;
    npcs: NpcVehicle[];
    remoteRacers: RemoteRacerState[];
    selfId: string;
    zoneLabel: string;
    mapId?: MapId;
    oncomingTraffic?: boolean;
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

/**
 * Generates a tactile retro pixel-art carbon/stitched Alcantara dash texture.
 */
function createCarbonWeaveTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#141a28';
  ctx.fillRect(0, 0, 32, 32);
  for (let y = 0; y < 32; y += 4) {
    for (let x = 0; x < 32; x += 4) {
      ctx.fillStyle = (x + y) % 8 === 0 ? '#1d2638' : '#0f1420';
      ctx.fillRect(x, y, 2, 2);
      ctx.fillStyle = '#243047';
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

function createAuxGaugeTexture(accentHex: string, needleAngleRad: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, 32, 32);

  // Outer backlit bezel ring + subtle tick marks
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(16, 16, 13, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(16, 16, 11, Math.PI * 0.75, Math.PI * 2.15);
  ctx.stroke();

  for (let a = 0.75 * Math.PI; a <= 2.15 * Math.PI; a += 0.35 * Math.PI) {
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(Math.round(16 + Math.cos(a) * 9), Math.round(16 + Math.sin(a) * 9), 2, 2);
  }

  // Needle + center cap
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(16, 16);
  ctx.lineTo(16 + Math.cos(needleAngleRad) * 9, 16 + Math.sin(needleAngleRad) * 9);
  ctx.stroke();

  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(15, 15, 3, 3);

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a chunky retro-voxel racing-gloved driver hand gripping the steering wheel rim
 * at the 9-o'clock (-1) or 3-o'clock (+1) position, with stitched knuckles, red motorsport cuff,
 * wrapped thumb, and angled sleeve forearm!
 */
function buildPixelDriverHand(side: -1 | 1): THREE.Group {
  const hand = new THREE.Group();
  const gloveDarkMat = new THREE.MeshStandardMaterial({ color: 0x161c28, roughness: 0.88, metalness: 0.08 });
  const glovePadMat = new THREE.MeshStandardMaterial({ color: 0x2a354b, roughness: 0.78, metalness: 0.14 });
  const cuffStripeMat = new THREE.MeshBasicMaterial({ color: 0xef4444, toneMapped: false });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.92, metalness: 0.05 });

  // Palm gripping upper-outer wheel rim (10-and-2 motorsport grip!)
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.074, 0.052), gloveDarkMat);
  palm.position.set(side * 0.144, 0.054, 0.012);
  palm.rotation.z = side * -0.22;
  hand.add(palm);

  // Stitched knuckle guard across back of glove
  const knuckles = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.022, 0.024), glovePadMat);
  knuckles.position.set(side * 0.142, 0.074, 0.032);
  knuckles.rotation.z = side * -0.22;
  hand.add(knuckles);

  // 4 curled pixel fingers wrapping around front of wheel rim
  for (let f = 0; f < 4; f++) {
    const finger = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.014, 0.038), gloveDarkMat);
    finger.position.set(side * 0.142, 0.076 - f * 0.017, -0.014);
    hand.add(finger);
  }

  // Thumb resting inward on steering wheel rim
  const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.018, 0.022), glovePadMat);
  thumb.position.set(side * 0.112, 0.070, 0.024);
  thumb.rotation.z = side * -0.32;
  hand.add(thumb);

  // Wrist cuff with bright red racing stripe
  const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.030, 0.046), gloveDarkMat);
  cuff.position.set(side * 0.166, 0.002, 0.034);
  cuff.rotation.z = side * 0.35;
  cuff.rotation.x = 0.28;
  hand.add(cuff);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.011, 0.048), cuffStripeMat);
  stripe.position.set(side * 0.168, -0.002, 0.036);
  stripe.rotation.z = side * 0.35;
  stripe.rotation.x = 0.28;
  hand.add(stripe);

  // Forearm sleeve angling back toward the driver seat
  const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.18, 0.062), sleeveMat);
  forearm.position.set(side * 0.215, -0.070, 0.095);
  forearm.rotation.z = side * 0.45;
  forearm.rotation.x = 0.62;
  hand.add(forearm);

  return hand;
}

/**
 * Builds a richly detailed 3D JDM First-Person Cockpit:
 * - Sculpted hood with fender shoulders & vents
 * - Carbon-weave stitched dashboard, dual AC vents, glowing hazard switch, triple turbo gauges
 * - Integrated In-Car JDM GPS Traffic Radar Navigation Screen (live CanvasTexture!)
 * - Animated 3-spoke deep-dish steering wheel gripped by chunky pixel-art racing-gloved hands!
 * - Live retro digital/analog gauge cluster (RPM, KM/H, Gear, NOS + Overcharge Flow meter!)
 * - Dual sweeping windshield wipers + 3 unobstructed WORKING real-time mirrors!
 */
export function buildJdmCockpit(
  initialModel: PlayerCarModel,
  rearMirrorTex: THREE.Texture,
  leftMirrorTex: THREE.Texture,
  rightMirrorTex: THREE.Texture
): CockpitRig {
  const preset = PLAYER_CAR_PRESETS[initialModel] ?? PLAYER_CAR_PRESETS.r32_blue;
  const group = new THREE.Group();

  const carbonTex = createCarbonWeaveTexture();
  const paintMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(preset.bodyHex),
    roughness: 0.28,
    metalness: 0.48,
  });
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0x101521,
    roughness: 0.88,
    metalness: 0.10,
  });
  const dashTopMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: carbonTex,
    roughness: 0.72,
    metalness: 0.18,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x1d2638,
    roughness: 0.44,
    metalness: 0.42,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.24,
    metalness: 0.84,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x0c0f17,
    roughness: 0.90,
    metalness: 0.06,
  });
  const ventMat = new THREE.MeshStandardMaterial({
    color: 0x070a12,
    roughness: 0.9,
    metalness: 0.2,
  });
  const redAccentMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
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
    color: 0x7f1d1d,
    toneMapped: false,
  });

  // 1. Exterior Sculpted Hood + Fender Shoulders + Hood Vent (properly sloping gently forward!)
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.09, 1.88), paintMat);
  hood.position.set(0, 0.72, -1.74);
  hood.rotation.x = -0.035; // Slopes DOWN smoothly toward the front nose!
  group.add(hood);

  for (const fx of [-0.74, 0.74]) {
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.065, 1.72), paintMat);
    ridge.position.set(fx, 0.76, -1.68);
    ridge.rotation.x = -0.035;
    group.add(ridge);
  }
  const nacaVent = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.28), dashMat);
  nacaVent.position.set(0, 0.77, -1.52);
  group.add(nacaVent);

  // 2. Detailed Multi-Tier Carbon & Stitched Dashboard
  const dashBase = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.34, 0.62), dashMat);
  dashBase.position.set(0, 0.58, -0.66);
  group.add(dashBase);

  const dashUpper = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.075, 0.56), dashTopMat);
  dashUpper.position.set(0, 0.765, -0.68);
  group.add(dashUpper);

  // Red motorsport stitching line across front dash lip
  const stitchLine = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.008, 0.012), redAccentMat);
  stitchLine.position.set(0, 0.785, -0.41);
  group.add(stitchLine);

  // Recessed AC Air Vents with horizontal slats (right & left outer dash)
  for (const vx of [0.46, 0.62]) {
    const ventFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.075, 0.04), carbonMat);
    ventFrame.position.set(vx, 0.72, -0.42);
    group.add(ventFrame);
    const ventHole = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.055, 0.045), ventMat);
    ventHole.position.set(vx, 0.72, -0.415);
    group.add(ventHole);
    const louver = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.01, 0.05), metalMat);
    louver.position.set(vx, 0.72, -0.412);
    group.add(louver);
  }

  // Right-side Triple JDM Auxiliary Gauge Pod (Boost / Oil Temp / Voltage) with crisp dark dial faces
  const auxGaugeTexes: THREE.CanvasTexture[] = [
    createAuxGaugeTexture('#38bdf8', -0.45),
    createAuxGaugeTexture('#f59e0b', 0.15),
    createAuxGaugeTexture('#f59e0b', -0.85),
    createAuxGaugeTexture('#22d3ee', -0.25),
  ];
  const podGeo = new THREE.CylinderGeometry(0.032, 0.034, 0.05, 10);
  podGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const px = 0.36 + i * 0.078;
    const pz = -0.56 + i * 0.018;
    const pod = new THREE.Mesh(podGeo, dashMat);
    pod.position.set(px, 0.835, pz);
    pod.rotation.y = -0.22;
    group.add(pod);

    const dial = new THREE.Mesh(
      new THREE.CircleGeometry(0.025, 12),
      new THREE.MeshBasicMaterial({ map: auxGaugeTexes[i], toneMapped: false })
    );
    dial.position.set(px, 0.835, pz + 0.027);
    dial.rotation.y = -0.22;
    group.add(dial);
  }

  // Glowing Hazard Toggle Button + Turbo Timer Switch Panel (right of instrument binnacle)
  const switchPanel = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.03), carbonMat);
  switchPanel.position.set(0.34, 0.73, -0.42);
  group.add(switchPanel);
  const hazardBtn = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.032, 0.036), hazardBtnMat);
  hazardBtn.position.set(0.34, 0.74, -0.415);
  group.add(hazardBtn);

  // Instrument cluster binnacle hood right behind steering wheel
  const binnacleTop = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.045, 0.28), dashTopMat);
  binnacleTop.position.set(0, 0.965, -0.56);
  group.add(binnacleTop);

  for (const bx of [-0.265, 0.265]) {
    const bSide = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.21, 0.26), dashTopMat);
    bSide.position.set(bx, 0.87, -0.56);
    group.add(bSide);
  }

  // Live glowing retro JDM digital/analog instrument cluster screen
  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 256;
  dashCanvas.height = 96;
  const dashCtx = dashCanvas.getContext('2d')!;
  dashCtx.imageSmoothingEnabled = false;
  const dashTexture = new THREE.CanvasTexture(dashCanvas);
  dashTexture.magFilter = THREE.NearestFilter;
  dashTexture.minFilter = THREE.NearestFilter;
  dashTexture.generateMipmaps = false;
  dashTexture.colorSpace = THREE.SRGBColorSpace;

  const clusterScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.47, 0.165),
    new THREE.MeshBasicMaterial({ map: dashTexture, toneMapped: false })
  );
  clusterScreen.position.set(0, 0.865, -0.465);
  clusterScreen.rotation.x = -0.10;
  group.add(clusterScreen);

  // 3. INTEGRATED IN-CAR JDM GPS TRAFFIC NAVIGATION SYSTEM (left dashboard console!)
  const gpsCanvas = document.createElement('canvas');
  gpsCanvas.width = 112;
  gpsCanvas.height = 128;
  const gpsCtx = gpsCanvas.getContext('2d')!;
  gpsCtx.imageSmoothingEnabled = false;
  const gpsTexture = new THREE.CanvasTexture(gpsCanvas);
  gpsTexture.magFilter = THREE.NearestFilter;
  gpsTexture.minFilter = THREE.NearestFilter;
  gpsTexture.generateMipmaps = false;
  gpsTexture.colorSpace = THREE.SRGBColorSpace;

  const gpsUnit = new THREE.Group();
  gpsUnit.position.set(-0.405, 0.82, -0.50);
  gpsUnit.rotation.y = 0.22;
  gpsUnit.rotation.x = -0.06;

  // Chunky carbon JDM double-DIN navigation bezel + stand
  const gpsStand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.08), dashMat);
  gpsStand.position.set(0, -0.11, -0.02);
  gpsUnit.add(gpsStand);

  const gpsBezel = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.228, 0.042), dashMat);
  gpsUnit.add(gpsBezel);

  const gpsInnerRim = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.212, 0.045), carbonMat);
  gpsUnit.add(gpsInnerRim);

  const gpsScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.184, 0.194),
    new THREE.MeshBasicMaterial({ map: gpsTexture, toneMapped: false })
  );
  gpsScreen.position.set(0, 0.005, 0.024);
  gpsUnit.add(gpsScreen);

  // Tiny glowing GPS power LED & tactile buttons along bottom bezel
  const gpsLed = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.007, 0.01), cyanGlowMat);
  gpsLed.position.set(-0.074, -0.10, 0.024);
  gpsUnit.add(gpsLed);
  for (let b = 0; b < 3; b++) {
    const btn = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.008, 0.01), metalMat);
    btn.position.set(-0.018 + b * 0.032, -0.10, 0.024);
    gpsUnit.add(btn);
  }
  group.add(gpsUnit);

  // 4. Animated 3-Spoke Deep-Dish Sport Steering Wheel + PIXEL GLOVED DRIVER HANDS!
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, 0.688, -0.372);
  steeringWheel.rotation.x = -0.18;

  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.019, 8, 22), leatherMat);
  steeringWheel.add(wheelRim);

  // Iconic red 12-o'clock motorsport top marker
  const topStripe = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.040, 0.042), redAccentMat);
  topStripe.position.set(0, 0.155, 0);
  steeringWheel.add(topStripe);

  // Center hub & horn button
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.04, 12), carbonMat);
  hub.rotation.x = Math.PI / 2;
  steeringWheel.add(hub);
  const hornCap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.044, 10), redAccentMat);
  hornCap.rotation.x = Math.PI / 2;
  steeringWheel.add(hornCap);

  // 3 brushed aluminum racing spokes with weight-reduction holes look
  const spokeL = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.026, 0.014), metalMat);
  spokeL.position.set(-0.085, -0.012, -0.008);
  spokeL.rotation.z = 0.14;
  steeringWheel.add(spokeL);

  const spokeR = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.026, 0.014), metalMat);
  spokeR.position.set(0.085, -0.012, -0.008);
  spokeR.rotation.z = -0.14;
  steeringWheel.add(spokeR);

  const spokeB = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.145, 0.014), metalMat);
  spokeB.position.set(0, -0.088, -0.008);
  steeringWheel.add(spokeB);

  // Brushed aluminum sequential shift paddles behind left/right steering spokes
  for (const side of [-1, 1] as const) {
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.072, 0.008), metalMat);
    paddle.position.set(side * 0.095, 0.022, -0.028);
    paddle.rotation.z = side * -0.14;
    steeringWheel.add(paddle);
  }

  // Attach left & right chunky pixel-art racing-gloved hands right onto the wheel!
  steeringWheel.add(buildPixelDriverHand(-1));
  steeringWheel.add(buildPixelDriverHand(1));

  // Steering column shaft & turn-signal/wiper stalks behind wheel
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

  // 4B. Sculpted Center Console Tunnel (Climate/Audio Deck + Gated 6-Speed Shifter + Drift Handbrake Lever!)
  const consoleBase = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.92), dashMat);
  consoleBase.position.set(-0.42, 0.42, -0.16);
  group.add(consoleBase);

  const consoleTopTrim = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.03, 0.86), dashTopMat);
  consoleTopTrim.position.set(-0.42, 0.565, -0.16);
  group.add(consoleTopTrim);

  // Climate & JDM Audio dials below GPS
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

  // Mechanical 6-Speed Shifter Boot, Steel Rod, & Weighted Aluminum Knob
  const shiftBoot = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.075, 8), leatherMat);
  shiftBoot.position.set(-0.41, 0.60, -0.22);
  group.add(shiftBoot);
  const shiftRod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.11, 8), metalMat);
  shiftRod.position.set(-0.41, 0.67, -0.22);
  group.add(shiftRod);
  const shiftKnob = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), metalMat);
  shiftKnob.position.set(-0.41, 0.725, -0.22);
  group.add(shiftKnob);
  const shiftRing = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.008, 0.034), redAccentMat);
  shiftRing.position.set(-0.41, 0.70, -0.22);
  group.add(shiftRing);

  // Hydraulic Drift Handbrake Lever (pivots up visibly when Spacebar handbrake is pulled!)
  const handbrakeGroup = new THREE.Group();
  handbrakeGroup.position.set(-0.31, 0.58, -0.06);
  const hbGrip = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.028, 0.19), leatherMat);
  hbGrip.position.set(0, 0.02, -0.08);
  hbGrip.rotation.x = 0.22;
  handbrakeGroup.add(hbGrip);
  const hbButton = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.022), redAccentMat);
  hbButton.position.set(0, 0.042, -0.175);
  handbrakeGroup.add(hbButton);
  group.add(handbrakeGroup);

  // 5. FULLY ENCLOSED CABIN SHELL: A-Pillars, B-Pillars, Full Sculpted Headliner Roof, Sun Visors, Dome Light, Door Cards & Interior Neon!
  const headlinerMat = new THREE.MeshStandardMaterial({
    color: 0x161d2b,
    roughness: 0.92,
    metalness: 0.06,
  });
  const doorTrimMat = new THREE.MeshStandardMaterial({
    color: 0x121825,
    roughness: 0.86,
    metalness: 0.12,
  });
  const interiorNeonMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    toneMapped: false,
  });

  // A-Pillars
  const pillarGeo = new THREE.BoxGeometry(0.068, 0.88, 0.09);
  const leftPillar = new THREE.Mesh(pillarGeo, dashMat);
  leftPillar.position.set(-0.84, 1.15, -0.46);
  leftPillar.rotation.set(0.38, 0, -0.18);
  group.add(leftPillar);

  const rightPillar = new THREE.Mesh(pillarGeo, dashMat);
  rightPillar.position.set(0.84, 1.15, -0.46);
  rightPillar.rotation.set(0.38, 0, 0.18);
  group.add(rightPillar);

  const boostPod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.06, 10), dashMat);
  boostPod.rotation.x = Math.PI / 2;
  boostPod.position.set(0.77, 1.17, -0.48);
  group.add(boostPod);
  const boostFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.024, 12),
    new THREE.MeshBasicMaterial({ map: auxGaugeTexes[3], toneMapped: false })
  );
  boostFace.position.set(0.77, 1.17, -0.448);
  group.add(boostFace);

  // Front windshield header rail
  const roofBar = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.12, 0.34), dashMat);
  roofBar.position.set(0, 1.485, -0.36);
  group.add(roofBar);

  // FULL ENCLOSED ROOF HEADLINER PANEL spanning front-to-back & side-to-side with zero sky seams!
  const roofHeadliner = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.08, 1.88), headlinerMat);
  roofHeadliner.position.set(0, 1.525, 0.16);
  group.add(roofHeadliner);

  // Sculpted headliner cross-ribs & overhead dome map light
  for (const rz of [-0.04, 0.34]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.028, 0.055), dashMat);
    rib.position.set(0, 1.49, rz);
    group.add(rib);
  }
  const domeHousing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.12), carbonMat);
  domeHousing.position.set(0, 1.49, -0.10);
  group.add(domeHousing);
  const domeLight = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.06), amberGlowMat);
  domeLight.position.set(0, 1.474, -0.10);
  group.add(domeLight);

  // Twin folded sun visors + subtle dark tinted upper windshield sun-strip
  for (const vx of [-0.46, 0.46]) {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.085, 0.035), leatherMat);
    visor.position.set(vx, 1.435, -0.37);
    visor.rotation.x = 0.28;
    group.add(visor);
  }
  const sunStripMat = new THREE.MeshBasicMaterial({
    color: 0x050914,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const sunStrip = new THREE.Mesh(new THREE.PlaneGeometry(1.68, 0.11), sunStripMat);
  sunStrip.position.set(0, 1.425, -0.48);
  sunStrip.rotation.x = 0.36;
  group.add(sunStrip);

  // Upper side window roof rails, solid B-pillars, sculpted door cards + armrests + chrome handles + speaker grilles!
  const interiorNeonMeshes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    const upperRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.10, 1.48), dashMat);
    upperRail.position.set(side * 0.87, 1.48, 0.20);
    group.add(upperRail);

    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.88, 0.16), dashMat);
    bPillar.position.set(side * 0.90, 1.08, 0.26);
    group.add(bPillar);

    const doorCard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.46, 1.24), doorTrimMat);
    doorCard.position.set(side * 0.94, 0.63, -0.02);
    group.add(doorCard);

    const doorTopPad = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.065, 1.20), dashTopMat);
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

    // Glowing Ambient Interior Neon Strip along side door sill!
    const doorNeon = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 1.06), interiorNeonMat);
    doorNeon.position.set(side * 0.855, 0.79, -0.06);
    group.add(doorNeon);
    interiorNeonMeshes.push(doorNeon);
  }

  // Rear cabin bulkhead & rollbar crossbar behind seats
  const rearBulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.94, 1.08, 0.14), dashMat);
  rearBulkhead.position.set(0, 1.04, 0.92);
  group.add(rearBulkhead);

  // Dashboard Ambient Interior Neon Strip
  const dashNeon = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.014, 0.016), interiorNeonMat);
  dashNeon.position.set(0, 0.71, -0.39);
  group.add(dashNeon);
  interiorNeonMeshes.push(dashNeon);

  // 5b. Keishicho Police Interceptor Cockpit Kit (Visor Strobe + Dash Radar — shown when role === 'cop')
  const copCockpitGroup = new THREE.Group();
  const copStrobeRedMat = new THREE.MeshBasicMaterial({ color: 0x3b0a0a, toneMapped: false });
  const copStrobeBlueMat = new THREE.MeshBasicMaterial({ color: 0x0a1c3b, toneMapped: false });
  const visorBar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.05), dashMat);
  visorBar.position.set(0.44, 1.41, -0.44);
  copCockpitGroup.add(visorBar);
  const vRed = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.032, 0.056), copStrobeRedMat);
  vRed.position.set(0.34, 1.41, -0.44);
  copCockpitGroup.add(vRed);
  const vBlue = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.032, 0.056), copStrobeBlueMat);
  vBlue.position.set(0.54, 1.41, -0.44);
  copCockpitGroup.add(vBlue);

  // Passenger dash pursuit radar display
  const radarBox = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.11, 0.08), dashMat);
  radarBox.position.set(0.55, 0.83, -0.56);
  radarBox.rotation.y = -0.26;
  copCockpitGroup.add(radarBox);
  const radarScreen = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.075, 0.015), redAccentMat);
  radarScreen.position.set(0.55, 0.83, -0.515);
  radarScreen.rotation.y = -0.26;
  copCockpitGroup.add(radarScreen);

  copCockpitGroup.visible = false;
  group.add(copCockpitGroup);

  // 6. Animated Dual Rain Windshield Wipers
  const wiperLeft = new THREE.Group();
  wiperLeft.position.set(-0.34, 0.80, -0.86);
  const bladeL = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.016, 0.018), leatherMat);
  bladeL.position.set(0.24, 0.04, 0);
  bladeL.rotation.z = 0.14;
  wiperLeft.add(bladeL);
  group.add(wiperLeft);

  const wiperRight = new THREE.Group();
  wiperRight.position.set(0.16, 0.80, -0.86);
  const bladeR = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.016, 0.018), leatherMat);
  bladeR.position.set(0.22, 0.04, 0);
  bladeR.rotation.z = 0.14;
  wiperRight.add(bladeR);
  group.add(wiperRight);

  // 7. THREE WORKING REAL-TIME MIRRORS (Center Rearview + Unobstructed Left & Right Wing Mirrors!)
  const rearMirrorMat = new THREE.MeshBasicMaterial({ map: rearMirrorTex, toneMapped: false });
  const leftMirrorMat = new THREE.MeshBasicMaterial({ map: leftMirrorTex, toneMapped: false });
  const rightMirrorMat = new THREE.MeshBasicMaterial({ map: rightMirrorTex, toneMapped: false });

  const rearGroup = new THREE.Group();
  rearGroup.position.set(0, 1.37, -0.44);
  const rearStem = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.11, 0.028), dashMat);
  rearStem.position.set(0, 0.08, -0.02);
  rearGroup.add(rearStem);
  const rearBezel = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.115, 0.032), dashMat);
  rearGroup.add(rearBezel);
  const rearFrameRim = new THREE.Mesh(new THREE.BoxGeometry(0.362, 0.098, 0.034), carbonMat);
  rearGroup.add(rearFrameRim);
  const rearGlass = new THREE.Mesh(createMirroredPlaneGeo(0.35, 0.088), rearMirrorMat);
  rearGlass.position.z = 0.019;
  rearGroup.add(rearGlass);
  group.add(rearGroup);

  const leftWing = new THREE.Group();
  leftWing.position.set(-0.74, 0.92, -0.62);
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
  rightWing.position.set(0.74, 0.92, -0.62);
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
  }) => {
    const ctx = dashCtx;
    ctx.fillStyle = '#060a12';
    ctx.fillRect(0, 0, 256, 96);

    ctx.strokeStyle = params.flowTier >= 3 ? '#22d3ee' : params.flowTier >= 2 ? '#a855f7' : '#1e293b';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 252, 92);

    // Segmented retro JDM LED RPM bar across the top
    const rpmSegs = 22;
    const filled = Math.round(Math.min(1, params.rpm / 9.2) * rpmSegs);
    for (let i = 0; i < rpmSegs; i++) {
      const x = 14 + i * 10.5;
      if (i < filled) {
        ctx.fillStyle = i >= 17 ? '#ef4444' : i >= 13 ? '#facc15' : '#38bdf8';
      } else {
        ctx.fillStyle = '#172033';
      }
      const barH = 12 + Math.floor(i * 0.45);
      ctx.fillRect(x, 28 - barH, 8, barH);
    }

    // Center digital Speedometer
    ctx.fillStyle = params.isBoosting
      ? params.flowTier >= 3
        ? '#22d3ee'
        : '#fb923c'
      : '#e0f2fe';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(kmhToMph(params.speedKmh)).padStart(3, '0'), 128, 66);
    ctx.fillStyle = params.flowTier > 0 ? '#a855f7' : '#64748b';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(params.flowTier > 0 ? FLOW_TIER_LABELS[params.flowTier] : 'MPH', 128, 82);

    // Left: Gear box
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(18, 42, 42, 38);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 42, 42, 38);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(String(params.gear), 39, 70);

    // Right: NOS + Overcharge bar
    ctx.fillStyle = params.nos > 100 ? '#22d3ee' : '#64748b';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(params.isBoosting ? 'BOOST!' : params.nos > 100 ? 'OVER+' : 'NOS', 184, 52);
    ctx.fillStyle = '#172033';
    ctx.fillRect(184, 58, 56, 12);
    const fillFrac = Math.min(1, params.nos / Math.max(100, params.maxNos));
    ctx.fillStyle = params.nos > 100 ? '#22d3ee' : params.isBoosting ? '#f97316' : '#38bdf8';
    ctx.fillRect(184, 58, Math.round(fillFrac * 56), 12);

    if (params.hazardsOn && params.hazardBlink) {
      ctx.fillStyle = '#4ade80';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('◀', 76, 56);
      ctx.fillText('▶', 176, 56);
    }
    if (params.highBeamsOn) {
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('HI-BEAM', 184, 83);
    }

    hazardBtnMat.color.setHex(params.hazardsOn && params.hazardBlink ? 0xff2222 : 0x5c1111);
    dashTexture.needsUpdate = true;
  };

  // Live In-Car JDM GPS Traffic Radar Renderer!
  const updateGpsMap = (params: {
    player: PlayerPhysicsState;
    npcs: NpcVehicle[];
    remoteRacers: RemoteRacerState[];
    selfId: string;
    zoneLabel: string;
    mapId?: MapId;
    oncomingTraffic?: boolean;
  }) => {
    const ctx = gpsCtx;
    const W = gpsCanvas.width;
    const H = gpsCanvas.height;
    const mapId = params.mapId ?? 'shuto_c1';
    const oncomingOn = Boolean(params.oncomingTraffic);

    ctx.fillStyle = '#070e1c';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#0f1c33';
    for (let gy = 18; gy < H; gy += 16) {
      ctx.fillRect(0, gy, W, 1);
    }
    for (let gx = 16; gx < W; gx += 16) {
      ctx.fillRect(gx, 16, 1, H - 16);
    }

    const player = params.player;
    const playerZ = player.z;
    const baseCurve = roadCurveOffset(playerZ, mapId);
    const roadWpx = oncomingOn ? 50 : 62;
    const centerShiftX = oncomingOn ? 11 : 0;
    const playerScreenY = Math.round(H * 0.74);
    const metersPerPx = 1.65;

    const toMapX = (roadX: number, worldZ: number) => {
      const curveDelta = (roadCurveOffset(worldZ, mapId) - baseCurve) * 0.56;
      const normX = roadX / HIGHWAY_CONFIG.ROAD_HALF_WIDTH;
      return Math.round(W * 0.5 + centerShiftX + curveDelta + normX * (roadWpx * 0.48));
    };
    const toMapY = (worldZ: number) => {
      const dz = worldZ - playerZ;
      return Math.round(playerScreenY - dz / metersPerPx);
    };

    // Draw dynamic 3..5 lane curved highway ribbon (+ optional 2-lane oncoming side!)
    for (let py = 16; py < H; py += 2) {
      const worldZ = playerZ + (playerScreenY - py) * metersPerPx;
      const bounds = getRoadBoundsAtZ(worldZ, mapId);
      const leftX = toMapX(bounds.leftEdgeX, worldZ);
      const rightX = toMapX(bounds.rightEdgeX, worldZ);
      const curWidth = Math.max(10, rightX - leftX);

      if (oncomingOn) {
        const oncOuterX = toMapX(-18.0, worldZ);
        const oncInnerX = toMapX(-10.8, worldZ);
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(oncOuterX - 2, py, Math.max(4, oncInnerX - oncOuterX) + 2, 2);
        ctx.fillStyle = '#251526';
        ctx.fillRect(oncOuterX, py, Math.max(4, oncInnerX - oncOuterX), 2);
        // Center separator divider bar
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(oncInnerX, py, Math.max(2, leftX - oncInnerX), 2);
      }

      ctx.fillStyle = bounds.isNarrowing ? '#f59e0b' : '#38bdf8';
      ctx.fillRect(leftX - (oncomingOn ? 0 : 2), py, curWidth + (oncomingOn ? 2 : 4), 2);

      ctx.fillStyle = '#1b273d';
      ctx.fillRect(leftX, py, curWidth, 2);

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

    // NPC vehicles (regular red, oncoming bright white/cyan headlights!)
    for (let i = 0; i < params.npcs.length; i++) {
      const npc = params.npcs[i];
      const my = toMapY(npc.z);
      if (my < 14 || my > H + 6) continue;
      const mx = toMapX(npc.x, npc.z);
      const h =
        npc.type === 'semi_truck' ? 10 : npc.type === 'bus' ? 9 : npc.type === 'box_truck' || npc.type === 'flatbed_truck' ? 7 : 5;
      ctx.fillStyle = '#050912';
      ctx.fillRect(mx - 3, my - Math.floor(h / 2) - 1, 6, h + 2);
      ctx.fillStyle = npc.isOncoming ? '#f8fafc' : npc.isBraking ? '#ff5252' : '#ef4444';
      ctx.fillRect(mx - 2, my - Math.floor(h / 2), 4, h);
    }

    // Multiplayer rivals
    for (let i = 0; i < params.remoteRacers.length; i++) {
      const r = params.remoteRacers[i];
      if (r.id === params.selfId) continue;
      const my = toMapY(r.z);
      if (my < 14 || my > H + 6) continue;
      const mx = toMapX(r.x, r.z);
      ctx.fillStyle = '#050912';
      ctx.fillRect(mx - 3, my - 4, 6, 8);
      ctx.fillStyle = r.tagColor || '#facc15';
      ctx.fillRect(mx - 2, my - 3, 4, 6);
    }

    // Player chevron
    const px = toMapX(player.x, playerZ);
    const py = playerScreenY;
    ctx.fillStyle = '#050912';
    ctx.fillRect(px - 4, py - 5, 8, 10);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(px - 3, py - 2, 6, 6);
    ctx.fillRect(px - 2, py - 4, 4, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px - 1, py - 5, 2, 5);

    // Top JDM GPS Header bar
    ctx.fillStyle = '#0a1628';
    ctx.fillRect(0, 0, W, 16);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 15, W, 1);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('GPS', 4, 11);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(params.zoneLabel.replace('-LANE ', 'L ').slice(0, 12), W - 4, 11);

    gpsTexture.needsUpdate = true;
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
    setCarColor: (model: PlayerCarModel, paintHex?: string, role?: PlayerRole) => {
      const p = PLAYER_CAR_PRESETS[model] ?? PLAYER_CAR_PRESETS.r32_blue;
      paintMat.color.set(role === 'cop' ? '#f8fafc' : paintHex || p.bodyHex);
    },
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
