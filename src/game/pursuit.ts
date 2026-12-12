import { getSafeLaneRangeAtZ } from './roadLayout';
import {
  AiCopHeatMode,
  MapId,
  NPC_DIMENSIONS,
  NpcVehicle,
  PlayerCarModel,
  laneToX,
  xToLane,
} from './types';

export const COP_BOT_MODELS: readonly PlayerCarModel[] = ['jdm_sport_99', 'thunderbolt_96'];

export const REAR_COP_FORMATION: Array<[number, number]> = [
  [1, -24],
  [3, -38],
  [0, -54],
  [4, -68],
  [2, -82],
  [1, -96],
];

export const PVP_COP_HEADSTART_SEC = 5;

// Cop Tactical Active Abilities (shared across PvP Player Cops & AI Cops)
export const COP_EMP_COOLDOWN_SEC = 14;
export const COP_EMP_RADIUS_M = 28;
export const COP_EMP_DISABLE_SEC = 4.5;

export const COP_PIT_RAM_COOLDOWN_SEC = 11;
export const COP_PIT_RAM_DURATION_SEC = 2.0;
export const COP_PIT_RAM_SPEED_BONUS_KMH = 44;

export interface EscalatingHeatProfile {
  heatLevel: 1 | 2 | 3 | 4 | 5;
  progress: number; // 0..1 toward next star (1 at heat 5)
  targetCopCount: number;
  speedBonusKmh: number;
  hasRoadblocks: boolean;
  hasHeli: boolean;
  hasInterceptors: boolean;
  aiCanUseEmp: boolean;
  aiCanUsePitRam: boolean;
  aiAbilityIntervalSec: number;
  label: string;
}

/**
 * Computes current AI Police Heat tier & escalation perks.
 * - 'static': stays at steady patrol count with no roadblocks or heli spotlight, while AI Cops can still deploy EMP / Pit Ram.
 * - 'escalating': ramps 1★ -> 5★ over time:
 *   1-2★: Cruiser patrols chasing from behind
 *   3★: Rolling roadblocks / flare chokepoints with 1-2 lane escape gaps ahead
 *   4-5★: Twin high-speed Interceptor boss units + EMP + sweeping Helicopter spotlight cone
 */
export function computeEscalatingHeatLevel(
  elapsedSec: number,
  mode: AiCopHeatMode,
  baseCopCount = 2
): EscalatingHeatProfile {
  const safeBase = Math.max(1, Math.min(6, Math.round(baseCopCount)));
  if (mode === 'static') {
    return {
      heatLevel: 1,
      progress: 0,
      targetCopCount: safeBase,
      speedBonusKmh: 0,
      hasRoadblocks: false,
      hasHeli: false,
      hasInterceptors: false,
      aiCanUseEmp: true,
      aiCanUsePitRam: true,
      aiAbilityIntervalSec: 17,
      label: 'STATIC PATROL',
    };
  }

  const t = Math.max(0, elapsedSec);
  if (t < 30) {
    return {
      heatLevel: 1,
      progress: t / 30,
      targetCopCount: Math.max(1, Math.min(2, safeBase)),
      speedBonusKmh: 0,
      hasRoadblocks: false,
      hasHeli: false,
      hasInterceptors: false,
      aiCanUseEmp: false,
      aiCanUsePitRam: false,
      aiAbilityIntervalSec: 20,
      label: 'HEAT 1★ // CRUISER PATROL',
    };
  }
  if (t < 68) {
    return {
      heatLevel: 2,
      progress: (t - 30) / 38,
      targetCopCount: Math.max(2, Math.min(3, safeBase)),
      speedBonusKmh: 10,
      hasRoadblocks: false,
      hasHeli: false,
      hasInterceptors: false,
      aiCanUseEmp: false,
      aiCanUsePitRam: true,
      aiAbilityIntervalSec: 16,
      label: 'HEAT 2★ // PURSUIT UNITS',
    };
  }
  if (t < 112) {
    return {
      heatLevel: 3,
      progress: (t - 68) / 44,
      targetCopCount: Math.max(3, safeBase),
      speedBonusKmh: 18,
      hasRoadblocks: true,
      hasHeli: false,
      hasInterceptors: false,
      aiCanUseEmp: true,
      aiCanUsePitRam: true,
      aiAbilityIntervalSec: 14,
      label: 'HEAT 3★ // ROADBLOCKS',
    };
  }
  if (t < 156) {
    return {
      heatLevel: 4,
      progress: (t - 112) / 44,
      targetCopCount: Math.max(3, safeBase),
      speedBonusKmh: 26,
      hasRoadblocks: true,
      hasHeli: true,
      hasInterceptors: true,
      aiCanUseEmp: true,
      aiCanUsePitRam: true,
      aiAbilityIntervalSec: 12,
      label: 'HEAT 4★ // INTERCEPTORS + HELI',
    };
  }
  return {
    heatLevel: 5,
    progress: 1,
    targetCopCount: Math.max(4, Math.min(6, safeBase + 1)),
    speedBonusKmh: 34,
    hasRoadblocks: true,
    hasHeli: true,
    hasInterceptors: true,
    aiCanUseEmp: true,
    aiCanUsePitRam: true,
    aiAbilityIntervalSec: 10,
    label: 'HEAT 5★ // FULL LOCKDOWN',
  };
}

/**
 * Computes lateral X coordinate of the sweeping Heat 4-5★ Police Helicopter spotlight cone.
 */
export function computeHelicopterSweepX(
  elapsedSec: number,
  leftEdgeX = -8.5,
  rightEdgeX = 8.5
): number {
  const center = (leftEdgeX + rightEdgeX) * 0.5;
  const halfSpan = Math.max(2.5, (rightEdgeX - leftEdgeX) * 0.44);
  return center + Math.sin(elapsedSec * 0.85) * halfSpan;
}

/**
 * Generates a 3★+ Police Roadblock line across the expressway with a guaranteed 2-lane escape gap!
 */
export function buildRoadblockNpcs(params: {
  spawnZ: number;
  mapId: MapId;
  nextId: () => number;
  seed?: number;
}): NpcVehicle[] {
  const { spawnZ, mapId, nextId } = params;
  const [minLane, maxLane] = getSafeLaneRangeAtZ(spawnZ, 30, mapId);
  const laneCount = maxLane - minLane + 1;
  if (laneCount < 3) return [];

  // Choose 1-2 adjacent open escape lanes so the player always has a clean high-speed line!
  const gapWidth = laneCount >= 4 ? 2 : 1;
  const seedVal = Math.abs(Math.floor(params.seed ?? spawnZ * 0.13));
  const maxGapStart = maxLane - gapWidth + 1;
  const gapStart = minLane + (seedVal % Math.max(1, maxGapStart - minLane + 1));
  const blockedLanes: number[] = [];
  for (let l = minLane; l <= maxLane; l++) {
    if (l >= gapStart && l < gapStart + gapWidth) continue;
    blockedLanes.push(l);
  }

  const out: NpcVehicle[] = [];
  for (let idx = 0; idx < blockedLanes.length; idx++) {
    const lane = blockedLanes[idx];
    const x = laneToX(lane);
    const angleDir = lane < gapStart ? 1 : -1;
    out.push({
      id: nextId(),
      type: 'sedan',
      spec: {
        seed: seedVal + idx * 31,
        type: 'sedan',
        bodyHex: '#f8fafc',
        accentHex: '#0f172a',
        roofHex: '#0f172a',
        livery: 'police',
        spoiler: 'none',
        roofAccessory: 'police_bar',
        taillightStyle: 'bar',
        wheelStyle: 'steelie',
        plateCode: `MPD-${String((seedVal + idx) % 99).padStart(2, '0')}`,
        cargoVariant: 0,
        lengthScale: 1,
        widthScale: 1,
        heightScale: 1,
      },
      driverKind: 'normal',
      lane,
      targetLane: lane,
      x,
      z: spawnZ + (idx % 2 === 0 ? 0 : 1.4),
      speedKmh: 0,
      baseSpeedKmh: 0,
      colorHex: '#f8fafc',
      accentHex: '#0f172a',
      isBraking: true,
      signalDir: 0,
      signalTimer: 0,
      laneChangeCooldown: 99,
      nearMissAwarded: false,
      laneCutAwarded: false,
      yaw: angleDir * 0.42,
      speedWavePhase: 0,
      crashVx: 0,
      crashYawVel: 0,
      crashSpinTimer: 0,
      crashHazardTimer: 120,
      isRoadblock: true,
    });
  }
  return out;
}

/**
 * Velocity-scaled HP damage when a Cop unit physically rams or shunts a Robber.
 * Pit Ram Burst adds heavy impact damage and knockback!
 */
export function computeCopRamHpDamage(
  relSpeedKmh: number,
  lateralPush: number,
  pitRamActive = false
): number {
  const spdTerm = Math.min(1, Math.abs(relSpeedKmh) / 72);
  const latTerm = Math.min(1, Math.abs(lateralPush) / 14);
  const base = Math.round(10 + spdTerm * 14 + latTerm * 12);
  return pitRamActive ? Math.min(48, Math.round(base * 1.45 + 8)) : base;
}

export interface RobberHpStepResult {
  hp: number;
  isBeingBusted: boolean;
  evaded: boolean;
  busted: boolean;
  bustProgress: number;
}

/**
 * Steps Robber escape integrity HP (100 -> 0) based on closest Cop proximity, speed, & helicopter spotlight lock.
 * - Within 15.5m: steady pursuit/box-in drain (stronger when pinned slow or side-by-side < 6.5m).
 * - Inside Heat 4-5★ Helicopter spotlight cone: extra heat pressure & blocks recovery.
 * - Beyond 34m (and out of spotlight): steady out-of-sight composure recovery.
 * - Beyond 48m after an active chase: triggers Evasion bonus + partial HP boost.
 */
export function stepRobberPursuitHp(params: {
  hp: number;
  wasPursued: boolean;
  closestCopDist: number;
  robberSpeedKmh: number;
  dt: number;
  inHeliSpotlight?: boolean;
}): RobberHpStepResult {
  const dt = Math.max(0, Math.min(0.2, params.dt));
  let nextHp = Math.max(0, Math.min(100, params.hp));
  let isBeingBusted = false;
  let evaded = false;
  const inSpotlight = Boolean(params.inHeliSpotlight);

  if (params.closestCopDist < 15.5) {
    isBeingBusted = true;
    const baseDrain =
      params.closestCopDist < 6.5 ? 14.0 : params.closestCopDist < 11.0 ? 9.5 : 6.0;
    const slowPenalty =
      params.robberSpeedKmh < 125
        ? 6.5 * Math.min(1, (125 - params.robberSpeedKmh) / 75)
        : 0;
    const heliPenalty = inSpotlight ? 3.5 : 0;
    nextHp = Math.max(0, nextHp - (baseDrain + slowPenalty + heliPenalty) * dt);
  } else if (inSpotlight) {
    // Helicopter spotlight forces lane switches — gentle drain while locked in beam
    isBeingBusted = true;
    nextHp = Math.max(0, nextHp - 4.2 * dt);
  } else if (params.closestCopDist > 48 && params.wasPursued) {
    evaded = true;
    nextHp = Math.min(100, nextHp + 12);
  } else if (params.closestCopDist > 34 && nextHp < 100) {
    nextHp = Math.min(100, nextHp + 4.2 * dt);
  }

  const busted = nextHp <= 0.01;
  if (busted) nextHp = 0;

  return {
    hp: nextHp,
    isBeingBusted,
    evaded,
    busted,
    bustProgress: Math.round(Math.max(0, Math.min(100, 100 - nextHp))),
  };
}

export interface AiCopPursuitCommand {
  desiredSpeedKmh: number;
  targetLane: number;
  blockedAhead: boolean;
  shouldRepositionBehind: boolean;
  nextRearZ: number;
}

/**
 * Balanced AI Cop pursuit brain:
 * - Always chases from behind / flank (never races ahead into the sunset).
 * - Weaves cleanly around highway traffic toward the target Robber's lane.
 * - Uses fair catch-up speed scaling + optional heat/Pit Ram burst bonus.
 */
export function computeAiCopPursuitCommand(params: {
  cop: { x: number; z: number; speedKmh: number; targetLane?: number };
  target: { x: number; z: number; speedKmh: number };
  copIndex: number;
  totalCops: number;
  diff: { minSpeed: number; maxSpeed: number; weaveSkill: number; chaseBonus: number };
  npcs: NpcVehicle[];
  mapId: MapId;
  heatSpeedBonusKmh?: number;
  pitRamActive?: boolean;
}): AiCopPursuitCommand {
  const { cop, target, copIndex, totalCops, diff, npcs, mapId } = params;
  const heatBonus = params.heatSpeedBonusKmh ?? 0;
  const ramBonus = params.pitRamActive ? COP_PIT_RAM_SPEED_BONUS_KMH * 0.72 : 0;
  const dz = target.z - cop.z;

  // Keep cops anchored behind/around the action — never stranded >240m behind or >140m ahead
  if (dz > 240 || dz < -140) {
    return {
      desiredSpeedKmh: Math.min(345, Math.max(diff.minSpeed, target.speedKmh + 18 + heatBonus * 0.5)),
      targetLane: xToLane(target.x),
      blockedAhead: false,
      shouldRepositionBehind: true,
      nextRearZ: target.z - (58 + copIndex * 18),
    };
  }

  // Secondary cop units attempt slight side-flank box-ins when within Z lock range
  const desiredZOffset = copIndex % 2 === 1 && totalCops > 1 ? 1.0 : -2.0;
  const desiredZ = target.z + desiredZOffset;
  const zGap = desiredZ - cop.z;

  let desiredSpeedKmh: number;
  if (zGap > 18) {
    desiredSpeedKmh =
      target.speedKmh + Math.min(38, 10 + zGap * 0.22) + Math.max(0, diff.chaseBonus * 0.3) + heatBonus * 0.5 + ramBonus;
  } else if (zGap >= -6) {
    desiredSpeedKmh = target.speedKmh + Math.max(-4, Math.min(18, zGap * 0.65 + 4)) + heatBonus * 0.25 + ramBonus;
  } else {
    // Cop overshot ahead of robber: ease off to drop back into pursuit / box-in position
    desiredSpeedKmh = Math.max(92, target.speedKmh - Math.min(48, Math.abs(zGap) * 1.15));
  }

  const pursuitCeiling = Math.max(
    diff.maxSpeed + 26 + heatBonus,
    Math.min(358, target.speedKmh + 28 + Math.max(0, diff.chaseBonus * 0.25) + heatBonus * 0.6 + ramBonus)
  );
  desiredSpeedKmh = Math.max(90, Math.min(pursuitCeiling, desiredSpeedKmh));

  // Check immediate highway traffic blocking the cop's lane
  let blockedAhead = false;
  let blockerSpeed = 145;
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    if (npc.isOncoming) continue;
    const npcDz = npc.z - cop.z;
    if (npcDz > -1.5 && npcDz < 36 && Math.abs(npc.x - cop.x) < 2.25) {
      blockedAhead = true;
      blockerSpeed = Math.min(blockerSpeed, npc.speedKmh + 10);
    }
  }
  if (blockedAhead) {
    desiredSpeedKmh = Math.min(desiredSpeedKmh, Math.max(84, blockerSpeed));
  }

  const [safeMinLane, safeMaxLane] = getSafeLaneRangeAtZ(cop.z, 90, mapId);
  const robberLane = Math.max(safeMinLane, Math.min(safeMaxLane, xToLane(target.x)));

  let desiredLane = robberLane;
  if (copIndex % 2 === 1 && totalCops > 1 && Math.abs(dz) < 10) {
    const flank = robberLane < safeMaxLane ? robberLane + 1 : Math.max(safeMinLane, robberLane - 1);
    desiredLane = flank;
  }

  let chosenLane = desiredLane;
  if (blockedAhead) {
    let bestScore = -Infinity;
    for (let lane = safeMinLane; lane <= safeMaxLane; lane++) {
      const lx = laneToX(lane);
      let laneBlocked = false;
      for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i];
        if (npc.isOncoming) continue;
        const halfL = NPC_DIMENSIONS[npc.type].length * 0.5;
        const gapZ = npc.z - cop.z;
        if (gapZ > -7 && gapZ < 30 + halfL && Math.abs(npc.x - lx) < 2.2) {
          laneBlocked = true;
          break;
        }
      }
      if (!laneBlocked) {
        const score = -Math.abs(lane - desiredLane) * 1.4 - Math.abs(lx - cop.x) * 0.15;
        if (score > bestScore) {
          bestScore = score;
          chosenLane = lane;
        }
      }
    }
  }

  return {
    desiredSpeedKmh,
    targetLane: Math.max(safeMinLane, Math.min(safeMaxLane, chosenLane)),
    blockedAhead,
    shouldRepositionBehind: false,
    nextRearZ: cop.z,
  };
}
