import {
  RoadHazardOptions,
  clampCarOutsideRoadHazards,
  getRoadBoundsAtZ,
  getSafeLaneRangeAtZ,
  isLaneBlockedByRoadHazard,
} from './roadLayout';
import { getNpcMass, getRotatedNpcExtents, isImmovableHeavyVehicle } from './physics';
import {
  HIGHWAY_CONFIG,
  MapId,
  NPC_DIMENSIONS,
  NpcDriverKind,
  NpcVehicle,
  NpcVehicleType,
  SyncedNpcPacket,
  TrafficDensity,
  TrafficPreset,
  TrafficSpeedPreset,
  laneToX,
} from './types';
import {
  RandFn,
  generateProceduralVehicleSpec,
  pickProceduralNpcType,
} from './vehicleGenerator';

export type { RandFn };

export interface DensityProfile {
  maxNpcs: number;
  spawnIntervalMin: number;
  spawnIntervalMax: number;
  laneChangeChance: number;
  clusterChance: number;
  label: string;
}

export const DENSITY_PROFILES: Record<TrafficDensity, DensityProfile> = {
  light: {
    maxNpcs: 22,
    spawnIntervalMin: 22,
    spawnIntervalMax: 34,
    laneChangeChance: 0.24,
    clusterChance: 0.34,
    label: 'Light',
  },
  normal: {
    maxNpcs: 32,
    spawnIntervalMin: 18,
    spawnIntervalMax: 28,
    laneChangeChance: 0.30,
    clusterChance: 0.48,
    label: 'Medium',
  },
  rush_hour: {
    maxNpcs: 44,
    spawnIntervalMin: 14,
    spawnIntervalMax: 24,
    laneChangeChance: 0.42,
    clusterChance: 0.66,
    label: 'Heavy',
  },
  midnight_jam: {
    maxNpcs: 52,
    spawnIntervalMin: 12,
    spawnIntervalMax: 20,
    laneChangeChance: 0.48,
    clusterChance: 0.76,
    label: 'Max Jam',
  },
  adaptive: {
    maxNpcs: 44,
    spawnIntervalMin: 14,
    spawnIntervalMax: 24,
    laneChangeChance: 0.42,
    clusterChance: 0.68,
    label: 'Adaptive',
  },
};

export const TRAFFIC_SPEED_MULT: Record<TrafficSpeedPreset, number> = {
  realistic: 0.88,
  standard: 1.0,
  fast: 1.24,
  adaptive: 1.04,
};

export interface TrafficObstacle {
  x: number;
  z: number;
  speedKmh: number;
  width?: number;
  length?: number;
  /** Seconds this player/racer has been parked (<16 km/h); used to prevent intentional roadblock griefing. */
  stoppedSec?: number;
}

export interface TrafficStepOptions {
  mapId?: MapId;
  trafficPreset?: TrafficPreset;
  trafficSpeed?: TrafficSpeedPreset;
  oncomingTraffic?: boolean;
  highBeamSources?: Array<{ x: number; z: number }>;
  sirenSources?: Array<{ x: number; z: number }>;
  /** Live non-passive player & rival vehicles so NPC cars brake, stop, or swerve instead of rear-ending! */
  playerObstacles?: TrafficObstacle[];
  anchorMinZ?: number;
  anchorMaxZ?: number;
  /** All active human player Z positions so distant players in multiplayer ALWAYS get synced traffic! */
  anchorZs?: number[];
  roadSplitsEnabled?: boolean;
  constructionZonesEnabled?: boolean;
}

function isLaneClearOfObstacles(
  obstacles: TrafficObstacle[],
  lane: number,
  z: number,
  clearanceZ: number
): boolean {
  if (obstacles.length === 0) return true;
  const laneX = laneToX(lane);
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const halfW = (obs.width ?? 1.95) * 0.5;
    const halfL = (obs.length ?? 4.6) * 0.5;
    if (Math.abs(obs.x - laneX) < halfW + 1.25 && Math.abs(obs.z - z) < clearanceZ + halfL) {
      return false;
    }
  }
  return true;
}

export function oncomingLaneToX(lane: number): number {
  return lane <= -2 ? -16.2 : -12.6;
}

function isInsideAnyHumanFrontWindow(
  z: number,
  anchors: number[],
  frontHorizon: number = 175
): boolean {
  for (let i = 0; i < anchors.length; i++) {
    const az = anchors[i];
    if (z >= az - 24 && z <= az + frontHorizon) {
      return true;
    }
  }
  return false;
}

export function createSeededRand(seed: number): RandFn {
  let s = (seed >>> 0) || 1337;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface TrafficManagerState {
  npcs: NpcVehicle[];
  nextId: number;
  lastSpawnZ: number;
  wavePhase: number;
  nextSpawnCursorZ: number;
  /** Shifting open weave lane so traffic pockets form dynamic diagonal S-chicanes instead of obvious straight runways! */
  openWeaveLane?: number;
  /** True once `seedInitialTraffic` has populated the launch corridor so runtime spawns stay beyond visual draw horizon. */
  hasSeeded?: boolean;
}

export function createTrafficState(): TrafficManagerState {
  return {
    npcs: [],
    nextId: 1,
    lastSpawnZ: 0,
    wavePhase: 0,
    nextSpawnCursorZ: 90,
    openWeaveLane: 2,
    hasSeeded: false,
  };
}

export function isHeavyVehicle(type: NpcVehicleType): boolean {
  return type === 'box_truck' || type === 'semi_truck' || type === 'bus' || type === 'flatbed_truck';
}

export function isSportyNpc(type: NpcVehicleType): boolean {
  return type === 'coupe' || type === 'muscle_classic' || type === 'sedan' || type === 'hatchback';
}

export function pickNpcTypeForLane(
  lane: number,
  rand: RandFn = Math.random,
  activeMinLane: number = 0,
  activeMaxLane: number = 4
): NpcVehicleType {
  return pickProceduralNpcType(lane, activeMinLane, activeMaxLane, rand);
}

/**
 * Realistic speed variance across all 16 vehicle archetypes — slow freight haulers
 * (56-74 km/h), city commuters & kei vehicles (68-102 km/h), and fast coupes/classics/ambulances (104-136 km/h).
 */
export function baseSpeedForType(
  type: NpcVehicleType,
  lane: number,
  rand: RandFn = Math.random
): number {
  const centerBonus = lane === 2 ? 9 : lane === 1 || lane === 3 ? 4 : 0;
  switch (type) {
    case 'semi_truck':
      return 56 + rand() * 14;
    case 'flatbed_truck':
      return 60 + rand() * 15;
    case 'box_truck':
      return 62 + rand() * 15;
    case 'bus':
      return 60 + rand() * 14;
    case 'kei_truck':
      return 66 + rand() * 16;
    case 'kei_car':
      return 70 + rand() * 18;
    case 'pickup':
      return 74 + rand() * 18;
    case 'van':
      return 76 + rand() * 20;
    case 'wagon':
      return 82 + centerBonus + rand() * 20;
    case 'taxi':
      return 86 + centerBonus + rand() * 22;
    case 'hatchback':
      return 84 + centerBonus + rand() * 24;
    case 'suv':
      return 86 + centerBonus + rand() * 22;
    case 'muscle_classic':
      return 104 + centerBonus + rand() * 26;
    case 'coupe':
      return 102 + centerBonus + rand() * 28;
    case 'ambulance':
      return 112 + centerBonus + rand() * 22;
    case 'sedan':
    default:
      return 84 + centerBonus + rand() * 22;
  }
}

export function computeTrafficScaling(playerZ: number, playerSpeedKmh: number = 190): number {
  const km = Math.max(0, playerZ / 1000);
  const distScale = Math.min(0.32, km * 0.055);
  const speedScale = Math.max(0, Math.min(0.14, (playerSpeedKmh - 190) / 700));
  return 1.0 + distScale + speedScale;
}

export function isLaneClearAtZ(
  npcs: NpcVehicle[],
  lane: number,
  z: number,
  minClearanceZ: number,
  ignoreId?: number,
  oncomingOnly: boolean = false
): boolean {
  for (let i = 0; i < npcs.length; i++) {
    const other = npcs[i];
    if (other.id === ignoreId) continue;
    if (Boolean(other.isOncoming) !== oncomingOnly) continue;
    if (other.lane === lane || other.targetLane === lane) {
      const otherHalf = NPC_DIMENSIONS[other.type].length * 0.5;
      if (Math.abs(other.z - z) < minClearanceZ + otherHalf) {
        return false;
      }
    }
  }
  return true;
}

export function countOccupiedLanesNearZ(
  npcs: NpcVehicle[],
  z: number,
  windowZ: number = 18,
  activeMinLane: number = 0,
  activeMaxLane: number = 4,
  ignoreId?: number
): number {
  let mask = 0;
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    if (npc.id === ignoreId || npc.isOncoming) continue;
    const halfLen = NPC_DIMENSIONS[npc.type].length * 0.5;
    if (Math.abs(npc.z - z) < windowZ + halfLen) {
      mask |= 1 << npc.lane;
      mask |= 1 << npc.targetLane;
    }
  }
  let count = 0;
  for (let l = activeMinLane; l <= activeMaxLane; l++) {
    if (mask & (1 << l)) count++;
  }
  return count;
}

/**
 * Returns the contiguous drivable corridor [corrMin, corrMax] containing `anchorLane` at `z`
 * (splitting into separate `[0, 1]` and `[3, 4]` branches inside JCT forks, or narrower construction/tunnel corridors).
 */
export function getCorridorBoundsAtZ(
  anchorLane: number,
  z: number,
  activeMinLane: number,
  activeMaxLane: number,
  mapId?: MapId,
  hazardOpts?: RoadHazardOptions,
  lookaheadMeters: number = 95
): [number, number] {
  let corrMin = anchorLane;
  let corrMax = anchorLane;
  if (!mapId) {
    return [activeMinLane, activeMaxLane];
  }
  for (let l = anchorLane - 1; l >= activeMinLane; l--) {
    if (isLaneBlockedByRoadHazard(l, z, lookaheadMeters, mapId, hazardOpts)) {
      corrMin = l + 1;
      break;
    }
    corrMin = l;
  }
  for (let l = anchorLane + 1; l <= activeMaxLane; l++) {
    if (isLaneBlockedByRoadHazard(l, z, lookaheadMeters, mapId, hazardOpts)) {
      corrMax = l - 1;
      break;
    }
    corrMax = l;
  }
  return [Math.max(activeMinLane, corrMin), Math.min(activeMaxLane, corrMax)];
}

/**
 * Splits `openLanes` into contiguous navigable corridors (e.g. `[[0, 1], [3, 4]]` inside JCT splits).
 */
export function getCorridorsFromOpenLanes(openLanes: number[]): number[][] {
  if (openLanes.length === 0) return [];
  const sorted = [...openLanes].sort((a, b) => a - b);
  const corridors: number[][] = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    if (sorted[i] === prev + 1) {
      corridors[corridors.length - 1].push(sorted[i]);
    } else {
      corridors.push([sorted[i]]);
    }
  }
  return corridors;
}

/**
 * Prevents two heavy trucks/buses from driving side-by-side across adjacent lanes and forming rolling turtles.
 */
export function hasAdjacentHeavyConflict(
  npcs: NpcVehicle[],
  lane: number,
  z: number,
  windowZ: number = 34,
  ignoreId?: number
): boolean {
  for (let i = 0; i < npcs.length; i++) {
    const other = npcs[i];
    if (other.id === ignoreId || other.isOncoming) continue;
    if (!isHeavyVehicle(other.type)) continue;
    if (Math.abs(other.lane - lane) <= 1 || Math.abs(other.targetLane - lane) <= 1) {
      if (Math.abs(other.z - z) < windowZ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * STRICT ANTI-WALL GUARD: guarantees at least ONE open navigable weave lane across
 * a wide longitudinal corridor so traffic NEVER forms an unpassable straight wall!
 */
export function hasUnpassableWallRisk(
  npcs: NpcVehicle[],
  candidateLane: number,
  z: number,
  activeMinLane: number,
  activeMaxLane: number,
  ignoreId?: number,
  windowZ: number = 20,
  mapId?: MapId,
  hazardOpts?: RoadHazardOptions
): boolean {
  const [corrMin, corrMax] = getCorridorBoundsAtZ(
    candidateLane,
    z,
    activeMinLane,
    activeMaxLane,
    mapId,
    hazardOpts,
    95
  );

  const activeCount = Math.max(1, corrMax - corrMin + 1);
  if (activeCount <= 1) return false;

  // Inside 2-lane split branches ([0, 1] or [3, 4]), require a generous >=29m longitudinal stagger
  // so two slow cars NEVER box the player into either split side!
  const effectiveWindowZ =
    activeCount <= 2 ? Math.max(windowZ, 29) : activeCount === 3 ? Math.max(windowZ, 22) : windowZ;

  let mask = 1 << candidateLane;
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    if (npc.id === ignoreId || npc.isOncoming) continue;
    const halfLen = NPC_DIMENSIONS[npc.type].length * 0.5;
    if (Math.abs(npc.z - z) < effectiveWindowZ + halfLen) {
      mask |= 1 << npc.lane;
      mask |= 1 << npc.targetLane;
    }
  }

  let occupiedCount = 0;
  for (let l = corrMin; l <= corrMax; l++) {
    if (mask & (1 << l)) occupiedCount++;
  }

  // Always keep AT LEAST 1 full open lane inside the corridor for clean cutting up
  const maxAllowed = activeCount - 1;
  return occupiedCount > maxAllowed;
}

function pickAdaptiveDriverKind(
  type: NpcVehicleType,
  speedPreset: TrafficSpeedPreset,
  rand: RandFn
): { driverKind: NpcDriverKind; speedOverride?: number } {
  const roll = rand();
  if (speedPreset === 'adaptive') {
    if (!isHeavyVehicle(type) && isSportyNpc(type) && roll < 0.16) {
      return { driverKind: 'street_racer', speedOverride: 184 + rand() * 36 };
    }
    if (!isHeavyVehicle(type) && roll < 0.38) {
      return { driverKind: 'speeder', speedOverride: 136 + rand() * 34 };
    }
    if (roll > 0.84) {
      return { driverKind: 'slowpoke', speedOverride: 66 + rand() * 14 };
    }
    return { driverKind: 'normal' };
  }
  // Even outside adaptive, sprinkle rare speeders & slowpokes for organic highway realism
  if (!isHeavyVehicle(type) && isSportyNpc(type) && roll < 0.05) {
    return { driverKind: 'street_racer', speedOverride: 175 + rand() * 28 };
  }
  if (!isHeavyVehicle(type) && roll < 0.15) {
    return { driverKind: 'speeder', speedOverride: 128 + rand() * 26 };
  }
  if (roll > 0.90) {
    return { driverKind: 'slowpoke', speedOverride: 64 + rand() * 14 };
  }
  return { driverKind: 'normal' };
}

export function spawnNpcAt(
  traffic: TrafficManagerState,
  lane: number,
  z: number,
  forcedType?: NpcVehicleType,
  rand: RandFn = Math.random,
  mapId: MapId = 'shuto_c1',
  speedPreset: TrafficSpeedPreset = 'standard',
  hazardOpts?: RoadHazardOptions
): NpcVehicle {
  const [minLane, maxLane] = getSafeLaneRangeAtZ(z, 120, mapId, hazardOpts);
  let safeLane = Math.max(minLane, Math.min(maxLane, lane));
  if (isLaneBlockedByRoadHazard(safeLane, z, 150, mapId, hazardOpts)) {
    const openLanes: number[] = [];
    for (let l = minLane; l <= maxLane; l++) {
      if (!isLaneBlockedByRoadHazard(l, z, 150, mapId, hazardOpts)) {
        openLanes.push(l);
      }
    }
    if (openLanes.length > 0) {
      safeLane = openLanes.reduce((best, l) =>
        Math.abs(l - safeLane) < Math.abs(best - safeLane) ? l : best
      );
    }
  }
  const type = forcedType ?? pickProceduralNpcType(safeLane, minLane, maxLane, rand);
  const spec = generateProceduralVehicleSpec(type, rand);
  const personality = pickAdaptiveDriverKind(type, speedPreset, rand);
  const baseSpeed = personality.speedOverride ?? baseSpeedForType(type, safeLane, rand);

  const laneBiasX = (rand() - 0.5) * 0.46; // subtle human off-center lane habit (-0.23..+0.23m)
  const npc: NpcVehicle = {
    id: traffic.nextId++,
    type,
    spec,
    lane: safeLane,
    targetLane: safeLane,
    x: laneToX(safeLane) + laneBiasX,
    z,
    speedKmh: baseSpeed,
    baseSpeedKmh: baseSpeed,
    driverKind: personality.driverKind,
    colorHex: spec.bodyHex,
    accentHex: spec.accentHex,
    isBraking: false,
    signalDir: 0,
    signalTimer: 0,
    laneChangeCooldown: personality.driverKind === 'street_racer' ? 1.4 + rand() * 2.2 : 2.4 + rand() * 5.2,
    nearMissAwarded: false,
    laneCutAwarded: false,
    yieldNotified: false,
    yaw: 0,
    laneBiasX,
    wanderPhase: rand() * Math.PI * 2,
    wanderFreq: 0.36 + rand() * 0.46,
    speedWavePhase: rand() * Math.PI * 2,
    headwayFactor: 0.84 + rand() * 0.64,
    mergeAggression: 0.78 + rand() * 0.52,
    brakeReactionTimer: 0,
    overshootOffsetX: 0,
    yieldWillingness: rand(),
    yieldEvalCooldown: 0,
    isOncoming: false,
    crashVx: 0,
    crashYawVel: 0,
    crashSpinTimer: 0,
    crashHazardTimer: 0,
  };
  traffic.npcs.push(npc);
  return npc;
}

export function spawnOncomingNpcAt(
  traffic: TrafficManagerState,
  lane: -1 | -2,
  z: number,
  rand: RandFn = Math.random,
  speedPreset: TrafficSpeedPreset = 'standard'
): NpcVehicle {
  // Inner oncoming lane (-1) carries faster coupes/sedans/vans; outer lane (-2) carries trucks/buses/cruisers
  const virtualLane = lane === -1 ? (rand() < 0.65 ? 3 : 2) : (rand() < 0.55 ? 0 : 1);
  const type = pickProceduralNpcType(virtualLane, 0, 4, rand);
  const spec = generateProceduralVehicleSpec(type, rand);
  const speedMult = TRAFFIC_SPEED_MULT[speedPreset] ?? 1.0;
  const rawBase = baseSpeedForType(type, virtualLane, rand) * speedMult;
  const laneSpeedBoost = lane === -1 ? 14 : -4;
  const baseSpeed = Math.max(68, Math.min(142, rawBase + laneSpeedBoost));
  const laneBiasX = (rand() - 0.5) * 0.34;
  const npc: NpcVehicle = {
    id: traffic.nextId++,
    type,
    spec,
    lane,
    targetLane: lane,
    x: oncomingLaneToX(lane) + laneBiasX,
    z,
    speedKmh: baseSpeed,
    baseSpeedKmh: baseSpeed,
    driverKind: lane === -1 && rand() < 0.32 ? 'speeder' : 'normal',
    colorHex: spec.bodyHex,
    accentHex: spec.accentHex,
    isBraking: false,
    signalDir: 0,
    signalTimer: 0,
    laneChangeCooldown: 3.5 + rand() * 4.5,
    nearMissAwarded: false,
    laneCutAwarded: false,
    yieldNotified: false,
    yaw: 0,
    laneBiasX,
    wanderPhase: rand() * Math.PI * 2,
    wanderFreq: 0.4 + rand() * 0.35,
    speedWavePhase: rand() * Math.PI * 2,
    headwayFactor: 0.88 + rand() * 0.42,
    mergeAggression: 0.95,
    brakeReactionTimer: 0,
    overshootOffsetX: 0,
    isOncoming: true,
    crashVx: 0,
    crashYawVel: 0,
    crashSpinTimer: 0,
    crashHazardTimer: 0,
  };
  traffic.npcs.push(npc);
  return npc;
}

function advanceOpenWeaveLane(traffic: TrafficManagerState, openLanes: number[], rand: RandFn): number {
  const prevOpen = traffic.openWeaveLane ?? openLanes[Math.floor(openLanes.length * 0.5)];
  const stepMag = rand() < 0.65 ? 1 : 2;
  const stepDir =
    prevOpen <= openLanes[0]
      ? 1
      : prevOpen >= openLanes[openLanes.length - 1]
        ? -1
        : rand() < 0.5
          ? -1
          : 1;
  const desiredOpen = prevOpen + stepDir * stepMag;
  let reservedGapLane = openLanes[0];
  let bestDist = Infinity;
  for (let oi = 0; oi < openLanes.length; oi++) {
    const d = Math.abs(openLanes[oi] - desiredOpen);
    if (d < bestDist) {
      bestDist = d;
      reservedGapLane = openLanes[oi];
    }
  }
  traffic.openWeaveLane = reservedGapLane;
  return reservedGapLane;
}

function shuffleInPlace(arr: number[], rand: RandFn): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

interface PocketSpawnParams {
  traffic: TrafficManagerState;
  spawnZ: number;
  density: TrafficDensity;
  preset: TrafficPreset;
  speedPreset: TrafficSpeedPreset;
  mapId: MapId;
  hazardOpts: RoadHazardOptions;
  rand: RandFn;
  rawAnchors: number[];
  avoidCenterNearLaunch?: number;
  frontHorizon?: number;
  maxToSpawn: number;
}

function spawnWeavePocketAt(params: PocketSpawnParams): number {
  const {
    traffic,
    spawnZ,
    density,
    preset,
    speedPreset,
    mapId,
    hazardOpts,
    rand,
    rawAnchors,
    avoidCenterNearLaunch,
    frontHorizon = 175,
    maxToSpawn,
  } = params;
  if (maxToSpawn <= 0) return 0;

  const [minLane, maxLane] = getSafeLaneRangeAtZ(spawnZ, 85, mapId, hazardOpts);
  const openLanes: number[] = [];
  for (let l = minLane; l <= maxLane; l++) {
    if (!isLaneBlockedByRoadHazard(l, spawnZ, 85, mapId, hazardOpts)) {
      openLanes.push(l);
    }
  }
  if (openLanes.length === 0) return 0;

  const reservedGapLane = advanceOpenWeaveLane(traffic, openLanes, rand);
  const corridors = getCorridorsFromOpenLanes(openLanes);
  let spawned = 0;

  // SPLIT CORRIDORS (e.g. JCT Fork [[0, 1], [3, 4]]):
  // Independently populate BOTH left & right split sides with >=29m longitudinal weave gaps so
  // players NEVER get trapped behind 2 slow cars blocking either split branch!
  if (corridors.length > 1) {
    for (let ci = 0; ci < corridors.length; ci++) {
      if (spawned >= maxToSpawn) break;
      const corr = corridors[ci];
      if (corr.length === 0) continue;
      // Pick the lane farthest from any car within ±32m in this split branch
      const shuffled = [...corr];
      shuffleInPlace(shuffled, rand);
      const candZ = spawnZ + (ci % 2 === 1 ? 8 + rand() * 8 : 0);
      for (const lane of shuffled) {
        if (
          !isLaneBlockedByRoadHazard(lane, candZ, 85, mapId, hazardOpts) &&
          !isInsideAnyHumanFrontWindow(candZ, rawAnchors, frontHorizon) &&
          !hasUnpassableWallRisk(traffic.npcs, lane, candZ, minLane, maxLane, undefined, 29, mapId, hazardOpts) &&
          isLaneClearAtZ(traffic.npcs, lane, candZ, 30)
        ) {
          const pickedType = pickProceduralNpcType(lane, minLane, maxLane, rand);
          const finalType =
            isHeavyVehicle(pickedType) && hasAdjacentHeavyConflict(traffic.npcs, lane, candZ, 36)
              ? 'sedan'
              : pickedType;
          spawnNpcAt(traffic, lane, candZ, finalType, rand, mapId, speedPreset, hazardOpts);
          spawned++;
          break;
        }
      }
    }
    return spawned;
  }

  // CONTIGUOUS CORRIDOR (3, 4, or 5 lanes)
  const effectiveOpen =
    typeof avoidCenterNearLaunch === 'number' && spawnZ < avoidCenterNearLaunch
      ? openLanes.filter((l) => l !== 2)
      : openLanes;
  if (effectiveOpen.length === 0) return 0;

  const fillCandidates =
    effectiveOpen.length > 1 ? effectiveOpen.filter((l) => l !== reservedGapLane) : effectiveOpen;
  shuffleInPlace(fillCandidates, rand);

  const chicaneRoll = rand();
  const isNarrow3Lane = openLanes.length <= 3;
  const maxPocketCars = isNarrow3Lane
    ? Math.min(2, fillCandidates.length, chicaneRoll < 0.52 ? 2 : 1)
    : Math.max(
        1,
        Math.min(
          fillCandidates.length,
          density === 'light'
            ? chicaneRoll < 0.30
              ? 2
              : 1
            : density === 'normal'
              ? chicaneRoll < 0.48
                ? 2
                : chicaneRoll < 0.68
                  ? 3
                  : 1
              : density === 'midnight_jam' || preset === 'dense'
                ? chicaneRoll < 0.50
                  ? 4
                  : chicaneRoll < 0.88
                    ? 3
                    : 2
                : chicaneRoll < 0.48
                  ? 3
                  : chicaneRoll < 0.86
                    ? 2
                    : 1
        )
      );

  const wallWindowZ = isNarrow3Lane ? 22 : density === 'light' ? 20 : density === 'normal' ? 18.5 : 17.5;
  const sameLaneClearZ = isNarrow3Lane
    ? 24
    : density === 'light'
      ? 23
      : density === 'midnight_jam'
        ? 17
        : 19;

  const pocketCap = Math.min(maxToSpawn, maxPocketCars);
  for (let pi = 0; pi < pocketCap; pi++) {
    const lane = fillCandidates[pi];
    const staggerZ = pi === 0 ? 0 : (pi % 2 === 1 ? 1 : -1) * (4.0 + rand() * 7.5);
    const carZ = spawnZ + staggerZ;
    if (
      !isLaneBlockedByRoadHazard(lane, carZ, 85, mapId, hazardOpts) &&
      !isInsideAnyHumanFrontWindow(carZ, rawAnchors, frontHorizon) &&
      !hasUnpassableWallRisk(
        traffic.npcs,
        lane,
        carZ,
        minLane,
        maxLane,
        undefined,
        wallWindowZ,
        mapId,
        hazardOpts
      ) &&
      isLaneClearAtZ(traffic.npcs, lane, carZ, sameLaneClearZ)
    ) {
      const pickedType = pickProceduralNpcType(lane, minLane, maxLane, rand);
      const finalType =
        isHeavyVehicle(pickedType) && hasAdjacentHeavyConflict(traffic.npcs, lane, carZ, 34)
          ? 'sedan'
          : pickedType;
      spawnNpcAt(traffic, lane, carZ, finalType, rand, mapId, speedPreset, hazardOpts);
      spawned++;
    }
  }
  return spawned;
}

/**
 * Seeds initial traffic ahead of the player with rich variety across multiple distinct archetypes
 * while strictly guaranteeing zero unpassable walls and keeping center lane open at launch.
 */
export function seedInitialTraffic(
  traffic: TrafficManagerState,
  playerZ: number,
  density: TrafficDensity,
  rand: RandFn = Math.random,
  mapId: MapId = 'shuto_c1',
  speedPreset: TrafficSpeedPreset = 'standard',
  hazardOpts?: RoadHazardOptions,
  oncomingTraffic: boolean = false
): void {
  traffic.npcs = [];
  traffic.wavePhase = rand() * Math.PI * 2;
  const profile = DENSITY_PROFILES[density] ?? DENSITY_PROFILES.rush_hour;
  const effectiveOpts: RoadHazardOptions = hazardOpts ?? {};

  // Showcase vivid variety right from the opening seconds (staggered, never a wall!)
  spawnNpcAt(traffic, 0, playerZ + 52, 'flatbed_truck', rand, mapId, speedPreset, effectiveOpts);
  spawnNpcAt(traffic, 1, playerZ + 28, 'taxi', rand, mapId, speedPreset, effectiveOpts);
  spawnNpcAt(traffic, 3, playerZ + 44, 'ambulance', rand, mapId, speedPreset, effectiveOpts);
  spawnNpcAt(traffic, 4, playerZ + 76, 'bus', rand, mapId, speedPreset, effectiveOpts);
  spawnNpcAt(traffic, 1, playerZ + 96, 'muscle_classic', rand, mapId, speedPreset, effectiveOpts);
  spawnNpcAt(traffic, 3, playerZ + 118, 'kei_truck', rand, mapId, speedPreset, effectiveOpts);

  traffic.hasSeeded = true;
  let cursorZ = playerZ + 136;
  let mainCount = traffic.npcs.length;
  let pocketsPlaced = 0;
  const maxInitialMain = Math.round(profile.maxNpcs * 1.48);
  while (cursorZ < playerZ + 920 && mainCount < maxInitialMain) {
    const added = spawnWeavePocketAt({
      traffic,
      spawnZ: cursorZ,
      density,
      preset: 'realistic',
      speedPreset,
      mapId,
      hazardOpts: effectiveOpts,
      rand,
      rawAnchors: [],
      avoidCenterNearLaunch: playerZ + 145,
      maxToSpawn: maxInitialMain - mainCount,
    });
    mainCount += added;
    pocketsPlaced++;
    const isBreatherGap = pocketsPlaced % 4 === 0;
    const step = isBreatherGap
      ? 28 + rand() * 14
      : profile.spawnIntervalMin + rand() * (profile.spawnIntervalMax - profile.spawnIntervalMin);
    cursorZ += step;
  }

  // Immediately populate staggered oncoming highway traffic right from launch when Oncoming is ON!
  if (oncomingTraffic) {
    const targetInitialOncoming =
      density === 'light' ? 14 : density === 'midnight_jam' ? 25 : density === 'rush_hour' ? 21 : 18;
    let oncZ = playerZ + 92;
    let oncCount = 0;
    let lastLane: -1 | -2 = -1;
    while (oncZ < playerZ + 920 && oncCount < targetInitialOncoming) {
      const lane: -1 | -2 = rand() < 0.72 ? (lastLane === -1 ? -2 : -1) : lastLane;
      const otherLane: -1 | -2 = lane === -1 ? -2 : -1;
      if (
        isLaneClearAtZ(traffic.npcs, lane, oncZ, 24, undefined, true) &&
        isLaneClearAtZ(traffic.npcs, otherLane, oncZ, 16, undefined, true)
      ) {
        spawnOncomingNpcAt(traffic, lane, oncZ, rand, speedPreset);
        lastLane = lane;
        oncCount++;
      }
      oncZ += 22 + rand() * 18;
    }
  }

  traffic.lastSpawnZ = playerZ;
  traffic.nextSpawnCursorZ = Math.max(cursorZ, playerZ + 530);
}

export interface TrafficStepResult {
  yieldedNpcs: NpcVehicle[];
}

function buildAnchorClusters(anchorZs: number[]): number[] {
  if (anchorZs.length <= 1) return anchorZs;
  const sorted = [...anchorZs].sort((a, b) => a - b);
  const clusters: number[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = clusters[clusters.length - 1];
    if (sorted[i] - prev > 180) {
      clusters.push(sorted[i]);
    } else {
      clusters[clusters.length - 1] = sorted[i];
    }
  }
  return clusters;
}

export function stepTrafficAI(
  traffic: TrafficManagerState,
  playerZ: number,
  density: TrafficDensity,
  dt: number,
  rand: RandFn = Math.random,
  playerSpeedKmh: number = 195,
  playerX: number = 0,
  playerHighBeams: boolean = false,
  options?: TrafficStepOptions
): TrafficStepResult {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const profile = DENSITY_PROFILES[density] ?? DENSITY_PROFILES.rush_hour;
  const mapId: MapId = options?.mapId ?? 'shuto_c1';
  const hazardOpts: RoadHazardOptions = {
    roadSplitsEnabled: options?.roadSplitsEnabled,
    constructionZonesEnabled: options?.constructionZonesEnabled,
  };
  const preset: TrafficPreset = options?.trafficPreset ?? 'realistic';
  const speedPreset: TrafficSpeedPreset = options?.trafficSpeed ?? 'standard';
  const speedMult = TRAFFIC_SPEED_MULT[speedPreset] ?? 1.0;

  const presetMaxMult = preset === 'dense' ? 1.18 : preset === 'aggressive' ? 1.08 : 1.0;
  const presetLaneChangeMult = preset === 'aggressive' ? 1.65 : preset === 'dense' ? 0.85 : 1.0;
  const scale = computeTrafficScaling(playerZ, playerSpeedKmh);
  const yieldedNpcs: NpcVehicle[] = [];

  // Smooth traffic waves — keep a steady minimum floor (0.90+) so Adaptive never goes dead empty!
  traffic.wavePhase += clampedDt * (density === 'adaptive' ? 0.30 : 0.22);
  const adaptiveSpeedBoost =
    density === 'adaptive' ? Math.max(0, Math.min(0.18, (playerSpeedKmh - 170) / 700)) : 0;
  const waveMod =
    density === 'adaptive'
      ? 0.90 + adaptiveSpeedBoost + 0.14 * (0.5 + 0.5 * Math.sin(traffic.wavePhase))
      : 0.92 + 0.16 * Math.sin(traffic.wavePhase);

  const rawAnchors =
    options?.anchorZs && options.anchorZs.length > 0
      ? options.anchorZs
      : [options?.anchorMinZ ?? playerZ, options?.anchorMaxZ ?? playerZ];
  const clusters = buildAnchorClusters(rawAnchors);
  const minAnchorZ = Math.min(...rawAnchors);
  const maxAnchorZ = Math.max(...rawAnchors);

  // Give every human cluster full main-direction traffic capacity, independent of oncoming count!
  const isSeededRun = Boolean(traffic.hasSeeded);
  const horizonCapMult = isSeededRun ? 1.48 : 1.0;
  const frontSpawnGuard = isSeededRun ? 515 : 175;
  const clusterCapBoost = Math.min(4, clusters.length);
  const dynamicMaxMainNpcs = Math.min(
    isSeededRun ? 190 : 130,
    Math.round(profile.maxNpcs * presetMaxMult * scale * waveMod * clusterCapBoost * horizonCapMult)
  );

  const oncomingEnabled = Boolean(options?.oncomingTraffic);

  // 1. Keep NPCs alive around EVERY human anchor (extending out to +980m ahead so cars never despawn in sight!)
  for (let i = traffic.npcs.length - 1; i >= 0; i--) {
    const npc = traffic.npcs[i];
    if (npc.isOncoming && !oncomingEnabled) {
      traffic.npcs.splice(i, 1);
      continue;
    }
    let nearAnyHuman = false;
    for (let h = 0; h < rawAnchors.length; h++) {
      const az = rawAnchors[h];
      if (npc.z >= az - 210 && npc.z <= az + 980) {
        nearAnyHuman = true;
        break;
      }
    }
    if (!nearAnyHuman) {
      traffic.npcs.splice(i, 1);
    }
  }

  let mainNpcCount = 0;
  for (let i = 0; i < traffic.npcs.length; i++) {
    if (!traffic.npcs[i].isOncoming && !traffic.npcs[i].isRoadblock) {
      mainNpcCount++;
    }
  }

  // 2. Gap-Filling Multi-Cluster Horizon Spawner:
  // Once seeded, ALWAYS spawn strictly beyond camera max draw distance ([anchorZ + 525 .. anchorZ + 940])
  // so traffic NEVER visibly pops into existence or spawns on top of players even at 400+ km/h!
  const perClusterTarget = Math.max(
    isSeededRun ? 24 : 16,
    Math.round(dynamicMaxMainNpcs / Math.max(1, clusters.length))
  );
  const sliceStepBase =
    (profile.spawnIntervalMin + profile.spawnIntervalMax) *
    0.5 /
    Math.max(0.85, Math.min(1.22, waveMod * presetMaxMult));

  for (let c = 0; c < clusters.length; c++) {
    const anchorZ = clusters[c];
    const hMin = anchorZ + (isSeededRun ? 525 : 185);
    const hMax = anchorZ + (isSeededRun ? 940 : 620);

    let aheadCount = 0;
    for (let i = 0; i < traffic.npcs.length; i++) {
      const npc = traffic.npcs[i];
      if (npc.isOncoming || npc.isRoadblock) continue;
      if (npc.z >= anchorZ - 15 && npc.z <= hMax) {
        aheadCount++;
      }
    }

    if (aheadCount >= perClusterTarget || mainNpcCount >= dynamicMaxMainNpcs) {
      continue;
    }

    let scanZ = hMin + rand() * 14;
    let pocketsScanned = 0;
    let maxSlices = isSeededRun ? 38 : 22;
    while (
      aheadCount < perClusterTarget &&
      mainNpcCount < dynamicMaxMainNpcs &&
      scanZ < hMax &&
      maxSlices > 0
    ) {
      maxSlices--;
      pocketsScanned++;

      // Check whether this highway slice is already populated
      let nearbyAtSlice = 0;
      for (let i = 0; i < traffic.npcs.length; i++) {
        const npc = traffic.npcs[i];
        if (npc.isOncoming || npc.isRoadblock) continue;
        if (Math.abs(npc.z - scanZ) < 13.5) {
          nearbyAtSlice++;
        }
      }

      if (nearbyAtSlice === 0) {
        const remaining = Math.min(perClusterTarget - aheadCount, dynamicMaxMainNpcs - mainNpcCount);
        const added = spawnWeavePocketAt({
          traffic,
          spawnZ: scanZ,
          density,
          preset,
          speedPreset,
          mapId,
          hazardOpts,
          rand,
          rawAnchors,
          frontHorizon: frontSpawnGuard,
          maxToSpawn: remaining,
        });
        aheadCount += added;
        mainNpcCount += added;
      }

      const isBreatherGap = pocketsScanned % 4 === 0;
      const step = isBreatherGap
        ? Math.max(26, sliceStepBase * 1.42)
        : Math.max(13.5, sliceStepBase * (0.85 + rand() * 0.35));
      scanZ += step;
    }

    if (c === clusters.length - 1) {
      traffic.nextSpawnCursorZ = Math.max(hMin, scanZ);
    }

    // 2A-Rear. Trailing Traffic Spawner: when a player stops or slows down, spawn incoming cars
    // behind [anchorZ - 160 .. anchorZ - 95] so highway traffic keeps approaching from behind
    // instead of leaving an empty highway behind a stopped car (Solo & Multiplayer)!
    let trailingCount = 0;
    for (let i = 0; i < traffic.npcs.length; i++) {
      const npc = traffic.npcs[i];
      if (npc.isOncoming || npc.isRoadblock) continue;
      if (npc.z >= anchorZ - 165 && npc.z <= anchorZ + 15) {
        trailingCount++;
      }
    }
    const desiredTrailing = density === 'light' ? 2 : density === 'midnight_jam' ? 4 : 3;
    if (trailingCount < desiredTrailing && mainNpcCount < dynamicMaxMainNpcs) {
      for (let tTry = 0; tTry < 2 && trailingCount < desiredTrailing && mainNpcCount < dynamicMaxMainNpcs; tTry++) {
        const rearZ = anchorZ - 110 - rand() * 50;
        const [rMinLane, rMaxLane] = getSafeLaneRangeAtZ(rearZ, 70, mapId, hazardOpts);
        const rLane = rMinLane + Math.floor(rand() * Math.max(1, rMaxLane - rMinLane + 1));
        const safeBehindPlayer = !rawAnchors.some((az) => Math.abs(rearZ - az) < 42);
        if (
          safeBehindPlayer &&
          !isLaneBlockedByRoadHazard(rLane, rearZ, 80, mapId, hazardOpts) &&
          !hasUnpassableWallRisk(traffic.npcs, rLane, rearZ, rMinLane, rMaxLane, undefined, 22, mapId, hazardOpts) &&
          isLaneClearAtZ(traffic.npcs, rLane, rearZ, 24)
        ) {
          const pickedType = pickProceduralNpcType(rLane, rMinLane, rMaxLane, rand);
          const finalType =
            isHeavyVehicle(pickedType) && hasAdjacentHeavyConflict(traffic.npcs, rLane, rearZ, 30)
              ? 'sedan'
              : pickedType;
          spawnNpcAt(traffic, rLane, rearZ, finalType, rand, mapId, speedPreset, hazardOpts);
          trailingCount++;
          mainNpcCount++;
        }
      }
    }
  }

  // 2B. Dedicated 2-Lane Oncoming Highway Spawner (never steals main-lane traffic budget!)
  if (oncomingEnabled) {
    const baseOnc =
      density === 'light'
        ? 10
        : density === 'midnight_jam'
          ? 22
          : density === 'rush_hour'
            ? 18
            : density === 'adaptive'
              ? 16
              : 14;
    const oncomingPerCluster = isSeededRun ? Math.round(baseOnc * 1.4) : baseOnc;
    const sameLaneClear = density === 'light' ? 30 : density === 'midnight_jam' ? 21 : 24;
    const otherLaneClear = 16;

    for (let c = 0; c < clusters.length; c++) {
      const anchorZ = clusters[c];
      const oncMinZ = anchorZ + (isSeededRun ? 530 : 225);
      const oncMaxZ = anchorZ + (isSeededRun ? 950 : 620);
      let oncomingAhead = 0;
      for (let i = 0; i < traffic.npcs.length; i++) {
        const npc = traffic.npcs[i];
        if (npc.isOncoming && npc.z >= anchorZ - 15 && npc.z <= oncMaxZ) {
          oncomingAhead++;
        }
      }

      const maxTries = oncomingAhead < 6 ? 24 : 14;
      let tries = 0;
      while (oncomingAhead < oncomingPerCluster && tries < maxTries) {
        tries++;
        const candZ = oncMinZ + rand() * (oncMaxZ - oncMinZ - 10);
        const candLane: -1 | -2 = rand() < 0.5 ? -1 : -2;
        const otherLane: -1 | -2 = candLane === -1 ? -2 : -1;
        const clearSame = isLaneClearAtZ(traffic.npcs, candLane, candZ, sameLaneClear, undefined, true);
        const clearOther = isLaneClearAtZ(traffic.npcs, otherLane, candZ, otherLaneClear, undefined, true);
        if (!isInsideAnyHumanFrontWindow(candZ, rawAnchors, frontSpawnGuard) && clearSame && clearOther) {
          spawnOncomingNpcAt(traffic, candLane, candZ, rand, speedPreset);
          oncomingAhead++;
        }
      }
    }
  }

  // 3. Per-NPC realistic lane-following, crash spin-out physics, oncoming traffic, & BLINKER-FIRST merges!
  for (let i = 0; i < traffic.npcs.length; i++) {
    const npc = traffic.npcs[i];
    const dims = NPC_DIMENSIONS[npc.type];
    const curRoad = getRoadBoundsAtZ(npc.z, mapId, hazardOpts);
    const halfCarW = dims.width * 0.5 + 0.15;

    if ((npc.crashHazardTimer ?? 0) > 0) {
      npc.crashHazardTimer = Math.max(0, (npc.crashHazardTimer ?? 0) - clampedDt);
    }

    // REALISTIC CRASH SPIN-OUT, TUNNEL TRUCK JACKKNIFE JAM, & GUARDRAIL/SEPARATOR BOUNCE PHYSICS!
    if ((npc.crashSpinTimer ?? 0) > 0 || npc.tunnelJackknife) {
      if (npc.tunnelJackknife) {
        // Jackknifed truck inside a tunnel turns sideways across multiple lanes & crawls/stops with hazards!
        npc.crashSpinTimer = Math.max(0, (npc.crashSpinTimer ?? 0) - clampedDt);
        npc.isBraking = true;
        npc.signalDir = 0;
        npc.crashHazardTimer = Math.max(npc.crashHazardTimer ?? 0, 4.0);
        const targetJamYaw = (npc.yaw >= 0 ? 1 : -1) * 0.96;
        npc.yaw += (targetJamYaw - npc.yaw) * Math.min(1, clampedDt * 2.4);
        npc.x += (npc.crashVx ?? 0) * clampedDt;
        npc.crashVx = (npc.crashVx ?? 0) * Math.exp(-3.2 * clampedDt);
        npc.speedKmh = Math.max(6, npc.speedKmh - 42 * clampedDt);

        const rotExt = getRotatedNpcExtents(dims, npc.yaw);
        const effHalfW = Math.min(rotExt.halfW, (curRoad.rightEdgeX - curRoad.leftEdgeX) * 0.46);
        npc.x = Math.max(curRoad.leftEdgeX + effHalfW, Math.min(curRoad.rightEdgeX - effHalfW, npc.x));
        if (!npc.isOncoming) {
          const jClamp = clampCarOutsideRoadHazards(npc.x, npc.z, effHalfW, mapId, hazardOpts, npc.crashVx ?? 0);
          if (jClamp.hitSeparator) {
            npc.x = jClamp.x;
            npc.crashVx = jClamp.vx;
          }
        }
        npc.z += npc.speedKmh * HIGHWAY_CONFIG.KMH_TO_MPS * clampedDt;
        continue;
      }

      npc.crashSpinTimer = Math.max(0, (npc.crashSpinTimer ?? 0) - clampedDt);
      npc.isBraking = true;
      npc.signalDir = 0;

      const cVx = npc.crashVx ?? 0;
      const cYawVel = npc.crashYawVel ?? 0;
      npc.x += cVx * clampedDt;
      npc.yaw += cYawVel * clampedDt;

      // Tire scrub & rotational friction
      npc.crashVx = cVx * Math.exp(-2.6 * clampedDt);
      npc.crashYawVel = cYawVel * Math.exp(-2.9 * clampedDt);
      npc.speedKmh = Math.max(22, npc.speedKmh - 38 * clampedDt);

      // Yaw-projected guardrail & road-separator rebound so rotated corners NEVER poke through walls/dividers!
      const rotExt = getRotatedNpcExtents(dims, npc.yaw);
      const effHalfW = rotExt.halfW + 0.14;
      const boundMinX = npc.isOncoming ? -18.0 + effHalfW : curRoad.leftEdgeX + effHalfW;
      const boundMaxX = npc.isOncoming ? -10.8 - effHalfW : curRoad.rightEdgeX - effHalfW;
      if (npc.x < boundMinX) {
        npc.x = boundMinX;
        npc.crashVx = Math.abs(npc.crashVx ?? 0) * 0.48 + 1.2;
        npc.crashYawVel = -(npc.crashYawVel ?? 0) * 0.42 + 1.1;
      } else if (npc.x > boundMaxX) {
        npc.x = boundMaxX;
        npc.crashVx = -Math.abs(npc.crashVx ?? 0) * 0.48 - 1.2;
        npc.crashYawVel = -(npc.crashYawVel ?? 0) * 0.42 - 1.1;
      }
      if (!npc.isOncoming) {
        const sClamp = clampCarOutsideRoadHazards(npc.x, npc.z, effHalfW, mapId, hazardOpts, npc.crashVx ?? 0);
        if (sClamp.hitSeparator) {
          npc.x = sClamp.x;
          npc.crashVx = sClamp.vx;
          npc.crashYawVel = -(npc.crashYawVel ?? 0) * 0.42 + sClamp.pushDir * 0.9;
        }
      }

      const dirSign = npc.isOncoming ? -1 : 1;
      npc.z += dirSign * npc.speedKmh * HIGHWAY_CONFIG.KMH_TO_MPS * clampedDt;

      // Once spin finishes, smoothly re-acquire nearest OPEN lane so car never aims back into a divider!
      if ((npc.crashSpinTimer ?? 0) <= 0.01) {
        npc.crashSpinTimer = 0;
        npc.crashVx = 0;
        npc.crashYawVel = 0;
        if (npc.isOncoming) {
          npc.lane = npc.x < -14.4 ? -2 : -1;
          npc.targetLane = npc.lane;
        } else {
          const [sMin, sMax] = getSafeLaneRangeAtZ(npc.z, 90, mapId, hazardOpts);
          const nearest = Math.round((npc.x + 7.2) / HIGHWAY_CONFIG.LANE_WIDTH);
          let safe = Math.max(sMin, Math.min(sMax, nearest));
          if (isLaneBlockedByRoadHazard(safe, npc.z, 120, mapId, hazardOpts)) {
            const leftAlt = safe - 1;
            const rightAlt = safe + 1;
            if (npc.x >= 0 && rightAlt <= sMax && !isLaneBlockedByRoadHazard(rightAlt, npc.z, 120, mapId, hazardOpts)) {
              safe = rightAlt;
            } else if (leftAlt >= sMin && !isLaneBlockedByRoadHazard(leftAlt, npc.z, 120, mapId, hazardOpts)) {
              safe = leftAlt;
            } else if (rightAlt <= sMax && !isLaneBlockedByRoadHazard(rightAlt, npc.z, 120, mapId, hazardOpts)) {
              safe = rightAlt;
            }
          }
          npc.lane = safe;
          npc.targetLane = safe;
        }
      }
      continue;
    }

    // ONCOMING TRAFFIC SIMULATION (dynamic 2-lane opposite highway: fast lane -1, slow lane -2, overtaking & panic swerve!)
    if (npc.isOncoming) {
      npc.wanderPhase = (npc.wanderPhase ?? npc.id * 1.3) + clampedDt * (npc.wanderFreq ?? 0.48);
      npc.speedWavePhase = (npc.speedWavePhase ?? npc.id * 2.1) + clampedDt * 0.3;
      npc.laneChangeCooldown = Math.max(0, npc.laneChangeCooldown - clampedDt);

      // Headway check against slower oncoming vehicle ahead (lower Z!)
      let frontOncoming: NpcVehicle | null = null;
      let frontGap = Infinity;
      for (let j = 0; j < traffic.npcs.length; j++) {
        if (i === j) continue;
        const other = traffic.npcs[j];
        if (!other.isOncoming || other.lane !== npc.lane) continue;
        const gap = npc.z - other.z - (dims.length + NPC_DIMENSIONS[other.type].length) * 0.5;
        if (gap > -1.5 && gap < frontGap) {
          frontGap = gap;
          frontOncoming = other;
        }
      }

      // Dynamic oncoming overtaking: faster cars in lane -2 signal & pass slow trucks into lane -1 (>115m ahead of player!)
      const distAheadOfPlayer = npc.z - playerZ;
      if (
        frontOncoming &&
        frontGap < 30 &&
        npc.lane === npc.targetLane &&
        npc.laneChangeCooldown <= 0 &&
        distAheadOfPlayer > 115 &&
        npc.baseSpeedKmh > frontOncoming.speedKmh + 8
      ) {
        const altLane: -1 | -2 = npc.lane === -2 ? -1 : -2;
        if (isLaneClearAtZ(traffic.npcs, altLane, npc.z, 22, npc.id, true)) {
          npc.signalDir = altLane > npc.lane ? 1 : -1;
          npc.signalTimer = 0.55;
          npc.targetLane = altLane;
          npc.laneChangeCooldown = 5.5 + rand() * 4.0;
        }
      }

      if (npc.signalTimer > 0) {
        npc.signalTimer = Math.max(0, npc.signalTimer - clampedDt);
        if (npc.signalTimer <= 0 && npc.lane !== npc.targetLane) {
          npc.lane = npc.targetLane;
        }
      } else if (npc.lane !== npc.targetLane) {
        npc.lane = npc.targetLane;
      }

      // Defensive head-on reaction when player charges straight at this oncoming driver!
      let panicOffsetX = 0;
      const playerChargingHeadOn =
        playerX < -10.8 &&
        distAheadOfPlayer > 10 &&
        distAheadOfPlayer < 76 &&
        Math.abs(npc.x - playerX) < 2.25;
      if (playerChargingHeadOn) {
        // Nudge slightly away from player toward lane shoulder/edge & brake without flashing crash hazards
        const awayDir = npc.x >= playerX ? 1 : -1;
        panicOffsetX = awayDir * 0.44;
      }

      const rawTargetX =
        oncomingLaneToX(npc.lane) + (npc.laneBiasX ?? 0) + Math.sin(npc.wanderPhase) * 0.09 + panicOffsetX;
      const targetCenterX = Math.max(-17.85 + halfCarW, Math.min(-10.95 - halfCarW, rawTargetX));
      const dxOn = targetCenterX - npc.x;
      const latSpeed = Math.max(-2.6, Math.min(2.6, dxOn * 3.1));
      npc.x += latSpeed * clampedDt;
      const targetYaw = Math.max(-0.14, Math.min(0.14, -latSpeed * 0.045));
      npc.yaw += (targetYaw - npc.yaw) * (1 - Math.exp(-6.5 * clampedDt));
      if (Math.abs(dxOn) < 0.22 && npc.signalTimer <= 0) {
        npc.signalDir = 0;
      }

      if (frontOncoming && frontGap < 22) {
        npc.isBraking = true;
        npc.speedKmh = Math.max(52, Math.min(npc.speedKmh, frontOncoming.speedKmh - 2));
      } else if (playerChargingHeadOn) {
        npc.isBraking = true;
        npc.speedKmh = Math.max(58, npc.speedKmh - 28 * clampedDt);
      } else {
        // Never allow two oncoming lanes (-1 and -2) to travel side-by-side forming a dead wall
        let adjacentBlocker: NpcVehicle | null = null;
        for (let j = 0; j < traffic.npcs.length; j++) {
          if (i === j) continue;
          const other = traffic.npcs[j];
          if (!other.isOncoming || other.lane === npc.lane) continue;
          if (npc.z >= other.z - 2 && npc.z - other.z < 14) {
            adjacentBlocker = other;
            break;
          }
        }
        npc.isBraking = Boolean(adjacentBlocker);
        const baseDesired = Math.max(64, npc.baseSpeedKmh + Math.sin(npc.speedWavePhase) * 5);
        const desired = adjacentBlocker
          ? Math.min(baseDesired, Math.max(52, adjacentBlocker.speedKmh - 14))
          : baseDesired;
        npc.speedKmh += (desired - npc.speedKmh) * (1 - Math.exp(-3.2 * clampedDt));
      }
      npc.z -= npc.speedKmh * HIGHWAY_CONFIG.KMH_TO_MPS * clampedDt;
      continue;
    }

    const isStreetRacer = npc.driverKind === 'street_racer';
    const isSpeeder = npc.driverKind === 'speeder' || isStreetRacer;
    npc.laneChangeCooldown = Math.max(0, npc.laneChangeCooldown - clampedDt);

    // Check upcoming dynamic lane closure / construction / JCT fork ~175m ahead so NPCs blink FIRST and merge smoothly!
    const [safeMinLane, safeMaxLane] = getSafeLaneRangeAtZ(npc.z, 175, mapId, hazardOpts);
    const laneBlockedAhead = isLaneBlockedByRoadHazard(npc.targetLane, npc.z, 150, mapId, hazardOpts);
    const mustMergeInward =
      npc.targetLane < safeMinLane || npc.targetLane > safeMaxLane || laneBlockedAhead;

    if (mustMergeInward && npc.lane === npc.targetLane) {
      let mergeDir: -1 | 1;
      if (npc.lane < safeMinLane) {
        mergeDir = 1;
      } else if (npc.lane > safeMaxLane) {
        mergeDir = -1;
      } else {
        // Blocked by JCT fork center divider (lane 2) or construction zone — pick open adjacent side!
        const leftOpen =
          npc.lane - 1 >= safeMinLane && !isLaneBlockedByRoadHazard(npc.lane - 1, npc.z, 150, mapId, hazardOpts);
        const rightOpen =
          npc.lane + 1 <= safeMaxLane && !isLaneBlockedByRoadHazard(npc.lane + 1, npc.z, 150, mapId, hazardOpts);
        if (leftOpen && rightOpen) {
          mergeDir = npc.x >= 0 ? 1 : -1;
        } else if (rightOpen) {
          mergeDir = 1;
        } else {
          mergeDir = -1;
        }
      }
      const destLane = Math.max(safeMinLane, Math.min(safeMaxLane, npc.lane + mergeDir));
      if (npc.signalDir !== mergeDir) {
        npc.signalDir = mergeDir;
        npc.signalTimer = laneBlockedAhead ? 0.35 : 0.72; // Blink visibly BEFORE sliding out of blocked lane!
      }
      if (
        !isLaneClearAtZ(traffic.npcs, destLane, npc.z, 14, npc.id) ||
        hasUnpassableWallRisk(traffic.npcs, destLane, npc.z, safeMinLane, safeMaxLane, npc.id, 18, mapId, hazardOpts)
      ) {
        npc.isBraking = true;
        npc.speedKmh = Math.max(46, npc.speedKmh - 34 * clampedDt);
      }
    }

    // Find closest forward blocker (either another NPC car OR a player/rival car ahead in our path!)
    const playerObstacles = options?.playerObstacles ?? [];
    let aheadNpc: NpcVehicle | null = null;
    let aheadDist = Infinity;
    let aheadSpeedKmh = 0;
    let aheadCenterZ = 0;
    let aheadHalfL = 0;
    let aheadIsPlayerObstacle = false;
    let aheadIsJam = false;

    for (let j = 0; j < traffic.npcs.length; j++) {
      if (i === j) continue;
      const other = traffic.npcs[j];
      if (other.isOncoming) continue;
      const otherExt = other.tunnelJackknife
        ? getRotatedNpcExtents(NPC_DIMENSIONS[other.type], other.yaw)
        : { halfW: NPC_DIMENSIONS[other.type].width * 0.5, halfL: NPC_DIMENSIONS[other.type].length * 0.5 };
      const sharesLane =
        other.lane === npc.lane ||
        other.targetLane === npc.lane ||
        other.lane === npc.targetLane ||
        Math.abs(other.x - npc.x) < dims.width * 0.48 + otherExt.halfW + (other.tunnelJackknife ? 0.65 : 0);
      if (sharesLane) {
        const gap =
          other.z -
          npc.z -
          (dims.length * 0.5 + otherExt.halfL);
        if (gap > -2 && gap < aheadDist) {
          aheadDist = gap;
          aheadNpc = other;
          aheadSpeedKmh = other.speedKmh;
          aheadCenterZ = other.z;
          aheadHalfL = otherExt.halfL;
          aheadIsPlayerObstacle = false;
          aheadIsJam = Boolean(
            other.tunnelJackknife || other.speedKmh < 40 || (other.isBraking && other.speedKmh < 75)
          );
        }
      }
    }

    const targetLaneCenterX = laneToX(npc.targetLane);
    for (let oi = 0; oi < playerObstacles.length; oi++) {
      const obs = playerObstacles[oi];
      // Anti-grief guard: if a player deliberately parks across lanes for >= 5.5s,
      // NPCs refuse to be permanently frozen and roll/swerve past so they can't trap others!
      if ((obs.stoppedSec ?? 0) >= 5.5) continue;
      const obsHalfW = (obs.width ?? 1.95) * 0.5;
      const obsHalfL = (obs.length ?? 4.6) * 0.5;
      const inOurPath =
        Math.abs(obs.x - npc.x) < dims.width * 0.5 + obsHalfW + 0.42 ||
        (npc.targetLane !== npc.lane && Math.abs(obs.x - targetLaneCenterX) < obsHalfW + 1.05);
      if (!inOurPath) continue;
      const gap = obs.z - npc.z - (dims.length * 0.5 + obsHalfL);
      if (gap > -1.8 && gap < aheadDist) {
        aheadDist = gap;
        aheadNpc = null;
        aheadSpeedKmh = Math.max(0, obs.speedKmh);
        aheadCenterZ = obs.z;
        aheadHalfL = obsHalfL;
        aheadIsPlayerObstacle = true;
        aheadIsJam = aheadSpeedKmh < 65;
      }
    }

    // Emergency immediate vacate if still in a lane whose physical separator is < 65m ahead!
    if (isLaneBlockedByRoadHazard(npc.targetLane, npc.z, 65, mapId, hazardOpts)) {
      const leftOpen =
        npc.lane - 1 >= safeMinLane && !isLaneBlockedByRoadHazard(npc.lane - 1, npc.z, 110, mapId, hazardOpts);
      const rightOpen =
        npc.lane + 1 <= safeMaxLane && !isLaneBlockedByRoadHazard(npc.lane + 1, npc.z, 110, mapId, hazardOpts);
      const escapeLane =
        leftOpen && rightOpen
          ? npc.x >= 0
            ? npc.lane + 1
            : npc.lane - 1
          : rightOpen
            ? npc.lane + 1
            : leftOpen
              ? npc.lane - 1
              : npc.targetLane;
      if (escapeLane !== npc.targetLane) {
        npc.targetLane = escapeLane;
        npc.signalDir = escapeLane > npc.lane ? 1 : -1;
        npc.signalTimer = 0;
      }
    }

    // Humanized per-driver micro-wander & throttle breathing (prevents robotic train-rail motion!)
    const wanderFreq = npc.wanderFreq ?? 0.52;
    npc.wanderPhase = (npc.wanderPhase ?? (npc.id * 1.7)) + clampedDt * wanderFreq;
    npc.speedWavePhase = (npc.speedWavePhase ?? (npc.id * 2.3)) + clampedDt * (0.28 + (npc.id % 5) * 0.06);
    const laneBias = npc.laneBiasX ?? 0;
    const headwayFactor = npc.headwayFactor ?? 1.0;
    const mergeAggression = npc.mergeAggression ?? 1.0;

    // Smart chain-reaction collision avoidance & progressive braking:
    // Every car in a lane behind a stopped player OR a stopped/braking NPC slows down smoothly to 0 km/h!
    const hasBlockerAhead = aheadNpc !== null || aheadIsPlayerObstacle;
    const closingMps = hasBlockerAhead
      ? Math.max(0, (npc.speedKmh - aheadSpeedKmh) * HIGHWAY_CONFIG.KMH_TO_MPS)
      : 0;
    const kinematicStopDist =
      aheadIsPlayerObstacle || aheadIsJam || aheadSpeedKmh < 45
        ? (closingMps * closingMps) / 26 + 5.5
        : 0;
    const safeGap = Math.max(
      ((aheadIsJam ? 14 : isStreetRacer ? 13 : 11) + npc.speedKmh * 0.14) * headwayFactor,
      kinematicStopDist
    );

    if (hasBlockerAhead && aheadDist < safeGap) {
      const emergencyReact = aheadIsPlayerObstacle || aheadIsJam || aheadSpeedKmh < 45 || aheadDist < 12;
      if ((npc.brakeReactionTimer ?? 0) <= 0 && !npc.isBraking && aheadDist > 8 && !emergencyReact) {
        // Brief human perception delay (0.12..0.32s) before brake lights snap on
        npc.brakeReactionTimer = 0.12 + ((npc.id * 17) % 10) * 0.020;
      }
      if ((npc.brakeReactionTimer ?? 0) > 0 && aheadDist > 6.5 && !emergencyReact) {
        npc.brakeReactionTimer = Math.max(0, (npc.brakeReactionTimer ?? 0) - clampedDt);
      } else {
        const minAllowedSpd = aheadIsPlayerObstacle || aheadSpeedKmh < 38 ? 0 : 38;
        let targetSpeed: number;
        if (aheadSpeedKmh < 26) {
          // Kinematic pull-up curve: approaches smoothly to ~2.4m behind stopped car instead of parking 18m back!
          const remainingStopDist = Math.max(0, aheadDist - 2.4);
          const safeApproachKmh =
            aheadDist <= 2.45 ? 0 : Math.min(npc.baseSpeedKmh, Math.sqrt(remainingStopDist * 9.5) * 3.6);
          targetSpeed = aheadDist <= 2.45 ? 0 : Math.max(aheadSpeedKmh * 0.85, safeApproachKmh);
        } else if (aheadDist < 5.0) {
          targetSpeed = Math.max(minAllowedSpd, Math.min(aheadSpeedKmh, aheadSpeedKmh * 0.55 - 4));
        } else {
          targetSpeed = Math.max(
            minAllowedSpd,
            aheadSpeedKmh - (aheadDist < 8 ? 10 : aheadIsPlayerObstacle || aheadIsJam ? 4 : 2.5)
          );
        }
        if (npc.speedKmh > targetSpeed + 0.5) {
          npc.isBraking = true;
          const urgency = Math.max(0.32, Math.min(1.0, 1 - aheadDist / Math.max(1, safeGap)));
          const baseDecel = emergencyReact
            ? 32 + urgency * Math.max(44, Math.min(82, closingMps * 2.3))
            : aheadDist < 9
              ? 62
              : 38 + (mergeAggression - 0.8) * 16;
          npc.speedKmh = Math.max(targetSpeed, npc.speedKmh - baseDecel * clampedDt);
        } else {
          if (aheadSpeedKmh < 26 && aheadDist > 3.2 && targetSpeed > npc.speedKmh) {
            npc.speedKmh = Math.min(targetSpeed, npc.speedKmh + 16 * clampedDt);
          } else {
            npc.speedKmh = Math.min(npc.speedKmh, targetSpeed);
          }
          npc.isBraking = aheadDist < 9 || aheadSpeedKmh < 26 || aheadIsPlayerObstacle;
        }
        if (aheadSpeedKmh <= 2 && aheadDist <= 3.0 && npc.speedKmh < 3.5) {
          npc.speedKmh = 0;
          npc.isBraking = true;
        }
      }
      // Hard bumper guard so braking cars NEVER creep/clip into the vehicle ahead!
      const minBumperGap = aheadIsPlayerObstacle ? 1.15 : 0.75;
      if (aheadDist < minBumperGap) {
        const minZ = aheadCenterZ - (dims.length * 0.5 + aheadHalfL) - minBumperGap;
        npc.z = Math.min(npc.z, minZ);
        npc.speedKmh = Math.min(npc.speedKmh, Math.max(0, aheadSpeedKmh));
        npc.isBraking = true;
      }

      const canEvasiveSwerve =
        (aheadIsPlayerObstacle || aheadSpeedKmh < 42) && aheadDist > 8 && closingMps > 5 && npc.speedKmh > 22;
      if (
        !mustMergeInward &&
        (!isHeavyVehicle(npc.type) || canEvasiveSwerve) &&
        npc.lane === npc.targetLane &&
        npc.signalDir === 0 &&
        (npc.laneChangeCooldown <= 0 || canEvasiveSwerve) &&
        npc.z > minAnchorZ + 18 &&
        (canEvasiveSwerve || rand() < (isStreetRacer ? 0.90 : profile.laneChangeChance * presetLaneChangeMult))
      ) {
        const candidates = [npc.lane - 1, npc.lane + 1].filter(
          (l) =>
            l >= safeMinLane &&
            l <= safeMaxLane &&
            !isLaneBlockedByRoadHazard(l, npc.z, 135, mapId, hazardOpts)
        );
        // Shuffle candidate order so drivers don't always robotically prefer left!
        if (candidates.length === 2 && rand() < 0.5) {
          const tmp = candidates[0];
          candidates[0] = candidates[1];
          candidates[1] = tmp;
        }
        for (const cand of candidates) {
          const candForwardBlocked =
            canEvasiveSwerve &&
            traffic.npcs.some(
              (other) =>
                other.id !== npc.id &&
                !other.isOncoming &&
                (other.lane === cand || other.targetLane === cand) &&
                other.z >= npc.z - 6 &&
                other.z <= npc.z + aheadDist + 16 &&
                other.speedKmh < Math.max(45, npc.speedKmh * 0.72)
            );
          if (
            !candForwardBlocked &&
            !hasUnpassableWallRisk(traffic.npcs, cand, npc.z, safeMinLane, safeMaxLane, npc.id, 17, mapId, hazardOpts) &&
            isLaneClearAtZ(traffic.npcs, cand, npc.z, isStreetRacer || canEvasiveSwerve ? 15 : 21, npc.id) &&
            isLaneClearOfObstacles(playerObstacles, cand, npc.z, 18)
          ) {
            npc.signalDir = cand > npc.lane ? 1 : -1;
            npc.signalTimer = canEvasiveSwerve
              ? 0.22
              : (isStreetRacer ? 0.48 : preset === 'aggressive' ? 0.62 : 0.88) + rand() * 0.35;
            npc.laneChangeCooldown = isStreetRacer
              ? 2.0 + rand() * 2.4
              : preset === 'aggressive'
                ? 3.4 + rand() * 3.8
                : 5.2 + rand() * 5.8;
            break;
          }
        }
      }
    } else if (!mustMergeInward) {
      npc.isBraking = false;
      npc.brakeReactionTimer = 0;
      // Natural human throttle breathing (±5.5 km/h) so cars subtly drift past each other!
      const speedWave = Math.sin(npc.speedWavePhase) * 5.5;
      let desiredSpd = Math.max(48, npc.baseSpeedKmh * (isSpeeder ? 1.0 : speedMult) + speedWave);
      if (isStreetRacer && Math.abs(npc.z - playerZ) < 65 && playerSpeedKmh > 175) {
        desiredSpd = Math.min(238, Math.max(desiredSpd, playerSpeedKmh * 0.96));
      }

      // DYNAMIC ANTI-WALL / ROLLING WEAVE-GAP PACING:
      // 1) Inside 2-lane split branches ([0, 1] or [3, 4]), NEVER allow two cars to crawl abreast!
      //    Stagger them automatically >=30m apart so BOTH split sides always have a clean S-weave gap.
      // 2) On 3-5 lane roads, prevent all lanes in a corridor from locking abreast at ±19m.
      const [corrMin, corrMax] = getCorridorBoundsAtZ(
        npc.targetLane,
        npc.z,
        safeMinLane,
        safeMaxLane,
        mapId,
        hazardOpts,
        85
      );
      const corrWidth = Math.max(1, corrMax - corrMin + 1);
      if (corrWidth === 2) {
        // Keep traffic moving crisply inside narrow 2-lane splits rather than crawling at 55 km/h
        desiredSpd = Math.max(desiredSpd, 76);
        const otherSplitLane = npc.lane === corrMin ? corrMax : corrMin;
        let closestOther: NpcVehicle | null = null;
        let closestAbsDz = Infinity;
        for (let j = 0; j < traffic.npcs.length; j++) {
          if (i === j) continue;
          const other = traffic.npcs[j];
          if (other.isOncoming || other.tunnelJackknife) continue;
          if (other.lane !== otherSplitLane && other.targetLane !== otherSplitLane) continue;
          const absDz = Math.abs(npc.z - other.z);
          if (absDz < 30 && absDz < closestAbsDz) {
            closestAbsDz = absDz;
            closestOther = other;
          }
        }
        if (closestOther) {
          const isTrailing =
            npc.z < closestOther.z - 0.1 || (Math.abs(npc.z - closestOther.z) <= 0.1 && npc.id > closestOther.id);
          if (isTrailing) {
            desiredSpd = Math.min(desiredSpd, Math.max(50, closestOther.speedKmh - 20));
            if (closestAbsDz < 23 && npc.speedKmh > desiredSpd + 3) {
              npc.isBraking = true;
            }
          } else if (aheadDist > 34) {
            desiredSpd = Math.min(165, Math.max(desiredSpd, closestOther.speedKmh + 16, 94));
          }
        }
      } else if (corrWidth >= 3) {
        let laneMask = 1 << npc.lane;
        let fastestNeighborSpd = 0;
        let trailingInCluster = true;
        for (let j = 0; j < traffic.npcs.length; j++) {
          if (i === j) continue;
          const other = traffic.npcs[j];
          if (other.isOncoming || other.tunnelJackknife) continue;
          if (Math.abs(npc.z - other.z) < 19.5) {
            if (other.lane >= corrMin && other.lane <= corrMax) {
              laneMask |= 1 << other.lane;
              if (other.lane !== npc.lane && npc.z > other.z + 2) {
                trailingInCluster = false;
              }
              if (other.speedKmh > fastestNeighborSpd) {
                fastestNeighborSpd = other.speedKmh;
              }
            }
          }
        }
        let occCount = 0;
        for (let l = corrMin; l <= corrMax; l++) {
          if (laneMask & (1 << l)) occCount++;
        }
        if (occCount >= corrWidth && trailingInCluster && fastestNeighborSpd > 0) {
          desiredSpd = Math.min(desiredSpd, Math.max(52, fastestNeighborSpd - 16));
          if (npc.speedKmh > desiredSpd + 5) {
            npc.isBraking = true;
          }
        }
      }

      if (npc.speedKmh < desiredSpd) {
        npc.speedKmh = Math.min(desiredSpd, npc.speedKmh + (isStreetRacer ? 28 : 16) * clampedDt);
      } else if (npc.speedKmh > desiredSpd) {
        npc.speedKmh = Math.max(desiredSpd, npc.speedKmh - (npc.isBraking ? 28 : 13) * clampedDt);
      }

      // Occasional natural highway lane shifts with blinkers so traffic feels alive & organic!
      if (
        !isHeavyVehicle(npc.type) &&
        npc.lane === npc.targetLane &&
        npc.signalDir === 0 &&
        npc.laneChangeCooldown <= 0 &&
        npc.z > minAnchorZ + 38 &&
        npc.z < maxAnchorZ + 220 &&
        rand() < profile.laneChangeChance * presetLaneChangeMult * 0.24 * clampedDt * 8
      ) {
        const dir: -1 | 1 = rand() < 0.5 ? -1 : 1;
        const cand = npc.lane + dir;
        if (
          cand >= safeMinLane &&
          cand <= safeMaxLane &&
          !isLaneBlockedByRoadHazard(cand, npc.z, 120, mapId, hazardOpts) &&
          !hasUnpassableWallRisk(traffic.npcs, cand, npc.z, safeMinLane, safeMaxLane, npc.id, 18, mapId, hazardOpts) &&
          isLaneClearAtZ(traffic.npcs, cand, npc.z, 22, npc.id) &&
          isLaneClearOfObstacles(playerObstacles, cand, npc.z, 20)
        ) {
          npc.signalDir = dir;
          npc.signalTimer = (preset === 'aggressive' ? 0.65 : 0.95) + rand() * 0.35;
          npc.laneChangeCooldown = preset === 'aggressive' ? 4.2 + rand() * 4.0 : 6.8 + rand() * 6.5;
        }
      }
    }

    if ((npc.yieldEvalCooldown ?? 0) > 0) {
      npc.yieldEvalCooldown = Math.max(0, (npc.yieldEvalCooldown ?? 0) - clampedDt);
    }

    // Authentic Shuto Wangan High-Beam Yield (strictly matches visual ~44m headlight cone!)
    // Not every driver obeys: street racers rarely move, speeders sometimes ignore, commuters usually yield.
    const beamSources =
      options?.highBeamSources && options.highBeamSources.length > 0
        ? options.highBeamSources
        : playerHighBeams
          ? [{ x: playerX, z: playerZ }]
          : [];
    const hitByHighBeam =
      beamSources.length > 0 &&
      beamSources.some(
        (src) => npc.z >= src.z + 4 && npc.z <= src.z + 44 && Math.abs(npc.x - src.x) < 1.95
      );

    // Police Siren Local Clearance Radius (~78m ahead, ~4.6m lateral, rapid pull-over response!)
    const sirenSources = options?.sirenSources ?? [];
    const hitBySiren =
      sirenSources.length > 0 &&
      sirenSources.some((src) => {
        const dz = npc.z - src.z;
        const dx = Math.abs(npc.x - src.x);
        return dz >= -6 && dz <= 78 && dx <= 4.6;
      });

    if (
      (hitByHighBeam || hitBySiren) &&
      (npc.yieldEvalCooldown ?? 0) <= 0 &&
      !mustMergeInward &&
      (hitBySiren ? !isImmovableHeavyVehicle(npc.type) : !isHeavyVehicle(npc.type)) &&
      npc.lane === npc.targetLane &&
      npc.signalDir === 0
    ) {
      const driverCompliance = hitBySiren
        ? npc.driverKind === 'street_racer'
          ? 0.78
          : npc.driverKind === 'speeder'
            ? 0.90
            : 0.96
        : npc.driverKind === 'street_racer'
          ? 0.18
          : npc.driverKind === 'speeder'
            ? 0.42
            : npc.driverKind === 'slowpoke'
              ? 0.76
              : 0.60;
      const willingness = npc.yieldWillingness ?? 0.5;
      if (willingness <= driverCompliance) {
        let yieldDirs: number[];
        if (hitBySiren) {
          const nearestSiren = sirenSources.reduce((best, s) =>
            Math.hypot(s.x - npc.x, s.z - npc.z) < Math.hypot(best.x - npc.x, best.z - npc.z) ? s : best
          );
          yieldDirs = npc.x >= nearestSiren.x ? [1, -1] : [-1, 1];
        } else {
          yieldDirs = npc.lane >= 2 ? [1, -1] : [-1, 1];
        }
        for (const dir of yieldDirs) {
          const dest = npc.lane + dir;
          if (
            dest >= safeMinLane &&
            dest <= safeMaxLane &&
            !isLaneBlockedByRoadHazard(dest, npc.z, 135, mapId, hazardOpts) &&
            !hasUnpassableWallRisk(traffic.npcs, dest, npc.z, safeMinLane, safeMaxLane, npc.id, 15) &&
            isLaneClearAtZ(traffic.npcs, dest, npc.z, hitBySiren ? 9 : 13, npc.id)
          ) {
            npc.signalDir = dir as -1 | 1;
            npc.signalTimer = hitBySiren ? 0.06 + rand() * 0.06 : 0.42 + rand() * 0.18;
            npc.laneChangeCooldown = hitBySiren ? 1.8 : 4.4;
            npc.yieldEvalCooldown = hitBySiren ? 1.8 : 4.2;
            if (hitByHighBeam && !npc.yieldNotified) {
              npc.yieldNotified = true;
              yieldedNpcs.push(npc);
            }
            break;
          }
        }
      } else {
        // Stubborn/oblivious driver ignores flashes/sirens for a bit instead of re-rolling every frame!
        npc.yieldEvalCooldown = 2.6 + rand() * 1.6;
        // Re-roll willingness slightly for future unrelated encounters
        npc.yieldWillingness = rand();
      }
    }

    // Advance turn-signal telegraph -> initiate organic lane merge once blinker has flashed!
    if (npc.signalDir !== 0 && npc.lane === npc.targetLane) {
      npc.signalTimer -= clampedDt;
      if (npc.signalTimer <= 0) {
        const nextLane = npc.lane + npc.signalDir;
        // Abort if destination lane is blocked by a road separator or another car closed in
        if (
          nextLane >= safeMinLane &&
          nextLane <= safeMaxLane &&
          !isLaneBlockedByRoadHazard(nextLane, npc.z, 120, mapId, hazardOpts) &&
          (mustMergeInward || !hasUnpassableWallRisk(traffic.npcs, nextLane, npc.z, safeMinLane, safeMaxLane, npc.id, 16)) &&
          isLaneClearAtZ(traffic.npcs, nextLane, npc.z, 13, npc.id) &&
          isLaneClearOfObstacles(playerObstacles, nextLane, npc.z, 15)
        ) {
          npc.targetLane = nextLane;
          // Slight realistic human lane-merge overshoot that settles back smoothly
          npc.overshootOffsetX = npc.signalDir * (0.12 + rand() * 0.16);
        } else if (!mustMergeInward) {
          npc.signalDir = 0;
        }
      }
    }

    // Organic lateral driving: smooth human S-curve merges + gentle lane drift & overshoot settle!
    const wanderX = Math.sin(npc.wanderPhase) * (isHeavyVehicle(npc.type) ? 0.06 : 0.12);
    const laneCenterX = laneToX(npc.targetLane);
    const isMerging = npc.lane !== npc.targetLane;
    const rawTargetX = laneCenterX + laneBias + wanderX + (npc.overshootOffsetX ?? 0);
    const dx = rawTargetX - npc.x;

    if (isMerging) {
      const distToCenter = Math.abs(laneCenterX - npc.x);
      if (distToCenter > 0.22) {
        npc.signalDir = laneCenterX > npc.x ? 1 : -1;
        const frac = Math.min(1, distToCenter / HIGHWAY_CONFIG.LANE_WIDTH);
        const easeSpeed =
          ((isStreetRacer ? 2.3 : 1.35) + Math.sin(frac * Math.PI) * (isStreetRacer ? 2.6 : 1.95)) *
          mergeAggression;
        const stepX = Math.sign(dx) * Math.min(Math.abs(dx), easeSpeed * clampedDt);
        npc.x += stepX;
        const targetYaw = -Math.sign(dx) * (0.048 + Math.sin(frac * Math.PI) * 0.068);
        npc.yaw += (targetYaw - npc.yaw) * (1 - Math.exp(-8.5 * clampedDt));
      } else {
        npc.lane = npc.targetLane;
        if (!mustMergeInward && npc.signalTimer <= 0) {
          npc.signalDir = 0;
        }
      }
    } else {
      // Smoothly decay any post-merge overshoot and follow subtle human lane wander
      if (npc.overshootOffsetX) {
        npc.overshootOffsetX *= Math.exp(-2.8 * clampedDt);
        if (Math.abs(npc.overshootOffsetX) < 0.005) npc.overshootOffsetX = 0;
      }
      const driftVel = Math.max(-1.4, Math.min(1.4, dx * 2.4));
      npc.x += driftVel * clampedDt;
      const microYaw = Math.max(-0.045, Math.min(0.045, -driftVel * 0.028));
      npc.yaw += (microYaw - npc.yaw) * (1 - Math.exp(-7.5 * clampedDt));
    }

    // Clamp cleanly inside dynamic guardrails AND outside physical road separators!
    const minX = curRoad.leftEdgeX + halfCarW;
    const maxX = curRoad.rightEdgeX - halfCarW;
    if (npc.x < minX) npc.x = minX;
    if (npc.x > maxX) npc.x = maxX;
    const sepClamp = clampCarOutsideRoadHazards(npc.x, npc.z, halfCarW, mapId, hazardOpts, 0);
    if (sepClamp.hitSeparator) {
      npc.x = sepClamp.x;
      const escapedLane = Math.max(
        safeMinLane,
        Math.min(safeMaxLane, Math.round((npc.x + 7.2) / HIGHWAY_CONFIG.LANE_WIDTH))
      );
      if (!isLaneBlockedByRoadHazard(escapedLane, npc.z, 90, mapId, hazardOpts)) {
        npc.lane = escapedLane;
        npc.targetLane = escapedLane;
      }
    }

    npc.z += npc.speedKmh * HIGHWAY_CONFIG.KMH_TO_MPS * clampedDt;
  }

  // Solid NPC-vs-NPC chain-reaction collisions (zero car-through-car or car-through-separator phasing!)
  stepNpcChainCollisions(traffic.npcs, mapId, hazardOpts);

  return { yieldedNpcs };
}

/**
 * Resolves solid physical collisions among NPC traffic vehicles — prevents crashing/flying NPCs
 * from phasing through neighboring vehicles or road separators and propagates chain-reaction crashes!
 */
export function stepNpcChainCollisions(
  npcs: NpcVehicle[],
  mapId: MapId = 'shuto_c1',
  hazardOpts?: RoadHazardOptions
): number {
  let chainCrashes = 0;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < npcs.length; i++) {
      const a = npcs[i];
      const aCrashing = (a.crashSpinTimer ?? 0) > 0.01 || Math.abs(a.crashVx ?? 0) > 0.6;
      const extA = getRotatedNpcExtents(NPC_DIMENSIONS[a.type], a.yaw);

      for (let j = i + 1; j < npcs.length; j++) {
        const b = npcs[j];
        const bCrashing = (b.crashSpinTimer ?? 0) > 0.01 || Math.abs(b.crashVx ?? 0) > 0.6;
        // Normal calm traffic is already kept separated by lane headway; focus solid chain checks when overlapping
        if (!aCrashing && !bCrashing && a.isOncoming !== b.isOncoming) continue;

        const extB = getRotatedNpcExtents(NPC_DIMENSIONS[b.type], b.yaw);
        const minW = extA.halfW + extB.halfW + 0.04;
        const minL = extA.halfL + extB.halfL + 0.06;

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const absDx = Math.abs(dx);
        const absDz = Math.abs(dz);
        if (absDx >= minW || absDz >= minL) continue;

        const heavyA = isImmovableHeavyVehicle(a.type);
        const heavyB = isImmovableHeavyVehicle(b.type);
        if (heavyA && heavyB) continue;

        const massA = getNpcMass(a.type);
        const massB = getNpcMass(b.type);
        const totalMass = massA + massB;
        const shareA = heavyA ? 0 : heavyB ? 1 : massB / totalMass;
        const shareB = heavyB ? 0 : heavyA ? 1 : massA / totalMass;

        const penX = minW - absDx;
        const penZ = minL - absDz;

        if (penX <= penZ * 1.15) {
          const dirX = dx >= 0 ? 1 : -1;
          const overlapX = penX + 0.04;
          if (!heavyA) a.x -= dirX * overlapX * shareA;
          if (!heavyB) b.x += dirX * overlapX * shareB;
        } else {
          const dirZ = dz >= 0 ? 1 : -1;
          const overlapZ = penZ + 0.06;
          if (!heavyA) a.z -= dirZ * overlapZ * shareA;
          if (!heavyB) b.z += dirZ * overlapZ * shareB;
        }

        // Clamp separated positions cleanly within guardrail walls AND outside physical road separators!
        for (const car of [a, b]) {
          if (isImmovableHeavyVehicle(car.type)) continue;
          const extC = getRotatedNpcExtents(NPC_DIMENSIONS[car.type], car.yaw);
          const road = getRoadBoundsAtZ(car.z, mapId, hazardOpts);
          const boundMin = car.isOncoming ? -18.0 + extC.halfW + 0.14 : road.leftEdgeX + extC.halfW + 0.14;
          const boundMax = car.isOncoming ? -10.8 - extC.halfW - 0.14 : road.rightEdgeX - extC.halfW - 0.14;
          if (car.x < boundMin) car.x = boundMin;
          if (car.x > boundMax) car.x = boundMax;
          if (!car.isOncoming) {
            const cSep = clampCarOutsideRoadHazards(
              car.x,
              car.z,
              extC.halfW + 0.12,
              mapId,
              hazardOpts,
              car.crashVx ?? 0
            );
            if (cSep.hitSeparator) {
              car.x = cSep.x;
              car.crashVx = cSep.vx;
            }
          }
        }

        // Momentum & secondary crash propagation if either vehicle carries significant crash energy
        if (pass === 0 && (aCrashing || bCrashing)) {
          const vxA = a.crashVx ?? 0;
          const vxB = b.crashVx ?? 0;
          const vzA = (a.isOncoming ? -a.speedKmh : a.speedKmh) * HIGHWAY_CONFIG.KMH_TO_MPS;
          const vzB = (b.isOncoming ? -b.speedKmh : b.speedKmh) * HIGHWAY_CONFIG.KMH_TO_MPS;
          const relSpeedMps = Math.hypot(vxA - vxB, vzA - vzB);
          const effectiveMass = (massA * massB) / totalMass;
          const impactForce = relSpeedMps * effectiveMass;

          if (impactForce >= 3.6) {
            const severity = Math.min(1.0, (impactForce - 3.0) / 16.0);
            const dirX = dx >= 0 ? 1 : -1;

            if (aCrashing && !bCrashing) {
              if (!heavyB) {
                const kickB = Math.min(5.8, Math.max(1.2, relSpeedMps * 0.42) * shareB * 1.15);
                b.crashVx = (b.crashVx ?? 0) + dirX * kickB;
                b.crashYawVel = (b.crashYawVel ?? 0) - dirX * Math.min(3.4, (0.75 + severity * 2.5) * shareB * 1.2);
                b.crashSpinTimer = Math.max(b.crashSpinTimer ?? 0, Math.min(1.15, 0.35 + severity * 0.75));
                if (severity >= 0.4) {
                  b.crashHazardTimer = Math.max(b.crashHazardTimer ?? 0, 3.2);
                }
              }
              if (!heavyA) {
                a.crashVx = vxA * Math.max(0.22, 1 - shareA * 0.85);
                a.speedKmh = Math.max(25, a.speedKmh * (1 - 0.35 * shareA));
              }
              chainCrashes++;
            } else if (bCrashing && !aCrashing) {
              if (!heavyA) {
                const kickA = Math.min(5.8, Math.max(1.2, relSpeedMps * 0.42) * shareA * 1.15);
                a.crashVx = (a.crashVx ?? 0) - dirX * kickA;
                a.crashYawVel = (a.crashYawVel ?? 0) + dirX * Math.min(3.4, (0.75 + severity * 2.5) * shareA * 1.2);
                a.crashSpinTimer = Math.max(a.crashSpinTimer ?? 0, Math.min(1.15, 0.35 + severity * 0.75));
                if (severity >= 0.4) {
                  a.crashHazardTimer = Math.max(a.crashHazardTimer ?? 0, 3.2);
                }
              }
              if (!heavyB) {
                b.crashVx = vxB * Math.max(0.22, 1 - shareB * 0.85);
                b.speedKmh = Math.max(25, b.speedKmh * (1 - 0.35 * shareB));
              }
              chainCrashes++;
            } else if (!heavyA && !heavyB) {
              const avgVx = (vxA * massA + vxB * massB) / totalMass;
              a.crashVx = avgVx - dirX * Math.min(3.6, 1.8 * shareA);
              b.crashVx = avgVx + dirX * Math.min(3.6, 1.8 * shareB);
            }
          }
        }
      }
    }
  }

  return chainCrashes;
}

/**
 * Smoothly reconciles client-side NPC vehicles with authoritative server-synced traffic packets!
 * Extrapolates server packets by `packetAgeSec` so 20Hz server ticks NEVER pull cars backward or
 * cause teleport/rubberband glitches on 60Hz+ displays!
 */
export function reconcileSyncedTraffic(
  traffic: TrafficManagerState,
  packets: SyncedNpcPacket[],
  dt: number,
  packetAgeSec: number = 0,
  mapId: MapId = 'shuto_c1'
): void {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const clampedAge = Math.min(2.5, Math.max(0, packetAgeSec));
  const snapThresholdZ = clampedAge > 0.25 ? 95 : 55;
  const existingMap = new Map<number, NpcVehicle>();
  for (let i = 0; i < traffic.npcs.length; i++) {
    existingMap.set(traffic.npcs[i].id, traffic.npcs[i]);
  }

  const nextNpcs: NpcVehicle[] = [];
  const blendPos = 1 - Math.exp(-8.5 * clampedDt);
  const blendRot = 1 - Math.exp(-10.0 * clampedDt);
  const maxCorrZ = 22 * clampedDt; // smooth bounded catch-up so cars never snap/teleport!
  const maxCorrX = 7.5 * clampedDt;

  for (let i = 0; i < packets.length; i++) {
    const p = packets[i];
    const prev = existingMap.get(p.id);
    const dirSign = p.isOncoming ? -1 : 1;
    // Extrapolate server position along travel direction by packet age so identical packets between 20Hz ticks glide smoothly!
    const extrapolatedZ = p.z + dirSign * p.speedKmh * HIGHWAY_CONFIG.KMH_TO_MPS * clampedAge;

    if (prev && prev.type === p.type) {
      const serverCrashing = (p.crashSpinTimer ?? 0) > 0.01;
      const localHoldingCrash = (prev.localCrashTimer ?? 0) > 0.01;
      if (localHoldingCrash) {
        prev.localCrashTimer = Math.max(0, (prev.localCrashTimer ?? 0) - clampedDt);
      }

      if (localHoldingCrash || serverCrashing || (prev.crashSpinTimer ?? 0) > 0.01) {
        // When server hasn't caught up to our brand-new local hit yet, keep local spin-out authority;
        // once server confirms crashSpinTimer, blend gently toward server's spin trajectory!
        if (serverCrashing && !localHoldingCrash) {
          prev.crashVx = p.crashVx ?? prev.crashVx ?? 0;
          prev.crashYawVel = p.crashYawVel ?? prev.crashYawVel ?? 0;
          prev.crashSpinTimer = p.crashSpinTimer ?? 0;
          prev.crashHazardTimer = Math.max(prev.crashHazardTimer ?? 0, p.crashHazardTimer ?? 3.0);
        } else if ((prev.crashSpinTimer ?? 0) > 0) {
          prev.crashSpinTimer = Math.max(0, (prev.crashSpinTimer ?? 0) - clampedDt);
        }

        const dims = NPC_DIMENSIONS[prev.type];
        const curRoad = getRoadBoundsAtZ(prev.z, mapId);
        const cVx = prev.crashVx ?? 0;
        const cYawVel = prev.crashYawVel ?? 0;

        prev.x += cVx * clampedDt;
        prev.yaw += cYawVel * clampedDt;
        prev.crashVx = cVx * Math.exp(-2.6 * clampedDt);
        prev.crashYawVel = cYawVel * Math.exp(-2.9 * clampedDt);
        prev.speedKmh = Math.max(22, prev.speedKmh - 38 * clampedDt);

        const rotExt = getRotatedNpcExtents(dims, prev.yaw);
        const effHalfW = rotExt.halfW + 0.14;
        const boundMinX = p.isOncoming ? -18.0 + effHalfW : curRoad.leftEdgeX + effHalfW;
        const boundMaxX = p.isOncoming ? -10.8 - effHalfW : curRoad.rightEdgeX - effHalfW;
        if (prev.x < boundMinX) {
          prev.x = boundMinX;
          prev.crashVx = Math.abs(prev.crashVx ?? 0) * 0.48 + 1.2;
          prev.crashYawVel = -(prev.crashYawVel ?? 0) * 0.42 + 1.1;
        } else if (prev.x > boundMaxX) {
          prev.x = boundMaxX;
          prev.crashVx = -Math.abs(prev.crashVx ?? 0) * 0.48 - 1.2;
          prev.crashYawVel = -(prev.crashYawVel ?? 0) * 0.42 - 1.1;
        }

        prev.z += dirSign * prev.speedKmh * HIGHWAY_CONFIG.KMH_TO_MPS * clampedDt;
        // Gently reconcile drift toward server trajectory once server confirms crash
        if (serverCrashing && !localHoldingCrash) {
          prev.x += (p.x - prev.x) * (1 - Math.exp(-4.5 * clampedDt));
          prev.yaw += (p.yaw - prev.yaw) * (1 - Math.exp(-5.0 * clampedDt));
        }

        prev.isBraking = true;
        prev.signalDir = 0;
        if ((p.crashHazardTimer ?? 0) > 0) {
          prev.crashHazardTimer = Math.max(prev.crashHazardTimer ?? 0, p.crashHazardTimer ?? 0);
        }
      } else {
        prev.speedKmh += (p.speedKmh - prev.speedKmh) * blendRot;
        const predZ = prev.z + dirSign * prev.speedKmh * HIGHWAY_CONFIG.KMH_TO_MPS * clampedDt;
        const zErr = extrapolatedZ - predZ;

        if (Math.abs(zErr) > snapThresholdZ) {
          prev.z = extrapolatedZ;
          prev.x = p.x;
          prev.yaw = p.yaw;
        } else {
          // If local prediction is slightly ahead (zErr negative in travel dir), ease speed smoothly
          // instead of hard-clamping deltaZ to 0 (prevents stop-start micro-rubberbanding!)
          const alignedErr = dirSign * zErr;
          if (alignedErr < 0 && alignedErr > -14) {
            const paceScale = Math.max(0.65, 1 + alignedErr / 24);
            prev.z += dirSign * prev.speedKmh * HIGHWAY_CONFIG.KMH_TO_MPS * clampedDt * paceScale;
          } else {
            const corrZ = Math.max(-maxCorrZ, Math.min(maxCorrZ, zErr * blendPos));
            prev.z = p.isOncoming ? Math.min(prev.z, predZ + corrZ) : Math.max(prev.z, predZ + corrZ);
          }
          const xErr = p.x - prev.x;
          prev.x += Math.max(-maxCorrX, Math.min(maxCorrX, xErr * blendPos));
          prev.yaw += (p.yaw - prev.yaw) * blendRot;
        }

        prev.lane = p.lane;
        prev.targetLane = p.targetLane;
        prev.isBraking = p.isBraking;
        prev.signalDir = p.signalDir;
        prev.isOncoming = Boolean(p.isOncoming);
        prev.crashSpinTimer = 0;
        if ((p.crashHazardTimer ?? 0) > 0) {
          prev.crashHazardTimer = Math.max(prev.crashHazardTimer ?? 0, p.crashHazardTimer ?? 0);
        } else if ((prev.crashHazardTimer ?? 0) > 0) {
          prev.crashHazardTimer = Math.max(0, (prev.crashHazardTimer ?? 0) - clampedDt);
        }
      }
      nextNpcs.push(prev);
    } else {
      const spec = generateProceduralVehicleSpec(p.type, createSeededRand(p.specSeed));
      nextNpcs.push({
        id: p.id,
        type: p.type,
        spec,
        lane: p.lane,
        targetLane: p.targetLane,
        x: p.x,
        z: extrapolatedZ,
        speedKmh: p.speedKmh,
        baseSpeedKmh: p.speedKmh,
        driverKind: p.driverKind ?? 'normal',
        colorHex: spec.bodyHex,
        accentHex: spec.accentHex,
        isBraking: p.isBraking,
        signalDir: p.signalDir,
        signalTimer: 0,
        laneChangeCooldown: 0,
        nearMissAwarded: false,
        laneCutAwarded: false,
        yaw: p.yaw,
        isOncoming: Boolean(p.isOncoming),
        crashVx: p.crashVx ?? 0,
        crashYawVel: p.crashYawVel ?? 0,
        crashSpinTimer: p.crashSpinTimer ?? 0,
        crashHazardTimer: p.crashHazardTimer ?? ((p.crashSpinTimer ?? 0) > 0 ? 3.5 : 0),
        localCrashTimer: 0,
      });
    }
  }

  // Mutate in place so minimap & UI consumers holding traffic.npcs ALWAYS read live vehicles!
  traffic.npcs.length = 0;
  for (let i = 0; i < nextNpcs.length; i++) {
    traffic.npcs.push(nextNpcs[i]);
  }
  stepNpcChainCollisions(traffic.npcs, mapId);
}


