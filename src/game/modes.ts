import { MAP_ZONE_SEQUENCES } from './roadLayout';
import { GameMode, HIGHWAY_CONFIG, MAP_PRESETS, MapId, laneToX, xToLane } from './types';

// ============================================================
// 1. HEARTS MODIFIER (NORMAL RUNS ONLY)
// ============================================================

export const HEART_DAMAGE_COOLDOWN_SEC = 1.25;
export const DEFAULT_MAX_HEARTS = 3;

export function isHeartsEligibleMode(gameMode: GameMode): boolean {
  return (
    gameMode === 'endless' ||
    gameMode === 'competitive' ||
    gameMode === 'sprint' ||
    gameMode === 'cruise' ||
    gameMode === 'crew_mode'
  );
}

export function clampMaxHearts(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_MAX_HEARTS;
  return Math.max(1, Math.min(10, Math.round(value)));
}

export function applyHeartDamage(
  heartsRemaining: number,
  damageCooldownSec: number
): {
  heartsRemaining: number;
  lostHeart: boolean;
  wrecked: boolean;
  nextCooldownSec: number;
} {
  if (damageCooldownSec > 0 || heartsRemaining <= 0) {
    return {
      heartsRemaining: Math.max(0, heartsRemaining),
      lostHeart: false,
      wrecked: heartsRemaining <= 0,
      nextCooldownSec: Math.max(0, damageCooldownSec),
    };
  }
  const nextHearts = Math.max(0, heartsRemaining - 1);
  return {
    heartsRemaining: nextHearts,
    lostHeart: true,
    wrecked: nextHearts <= 0,
    nextCooldownSec: HEART_DAMAGE_COOLDOWN_SEC,
  };
}

// ============================================================
// 2. CROWN TAG MODE
// ============================================================

export const CROWN_TAG_COOLDOWN_SEC = 2.5;
export const CROWN_STEAL_DX = 3.05;
export const CROWN_STEAL_DZ = 6.4;
export const CROWN_STEAL_BONUS_PTS = 650;

export function computeCrownHoldPointsPerSec(speedKmh: number): number {
  if (speedKmh >= 245) return 225;
  if (speedKmh >= 190) return 165;
  if (speedKmh >= 130) return 110;
  return 45;
}

export interface CrownContender {
  id: string;
  name: string;
  x: number;
  z: number;
  passiveMode?: boolean;
  inLobby?: boolean;
}

export function evaluateCrownSteal(
  holder: CrownContender,
  contenders: CrownContender[],
  tagCooldownSec: number
): { stolenById: string; stolenByName: string } | null {
  if (tagCooldownSec > 0) return null;
  let closestDist = Infinity;
  let thief: CrownContender | null = null;
  for (let i = 0; i < contenders.length; i++) {
    const c = contenders[i];
    if (c.id === holder.id || c.passiveMode || c.inLobby) continue;
    const dx = Math.abs(c.x - holder.x);
    const dz = Math.abs(c.z - holder.z);
    if (dx <= CROWN_STEAL_DX && dz <= CROWN_STEAL_DZ) {
      const dist = Math.hypot(dx * 1.4, dz);
      if (dist < closestDist) {
        closestDist = dist;
        thief = c;
      }
    }
  }
  if (!thief) return null;
  return { stolenById: thief.id, stolenByName: thief.name };
}

// ============================================================
// 3. INTERACTIVE JCT FORK DISTRICT BRANCHING
// ============================================================

export const DISTRICT_MAP_POOL: readonly MapId[] = [
  'shuto_c1',
  'wangan_bayshore',
  'rainbow_flyover',
  'yokohane_tunnels',
];

export interface JctForkBranchPair {
  leftMap: MapId;
  rightMap: MapId;
  leftLabel: string;
  rightLabel: string;
}

/**
 * Returns two distinct Tokyo expressway districts for the left and right branches of a JCT fork.
 * Choosing left (x < 0) or right (x >= 0) routes the driver into that district mid-run!
 */
export function getJctForkBranches(currentMapId: MapId, forkCycleIndex: number = 0): JctForkBranchPair {
  const candidates = DISTRICT_MAP_POOL.filter((m) => m !== currentMapId);
  const pool = candidates.length >= 2 ? candidates : DISTRICT_MAP_POOL;
  const idx = Math.abs(Math.floor(forkCycleIndex)) % pool.length;
  const leftMap = pool[idx];
  const rightMap = pool[(idx + 1) % pool.length];
  return {
    leftMap,
    rightMap,
    leftLabel: MAP_PRESETS[leftMap].shortLabel,
    rightLabel: MAP_PRESETS[rightMap].shortLabel,
  };
}

export function resolveJctForkBranch(playerX: number, branches: JctForkBranchPair): MapId {
  return playerX < 0 ? branches.leftMap : branches.rightMap;
}

// ============================================================
// 4. BREAKAWAY ETC TOLL GATES
// ============================================================

export const TOLL_BARRIER_HEAT_GAIN = 16;
export const TOLL_BARRIER_SPEED_DROP_KMH = 11;
export const TOLL_OPEN_PASS_PTS = 250;
export const TOLL_SMASH_STYLE_PTS = 400;

export interface TollGateBarrierLine {
  gateId: number;
  gateZ: number;
  closedLanes: number[];
  openLanes: number[];
}

/**
 * Computes deterministic breakaway ETC toll barrier arm layout inside any `toll_plaza` zone.
 * Always keeps at least 2 lanes OPEN (green ETC) and 2-3 lanes CLOSED (red/white breakaway arms).
 */
export function getTollGateBarriersAtZ(zMeters: number, mapId: MapId = 'shuto_c1'): TollGateBarrierLine | null {
  const seq = MAP_ZONE_SEQUENCES[mapId] ?? MAP_ZONE_SEQUENCES.shuto_c1;
  const totalLen = seq.reduce((sum, z) => sum + z.lengthMeters, 0);
  if (totalLen <= 0) return null;
  const safeZ = Math.max(0, zMeters);
  const loopIdx = Math.floor(safeZ / totalLen);
  const loopZ = safeZ - loopIdx * totalLen;

  let acc = 0;
  let zoneIdx = 0;
  for (let i = 0; i < seq.length; i++) {
    const end = acc + seq[i].lengthMeters;
    if (loopZ < end) {
      zoneIdx = i;
      break;
    }
    acc = end;
  }

  const curZone = seq[zoneIdx];
  if (curZone.feature !== 'toll_plaza') return null;

  const zoneStartZ = loopIdx * totalLen + acc;
  const gateZ = zoneStartZ + Math.round(curZone.lengthMeters * 0.5);
  const gateId = loopIdx * 16 + zoneIdx;

  // Rotating 5-lane ETC pattern: always 2-3 CLOSED breakaway arms and 2-3 OPEN green ETC lanes
  const patterns: number[][] = [
    [0, 2, 4],
    [1, 3],
    [0, 3, 4],
    [1, 2, 4],
  ];
  const closedLanes = patterns[Math.abs(gateId) % patterns.length].filter(
    (l) => l >= curZone.minLane && l <= curZone.maxLane
  );
  const openLanes: number[] = [];
  for (let l = curZone.minLane; l <= curZone.maxLane; l++) {
    if (!closedLanes.includes(l)) openLanes.push(l);
  }

  return {
    gateId,
    gateZ,
    closedLanes,
    openLanes,
  };
}

export interface TollBarrierCheckResult {
  smashed: boolean;
  passedOpen: boolean;
  gateKey: string;
  lane: number;
  gateZ: number;
}

/**
 * Swept-Z check for crossing an ETC toll plaza gate line.
 * Triggers smash when plowing through a closed breakaway arm, or clean ETC pass through an open green lane!
 */
export function checkTollBarrierCross(
  prevZ: number,
  nextZ: number,
  x: number,
  mapId: MapId,
  crossedGateKeys: Set<string>
): TollBarrierCheckResult | null {
  if (nextZ <= prevZ) return null;
  // Probe mid & end Z to catch any toll plaza line crossed during this frame
  const gate = getTollGateBarriersAtZ(nextZ, mapId) ?? getTollGateBarriersAtZ(prevZ, mapId);
  if (!gate) return null;
  if (!(prevZ < gate.gateZ && nextZ >= gate.gateZ)) return null;

  const lane = xToLane(x);
  // Check player is inside highway bounds (not on oncoming side)
  if (x < -HIGHWAY_CONFIG.ROAD_HALF_WIDTH || x > HIGHWAY_CONFIG.ROAD_HALF_WIDTH) return null;

  const gateKey = `${mapId}:${gate.gateId}:${lane}`;
  if (crossedGateKeys.has(gateKey)) return null;

  const laneCenter = laneToX(lane);
  const inLane = Math.abs(x - laneCenter) <= HIGHWAY_CONFIG.LANE_WIDTH * 0.55;
  if (!inLane) return null;

  crossedGateKeys.add(gateKey);
  const isClosed = gate.closedLanes.includes(lane);
  return {
    smashed: isClosed,
    passedOpen: !isClosed,
    gateKey,
    lane,
    gateZ: gate.gateZ,
  };
}
