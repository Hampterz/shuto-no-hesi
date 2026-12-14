import { getRoadBoundsAtZ, getSafeLaneRangeAtZ } from './roadLayout';
import {
  AiCopDifficulty,
  AiCopHeatMode,
  MapId,
  NPC_DIMENSIONS,
  NpcVehicle,
  PlayerCarModel,
  SmokeCloudZone,
  SpikeStripHazard,
  laneToX,
  xToLane,
} from './types';

export const COP_BOT_MODELS: readonly PlayerCarModel[] = ['jdm_sport_99', 'thunderbolt_96'];

export const REAR_COP_FORMATION: Array<[number, number]> = [
  [1, -46],
  [3, -62],
  [0, -80],
  [4, -96],
  [2, -112],
  [1, -128],
];

export const AI_COP_HEADSTART_SEC = 8;
export const PVP_COP_HEADSTART_SEC = 10;

// Cop Tactical Active Abilities (shared across PvP Player Cops & AI Cops)
export const COP_EMP_COOLDOWN_SEC = 12;
export const COP_EMP_RADIUS_M = 36;
export const COP_EMP_DISABLE_SEC = 4.8;

export const COP_PIT_RAM_COOLDOWN_SEC = 10;
export const COP_PIT_RAM_DURATION_SEC = 2.6;
export const COP_PIT_RAM_SPEED_BONUS_KMH = 38;

// Balanced Robber Counter-Abilities (tactical escape tools on fair cooldowns — never invincible!)
export const ROBBER_JAMMER_DURATION_SEC = 5.0;
export const ROBBER_JAMMER_COOLDOWN_SEC = 24.0;
export const ROBBER_SMOKE_DURATION_SEC = 4.5;
export const ROBBER_SMOKE_COOLDOWN_SEC = 20.0;
export const ROBBER_SMOKE_CLOUD_TTL_SEC = 6.0;
export const ROBBER_SMOKE_BLIND_SEC = 3.4;

// 4-5★ Police Spike Strips (single-lane, always dodgeable, temporary run-flat puncture)
export const SPIKE_STRIP_PUNCTURE_SEC = 5.0;
export const SPIKE_STRIP_HP_DAMAGE = 14;

export interface AiCopDifficultyProfile {
  id: AiCopDifficulty;
  label: string;
  minSpeed: number;
  maxSpeed: number;
  chaseBonus: number;
  steerGain: number;
  pitAggression: number; // 0..1
  abilityCooldownScale: number;
  heliSpeedKmh: number;
  empEnabled: boolean;
}

export const AI_COP_DIFFICULTY_PROFILES: Record<AiCopDifficulty, AiCopDifficultyProfile> = {
  chill: {
    id: 'chill',
    label: 'CHILL',
    minSpeed: 145,
    maxSpeed: 214,
    chaseBonus: 4,
    steerGain: 1.7,
    pitAggression: 0.45,
    abilityCooldownScale: 1.5,
    heliSpeedKmh: 224,
    empEnabled: false,
  },
  street: {
    id: 'street',
    label: 'STREET',
    minSpeed: 162,
    maxSpeed: 244,
    chaseBonus: 10,
    steerGain: 2.5,
    pitAggression: 0.68,
    abilityCooldownScale: 1.08,
    heliSpeedKmh: 242,
    empEnabled: true,
  },
  pro: {
    id: 'pro',
    label: 'PRO',
    minSpeed: 178,
    maxSpeed: 270,
    chaseBonus: 16,
    steerGain: 3.3,
    pitAggression: 0.85,
    abilityCooldownScale: 0.84,
    heliSpeedKmh: 258,
    empEnabled: true,
  },
  hard: {
    id: 'hard',
    label: 'HARD',
    minSpeed: 194,
    maxSpeed: 294,
    chaseBonus: 24,
    steerGain: 4.1,
    pitAggression: 0.96,
    abilityCooldownScale: 0.68,
    heliSpeedKmh: 272,
    empEnabled: true,
  },
};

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

export interface DynamicHeatState extends EscalatingHeatProfile {
  heatMeter: number; // 0..100 continuous heat pressure
  isCooling: boolean;
  hasAmbush: boolean;
}

/**
 * Legacy time-based heat helper preserved for deterministic threshold lookups & compatibility.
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
      aiAbilityIntervalSec: 15,
      label: 'STATIC PATROL',
    };
  }

  const t = Math.max(0, elapsedSec);
  if (t < 30) {
    return {
      heatLevel: 1,
      progress: t / 30,
      targetCopCount: 1,
      speedBonusKmh: 0,
      hasRoadblocks: false,
      hasHeli: false,
      hasInterceptors: false,
      aiCanUseEmp: false,
      aiCanUsePitRam: false,
      aiAbilityIntervalSec: 18,
      label: 'HEAT 1★ // CRUISER PATROL',
    };
  }
  if (t < 68) {
    return {
      heatLevel: 2,
      progress: (t - 30) / 38,
      targetCopCount: 2,
      speedBonusKmh: 5,
      hasRoadblocks: false,
      hasHeli: false,
      hasInterceptors: false,
      aiCanUseEmp: false,
      aiCanUsePitRam: true,
      aiAbilityIntervalSec: 14,
      label: 'HEAT 2★ // PURSUIT + AMBUSH',
    };
  }
  if (t < 112) {
    return {
      heatLevel: 3,
      progress: (t - 68) / 44,
      targetCopCount: 3,
      speedBonusKmh: 10,
      hasRoadblocks: true,
      hasHeli: false,
      hasInterceptors: false,
      aiCanUseEmp: true,
      aiCanUsePitRam: true,
      aiAbilityIntervalSec: 12,
      label: 'HEAT 3★ // ROADBLOCKS',
    };
  }
  if (t < 156) {
    return {
      heatLevel: 4,
      progress: (t - 112) / 44,
      targetCopCount: 4,
      speedBonusKmh: 16,
      hasRoadblocks: true,
      hasHeli: true,
      hasInterceptors: true,
      aiCanUseEmp: true,
      aiCanUsePitRam: true,
      aiAbilityIntervalSec: 10,
      label: 'HEAT 4★ // INTERCEPTORS + HELI',
    };
  }
  return {
    heatLevel: 5,
    progress: 1,
    targetCopCount: 5,
    speedBonusKmh: 22,
    hasRoadblocks: true,
    hasHeli: true,
    hasInterceptors: true,
    aiCanUseEmp: true,
    aiCanUsePitRam: true,
    aiAbilityIntervalSec: 8,
    label: 'HEAT 5★ // FULL LOCKDOWN',
  };
}

/**
 * Dynamic wanted Heat progression (climbs under pursuit/ramming/heli-lock and cools back down when outrunning cops).
 */
export function stepDynamicHeatState(params: {
  heatMeter: number;
  mode: AiCopHeatMode;
  baseCopCount: number;
  dt: number;
  closestCopDist: number;
  inHeliBeam: boolean;
  robberSpeedKmh: number;
  recentlyRammed: boolean;
  difficulty: AiCopDifficulty;
  jammed?: boolean;
  instantHeatBoost?: number;
}): DynamicHeatState {
  const safeBase = Math.max(1, Math.min(6, Math.round(params.baseCopCount)));
  const diff = AI_COP_DIFFICULTY_PROFILES[params.difficulty] ?? AI_COP_DIFFICULTY_PROFILES.street;
  const dt = Math.max(0, Math.min(0.25, params.dt));

  if (params.mode === 'static') {
    return {
      heatMeter: 0,
      heatLevel: 1,
      progress: 0,
      isCooling: false,
      targetCopCount: safeBase,
      speedBonusKmh: Math.max(0, diff.chaseBonus * 0.4),
      hasRoadblocks: false,
      hasHeli: false,
      hasAmbush: diff.id === 'pro' || diff.id === 'hard',
      hasInterceptors: false,
      aiCanUseEmp: diff.empEnabled,
      aiCanUsePitRam: true,
      aiAbilityIntervalSec: Math.round(13 * diff.abilityCooldownScale),
      label: `STATIC PATROL (${diff.label})`,
    };
  }

  let meter = Math.max(0, Math.min(100, params.heatMeter));
  let isCooling = false;

  if ((params.instantHeatBoost ?? 0) > 0) {
    meter = Math.min(100, meter + (params.instantHeatBoost ?? 0));
  }

  if (params.recentlyRammed) {
    meter = Math.min(100, meter + 4.0);
  }

  const activelyChased = !params.jammed && (params.closestCopDist < 58 || params.inHeliBeam);
  if (params.jammed) {
    // Radar Jammer suppresses active heat buildup briefly & nudges slight cooling if far
    if (params.closestCopDist > 42) {
      isCooling = meter > 0.5;
      meter = Math.max(0, meter - 2.4 * dt);
    }
  } else if (activelyChased) {
    let gainPerSec = params.closestCopDist < 16 ? 1.8 : params.closestCopDist < 34 ? 1.25 : 0.75;
    if (params.inHeliBeam) gainPerSec += 1.1;
    if (params.robberSpeedKmh > 215) gainPerSec += 0.35;
    meter = Math.min(100, meter + gainPerSec * dt);
  } else if (params.robberSpeedKmh >= 170) {
    // Gradual high-speed escalation instead of rushing 1★ -> 5★ in seconds
    const speedGain =
      params.robberSpeedKmh >= 260 ? 1.05 : params.robberSpeedKmh >= 215 ? 0.75 : 0.45;
    meter = Math.min(100, meter + speedGain * dt);
  } else if (params.closestCopDist > 68 && !params.inHeliBeam) {
    // Laying low / slowing down out of cop sight cools heat back down
    isCooling = meter > 0.5;
    const coolRate = params.closestCopDist > 120 ? 5.6 : 4.2;
    meter = Math.max(0, meter - coolRate * dt);
  }

  const thresholds: Array<[1 | 2 | 3 | 4 | 5, number, number]> = [
    [1, 0, 20],
    [2, 20, 42],
    [3, 42, 65],
    [4, 65, 84],
    [5, 84, 100],
  ];

  let heatLevel: 1 | 2 | 3 | 4 | 5 = 1;
  let progress = 0;
  for (const [lvl, low, high] of thresholds) {
    if (meter >= low && (meter < high || lvl === 5)) {
      heatLevel = lvl;
      progress = lvl === 5 ? (meter >= 99 ? 1 : (meter - low) / (high - low)) : (meter - low) / (high - low);
      break;
    }
  }

  const speedBonusByLevel = [0, 0, 5, 10, 16, 22][heatLevel];
  const targetCopCount =
    heatLevel === 5 ? (diff.id === 'pro' || diff.id === 'hard' ? 6 : 5) : heatLevel;

  const labelByLevel = {
    1: 'HEAT 1★ // CRUISER PATROL',
    2: 'HEAT 2★ // AMBUSH UNITS',
    3: 'HEAT 3★ // ROADBLOCKS',
    4: 'HEAT 4★ // CHOPPER + INTERCEPTORS',
    5: 'HEAT 5★ // FULL LOCKDOWN',
  }[heatLevel];

  return {
    heatMeter: meter,
    heatLevel,
    progress: Math.max(0, Math.min(1, progress)),
    isCooling,
    targetCopCount,
    speedBonusKmh: speedBonusByLevel + Math.round(diff.chaseBonus * 0.25),
    hasRoadblocks: heatLevel >= 3,
    hasHeli: heatLevel >= 4,
    hasAmbush: heatLevel >= 2 || diff.id === 'pro' || diff.id === 'hard',
    hasInterceptors: heatLevel >= 4,
    aiCanUseEmp: diff.empEnabled && heatLevel >= 2,
    aiCanUsePitRam: true,
    aiAbilityIntervalSec: Math.max(6, Math.round((15 - heatLevel * 1.3) * diff.abilityCooldownScale)),
    label: labelByLevel,
  };
}

export interface HelicopterPursuitState {
  active: boolean;
  heliX: number;
  heliZ: number;
  heliSpeedKmh: number;
  sweepPhase: number;
  inBeam: boolean;
}

/**
 * World-Z Helicopter pursuit with realistic airspeed cap so NOS bursts (185+ MPH / 298+ km/h) can genuinely outrun the beam.
 */
export function stepHelicopterPursuit(params: {
  active: boolean;
  heliX: number;
  heliZ: number;
  heliSpeedKmh: number;
  sweepPhase: number;
  targetX: number;
  targetZ: number;
  targetSpeedKmh: number;
  dt: number;
  difficulty: AiCopDifficulty;
  leftEdgeX?: number;
  rightEdgeX?: number;
  jammed?: boolean;
}): HelicopterPursuitState {
  if (!params.active) {
    return {
      active: false,
      heliX: params.targetX,
      heliZ: params.targetZ,
      heliSpeedKmh: 0,
      sweepPhase: params.sweepPhase,
      inBeam: false,
    };
  }

  const dt = Math.max(0.001, Math.min(0.1, params.dt));
  const diff = AI_COP_DIFFICULTY_PROFILES[params.difficulty] ?? AI_COP_DIFFICULTY_PROFILES.street;
  const maxAirspeedKmh = diff.heliSpeedKmh;
  const sweepPhase = params.sweepPhase + dt * 1.15;

  let heliZ = params.heliZ;
  let heliX = params.heliX;
  let heliSpeedKmh = params.heliSpeedKmh;

  // Initial air-support entry spawns slightly ahead to sweep backward onto target, or re-enters if > 320m behind
  if (!Number.isFinite(heliZ) || heliSpeedKmh <= 1 || params.targetZ - heliZ > 320 || heliZ - params.targetZ > 340) {
    heliZ = params.targetZ + 110;
    heliX = params.targetX;
    heliSpeedKmh = Math.min(maxAirspeedKmh, Math.max(195, params.targetSpeedKmh * 0.85));
  }

  const leadTargetZ = params.targetZ + 1.5;
  const zGap = leadTargetZ - heliZ;
  // Chopper accelerates up to its physical airspeed ceiling — cannot match 300+ km/h NOS bursts!
  const desiredSpeed = params.jammed
    ? Math.max(140, Math.min(maxAirspeedKmh * 0.78, params.targetSpeedKmh - 28))
    : Math.max(
        140,
        Math.min(maxAirspeedKmh, params.targetSpeedKmh + Math.max(-45, Math.min(48, zGap * 1.2)))
      );
  heliSpeedKmh += (desiredSpeed - heliSpeedKmh) * Math.min(1, dt * 1.85);
  heliZ += (heliSpeedKmh / 3.6) * dt;

  const leftEdge = params.leftEdgeX ?? -8.5;
  const rightEdge = params.rightEdgeX ?? 8.5;
  const jamDrift = params.jammed ? (params.targetX >= 0 ? -5.8 : 5.8) : 0;
  const searchDrift = Math.sin(sweepPhase) * 2.1 + jamDrift;
  const desiredX = Math.max(leftEdge + 1.0, Math.min(rightEdge - 1.0, params.targetX + searchDrift));
  heliX += (desiredX - heliX) * Math.min(1, dt * 2.1);

  const inBeam =
    !params.jammed && Math.abs(params.targetX - heliX) < 3.4 && Math.abs(params.targetZ - heliZ) < 7.2;

  return {
    active: true,
    heliX,
    heliZ,
    heliSpeedKmh,
    sweepPhase,
    inBeam,
  };
}

/**
 * Legacy sweep helper kept for any deterministic fallback consumers.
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
 * Generates a 3★+ Police Roadblock line across the expressway with a guaranteed 1-2 lane escape gap!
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
 */
export function stepRobberPursuitHp(params: {
  hp: number;
  wasPursued: boolean;
  closestCopDist: number;
  robberSpeedKmh: number;
  dt: number;
  inHeliSpotlight?: boolean;
  isPvp?: boolean;
}): RobberHpStepResult {
  const dt = Math.max(0, Math.min(0.2, params.dt));
  let nextHp = Math.max(0, Math.min(100, params.hp));
  let isBeingBusted = false;
  let evaded = false;
  const inSpotlight = Boolean(params.inHeliSpotlight);
  const isPvp = Boolean(params.isPvp);
  const evadeDist = isPvp ? 85 : 48;
  const passiveHealDist = isPvp ? 75 : 34;
  const evadeHealAmount = isPvp ? 4 : 12;
  const passiveHealPerSec = isPvp ? 1.1 : 4.2;

  if (params.closestCopDist < 8.5 && (params.robberSpeedKmh < 195 || params.closestCopDist < 4.5)) {
    isBeingBusted = true;
    const baseDrain =
      params.closestCopDist < 5.5 ? 13.5 : params.closestCopDist < 7.2 ? 9.5 : 6.0;
    const slowPenalty =
      params.robberSpeedKmh < 125
        ? 6.5 * Math.min(1, (125 - params.robberSpeedKmh) / 75)
        : 0;
    const heliPenalty = inSpotlight ? 4.2 : 0;
    nextHp = Math.max(0, nextHp - (baseDrain + slowPenalty + heliPenalty) * dt);
  } else if (inSpotlight) {
    isBeingBusted = true;
    nextHp = Math.max(0, nextHp - 5.2 * dt);
  } else if (params.closestCopDist > evadeDist && params.wasPursued) {
    evaded = true;
    nextHp = Math.min(100, nextHp + evadeHealAmount);
  } else if (params.closestCopDist > passiveHealDist && nextHp < 100) {
    nextHp = Math.min(100, nextHp + passiveHealPerSec * dt);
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

export type CopPursuitTactic =
  | 'chase'
  | 'pit_ram'
  | 'pin_side'
  | 'brake_box'
  | 'ambush_wait'
  | 'ambush_launch'
  | 'reposition';

export interface AiCopPursuitCommand {
  desiredSpeedKmh: number;
  targetLane: number;
  targetX: number;
  tactic: CopPursuitTactic;
  blockedAhead: boolean;
  shouldRepositionBehind: boolean;
  nextRearZ: number;
}

/**
 * Aggressive AI Police Interceptor Brain:
 * - Hunts & catches up to Robbers instead of passively racing ahead into the distance.
 * - Directly steers `targetX` into Robber rear quarters / doors to PIT & ram, or brake-checks from ~6-10m ahead.
 * - Supports shoulder-camping Ambush units waiting ahead at Heat 2★+ and launching into the robber's path!
 */
export function computeAiCopPursuitCommand(params: {
  cop: { x: number; z: number; speedKmh: number; targetLane?: number; isAmbushUnit?: boolean };
  target: { x: number; z: number; speedKmh: number };
  copIndex: number;
  totalCops: number;
  diff: { minSpeed: number; maxSpeed: number; weaveSkill?: number; chaseBonus: number };
  npcs: NpcVehicle[];
  mapId: MapId;
  heatSpeedBonusKmh?: number;
  pitRamActive?: boolean;
  targetJammed?: boolean;
  inSmokeBlind?: boolean;
}): AiCopPursuitCommand {
  const { cop, target, copIndex, totalCops, diff, npcs, mapId } = params;
  const heatBonus = params.heatSpeedBonusKmh ?? 0;
  const ramBonus = params.pitRamActive ? COP_PIT_RAM_SPEED_BONUS_KMH * 0.85 : 0;
  const dz = target.z - cop.z; // positive = target ahead of cop; negative = cop ahead of target
  const roadBounds = getRoadBoundsAtZ(cop.z, mapId);

  // Shoulder-camping ambush unit waiting ahead of the robber
  if (cop.isAmbushUnit) {
    const aheadDist = cop.z - target.z;
    if (aheadDist > 115 && aheadDist < 340) {
      const shoulderX = roadBounds.rightEdgeX - 1.3;
      return {
        desiredSpeedKmh: 0,
        targetLane: xToLane(shoulderX),
        targetX: shoulderX,
        tactic: 'ambush_wait',
        blockedAhead: false,
        shouldRepositionBehind: false,
        nextRearZ: cop.z,
      };
    }
    if (aheadDist <= 115 && aheadDist > -16) {
      return {
        desiredSpeedKmh: Math.min(340, Math.max(diff.minSpeed, target.speedKmh * 0.92 + 24 + ramBonus)),
        targetLane: xToLane(target.x),
        targetX: target.x,
        tactic: 'ambush_launch',
        blockedAhead: false,
        shouldRepositionBehind: false,
        nextRearZ: cop.z,
      };
    }
  }

  // Keep non-ambush cops anchored in active pursuit range — never lost >240m behind or >90m ahead
  if (dz > 240 || dz < -90) {
    return {
      desiredSpeedKmh: Math.min(348, Math.max(diff.minSpeed, target.speedKmh + 22 + heatBonus * 0.5)),
      targetLane: xToLane(target.x),
      targetX: target.x,
      tactic: 'reposition',
      blockedAhead: false,
      shouldRepositionBehind: true,
      nextRearZ: target.z - (34 + copIndex * 12),
    };
  }

  const [safeMinLane, safeMaxLane] = getSafeLaneRangeAtZ(cop.z, 90, mapId);
  const robberLane = Math.max(safeMinLane, Math.min(safeMaxLane, xToLane(target.x)));

  // If cop pulled ahead of robber (-4..-90m), ease off & brake-box in robber's lane rather than racing away!
  if (dz < -4) {
    return {
      desiredSpeedKmh: Math.max(76, target.speedKmh - Math.min(68, 16 + Math.abs(dz) * 1.6)),
      targetLane: robberLane,
      targetX: target.x,
      tactic: 'brake_box',
      blockedAhead: false,
      shouldRepositionBehind: false,
      nextRearZ: cop.z,
    };
  }

  const inStrikeRange = dz <= 14 && dz >= -4;
  const isSecondaryFlanker = copIndex % 2 === 1 && totalCops > 1;

  // Always check highway traffic blocking the cop's lane so cops steer around cars instead of phasing!
  let blockedAhead = false;
  let blockerSpeed = 165;
  const checkWindowZ = inStrikeRange ? 15 : 30;
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    if (npc.isOncoming) continue;
    const halfL = NPC_DIMENSIONS[npc.type].length * 0.5;
    const npcDz = npc.z - cop.z;
    if (npcDz > -1.0 && npcDz < checkWindowZ + halfL && Math.abs(npc.x - cop.x) < 2.15) {
      blockedAhead = true;
      blockerSpeed = Math.min(blockerSpeed, npc.speedKmh + 8);
    }
  }

  let tactic: CopPursuitTactic = 'chase';
  let desiredTargetX = target.x;
  let desiredSpeedKmh: number;

  if (inStrikeRange) {
    if (isSecondaryFlanker && dz < 0) {
      // Secondary cop slightly ahead: line up directly in front of robber and brake-box!
      tactic = 'brake_box';
      desiredTargetX = target.x;
      desiredSpeedKmh = Math.max(85, target.speedKmh - 14);
    } else if (isSecondaryFlanker) {
      // Flank tight on robber's door to squeeze/pin them laterally
      tactic = 'pin_side';
      const sideSign = cop.x >= target.x ? 1 : -1;
      desiredTargetX = Math.max(
        roadBounds.leftEdgeX + 1.1,
        Math.min(roadBounds.rightEdgeX - 1.1, target.x + sideSign * 1.55)
      );
      desiredSpeedKmh = target.speedKmh + (dz > 0 ? 10 : -4) + ramBonus * 0.7;
    } else {
      // Primary interceptor: steer directly INTO robber X to execute PIT / ram without blowing past them!
      tactic = 'pit_ram';
      desiredTargetX = target.x;
      desiredSpeedKmh =
        dz > 2.5
          ? target.speedKmh + 10 + heatBonus * 0.25 + ramBonus * 0.6
          : target.speedKmh + 1;
    }
    if (blockedAhead) {
      desiredSpeedKmh = Math.min(desiredSpeedKmh, Math.max(88, blockerSpeed));
    }
  } else {
    // High-speed catch-up chase (capped cleanly by difficulty maxSpeed so fast NOS escapes work!)
    tactic = 'chase';
    desiredSpeedKmh =
      target.speedKmh +
      Math.min(34, 8 + dz * 0.2) +
      Math.max(0, diff.chaseBonus * 0.4) +
      heatBonus * 0.55 +
      ramBonus * 0.75;
    if (blockedAhead) {
      desiredSpeedKmh = Math.min(desiredSpeedKmh, Math.max(88, blockerSpeed));
    }
  }

  const hardCap = diff.maxSpeed + heatBonus + ramBonus * 0.75;
  const chaseWindowCap = Math.max(diff.minSpeed, target.speedKmh + 28 + diff.chaseBonus * 0.4 + heatBonus * 0.5 + ramBonus * 0.75);
  const pursuitCeiling = Math.min(hardCap, chaseWindowCap);
  desiredSpeedKmh = Math.max(76, Math.min(pursuitCeiling, desiredSpeedKmh));

  let chosenLane = robberLane;
  if (blockedAhead && !inStrikeRange) {
    let bestScore = -Infinity;
    for (let lane = safeMinLane; lane <= safeMaxLane; lane++) {
      const lx = laneToX(lane);
      let laneBlocked = false;
      for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i];
        if (npc.isOncoming) continue;
        const halfL = NPC_DIMENSIONS[npc.type].length * 0.5;
        const gapZ = npc.z - cop.z;
        if (gapZ > -6 && gapZ < 24 + halfL && Math.abs(npc.x - lx) < 2.05) {
          laneBlocked = true;
          break;
        }
      }
      if (!laneBlocked) {
        const score = -Math.abs(lane - robberLane) * 1.6 - Math.abs(lx - cop.x) * 0.14;
        if (score > bestScore) {
          bestScore = score;
          chosenLane = lane;
        }
      }
    }
    desiredTargetX = laneToX(chosenLane);
  }

  let finalTargetX = desiredTargetX;
  let finalSpeedKmh = desiredSpeedKmh;

  // Radar Jammer disrupts AI cop lateral lock & softens closing speed (fair counterplay, not instant escape!)
  if (params.targetJammed) {
    const jamOffset = Math.sin(cop.z * 0.045 + copIndex * 2.1) * 2.4;
    finalTargetX = Math.max(
      roadBounds.leftEdgeX + 1.1,
      Math.min(roadBounds.rightEdgeX - 1.1, desiredTargetX + jamOffset)
    );
    finalSpeedKmh = Math.max(92, finalSpeedKmh - 14);
  }

  // Driving into a Robber's Smoke Screen blinds & slows pursuing cops briefly!
  if (params.inSmokeBlind) {
    const blindDrift = (copIndex % 2 === 0 ? 1 : -1) * 2.6;
    finalTargetX = Math.max(
      roadBounds.leftEdgeX + 1.1,
      Math.min(roadBounds.rightEdgeX - 1.1, finalTargetX + blindDrift)
    );
    finalSpeedKmh = Math.max(82, finalSpeedKmh - 26);
  }

  return {
    desiredSpeedKmh: finalSpeedKmh,
    targetLane: Math.max(safeMinLane, Math.min(safeMaxLane, chosenLane)),
    targetX: finalTargetX,
    tactic,
    blockedAhead,
    shouldRepositionBehind: false,
    nextRearZ: cop.z,
  };
}

/**
 * Builds a single-lane dodgeable 4-5★ Police Spike Strip hazard strictly leaving at least one open lane!
 */
export function buildSpikeStripHazard(params: {
  spawnZ: number;
  mapId: MapId;
  nextId: () => number;
  blockedLanes?: number[];
  seed?: number;
}): SpikeStripHazard | null {
  const [minLane, maxLane] = getSafeLaneRangeAtZ(params.spawnZ, 30, params.mapId);
  const blocked = new Set(params.blockedLanes ?? []);
  const openLanes: number[] = [];
  for (let l = minLane; l <= maxLane; l++) {
    if (!blocked.has(l)) openLanes.push(l);
  }
  // Never deploy a spike strip if it would seal off the final remaining escape lane!
  if (openLanes.length < 2) return null;

  const seedVal = Math.abs(Math.floor(params.seed ?? params.spawnZ * 0.17));
  const chosenLane = openLanes[seedVal % openLanes.length];
  return {
    id: params.nextId(),
    lane: chosenLane,
    x: laneToX(chosenLane),
    z: params.spawnZ,
    triggered: false,
  };
}

/**
 * Swept-Z collision check against active single-lane Police Spike Strips.
 */
export function checkSpikeStripHit(
  prevZ: number,
  nextZ: number,
  x: number,
  strips: SpikeStripHazard[]
): SpikeStripHazard | null {
  if (nextZ <= prevZ) return null;
  for (let i = 0; i < strips.length; i++) {
    const s = strips[i];
    if (s.triggered) continue;
    if (prevZ - 1.5 <= s.z && nextZ + 1.5 >= s.z && Math.abs(x - s.x) < 1.95) {
      s.triggered = true;
      return s;
    }
  }
  return null;
}

/**
 * Returns true if a pursuing Cop at (x, z) has driven into an active Robber Smoke Screen cloud.
 */
export function isPointInSmokeClouds(
  x: number,
  z: number,
  selfId: string,
  clouds: SmokeCloudZone[]
): boolean {
  for (let i = 0; i < clouds.length; i++) {
    const c = clouds[i];
    if (c.ttl <= 0 || c.ownerId === selfId) continue;
    if (Math.abs(x - c.x) <= 3.6 && Math.abs(z - c.z) <= 7.5) {
      return true;
    }
  }
  return false;
}


