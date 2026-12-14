import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { computeAdjacentLaneSafety } from './blindSpotRadar';
import { buildJdmCockpit, CockpitRig } from './cockpitFactory';
import {
  FIRST_PERSON_MAX_LOOK_YAW,
  THIRD_PERSON_MAX_LOOK_YAW,
  getRotatedNpcExtents,
  resolveRivalTrafficAvoidance,
  stepCockpitLookAngle,
} from './physics';
import {
  createBarricadeStripeTexture,
  createBuildingFacadeTexture,
  createConcreteJerseyDividerTexture,
  createGantrySignTexture,
  createGoreHatchTexture,
  createGuardrailWallTexture,
  createNeonSignTexture,
  createSkyBackdropTexture,
  createWetHighwayRoadTexture,
} from './pixelTextures';
import {
  HIGHWAY_GANTRY_PHASE_Z,
  HIGHWAY_GANTRY_SPACING,
  HIGHWAY_SEGMENT_LENGTH,
  ONCOMING_MEDIAN_CENTER_X,
  RoadHazardOptions,
  getRoadBoundsAtZ,
  getRoadHazardAtZ,
} from './roadLayout';
import {
  CameraMode,
  DEFAULT_GRAPHICS_SETTINGS,
  GraphicsSettings,
  HIGHWAY_CONFIG,
  KrillionShrimpPickup,
  MapId,
  NPC_DIMENSIONS,
  NpcVehicle,
  PLAYER_DIMENSIONS,
  PixelResolution,
  PlayerCarCustomization,
  PlayerCarModel,
  PlayerPhysicsState,
  PlayerRole,
  RemoteRacerState,
  ScorePopupEvent,
  SmokeCloudZone,
  SpikeStripHazard,
  WeatherPreset,
  createDefaultCustomization,
  laneToX,
  roadCurveOffset,
  roadCurveSlope,
  roadElevationAtZ,
  roadPitchSlopeAtZ,
} from './types';
import { getJctForkBranches, getTollGateBarriersAtZ } from './modes';
import { freezeStaticSubtree, mergeStaticGroupMeshes } from './meshOptimizer';
import { buildJdmPlayerCar, buildProceduralNpcVehicle, disposeVehicleRig, VehicleRig } from './vehicleFactory';
import { WEATHER_PRESETS } from './weatherPresets';

export interface SceneRenderState {
  phase: 'title' | 'playing' | 'paused' | 'gameover';
  player: PlayerPhysicsState;
  playerCarModel: PlayerCarModel;
  playerCustomization?: PlayerCarCustomization;
  playerRole?: PlayerRole;
  mapId?: MapId;
  oncomingTraffic?: boolean;
  roadSplitsEnabled?: boolean;
  jctBranchingEnabled?: boolean;
  constructionZonesEnabled?: boolean;
  rideHeightOffset?: number;
  cameraMode: CameraMode;
  lookDir: -1 | 0 | 1; // Q / E 360-degree quick-look in chase & cockpit modes
  npcs: NpcVehicle[];
  remoteRacers: RemoteRacerState[];
  popups: ScorePopupEvent[];
  weather: WeatherPreset;
  resolution: PixelResolution;
  graphics?: GraphicsSettings;
  showroomMode?: boolean;
  showroomYaw?: number;
  showroomPitch?: number;
  elapsedSec: number;
  trauma: number;
  selfId: string;
  roadZoneLabel: string;
  speedTrapFlashAlpha: number;
  lightningAlpha?: number;
  heliActive?: boolean;
  heliSpotX?: number;
  heliSpotZ?: number;
  empPulseAlpha?: number;
  pitRamActive?: boolean;
  spikeStrips?: SpikeStripHazard[];
  smokeClouds?: SmokeCloudZone[];
  crownHolderId?: string;
  krillionShrimp?: KrillionShrimpPickup | null;
  spectateTarget?: { id: string; x: number; z: number; yaw: number; speedKmh: number } | null;
}

interface RoadSegment {
  group: THREE.Group;
  leftWall: THREE.Mesh;
  rightWall: THREE.Mesh;
  leftShoulderMask: THREE.Mesh;
  rightShoulderMask: THREE.Mesh;
  leftHazardBeacon: THREE.Mesh;
  rightHazardBeacon: THREE.Mesh;
  oncomingDeckGroup: THREE.Group;
  upperViaductGroup: THREE.Group;
  lampPoleGroup: THREE.Group;
  leftLampGroup: THREE.Group;
  leftLampFooting: THREE.Mesh;
  leftLampOncomingArm: THREE.Mesh;
  leftLampOncomingBulb: THREE.Mesh;
  tunnelShell: THREE.Group;
  bridgeTowers: THREE.Group;
  bridgeLeftPylon: THREE.Mesh;
  bridgeLeftAccent: THREE.Mesh;
  crossingOverpass: THREE.Group;
  overpassLeftPier: THREE.Mesh;
  overpassMedianPier: THREE.Mesh;
  crossingCarLights: THREE.Group;
  underpassDeck: THREE.Group;
  underpassCarLights: THREE.Group;
  tollArch: THREE.Group;
  tollLeftCol: THREE.Mesh;
  tollLaneArms: Array<{
    lane: number;
    armPivot: THREE.Group;
    armMesh: THREE.Mesh;
    lightMat: THREE.MeshBasicMaterial;
  }>;
  forkDividerGroup: THREE.Group;
  forkGorePlane: THREE.Mesh;
  forkBarrierGroup: THREE.Group;
  forkLeftRail: THREE.Group;
  forkRightRail: THREE.Group;
  forkNoseGroup: THREE.Group;
  forkSignBoard: THREE.Mesh;
  constructionGroup: THREE.Group;
  constructionArrowGroup: THREE.Group;
  constructionArrowMat: THREE.MeshBasicMaterial;
  slotIndex: number;
  lastWorldSegIdx: number;
  lastMapId: MapId | '';
  lastOncoming: boolean;
  lastSplitsOn: boolean;
  lastConstructionOn: boolean;
  showOverpass: boolean;
  showUnderpass: boolean;
}

interface GantryProp {
  group: THREE.Group;
  leftPillar: THREE.Mesh;
  leftPlinth: THREE.Mesh;
  slotIndex: number;
}

interface BuildingProp {
  group: THREE.Group;
  side: -1 | 1;
  offsetX: number;
  baseZ: number;
}

interface Particle {
  active: boolean;
  hidden: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
}

const RES_DIMENSIONS: Record<PixelResolution, [number, number]> = {
  '16bit': [640, 360],
  '32bit': [1024, 576],
  crisp: [1366, 768],
  fhd: [1920, 1080],
  native: [1920, 1080],
};

interface RemoteRigEntry {
  rig: VehicleRig;
  buildKey: string;
  smoothX: number;
  smoothZ: number;
  smoothYaw: number;
  smoothSpeedKmh: number;
  avoidOffsetX: number;
  lastServerX: number;
  lastServerZ: number;
  lastPacketSec: number;
  initialized: boolean;
}

function makeCarBuildKey(
  model: PlayerCarModel,
  custom?: PlayerCarCustomization,
  role: PlayerRole = 'racer',
  detailMode: 'showroom' | 'gameplay' = 'gameplay',
  variantHint?: string
): string {
  const c = custom ?? createDefaultCustomization(model);
  return `${detailMode}|${model}|${role}|${variantHint ?? ''}|${c.paintHex}|${c.accentHex}|${c.livery}|${c.spoiler}|${c.wheels}|${c.underglowHex}|${c.flameColor}|${c.bodyKit}|${c.hoodStyle}|${c.roofStyle}|${c.exhaustStyle}|${c.headlightTint}|${c.stance}|${c.windowTint}`;
}

function makeNpcSpecSignature(spec: NpcVehicle['spec']): string {
  return `${spec.type}|${spec.bodyHex}|${spec.accentHex}|${spec.roofHex}|${spec.livery}|${spec.spoiler}|${spec.roofAccessory}|${spec.taillightStyle}|${spec.wheelStyle}|${spec.plateCode}`;
}

const MAX_NPC_RIG_POOL = 28;
const SEGMENT_LENGTH = HIGHWAY_SEGMENT_LENGTH;
const SEGMENT_COUNT = 40;
const GANTRY_SPACING = HIGHWAY_GANTRY_SPACING;
const GANTRY_COUNT = 6;
const BUILDING_SPAN = 640;
const BUILDING_COUNT = 36;
const MAX_PARTICLES = 180;

// Scratch objects outside render loop (zero GC)
const _projVec = new THREE.Vector3();
const _dummyMat = new THREE.Matrix4();
const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3();
const _tmpColor = new THREE.Color();

function createClosedShoulderTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#141925';
  ctx.fillRect(0, 0, 64, 64);

  // Diagonal yellow/orange highway closure chevron hatch stripes
  ctx.fillStyle = '#f59e0b';
  for (let i = -64; i < 128; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 7, 0);
    ctx.lineTo(i - 57, 64);
    ctx.lineTo(i - 64, 64);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(12, 17, 28, 0.55)';
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createVolumetricBeamTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0.0, 'rgba(235, 248, 255, 0.72)');
  grad.addColorStop(0.22, 'rgba(186, 230, 253, 0.42)');
  grad.addColorStop(0.62, 'rgba(125, 211, 252, 0.14)');
  grad.addColorStop(1.0, 'rgba(56, 189, 248, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ShutoScene {
  public readonly isSoftwareGl: boolean;
  private container: HTMLElement;
  private overlayCanvas: HTMLCanvasElement;
  private overlayCtx: CanvasRenderingContext2D;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;

  // Working First-Person Cockpit + Unified Single-Pass Panoramic Rear Mirror RenderTarget!
  private cockpitRig: CockpitRig;
  private unifiedMirrorTarget: THREE.WebGLRenderTarget;
  private unifiedMirrorCam: THREE.PerspectiveCamera;
  private mirrorFrameCounter = 0;
  private mirrorsPrimed = false;
  private lastDashUpdateSec = -1;
  private lastDashRadarUpdateSec = -1;
  private lastWindshieldHudUpdateSec = -1;
  private smoothLookAngle = 0;

  // Real 3D High-Beam Lighting Rig + Boost Afterburner PointLight + Cop Strobe Light!
  private highBeamGroup: THREE.Group;
  private headlightSpot: THREE.SpotLight;
  private headlightTarget: THREE.Object3D;
  private highBeamSplashLight: THREE.PointLight;
  private boostLight: THREE.PointLight;
  private copStrobeLight: THREE.PointLight;
  private beamTex: THREE.CanvasTexture;
  private heliSpotlightGroup: THREE.Group;
  private heliSpotLight: THREE.PointLight;
  private empRingMesh: THREE.Mesh;
  private empRingMat: THREE.MeshBasicMaterial;
  private pitRamAuraMesh: THREE.Mesh;
  private pitRamAuraMat: THREE.MeshBasicMaterial;
  private constructionArrowMatShared: THREE.MeshBasicMaterial;
  private spikeStripPool: Array<{ group: THREE.Group; beaconMat: THREE.MeshBasicMaterial }> = [];
  private smokeCloudPool: Array<{ group: THREE.Group; mat: THREE.MeshBasicMaterial }> = [];
  private crownMesh: THREE.Group;
  private krillionShrimpGroup: THREE.Group;
  private krillionShrimpXrayGroup: THREE.Group;
  private krillionShrimpXrayMat: THREE.MeshBasicMaterial;
  private krillionShrimpRingMat: THREE.MeshBasicMaterial;
  private smashedTollKeys = new Set<string>();
  private forkBranchSignMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private defaultForkSignMat: THREE.MeshBasicMaterial | null = null;
  private lastRenderMapId: MapId | '' = '';
  private mapTransitionElevOffset = 0;

  private skyMesh: THREE.Mesh;
  private skyMat: THREE.MeshBasicMaterial;
  private roadMat: THREE.MeshStandardMaterial;
  private lampBulbMat: THREE.MeshBasicMaterial;
  private closedShoulderMat: THREE.MeshStandardMaterial;
  private hazardBeaconMat: THREE.MeshBasicMaterial;

  private roadSegments: RoadSegment[] = [];
  private gantries: GantryProp[] = [];
  private buildings: BuildingProp[] = [];

  private playerRig: VehicleRig;
  private currentPlayerBuildKey: string;
  private npcRigs = new Map<number, VehicleRig>();
  private npcRigSpecKey = new Map<number, string>();
  private npcRigPool = new Map<string, VehicleRig[]>();
  private npcRigPoolOrder: string[] = [];
  private npcRigPoolCount = 0;
  private remoteRigs = new Map<string, RemoteRigEntry>();
  private activeNpcIds = new Set<number>();
  private activeRemoteIds = new Set<string>();
  private mirrorHiddenObjects: THREE.Object3D[] = [];
  private forwardHiddenObjects: THREE.Object3D[] = [];
  private drawCallReportCounter = 0;
  private overlayWasEmpty = true;

  // Cached offscreen radial speed vignette (rebuilt only on resize or flame palette change -> zero per-frame gradient churn)
  private vignetteCanvas: HTMLCanvasElement | null = null;
  private vignetteKey = '';

  // Pooled particle InstancedMesh
  private particleMesh: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private particleCursor = 0;

  // 2D pixel rain drops (chase/exterior when rain effects are enabled)
  private rainDrops: RainDrop[] = [];

  // Procedural branching sky lightning bolts for Thunder Storm mode
  private prevLightningAlpha = 0;
  private activeLightningBolt: {
    mainPath: Array<{ x: number; y: number }>;
    branches: Array<Array<{ x: number; y: number }>>;
    originX: number;
  } | null = null;

  private currentWeather: WeatherPreset = 'midnight_neon';
  private currentResolution: PixelResolution = '32bit';
  private currentViewDistance: GraphicsSettings['viewDistance'] = 'far';
  private currentReflections: GraphicsSettings['reflections'] = 'high';
  private currentEyeComfort = false;
  private currentAntialias = false;
  private camX = 0;
  private camY = 2.54;
  private camRoll = 0;
  private camFov = 63;
  private prevPhase: SceneRenderState['phase'] = 'title';
  private smoothBasePitch = 0;
  private smoothLookElev = 0;

  // Interactive 3D Underground Tuner Bay Showroom!
  private showroomGroup: THREE.Group;
  private showroomRingMat: THREE.MeshBasicMaterial;
  private showroomKeyLight: THREE.SpotLight;
  private showroomSpotTarget: THREE.Object3D;
  private showroomRimLight: THREE.PointLight;
  private showroomFillLight: THREE.PointLight;
  private showroomLightsAttached = false;
  private showroomBgColor = new THREE.Color(0x070b14);
  private wasInShowroom = false;

  private disposed = false;

  constructor(
    container: HTMLElement,
    overlayCanvas: HTMLCanvasElement,
    initialModel: PlayerCarModel,
    initialWeather: WeatherPreset,
    initialResolution: PixelResolution,
    initialAntialias: boolean = false
  ) {
    this.container = container;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext('2d')!;
    this.currentAntialias = Boolean(initialAntialias);

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = this.createWebGLRenderer(this.currentAntialias, WEATHER_PRESETS[initialWeather].exposure);

    const canvas = this.renderer.domElement;
    container.innerHTML = '';
    container.appendChild(canvas);

    this.scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.08, 1450);
    this.camera.position.set(0, 2.65, 6.4);

    // 3-point atmospheric lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x5ca4e6, 0x1a1228, 1.05);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffd9a8, 1.45);
    this.keyLight.position.set(18, 36, 22);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 0.95);
    this.rimLight.position.set(-22, 16, -32);
    this.scene.add(this.rimLight);

    // Sky backdrop plane (scaled for extended Ultra view distance!)
    const wCfg = WEATHER_PRESETS[initialWeather];
    this.skyMat = new THREE.MeshBasicMaterial({
      map: createSkyBackdropTexture(wCfg.skyTop, wCfg.skyMid, wCfg.skyHorizon),
      fog: false,
      depthWrite: false,
    });
    this.skyMesh = new THREE.Mesh(new THREE.PlaneGeometry(1950, 760), this.skyMat);
    this.skyMesh.position.set(0, 140, -920);
    this.skyMesh.renderOrder = -10;
    this.scene.add(this.skyMesh);

    this.roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: createWetHighwayRoadTexture(wCfg.roadTint, wCfg.reflectionTintA, wCfg.reflectionTintB),
      roughness: 0.42,
      metalness: 0.26,
    });
    this.lampBulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(wCfg.lampGlow) });
    this.closedShoulderMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: createClosedShoulderTexture(),
      roughness: 0.75,
      metalness: 0.1,
    });
    this.hazardBeaconMat = new THREE.MeshBasicMaterial({
      color: 0xff8c00,
      toneMapped: false,
    });
    this.constructionArrowMatShared = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      toneMapped: false,
    });

    this.buildHighwaySegments();
    this.buildOverheadGantries();
    this.buildTokyoSkyline();

    // Dedicated Tokyo Underground Tuner Bay 3D Showroom (shown when Garage is open!)
    const builtShowroom = this.buildShowroomBay();
    this.showroomGroup = builtShowroom.group;
    this.showroomRingMat = builtShowroom.ringMat;
    this.showroomKeyLight = builtShowroom.keyLight;
    this.showroomSpotTarget = builtShowroom.spotTarget;
    this.showroomRimLight = builtShowroom.rimLight;
    this.showroomFillLight = builtShowroom.fillLight;
    this.showroomGroup.visible = false;
    this.scene.add(this.showroomGroup);
    // Keep showroom lights detached from this.scene during highway driving (cuts 3 dynamic lights from every PBR shader!)

    // Player exterior JDM car (starts in fast gameplay detail mode; switches to 3D concave rims in Showroom!)
    const defaultCustom = createDefaultCustomization(initialModel);
    this.currentPlayerBuildKey = makeCarBuildKey(initialModel, defaultCustom, 'racer', 'gameplay');
    this.playerRig = buildJdmPlayerCar(initialModel, defaultCustom, 'racer', 'gameplay');
    this.scene.add(this.playerRig.group);

    // Real 3D High-Beam SpotLight + Near Bounce PointLight + NOS Afterburner + Police Strobe PointLights!
    this.headlightTarget = new THREE.Object3D();
    this.headlightTarget.position.set(0, 0.9, -48);
    this.scene.add(this.headlightTarget);

    this.headlightSpot = new THREE.SpotLight(0xeef8ff, 5.5, 165, 0.56, 0.52, 1.05);
    this.headlightSpot.position.set(0, 0.92, -1.7);
    this.headlightSpot.target = this.headlightTarget;
    this.scene.add(this.headlightSpot);

    this.highBeamSplashLight = new THREE.PointLight(0xdff4ff, 0, 52, 1.35);
    this.highBeamSplashLight.position.set(0, 1.45, -15);
    this.scene.add(this.highBeamSplashLight);

    this.boostLight = new THREE.PointLight(0xff7722, 0, 24, 1.5);
    this.boostLight.position.set(0, 0.75, 3.2);
    this.scene.add(this.boostLight);

    this.copStrobeLight = new THREE.PointLight(0xff1e27, 0, 38, 1.4);
    this.copStrobeLight.position.set(0, 2.2, 0);
    this.scene.add(this.copStrobeLight);

    // Police Helicopter Sweeping Spotlight Cone (Heat 4-5★)
    this.heliSpotlightGroup = new THREE.Group();
    const heliConeGeo = new THREE.CylinderGeometry(0.45, 3.6, 22, 16, 1, true);
    const heliConeMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const heliCone = new THREE.Mesh(heliConeGeo, heliConeMat);
    heliCone.position.set(0, 11.2, 0);
    this.heliSpotlightGroup.add(heliCone);
    const heliPoolGeo = new THREE.CircleGeometry(3.75, 20);
    heliPoolGeo.rotateX(-Math.PI / 2);
    const heliPoolMat = new THREE.MeshBasicMaterial({
      color: 0xf0f9ff,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const heliPool = new THREE.Mesh(heliPoolGeo, heliPoolMat);
    heliPool.position.set(0, 0.08, 0);
    this.heliSpotlightGroup.add(heliPool);
    this.heliSpotLight = new THREE.PointLight(0xe0f2fe, 0, 34, 1.3);
    this.heliSpotLight.position.set(0, 4.5, 0);
    this.heliSpotlightGroup.add(this.heliSpotLight);
    this.heliSpotlightGroup.visible = false;
    this.scene.add(this.heliSpotlightGroup);

    // Cop Tactical EMP Shockwave Ring & Pit Ram Surge Aura
    this.empRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const empRingGeo = new THREE.RingGeometry(0.85, 1.15, 28);
    empRingGeo.rotateX(-Math.PI / 2);
    this.empRingMesh = new THREE.Mesh(empRingGeo, this.empRingMat);
    this.empRingMesh.position.y = 0.25;
    this.empRingMesh.visible = false;
    this.scene.add(this.empRingMesh);

    this.pitRamAuraMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const ramAuraGeo = new THREE.BoxGeometry(2.3, 0.55, 1.3);
    this.pitRamAuraMesh = new THREE.Mesh(ramAuraGeo, this.pitRamAuraMat);
    this.pitRamAuraMesh.position.set(0, 0.52, -2.25);
    this.pitRamAuraMesh.visible = false;
    this.scene.add(this.pitRamAuraMesh);

    // 4-5★ Police Single-Lane Spike Strip Pool (metallic lattice + spikes + flashing warning beacons)
    const spikeBaseGeo = new THREE.BoxGeometry(3.15, 0.08, 0.62);
    const spikeToothGeo = new THREE.ConeGeometry(0.06, 0.24, 4);
    const spikeBeaconGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    const spikeBaseMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.72,
      roughness: 0.35,
    });
    const spikeToothMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.9,
      roughness: 0.18,
    });
    const spikeProtectedGeos = new Set<THREE.BufferGeometry>([
      spikeBaseGeo,
      spikeToothGeo,
      spikeBeaconGeo,
    ]);
    for (let s = 0; s < 4; s++) {
      const sg = new THREE.Group();
      const base = new THREE.Mesh(spikeBaseGeo, spikeBaseMat);
      base.position.y = 0.05;
      sg.add(base);
      for (let t = -5; t <= 5; t++) {
        const tooth = new THREE.Mesh(spikeToothGeo, spikeToothMat);
        tooth.position.set(t * 0.27, 0.19, t % 2 === 0 ? -0.1 : 0.1);
        sg.add(tooth);
      }
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2244, toneMapped: false });
      for (const bx of [-1.62, 1.62]) {
        const beacon = new THREE.Mesh(spikeBeaconGeo, beaconMat);
        beacon.position.set(bx, 0.16, 0);
        sg.add(beacon);
      }
      mergeStaticGroupMeshes(sg, { protectedGeometries: spikeProtectedGeos });
      sg.visible = false;
      this.scene.add(sg);
      this.spikeStripPool.push({ group: sg, beaconMat });
    }

    // Robber Smoke Screen 3D Cloud Pool (billowing low-poly pixel smoke puffs)
    const smokePuffGeo = new THREE.DodecahedronGeometry(1.15, 0);
    const smokeProtectedGeos = new Set<THREE.BufferGeometry>([smokePuffGeo]);
    for (let sc = 0; sc < 40; sc++) {
      const scg = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0xcbd5e1,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
      });
      const offsets: Array<[number, number, number, number]> = [
        [0, 1.05, 0, 1.15],
        [-1.15, 0.85, 0.45, 0.92],
        [1.15, 0.9, -0.35, 0.95],
        [0.25, 1.65, -0.2, 0.85],
      ];
      for (const [ox, oy, oz, scScale] of offsets) {
        const puff = new THREE.Mesh(smokePuffGeo, mat);
        puff.position.set(ox, oy, oz);
        puff.scale.setScalar(scScale);
        scg.add(puff);
      }
      mergeStaticGroupMeshes(scg, { protectedGeometries: smokeProtectedGeos });
      scg.visible = false;
      this.scene.add(scg);
      this.smokeCloudPool.push({ group: scg, mat });
    }

    // Crown / Tag Mode Floating 3D Golden Pixel Crown!
    this.crownMesh = new THREE.Group();
    const crownGoldMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, toneMapped: false });
    const crownGemMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
    const crownBand = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.24, 1.05), crownGoldMat);
    crownBand.position.y = 0.12;
    this.crownMesh.add(crownBand);
    for (const [px, pz] of [
      [-0.44, -0.44],
      [0.44, -0.44],
      [-0.44, 0.44],
      [0.44, 0.44],
      [0, -0.46],
      [0, 0.46],
    ] as const) {
      const prong = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.18), crownGoldMat);
      prong.position.set(px, 0.44, pz);
      this.crownMesh.add(prong);
    }
    const crownGem = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), crownGemMat);
    crownGem.position.set(0, 0.14, 0.52);
    this.crownMesh.add(crownGem);
    mergeStaticGroupMeshes(this.crownMesh);
    this.crownMesh.scale.setScalar(0.76);
    this.crownMesh.visible = false;
    this.scene.add(this.crownMesh);

    // Krillion Road Shrimp Powerup (hovering spinning voxel shrimp + subtle X-Ray outline visible through cars)
    this.krillionShrimpGroup = new THREE.Group();
    const shrimpBodyMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, toneMapped: false });
    const shrimpHighlightMat = new THREE.MeshBasicMaterial({ color: 0xfb7185, toneMapped: false });
    const shrimpTailMat = new THREE.MeshBasicMaterial({ color: 0xfda4af, toneMapped: false });
    const shrimpEyeMat = new THREE.MeshBasicMaterial({ color: 0x090d16 });
    const shrimpParts: Array<[number, number, number, number, number, number, THREE.Material]> = [
      [0, 0.45, 0.12, 0.55, 0.36, 0.72, shrimpBodyMat],
      [0, 0.22, -0.35, 0.46, 0.36, 0.56, shrimpHighlightMat],
      [0, -0.1, -0.45, 0.38, 0.32, 0.52, shrimpBodyMat],
      [0, -0.35, -0.1, 0.34, 0.26, 0.56, shrimpHighlightMat],
      [0, -0.45, 0.35, 0.52, 0.14, 0.36, shrimpTailMat], // tail fan
      [-0.18, 0.56, 0.48, 0.12, 0.12, 0.12, shrimpEyeMat], // eyes
      [0.18, 0.56, 0.48, 0.12, 0.12, 0.12, shrimpEyeMat],
      [-0.14, 0.78, 0.52, 0.06, 0.42, 0.06, shrimpTailMat], // antennae
      [0.14, 0.78, 0.52, 0.06, 0.42, 0.06, shrimpTailMat],
    ];
    for (const [px, py, pz, sx, sy, sz, mat] of shrimpParts) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      m.position.set(px, py, pz);
      this.krillionShrimpGroup.add(m);
    }
    this.krillionShrimpRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const shrimpRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.32, 24), this.krillionShrimpRingMat);
    shrimpRing.rotation.x = -Math.PI / 2;
    shrimpRing.position.y = -0.82;
    this.krillionShrimpGroup.add(shrimpRing);
    this.krillionShrimpGroup.scale.setScalar(1.38);
    this.krillionShrimpGroup.visible = false;
    this.scene.add(this.krillionShrimpGroup);

    // X-Ray silhouette (depthTest: false) so a slight glowing outline of the shrimp shows through cars within range
    this.krillionShrimpXrayGroup = new THREE.Group();
    this.krillionShrimpXrayMat = new THREE.MeshBasicMaterial({
      color: 0xfb7185,
      wireframe: true,
      transparent: true,
      opacity: 0.34,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    for (const [px, py, pz, sx, sy, sz] of shrimpParts.slice(0, 5)) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx * 1.08, sy * 1.08, sz * 1.08), this.krillionShrimpXrayMat);
      m.position.set(px, py, pz);
      m.renderOrder = 99;
      this.krillionShrimpXrayGroup.add(m);
    }
    this.krillionShrimpXrayGroup.scale.setScalar(1.38);
    this.krillionShrimpXrayGroup.renderOrder = 99;
    this.krillionShrimpXrayGroup.visible = false;
    this.scene.add(this.krillionShrimpXrayGroup);

    // 3D Volumetric High-Beam Mist Cones (shine up through the rainy air onto cars & walls, not flat on road!)
    this.highBeamGroup = new THREE.Group();
    this.beamTex = createVolumetricBeamTexture();

    const outerConeMat = new THREE.MeshBasicMaterial({
      map: this.beamTex,
      color: 0xdcf4ff,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const innerConeMat = new THREE.MeshBasicMaterial({
      map: this.beamTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const groundSplashMat = new THREE.MeshBasicMaterial({
      map: this.beamTex,
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    // Open-ended cones pointing forward (-Z): top radius at headlight, wide radius out in rain
    const outerConeGeo = new THREE.CylinderGeometry(0.14, 2.65, 38, 10, 1, true);
    outerConeGeo.rotateX(Math.PI / 2);
    const innerConeGeo = new THREE.CylinderGeometry(0.08, 1.10, 26, 8, 1, true);
    innerConeGeo.rotateX(Math.PI / 2);
    const groundGeo = new THREE.PlaneGeometry(6.0, 42);
    groundGeo.rotateX(-Math.PI / 2);

    for (const bx of [-0.72, 0.72]) {
      const outer = new THREE.Mesh(outerConeGeo, outerConeMat);
      outer.position.set(bx, 0.90, -21.4);
      outer.rotation.x = 0.025;
      outer.rotation.y = bx < 0 ? 0.032 : -0.032;
      this.highBeamGroup.add(outer);

      const inner = new THREE.Mesh(innerConeGeo, innerConeMat);
      inner.position.set(bx, 0.78, -15.4);
      inner.rotation.x = 0.012;
      inner.rotation.y = bx < 0 ? 0.024 : -0.024;
      this.highBeamGroup.add(inner);
    }

    const groundSplash = new THREE.Mesh(groundGeo, groundSplashMat);
    groundSplash.position.set(0, 0.06, -22.5);
    this.highBeamGroup.add(groundSplash);
    mergeStaticGroupMeshes(this.highBeamGroup, {
      protectedGeometries: new Set([outerConeGeo, innerConeGeo, groundGeo]),
    });

    this.highBeamGroup.visible = false;
    this.scene.add(this.highBeamGroup);

    // Unified Single-Pass Panoramic Rear Mirror RenderTarget (sliced cleanly across left/rear/right mirrors via UVs!)
    const rtOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      depthBuffer: true,
      stencilBuffer: false,
      colorSpace: THREE.SRGBColorSpace,
    };
    const mirrorW = this.isSoftwareGl ? 512 : 1024;
    const mirrorH = this.isSoftwareGl ? 112 : 224;

    this.unifiedMirrorTarget = new THREE.WebGLRenderTarget(mirrorW, mirrorH, rtOpts);
    this.unifiedMirrorTarget.texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());

    // Ultra-wide panoramic rear camera (vFOV=42°, aspect=4.571 -> ~120.6° total hFOV covering rear + both blind-spot lanes!)
    this.unifiedMirrorCam = new THREE.PerspectiveCamera(42, mirrorW / mirrorH, 0.25, 215);

    // First-Person JDM Cockpit Rig wired to the single unified panoramic rear mirror texture (1 draw call for all 3 panes!)
    this.cockpitRig = buildJdmCockpit(initialModel, this.unifiedMirrorTarget.texture);
    this.cockpitRig.group.visible = false;
    this.scene.add(this.cockpitRig.group);

    // Pooled particle InstancedMesh
    const partGeo = new THREE.BoxGeometry(0.085, 0.085, 0.085);
    const partMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      toneMapped: false,
    });
    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        hidden: true,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.4,
        scale: 1,
        color: new THREE.Color(0xffffff),
      });
      _dummyMat.makeScale(0, 0, 0);
      _dummyMat.setPosition(0, -50, 0);
      this.particleMesh.setMatrixAt(i, _dummyMat);
      this.particleMesh.setColorAt(i, _tmpColor.setHex(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);

    for (let i = 0; i < 180; i++) {
      this.rainDrops.push({
        x: Math.random(),
        y: Math.random(),
        len: 0.03 + Math.random() * 0.045,
        speed: 1.55 + Math.random() * 0.95,
      });
    }

    this.applyWeather(initialWeather);
    this.setResolution(initialResolution);
    this.resizeOverlay();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private buildHighwaySegments(): void {
    const wallTex = createGuardrailWallTexture();
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wallTex,
      roughness: 0.72,
      metalness: 0.18,
    });
    const concreteDeckMat = new THREE.MeshStandardMaterial({
      color: 0x263040,
      roughness: 0.85,
      metalness: 0.08,
    });
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.6,
      metalness: 0.45,
    });

    const roadGeo = new THREE.PlaneGeometry(HIGHWAY_CONFIG.ROAD_WIDTH, SEGMENT_LENGTH);
    roadGeo.rotateX(-Math.PI / 2);

    const wallGeo = new THREE.BoxGeometry(0.45, 2.35, SEGMENT_LENGTH);
    const shoulderMaskGeo = new THREE.PlaneGeometry(1, SEGMENT_LENGTH);
    shoulderMaskGeo.rotateX(-Math.PI / 2);
    const beaconGeo = new THREE.BoxGeometry(0.32, 0.34, 1.4);

    const deckUnderGeo = new THREE.BoxGeometry(HIGHWAY_CONFIG.ROAD_WIDTH + 1.8, 1.4, SEGMENT_LENGTH);
    const viaductDeckGeo = new THREE.BoxGeometry(7.2, 1.3, SEGMENT_LENGTH);
    const viaductRailGeo = new THREE.BoxGeometry(0.35, 1.15, SEGMENT_LENGTH);
    const poleGeo = new THREE.BoxGeometry(0.24, 8.2, 0.24);
    const poleFootingGeo = new THREE.BoxGeometry(0.84, 0.46, 0.84);
    const armGeo = new THREE.BoxGeometry(2.4, 0.18, 0.18);
    const bulbGeo = new THREE.BoxGeometry(0.75, 0.16, 0.32);
    const medianPierGeo = new THREE.BoxGeometry(1.36, 9.4, 1.9);
    const medianCurbGeo = new THREE.BoxGeometry(1.78, 0.16, SEGMENT_LENGTH);
    const medianRumbleBlockGeo = new THREE.BoxGeometry(1.42, 0.08, 1.15);

    // Shared setpiece materials & geometries hoisted ONCE outside the 34-segment loop (eliminates ~1,100 duplicate GPU buffers!)
    const tunnelWallMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78, metalness: 0.16 });
    const tunnelCeilMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9, metalness: 0.1 });
    const tunnelAmberStripMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, toneMapped: false });
    const tunnelCyanStripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
    const towerMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.55 });
    const cableGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
    const pinkGlowMat = new THREE.MeshBasicMaterial({ color: 0xf472b6, toneMapped: false });
    const headDotMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, toneMapped: false });
    const tailDotMat = new THREE.MeshBasicMaterial({ color: 0xef4444, toneMapped: false });
    const underRoadMat = new THREE.MeshStandardMaterial({ color: 0x162032, roughness: 0.55, metalness: 0.22 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.4 });
    const etcBlueMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
    const etcGreenMat = new THREE.MeshBasicMaterial({ color: 0x4ade80, toneMapped: false });

    const tWallGeo = new THREE.BoxGeometry(0.65, 8.6, SEGMENT_LENGTH + 0.4);
    const tSideNeonGeo = new THREE.BoxGeometry(0.14, 0.24, SEGMENT_LENGTH - 1.5);
    const tCeilGeo = new THREE.BoxGeometry(HIGHWAY_CONFIG.ROAD_WIDTH + 2.2, 0.7, SEGMENT_LENGTH + 0.4);
    const tCeilLightGeo = new THREE.BoxGeometry(0.45, 0.16, 5.5);
    const pylonGeo = new THREE.BoxGeometry(1.4, 34, 1.6);
    const accentStripGeo = new THREE.BoxGeometry(0.26, 30, 1.72);
    const cableGeo = new THREE.BoxGeometry(0.14, 24, 0.14);
    const crossTopGeo = new THREE.BoxGeometry(HIGHWAY_CONFIG.ROAD_WIDTH + 4.2, 1.4, 1.4);
    const crossMidGeo = new THREE.BoxGeometry(HIGHWAY_CONFIG.ROAD_WIDTH + 4.2, 1.0, 1.2);
    const overDeckGeo = new THREE.BoxGeometry(58, 1.8, 9.2);
    const overRailFGeo = new THREE.BoxGeometry(58, 1.15, 0.45);
    const overNeonUnderGeo = new THREE.BoxGeometry(36, 0.22, 0.35);
    const pierGeo = new THREE.BoxGeometry(2.1, 10.5, 2.4);
    const overCarLightGeo = new THREE.BoxGeometry(1.1, 0.45, 0.45);
    const lowerDeckGeo = new THREE.BoxGeometry(78, 1.4, 12.6);
    const lowerRailGeo = new THREE.BoxGeometry(78, 1.0, 0.45);
    const lowerStripGeo = new THREE.BoxGeometry(74, 0.16, 0.24);
    const underCarLightGeo = new THREE.BoxGeometry(1.4, 0.42, 0.55);
    const canopyGeo = new THREE.BoxGeometry(HIGHWAY_CONFIG.ROAD_WIDTH + 4.4, 1.9, 6.2);
    const gateSignGeo = new THREE.BoxGeometry(2.2, 0.85, 0.3);
    const tollColGeo = new THREE.BoxGeometry(1.2, 8.2, 3.2);

    // Shared architectural materials & geometries for Highway JCT Fork Splits & Dynamic Construction Zones!
    const jerseyTex = createConcreteJerseyDividerTexture();
    const jerseyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: jerseyTex,
      roughness: 0.86,
      metalness: 0.06,
    });
    const goreHatchTex = createGoreHatchTexture();
    const goreHatchMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: goreHatchTex,
      roughness: 0.72,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const barricadeTex = createBarricadeStripeTexture();
    const barricadeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: barricadeTex,
      roughness: 0.55,
      metalness: 0.12,
    });
    const steelRailMat = new THREE.MeshStandardMaterial({
      color: 0xb8c5d6,
      roughness: 0.36,
      metalness: 0.68,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.62,
      metalness: 0.45,
    });
    const barrelYellowMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.42,
      metalness: 0.08,
    });
    const reflectorWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, toneMapped: false });

    const forkGoreGeo = new THREE.PlaneGeometry(1, SEGMENT_LENGTH);
    forkGoreGeo.rotateX(-Math.PI / 2);
    const forkBasePlinthGeo = new THREE.BoxGeometry(0.92, 0.32, SEGMENT_LENGTH);
    const forkMidStemGeo = new THREE.BoxGeometry(0.56, 0.58, SEGMENT_LENGTH);
    const forkTopCapGeo = new THREE.BoxGeometry(0.36, 0.16, SEGMENT_LENGTH);
    const forkWBeamGeo = new THREE.BoxGeometry(0.08, 0.32, SEGMENT_LENGTH);
    const forkPostGeo = new THREE.BoxGeometry(0.11, 0.78, 0.11);
    const forkDelineatorPostGeo = new THREE.BoxGeometry(0.08, 0.24, 0.08);
    const forkDelineatorTabGeo = new THREE.BoxGeometry(0.12, 0.10, 0.09);
    const crashBarrelGeo = new THREE.CylinderGeometry(0.34, 0.36, 0.92, 10);
    const crashBarrelLidGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.14, 10);
    const forkSignTex = createGantrySignTexture('◄ EXIT RAMP', 'EXPRESSWAY ►', '#4ade80', '#38bdf8');
    const forkSignMat = new THREE.MeshBasicMaterial({ map: forkSignTex, toneMapped: false });
    this.defaultForkSignMat = forkSignMat;
    const forkSignGeo = new THREE.BoxGeometry(10.8, 1.9, 0.25);
    const tollArmGeo = new THREE.BoxGeometry(3.15, 0.18, 0.16);
    const tollArmBoxGeo = new THREE.BoxGeometry(0.42, 1.15, 0.42);
    const tollLightGeo = new THREE.BoxGeometry(0.55, 0.26, 0.22);
    const tollArmClosedMat = new THREE.MeshBasicMaterial({
      map: barricadeTex,
      color: 0xffedea,
      toneMapped: false,
    });
    const tollArmOpenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, toneMapped: false });

    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, metalness: 0.1 });
    const coneStripeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, toneMapped: false });
    const coneBaseGeo = new THREE.BoxGeometry(0.46, 0.06, 0.46);
    const coneGeo = new THREE.ConeGeometry(0.19, 0.74, 8);
    const coneStripeGeo = new THREE.CylinderGeometry(0.085, 0.12, 0.16, 8);
    const barricadeBoardGeo = new THREE.BoxGeometry(0.10, 0.42, 2.35);
    const barricadeLegGeo = new THREE.BoxGeometry(0.08, 1.05, 0.08);
    const barricadeLampGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const workEdgeStripeGeo = new THREE.PlaneGeometry(0.36, SEGMENT_LENGTH);
    workEdgeStripeGeo.rotateX(-Math.PI / 2);
    const arrowBoardBackGeo = new THREE.BoxGeometry(2.3, 1.25, 0.20);
    const arrowFrameLegGeo = new THREE.BoxGeometry(0.12, 1.45, 0.12);
    const arrowChevronGeo = new THREE.BoxGeometry(1.45, 0.24, 0.24);

    // Hoisted oncoming-deck geometries (shared across all 40 segments and protected from per-segment disposal)
    const oncAsphaltGeo = new THREE.PlaneGeometry(7.6, SEGMENT_LENGTH);
    const oncUnderGeo = new THREE.BoxGeometry(9.6, 1.4, SEGMENT_LENGTH);
    const oncDashGeo = new THREE.PlaneGeometry(0.18, 3.8);
    const medianStripGeo = new THREE.PlaneGeometry(1.74, SEGMENT_LENGTH);
    const bollardBaseGeo = new THREE.BoxGeometry(0.32, 0.18, 0.32);
    const bollardPostGeo = new THREE.CylinderGeometry(0.075, 0.085, 0.88, 6);
    const bollardRefGeo = new THREE.CylinderGeometry(0.082, 0.082, 0.16, 6);

    const protectedSegmentGeos = new Set<THREE.BufferGeometry>([
      roadGeo,
      wallGeo,
      shoulderMaskGeo,
      beaconGeo,
      deckUnderGeo,
      viaductDeckGeo,
      viaductRailGeo,
      poleGeo,
      poleFootingGeo,
      armGeo,
      bulbGeo,
      medianPierGeo,
      medianCurbGeo,
      medianRumbleBlockGeo,
      tWallGeo,
      tSideNeonGeo,
      tCeilGeo,
      tCeilLightGeo,
      pylonGeo,
      accentStripGeo,
      cableGeo,
      crossTopGeo,
      crossMidGeo,
      overDeckGeo,
      overRailFGeo,
      overNeonUnderGeo,
      pierGeo,
      overCarLightGeo,
      lowerDeckGeo,
      lowerRailGeo,
      lowerStripGeo,
      underCarLightGeo,
      canopyGeo,
      gateSignGeo,
      tollColGeo,
      forkGoreGeo,
      forkBasePlinthGeo,
      forkMidStemGeo,
      forkTopCapGeo,
      forkWBeamGeo,
      forkPostGeo,
      forkDelineatorPostGeo,
      forkDelineatorTabGeo,
      crashBarrelGeo,
      crashBarrelLidGeo,
      forkSignGeo,
      tollArmGeo,
      tollArmBoxGeo,
      tollLightGeo,
      coneBaseGeo,
      coneGeo,
      coneStripeGeo,
      barricadeBoardGeo,
      barricadeLegGeo,
      barricadeLampGeo,
      workEdgeStripeGeo,
      arrowBoardBackGeo,
      arrowFrameLegGeo,
      arrowChevronGeo,
      oncAsphaltGeo,
      oncUnderGeo,
      oncDashGeo,
      medianStripGeo,
      bollardBaseGeo,
      bollardPostGeo,
      bollardRefGeo,
    ]);

    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const group = new THREE.Group();

      const road = new THREE.Mesh(roadGeo, this.roadMat);
      road.position.y = 0;
      group.add(road);

      const under = new THREE.Mesh(deckUnderGeo, concreteDeckMat);
      under.position.set(0, -0.75, 0);
      group.add(under);

      // Dynamic left & right guardrails (shift inward smoothly during 4-lane / 3-lane pinches!)
      const leftWall = new THREE.Mesh(wallGeo, wallMat);
      leftWall.position.set(-HIGHWAY_CONFIG.ROAD_HALF_WIDTH - 0.22, 1.12, 0);
      group.add(leftWall);

      const rightWall = new THREE.Mesh(wallGeo, wallMat);
      rightWall.position.set(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 0.22, 1.12, 0);
      group.add(rightWall);

      // Hatched closed-lane shoulder overlays (visible whenever a lane tapers closed!)
      const leftShoulderMask = new THREE.Mesh(shoulderMaskGeo, this.closedShoulderMat);
      leftShoulderMask.position.set(-HIGHWAY_CONFIG.ROAD_HALF_WIDTH, 0.04, 0);
      leftShoulderMask.visible = false;
      group.add(leftShoulderMask);

      const rightShoulderMask = new THREE.Mesh(shoulderMaskGeo, this.closedShoulderMat);
      rightShoulderMask.position.set(HIGHWAY_CONFIG.ROAD_HALF_WIDTH, 0.04, 0);
      rightShoulderMask.visible = false;
      group.add(rightShoulderMask);

      // Glowing amber construction beacons mounted on tapered closure guardrails
      const leftHazardBeacon = new THREE.Mesh(beaconGeo, this.hazardBeaconMat);
      leftHazardBeacon.position.set(-HIGHWAY_CONFIG.ROAD_HALF_WIDTH, 2.42, 0);
      leftHazardBeacon.visible = false;
      group.add(leftHazardBeacon);

      const rightHazardBeacon = new THREE.Mesh(beaconGeo, this.hazardBeaconMat);
      rightHazardBeacon.position.set(HIGHWAY_CONFIG.ROAD_HALF_WIDTH, 2.42, 0);
      rightHazardBeacon.visible = false;
      group.add(rightHazardBeacon);

      // Adjacent elevated Tokyo Shuto upper overpass deck on the right flank (hidden inside tunnels)
      const upperViaductGroup = new THREE.Group();
      const upperViaduct = new THREE.Mesh(viaductDeckGeo, concreteDeckMat);
      upperViaduct.position.set(17.5, 7.2, 0);
      upperViaductGroup.add(upperViaduct);

      const upperRail = new THREE.Mesh(viaductRailGeo, wallMat);
      upperRail.position.set(14.0, 8.3, 0);
      upperViaductGroup.add(upperRail);
      freezeStaticSubtree(upperViaductGroup);
      group.add(upperViaductGroup);

      // Deterministic street light poles (toggled by worldSegIdx % 2 === 0 to match 1:1 solid physics colliders!)
      const lampPoleGroup = new THREE.Group();
      const leftLampGroup = new THREE.Group();
      leftLampGroup.position.set(-(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 0.48), 0, 0);
      const leftPoleMesh = new THREE.Mesh(poleGeo, poleMat);
      leftPoleMesh.position.set(0, 4.1, 0);
      leftLampGroup.add(leftPoleMesh);
      const leftLampFooting = new THREE.Mesh(poleFootingGeo, jerseyMat);
      leftLampFooting.position.set(0, 0.23, 0);
      leftLampFooting.visible = false;
      leftLampGroup.add(leftLampFooting);
      const leftArm = new THREE.Mesh(armGeo, poleMat);
      leftArm.position.set(1.08, 8.1, 0);
      leftLampGroup.add(leftArm);
      const leftBulb = new THREE.Mesh(bulbGeo, this.lampBulbMat);
      leftBulb.position.set(2.03, 7.98, 0);
      leftLampGroup.add(leftBulb);
      // Secondary arm illuminating oncoming highway when Oncoming is ON
      const leftLampOncomingArm = new THREE.Mesh(armGeo, poleMat);
      leftLampOncomingArm.position.set(-1.08, 8.1, 0);
      leftLampOncomingArm.visible = false;
      leftLampGroup.add(leftLampOncomingArm);
      const leftLampOncomingBulb = new THREE.Mesh(bulbGeo, this.lampBulbMat);
      leftLampOncomingBulb.position.set(-2.03, 7.98, 0);
      leftLampOncomingBulb.visible = false;
      leftLampGroup.add(leftLampOncomingBulb);
      mergeStaticGroupMeshes(leftLampGroup, {
        skipObjects: new Set([leftLampFooting, leftLampOncomingArm, leftLampOncomingBulb]),
        protectedGeometries: protectedSegmentGeos,
      });
      lampPoleGroup.add(leftLampGroup);

      const rightPole = new THREE.Mesh(poleGeo, poleMat);
      rightPole.position.set(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 0.48, 4.1, 0);
      lampPoleGroup.add(rightPole);
      const rightArm = new THREE.Mesh(armGeo, poleMat);
      rightArm.position.set(HIGHWAY_CONFIG.ROAD_HALF_WIDTH - 0.6, 8.1, 0);
      lampPoleGroup.add(rightArm);
      const rightBulb = new THREE.Mesh(bulbGeo, this.lampBulbMat);
      rightBulb.position.set(HIGHWAY_CONFIG.ROAD_HALF_WIDTH - 1.55, 7.98, 0);
      lampPoleGroup.add(rightBulb);
      mergeStaticGroupMeshes(lampPoleGroup, {
        skipObjects: new Set([leftLampGroup]),
        protectedGeometries: protectedSegmentGeos,
      });
      group.add(lampPoleGroup);

      // A. NEON TOKYO TUNNEL SHELL (Yokohane / Shuto C1 underground tubes!)
      const tunnelShell = new THREE.Group();
      for (const side of [-1, 1] as const) {
        const tw = new THREE.Mesh(tWallGeo, tunnelWallMat);
        tw.position.set(side * (HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 0.62), 4.3, 0);
        tunnelShell.add(tw);
        const sideNeon = new THREE.Mesh(
          tSideNeonGeo,
          side < 0 ? tunnelAmberStripMat : tunnelCyanStripMat
        );
        sideNeon.position.set(side * (HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 0.22), 3.6, 0);
        tunnelShell.add(sideNeon);
      }
      const tCeil = new THREE.Mesh(tCeilGeo, tunnelCeilMat);
      tCeil.position.set(0, 8.6, 0);
      tunnelShell.add(tCeil);
      for (const lx of [-5.2, 0, 5.2]) {
        const ceilLight = new THREE.Mesh(
          tCeilLightGeo,
          lx === 0 ? tunnelCyanStripMat : tunnelAmberStripMat
        );
        ceilLight.position.set(lx, 8.2, 0);
        tunnelShell.add(ceilLight);
      }
      mergeStaticGroupMeshes(tunnelShell, { protectedGeometries: protectedSegmentGeos });
      tunnelShell.visible = false;
      group.add(tunnelShell);

      // B. RAINBOW SUSPENSION BRIDGE TOWERS & ILLUMINATED CABLES!
      const bridgeTowers = new THREE.Group();
      const bridgeLeftPylon = new THREE.Mesh(pylonGeo, towerMat);
      bridgeLeftPylon.position.set(-(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 1.4), 16, 0);
      bridgeTowers.add(bridgeLeftPylon);
      const bridgeLeftAccent = new THREE.Mesh(accentStripGeo, cableGlowMat);
      bridgeLeftAccent.position.set(-(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 0.78), 16, 0);
      bridgeTowers.add(bridgeLeftAccent);

      const bridgeRightPylon = new THREE.Mesh(pylonGeo, towerMat);
      bridgeRightPylon.position.set(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 1.4, 16, 0);
      bridgeTowers.add(bridgeRightPylon);
      const bridgeRightAccent = new THREE.Mesh(accentStripGeo, cableGlowMat);
      bridgeRightAccent.position.set(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 0.78, 16, 0);
      bridgeTowers.add(bridgeRightAccent);

      for (const side of [-1, 1] as const) {
        for (const cz of [-14, -7, 7, 14]) {
          const cable = new THREE.Mesh(cableGeo, pinkGlowMat);
          cable.position.set(side * (HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 1.1), 12.5, cz);
          cable.rotation.x = cz > 0 ? -0.45 : 0.45;
          bridgeTowers.add(cable);
        }
      }
      const crossTop = new THREE.Mesh(crossTopGeo, towerMat);
      crossTop.position.set(0, 31.5, 0);
      bridgeTowers.add(crossTop);
      const crossMid = new THREE.Mesh(crossMidGeo, towerMat);
      crossMid.position.set(0, 21.0, 0);
      bridgeTowers.add(crossMid);
      mergeStaticGroupMeshes(bridgeTowers, {
        skipObjects: new Set([bridgeLeftPylon, bridgeLeftAccent]),
        protectedGeometries: protectedSegmentGeos,
      });
      bridgeTowers.visible = false;
      group.add(bridgeTowers);

      // C. PERPENDICULAR CROSSING ELEVATED FLYWAY OVERPASS (with live streaming traffic lights!)
      const crossingOverpass = new THREE.Group();
      const overDeck = new THREE.Mesh(overDeckGeo, concreteDeckMat);
      overDeck.position.set(0, 8.9, 0);
      crossingOverpass.add(overDeck);
      const overRailF = new THREE.Mesh(overRailFGeo, wallMat);
      overRailF.position.set(0, 10.2, 4.4);
      crossingOverpass.add(overRailF);
      const overNeonUnder = new THREE.Mesh(overNeonUnderGeo, cableGlowMat);
      overNeonUnder.position.set(0, 7.95, 4.5);
      crossingOverpass.add(overNeonUnder);
      const overpassLeftPier = new THREE.Mesh(pierGeo, concreteDeckMat);
      overpassLeftPier.position.set(-HIGHWAY_CONFIG.ROAD_HALF_WIDTH - 2.6, 4.2, 0);
      crossingOverpass.add(overpassLeftPier);
      const overpassRightPier = new THREE.Mesh(pierGeo, concreteDeckMat);
      overpassRightPier.position.set(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 2.6, 4.2, 0);
      crossingOverpass.add(overpassRightPier);
      // Solid center-median overpass support pier when Oncoming 2-lane is enabled (clears oncoming lane -1!)
      const overpassMedianPier = new THREE.Mesh(medianPierGeo, jerseyMat);
      overpassMedianPier.position.set(ONCOMING_MEDIAN_CENTER_X, 4.3, 0);
      overpassMedianPier.visible = false;
      crossingOverpass.add(overpassMedianPier);
      const crossingCarLights = new THREE.Group();
      for (let c = 0; c < 4; c++) {
        const lightBlob = new THREE.Mesh(
          overCarLightGeo,
          c % 2 === 0 ? headDotMat : tailDotMat
        );
        lightBlob.position.set(-22 + c * 14, 10.6, 4.65);
        crossingCarLights.add(lightBlob);
      }
      mergeStaticGroupMeshes(crossingCarLights, { protectedGeometries: protectedSegmentGeos });
      crossingOverpass.add(crossingCarLights);
      mergeStaticGroupMeshes(crossingOverpass, {
        skipObjects: new Set([overpassLeftPier, overpassMedianPier, crossingCarLights]),
        protectedGeometries: protectedSegmentGeos,
      });
      crossingOverpass.visible = false;
      group.add(crossingOverpass);

      // C2. LOWER UNDERPASS CROSS-HIGHWAY (so our elevated flyovers visibly soar OVER active city traffic!)
      const underpassDeck = new THREE.Group();
      const lowerDeck = new THREE.Mesh(lowerDeckGeo, underRoadMat);
      lowerDeck.position.set(0, -10.2, 0);
      underpassDeck.add(lowerDeck);
      for (const rz of [-6.0, 6.0]) {
        const lowerRail = new THREE.Mesh(lowerRailGeo, wallMat);
        lowerRail.position.set(0, -9.05, rz);
        underpassDeck.add(lowerRail);
      }
      const lowerStrip = new THREE.Mesh(lowerStripGeo, tunnelAmberStripMat);
      lowerStrip.position.set(0, -9.4, 0);
      underpassDeck.add(lowerStrip);

      const underpassCarLights = new THREE.Group();
      for (let c = 0; c < 6; c++) {
        const dirRight = c % 2 === 0;
        const lightBlob = new THREE.Mesh(
          underCarLightGeo,
          dirRight ? headDotMat : tailDotMat
        );
        lightBlob.position.set(-30 + c * 12, -9.0, dirRight ? 2.4 : -2.4);
        underpassCarLights.add(lightBlob);
      }
      mergeStaticGroupMeshes(underpassCarLights, { protectedGeometries: protectedSegmentGeos });
      underpassDeck.add(underpassCarLights);
      mergeStaticGroupMeshes(underpassDeck, {
        skipObjects: new Set([underpassCarLights]),
        protectedGeometries: protectedSegmentGeos,
      });
      underpassDeck.visible = false;
      group.add(underpassDeck);

      // D. TOKYO ETC TOLL PLAZA CANOPY ARCH + BREAKAWAY BARRIER ARMS!
      const tollArch = new THREE.Group();
      const canopy = new THREE.Mesh(canopyGeo, canopyMat);
      canopy.position.set(0, 7.8, 0);
      tollArch.add(canopy);
      const tollLaneArms: RoadSegment['tollLaneArms'] = [];
      const tollDynamicObjs: THREE.Object3D[] = [];
      for (let laneIdx = 0; laneIdx < 5; laneIdx++) {
        const gx = (laneIdx - 2) * HIGHWAY_CONFIG.LANE_WIDTH;
        const gateSign = new THREE.Mesh(
          gateSignGeo,
          laneIdx % 2 === 0 ? etcBlueMat : etcGreenMat
        );
        gateSign.position.set(gx, 7.5, 3.25);
        tollArch.add(gateSign);

        // Per-lane ETC status beacon + breakaway barrier arm
        const lightMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, toneMapped: false });
        const statusLight = new THREE.Mesh(tollLightGeo, lightMat);
        statusLight.position.set(gx, 6.2, 3.35);
        tollArch.add(statusLight);
        tollDynamicObjs.push(statusLight);

        const postBox = new THREE.Mesh(tollArmBoxGeo, darkSteelMat);
        postBox.position.set(gx - 1.62, 0.58, 0);
        tollArch.add(postBox);

        const armPivot = new THREE.Group();
        armPivot.position.set(gx - 1.52, 0.96, 0);
        const armMesh = new THREE.Mesh(tollArmGeo, laneIdx % 2 === 0 ? tollArmOpenMat : tollArmClosedMat);
        armMesh.position.set(1.56, 0, 0);
        armPivot.add(armMesh);
        tollArch.add(armPivot);
        tollDynamicObjs.push(armPivot);
        tollLaneArms.push({ lane: laneIdx, armPivot, armMesh, lightMat });
      }
      const tollLeftCol = new THREE.Mesh(tollColGeo, canopyMat);
      tollLeftCol.position.set(-(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 1.2), 4.1, 0);
      tollArch.add(tollLeftCol);
      tollDynamicObjs.push(tollLeftCol);
      const tollRightCol = new THREE.Mesh(tollColGeo, canopyMat);
      tollRightCol.position.set(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 1.2, 4.1, 0);
      tollArch.add(tollRightCol);
      mergeStaticGroupMeshes(tollArch, {
        skipObjects: new Set(tollDynamicObjs),
        protectedGeometries: protectedSegmentGeos,
      });
      tollArch.visible = false;
      group.add(tollArch);

      // E. OPTIONAL 2-LANE ONCOMING EXPRESSWAY DECK + CENTER SEPARATOR BOLLARDS (toggleable in Lobby/Pause!)
      const oncomingDeckGroup = new THREE.Group();
      const oncAsphalt = new THREE.Mesh(oncAsphaltGeo, underRoadMat);
      oncAsphalt.rotation.x = -Math.PI / 2;
      oncAsphalt.position.set(-14.6, 0.01, 0);
      oncomingDeckGroup.add(oncAsphalt);

      const oncUnder = new THREE.Mesh(oncUnderGeo, concreteDeckMat);
      oncUnder.position.set(-13.8, -0.75, 0);
      oncomingDeckGroup.add(oncUnder);

      // Dashed oncoming lane divider between lane -1 (-12.6) and lane -2 (-16.2)
      for (const dz of [-7.5, 0, 7.5]) {
        const oncDash = new THREE.Mesh(oncDashGeo, headDotMat);
        oncDash.rotation.x = -Math.PI / 2;
        oncDash.position.set(-14.4, 0.03, dz);
        oncomingDeckGroup.add(oncDash);
      }

      // Rough raised concrete splitter curb (-9.0 to -10.8) + rumble chevron blocks + reflective bollards!
      const medianCurb = new THREE.Mesh(medianCurbGeo, concreteDeckMat);
      medianCurb.position.set(ONCOMING_MEDIAN_CENTER_X, 0.08, 0);
      oncomingDeckGroup.add(medianCurb);

      const medianStrip = new THREE.Mesh(medianStripGeo, this.closedShoulderMat);
      medianStrip.rotation.x = -Math.PI / 2;
      medianStrip.position.set(ONCOMING_MEDIAN_CENTER_X, 0.165, 0);
      oncomingDeckGroup.add(medianStrip);

      for (const bz of [-8.2, -2.7, 2.7, 8.2]) {
        const rumblePad = new THREE.Mesh(medianRumbleBlockGeo, jerseyMat);
        rumblePad.position.set(ONCOMING_MEDIAN_CENTER_X, 0.19, bz);
        oncomingDeckGroup.add(rumblePad);

        const bollardBase = new THREE.Mesh(bollardBaseGeo, darkSteelMat);
        bollardBase.position.set(ONCOMING_MEDIAN_CENTER_X, 0.24, bz);
        oncomingDeckGroup.add(bollardBase);

        const bollardPost = new THREE.Mesh(bollardPostGeo, tunnelAmberStripMat);
        bollardPost.position.set(ONCOMING_MEDIAN_CENTER_X, 0.68, bz);
        oncomingDeckGroup.add(bollardPost);

        const bollardRef = new THREE.Mesh(bollardRefGeo, headDotMat);
        bollardRef.position.set(ONCOMING_MEDIAN_CENTER_X, 0.92, bz);
        oncomingDeckGroup.add(bollardRef);
      }

      // Outer left guardrail flanking the 2 oncoming lanes at x = -18.25
      const oncOuterWall = new THREE.Mesh(wallGeo, wallMat);
      oncOuterWall.position.set(-18.28, 1.12, 0);
      oncomingDeckGroup.add(oncOuterWall);

      mergeStaticGroupMeshes(oncomingDeckGroup, { protectedGeometries: protectedSegmentGeos });
      oncomingDeckGroup.visible = false;
      group.add(oncomingDeckGroup);

      // F. ARCHITECTURAL TOKYO SHUTO JCT FORK SEPARATOR (Gore Chevron Asphalt + Stepped Concrete Jersey Barrier + Steel W-Beams + Crash Barrels!)
      const forkDividerGroup = new THREE.Group();

      // 1. Painted white diagonal chevron gore island flush on asphalt (scaled dynamically to match divider width!)
      const forkGorePlane = new THREE.Mesh(forkGoreGeo, goreHatchMat);
      forkGorePlane.position.set(0, 0.032, 0);
      forkDividerGroup.add(forkGorePlane);

      // 2. Stepped weathered concrete Jersey barrier spine (ZERO giant flat orange slab!)
      const forkBarrierGroup = new THREE.Group();
      const forkBasePlinth = new THREE.Mesh(forkBasePlinthGeo, jerseyMat);
      forkBasePlinth.position.set(0, 0.16, 0);
      forkBarrierGroup.add(forkBasePlinth);
      const forkMidStem = new THREE.Mesh(forkMidStemGeo, jerseyMat);
      forkMidStem.position.set(0, 0.61, 0);
      forkBarrierGroup.add(forkMidStem);
      const forkTopCap = new THREE.Mesh(forkTopCapGeo, concreteDeckMat);
      forkTopCap.position.set(0, 0.96, 0);
      forkBarrierGroup.add(forkTopCap);
      // Sleek spaced highway reflector delineator tabs along the concrete barrier spine
      for (const rz of [-8.2, -2.7, 2.7, 8.2]) {
        const dPost = new THREE.Mesh(forkDelineatorPostGeo, darkSteelMat);
        dPost.position.set(0, 1.14, rz);
        forkBarrierGroup.add(dPost);
        const dTab = new THREE.Mesh(
          forkDelineatorTabGeo,
          rz < 0 ? this.hazardBeaconMat : reflectorWhiteMat
        );
        dTab.position.set(0, 1.24, rz);
        forkBarrierGroup.add(dTab);
      }
      mergeStaticGroupMeshes(forkBarrierGroup, { protectedGeometries: protectedSegmentGeos });
      forkDividerGroup.add(forkBarrierGroup);

      // 3. Galvanized steel W-beam guardrails flanking BOTH edges of the gore island
      const buildFlankRail = (side: -1 | 1): THREE.Group => {
        const rg = new THREE.Group();
        const beam = new THREE.Mesh(forkWBeamGeo, steelRailMat);
        beam.position.set(0, 0.56, 0);
        rg.add(beam);
        for (const pz of [-9, -4.5, 0, 4.5, 9]) {
          const post = new THREE.Mesh(forkPostGeo, darkSteelMat);
          post.position.set(-side * 0.09, 0.39, pz);
          rg.add(post);
        }
        mergeStaticGroupMeshes(rg, { protectedGeometries: protectedSegmentGeos });
        return rg;
      };
      const forkLeftRail = buildFlankRail(-1);
      forkLeftRail.position.x = -1.25;
      forkDividerGroup.add(forkLeftRail);
      const forkRightRail = buildFlankRail(1);
      forkRightRail.position.x = 1.25;
      forkDividerGroup.add(forkRightRail);

      // 4. Water-filled yellow/black crash attenuator nose barrels at the leading split point!
      const forkNoseGroup = new THREE.Group();
      for (const [bx, bz] of [
        [0, 10.1],
        [-0.38, 9.15],
        [0.38, 9.15],
      ] as const) {
        const barrel = new THREE.Mesh(crashBarrelGeo, barrelYellowMat);
        barrel.position.set(bx, 0.46, bz);
        forkNoseGroup.add(barrel);
        const lid = new THREE.Mesh(crashBarrelLidGeo, darkSteelMat);
        lid.position.set(bx, 0.96, bz);
        forkNoseGroup.add(lid);
      }
      mergeStaticGroupMeshes(forkNoseGroup, { protectedGeometries: protectedSegmentGeos });
      forkNoseGroup.visible = false;
      forkDividerGroup.add(forkNoseGroup);

      // 5. Overhead illuminated split sign (◄ EXIT RAMP | EXPRESSWAY ►)
      const forkSignBoard = new THREE.Mesh(forkSignGeo, forkSignMat);
      forkSignBoard.position.set(0, 7.2, 0);
      forkSignBoard.visible = false;
      forkDividerGroup.add(forkSignBoard);

      forkDividerGroup.visible = false;
      group.add(forkDividerGroup);

      // G. AUTHENTIC TOKYO MIDNIGHT ROADWORK CONSTRUCTION ZONE (Cones + Striped Type-III Barricades + LED Arrow Trailer!)
      const constructionGroup = new THREE.Group();
      const innerEdgeX = -HIGHWAY_CONFIG.LANE_WIDTH * 0.46;

      // Subtle painted edge stripe along the lane boundary (asphalt stays natural & dark — NO giant orange rug!)
      const workEdgeStripe = new THREE.Mesh(workEdgeStripeGeo, barricadeMat);
      workEdgeStripe.position.set(innerEdgeX, 0.032, 0);
      constructionGroup.add(workEdgeStripe);

      // 5 Weighted Traffic Cones spaced cleanly along the lane edge
      for (const cz of [-9.0, -4.5, 0.0, 4.5, 9.0]) {
        const cBase = new THREE.Mesh(coneBaseGeo, darkSteelMat);
        cBase.position.set(innerEdgeX + 0.16, 0.03, cz);
        constructionGroup.add(cBase);
        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.set(innerEdgeX + 0.16, 0.40, cz);
        constructionGroup.add(cone);
        const stripe = new THREE.Mesh(coneStripeGeo, coneStripeMat);
        stripe.position.set(innerEdgeX + 0.16, 0.52, cz);
        constructionGroup.add(stripe);
      }

      // 3 Striped White/Orange Type-III Roadwork Barricades with blinking amber lamps
      for (const bz of [-6.8, 0.0, 6.8]) {
        const boardTop = new THREE.Mesh(barricadeBoardGeo, barricadeMat);
        boardTop.position.set(innerEdgeX + 0.56, 0.88, bz);
        constructionGroup.add(boardTop);
        const boardLow = new THREE.Mesh(barricadeBoardGeo, barricadeMat);
        boardLow.position.set(innerEdgeX + 0.56, 0.40, bz);
        constructionGroup.add(boardLow);
        for (const lz of [-0.95, 0.95]) {
          const leg = new THREE.Mesh(barricadeLegGeo, darkSteelMat);
          leg.position.set(innerEdgeX + 0.62, 0.52, bz + lz);
          constructionGroup.add(leg);
        }
        const lamp = new THREE.Mesh(barricadeLampGeo, this.constructionArrowMatShared);
        lamp.position.set(innerEdgeX + 0.56, 1.18, bz);
        constructionGroup.add(lamp);
      }

      // Compact LED Blinking Arrow Trailer Sign on the entry segment
      const constructionArrowGroup = new THREE.Group();
      const arrowBoard = new THREE.Mesh(arrowBoardBackGeo, darkSteelMat);
      arrowBoard.position.set(0.15, 1.55, 7.2);
      constructionArrowGroup.add(arrowBoard);
      for (const lx of [-0.75, 0.75]) {
        const fLeg = new THREE.Mesh(arrowFrameLegGeo, darkSteelMat);
        fLeg.position.set(0.15 + lx, 0.72, 7.2);
        constructionArrowGroup.add(fLeg);
      }
      const arrowGlow = new THREE.Mesh(arrowChevronGeo, this.constructionArrowMatShared);
      arrowGlow.position.set(0.15, 1.55, 7.34);
      constructionArrowGroup.add(arrowGlow);
      mergeStaticGroupMeshes(constructionArrowGroup, { protectedGeometries: protectedSegmentGeos });
      constructionArrowGroup.visible = false;
      constructionGroup.add(constructionArrowGroup);

      mergeStaticGroupMeshes(constructionGroup, {
        skipObjects: new Set([constructionArrowGroup]),
        protectedGeometries: protectedSegmentGeos,
      });
      constructionGroup.visible = false;
      group.add(constructionGroup);

      this.scene.add(group);
      this.roadSegments.push({
        group,
        leftWall,
        rightWall,
        leftShoulderMask,
        rightShoulderMask,
        leftHazardBeacon,
        rightHazardBeacon,
        oncomingDeckGroup,
        upperViaductGroup,
        lampPoleGroup,
        leftLampGroup,
        leftLampFooting,
        leftLampOncomingArm,
        leftLampOncomingBulb,
        tunnelShell,
        bridgeTowers,
        bridgeLeftPylon,
        bridgeLeftAccent,
        crossingOverpass,
        overpassLeftPier,
        overpassMedianPier,
        crossingCarLights,
        underpassDeck,
        underpassCarLights,
        tollArch,
        tollLeftCol,
        tollLaneArms,
        forkDividerGroup,
        forkGorePlane,
        forkBarrierGroup,
        forkLeftRail,
        forkRightRail,
        forkNoseGroup,
        forkSignBoard,
        constructionGroup,
        constructionArrowGroup,
        constructionArrowMat: this.constructionArrowMatShared,
        slotIndex: i,
        lastWorldSegIdx: -999999,
        lastMapId: '',
        lastOncoming: false,
        lastSplitsOn: true,
        lastConstructionOn: true,
        showOverpass: false,
        showUnderpass: false,
      });
    }
  }

  private buildShowroomBay(): {
    group: THREE.Group;
    ringMat: THREE.MeshBasicMaterial;
    keyLight: THREE.SpotLight;
    spotTarget: THREE.Object3D;
    rimLight: THREE.PointLight;
    fillLight: THREE.PointLight;
  } {
    const group = new THREE.Group();

    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b101d,
      roughness: 0.28,
      metalness: 0.42,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(52, 52), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.22;
    group.add(floor);

    // Raised octagonal-styled tuner turntable plinth
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x131b2e,
      roughness: 0.24,
      metalness: 0.55,
    });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 4.25, 0.22, 24), plinthMat);
    plinth.position.y = -0.11;
    group.add(plinth);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(3.62, 3.84, 24), ringMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.015;
    group.add(outerRing);

    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(2.55, 2.63, 24), innerRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.012;
    group.add(innerRing);

    // Architectural Tokyo Underground concrete bay pillars & glowing light tubes
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x161f33,
      roughness: 0.78,
      metalness: 0.18,
    });
    const cyanTubeMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
    const pinkTubeMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, toneMapped: false });
    const whiteTubeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, toneMapped: false });

    const ringRadius = 11.5;
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(ang) * ringRadius;
      const pz = Math.sin(ang) * ringRadius;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 7.6, 1.1), pillarMat);
      pillar.position.set(px, 3.6, pz);
      pillar.rotation.y = -ang;
      group.add(pillar);

      const vStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 5.4, 0.14),
        i % 2 === 0 ? cyanTubeMat : pinkTubeMat
      );
      vStrip.position.set(
        Math.cos(ang) * (ringRadius - 0.62),
        3.2,
        Math.sin(ang) * (ringRadius - 0.62)
      );
      group.add(vStrip);
    }

    // Overhead studio light canopy strips (makes metallic paints & carbon hoods pop!)
    for (const lx of [-2.4, 0, 2.4]) {
      const fixture = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 6.2), whiteTubeMat);
      fixture.position.set(lx, 5.2, 0);
      group.add(fixture);
    }
    const backSign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 1.8),
      new THREE.MeshBasicMaterial({
        map: createNeonSignTexture('SHUTO BAY // TUNER GARAGE', '#0a1324', '#38bdf8', '#f97316', false),
      })
    );
    backSign.position.set(0, 3.1, -10.4);
    group.add(backSign);
    mergeStaticGroupMeshes(group);

    // Dedicated Showroom Studio Lights (attached ONLY while showroom is open!)
    const spotTarget = new THREE.Object3D();
    spotTarget.position.set(0, 0.7, 0);

    const keyLight = new THREE.SpotLight(0xf8fafc, 0, 32, 0.75, 0.45, 1.1);
    keyLight.position.set(3.5, 6.8, 4.5);
    keyLight.target = spotTarget;

    const rimLight = new THREE.PointLight(0x38bdf8, 0, 22, 1.4);
    rimLight.position.set(-4.8, 2.8, -4.6);

    const fillLight = new THREE.PointLight(0xf97316, 0, 22, 1.4);
    fillLight.position.set(5.2, 2.1, -3.5);

    return { group, ringMat, keyLight, spotTarget, rimLight, fillLight };
  }

  private buildOverheadGantries(): void {
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.62,
      metalness: 0.48,
    });

    const signConfigs: Array<[string, string, string, string]> = [
      ['SHUTO EXP // C1', 'NO HESI MULTIPLAYER', '#4ade80', '#f472b6'],
      ['SHUTO EXP // 湾岸', 'LANE MERGE AHEAD', '#4ade80', '#facc15'],
      ['WANGAN LINE', 'WET ROAD // CAUTION', '#38bdf8', '#fb923c'],
      ['TOKYO LOOP', 'NO HESI // 175 MPH', '#4ade80', '#e879f9'],
    ];

    const pillarGeo = new THREE.BoxGeometry(0.68, 9.2, 0.68);
    const plinthGeo = new THREE.BoxGeometry(1.04, 0.95, 1.12);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: createConcreteJerseyDividerTexture(),
      roughness: 0.82,
      metalness: 0.08,
    });
    const beamGeo = new THREE.BoxGeometry(HIGHWAY_CONFIG.ROAD_WIDTH + 2.6, 0.65, 0.65);
    const boardGeo = new THREE.BoxGeometry(12.4, 2.05, 0.25);

    const gantryProtectedGeos = new Set<THREE.BufferGeometry>([
      pillarGeo,
      plinthGeo,
      beamGeo,
      boardGeo,
    ]);
    for (let i = 0; i < GANTRY_COUNT; i++) {
      const group = new THREE.Group();

      const leftPillar = new THREE.Mesh(pillarGeo, steelMat);
      leftPillar.position.set(-HIGHWAY_CONFIG.ROAD_HALF_WIDTH - 0.5, 4.6, 0);
      group.add(leftPillar);

      const leftPlinth = new THREE.Mesh(plinthGeo, plinthMat);
      leftPlinth.position.set(ONCOMING_MEDIAN_CENTER_X, 0.475, 0);
      leftPlinth.visible = false;
      group.add(leftPlinth);

      const rightPillar = new THREE.Mesh(pillarGeo, steelMat);
      rightPillar.position.set(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 0.5, 4.6, 0);
      group.add(rightPillar);

      const beam = new THREE.Mesh(beamGeo, steelMat);
      beam.position.set(0, 8.8, 0);
      group.add(beam);

      const upperBeam = new THREE.Mesh(beamGeo, steelMat);
      upperBeam.position.set(0, 7.6, 0);
      group.add(upperBeam);

      const [leftTxt, rightTxt, leftCol, rightCol] = signConfigs[i % signConfigs.length];
      const signTex = createGantrySignTexture(leftTxt, rightTxt, leftCol, rightCol);
      const signMat = new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false });
      const board = new THREE.Mesh(boardGeo, signMat);
      board.position.set(0, 8.15, 0.35);
      group.add(board);

      mergeStaticGroupMeshes(group, {
        skipObjects: new Set([leftPillar, leftPlinth]),
        protectedGeometries: gantryProtectedGeos,
      });

      this.scene.add(group);
      this.gantries.push({ group, leftPillar, leftPlinth, slotIndex: i });
    }
  }

  private buildTokyoSkyline(): void {
    const facadeMats = [0, 1, 2, 3].map(
      (idx) =>
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: createBuildingFacadeTexture(
            idx,
            idx % 2 === 0 ? '#fde68a' : '#fdba74',
            idx % 2 === 0 ? '#7dd3fc' : '#c4b5fd'
          ),
          roughness: 0.78,
          metalness: 0.14,
        })
    );

    const neonConfigs: Array<{
      text: string;
      bg: string;
      fg: string;
      border: string;
      vertical: boolean;
    }> = [
      { text: 'スラテト', bg: '#0c1f38', fg: '#38bdf8', border: '#22d3ee', vertical: false },
      { text: '湾岸深夜', bg: '#260b24', fg: '#f472b6', border: '#e879f9', vertical: true },
      { text: 'チャンピ!', bg: '#16113a', fg: '#fde047', border: '#a855f7', vertical: false },
      { text: 'DANG', bg: '#072226', fg: '#2dd4bf', border: '#38bdf8', vertical: false },
      { text: '高速C1', bg: '#2b120c', fg: '#fb923c', border: '#f97316', vertical: true },
      { text: 'NO HESI', bg: '#12102e', fg: '#f8fafc', border: '#38bdf8', vertical: false },
    ];

    const neonMats = neonConfigs.map(
      (cfg) =>
        new THREE.MeshBasicMaterial({
          map: createNeonSignTexture(cfg.text, cfg.bg, cfg.fg, cfg.border, cfg.vertical),
        })
    );

    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.9,
      metalness: 0.1,
    });

    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < BUILDING_COUNT; i++) {
      const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
      const width = 10 + rand() * 11;
      const depth = 11 + rand() * 12;
      const height = 28 + rand() * 52;

      const group = new THREE.Group();
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, depth),
        facadeMats[i % facadeMats.length]
      );
      tower.position.y = height * 0.5 - 10;
      group.add(tower);

      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.55, 3.2, depth * 0.55),
        roofMat
      );
      roof.position.y = height - 10 + 1.6;
      group.add(roof);

      const neonIdx = i % neonConfigs.length;
      const neonCfg = neonConfigs[neonIdx];
      const signW = neonCfg.vertical ? 2.4 : 7.2;
      const signH = neonCfg.vertical ? 9.5 : 3.0;
      const signMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(signW, signH),
        neonMats[neonIdx]
      );
      signMesh.position.set(
        -side * (width * 0.5 + 0.18),
        10 + rand() * Math.min(22, height * 0.45),
        depth * 0.25
      );
      signMesh.rotation.y = side === -1 ? Math.PI * 0.36 : -Math.PI * 0.36;
      group.add(signMesh);

      const offsetX = side * (16 + width * 0.5 + rand() * 14);
      const baseZ = (i / BUILDING_COUNT) * BUILDING_SPAN;

      freezeStaticSubtree(group);
      freezeStaticSubtree(group);
      this.scene.add(group);
      this.buildings.push({ group, side, offsetX, baseZ });
    }
  }

  private computeFogRange(
    preset: WeatherPreset,
    viewDist: GraphicsSettings['viewDistance'],
    eyeComfort: boolean = false
  ): [number, number] {
    const cfg = WEATHER_PRESETS[preset];
    if (eyeComfort) {
      if (preset === 'pitch_black_night') {
        return [55, 345];
      }
      return [cfg.fogNear * 2.35, cfg.fogFar * 3.0];
    }
    if (preset === 'pitch_black_night') {
      if (viewDist === 'ultra') return [42, 295];
      if (viewDist === 'far') return [34, 235];
      return [24, 150];
    }
    if (viewDist === 'ultra') {
      return [cfg.fogNear * 2.25, cfg.fogFar * 2.85];
    }
    if (viewDist === 'far') {
      return [cfg.fogNear * 1.65, cfg.fogFar * 2.15];
    }
    return [cfg.fogNear, cfg.fogFar * 1.15];
  }

  public applyWeather(preset: WeatherPreset): void {
    this.currentWeather = preset;
    const cfg = WEATHER_PRESETS[preset];
    const isDarkNight = preset === 'pitch_black_night';

    this.scene.background = new THREE.Color(cfg.fogColor);
    this.scene.environmentIntensity = isDarkNight ? 0.20 : preset === 'thunder_storm' ? 0.28 : 0.85;
    const [fNear, fFar] = this.computeFogRange(preset, this.currentViewDistance, this.currentEyeComfort);
    this.scene.fog = new THREE.Fog(cfg.fogColor, fNear, fFar);

    this.hemiLight.color.set(cfg.hemiSky);
    this.hemiLight.groundColor.set(cfg.hemiGround);
    this.hemiLight.intensity = this.currentEyeComfort
      ? Math.max(cfg.hemiIntensity * 1.24, 0.92)
      : cfg.hemiIntensity;

    this.keyLight.color.set(cfg.keyColor);
    this.keyLight.intensity = cfg.keyIntensity;
    this.keyLight.position.set(...cfg.keyPos);

    this.rimLight.color.set(cfg.rimColor);
    this.rimLight.intensity = cfg.rimIntensity;

    this.renderer.toneMappingExposure = cfg.exposure;
    this.lampBulbMat.color.set(cfg.lampGlow);

    this.skyMat.map?.dispose();
    this.skyMat.map = createSkyBackdropTexture(cfg.skyTop, cfg.skyMid, cfg.skyHorizon);
    this.skyMat.needsUpdate = true;

    this.roadMat.map?.dispose();
    this.roadMat.map = createWetHighwayRoadTexture(
      cfg.roadTint,
      cfg.reflectionTintA,
      cfg.reflectionTintB
    );
    // Wet glossy dark asphalt reflects xenon headlights & red taillights realistically in Dark Night
    this.roadMat.roughness = isDarkNight ? 0.34 : preset === 'thunder_storm' ? 0.32 : 0.42;
    this.roadMat.metalness = isDarkNight ? 0.24 : 0.26;
    this.roadMat.needsUpdate = true;
  }

  private createWebGLRenderer(antialias: boolean, exposure: number): THREE.WebGLRenderer {
    const r = new THREE.WebGLRenderer({
      antialias,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = exposure;
    r.setPixelRatio(1);
    r.shadowMap.enabled = false;
    const canvas = r.domElement;
    canvas.className = 'pixel-canvas w-full h-full block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    return r;
  }

  public setAntialias(enabled: boolean): void {
    const target = Boolean(enabled);
    if (this.disposed || this.currentAntialias === target) return;
    const prevRenderer = this.renderer;
    const prevCanvas = prevRenderer.domElement;
    const prevEnv = this.scene.environment;
    const exposure = WEATHER_PRESETS[this.currentWeather]?.exposure ?? 1.18;
    try {
      const nextRenderer = this.createWebGLRenderer(target, exposure);
      const pmrem = new THREE.PMREMGenerator(nextRenderer);
      const roomEnv = new RoomEnvironment();
      this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
      roomEnv.dispose();
      pmrem.dispose();
      if (prevEnv && prevEnv !== this.scene.environment) {
        prevEnv.dispose();
      }
      this.unifiedMirrorTarget.texture.anisotropy = Math.min(
        4,
        nextRenderer.capabilities.getMaxAnisotropy()
      );
      if (prevCanvas.parentNode === this.container) {
        this.container.replaceChild(nextRenderer.domElement, prevCanvas);
      } else {
        this.container.appendChild(nextRenderer.domElement);
      }
      this.renderer = nextRenderer;
      this.currentAntialias = target;
      this.setResolution(this.currentResolution);
      prevRenderer.dispose();
    } catch (err) {
      console.warn('[ShutoScene] Unable to toggle WebGL anti-aliasing cleanly:', err);
    }
  }

  private applyGraphicsSettings(gfx: GraphicsSettings): void {
    const targetAntialias = Boolean(gfx.antialiasing);
    if (targetAntialias !== this.currentAntialias) {
      this.setAntialias(targetAntialias);
    }
    const eyeComfort = Boolean(gfx.eyeComfortMode);
    const effectiveResolution: PixelResolution = eyeComfort ? 'native' : gfx.resolution;
    if (effectiveResolution !== this.currentResolution) {
      this.setResolution(effectiveResolution);
    }
    if (gfx.viewDistance !== this.currentViewDistance || eyeComfort !== this.currentEyeComfort) {
      this.currentViewDistance = gfx.viewDistance;
      this.currentEyeComfort = eyeComfort;
      const cfg = WEATHER_PRESETS[this.currentWeather];
      const [fNear, fFar] = this.computeFogRange(this.currentWeather, gfx.viewDistance, eyeComfort);
      this.scene.fog = new THREE.Fog(cfg.fogColor, fNear, fFar);
      this.hemiLight.intensity = eyeComfort
        ? Math.max(cfg.hemiIntensity * 1.24, 0.92)
        : cfg.hemiIntensity;
    }
    if (gfx.reflections !== this.currentReflections) {
      this.currentReflections = gfx.reflections;
      if (gfx.reflections === 'high') {
        this.roadMat.roughness = 0.42;
        this.roadMat.metalness = 0.26;
      } else {
        this.roadMat.roughness = 0.78;
        this.roadMat.metalness = 0.06;
      }
      this.roadMat.needsUpdate = true;
    }
  }

  public setResolution(res: PixelResolution): void {
    this.currentResolution = res;
    const rect = this.container.getBoundingClientRect();
    let [w, h] = RES_DIMENSIONS[res] ?? RES_DIMENSIONS.crisp;
    if (res === 'native' && rect.width > 0 && rect.height > 0) {
      const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
      w = Math.max(640, Math.min(3840, Math.round(rect.width * dpr)));
      h = Math.max(360, Math.min(2160, Math.round(rect.height * dpr)));
    }
    this.renderer.setSize(w, h, false);
    const canvas = this.renderer.domElement;
    if (res === 'fhd' || res === 'native') {
      canvas.classList.remove('pixel-canvas');
      canvas.style.imageRendering = 'auto';
    } else {
      canvas.classList.add('pixel-canvas');
      canvas.style.imageRendering = '';
    }
    const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : w / h;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public getRenderedRivals(): Array<{ id: string; x: number; z: number; speedKmh: number; yaw: number }> {
    const out: Array<{ id: string; x: number; z: number; speedKmh: number; yaw: number }> = [];
    for (const [id, entry] of this.remoteRigs.entries()) {
      out.push({
        id,
        x: entry.smoothX,
        z: entry.smoothZ,
        speedKmh: entry.smoothSpeedKmh,
        yaw: entry.smoothYaw,
      });
    }
    return out;
  }

  public resizeOverlay(): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(180, Math.floor(rect.height));
    if (this.currentResolution === 'native') {
      this.setResolution('native');
    }
    if (this.overlayCanvas.width !== w || this.overlayCanvas.height !== h) {
      this.overlayCanvas.width = w;
      this.overlayCanvas.height = h;
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private emitParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
    scale: number,
    colorHex: number
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.hidden = false;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.scale = scale;
    p.color.setHex(colorHex);
  }

  public renderFrame(state: SceneRenderState, dt: number): void {
    if (this.disposed) return;

    const mapId: MapId = state.mapId ?? 'shuto_c1';
    const playerRole: PlayerRole = state.playerRole ?? 'racer';
    const playerCustom = state.playerCustomization ?? createDefaultCustomization(state.playerCarModel);
    const gfx: GraphicsSettings = state.graphics ?? {
      ...DEFAULT_GRAPHICS_SETTINGS,
      resolution: state.resolution,
    };

    if (state.weather !== this.currentWeather) {
      this.applyWeather(state.weather);
    }
    this.applyGraphicsSettings(gfx);

    const detailMode: 'showroom' | 'gameplay' = state.showroomMode ? 'showroom' : 'gameplay';
    const desiredPlayerKey = makeCarBuildKey(state.playerCarModel, playerCustom, playerRole, detailMode, state.selfId);
    if (desiredPlayerKey !== this.currentPlayerBuildKey) {
      this.scene.remove(this.playerRig.group);
      disposeVehicleRig(this.playerRig);
      this.currentPlayerBuildKey = desiredPlayerKey;
      this.playerRig = buildJdmPlayerCar(state.playerCarModel, playerCustom, playerRole, detailMode, state.selfId);
      this.scene.add(this.playerRig.group);
      this.cockpitRig.setCarColor(state.playerCarModel, playerCustom.paintHex, playerRole);
    }

    const isDarkNight = this.currentWeather === 'pitch_black_night';
    const rideOffset = state.rideHeightOffset ?? 0;
    const baseBodyY = (this.playerRig.baseBodyY ?? 0) + rideOffset;

    // Live toggleable JDM Fog Lights, Underglow night boost, & Passive Ghosting!
    if (this.playerRig.fogLightMat) {
      this.playerRig.fogLightMat.emissiveIntensity = playerCustom.fogLightsOn ? (isDarkNight ? 3.8 : 2.4) : 0.05;
    }
    if (this.playerRig.underglowMat) {
      this.playerRig.underglowMat.opacity = state.showroomMode ? 0.92 : isDarkNight ? 0.98 : 0.78;
    }
    this.playerRig.setPassiveGhost?.(state.player.passiveMode && !state.showroomMode);

    // INTERACTIVE 3D GARAGE SHOWROOM MODE:
    // Hides highway/traffic/rain and places the player's car stationary on a lit neon turntable with 3D sculpted rims!
    if (state.showroomMode) {
      this.wasInShowroom = true;
      for (let i = 0; i < this.roadSegments.length; i++) this.roadSegments[i].group.visible = false;
      for (let i = 0; i < this.gantries.length; i++) this.gantries[i].group.visible = false;
      for (let i = 0; i < this.buildings.length; i++) this.buildings[i].group.visible = false;
      for (const rig of this.npcRigs.values()) rig.group.visible = false;
      for (const entry of this.remoteRigs.values()) entry.rig.group.visible = false;
      this.cockpitRig.group.visible = false;
      this.highBeamGroup.visible = false;
      this.skyMesh.visible = false;
      this.particleMesh.visible = false;
      this.headlightSpot.intensity = 0;
      this.highBeamSplashLight.intensity = 0;
      this.boostLight.intensity = 0;
      this.copStrobeLight.intensity = 0;

      this.showroomGroup.visible = true;
      if (!this.showroomLightsAttached) {
        this.scene.add(this.showroomSpotTarget);
        this.scene.add(this.showroomKeyLight);
        this.scene.add(this.showroomRimLight);
        this.scene.add(this.showroomFillLight);
        this.showroomLightsAttached = true;
      }
      this.scene.background = this.showroomBgColor;
      this.scene.environmentIntensity = 0.85;
      this.scene.fog = new THREE.Fog(0x070b14, 16, 46);
      this.hemiLight.intensity = 1.05;
      this.keyLight.intensity = 0.85;
      this.showroomKeyLight.intensity = 56;
      this.showroomRimLight.intensity = 20;
      this.showroomFillLight.intensity = 14;

      const glowHex =
        playerCustom.underglowHex && playerCustom.underglowHex !== 'none'
          ? playerCustom.underglowHex
          : '#38bdf8';
      this.showroomRingMat.color.set(glowHex);

      // Center car completely stationary on the turntable & honor exact stance + Forza rideHeight!
      this.playerRig.group.visible = true;
      this.playerRig.setCockpitWindshieldMode?.(false);
      this.playerRig.group.position.set(0, 0.02, 0);
      this.playerRig.group.rotation.set(0, 0, 0);
      this.playerRig.chassisGroup.rotation.set(0, 0, 0);
      this.playerRig.bodyGroup.rotation.set(0, 0, 0);
      this.playerRig.bodyGroup.position.y = baseBodyY;
      if (this.playerRig.frontWheelSteerPivots) {
        for (const p of this.playerRig.frontWheelSteerPivots) p.rotation.y = 0;
      }
      if (this.playerRig.flameGroup) this.playerRig.flameGroup.visible = false;
      for (const mat of this.playerRig.brakeMats) mat.emissiveIntensity = 1.9;
      this.playerRig.leftSignalMat.color.setHex(0x3a2409);
      this.playerRig.leftSignalMat.emissiveIntensity = 0.0;
      this.playerRig.rightSignalMat.color.setHex(0x3a2409);
      this.playerRig.rightSignalMat.emissiveIntensity = 0.0;

      const yaw = state.showroomYaw ?? 0.68;
      const pitch = Math.max(0.08, Math.min(0.72, state.showroomPitch ?? 0.24));
      const radius = 5.45;
      const camPx = Math.sin(yaw) * Math.cos(pitch) * radius;
      const camPy = Math.sin(pitch) * radius + 0.55;
      const camPz = Math.cos(yaw) * Math.cos(pitch) * radius;

      // Center car cleanly between left Garage drawer and right Live Specs panel!
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const offsetShift = -0.22;
      this.camera.position.set(camPx + rightX * offsetShift, camPy, camPz + rightZ * offsetShift);
      this.camera.lookAt(rightX * offsetShift, 0.66, rightZ * offsetShift);
      if (Math.abs(this.camera.fov - 44) > 0.1) {
        this.camera.fov = 44;
        this.camera.updateProjectionMatrix();
      }
      this.renderer.render(this.scene, this.camera);
      this.overlayCtx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
      return;
    }

    if (this.wasInShowroom) {
      this.wasInShowroom = false;
      this.showroomGroup.visible = false;
      this.showroomKeyLight.intensity = 0;
      this.showroomRimLight.intensity = 0;
      this.showroomFillLight.intensity = 0;
      if (this.showroomLightsAttached) {
        this.scene.remove(this.showroomSpotTarget);
        this.scene.remove(this.showroomKeyLight);
        this.scene.remove(this.showroomRimLight);
        this.scene.remove(this.showroomFillLight);
        this.showroomLightsAttached = false;
      }
      this.skyMesh.visible = true;
      this.particleMesh.visible = true;
      for (let i = 0; i < this.buildings.length; i++) this.buildings[i].group.visible = true;
      this.applyWeather(this.currentWeather);
    }

    // Lightning 3D storm surge across hemi, key, and rim lights during Thunder Storm!
    const lightning = state.lightningAlpha ?? 0;
    const weatherPresetCfg = WEATHER_PRESETS[this.currentWeather];
    if (lightning > 0.01) {
      const flickerMod = 0.72 + 0.28 * Math.sin(state.elapsedSec * 62);
      const boltPower = lightning * flickerMod;
      this.hemiLight.intensity = weatherPresetCfg.hemiIntensity + boltPower * 3.6;
      this.keyLight.intensity = weatherPresetCfg.keyIntensity + boltPower * 4.8;
      this.rimLight.intensity = weatherPresetCfg.rimIntensity + boltPower * 4.0;
    } else {
      this.hemiLight.intensity = weatherPresetCfg.hemiIntensity;
      this.keyLight.intensity = weatherPresetCfg.keyIntensity;
      this.rimLight.intensity = weatherPresetCfg.rimIntensity;
    }

    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    const spec = state.spectateTarget ?? null;
    const focusX = spec ? spec.x : state.player.x;
    const focusZ = spec ? spec.z : state.player.z;
    const focusYaw = spec ? spec.yaw : state.player.yaw;
    const focusSpeedKmh = spec ? spec.speedKmh : state.player.speedKmh;
    const playerZ = focusZ;
    const baseCurve = roadCurveOffset(playerZ, mapId);
    const baseSlope = roadCurveSlope(playerZ, mapId);
    const roadTangentYaw = -Math.atan(baseSlope);
    const rawBaseElev = roadElevationAtZ(playerZ, mapId);
    const mapChanged = Boolean(this.lastRenderMapId && this.lastRenderMapId !== mapId);
    // Keep baseElev strictly locked to the road elevation directly under the player's wheels (y = 0)
    // so mid-run JCT Fork district switches NEVER cause the road deck to jump above/under the car!
    this.lastRenderMapId = mapId;
    this.mapTransitionElevOffset = 0;
    const baseElev = rawBaseElev;
    const rawPitch = roadPitchSlopeAtZ(playerZ, mapId);
    const rawLookElev = roadElevationAtZ(playerZ + 44, mapId) - rawBaseElev;
    const pitchLerp = mapChanged || clampedDt <= 0 ? 1 : 1 - Math.exp(-10 * clampedDt);
    this.smoothBasePitch += (rawPitch - this.smoothBasePitch) * pitchLerp;
    this.smoothLookElev += (rawLookElev - this.smoothLookElev) * pitchLerp;

    const hazardBlink = Math.floor(state.elapsedSec * 5.2) % 2 === 0;
    const policeBlink = Math.floor(state.elapsedSec * 7.5) % 2 === 0;
    const isCockpit = !spec && state.cameraMode === 'cockpit' && state.phase !== 'title';
    const usingBuiltInCockpit = isCockpit && Boolean(this.playerRig.hasBuiltInInterior);
    const oncomingOn = Boolean(state.oncomingTraffic);

    // ZERO JDM cockpit work outside standard first-person!
    if (isCockpit && !usingBuiltInCockpit) {
      this.cockpitRig.setInteriorNeon(playerCustom.interiorNeonOn, playerCustom.interiorNeonHex);
      this.cockpitRig.setCopMode(playerRole === 'cop', state.player.sirenOn, policeBlink);
      this.cockpitRig.setHandbrake(state.player.isHandbraking);
    }

    // Pulse lane-closure & construction arrow amber beacons
    this.hazardBeaconMat.color.setHex(hazardBlink ? 0xff9800 : 0x7c2d12);
    this.constructionArrowMatShared.color.setHex(hazardBlink ? 0xfbbf24 : 0x78350f);

    if (state.phase === 'title') {
      this.smoothLookAngle = 0;
    } else {
      const maxLookYaw = isCockpit ? FIRST_PERSON_MAX_LOOK_YAW : THIRD_PERSON_MAX_LOOK_YAW;
      this.smoothLookAngle = stepCockpitLookAngle(this.smoothLookAngle, state.lookDir, clampedDt, maxLookYaw);
    }
    const lookBackRatio = state.phase !== 'title' ? Math.max(0, -Math.cos(this.smoothLookAngle)) : 0;
    const sideLookRatio = state.phase !== 'title' ? Math.abs(Math.sin(this.smoothLookAngle)) : 0;
    const isLookingAround = state.phase !== 'title' && Math.abs(this.smoothLookAngle) > 0.12;

    // 1. Update recycled dynamic variable-lane 3D curved + elevated highway segments & setpieces!
    const activeSegCount =
      gfx.viewDistance === 'ultra' ? SEGMENT_COUNT : gfx.viewDistance === 'far' ? 33 : 22;
    const baseRearSegs = isCockpit ? 8 : 4;
    const rearSegs = Math.round(baseRearSegs + lookBackRatio * 14 + sideLookRatio * 4);
    const baseSegIndex = Math.floor(playerZ / SEGMENT_LENGTH);
    for (let i = 0; i < this.roadSegments.length; i++) {
      const seg = this.roadSegments[i];
      if (i >= activeSegCount) {
        seg.group.visible = false;
        continue;
      }
      seg.group.visible = true;
      const worldSegIdx = baseSegIndex + (i - rearSegs);
      const segWorldZ = worldSegIdx * SEGMENT_LENGTH;
      const relZ = -(segWorldZ - playerZ);
      const curveX = roadCurveOffset(segWorldZ, mapId) - baseCurve;
      const relY = roadElevationAtZ(segWorldZ, mapId) - baseElev;
      const slope = roadCurveSlope(segWorldZ, mapId);
      const pitch = roadPitchSlopeAtZ(segWorldZ, mapId);

      seg.group.position.set(curveX, relY, relZ);
      seg.group.rotation.order = 'YXZ';
      seg.group.rotation.y = -Math.atan(slope);
      seg.group.rotation.x = Math.atan(pitch);

      const splitsOn = state.roadSplitsEnabled !== false;
      const constructionOn = state.constructionZonesEnabled !== false;
      const hazardOpts: RoadHazardOptions = {
        roadSplitsEnabled: splitsOn,
        constructionZonesEnabled: constructionOn,
      };

      // Dirty-cache static per-segment geometry & setpieces (recompute on recycle, map change, or hazard toggles!)
      if (
        seg.lastWorldSegIdx !== worldSegIdx ||
        seg.lastMapId !== mapId ||
        seg.lastOncoming !== oncomingOn ||
        seg.lastSplitsOn !== splitsOn ||
        seg.lastConstructionOn !== constructionOn
      ) {
        seg.lastWorldSegIdx = worldSegIdx;
        seg.lastMapId = mapId;
        seg.lastOncoming = oncomingOn;
        seg.lastSplitsOn = splitsOn;
        seg.lastConstructionOn = constructionOn;

        const bounds = getRoadBoundsAtZ(segWorldZ, mapId, hazardOpts);
        seg.leftWall.visible = !oncomingOn;
        seg.leftWall.position.x = bounds.leftEdgeX - 0.22;
        seg.rightWall.position.x = bounds.rightEdgeX + 0.22;
        seg.oncomingDeckGroup.visible = oncomingOn;

        const isTunnel = bounds.feature === 'tunnel' && !oncomingOn;
        seg.tunnelShell.visible = isTunnel;
        seg.upperViaductGroup.visible = !isTunnel;

        const absIdx = Math.abs(worldSegIdx);
        // 1:1 deterministic street light pole visibility & median concrete footing alignment!
        seg.lampPoleGroup.visible = !isTunnel && absIdx % 2 === 0;
        seg.leftLampGroup.position.x = oncomingOn
          ? ONCOMING_MEDIAN_CENTER_X
          : -(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 0.48);
        seg.leftLampFooting.visible = oncomingOn;
        seg.leftLampOncomingArm.visible = oncomingOn;
        seg.leftLampOncomingBulb.visible = oncomingOn;

        seg.bridgeTowers.visible = bounds.feature === 'suspension_bridge' && absIdx % 5 === 0;
        seg.bridgeLeftPylon.position.x = oncomingOn
          ? ONCOMING_MEDIAN_CENTER_X
          : -(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 1.4);
        seg.bridgeLeftAccent.position.x = oncomingOn
          ? ONCOMING_MEDIAN_CENTER_X + 0.62
          : -(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 0.78);

        // Non-repeating deterministic hash for overhead crossing overpasses (with subtle angle variation!)
        const hashA = (absIdx * 37 + 11) % 13;
        const hashB = (absIdx * 23 + 5) % 17;
        const showOverpass =
          (bounds.feature === 'overpass_crossing' || bounds.feature === 'flyover_climb') &&
          (hashA === 0 || hashB === 0);
        seg.showOverpass = showOverpass;
        seg.crossingOverpass.visible = showOverpass;
        if (showOverpass) {
          seg.crossingOverpass.rotation.y = oncomingOn ? 0 : (((absIdx * 7) % 5) - 2) * 0.08;
          seg.overpassLeftPier.position.x = oncomingOn ? -19.5 : -HIGHWAY_CONFIG.ROAD_HALF_WIDTH - 2.6;
          seg.overpassMedianPier.visible = oncomingOn;
        }

        // True Over-AND-Under Flyovers: active cross-highway running UNDERNEATH our elevated deck!
        const underHash = (absIdx * 31 + 7) % 11 === 0 || (absIdx * 19 + 3) % 13 === 0;
        const showUnderpass =
          (bounds.feature === 'flyover_climb' || bounds.feature === 'suspension_bridge') &&
          underHash &&
          !showOverpass;
        seg.showUnderpass = showUnderpass;
        seg.underpassDeck.visible = showUnderpass;
        if (showUnderpass) {
          seg.underpassDeck.rotation.y = (((absIdx * 11) % 5) - 2) * 0.1;
        }

        seg.tollArch.visible = bounds.feature === 'toll_plaza' && absIdx % 5 === 1;
        seg.tollLeftCol.position.x = oncomingOn
          ? ONCOMING_MEDIAN_CENTER_X
          : -(HIGHWAY_CONFIG.ROAD_HALF_WIDTH + 1.2);
        if (seg.tollArch.visible) {
          const barriers = getTollGateBarriersAtZ(segWorldZ, mapId);
          for (const armInfo of seg.tollLaneArms) {
            const smashKey = `${worldSegIdx}:${armInfo.lane}`;
            const isSmashed = this.smashedTollKeys.has(smashKey);
            const closed = Boolean(barriers?.closedLanes.includes(armInfo.lane)) && !isSmashed;
            armInfo.armMesh.visible = !isSmashed;
            armInfo.armPivot.rotation.z = closed ? 0 : Math.PI * 0.45;
            armInfo.lightMat.color.setHex(closed ? 0xff2b44 : 0x22c55e);
          }
        }

        const leftClosedW = Math.max(0, bounds.leftEdgeX - -HIGHWAY_CONFIG.ROAD_HALF_WIDTH);
        if (leftClosedW > 0.25) {
          seg.leftShoulderMask.visible = true;
          seg.leftShoulderMask.scale.x = leftClosedW;
          seg.leftShoulderMask.position.x = -HIGHWAY_CONFIG.ROAD_HALF_WIDTH + leftClosedW * 0.5;
          seg.leftHazardBeacon.visible = i % 2 === 0;
          seg.leftHazardBeacon.position.x = bounds.leftEdgeX - 0.15;
        } else {
          seg.leftShoulderMask.visible = false;
          seg.leftHazardBeacon.visible = false;
        }

        const rightClosedW = Math.max(0, HIGHWAY_CONFIG.ROAD_HALF_WIDTH - bounds.rightEdgeX);
        if (rightClosedW > 0.25) {
          seg.rightShoulderMask.visible = true;
          seg.rightShoulderMask.scale.x = rightClosedW;
          seg.rightShoulderMask.position.x = HIGHWAY_CONFIG.ROAD_HALF_WIDTH - rightClosedW * 0.5;
          seg.rightHazardBeacon.visible = i % 2 === 0;
          seg.rightHazardBeacon.position.x = bounds.rightEdgeX + 0.15;
        } else {
          seg.rightShoulderMask.visible = false;
          seg.rightHazardBeacon.visible = false;
        }

        // Update Architectural 3D JCT Fork Separator & Dynamic Construction Zone props (matched 1:1 to physical width!)
        const haz = getRoadHazardAtZ(segWorldZ, mapId, hazardOpts);
        if (haz.fork?.active) {
          seg.forkDividerGroup.visible = true;
          const halfDiv = Math.max(0.55, haz.fork.dividerRightX);
          seg.forkGorePlane.scale.x = halfDiv * 2.02;
          seg.forkLeftRail.position.x = -Math.max(0.48, halfDiv - 0.08);
          seg.forkRightRail.position.x = Math.max(0.48, halfDiv - 0.08);
          seg.forkBarrierGroup.scale.x = Math.min(1.15, Math.max(0.65, halfDiv / 1.45));
          seg.forkNoseGroup.visible = haz.fork.progress < 0.055;
          seg.forkSignBoard.visible = haz.fork.progress < 0.055 || absIdx % 6 === 0;
          if (state.jctBranchingEnabled !== false) {
            const branches = getJctForkBranches(mapId);
            const signKey = `${branches.leftMap}|${branches.rightMap}`;
            let signMat = this.forkBranchSignMaterials.get(signKey);
            if (!signMat) {
              const tex = createGantrySignTexture(
                `◄ ${branches.leftLabel.slice(0, 14)}`,
                `${branches.rightLabel.slice(0, 14)} ►`,
                '#38bdf8',
                '#facc15'
              );
              signMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
              this.forkBranchSignMaterials.set(signKey, signMat);
            }
            seg.forkSignBoard.material = signMat;
          } else if (this.defaultForkSignMat) {
            seg.forkSignBoard.material = this.defaultForkSignMat;
          }
        } else {
          seg.forkDividerGroup.visible = false;
        }
        if (haz.construction?.active) {
          seg.constructionGroup.visible = true;
          seg.constructionGroup.position.x =
            (haz.construction.blockedMinX + haz.construction.blockedMaxX) * 0.5;
          seg.constructionGroup.scale.x = haz.construction.blockedSide === 'left' ? -1 : 1;
          seg.constructionArrowGroup.visible = haz.construction.progress < 0.14 || absIdx % 5 === 0;
        } else {
          seg.constructionGroup.visible = false;
        }
      }

      if (seg.showOverpass) {
        seg.crossingCarLights.position.x = ((state.elapsedSec * 14 + worldSegIdx * 7) % 28) - 14;
      }
      if (seg.showUnderpass) {
        seg.underpassCarLights.position.x = ((state.elapsedSec * 18 + worldSegIdx * 9) % 32) - 16;
      }
    }

    // 2. Update overhead highway gantries (hidden inside tunnels; median pillar aligns 1:1 when oncoming ON!)
    const baseGantryIdx = Math.floor(playerZ / GANTRY_SPACING);
    const rearGantries = lookBackRatio > 0.35 ? 3 : 1;
    for (let i = 0; i < this.gantries.length; i++) {
      const g = this.gantries[i];
      const worldGantryIdx = baseGantryIdx + i - rearGantries;
      const worldZ = worldGantryIdx * GANTRY_SPACING + HIGHWAY_GANTRY_PHASE_Z;
      const relZ = -(worldZ - playerZ);
      const curveX = roadCurveOffset(worldZ, mapId) - baseCurve;
      const relY = roadElevationAtZ(worldZ, mapId) - baseElev;
      const slope = roadCurveSlope(worldZ, mapId);
      const boundsAtG = getRoadBoundsAtZ(worldZ, mapId);

      g.group.visible = boundsAtG.feature !== 'tunnel';
      g.leftPillar.position.x = oncomingOn ? ONCOMING_MEDIAN_CENTER_X : -HIGHWAY_CONFIG.ROAD_HALF_WIDTH - 0.5;
      g.leftPlinth.visible = oncomingOn;
      g.group.position.set(curveX, relY, relZ);
      g.group.rotation.y = -Math.atan(slope);
    }

    // 3. Update flanking Tokyo skyline buildings (shift left buildings further left when 2-lane oncoming side is ON!)
    const behindBuildingMargin = 75 + lookBackRatio * 240;
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      const mod = ((b.baseZ - playerZ) % BUILDING_SPAN + BUILDING_SPAN) % BUILDING_SPAN;
      const aheadDist = mod - behindBuildingMargin;
      const worldZ = playerZ + aheadDist;
      const relZ = -aheadDist;
      const curveX = roadCurveOffset(worldZ, mapId) - baseCurve;
      const relY = (roadElevationAtZ(worldZ, mapId) - baseElev) * 0.35;
      const extraLeft = oncomingOn && b.side === -1 ? -9.8 : 0;

      b.group.position.set(curveX + b.offsetX + extraLeft, relY, relZ);
    }

    // 4. Update player exterior car (hidden when spectating another racer or inside custom JDM cockpit)
    this.playerRig.group.visible = !spec && (!isCockpit || usingBuiltInCockpit);
    this.playerRig.setCockpitWindshieldMode?.(usingBuiltInCockpit);
    this.playerRig.group.position.set(state.player.x, 0, 0);
    this.playerRig.group.rotation.order = 'YXZ';
    this.playerRig.group.rotation.y = roadTangentYaw;
    this.playerRig.group.rotation.x = Math.atan(this.smoothBasePitch) * 0.85;
    this.playerRig.chassisGroup.rotation.y = state.player.yaw;
    this.playerRig.bodyGroup.rotation.z = state.player.bodyRoll;
    // Steady suspension height — zero synthetic vertical sine hop!
    this.playerRig.bodyGroup.position.y = baseBodyY;

    // 4B. Police Helicopter Sweeping Spotlight Cone (Heat 4-5★ — moves in real world Z so 185+ MPH NOS outruns it!)
    if (state.heliActive && state.phase === 'playing') {
      this.heliSpotlightGroup.visible = true;
      const hx = state.heliSpotX ?? 0;
      const hz = state.heliSpotZ ?? playerZ;
      const hRelZ = -(hz - playerZ);
      const hCurveX = roadCurveOffset(hz, mapId) - baseCurve;
      const hRelY = roadElevationAtZ(hz, mapId) - baseElev;
      this.heliSpotlightGroup.position.set(hCurveX + hx, hRelY, hRelZ);
      this.heliSpotLight.intensity = isDarkNight ? 36 : 24;
    } else {
      this.heliSpotlightGroup.visible = false;
      this.heliSpotLight.intensity = 0;
    }

    // 4C. Cop EMP Pulse Shockwave Ring & Pit Ram Surge Aura!
    const empAlpha = state.empPulseAlpha ?? 0;
    if (empAlpha > 0.02) {
      this.empRingMesh.visible = true;
      const radiusScale = 2.2 + (1 - empAlpha) * 26;
      this.empRingMesh.position.set(focusX, 0.22, 0);
      this.empRingMesh.scale.set(radiusScale, radiusScale, 1);
      this.empRingMat.opacity = empAlpha * 0.85;
    } else {
      this.empRingMesh.visible = false;
    }

    const pitActive = Boolean(state.pitRamActive) && !isCockpit && !spec;
    this.pitRamAuraMesh.visible = pitActive;
    if (pitActive) {
      this.pitRamAuraMesh.position.set(state.player.x, 0.55, -2.25);
      this.pitRamAuraMesh.rotation.y = roadTangentYaw + state.player.yaw;
      this.pitRamAuraMat.opacity = 0.36 + Math.sin(state.elapsedSec * 45) * 0.14;
    }

    // 4D. 4-5★ Police Single-Lane Spike Strips
    const strips = state.spikeStrips ?? [];
    for (let s = 0; s < this.spikeStripPool.length; s++) {
      const slot = this.spikeStripPool[s];
      const strip = strips[s];
      if (!strip || state.phase !== 'playing') {
        slot.group.visible = false;
        continue;
      }
      const sRelZ = -(strip.z - playerZ);
      if (sRelZ < -320 || sRelZ > 45) {
        slot.group.visible = false;
        continue;
      }
      slot.group.visible = true;
      const sCurveX = roadCurveOffset(strip.z, mapId) - baseCurve;
      const sRelY = roadElevationAtZ(strip.z, mapId) - baseElev;
      const sSlope = roadCurveSlope(strip.z, mapId);
      slot.group.position.set(sCurveX + strip.x, sRelY, sRelZ);
      slot.group.rotation.y = -Math.atan(sSlope);
      slot.beaconMat.color.setHex(
        strip.triggered ? 0x64748b : policeBlink ? 0xff1e27 : 0xfbbf24
      );
    }

    // 4E. Robber Smoke Screen 3D Clouds
    const smokeList = state.smokeClouds ?? [];
    for (let sc = 0; sc < this.smokeCloudPool.length; sc++) {
      const slot = this.smokeCloudPool[sc];
      const cloud = smokeList[sc];
      if (!cloud || state.phase !== 'playing') {
        slot.group.visible = false;
        continue;
      }
      const cRelZ = -(cloud.z - playerZ);
      if (cRelZ < -260 || cRelZ > 90) {
        slot.group.visible = false;
        continue;
      }
      slot.group.visible = true;
      const cCurveX = roadCurveOffset(cloud.z, mapId) - baseCurve;
      const cRelY = roadElevationAtZ(cloud.z, mapId) - baseElev;
      const lifeRatio = Math.max(0.05, Math.min(1, cloud.ttl / 6.0));
      const expandScale = 1.0 + (1 - lifeRatio) * 1.25;
      slot.group.position.set(cCurveX + cloud.x, cRelY + 0.15, cRelZ);
      slot.group.scale.set(expandScale * 1.55, expandScale * 1.15, expandScale * 1.55);
      slot.group.rotation.y = state.elapsedSec * 0.65 + cloud.id * 0.9;
      slot.mat.opacity = Math.min(0.84, lifeRatio * 0.92);
    }

    // 4F. Krillion Road Shrimp Powerup (hovering, spinning, + subtle X-ray outline through cars when in range)
    const kShrimp = state.krillionShrimp;
    if (kShrimp && kShrimp.active && state.phase === 'playing') {
      const roadY = roadElevationAtZ(kShrimp.z, mapId);
      const bobY = roadY + 1.35 + Math.sin(state.elapsedSec * 3.2) * 0.25;
      const spinY = state.elapsedSec * 1.95;
      const tiltZ = Math.sin(state.elapsedSec * 2.1) * 0.08;
      this.krillionShrimpGroup.visible = true;
      this.krillionShrimpGroup.position.set(kShrimp.x, bobY, kShrimp.z);
      this.krillionShrimpGroup.rotation.set(0, spinY, tiltZ);
      this.krillionShrimpRingMat.opacity = 0.55 + 0.25 * Math.sin(state.elapsedSec * 4.5);

      const distM = Math.hypot(kShrimp.x - state.player.x, kShrimp.z - state.player.z);
      if (distM <= 240) {
        const proximityAlpha = Math.max(0.14, Math.min(0.42, (1 - distM / 240) * 0.45));
        this.krillionShrimpXrayMat.opacity = proximityAlpha;
        this.krillionShrimpXrayGroup.visible = true;
        this.krillionShrimpXrayGroup.position.set(kShrimp.x, bobY, kShrimp.z);
        this.krillionShrimpXrayGroup.rotation.set(0, spinY, tiltZ);
      } else {
        this.krillionShrimpXrayGroup.visible = false;
      }
    } else {
      this.krillionShrimpGroup.visible = false;
      this.krillionShrimpXrayGroup.visible = false;
    }

    // Crown placement is handled cleanly after camera setup so both 3rd-person rival crowns
    // and 1st-person dashboard floating crowns align to the active camera/cockpit!

    if (state.phase !== 'paused') {
      const wheelDeltaRad =
        ((state.player.speedKmh * HIGHWAY_CONFIG.KMH_TO_MPS) / (this.playerRig.wheelRadius ?? 0.32)) *
        clampedDt;
      if (this.playerRig.wheelSpinPivots) {
        for (const wp of this.playerRig.wheelSpinPivots) {
          wp.rotation.x -= wheelDeltaRad;
        }
      }
      if (this.playerRig.frontWheelSteerPivots) {
        const steerRad = -state.player.steerInput * 0.34;
        for (const sp of this.playerRig.frontWheelSteerPivots) {
          sp.rotation.y = steerRad;
        }
      }
    }

    // Police player car roof strobe animation + real 3D strobe illumination!
    const hasPlayerBeacons =
      (this.playerRig.beaconLeftMat && this.playerRig.beaconRightMat) ||
      ((this.playerRig.beaconLeftMats?.length ?? 0) > 0 && (this.playerRig.beaconRightMats?.length ?? 0) > 0);
    if (hasPlayerBeacons) {
      const sirenActive = playerRole === 'cop' && state.player.sirenOn;
      if (this.playerRig.beaconLeftMat && this.playerRig.beaconRightMat) {
        this.playerRig.beaconLeftMat.color.setHex(sirenActive ? (policeBlink ? 0xff1e27 : 0x3b0a0c) : 0x551218);
        this.playerRig.beaconRightMat.color.setHex(sirenActive ? (policeBlink ? 0x0a1c42 : 0x3b82f6) : 0x10254a);
      }
      if (this.playerRig.beaconLeftMats) {
        for (const m of this.playerRig.beaconLeftMats) {
          m.color.setHex(sirenActive && policeBlink ? 0xff2233 : 0x450a0a);
          m.emissive.setHex(0xff1e27);
          m.emissiveIntensity = sirenActive && policeBlink ? 4.8 : 0.25;
        }
      }
      if (this.playerRig.beaconRightMats) {
        for (const m of this.playerRig.beaconRightMats) {
          m.color.setHex(sirenActive && !policeBlink ? 0x38bdf8 : 0x0a1c42);
          m.emissive.setHex(0x2563eb);
          m.emissiveIntensity = sirenActive && !policeBlink ? 4.8 : 0.25;
        }
      }
      if (sirenActive && state.phase !== 'title') {
        this.copStrobeLight.intensity = isDarkNight ? 32 : 22;
        this.copStrobeLight.color.setHex(policeBlink ? 0xff1e27 : 0x2563eb);
        this.copStrobeLight.position.set(state.player.x + (policeBlink ? -0.45 : 0.45), 2.1, -0.5);
      } else {
        this.copStrobeLight.intensity = 0;
      }
    } else {
      this.copStrobeLight.intensity = 0;
    }

    // Real 3D Headlights & High-Beams (dual-zone HID xenon low-beam pool + long-throw projector aimed along road curve!)
    const highBeamsActive = state.player.highBeamsOn && state.phase !== 'title';
    const aimCurveX = roadCurveOffset(playerZ + 46, mapId) - baseCurve;
    const totalAimYaw = roadTangentYaw + state.player.yaw * 0.65;
    this.headlightSpot.position.set(state.player.x, isDarkNight ? 1.02 : 0.95, -1.85);
    this.headlightTarget.position.set(
      state.player.x + aimCurveX * 0.36 - Math.sin(totalAimYaw) * (highBeamsActive ? 62 : 48),
      (highBeamsActive ? 1.4 : isDarkNight ? 0.42 : 0.65) + this.smoothLookElev * 0.45,
      -(highBeamsActive ? 62 : 48) * Math.cos(totalAimYaw)
    );
    this.headlightTarget.updateMatrixWorld();

    if (highBeamsActive) {
      this.headlightSpot.color.setHex(0xf2f8ff);
      this.headlightSpot.intensity = isDarkNight ? 92 : 46;
      this.headlightSpot.distance = isDarkNight ? 260 : 170;
      this.headlightSpot.angle = isDarkNight ? 0.80 : 0.60;
      this.headlightSpot.penumbra = 0.68;
      this.highBeamSplashLight.color.setHex(0xe8f5ff);
      this.highBeamSplashLight.intensity = isDarkNight ? 24 : 18;
      this.highBeamSplashLight.distance = isDarkNight ? 72 : 48;
      this.highBeamSplashLight.position.set(state.player.x + aimCurveX * 0.16, 1.55, -20);
    } else {
      this.headlightSpot.color.setHex(isDarkNight ? 0xf5f9ff : 0xeef8ff);
      this.headlightSpot.intensity = isDarkNight ? 36 : 10.5;
      this.headlightSpot.distance = isDarkNight ? 175 : 72;
      this.headlightSpot.angle = isDarkNight ? 0.82 : 0.46;
      this.headlightSpot.penumbra = isDarkNight ? 0.85 : 0.52;
      this.highBeamSplashLight.color.setHex(0xeaf4ff);
      this.highBeamSplashLight.intensity = isDarkNight ? 12 : 0;
      this.highBeamSplashLight.distance = isDarkNight ? 50 : 40;
      if (isDarkNight) {
        this.highBeamSplashLight.position.set(state.player.x + aimCurveX * 0.12, 1.35, -15.5);
      }
    }

    // Volumetric mist cones appear cleanly on High-Beams without putting a white triangle in front of low beams
    this.highBeamGroup.visible = highBeamsActive;
    if (this.highBeamGroup.visible) {
      this.highBeamGroup.position.set(state.player.x, 0, 0);
      this.highBeamGroup.rotation.order = 'YXZ';
      this.highBeamGroup.rotation.y = roadTangentYaw + state.player.yaw * 0.65;
      this.highBeamGroup.rotation.x = Math.atan(this.smoothBasePitch) * 0.85;
      this.highBeamGroup.scale.set(1.08, 1.05, 1.12);
    }

    const brakeIntensity = state.player.isBraking ? (isDarkNight ? 4.4 : 3.2) : isDarkNight ? 2.2 : 1.5;
    for (const mat of this.playerRig.brakeMats) {
      mat.emissiveIntensity = brakeIntensity;
    }
    const playerHazardOn = state.player.hazardsOn && hazardBlink;
    this.playerRig.leftSignalMat.color.setHex(playerHazardOn ? 0xffb800 : 0x3a2409);
    this.playerRig.leftSignalMat.emissiveIntensity = playerHazardOn ? 5.8 : 0.0;
    this.playerRig.rightSignalMat.color.setHex(playerHazardOn ? 0xffb800 : 0x3a2409);
    this.playerRig.rightSignalMat.emissiveIntensity = playerHazardOn ? 5.8 : 0.0;
    if (this.playerRig.leftSignalMats) {
      for (const m of this.playerRig.leftSignalMats) {
        m.emissiveIntensity = playerHazardOn ? 4.2 : 0.04;
      }
    }
    if (this.playerRig.rightSignalMats) {
      for (const m of this.playerRig.rightSignalMats) {
        m.emissiveIntensity = playerHazardOn ? 4.2 : 0.04;
      }
    }

    const showFlames =
      state.player.isBoosting ||
      state.player.exhaustPopTimer > 0 ||
      state.player.speedKmh > 215;
    const isOverdrive = state.player.flowTier >= 3 && state.player.isBoosting;
    if (this.playerRig.flameGroup) {
      this.playerRig.flameGroup.visible = showFlames && !isCockpit;
      if (showFlames && !isCockpit) {
        const flicker = 0.72 + Math.sin(state.elapsedSec * 72) * 0.34;
        const boostScale = isOverdrive ? 1.85 : state.player.isBoosting ? 1.55 : 0.88;
        this.playerRig.flameGroup.scale.set(
          0.95 + flicker * 0.22,
          0.95 + flicker * 0.22,
          boostScale * flicker
        );
        if (this.playerRig.overdriveFlameMats && this.playerRig.overdriveFlameMats.length >= 3) {
          const [outerM, midM, coreM] = this.playerRig.overdriveFlameMats;
          if (isOverdrive) {
            outerM.color.setHex(0x0ea5e9);
            midM.color.setHex(0x38bdf8);
            coreM.color.setHex(0xf0f9ff);
          } else if (playerCustom.flameColor === 'cyan') {
            outerM.color.setHex(0x0284c7);
            midM.color.setHex(0x38bdf8);
            coreM.color.setHex(0xe0f2fe);
          } else if (playerCustom.flameColor === 'purple') {
            outerM.color.setHex(0x7e22ce);
            midM.color.setHex(0xc084fc);
            coreM.color.setHex(0xf5d0fe);
          } else if (playerCustom.flameColor === 'emerald') {
            outerM.color.setHex(0x059669);
            midM.color.setHex(0x34d399);
            coreM.color.setHex(0xd1fae5);
          } else {
            outerM.color.setHex(0xff5500);
            midM.color.setHex(0xffb703);
            coreM.color.setHex(0xfff7cc);
          }
        }
      }
    }

    // Dynamic NOS Afterburner PointLight illuminating wet asphalt behind car!
    if (state.player.isBoosting && !isCockpit) {
      this.boostLight.intensity = isOverdrive ? 26 : 18 + Math.sin(state.elapsedSec * 65) * 4;
      this.boostLight.color.setHex(
        isOverdrive
          ? 0x38bdf8
          : playerCustom.flameColor === 'cyan'
            ? 0x38bdf8
            : playerCustom.flameColor === 'purple'
              ? 0xc084fc
              : playerCustom.flameColor === 'emerald'
                ? 0x34d399
                : 0xff6b21
      );
      this.boostLight.position.set(state.player.x, 0.72, 3.15);
    } else {
      this.boostLight.intensity = 0;
    }

    // Tire spray (only when rain is enabled outside cockpit), hard-brake / low-grip tire smoke, & upgraded NOS plasma sparks
    const rainEnabled = gfx.rainEffects !== false;
    this.container.dataset.rainEffects = rainEnabled ? 'on' : 'off';
    const particleDensity = gfx.particles === 'low' ? 0.35 : gfx.particles === 'medium' ? 0.68 : 1.0;
    const speedNorm = Math.max(0.3, state.player.speedKmh / 220);
    if (!isCockpit && rainEnabled && Math.random() < 0.72 * particleDensity) {
      for (const side of [-0.90, 0.90]) {
        this.emitParticle(
          state.player.x + side + (Math.random() - 0.5) * 0.16,
          0.16,
          1.95,
          side * 1.45 + (Math.random() - 0.5) * 0.8,
          0.65 + Math.random() * 0.75,
          3.2 * speedNorm,
          0.22 + Math.random() * 0.12,
          0.65 + Math.random() * 0.45,
          0xbfe3f7
        );
      }
    }
    // Thick twin rear tire smoke plumes during Spacebar handbrake drift, grip-loss, or hard braking!
    const smokeIntensity = Math.max(
      state.player.tireSlip,
      state.player.isHandbraking ? 0.68 : 0,
      state.player.rearGripLoss * 1.15
    );
    if (!isCockpit && smokeIntensity > 0.18 && Math.random() < Math.min(1, smokeIntensity * 1.55 * particleDensity)) {
      const smokeCol = state.player.rearGripLoss > 0.5 ? 0xf1f5f9 : 0xdbeafe;
      const bursts = state.player.isHandbraking || state.player.rearGripLoss > 0.45 ? 2 : 1;
      for (let b = 0; b < bursts; b++) {
        for (const side of [-0.88, 0.88]) {
          this.emitParticle(
            state.player.x + side + (Math.random() - 0.5) * 0.14,
            0.18,
            1.65,
            -state.player.vx * 0.14 + (Math.random() - 0.5) * 1.6,
            0.75 + Math.random() * 0.9,
            2.8 + Math.random() * 1.8,
            0.34 + Math.random() * 0.22,
            1.25 + smokeIntensity * 1.15,
            smokeCol
          );
        }
      }
    }
    if (!isCockpit && (showFlames || state.player.scrapeSparks > 0.1)) {
      const rawCount = state.player.isBoosting ? 6 : 2;
      const count = Math.max(1, Math.round(rawCount * particleDensity));
      const sparkPrimary =
        isOverdrive || playerCustom.flameColor === 'cyan'
          ? 0x38bdf8
          : playerCustom.flameColor === 'purple'
            ? 0xc084fc
            : playerCustom.flameColor === 'emerald'
              ? 0x34d399
              : 0xff6b21;
      for (let k = 0; k < count; k++) {
        const sx =
          state.player.scrapeSparks > 0.2
            ? state.player.x + Math.sign(state.player.x) * 0.95
            : state.player.x + (Math.random() < 0.5 ? -0.52 : 0.52);
        this.emitParticle(
          sx,
          0.22,
          2.75,
          (Math.random() - 0.5) * 3.8,
          0.45 + Math.random() * 1.6,
          5.6 + Math.random() * 4.2,
          0.22 + Math.random() * 0.16,
          0.75 + Math.random() * 0.5,
          Math.random() < 0.42 ? 0xffffff : sparkPrimary
        );
      }
    }

    // 5. Sync Procedural 16-Archetype NPC Traffic Meshes with PER-PLAYER INDEPENDENT DYNAMIC LOD & REAR CULLING!
    const maxNpcDrawAhead =
      gfx.viewDistance === 'ultra' ? 490 : gfx.viewDistance === 'far' ? 440 : 310;
    const maxNpcDrawBehind = isCockpit || isLookingAround ? 240 : 45;

    this.activeNpcIds.clear();
    for (let i = 0; i < state.npcs.length; i++) {
      const npc = state.npcs[i];
      this.activeNpcIds.add(npc.id);
      const relZ = -(npc.z - playerZ);

      // Independent per-client visibility culling (zero GPU draw calls for traffic around far-away remote players!)
      const isVisibleToMe = relZ <= maxNpcDrawBehind && relZ >= -maxNpcDrawAhead;
      let rig = this.npcRigs.get(npc.id);
      if (!isVisibleToMe) {
        if (rig) rig.group.visible = false;
        continue;
      }

      if (!rig) {
        const specSig = makeNpcSpecSignature(npc.spec);
        const bucket = this.npcRigPool.get(specSig);
        if (bucket && bucket.length > 0) {
          rig = bucket.pop()!;
          this.npcRigPoolCount = Math.max(0, this.npcRigPoolCount - 1);
          const orderIdx = this.npcRigPoolOrder.indexOf(specSig);
          if (orderIdx >= 0) this.npcRigPoolOrder.splice(orderIdx, 1);
        } else {
          rig = buildProceduralNpcVehicle(npc.spec);
        }
        this.npcRigs.set(npc.id, rig);
        this.npcRigSpecKey.set(npc.id, specSig);
        this.scene.add(rig.group);
      }
      rig.group.visible = true;

      const absRelZ = Math.abs(relZ);
      const nearLod = relZ < 14 && relZ > -118;

      // Per-player Distance LOD: full exterior trim detail, turn signals & spray up close to THIS player's camera
      if (rig.detailGroup) {
        rig.detailGroup.visible = nearLod;
      }

      const curveX = roadCurveOffset(npc.z, mapId) - baseCurve;
      const relY = roadElevationAtZ(npc.z, mapId) - baseElev;
      const slope = roadCurveSlope(npc.z, mapId);
      const pitch = roadPitchSlopeAtZ(npc.z, mapId);

      rig.group.position.set(curveX + npc.x, relY, relZ);
      rig.group.rotation.order = 'YXZ';
      rig.group.rotation.y = -Math.atan(slope) + (npc.isOncoming ? Math.PI : 0) + npc.yaw;
      rig.group.rotation.x = npc.isOncoming ? -Math.atan(pitch) : Math.atan(pitch);

      const npcBrakeGlow = npc.isBraking
        ? isDarkNight || this.currentEyeComfort
          ? 7.8
          : 4.8
        : this.currentEyeComfort
          ? isDarkNight
            ? 4.0
            : 2.35
          : isDarkNight
            ? 2.8
            : 1.05;
      for (const mat of rig.brakeMats) {
        mat.emissiveIntensity = npcBrakeGlow;
      }

      if (absRelZ <= 140) {
        // High-Contrast Amber Turn Signals & Crash Hazards (dark smoked OFF lens -> blazing 0xffb800 ON flash!)
        const npcBlinkerOn = Math.floor(state.elapsedSec * 4.8 + npc.id * 0.37) % 2 === 0;
        const crashHazards = (npc.crashHazardTimer ?? 0) > 0;
        const leftOn = (npc.signalDir === -1 || crashHazards) && npcBlinkerOn;
        const rightOn = (npc.signalDir === 1 || crashHazards) && npcBlinkerOn;
        rig.leftSignalMat.color.setHex(leftOn ? 0xffb800 : 0x3a2409);
        rig.leftSignalMat.emissiveIntensity = leftOn ? 6.4 : 0.0;
        rig.rightSignalMat.color.setHex(rightOn ? 0xffb800 : 0x3a2409);
        rig.rightSignalMat.emissiveIntensity = rightOn ? 6.4 : 0.0;

        if (rig.beaconLeftMat && rig.beaconRightMat) {
          rig.beaconLeftMat.color.setHex(policeBlink ? 0xff1e27 : 0x3b0a0c);
          rig.beaconRightMat.color.setHex(policeBlink ? 0x0a1c42 : 0x38bdf8);
        }
      }

      if (rainEnabled && !isCockpit && relZ < 5 && relZ > -52 && Math.random() < 0.16 * particleDensity) {
        this.emitParticle(
          curveX + npc.x + (Math.random() < 0.5 ? -0.75 : 0.75),
          relY + 0.18,
          relZ + (npc.isOncoming ? -2.1 : 2.1),
          (Math.random() - 0.5) * 0.8,
          0.7 + Math.random() * 0.6,
          4.5,
          0.22,
          0.75,
          0x9cc5d9
        );
      }
    }

    for (const [id, rig] of this.npcRigs.entries()) {
      if (!this.activeNpcIds.has(id)) {
        this.scene.remove(rig.group);
        this.npcRigs.delete(id);
        const specSig = this.npcRigSpecKey.get(id);
        this.npcRigSpecKey.delete(id);
        if (specSig) {
          rig.group.visible = false;
          let bucket = this.npcRigPool.get(specSig);
          if (!bucket) {
            bucket = [];
            this.npcRigPool.set(specSig, bucket);
          }
          bucket.push(rig);
          this.npcRigPoolOrder.push(specSig);
          this.npcRigPoolCount++;
          while (this.npcRigPoolCount > MAX_NPC_RIG_POOL && this.npcRigPoolOrder.length > 0) {
            const oldestKey = this.npcRigPoolOrder.shift()!;
            const oldBucket = this.npcRigPool.get(oldestKey);
            if (oldBucket && oldBucket.length > 0) {
              const evicted = oldBucket.shift()!;
              disposeVehicleRig(evicted);
              this.npcRigPoolCount--;
              if (oldBucket.length === 0) this.npcRigPool.delete(oldestKey);
            }
          }
        } else {
          disposeVehicleRig(rig);
        }
      }
    }

    // 6. Sync remote multiplayer rival cars (with clean GPU disposal & independent per-client LOD!)
    this.activeRemoteIds.clear();
    for (let i = 0; i < state.remoteRacers.length; i++) {
      const r = state.remoteRacers[i];
      if (r.id === state.selfId || r.inLobby) continue;
      this.activeRemoteIds.add(r.id);

      const remoteRole: PlayerRole = r.role ?? 'racer';
      const buildKey = makeCarBuildKey(r.carModel, r.customization, remoteRole, 'gameplay', r.id);

      let entry = this.remoteRigs.get(r.id);
      if (!entry || entry.buildKey !== buildKey) {
        if (entry) {
          this.scene.remove(entry.rig.group);
          disposeVehicleRig(entry.rig);
        }
        const rig = buildJdmPlayerCar(r.carModel, r.customization, remoteRole, 'gameplay', r.id);
        entry = {
          rig,
          buildKey,
          smoothX: r.x,
          smoothZ: r.z,
          smoothYaw: r.yaw,
          smoothSpeedKmh: r.speedKmh,
          avoidOffsetX: 0,
          lastServerX: r.x,
          lastServerZ: r.z,
          lastPacketSec: state.elapsedSec,
          initialized: true,
        };
        this.remoteRigs.set(r.id, entry);
        this.scene.add(rig.group);
      } else {
        if (r.z !== entry.lastServerZ || r.x !== entry.lastServerX) {
          entry.lastServerZ = r.z;
          entry.lastServerX = r.x;
          entry.lastPacketSec = state.elapsedSec;
        }

        const speedDamp = 1 - Math.exp(r.isBot ? -6.5 * clampedDt : -10.5 * clampedDt);
        entry.smoothSpeedKmh += (r.speedKmh - entry.smoothSpeedKmh) * speedDamp;

        if (state.phase !== 'paused') {
          entry.smoothZ += (entry.smoothSpeedKmh / 3.6) * clampedDt;
        }

        const maxPredAge = remoteRole === 'cop' ? 0.16 : r.isBot ? 0.25 : 1.5;
        const packetAge = Math.min(maxPredAge, Math.max(0, state.elapsedSec - entry.lastPacketSec));
        const predictedServerZ = r.z + (r.speedKmh / 3.6) * packetAge;
        const zDiff = predictedServerZ - entry.smoothZ;

        if (Math.abs(zDiff) > 140) {
          entry.smoothZ = predictedServerZ;
          entry.smoothX = r.x;
          entry.smoothYaw = r.yaw;
          entry.avoidOffsetX = 0;
          entry.smoothSpeedKmh = r.speedKmh;
        } else if (!r.isBot) {
          // Smooth bounded dead-reckoning for human players: never pull a moving car backward due to packet jitter!
          const maxCorrZ = 28 * clampedDt;
          const corrZ = Math.max(-maxCorrZ, Math.min(maxCorrZ, zDiff * (1 - Math.exp(-9.0 * clampedDt))));
          if (r.speedKmh > 15 && zDiff > -3.5 && zDiff < 0) {
            entry.smoothZ += Math.max(0, corrZ * 0.25);
          } else {
            entry.smoothZ += corrZ;
          }
        } else {
          entry.smoothZ += zDiff * (1 - Math.exp(-7.5 * clampedDt));
        }

        if (state.phase !== 'paused') {
          if (!r.isBot) {
            // Human players follow their real server X & yaw directly with zero fake client-side traffic-dodge swerves!
            entry.avoidOffsetX = 0;
            entry.smoothX += (r.x - entry.smoothX) * (1 - Math.exp(-13.5 * clampedDt));
            entry.smoothYaw += (r.yaw - entry.smoothYaw) * (1 - Math.exp(-12.0 * clampedDt));
          } else if (remoteRole === 'cop') {
            // AI/PvP Police units follow direct pursuit/ram lines, while staying solidly separated from NPC traffic!
            entry.avoidOffsetX = 0;
            entry.smoothX += (r.x - entry.smoothX) * (1 - Math.exp(-10.5 * clampedDt));
            entry.smoothYaw += (r.yaw - entry.smoothYaw) * (1 - Math.exp(-10.5 * clampedDt));
            const copRoad = getRoadBoundsAtZ(entry.smoothZ, mapId, {
              roadSplitsEnabled: state.roadSplitsEnabled,
              constructionZonesEnabled: state.constructionZonesEnabled,
            });
            const cMinX = state.oncomingTraffic
              ? copRoad.leftEdgeX - 9.0 + PLAYER_DIMENSIONS.width * 0.5 + 0.1
              : copRoad.leftEdgeX + PLAYER_DIMENSIONS.width * 0.5 + 0.1;
            const cMaxX = copRoad.rightEdgeX - PLAYER_DIMENSIONS.width * 0.5 - 0.1;
            for (let pass = 0; pass < 2; pass++) {
              for (let nIdx = 0; nIdx < state.npcs.length; nIdx++) {
                const npc = state.npcs[nIdx];
                const npcExt = getRotatedNpcExtents(NPC_DIMENSIONS[npc.type], npc.yaw);
                const hW = PLAYER_DIMENSIONS.width * 0.5 + npcExt.halfW + 0.06;
                const hL = PLAYER_DIMENSIONS.length * 0.5 + npcExt.halfL + 0.08;
                const dx = entry.smoothX - npc.x;
                const dz = entry.smoothZ - npc.z;
                if (Math.abs(dx) < hW && Math.abs(dz) < hL) {
                  const pX = hW - Math.abs(dx);
                  const pZ = hL - Math.abs(dz);
                  if (pX < pZ * 1.1) {
                    const dir = dx >= 0 ? 1 : -1;
                    const pushedX = npc.x + dir * (hW + 0.05);
                    if (pushedX >= cMinX && pushedX <= cMaxX) {
                      entry.smoothX = pushedX;
                    } else {
                      entry.smoothZ = npc.z - hL - 0.08;
                    }
                  } else {
                    entry.smoothZ = dz <= 0 ? npc.z - hL - 0.08 : npc.z + hL + 0.08;
                  }
                }
              }
            }
          } else {
            const siblingRivals: Array<{ x: number; z: number }> = [];
            for (let j = 0; j < state.remoteRacers.length; j++) {
              const other = state.remoteRacers[j];
              if (other.id === r.id || other.inLobby || other.bustedOut || other.passiveMode) continue;
              const otherRig = this.remoteRigs.get(other.id);
              siblingRivals.push({
                x: otherRig ? otherRig.smoothX : other.x,
                z: otherRig ? otherRig.smoothZ : other.z,
              });
            }
            resolveRivalTrafficAvoidance(
              entry,
              r.x,
              state.npcs,
              clampedDt,
              mapId,
              state.oncomingTraffic,
              {
                roadSplitsEnabled: state.roadSplitsEnabled,
                constructionZonesEnabled: state.constructionZonesEnabled,
              },
              siblingRivals
            );
            // Visual safeguard: never allow rendered street rivals to overlap/phase into each other
            if (!r.passiveMode) {
              const minRW = PLAYER_DIMENSIONS.width + 0.12;
              const minRL = PLAYER_DIMENSIONS.length + 0.16;
              for (let sIdx = 0; sIdx < siblingRivals.length; sIdx++) {
                const other = siblingRivals[sIdx];
                const dRx = entry.smoothX - other.x;
                const dRz = entry.smoothZ - other.z;
                if (Math.abs(dRx) < minRW && Math.abs(dRz) < minRL) {
                  if (minRW - Math.abs(dRx) < (minRL - Math.abs(dRz)) * 1.2) {
                    const pushDir = dRx >= 0 ? 1 : -1;
                    entry.smoothX = other.x + pushDir * (minRW + 0.04);
                  } else if (dRz < 0) {
                    entry.smoothZ = other.z - minRL - 0.05;
                  }
                }
              }
            }
            if (Math.abs(entry.avoidOffsetX) < 0.25) {
              entry.smoothYaw += (r.yaw - entry.smoothYaw) * (1 - Math.exp(-8.5 * clampedDt));
            }
          }
        }
      }

      const relZ = -(entry.smoothZ - playerZ);
      const maxRemoteBehind = isCockpit || isLookingAround ? 260 : 95;
      const visibleRemote = relZ > -410 && relZ < maxRemoteBehind;
      entry.rig.group.visible = visibleRemote;
      if (!visibleRemote) continue;

      if (entry.rig.detailGroup) {
        entry.rig.detailGroup.visible = relZ < 14 && relZ > -120;
      }

      const curveX = roadCurveOffset(entry.smoothZ, mapId) - baseCurve;
      const relY = roadElevationAtZ(entry.smoothZ, mapId) - baseElev;
      const slope = roadCurveSlope(entry.smoothZ, mapId);
      const pitch = roadPitchSlopeAtZ(entry.smoothZ, mapId);

      entry.rig.group.position.set(curveX + entry.smoothX, relY, relZ);
      entry.rig.group.rotation.order = 'YXZ';
      entry.rig.group.rotation.y = -Math.atan(slope);
      entry.rig.group.rotation.x = Math.atan(pitch);
      entry.rig.chassisGroup.rotation.y = entry.smoothYaw;
      entry.rig.bodyGroup.position.y = entry.rig.baseBodyY ?? 0;
      entry.rig.setPassiveGhost?.(Boolean(r.passiveMode));

      if (state.phase !== 'paused') {
        const remoteWheelDelta =
          ((entry.smoothSpeedKmh * HIGHWAY_CONFIG.KMH_TO_MPS) / (entry.rig.wheelRadius ?? 0.32)) *
          clampedDt;
        if (entry.rig.wheelSpinPivots) {
          for (const wp of entry.rig.wheelSpinPivots) {
            wp.rotation.x -= remoteWheelDelta;
          }
        }
        if (entry.rig.frontWheelSteerPivots) {
          const remoteSteer = Math.max(-0.34, Math.min(0.34, entry.smoothYaw * 0.75));
          for (const sp of entry.rig.frontWheelSteerPivots) {
            sp.rotation.y = remoteSteer;
          }
        }
      }

      for (const mat of entry.rig.brakeMats) {
        mat.emissiveIntensity = r.isBraking ? 4.6 : isDarkNight ? 2.6 : 1.8;
      }
      const rHazOn = Boolean(r.hazardsOn && hazardBlink);
      entry.rig.leftSignalMat.color.setHex(rHazOn ? 0xffb800 : 0x3a2409);
      entry.rig.leftSignalMat.emissiveIntensity = rHazOn ? 5.6 : 0.0;
      entry.rig.rightSignalMat.color.setHex(rHazOn ? 0xffb800 : 0x3a2409);
      entry.rig.rightSignalMat.emissiveIntensity = rHazOn ? 5.6 : 0.0;
      if (entry.rig.leftSignalMats) {
        for (const m of entry.rig.leftSignalMats) m.emissiveIntensity = rHazOn ? 4.2 : 0.04;
      }
      if (entry.rig.rightSignalMats) {
        for (const m of entry.rig.rightSignalMats) m.emissiveIntensity = rHazOn ? 4.2 : 0.04;
      }
      const sOn = remoteRole === 'cop' && (r.sirenOn ?? true);
      if (entry.rig.beaconLeftMat && entry.rig.beaconRightMat) {
        entry.rig.beaconLeftMat.color.setHex(sOn && policeBlink ? 0xff1e27 : 0x3b0a0c);
        entry.rig.beaconRightMat.color.setHex(sOn && !policeBlink ? 0x3b82f6 : 0x0a1c42);
      }
      if (entry.rig.beaconLeftMats) {
        for (const m of entry.rig.beaconLeftMats) {
          m.color.setHex(sOn && policeBlink ? 0xff2233 : 0x450a0a);
          m.emissive.setHex(0xff1e27);
          m.emissiveIntensity = sOn && policeBlink ? 4.8 : 0.25;
        }
      }
      if (entry.rig.beaconRightMats) {
        for (const m of entry.rig.beaconRightMats) {
          m.color.setHex(sOn && !policeBlink ? 0x38bdf8 : 0x0a1c42);
          m.emissive.setHex(0x2563eb);
          m.emissiveIntensity = sOn && !policeBlink ? 4.8 : 0.25;
        }
      }
      if (entry.rig.flameGroup) {
        entry.rig.flameGroup.visible = r.isBoosting;
        if (r.isBoosting) {
          const fl = 0.8 + Math.sin(state.elapsedSec * 65 + i) * 0.3;
          entry.rig.flameGroup.scale.set(1, 1, 1.35 * fl);
        }
      }
    }

    for (const [id, entry] of this.remoteRigs.entries()) {
      if (!this.activeRemoteIds.has(id)) {
        this.scene.remove(entry.rig.group);
        disposeVehicleRig(entry.rig);
        this.remoteRigs.delete(id);
      }
    }

    // 7. Step pooled particles (skip already-hidden inactive slots for zero wasted GPU uploads!)
    let particlesDirty = false;
    let colorsDirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) {
        if (p.hidden) continue;
        p.hidden = true;
        _dummyScale.set(0, 0, 0);
        _dummyPos.set(0, -50, 0);
        _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.particleMesh.setMatrixAt(i, _dummyMat);
        particlesDirty = true;
      } else {
        p.life -= clampedDt;
        if (p.life <= 0) {
          p.active = false;
          p.hidden = true;
          _dummyScale.set(0, 0, 0);
          _dummyPos.set(0, -50, 0);
        } else {
          p.x += p.vx * clampedDt;
          p.y += p.vy * clampedDt;
          p.z += p.vz * clampedDt;
          p.vy -= 2.4 * clampedDt;
          const t = p.life / p.maxLife;
          const s = p.scale * (0.4 + t * 0.9);
          _dummyPos.set(p.x, Math.max(0.05, p.y), p.z);
          _dummyScale.set(s, s, s);
          this.particleMesh.setColorAt(i, p.color);
          colorsDirty = true;
        }
        _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.particleMesh.setMatrixAt(i, _dummyMat);
        particlesDirty = true;
      }
    }
    if (particlesDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
    if (colorsDirty && this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }

    // 8. Camera & First-Person Cockpit + Optimized Staggered Culled Mirrors (ZERO vertical hop + collinear road-tangent alignment!)
    if (this.prevPhase === 'title' && state.phase !== 'title') {
      this.camX = state.player.x;
      this.camRoll = 0;
    }
    this.prevPhase = state.phase;

    const damp = 1 - Math.exp(-10.5 * clampedDt);
    const highSpeedLateralTremor =
      state.phase === 'playing' && state.player.speedKmh > 235
        ? Math.min(1, (state.player.speedKmh - 235) / 125) * 0.011
        : 0;
    const shakeMag = state.trauma * state.trauma;
    const shakeX =
      (Math.sin(state.elapsedSec * 58) * 0.22 + Math.cos(state.elapsedSec * 93) * 0.12) * shakeMag +
      Math.sin(state.elapsedSec * 74) * highSpeedLateralTremor;
    // Vertical camera shake applies ONLY on physical collisions (trauma), NEVER continuously at cruise/high speed!
    const shakeY = Math.cos(state.elapsedSec * 67) * 0.14 * shakeMag;

    const sinRoad = Math.sin(roadTangentYaw);
    const cosRoad = Math.cos(roadTangentYaw);

    if (state.phase === 'title') {
      this.cockpitRig.group.visible = false;
      this.mirrorsPrimed = false;
      this.container.dataset.mirrorPasses = '0';
      this.smoothLookAngle = 0;
      const sway = Math.sin(state.elapsedSec * 0.42) * 1.45;
      const targetCamX = state.player.x * 0.72 + sway;
      this.camX += (targetCamX - this.camX) * damp;
      this.camY += (2.52 - this.camY) * damp;
      this.camRoll += (0 - this.camRoll) * damp;
      this.camFov += (62 - this.camFov) * damp;

      const titleDist = 6.75;
      this.camera.position.set(
        this.camX + sinRoad * titleDist,
        this.camY,
        cosRoad * titleDist
      );
      this.camera.lookAt(
        state.player.x * 0.55 - sinRoad * 28,
        1.38 + this.smoothLookElev * 0.45,
        -cosRoad * 28
      );
    } else if (usingBuiltInCockpit) {
      // FIRST-PERSON COCKPIT FOR REAL GLB INTERIOR (FERRARI F40): rock-steady cabin alignment + 360° Q/E look!
      this.cockpitRig.group.visible = false;
      this.mirrorsPrimed = false;
      this.container.dataset.mirrorPasses = '0';

      const targetFov = this.currentEyeComfort
        ? Math.min(
            78,
            60 +
              Math.max(0, (state.player.speedKmh - 95) * 0.05) +
              (state.player.isBoosting ? 4.5 : 0)
          )
        : Math.min(
            94,
            64 +
              Math.max(0, (state.player.speedKmh - 85) * 0.095) +
              (state.player.isBoosting ? 8.0 : 0)
          );
      this.camFov += (targetFov - this.camFov) * (1 - Math.exp(-6.8 * clampedDt));
      this.camRoll += (-state.player.vx * 0.0028 - this.camRoll) * damp;

      const eye = this.playerRig.cockpitEyeOffset;
      const eyeX = eye ? eye.x : -0.32;
      const eyeY = eye ? eye.y : 0.91;
      const eyeZ = eye ? eye.z : -0.22;

      const worldCarYaw = roadTangentYaw + state.player.yaw;
      const sinYaw = Math.sin(worldCarYaw);
      const cosYaw = Math.cos(worldCarYaw);
      const worldEyeX = state.player.x + eyeX * cosYaw + eyeZ * sinYaw;
      const worldEyeZ = -eyeX * sinYaw + eyeZ * cosYaw;
      const worldEyeY = eyeY + baseBodyY * 0.55;

      this.camX = worldEyeX;
      this.camY = worldEyeY;
      this.camera.position.set(
        worldEyeX + shakeX * 0.20,
        worldEyeY + shakeY * 0.12,
        worldEyeZ
      );

      const lookYaw = roadTangentYaw + this.smoothLookAngle + state.player.yaw * 0.45;
      const lookX = worldEyeX - Math.sin(lookYaw) * 32;
      const lookZ = worldEyeZ - Math.cos(lookYaw) * 32;
      this.camera.lookAt(
        lookX,
        worldEyeY - 0.04 + this.smoothLookElev * 0.55 + shakeY * 0.12,
        lookZ
      );
      this.camera.rotation.z += this.camRoll;
    } else if (isCockpit) {
      // FIRST-PERSON DRIVER COCKPIT MODE: rock-steady vertical hold + road-tangent alignment + speed FOV!
      const targetFov = Math.min(
        94,
        64 +
          Math.max(0, (state.player.speedKmh - 85) * 0.095) +
          (state.player.isBoosting ? 8.5 : 0)
      );
      this.camFov += (targetFov - this.camFov) * (1 - Math.exp(-6.8 * clampedDt));
      this.camRoll += (-state.player.vx * 0.0028 - this.camRoll) * damp;

      const frameSlot = this.mirrorFrameCounter++;
      const needsPrime = !this.mirrorsPrimed;
      // Unified SINGLE rear panoramic pass feeds ALL 3 mirrors (left, center rearview, right) via UV slices!
      const updateUnifiedMirror = needsPrime || (!this.isSoftwareGl ? true : frameSlot % 2 === 0);
      this.container.dataset.mirrorPasses = updateUnifiedMirror ? '1' : '0';

      if (updateUnifiedMirror) {
        const hidden = this.mirrorHiddenObjects;
        hidden.length = 0;

        const tempHide = (obj: THREE.Object3D) => {
          if (obj.visible) {
            obj.visible = false;
            hidden.push(obj);
          }
        };

        tempHide(this.cockpitRig.group);
        tempHide(this.playerRig.group);
        tempHide(this.particleMesh);
        tempHide(this.highBeamGroup);
        tempHide(this.empRingMesh);
        tempHide(this.pitRamAuraMesh);
        if (this.heliSpotlightGroup.visible && this.heliSpotlightGroup.position.z < -16) {
          tempHide(this.heliSpotlightGroup);
        }

        // Hide forward-only geometry ahead of the windshield (-Z) while keeping ALL rear road/traffic (+Z) visible!
        for (let i = 0; i < this.roadSegments.length; i++) {
          if (this.roadSegments[i].group.position.z < -16) {
            tempHide(this.roadSegments[i].group);
          }
        }
        for (let i = 0; i < this.gantries.length; i++) {
          if (this.gantries[i].group.position.z < -12) {
            tempHide(this.gantries[i].group);
          }
        }
        for (let i = 0; i < this.buildings.length; i++) {
          const bz = this.buildings[i].group.position.z;
          if (bz < -22 || bz > 205) {
            tempHide(this.buildings[i].group);
          }
        }
        for (const rig of this.npcRigs.values()) {
          const nz = rig.group.position.z;
          if (nz < -4 || nz > 205) {
            tempHide(rig.group);
          } else if (rig.detailGroup && nz > 55) {
            tempHide(rig.detailGroup);
          }
        }
        for (const entry of this.remoteRigs.values()) {
          const rz = entry.rig.group.position.z;
          if (rz < -6 || rz > 215) {
            tempHide(entry.rig.group);
          }
        }
        for (let s = 0; s < this.spikeStripPool.length; s++) {
          if (this.spikeStripPool[s].group.position.z < -10) {
            tempHide(this.spikeStripPool[s].group);
          }
        }
        for (let sc = 0; sc < this.smokeCloudPool.length; sc++) {
          if (this.smokeCloudPool[sc].group.position.z < -14) {
            tempHide(this.smokeCloudPool[sc].group);
          }
        }

        const backCurve = roadCurveOffset(playerZ - 58, mapId) - baseCurve;
        const backElev = roadElevationAtZ(playerZ - 58, mapId) - baseElev;

        this.unifiedMirrorCam.position.set(state.player.x, 1.28, 0);
        this.unifiedMirrorCam.lookAt(
          state.player.x + backCurve * 0.26 + sinRoad * 64,
          1.10 + backElev * 0.50,
          cosRoad * 64
        );
        this.renderer.setRenderTarget(this.unifiedMirrorTarget);
        this.renderer.render(this.scene, this.unifiedMirrorCam);
        this.mirrorsPrimed = true;

        this.renderer.setRenderTarget(null);
        for (let i = 0; i < hidden.length; i++) {
          hidden[i].visible = true;
        }
        hidden.length = 0;
      }

      const cockpitYaw = roadTangentYaw + state.player.yaw * 0.35;
      this.cockpitRig.group.visible = true;
      this.cockpitRig.group.position.set(state.player.x, 0, 0);
      this.cockpitRig.group.rotation.order = 'YXZ';
      this.cockpitRig.group.rotation.y = cockpitYaw;
      this.cockpitRig.group.rotation.x = Math.atan(this.smoothBasePitch) * 0.6;
      this.cockpitRig.group.rotation.z = state.player.bodyRoll * 0.45;

      this.cockpitRig.steeringWheel.rotation.z = -state.player.steerInput * 1.18;

      // Rain is disabled in first-person cockpit -> hide wipers cleanly out of the windshield view
      this.cockpitRig.wiperLeft.visible = false;
      this.cockpitRig.wiperRight.visible = false;

      const showWindshieldHud = gfx.windshieldHud !== false;
      this.cockpitRig.setWindshieldHudVisible(showWindshieldHud);
      this.container.dataset.windshieldHud = showWindshieldHud ? 'on' : 'off';

      // Stagger the 3 cockpit CanvasTexture GPU uploads across a 3-slot round-robin so gl.texSubImage2D never spikes one frame!
      const canvasSlot = frameSlot % 3;
      const forceAllCanvas = needsPrime || this.isSoftwareGl;

      if (forceAllCanvas || (canvasSlot === 0 && state.elapsedSec - this.lastDashUpdateSec >= 0.05)) {
        this.lastDashUpdateSec = state.elapsedSec;
        this.cockpitRig.updateDashboard({
          speedKmh: state.player.speedKmh,
          rpm: state.player.rpm,
          gear: state.player.gear,
          nos: state.player.nos,
          maxNos: state.player.maxNos,
          isBoosting: state.player.isBoosting,
          hazardsOn: state.player.hazardsOn,
          highBeamsOn: state.player.highBeamsOn,
          hazardBlink,
          flowTier: state.player.flowTier,
          turboBoostPsi: state.player.turboBoostPsi,
          engineTemp: state.player.engineTemp,
          nosOverheated: state.player.nosOverheated,
          isDrafting: state.player.isDrafting,
          empDisabledTimer: state.player.empDisabledTimer,
        });
      }

      if (forceAllCanvas || (canvasSlot === 1 && state.elapsedSec - this.lastDashRadarUpdateSec >= 0.045)) {
        this.lastDashRadarUpdateSec = state.elapsedSec;
        this.cockpitRig.updateDashRadar({
          player: state.player,
          npcs: state.npcs,
          remoteRacers: state.remoteRacers,
          selfId: state.selfId,
          viewerRole: state.playerRole,
          mapId,
          oncomingTraffic: Boolean(state.oncomingTraffic),
          roadSplitsEnabled: state.roadSplitsEnabled,
          constructionZonesEnabled: state.constructionZonesEnabled,
          elapsedSec: state.elapsedSec,
        });
      }

      if (
        showWindshieldHud &&
        (forceAllCanvas || (canvasSlot === 2 && state.elapsedSec - this.lastWindshieldHudUpdateSec >= 0.045))
      ) {
        this.lastWindshieldHudUpdateSec = state.elapsedSec;
        const bsAssessment = computeAdjacentLaneSafety({
          player: state.player,
          npcs: state.npcs,
          remoteRacers: state.remoteRacers,
          selfId: state.selfId,
          viewerRole: state.playerRole,
          mapId,
          oncomingTraffic: Boolean(state.oncomingTraffic),
          roadSplitsEnabled: state.roadSplitsEnabled,
          constructionZonesEnabled: state.constructionZonesEnabled,
        });
        this.cockpitRig.updateWindshieldHud(bsAssessment, state.elapsedSec);
        this.container.dataset.cockpitBsLeft = bsAssessment.left.status;
        this.container.dataset.cockpitBsRight = bsAssessment.right.status;
        this.container.dataset.cockpitBsLeftCorner = bsAssessment.left.impactCorner;
        this.container.dataset.cockpitBsRightCorner = bsAssessment.right.impactCorner;
      }

      const sinC = Math.sin(cockpitYaw);
      const cosC = Math.cos(cockpitYaw);
      const eyeWorldX = state.player.x + sinC * 0.14;
      const eyeWorldZ = cosC * 0.14;

      this.camX = eyeWorldX;
      this.camY = 1.15;
      this.camera.position.set(
        eyeWorldX + shakeX * 0.22,
        1.15 + shakeY * 0.13,
        eyeWorldZ
      );

      const lookYaw = roadTangentYaw + this.smoothLookAngle + state.player.yaw * 0.35;
      const lookX = eyeWorldX - Math.sin(lookYaw) * 32;
      const lookZ = eyeWorldZ - Math.cos(lookYaw) * 32;
      this.camera.lookAt(
        lookX,
        1.09 + this.smoothLookElev * 0.55 + shakeY * 0.13,
        lookZ
      );
      this.camera.rotation.z += this.camRoll;
    } else {
      // 3RD-PERSON SIGNATURE NO HESI CHASE CAM (supports Q/E 360° orbit + Spectator target!)
      this.cockpitRig.group.visible = false;
      this.mirrorsPrimed = false;
      this.container.dataset.mirrorPasses = '0';
      const targetCamX = focusX;
      const speedRatio = Math.max(0, Math.min(1, (focusSpeedKmh - 85) / 245));
      const targetCamY = !spec && state.player.isBoosting ? 2.28 : 2.54 - speedRatio * 0.20;
      const targetRoll = spec ? 0 : -state.player.vx * 0.0034;
      const targetFov = this.currentEyeComfort
        ? Math.min(
            78,
            60 +
              Math.max(0, (focusSpeedKmh - 95) * 0.055) +
              (!spec && state.player.isBoosting ? 5.0 : 0)
          )
        : Math.min(
            97,
            61 +
              Math.max(0, (focusSpeedKmh - 85) * 0.115) +
              (!spec && state.player.isBoosting ? 11.5 : 0)
          );

      this.camX += (targetCamX - this.camX) * damp;
      this.camY += (targetCamY - this.camY) * damp;
      this.camRoll += (targetRoll - this.camRoll) * damp;
      this.camFov += (targetFov - this.camFov) * (1 - Math.exp(-6.8 * clampedDt));

      const totalOrbitYaw = roadTangentYaw + this.smoothLookAngle;
      const sinOrb = Math.sin(totalOrbitYaw);
      const cosOrb = Math.cos(totalOrbitYaw);
      const lookElevCos = Math.cos(this.smoothLookAngle);
      const forwardBlend = Math.max(0, lookElevCos);

      const chaseDist = (spec ? 6.5 : 5.95) + speedRatio * 0.55 + (!spec && state.player.isBoosting ? 0.32 : 0);
      let camPosX = this.camX + sinOrb * chaseDist + shakeX;
      let camPosY = this.camY + shakeY;
      let camPosZ = cosOrb * chaseDist;

      // Prevent 3rd-person chase camera from clipping inside tall trucks/buses stopped behind the player
      if (Math.abs(this.smoothLookAngle) < 0.65) {
        for (let i = 0; i < state.npcs.length; i++) {
          const npc = state.npcs[i];
          const relZ = -(npc.z - playerZ);
          if (relZ < -0.5 || relZ > 18) continue;
          const dims = NPC_DIMENSIONS[npc.type];
          const npcLocalX = roadCurveOffset(npc.z, mapId) - baseCurve + npc.x;
          const npcRelY = roadElevationAtZ(npc.z, mapId) - baseElev;
          const halfW = dims.width * 0.5 + 0.55;
          const halfL = dims.length * 0.5 + 0.55;
          if (
            Math.abs(npcLocalX - camPosX) <= halfW &&
            camPosZ >= relZ - halfL &&
            camPosZ <= relZ + halfL &&
            camPosY <= npcRelY + dims.height + 0.5
          ) {
            // Either push camera forward ahead of the truck's nose or raise above its cab
            const aheadOfNoseZ = Math.max(2.2, relZ - dims.length * 0.5 - 0.5);
            if (aheadOfNoseZ >= 2.4 && relZ - dims.length * 0.5 > 2.8) {
              camPosZ = Math.min(camPosZ, aheadOfNoseZ);
            } else {
              camPosY = Math.max(camPosY, Math.min(4.6, npcRelY + dims.height + 0.45));
            }
          }
        }
        // Final occlusion safety: if any tall NPC box still encloses the camera position, hide that rig cleanly this frame
        for (let i = 0; i < state.npcs.length; i++) {
          const npc = state.npcs[i];
          const relZ = -(npc.z - playerZ);
          if (relZ < -1 || relZ > 16) continue;
          const dims = NPC_DIMENSIONS[npc.type];
          const npcLocalX = roadCurveOffset(npc.z, mapId) - baseCurve + npc.x;
          const npcRelY = roadElevationAtZ(npc.z, mapId) - baseElev;
          if (
            Math.abs(npcLocalX - camPosX) <= dims.width * 0.5 + 0.35 &&
            camPosZ >= relZ - dims.length * 0.5 - 0.35 &&
            camPosZ <= relZ + dims.length * 0.5 + 0.35 &&
            camPosY >= npcRelY - 0.2 &&
            camPosY <= npcRelY + dims.height + 0.25
          ) {
            const occRig = this.npcRigs.get(npc.id);
            if (occRig) occRig.group.visible = false;
          }
        }
      }

      this.camera.position.set(camPosX, camPosY, camPosZ);
      const lookDist = 30;
      const steerLookX =
        (spec ? -Math.sin(focusYaw) * 2.2 : -Math.sin(state.player.headingAngle) * 3.2) * forwardBlend;
      this.camera.lookAt(
        this.camX - sinOrb * lookDist + steerLookX,
        1.26 + this.smoothLookElev * 0.55 * lookElevCos + shakeY * 0.30,
        -cosOrb * lookDist
      );
      this.camera.rotation.z += this.camRoll * lookElevCos;
    }

    // Floating 3D Golden Crown:
    // - In 1st-person cockpit when YOU hold the crown: mini floating crown on your dashboard!
    // - In 3rd-person / spectate when a rival holds the crown: floating crown above the holder's roof!
    const crownHolder = state.crownHolderId ?? '';
    if (crownHolder && state.phase === 'playing') {
      if (isCockpit && crownHolder === state.selfId && !spec) {
        const dashYaw = roadTangentYaw + state.player.yaw * 0.35;
        const sinD = Math.sin(dashYaw);
        const cosD = Math.cos(dashYaw);
        const bobY = Math.sin(state.elapsedSec * 4.2) * 0.011;
        // Center-right on top of the dash, below the windshield sightline
        const forwardM = 0.62;
        const rightM = 0.24;
        this.crownMesh.visible = true;
        this.crownMesh.scale.setScalar(0.115);
        this.crownMesh.position.set(
          this.camX - sinD * forwardM + cosD * rightM,
          this.camY - 0.16 + bobY,
          (usingBuiltInCockpit ? -0.22 : 0.14) - cosD * forwardM - sinD * rightM
        );
        this.crownMesh.rotation.y = state.elapsedSec * 2.4;
      } else if (crownHolder !== state.selfId || Boolean(spec)) {
        const holderEntry = this.remoteRigs.get(crownHolder);
        if (holderEntry && holderEntry.rig.group.visible) {
          this.crownMesh.visible = true;
          this.crownMesh.scale.setScalar(0.76);
          this.crownMesh.position.set(
            holderEntry.rig.group.position.x,
            holderEntry.rig.group.position.y + 1.98 + Math.sin(state.elapsedSec * 4.8) * 0.12,
            holderEntry.rig.group.position.z
          );
          this.crownMesh.rotation.y = state.elapsedSec * 2.2;
        } else {
          this.crownMesh.visible = false;
        }
      } else {
        this.crownMesh.visible = false;
      }
    } else {
      this.crownMesh.visible = false;
    }

    if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    const skyYaw = state.phase === 'title' ? roadTangentYaw : roadTangentYaw + this.smoothLookAngle;
    this.skyMesh.position.set(
      this.camX - Math.sin(skyYaw) * 920,
      140,
      -Math.cos(skyYaw) * 920
    );
    this.skyMesh.rotation.y = skyYaw;

    // Main scene render (in forward-looking cockpit mode, skip CPU traversal of strictly-behind-camera rear highway/traffic!)
    const cullRearForward = isCockpit && Math.abs(this.smoothLookAngle) < 0.14;
    if (cullRearForward) {
      const fHidden = this.forwardHiddenObjects;
      fHidden.length = 0;
      const hideFwd = (obj: THREE.Object3D) => {
        if (obj.visible) {
          obj.visible = false;
          fHidden.push(obj);
        }
      };
      for (let i = 0; i < this.roadSegments.length; i++) {
        if (this.roadSegments[i].group.position.z > 24) {
          hideFwd(this.roadSegments[i].group);
        }
      }
      for (let i = 0; i < this.gantries.length; i++) {
        if (this.gantries[i].group.position.z > 14) {
          hideFwd(this.gantries[i].group);
        }
      }
      for (let i = 0; i < this.buildings.length; i++) {
        if (this.buildings[i].group.position.z > 32) {
          hideFwd(this.buildings[i].group);
        }
      }
      for (const rig of this.npcRigs.values()) {
        if (rig.group.position.z > 8) {
          hideFwd(rig.group);
        }
      }
      for (const entry of this.remoteRigs.values()) {
        if (entry.rig.group.position.z > 10) {
          hideFwd(entry.rig.group);
        }
      }

      this.renderer.render(this.scene, this.camera);

      for (let i = 0; i < fHidden.length; i++) {
        fHidden[i].visible = true;
      }
      fHidden.length = 0;
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    if ((this.drawCallReportCounter++ & 15) === 0) {
      this.container.dataset.drawCalls = String(this.renderer.info.render.calls);
    }

    // 2D Pixel Rain (3rd-person only when enabled), Plasma Boost VFX, Lightning Flash, Rival Name Tags, & Score Popups
    this.render2DOverlay(state, clampedDt, baseCurve, baseElev, mapId);
  }

  private render2DOverlay(
    state: SceneRenderState,
    dt: number,
    baseCurve: number,
    baseElev: number,
    mapId: MapId
  ): void {
    const ctx = this.overlayCtx;
    const W = this.overlayCanvas.width;
    const H = this.overlayCanvas.height;

    const wCfg = WEATHER_PRESETS[state.weather];
    const isCockpit = state.cameraMode === 'cockpit' && state.phase !== 'title';
    const rainEnabled = state.graphics?.rainEffects !== false;
    // Rain and windshield droplets are completely disabled in First Person AND whenever the player turns Rain OFF
    const drawRain = rainEnabled && !isCockpit;
    const drawBoostVfx = state.phase === 'playing' && (state.player.isBoosting || state.player.speedKmh > 135);
    const lightning = state.lightningAlpha ?? 0;
    const hasFlash = lightning > 0.01 || state.speedTrapFlashAlpha > 0.01;
    const hasPotentialTags = state.phase !== 'title' && state.remoteRacers.length > 0;
    const hasPotentialPopups = state.phase !== 'title' && state.popups.length > 0;

    if (!drawRain && !drawBoostVfx && !hasFlash && !hasPotentialTags && !hasPotentialPopups) {
      if (!this.overlayWasEmpty) {
        ctx.clearRect(0, 0, W, H);
        this.overlayWasEmpty = true;
      }
      return;
    }

    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = false;
    this.overlayWasEmpty = false;

    // 1. Exterior 3rd-person / title pixel rain streaks (disabled in first-person & when Rain toggle is OFF)
    if (drawRain) {
      ctx.save();
      ctx.strokeStyle = wCfg.rainColor;
      ctx.lineWidth = 2;
      const speedMult = 0.8 + state.player.speedKmh / 240;
      const slant = wCfg.rainAngle - state.player.vx * 0.008;

      ctx.beginPath();
      const activeRain = Math.min(this.rainDrops.length, wCfg.rainCount);
      for (let i = 0; i < activeRain; i++) {
        const d = this.rainDrops[i];
        if (state.phase !== 'paused') {
          d.y += d.speed * speedMult * dt;
          d.x += slant * d.speed * dt;
          if (d.y > 1.05) {
            d.y = -0.05;
            d.x = Math.random() * 1.2 - 0.1;
          }
          if (d.x > 1.1) d.x -= 1.2;
          if (d.x < -0.1) d.x += 1.2;
        }
        const px = Math.floor(d.x * W);
        const py = Math.floor(d.y * H);
        const dx = Math.floor(slant * d.len * H);
        const dy = Math.floor(d.len * H);
        ctx.moveTo(px, py);
        ctx.lineTo(px + dx, py + dy);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 1c. Upgraded Multi-Layered Sense-of-Speed Airflow (135+ km/h) + Plasma Speed-Warp NOS Boost VFX!
    const boostVfxMode = state.graphics?.boostVfx ?? 'arcade';
    if (state.phase === 'playing' && (state.player.isBoosting || state.player.speedKmh > 135)) {
      const modeScale = this.currentEyeComfort
        ? 0.28
        : boostVfxMode === 'subtle'
          ? 0.52
          : boostVfxMode === 'overdrive'
            ? 1.4
            : 1.0;
      const speedWarp = Math.min(0.86, Math.max(0, (state.player.speedKmh - 135) / 165));
      const boostFactor =
        (state.player.isBoosting ? 1.12 : speedWarp) *
        modeScale;
      const cx = W * 0.5;
      const cy = H * 0.47;
      const isOd = state.player.flowTier >= 3;
      const flamePref = state.playerCustomization?.flameColor ?? 'orange';

      // Palette: primary edge glow + secondary chromatic pulse
      const [pr, pg, pb, sr, sg, sb] =
        isOd || flamePref === 'cyan'
          ? [56, 189, 248, 129, 140, 248]
          : flamePref === 'purple'
            ? [192, 132, 252, 56, 189, 248]
            : flamePref === 'emerald'
              ? [52, 211, 153, 56, 189, 248]
              : [56, 189, 248, 251, 146, 60];

      ctx.save();

      // Layer 1: Cached radial neon vignette edge surge (rebuilt only on viewport resize or flame palette switch!)
      const pulse = 0.85 + Math.sin(state.elapsedSec * 18) * 0.15;
      const palId = isOd || flamePref === 'cyan' ? 'c' : flamePref === 'purple' ? 'p' : flamePref === 'emerald' ? 'e' : 'o';
      const vKey = `${W}x${H}|${palId}`;
      if (!this.vignetteCanvas || this.vignetteKey !== vKey) {
        if (!this.vignetteCanvas) this.vignetteCanvas = document.createElement('canvas');
        this.vignetteCanvas.width = W;
        this.vignetteCanvas.height = H;
        const vCtx = this.vignetteCanvas.getContext('2d')!;
        const maxR = Math.hypot(W * 0.55, H * 0.55);
        const vig = vCtx.createRadialGradient(cx, cy, Math.min(W, H) * 0.34, cx, cy, maxR);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(0.68, `rgba(${pr},${pg},${pb},0.06)`);
        vig.addColorStop(0.92, `rgba(${sr},${sg},${sb},0.18)`);
        vig.addColorStop(1, `rgba(${pr},${pg},${pb},0.28)`);
        vCtx.clearRect(0, 0, W, H);
        vCtx.fillStyle = vig;
        vCtx.fillRect(0, 0, W, H);
        this.vignetteKey = vKey;
      }
      const prevAlpha = ctx.globalAlpha;
      ctx.globalAlpha = Math.min(1, boostFactor * pulse);
      ctx.drawImage(this.vignetteCanvas, 0, 0);
      ctx.globalAlpha = prevAlpha;

      // Layer 2: Batched dual-tone plasma speed-warp ribbons around the viewport perimeter
      const rays = state.player.isBoosting
        ? boostVfxMode === 'overdrive'
          ? 38
          : boostVfxMode === 'subtle'
            ? 16
            : 28
        : 16;
      const minDim = Math.min(W, H);

      // Pass A: Primary neon plasma streaks
      ctx.strokeStyle = `rgba(${pr},${pg},${pb},${(0.46 * boostFactor).toFixed(3)})`;
      ctx.lineWidth = state.player.isBoosting ? 2.4 : 1.4;
      ctx.beginPath();
      for (let r = 0; r < rays; r++) {
        if (r % 3 === 0) continue;
        const seed = r * 73.13;
        const speedPhase = (state.elapsedSec * (3.8 + (r % 5) * 0.55) + seed) % 1;
        const angle = (r / rays) * Math.PI * 2 + Math.sin(seed) * 0.09;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const innerR = minDim * (0.42 + speedPhase * 0.18);
        const outerR = innerR + minDim * (0.16 + speedPhase * 0.32);
        ctx.moveTo(cx + cosA * innerR, cy + sinA * innerR);
        ctx.lineTo(cx + cosA * outerR, cy + sinA * outerR);
      }
      ctx.stroke();

      // Pass B: Secondary chromatic accent streaks
      ctx.strokeStyle = `rgba(${sr},${sg},${sb},${(0.52 * boostFactor).toFixed(3)})`;
      ctx.lineWidth = state.player.isBoosting ? 3.1 : 1.7;
      ctx.beginPath();
      for (let r = 0; r < rays; r += 3) {
        const seed = r * 73.13;
        const speedPhase = (state.elapsedSec * (3.8 + (r % 5) * 0.55) + seed) % 1;
        const angle = (r / rays) * Math.PI * 2 + Math.sin(seed) * 0.09;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const innerR = minDim * (0.42 + speedPhase * 0.18);
        const outerR = innerR + minDim * (0.16 + speedPhase * 0.32);
        ctx.moveTo(cx + cosA * innerR, cy + sinA * innerR);
        ctx.lineTo(cx + cosA * outerR, cy + sinA * outerR);
      }
      ctx.stroke();

      // Pass C: Crisp white-hot outer cores on hero streaks during active NOS
      if (state.player.isBoosting) {
        ctx.strokeStyle = `rgba(240, 249, 255, ${(0.72 * boostFactor).toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        for (let r = 0; r < rays; r += 2) {
          const seed = r * 73.13;
          const speedPhase = (state.elapsedSec * (3.8 + (r % 5) * 0.55) + seed) % 1;
          const angle = (r / rays) * Math.PI * 2 + Math.sin(seed) * 0.09;
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);
          const innerR = minDim * (0.42 + speedPhase * 0.18);
          const outerR = innerR + minDim * (0.16 + speedPhase * 0.32);
          const midR = innerR + (outerR - innerR) * 0.42;
          ctx.moveTo(cx + cosA * midR, cy + sinA * midR);
          ctx.lineTo(cx + cosA * outerR, cy + sinA * outerR);
        }
        ctx.stroke();
      }

      ctx.restore();
    }

    // 1d. Thunder Storm Visible Forked Sky Lightning Bolts + Storm Cloud Sheet Flash!
    if (lightning > 0.015) {
      // Regenerate a crisp new jagged bolt silhouette whenever a fresh strike fires
      if (!this.activeLightningBolt || lightning > this.prevLightningAlpha + 0.14) {
        // Position lightning bolt in the open highway sky corridor above Tokyo skyline
        const originX = isCockpit
          ? Math.random() < 0.5
            ? 0.22 + Math.random() * 0.16
            : 0.62 + Math.random() * 0.16
          : 0.28 + Math.random() * 0.44;
        const segments = 10;
        const endY = 0.44 + Math.random() * 0.10;
        const mainPath: Array<{ x: number; y: number }> = [{ x: originX, y: 0.0 }];
        const branches: Array<Array<{ x: number; y: number }>> = [];
        let curX = originX;
        for (let s = 1; s <= segments; s++) {
          const t = s / segments;
          curX += (Math.random() - 0.5) * 0.055;
          curX = Math.max(0.06, Math.min(0.94, curX));
          const curY = t * endY;
          mainPath.push({ x: curX, y: curY });
          // Spawn 2-4 crisp side forks on upper/mid segments
          if (s >= 2 && s <= segments - 2 && Math.random() < 0.52) {
            const dir = Math.random() < 0.5 ? -1 : 1;
            const fork: Array<{ x: number; y: number }> = [{ x: curX, y: curY }];
            let fx = curX;
            let fy = curY;
            const forkSegs = 3 + Math.floor(Math.random() * 3);
            for (let fs = 0; fs < forkSegs; fs++) {
              fx += dir * (0.018 + Math.random() * 0.035) + (Math.random() - 0.5) * 0.012;
              fy += 0.032 + Math.random() * 0.036;
              fork.push({ x: fx, y: Math.min(0.56, fy) });
            }
            branches.push(fork);
          }
        }
        this.activeLightningBolt = { mainPath, branches, originX };
      }

      const bolt = this.activeLightningBolt;
      const flicker = 0.78 + 0.22 * Math.sin(state.elapsedSec * 64);
      const boltAlpha = Math.min(1, Math.pow(lightning, 0.55) * 1.15 * flicker);

      ctx.save();
      // Storm-cloud radial sheet burst around bolt origin
      const gx = bolt.originX * W;
      const gy = H * 0.10;
      const cloudGrad = ctx.createRadialGradient(gx, gy, 8, gx, gy, Math.max(W, H) * 0.56);
      cloudGrad.addColorStop(0, `rgba(224, 242, 254, ${(boltAlpha * 0.72).toFixed(3)})`);
      cloudGrad.addColorStop(0.32, `rgba(129, 140, 248, ${(boltAlpha * 0.38).toFixed(3)})`);
      cloudGrad.addColorStop(1, 'rgba(30, 27, 75, 0)');
      ctx.fillStyle = cloudGrad;
      ctx.fillRect(0, 0, W, H * 0.62);

      // Draw forked lightning bolt in 3 crisp additive-feel passes (violet halo -> cyan glow -> white core)
      const strokeBoltPaths = (mainWidth: number, branchWidth: number, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'miter';

        ctx.lineWidth = mainWidth;
        ctx.beginPath();
        for (let i = 0; i < bolt.mainPath.length; i++) {
          const pt = bolt.mainPath[i];
          if (i === 0) ctx.moveTo(pt.x * W, pt.y * H);
          else ctx.lineTo(pt.x * W, pt.y * H);
        }
        ctx.stroke();

        ctx.lineWidth = branchWidth;
        ctx.beginPath();
        for (let b = 0; b < bolt.branches.length; b++) {
          const br = bolt.branches[b];
          for (let i = 0; i < br.length; i++) {
            const pt = br[i];
            if (i === 0) ctx.moveTo(pt.x * W, pt.y * H);
            else ctx.lineTo(pt.x * W, pt.y * H);
          }
        }
        ctx.stroke();
      };

      strokeBoltPaths(16, 8, `rgba(129, 140, 248, ${(boltAlpha * 0.42).toFixed(3)})`);
      strokeBoltPaths(7.0, 3.6, `rgba(125, 211, 252, ${(boltAlpha * 0.85).toFixed(3)})`);
      strokeBoltPaths(3.4, 1.8, `rgba(255, 255, 255, ${Math.min(1, boltAlpha * 1.15).toFixed(3)})`);

      // Subtle atmospheric screen flash wash
      ctx.fillStyle = `rgba(219, 234, 254, ${(lightning * 0.24).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    } else if (this.activeLightningBolt) {
      this.activeLightningBolt = null;
    }
    this.prevLightningAlpha = lightning;

    if (state.speedTrapFlashAlpha > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(240, 249, 255, ${(state.speedTrapFlashAlpha * 0.42).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 2. Smarter Rival Tags (fades near center lanes so road stays unobstructed) + Subtle Rear Danger Edge Arrows!
    if (state.phase !== 'title') {
      const isMinimalHud = Boolean(state.graphics?.minimalHud);
      if (!isMinimalHud) {
        ctx.font = 'bold 8.5px "Silkscreen", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        interface TagCandidate {
          sx: number;
          anchorY: number;
          bx: number;
          by: number;
          boxW: number;
          boxH: number;
          label: string;
          tagColor: string;
          depth: number;
          centerProximityFade: number;
        }

        const candidates: TagCandidate[] = [];
        for (let i = 0; i < state.remoteRacers.length; i++) {
          const r = state.remoteRacers[i];
          if (r.id === state.selfId || r.inLobby) continue;

          const smoothed = this.remoteRigs.get(r.id);
          const rx = smoothed ? smoothed.smoothX : r.x;
          const rz = smoothed ? smoothed.smoothZ : r.z;

          const relZ = -(rz - state.player.z);
          if (relZ >= -2.5 || Math.abs(relZ) > 175) continue;

          const curveX = roadCurveOffset(rz, mapId) - baseCurve;
          const relY = roadElevationAtZ(rz, mapId) - baseElev;
          _projVec.set(curveX + rx, relY + 2.42, relZ);
          _projVec.project(this.camera);

          if (_projVec.z < -1 || _projVec.z > 1) continue;

          const sx = Math.round((_projVec.x * 0.5 + 0.5) * W);
          const sy = Math.round((-_projVec.y * 0.5 + 0.5) * H);
          if (sx < 40 || sx > W - 40 || sy < 24 || sy > H - 36) continue;

          const distM = Math.round(Math.abs(relZ));
          const roleTag = r.role === 'cop' ? 'COP ' : r.role === 'robber' ? 'OUTLAW ' : '';
          const label = distM >= 45 ? `${roleTag}${r.name} ${distM}m` : `${roleTag}${r.name}`;
          const tagCol =
            r.role === 'cop' ? '#60a5fa' : r.role === 'robber' ? '#fb7185' : r.tagColor;
          const textW = ctx.measureText(label).width;
          const boxW = Math.ceil(textW + 10);
          const boxH = 14;
          const bx = Math.round(sx - boxW / 2);
          const by = Math.round(sy - boxH - 8);
          const inRoadCenter = Math.abs(sx - W * 0.5) < W * 0.14;
          const centerProximityFade = inRoadCenter && distM > 50 ? 0.36 : 1.0;

          candidates.push({
            sx,
            anchorY: sy,
            bx,
            by,
            boxW,
            boxH,
            label,
            tagColor: tagCol,
            depth: -relZ,
            centerProximityFade,
          });
        }

        candidates.sort((a, b) => a.depth - b.depth);
        const placed: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

        for (let i = 0; i < candidates.length; i++) {
          const c = candidates[i];
          let curBy = c.by;
          for (let tries = 0; tries < 4; tries++) {
            const x1 = c.bx - 3;
            const x2 = c.bx + c.boxW + 3;
            const y1 = curBy - 2;
            const y2 = curBy + c.boxH + 6;
            const overlaps = placed.some(
              (p) => x1 < p.x2 && x2 > p.x1 && y1 < p.y2 && y2 > p.y1
            );
            if (!overlaps) break;
            curBy = Math.max(82, curBy - (c.boxH + 6));
          }
          placed.push({
            x1: c.bx - 3,
            y1: curBy - 2,
            x2: c.bx + c.boxW + 3,
            y2: curBy + c.boxH + 6,
          });

          const distAbs = Math.abs(c.depth);
          const alpha = (distAbs < 16 ? 0.42 : distAbs > 110 ? 0.5 : 0.72) * c.centerProximityFade;
          ctx.save();
          ctx.globalAlpha = alpha;

          ctx.fillStyle = 'rgba(7, 11, 20, 0.48)';
          ctx.fillRect(c.bx, curBy, c.boxW, c.boxH);
          ctx.strokeStyle = c.tagColor;
          ctx.lineWidth = 1;
          ctx.strokeRect(c.bx, curBy, c.boxW, c.boxH);

          ctx.fillStyle = '#05070d';
          ctx.fillText(c.label, c.sx + 1, curBy + c.boxH / 2 + 1);
          ctx.fillStyle = c.tagColor;
          ctx.fillText(c.label, c.sx, curBy + c.boxH / 2);

          ctx.fillStyle = c.tagColor;
          ctx.beginPath();
          ctx.moveTo(c.sx - 3, curBy + c.boxH + 1);
          ctx.lineTo(c.sx + 3, curBy + c.boxH + 1);
          ctx.lineTo(c.sx, curBy + c.boxH + 4.5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // Subtle Rear / Blind-Spot Screen-Edge Danger Arrows (flashes ONLY for fast-closing rivals or nearby player/AI cops behind!)
      const isCrownHunt = Boolean(state.crownHolderId && state.crownHolderId === state.selfId);
      for (let i = 0; i < state.remoteRacers.length; i++) {
        const r = state.remoteRacers[i];
        if (r.id === state.selfId || r.inLobby) continue;
        const smoothed = this.remoteRigs.get(r.id);
        const rx = smoothed ? smoothed.smoothX : r.x;
        const rz = smoothed ? smoothed.smoothZ : r.z;
        const behindDist = state.player.z - rz;
        if (behindDist < 2 || behindDist > 135) continue;

        const isCopThreat = r.role === 'cop';
        const closingKmh = r.speedKmh - state.player.speedKmh;
        const isThreat =
          (isCopThreat && behindDist <= 125) ||
          (isCrownHunt && behindDist <= 95) ||
          behindDist <= 42 ||
          (closingKmh >= 10 && behindDist <= 105);
        if (!isThreat) continue;

        const latRatio = Math.max(-1, Math.min(1, (rx - state.player.x) / 9.5));
        const arrowX = Math.round(W * 0.5 + latRatio * Math.min(260, W * 0.25));
        const arrowY = H - 24;
        const closeness = Math.max(0.2, Math.min(1, 1 - behindDist / 135));
        const pulse = 0.65 + 0.35 * Math.sin(state.elapsedSec * (behindDist < 35 ? 15 : 8) + i);
        const threatColor = isCopThreat
          ? Math.floor(state.elapsedSec * 7.5) % 2 === 0
            ? '#ef4444'
            : '#60a5fa'
          : isCrownHunt
            ? '#fde047'
            : r.tagColor;

        ctx.save();
        ctx.globalAlpha = Math.min(0.92, (0.45 + closeness * 0.45) * pulse);
        ctx.fillStyle = threatColor;
        ctx.strokeStyle = 'rgba(5, 7, 13, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(arrowX, arrowY + 7);
        ctx.lineTo(arrowX - 7, arrowY - 4);
        ctx.lineTo(arrowX, arrowY - 1);
        ctx.lineTo(arrowX + 7, arrowY - 4);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();

        ctx.font = 'bold 8px "Silkscreen", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = threatColor;
        ctx.fillText(`${Math.round(behindDist)}m`, arrowX, arrowY - 6);
        ctx.restore();
      }

      // 3. Non-blocking compact score/event ticker tucked under top-right score HUD (hidden in Minimal HUD)
      const recentPopups = isMinimalHud ? [] : state.popups.slice(-2);
      let tickerRow = 0;
      for (let i = recentPopups.length - 1; i >= 0; i--) {
        const pop = recentPopups[i];
        const age = state.elapsedSec - pop.createdAt;
        if (age < 0 || age > 1.15) continue;

        const sx = W - 16;
        const sy = Math.min(H - 120, 126 + tickerRow * 20);
        tickerRow++;
        const alpha = age < 0.12 ? age / 0.12 : Math.max(0, 1 - (age - 0.65) / 0.5);

        ctx.save();
        ctx.globalAlpha = alpha * 0.92;
        ctx.font = 'bold 11px "Silkscreen", monospace';
        ctx.textAlign = 'right';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(5, 7, 13, 0.95)';
        ctx.strokeText(pop.label, sx, sy);
        ctx.fillStyle = pop.accentColor;
        ctx.fillText(pop.label, sx, sy);
        ctx.restore();
      }
    }
  }

  public scheduleNextSoftwareFrame(cb: () => void): number {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      return window.setTimeout(cb, 85);
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    let timerId = 0;
    const poll = () => {
      if (this.disposed) return;
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        timerId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        timerId = window.setTimeout(cb, 80);
      }
    };
    timerId = window.setTimeout(poll, 5);
    return timerId;
  }

  public triggerTollBarrierSmash(worldZ: number, lane: number, mapId: MapId = 'shuto_c1'): void {
    const segIdx = Math.round(worldZ / SEGMENT_LENGTH);
    this.smashedTollKeys.add(`${segIdx}:${lane}`);
    // Force matching road segment to refresh immediately so the barrier arm vanishes on impact!
    for (const seg of this.roadSegments) {
      if (seg.lastWorldSegIdx === segIdx) {
        seg.lastWorldSegIdx = -999999;
      }
    }
    const laneX = laneToX(lane);
    for (let k = 0; k < 18; k++) {
      const col = k % 2 === 0 ? 0xff2b44 : 0xf8fafc;
      this.emitParticle(
        laneX + (Math.random() - 0.5) * 2.4,
        0.95 + Math.random() * 0.45,
        -0.8,
        (Math.random() - 0.5) * 9.5,
        2.6 + Math.random() * 4.5,
        -4.5 + Math.random() * 9.0,
        0.48 + Math.random() * 0.32,
        1.15 + Math.random() * 0.75,
        col
      );
    }
    void mapId;
  }

  public clearSmashedTollGates(): void {
    this.smashedTollKeys.clear();
  }

  public dispose(): void {
    this.disposed = true;
    for (const rig of this.npcRigs.values()) {
      disposeVehicleRig(rig);
    }
    this.npcRigs.clear();
    this.npcRigSpecKey.clear();
    for (const bucket of this.npcRigPool.values()) {
      for (const rig of bucket) {
        disposeVehicleRig(rig);
      }
    }
    this.npcRigPool.clear();
    this.npcRigPoolOrder.length = 0;
    this.npcRigPoolCount = 0;
    for (const entry of this.remoteRigs.values()) {
      disposeVehicleRig(entry.rig);
    }
    this.remoteRigs.clear();
    this.cockpitRig.dispose();
    this.unifiedMirrorTarget.dispose();
    this.roadMat.map?.dispose();
    this.roadMat.dispose();
    this.closedShoulderMat.map?.dispose();
    this.closedShoulderMat.dispose();
    this.beamTex.dispose();
    this.skyMat.map?.dispose();
    this.skyMat.dispose();
    if (this.scene.environment) {
      this.scene.environment.dispose();
      this.scene.environment = null;
    }
    this.vignetteCanvas = null;
    this.renderer.dispose();
  }
}
