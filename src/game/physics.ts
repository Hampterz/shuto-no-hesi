import {
  ONCOMING_MEDIAN_OUTER_X,
  ONCOMING_OUTER_WALL_X,
  RoadHazardOptions,
  SolidPillarKind,
  clampCarOutsideRoadHazards,
  getRoadBoundsAtZ,
  resolveSolidPillarCollision,
} from './roadLayout';
import { computeCarPerformance } from './tuning';
import {
  CarTuningConfig,
  DEFAULT_TUNING_SLIDERS,
  DrivetrainMode,
  FlowTier,
  HIGHWAY_CONFIG,
  MapId,
  NPC_DIMENSIONS,
  NpcVehicle,
  PLAYER_DIMENSIONS,
  PhysicsTier,
  PlayerCarModel,
  PlayerInput,
  PlayerPhysicsState,
  RemoteRacerState,
  laneToX,
  xToLane,
} from './types';

export interface GearSpec {
  gear: number;
  minKmh: number;
  maxKmh: number;
  accel: number; // km/h per second base acceleration
}

export const GEAR_TABLE: GearSpec[] = [
  { gear: 1, minKmh: 0, maxKmh: 72, accel: 68 },
  { gear: 2, minKmh: 58, maxKmh: 122, accel: 54 },
  { gear: 3, minKmh: 108, maxKmh: 172, accel: 42 },
  { gear: 4, minKmh: 158, maxKmh: 218, accel: 31 },
  { gear: 5, minKmh: 204, maxKmh: 262, accel: 22 },
  { gear: 6, minKmh: 248, maxKmh: 346, accel: 16 },
];

export const PHYSICS_CONSTANTS = {
  START_SPEED_KMH: 182,
  MIN_CRUISE_KMH: 95,
  BASE_TOP_SPEED_KMH: 264,
  BOOST_TOP_SPEED_KMH: 302,
  DRAFT_SPEED_BONUS_KMH: 14,
  BOOST_ACCEL_BONUS: 32,
  BRAKE_DECEL: 118,
  COAST_DECEL: 14,
  STEER_MAX_VX: 14.8,
  STEER_RESPONSE: 12.8,
  NOS_DRAIN_PER_SEC: 33,
  NOS_PASSIVE_REGEN: 1.35,
  MIN_NOS_TO_ACTIVATE: 8,
  FLOW_MIN_SPEED_KMH: 170,
  FLOW_TIER_1_SEC: 8,
  FLOW_TIER_2_SEC: 18,
  FLOW_TIER_3_SEC: 30,
} as const;

export function createInitialPlayerState(): PlayerPhysicsState {
  return {
    x: 0,
    z: 0,
    vx: 0,
    speedKmh: PHYSICS_CONSTANTS.START_SPEED_KMH,
    steerInput: 0,
    headingAngle: 0,
    yaw: 0,
    bodyRoll: 0,
    tireSlip: 0,
    isHandbraking: false,
    handbrakeHoldSec: 0,
    rearGripLoss: 0,
    gear: 4,
    rpm: 6.2,
    nos: 55,
    maxNos: 100,
    isBoosting: false,
    isBraking: false,
    hazardsOn: false,
    highBeamsOn: false,
    sirenOn: false,
    passiveMode: false,
    isDrafting: false,
    cleanStreakSec: 0,
    flowTier: 0,
    flowProgress: 0,
    shoulderCheeseSec: 0,
    shoulderPenaltyCooldown: 0,
    isOnShoulder: false,
    isOncomingLane: false,
    isOnMedian: false,
    proximityCount: 0,
    proximityMult: 1.0,
    currentLane: 2,
    lastLaneChangeTime: -10,
    lastLaneChangeDir: 0,
    swerveChain: 0,
    hitCooldown: 0,
    scrapeCooldown: 0,
    ramCooldown: 0,
    scrapeSparks: 0,
    exhaustPopTimer: 0,
    engineTemp: 86,
    nosOverheated: false,
    turboBoostPsi: 2.0,
    slipstreamCharge: 0,
    dirtyAirShake: 0,
    empDisabledTimer: 0,
    pitRamTimer: 0,
    empCooldown: 0,
    pitRamCooldown: 0,
    jammerTimer: 0,
    jammerCooldown: 0,
    smokeTimer: 0,
    smokeCooldown: 0,
    punctureTimer: 0,
    smokeBlindTimer: 0,
    distanceKm: 0,
    topSpeedKmh: PHYSICS_CONSTANTS.START_SPEED_KMH,
  };
}

export function computeFlowTier(cleanStreakSec: number): {
  tier: FlowTier;
  progress: number;
  maxNos: number;
  nosRegenPerSec: number;
  topSpeedBonusKmh: number;
} {
  if (cleanStreakSec >= PHYSICS_CONSTANTS.FLOW_TIER_3_SEC) {
    return {
      tier: 3,
      progress: 1,
      maxNos: 150,
      nosRegenPerSec: 4.8,
      topSpeedBonusKmh: 20,
    };
  }
  if (cleanStreakSec >= PHYSICS_CONSTANTS.FLOW_TIER_2_SEC) {
    return {
      tier: 2,
      progress:
        (cleanStreakSec - PHYSICS_CONSTANTS.FLOW_TIER_2_SEC) /
        (PHYSICS_CONSTANTS.FLOW_TIER_3_SEC - PHYSICS_CONSTANTS.FLOW_TIER_2_SEC),
      maxNos: 130,
      nosRegenPerSec: 3.5,
      topSpeedBonusKmh: 10,
    };
  }
  if (cleanStreakSec >= PHYSICS_CONSTANTS.FLOW_TIER_1_SEC) {
    return {
      tier: 1,
      progress:
        (cleanStreakSec - PHYSICS_CONSTANTS.FLOW_TIER_1_SEC) /
        (PHYSICS_CONSTANTS.FLOW_TIER_2_SEC - PHYSICS_CONSTANTS.FLOW_TIER_1_SEC),
      maxNos: 115,
      nosRegenPerSec: 2.6,
      topSpeedBonusKmh: 5,
    };
  }
  return {
    tier: 0,
    progress: Math.max(0, cleanStreakSec / PHYSICS_CONSTANTS.FLOW_TIER_1_SEC),
    maxNos: 100,
    nosRegenPerSec: PHYSICS_CONSTANTS.NOS_PASSIVE_REGEN,
    topSpeedBonusKmh: 0,
  };
}

export function computeGearAndRpm(
  speedKmh: number,
  isBoosting: boolean
): { gear: number; rpm: number } {
  let chosen = GEAR_TABLE[0];
  for (let i = 0; i < GEAR_TABLE.length; i++) {
    const g = GEAR_TABLE[i];
    if (speedKmh >= g.minKmh || i === 0) {
      chosen = g;
    }
  }
  const span = Math.max(1, chosen.maxKmh - chosen.minKmh);
  const ratio = Math.max(0, Math.min(1.12, (speedKmh - chosen.minKmh) / span));
  const baseRpm = chosen.gear === 1 ? 1.4 + ratio * 7.2 : 3.4 + ratio * 5.2;
  const boostBump = isBoosting ? 0.45 : 0;
  const rpm = Math.max(1.2, Math.min(9.4, baseRpm + boostBump));
  return { gear: chosen.gear, rpm };
}

export interface PhysicsStepResult {
  shiftedUp: boolean;
  hitGuardrail: boolean;
  hitPillar?: boolean;
  hitPillarKind?: SolidPillarKind | null;
  laneChanged: boolean;
  laneChangeDir: number;
  flowTierUp: FlowTier | 0;
  antiLagPop?: boolean;
}

export interface PhysicsStepOptions {
  physicsTier?: PhysicsTier;
  drivetrain?: DrivetrainMode;
  mapId?: MapId;
  antiCheeseShoulder?: boolean;
  oncomingTraffic?: boolean;
  carModel?: PlayerCarModel;
  tuning?: CarTuningConfig;
  forceStock?: boolean;
  copSpeedBonusKmh?: number;
  copNosBonusMult?: number;
  copAccelBonusMult?: number;
  copInterceptorParity?: boolean;
  headstartFrozen?: boolean;
  startHoldFrozen?: boolean;
  roadSplitsEnabled?: boolean;
  constructionZonesEnabled?: boolean;
  krillionSpeedModKmh?: number;
  krillionAccelMult?: number;
  catchUpSpeedBonusKmh?: number;
  catchUpAccelMult?: number;
  catchUpNosRegenMult?: number;
}

export function stepPlayerPhysics(
  state: PlayerPhysicsState,
  input: PlayerInput,
  dt: number,
  elapsedSec: number,
  autoCruise: boolean = true,
  options?: PhysicsStepOptions
): PhysicsStepResult {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const physicsTier: PhysicsTier = options?.physicsTier ?? 'tuned';
  const drivetrain: DrivetrainMode = options?.drivetrain ?? 'AWD';
  const mapId: MapId = options?.mapId ?? 'shuto_c1';
  const antiCheese = options?.antiCheeseShoulder ?? true;
  const oncomingEnabled = Boolean(options?.oncomingTraffic);
  const carModel: PlayerCarModel = options?.carModel ?? 'jdm_sport_99';
  const forceStock = Boolean(options?.forceStock);
  const copSpeedBonus = options?.copSpeedBonusKmh ?? 0;
  const copNosBonusMult = options?.copNosBonusMult ?? 1.0;
  const copAccelBonusMult = options?.copAccelBonusMult ?? 1.0;

  // Standardize both PvP Interceptor cop cars to identical Wangan-grade pursuit spec so neither is slower
  const perf = options?.copInterceptorParity
    ? computeCarPerformance(
        'jdm_sport_99',
        {
          engine: 'wangan_build',
          tires: 'semi_slick',
          suspension: 'coilovers',
          aero: 'high_downforce',
          brakes: 'carbon_ceramic',
          weight: 'carbon_shell',
          sliders: DEFAULT_TUNING_SLIDERS,
        },
        'AWD',
        false
      )
    : computeCarPerformance(carModel, options?.tuning, drivetrain, forceStock);

  const prevX = state.x;
  const prevZ = state.z;
  const prevGear = state.gear;
  const prevLane = state.currentLane;
  const prevFlowTier = state.flowTier;

  state.hitCooldown = Math.max(0, state.hitCooldown - clampedDt);
  state.scrapeCooldown = Math.max(0, (state.scrapeCooldown ?? 0) - clampedDt);
  state.ramCooldown = Math.max(0, state.ramCooldown - clampedDt);
  state.scrapeSparks = Math.max(0, state.scrapeSparks - clampedDt * 2.5);
  state.exhaustPopTimer = Math.max(0, state.exhaustPopTimer - clampedDt);
  state.empDisabledTimer = Math.max(0, (state.empDisabledTimer ?? 0) - clampedDt);
  state.pitRamTimer = Math.max(0, (state.pitRamTimer ?? 0) - clampedDt);
  state.empCooldown = Math.max(0, (state.empCooldown ?? 0) - clampedDt);
  state.pitRamCooldown = Math.max(0, (state.pitRamCooldown ?? 0) - clampedDt);
  state.jammerTimer = Math.max(0, (state.jammerTimer ?? 0) - clampedDt);
  state.jammerCooldown = Math.max(0, (state.jammerCooldown ?? 0) - clampedDt);
  state.smokeTimer = Math.max(0, (state.smokeTimer ?? 0) - clampedDt);
  state.smokeCooldown = Math.max(0, (state.smokeCooldown ?? 0) - clampedDt);
  state.punctureTimer = Math.max(0, (state.punctureTimer ?? 0) - clampedDt);
  state.smokeBlindTimer = Math.max(0, (state.smokeBlindTimer ?? 0) - clampedDt);
  state.highBeamsOn = Boolean(input.highBeams);

  // Starting-line 3-2-1-GO hold OR C&R PvP Player Cop staging hold — rev engine at launch line!
  if (options?.headstartFrozen || options?.startHoldFrozen) {
    state.speedKmh = Math.max(0, state.speedKmh - 140 * clampedDt);
    state.vx *= 0.85;
    state.steerInput *= 0.85;
    state.headingAngle *= 0.85;
    state.yaw *= 0.85;
    state.bodyRoll *= 0.85;
    state.tireSlip = 0;
    state.isHandbraking = false;
    state.handbrakeHoldSec = 0;
    state.rearGripLoss = 0;
    state.isBoosting = false;
    state.isBraking = true;
    state.gear = 1;
    state.rpm = input.throttle ? 5.8 + Math.sin(elapsedSec * 22) * 0.65 : 2.1;
    state.turboBoostPsi = input.throttle ? 9.5 + Math.sin(elapsedSec * 18) * 2.4 : -2.4;
    state.engineTemp = Math.max(82, (state.engineTemp ?? 86) - 4 * clampedDt);
    state.nos = Math.min(state.maxNos, state.nos + 8 * clampedDt);
    return {
      shiftedUp: false,
      hitGuardrail: false,
      laneChanged: false,
      laneChangeDir: 0,
      flowTierUp: 0,
    };
  }

  // Clean-Driving Streak ("SHUTO FLOW / OVERDRIVE") builds at >=170 km/h with zero hits!
  if (state.speedKmh >= PHYSICS_CONSTANTS.FLOW_MIN_SPEED_KMH && state.hitCooldown <= 0) {
    const speedRate = state.speedKmh >= 225 ? 1.35 : 1.0;
    state.cleanStreakSec += clampedDt * speedRate;
  } else if (state.speedKmh < 140) {
    state.cleanStreakSec = Math.max(0, state.cleanStreakSec - clampedDt * 1.5);
  }

  const flowInfo = computeFlowTier(state.cleanStreakSec);
  state.flowTier = flowInfo.tier;
  state.flowProgress = flowInfo.progress;
  state.maxNos = flowInfo.maxNos;
  const flowTierUp: FlowTier | 0 = flowInfo.tier > prevFlowTier ? flowInfo.tier : 0;
  if (flowTierUp > 0) {
    state.nos = Math.min(state.maxNos, state.nos + 22);
    state.exhaustPopTimer = 0.28;
  }

  // Nitro boost state (disabled while braking, pulling handbrake, EMP-disabled, Engine Overheated, or on rough median!)
  const handbrake = Boolean(input.handbrake);
  const wasBoosting = state.isBoosting;
  const preRoadBounds = getRoadBoundsAtZ(state.z, mapId, {
    roadSplitsEnabled: options?.roadSplitsEnabled,
    constructionZonesEnabled: options?.constructionZonesEnabled,
  });
  const startingOnMedian =
    oncomingEnabled &&
    state.x < preRoadBounds.leftEdgeX + 0.22 &&
    state.x > ONCOMING_MEDIAN_OUTER_X - 0.16;
  const nosLocked =
    Boolean(state.nosOverheated) ||
    (state.empDisabledTimer ?? 0) > 0 ||
    (state.punctureTimer ?? 0) > 0 ||
    startingOnMedian;
  const wantsBoost = input.boost && !input.brake && !handbrake && !nosLocked;
  if (wantsBoost && (state.isBoosting ? state.nos > 0.5 : state.nos >= PHYSICS_CONSTANTS.MIN_NOS_TO_ACTIVATE)) {
    state.isBoosting = true;
    state.nos = Math.max(
      0,
      state.nos - PHYSICS_CONSTANTS.NOS_DRAIN_PER_SEC * perf.nosDrainMult * clampedDt
    );
  } else {
    state.isBoosting = false;
    const slipstreamNosMult = 1 + (state.slipstreamCharge ?? 0) * 1.1;
    const catchUpNosMult = Math.max(1, Math.min(2.0, options?.catchUpNosRegenMult ?? 1.0));
    state.nos = Math.min(
      state.maxNos,
      state.nos + flowInfo.nosRegenPerSec * perf.nosGainMult * copNosBonusMult * slipstreamNosMult * catchUpNosMult * clampedDt
    );
  }

  // Engine Temperature & Overheat Lockout (pushing NOS/redline heats up -> >=120°C locks NOS until <95°C!)
  const curTemp = state.engineTemp ?? 86;
  const rpmHeat = state.rpm > 7.8 ? (state.rpm - 7.8) * 3.0 : 0;
  const boostHeat = state.isBoosting ? 12.0 * perf.nosHeatMult : 0;
  const coolingRate = input.brake || !input.throttle ? 8.8 : state.isBoosting ? 1.0 : 5.2;
  const nextTemp = Math.max(78, Math.min(130, curTemp + (boostHeat + rpmHeat - coolingRate) * clampedDt));
  state.engineTemp = nextTemp;
  if (nextTemp >= 120) {
    state.nosOverheated = true;
    state.isBoosting = false;
  } else if (state.nosOverheated && nextTemp <= 94) {
    state.nosOverheated = false;
  }

  // Realistic Turbo Boost Pressure (PSI) & Anti-Lag Exhaust Pops on high-RPM throttle lifts!
  const highPowerTune =
    options?.tuning?.engine === 'twin_turbo' || options?.tuning?.engine === 'wangan_build';
  const maxPsi = highPowerTune ? 26.5 : options?.tuning?.engine === 'street_ecu' ? 20.5 : 14.5;
  const targetPsi =
    input.brake || handbrake
      ? -3.8
      : state.isBoosting
        ? maxPsi
        : input.throttle
          ? Math.max(0, ((state.rpm - 2.4) / 6.5) * (maxPsi * 0.78))
          : -1.8;
  const prevPsi = state.turboBoostPsi ?? 2.0;
  state.turboBoostPsi = prevPsi + (targetPsi - prevPsi) * (1 - Math.exp(-8.5 * clampedDt));
  let antiLagPop = false;
  if ((wasBoosting && !state.isBoosting) || (prevPsi > 11 && targetPsi < 0 && state.rpm > 5.8)) {
    state.exhaustPopTimer = Math.max(state.exhaustPopTimer, highPowerTune ? 0.42 : 0.26);
    antiLagPop = true;
  }

  // Physics Tier + Balanced Tuning Performance Curves
  const tierSpeedMod = physicsTier === 'spec' ? -10 : physicsTier === 'realistic' ? 8 : 0;
  const tierAccelMult = physicsTier === 'spec' ? 0.92 : physicsTier === 'realistic' ? 1.06 : 1.0;
  const tierSteerMult = physicsTier === 'realistic' ? 0.88 : physicsTier === 'spec' ? 1.04 : 1.0;

  const { gear } = computeGearAndRpm(state.speedKmh, state.isBoosting);
  const gearSpec = GEAR_TABLE[Math.min(GEAR_TABLE.length - 1, gear - 1)];
  const draftBonus = state.isDrafting
    ? PHYSICS_CONSTANTS.DRAFT_SPEED_BONUS_KMH * (0.5 + (state.slipstreamCharge ?? 0.5) * 0.75)
    : 0;
  const pitRamActive = (state.pitRamTimer ?? 0) > 0;
  const pitRamBonus = pitRamActive ? 36 : 0;
  const flowSpeedBonus = state.isBoosting ? flowInfo.topSpeedBonusKmh * 0.55 : flowInfo.topSpeedBonusKmh * 0.4;
  const baseCap = state.isBoosting ? perf.boostTopSpeedKmh : perf.effectiveTopSpeedKmh;
  const puncturePenalty = (state.punctureTimer ?? 0) > 0 ? -48 : 0;
  const empPenalty = (state.empDisabledTimer ?? 0) > 0 ? -14 : 0;
  const smokePenalty = (state.smokeBlindTimer ?? 0) > 0 ? -42 : 0;
  const krillionSpeedMod = options?.krillionSpeedModKmh ?? 0;
  const catchUpSpeedBonus = Math.max(0, Math.min(24, options?.catchUpSpeedBonusKmh ?? 0));
  const maxInterceptorCap = (copSpeedBonus > 0 ? 364 : 344) + Math.max(0, krillionSpeedMod) + catchUpSpeedBonus;
  const topSpeed = Math.max(
    130,
    Math.min(
      maxInterceptorCap,
      baseCap + draftBonus + flowSpeedBonus + tierSpeedMod + copSpeedBonus + pitRamBonus + puncturePenalty + empPenalty + smokePenalty + krillionSpeedMod + catchUpSpeedBonus
    )
  );
  if ((state.punctureTimer ?? 0) > 0) {
    state.tireSlip = Math.max(state.tireSlip, 0.58);
    state.scrapeSparks = Math.max(state.scrapeSparks, 0.45);
    if (state.speedKmh > topSpeed + 2) {
      state.speedKmh = Math.max(topSpeed, state.speedKmh - 56 * clampedDt);
    }
  } else if ((state.smokeBlindTimer ?? 0) > 0) {
    state.isBoosting = false;
    if (state.speedKmh > topSpeed + 2) {
      state.speedKmh = Math.max(topSpeed, state.speedKmh - 48 * clampedDt);
    }
  }

  state.isBraking = input.brake || handbrake;
  state.isHandbraking = handbrake;

  // Handbrake + Hard-Brake & Low-Grip Tire Slip / Oversteer Loss-of-Grip Physics!
  // Short handbrake pulls whip the car smoothly into tight diagonal gaps; holding Space too hard/long
  // overheats & breaks rear traction (`rearGripLoss`), inducing wild fishtail slide & reduced control!
  const digitalSteer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const rawSteer =
    typeof input.steerAxis === 'number' && Number.isFinite(input.steerAxis) && Math.abs(input.steerAxis) > 0.001
      ? Math.max(-1, Math.min(1, input.steerAxis))
      : digitalSteer;
  const highSpeedFactor = Math.max(0, Math.min(1, (state.speedKmh - 110) / 155));

  if (handbrake && state.speedKmh > 68) {
    state.handbrakeHoldSec += clampedDt;
    const steerLoad = 0.72 + Math.abs(state.steerInput) * 0.95;
    const drivePenalty = drivetrain === 'RWD' ? 1.24 : 0.88;
    const gripResistance = Math.max(0.65, Math.min(1.45, perf.gripLevel));
    // First ~0.35s gives clean controllable drift kick; holding past ~0.55s ramps rear grip loss fast!
    const overholdRamp =
      state.handbrakeHoldSec > 0.45
        ? 0.62 + (state.handbrakeHoldSec - 0.45) * 1.15
        : 0.24;
    const lossRate =
      (overholdRamp * steerLoad * (0.45 + highSpeedFactor * 0.95) * drivePenalty) / gripResistance;
    state.rearGripLoss = Math.min(1, state.rearGripLoss + lossRate * clampedDt);
  } else {
    state.handbrakeHoldSec = Math.max(0, state.handbrakeHoldSec - clampedDt * 2.4);
    const recoverRate =
      (0.72 + perf.gripLevel * 0.55) * (Math.abs(rawSteer) < 0.2 ? 1.22 : 0.85);
    state.rearGripLoss = Math.max(0, state.rearGripLoss - recoverRate * clampedDt);
  }

  const brakeSlipTrigger =
    input.brake && state.speedKmh > 130
      ? (0.42 + Math.abs(state.steerInput) * 0.65) * highSpeedFactor * perf.slipSensitivity
      : 0;
  const handbrakeSlipTrigger =
    handbrake && state.speedKmh > 68
      ? Math.min(1, 0.34 + Math.abs(state.steerInput) * 0.32 + state.rearGripLoss * 0.62)
      : state.rearGripLoss * 0.72;
  const sharpWeaveSlip =
    !input.brake && !handbrake && Math.abs(state.steerInput) > 0.72 && state.speedKmh > 225 && perf.gripLevel < 0.96
      ? (0.96 - perf.gripLevel) * 0.9 * highSpeedFactor
      : 0;
  const targetSlip = Math.max(0, Math.min(1, Math.max(brakeSlipTrigger + sharpWeaveSlip, handbrakeSlipTrigger)));
  const slipLerp = 1 - Math.exp(-(targetSlip > state.tireSlip ? 9.5 : 4.8) * clampedDt);
  state.tireSlip += (targetSlip - state.tireSlip) * slipLerp;

  // Slip & rear grip loss scrub speed and make braking less linear
  const slipBrakePenalty = 1 - state.tireSlip * 0.24;

  const minSpeedFloor = autoCruise ? 48 : 0;

  if (input.brake || handbrake) {
    const baseDecel = input.brake && handbrake
      ? PHYSICS_CONSTANTS.BRAKE_DECEL * 1.18
      : handbrake
        ? PHYSICS_CONSTANTS.BRAKE_DECEL * 0.78
        : PHYSICS_CONSTANTS.BRAKE_DECEL;
    const brakePower =
      baseDecel *
      perf.brakeMult *
      slipBrakePenalty *
      (physicsTier === 'realistic' ? 0.92 : 1.0);
    state.speedKmh = Math.max(minSpeedFloor, state.speedKmh - brakePower * clampedDt);
  } else if (input.throttle || state.isBoosting) {
    const slideDrag = state.rearGripLoss * 26;
    // Snappy 1st-gear low-end launch torque so accelerating from 0 MPH feels immediate & responsive
    const launchBoost = state.speedKmh < 85 ? 1.38 : 1.0;
    const pitRamAccelMult = (state.pitRamTimer ?? 0) > 0 ? 1.22 : 1.0;
    const accel =
      (gearSpec.accel * launchBoost +
        (state.isBoosting ? PHYSICS_CONSTANTS.BOOST_ACCEL_BONUS : 0) +
        (state.isDrafting ? 12 : 0) +
        state.flowTier * 3) *
      tierAccelMult *
      copAccelBonusMult *
      pitRamAccelMult *
      (options?.krillionAccelMult ?? 1.0) *
      Math.max(1, Math.min(1.25, options?.catchUpAccelMult ?? 1.0)) *
      perf.accelMult *
      (1 - state.rearGripLoss * 0.38);
    const headroom = Math.max(0.15, (topSpeed - state.speedKmh) / topSpeed);
    state.speedKmh = Math.max(
      minSpeedFloor,
      Math.min(topSpeed, state.speedKmh + (accel * (0.45 + headroom) - slideDrag) * clampedDt)
    );
  } else if (autoCruise) {
    const cruiseTarget = 192 + (state.isDrafting ? 10 : 0) + state.flowTier * 4;
    if (state.speedKmh < cruiseTarget) {
      state.speedKmh = Math.min(cruiseTarget, state.speedKmh + 22 * (1 - state.rearGripLoss * 0.5) * clampedDt);
    } else if (state.speedKmh > cruiseTarget) {
      state.speedKmh = Math.max(cruiseTarget, state.speedKmh - (PHYSICS_CONSTANTS.COAST_DECEL + state.rearGripLoss * 28) * clampedDt);
    }
  } else {
    // Manual throttle mode: releasing W smoothly coasts via engine braking + aero drag down to 0 MPH
    const coastRate =
      (state.speedKmh > 120 ? PHYSICS_CONSTANTS.COAST_DECEL * 1.15 : PHYSICS_CONSTANTS.COAST_DECEL + 8) +
      state.rearGripLoss * 24;
    const nextSpeed = Math.max(0, state.speedKmh - coastRate * clampedDt);
    state.speedKmh = nextSpeed < 0.35 ? 0 : nextSpeed;
  }

  // Diagonal Heading Steering Dynamics — smoothly turns the car's nose into the weave direction!
  // Losing rear grip reduces crisp steering bite while widening drift slip angle!
  const gripSteerAuthority = Math.max(0.45, 1 - state.rearGripLoss * 0.46);
  const steerRespMult = tierSteerMult * perf.handlingMult * gripSteerAuthority;
  const steerLerp = 1 - Math.exp(-PHYSICS_CONSTANTS.STEER_RESPONSE * steerRespMult * clampedDt);
  state.steerInput += (rawSteer - state.steerInput) * steerLerp;

  // Taper steering angle & lateral movement cleanly to 0 at standstill so a stopped car never slides sideways
  const speedSteerScale = autoCruise ? 1.0 : Math.min(1, state.speedKmh / 10);

  // Target diagonal heading angle in radians (~14.5° normal, up to ~28° in controlled handbrake drift)
  const handbrakeAngleBoost = handbrake ? 1.38 : 1.0 + state.rearGripLoss * 0.22;
  const maxHeadingRad =
    0.255 * Math.max(0.82, Math.min(1.18, perf.handlingMult)) * handbrakeAngleBoost * speedSteerScale;
  // Zero right-bias: when driving straight (steerInput === 0 & vx === 0), slideDir is strictly 0!
  const slideDir = Math.sign(state.steerInput || state.vx || 0);
  const slipOvershoot =
    state.tireSlip > 0.14 && slideDir !== 0
      ? slideDir * (state.tireSlip * 0.11 + state.rearGripLoss * 0.16) * speedSteerScale
      : 0;
  const targetHeading = state.steerInput * maxHeadingRad + slipOvershoot;
  const headingLerp = 1 - Math.exp(-(9.5 + perf.gripLevel * 4.2) * (1 - state.rearGripLoss * 0.42) * clampedDt);
  state.headingAngle += (targetHeading - state.headingAngle) * headingLerp;
  if ((rawSteer === 0 || speedSteerScale === 0) && Math.abs(state.headingAngle) < 0.0018 && state.rearGripLoss < 0.05) {
    state.headingAngle = 0;
  }

  // Lateral velocity driven cleanly by forward speed * sin(headingAngle) blended with crisp arcade agility
  const forwardMps = autoCruise
    ? Math.max(22, state.speedKmh * HIGHWAY_CONFIG.KMH_TO_MPS)
    : state.speedKmh * HIGHWAY_CONFIG.KMH_TO_MPS;
  const diagonalVx = Math.sin(state.headingAngle) * Math.min(68, forwardMps * 0.92);
  const maxVx =
    PHYSICS_CONSTANTS.STEER_MAX_VX *
    Math.max(0.86, Math.min(1.22, perf.handlingMult)) *
    (handbrake ? 1.12 : 1.0);
  const targetVx = Math.max(-maxVx, Math.min(maxVx, diagonalVx));

  // Lower grip, active tire slip, or heavy handbrake rearGripLoss makes the tail slide loosely!
  const gripResponse = Math.max(
    2.2,
    10.5 * perf.gripLevel * (1 - state.tireSlip * 0.42) * (1 - state.rearGripLoss * 0.58)
  );
  const vxLerp = 1 - Math.exp(-gripResponse * clampedDt);
  state.vx += (targetVx - state.vx) * vxLerp;
  if (rawSteer === 0 && Math.abs(state.vx) < 0.03 && state.rearGripLoss < 0.05) {
    state.vx = 0;
  }

  // Heavy handbrake over-use or hard-brake slip induces genuine fishtail oversteer wobble!
  if (state.rearGripLoss > 0.42) {
    const excessLoss = (state.rearGripLoss - 0.42) / 0.58;
    const fishtailFreq = 8.5 + excessLoss * 6.5;
    const fishtailForce =
      Math.sin(elapsedSec * fishtailFreq) *
      excessLoss *
      7.2 *
      (drivetrain === 'RWD' ? 1.25 : 0.85);
    state.vx += fishtailForce * clampedDt * 3.4;
    state.headingAngle += Math.sin(elapsedSec * fishtailFreq + 0.6) * excessLoss * 0.42 * clampedDt;
  } else if (state.tireSlip > 0.34 && input.brake && slideDir !== 0) {
    const fishtail = Math.sin(elapsedSec * 14) * state.tireSlip * 2.4 * (drivetrain === 'RWD' ? 1.2 : 0.8);
    state.vx += fishtail * clampedDt * 4.0;
  }

  // Subtle Dirty-Air aerodynamic buffeting when tucked directly behind a fast car at 165+ km/h
  if ((state.dirtyAirShake ?? 0) > 0.08 && state.speedKmh > 165) {
    state.vx += Math.sin(elapsedSec * 19.5) * (state.dirtyAirShake ?? 0) * 2.1 * clampedDt;
  }

  state.x += state.vx * clampedDt;

  // Dynamic variable-lane guardrail clamp, Oncoming Highway Median Separators, JCT Fork Divider, Construction Cones & Anti-Cheese Shoulder!
  const hazardOpts: RoadHazardOptions = {
    roadSplitsEnabled: options?.roadSplitsEnabled,
    constructionZonesEnabled: options?.constructionZonesEnabled,
  };
  const roadBounds = getRoadBoundsAtZ(state.z, mapId, hazardOpts);
  const medianOuterX = ONCOMING_MEDIAN_OUTER_X; // Center divider strip spans [-10.8, leftEdgeX]
  const oncomingOuterWallX = ONCOMING_OUTER_WALL_X; // Outer oncoming wall stays aligned at -18.0
  const minPlayerX = oncomingEnabled
    ? oncomingOuterWallX + PLAYER_DIMENSIONS.width * 0.5 + 0.06
    : roadBounds.leftEdgeX + PLAYER_DIMENSIONS.width * 0.5 + 0.04;
  const maxPlayerX = roadBounds.rightEdgeX - PLAYER_DIMENSIONS.width * 0.5 - 0.04;

  // Rough concrete/bollard center splitter ground between normal & oncoming highways:
  // kills NOS traction, heavily bogs speed down (~55 MPH max if camping), and shakes chassis so
  // players can cross decisively into oncoming lanes but NEVER boost down the empty median!
  const onMedianNow =
    oncomingEnabled &&
    state.x < roadBounds.leftEdgeX + 0.22 &&
    state.x > medianOuterX - 0.16;
  state.isOnMedian = onMedianNow;
  state.isOncomingLane = oncomingEnabled && state.x <= medianOuterX - 0.16;

  if (onMedianNow) {
    state.isBoosting = false;
    state.speedKmh = Math.max(minSpeedFloor, state.speedKmh - 148 * clampedDt);
    if (state.speedKmh > 96) {
      state.speedKmh += (86 - state.speedKmh) * (1 - Math.exp(-3.4 * clampedDt));
    }
    state.cleanStreakSec = Math.max(0, state.cleanStreakSec - 7.5 * clampedDt);
    state.tireSlip = Math.max(state.tireSlip, 0.48);
    state.scrapeSparks = Math.max(state.scrapeSparks, 0.72);
  }

  const rightClearance = maxPlayerX - state.x;
  const leftClearance = oncomingEnabled ? 99 : state.x - minPlayerX;
  const edgeClearance = Math.min(leftClearance, rightClearance);
  const onShoulderNow = antiCheese && !state.isOncomingLane && !onMedianNow && edgeClearance < 0.72;
  state.isOnShoulder = onShoulderNow;
  if (onShoulderNow) {
    state.shoulderCheeseSec += clampedDt;
    if (state.shoulderCheeseSec >= 3.0) {
      state.shoulderPenaltyCooldown = 3.0;
    }
  } else {
    state.shoulderCheeseSec = Math.max(0, state.shoulderCheeseSec - clampedDt * 2.5);
    if (state.shoulderPenaltyCooldown > 0) {
      state.shoulderPenaltyCooldown = Math.max(0, state.shoulderPenaltyCooldown - clampedDt);
    }
  }

  let hitGuardrail = false;
  if (state.x < minPlayerX) {
    state.x = minPlayerX;
    if (state.vx < -1.5) {
      hitGuardrail = true;
      state.scrapeSparks = 1;
      state.speedKmh = Math.max(autoCruise ? 90 : 0, state.speedKmh - 8);
      state.cleanStreakSec = Math.max(0, state.cleanStreakSec - 4);
    }
    state.vx = Math.max(0, state.vx * -0.25);
    state.headingAngle = Math.max(0, state.headingAngle * 0.3);
  } else if (state.x > maxPlayerX) {
    state.x = maxPlayerX;
    if (state.vx > 1.5) {
      hitGuardrail = true;
      state.scrapeSparks = 1;
      state.speedKmh = Math.max(autoCruise ? 90 : 0, state.speedKmh - 8);
      state.cleanStreakSec = Math.max(0, state.cleanStreakSec - 4);
    }
    state.vx = Math.min(0, state.vx * -0.25);
    state.headingAngle = Math.min(0, state.headingAngle * 0.3);
  }

  // Physical JCT Fork Concrete Gore Divider & Dynamic Construction Barrier (ALWAYS SOLID — zero phasing!)
  const hazClamp = clampCarOutsideRoadHazards(
    state.x,
    state.z,
    PLAYER_DIMENSIONS.width * 0.5,
    mapId,
    hazardOpts,
    state.vx
  );
  if (hazClamp.hitSeparator) {
    state.x = hazClamp.x;
    state.vx = hazClamp.vx;
    state.headingAngle *= 0.25;
    state.speedKmh = Math.max(autoCruise ? 76 : 0, state.speedKmh - 13);
    state.scrapeSparks = Math.max(state.scrapeSparks, 0.95);
    hitGuardrail = true;
    state.cleanStreakSec = Math.max(0, state.cleanStreakSec - 5);
  }

  // Visual diagonal yaw & suspension body roll (strictly 0 when straight!)
  const slipYawExtra =
    (state.tireSlip * 0.14 + state.rearGripLoss * 0.28) * Math.sign(state.headingAngle || state.vx || 0);
  const targetYaw = -(state.headingAngle * 0.98 + slipYawExtra);
  const targetRoll =
    state.vx * (physicsTier === 'realistic' ? 0.0105 : 0.0086) * (1 + state.tireSlip * 0.38 + state.rearGripLoss * 0.3);
  const rotLerp = 1 - Math.exp(-13.5 * clampedDt);
  state.yaw += (targetYaw - state.yaw) * rotLerp;
  state.bodyRoll += (targetRoll - state.bodyRoll) * rotLerp;
  if (rawSteer === 0 && Math.abs(state.yaw) < 0.0018 && state.rearGripLoss < 0.05) {
    state.yaw = 0;
  }
  if (rawSteer === 0 && Math.abs(state.bodyRoll) < 0.0015) {
    state.bodyRoll = 0;
  }

  // Advance forward distance (cosine projection keeps speed authentic during diagonal weaves)
  const forwardCos = Math.cos(Math.min(0.68, Math.abs(state.headingAngle)) * 0.55);
  const dz = state.speedKmh * HIGHWAY_CONFIG.KMH_TO_MPS * forwardCos * clampedDt;
  state.z += dz;

  // Hard solid collisions against median street light poles, gantry columns, bridge towers, overpass piers & toll columns!
  let hitPillar = false;
  let hitPillarKind: SolidPillarKind | null = null;
  if (oncomingEnabled && !state.passiveMode) {
    const pillarRes = resolveSolidPillarCollision(
      prevX,
      prevZ,
      state.x,
      state.z,
      state.vx,
      PLAYER_DIMENSIONS.width * 0.5,
      PLAYER_DIMENSIONS.length * 0.5,
      mapId,
      oncomingEnabled
    );
    if (pillarRes.hitPillar) {
      state.x = Math.max(minPlayerX, Math.min(maxPlayerX, pillarRes.x));
      state.z = pillarRes.z;
      state.vx = pillarRes.vx;
      state.headingAngle *= 0.2;
      state.isBoosting = false;
      if (pillarRes.headOn) {
        state.speedKmh = Math.max(28, Math.min(state.speedKmh * 0.32, 62));
        state.hitCooldown = Math.max(state.hitCooldown, 1.05);
        state.cleanStreakSec = 0;
      } else {
        state.speedKmh = Math.max(42, state.speedKmh - 34);
        state.hitCooldown = Math.max(state.hitCooldown, 0.55);
        state.cleanStreakSec = Math.max(0, state.cleanStreakSec - 6);
      }
      state.scrapeSparks = 1;
      hitGuardrail = true;
      hitPillar = true;
      hitPillarKind = pillarRes.pillarKind;
    }
  }

  state.distanceKm += Math.max(0, state.z - prevZ) / 1000;
  if (state.speedKmh > state.topSpeedKmh) {
    state.topSpeedKmh = state.speedKmh;
  }

  // Update gear & RPM
  const updatedDrivetrain = computeGearAndRpm(state.speedKmh, state.isBoosting);
  state.gear = updatedDrivetrain.gear;
  state.rpm = updatedDrivetrain.rpm;

  const shiftedUp = state.gear > prevGear;
  if (shiftedUp) {
    state.exhaustPopTimer = 0.22;
  }

  // Track lane changes for Lane Cut & Swerve Combo detection
  const newLane = xToLane(state.x);
  let laneChanged = false;
  let laneChangeDir = 0;
  if (newLane !== prevLane) {
    laneChanged = true;
    laneChangeDir = newLane > prevLane ? 1 : -1;
    state.currentLane = newLane;

    const sinceLast = elapsedSec - state.lastLaneChangeTime;
    if (sinceLast < 1.65 && state.lastLaneChangeDir !== 0 && laneChangeDir !== state.lastLaneChangeDir) {
      state.swerveChain = Math.min(5, state.swerveChain + 1);
    } else if (sinceLast >= 1.65) {
      state.swerveChain = 1;
    }
    state.lastLaneChangeTime = elapsedSec;
    state.lastLaneChangeDir = laneChangeDir;
  } else if (elapsedSec - state.lastLaneChangeTime > 1.8) {
    state.swerveChain = 0;
  }

  return {
    shiftedUp,
    hitGuardrail,
    hitPillar,
    hitPillarKind,
    laneChanged,
    laneChangeDir,
    flowTierUp,
    antiLagPop,
  };
}

export function updateSlipstreamDraft(
  player: PlayerPhysicsState,
  npcs: NpcVehicle[],
  remoteRacers: RemoteRacerState[] = [],
  selfId: string = '',
  dt: number = 0.016
): boolean {
  let drafting = false;
  let closestDraftDist = 999;

  if (player.speedKmh >= 150 && !player.isBraking) {
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      if (npc.isOncoming) continue;
      const dz = npc.z - player.z;
      if (dz > 5.2 && dz < 26 && Math.abs(npc.x - player.x) < 1.55) {
        drafting = true;
        if (dz < closestDraftDist) closestDraftDist = dz;
      }
    }
    for (let i = 0; i < remoteRacers.length; i++) {
      const r = remoteRacers[i];
      if (r.id === selfId || r.passiveMode || r.inLobby) continue;
      const dz = r.z - player.z;
      if (dz > 5.0 && dz < 30 && Math.abs(r.x - player.x) < 1.65) {
        drafting = true;
        if (dz < closestDraftDist) closestDraftDist = dz;
      }
    }
  }

  player.isDrafting = drafting;
  const clampedDt = Math.max(0.004, Math.min(0.1, dt));
  if (drafting) {
    player.slipstreamCharge = Math.min(1, (player.slipstreamCharge ?? 0) + clampedDt * 0.72);
    // Dirty air buffeting kicks in when tucked tight (< 14m) behind fast cars
    player.dirtyAirShake =
      closestDraftDist < 14.5 ? Math.min(1, (14.5 - closestDraftDist) / 9.0) : 0;
  } else {
    player.slipstreamCharge = Math.max(0, (player.slipstreamCharge ?? 0) - clampedDt * 0.55);
    player.dirtyAirShake = Math.max(0, (player.dirtyAirShake ?? 0) - clampedDt * 2.5);
  }
  return drafting;
}

/**
 * Automatic No Hesi Proximity Multiplier: driving within 34m of other players
 * multiplies your score (1.0 -> 1.5 -> 2.0 -> 2.5), disabled during Anti-Cheese Shoulder penalty!
 */
export function updateProximityMultiplier(
  player: PlayerPhysicsState,
  remoteRacers: RemoteRacerState[],
  selfId: string,
  antiCheeseEnabled: boolean = true
): void {
  if (antiCheeseEnabled && (player.shoulderCheeseSec >= 3.0 || player.shoulderPenaltyCooldown > 0)) {
    player.proximityCount = 0;
    player.proximityMult = 1.0;
    return;
  }
  let nearCount = 0;
  for (let i = 0; i < remoteRacers.length; i++) {
    const r = remoteRacers[i];
    if (r.id === selfId || r.passiveMode) continue;
    const dist = Math.hypot(r.x - player.x, r.z - player.z);
    if (dist <= 34) {
      nearCount += 1;
    }
  }
  player.proximityCount = nearCount;
  player.proximityMult = nearCount === 0 ? 1.0 : Math.min(2.5, 1.0 + nearCount * 0.5);
}

export interface SolidCollisionResult {
  collidedNpc: NpcVehicle | null;
  impactKind: 'rear' | 'side' | 'scrape' | 'bump' | null;
  impactSeverity: number; // 0..1 (light graze ~0.12, hard rear-end/head-on ~0.85..1.0)
}

export function getNpcMass(type: NpcVehicle['type']): number {
  switch (type) {
    case 'semi_truck':
      return 26.0;
    case 'bus':
      return 18.5;
    case 'box_truck':
    case 'flatbed_truck':
      return 13.5;
    case 'pickup':
    case 'ambulance':
      return 2.95;
    case 'suv':
    case 'van':
      return 2.45;
    case 'wagon':
      return 1.68;
    case 'muscle_classic':
      return 1.62;
    case 'sedan':
    case 'taxi':
      return 1.54;
    case 'coupe':
      return 1.34;
    case 'hatchback':
      return 1.24;
    case 'kei_car':
    case 'kei_truck':
      return 0.88;
    default:
      return 1.52;
  }
}

export function isImmovableHeavyVehicle(type: NpcVehicle['type']): boolean {
  return (
    type === 'semi_truck' ||
    type === 'bus' ||
    type === 'box_truck' ||
    type === 'flatbed_truck' ||
    type === 'van' ||
    type === 'ambulance'
  );
}

export const THIRD_PERSON_MAX_LOOK_YAW = Math.PI; // ±180° max rear look (no continuous 360° spin)
export const FIRST_PERSON_MAX_LOOK_YAW = Math.PI * 0.44; // ~±79° side-window glance only

/**
 * Mode-bounded Q/E camera look-around helper (Q = -1 look left, E = +1 look right).
 * - Third-person: clamps strictly at ±180° (stops looking straight back, never loops 360°).
 * - First-person: clamps strictly at ~±80° (left/right side-window glance only).
 * Smoothly returns to 0° forward when neither key is held.
 */
export function stepCockpitLookAngle(
  currentYaw: number,
  lookDir: -1 | 0 | 1,
  dt: number,
  maxYawRad: number = THIRD_PERSON_MAX_LOOK_YAW
): number {
  const clampedDt = Math.max(0, Math.min(0.1, dt));
  const limit = Math.max(0.1, Math.min(Math.PI, Math.abs(maxYawRad)));
  const boundedCurrent = Math.max(-limit, Math.min(limit, currentYaw));

  if (lookDir !== 0) {
    // Scale angular speed slightly so 1st-person side glance feels snappy while 3rd-person 180° sweep stays fluid
    const turnSpeed = limit <= Math.PI * 0.6 ? 4.4 : 3.25;
    const next = boundedCurrent - lookDir * turnSpeed * clampedDt;
    return Math.max(-limit, Math.min(limit, next));
  }

  const next = boundedCurrent * Math.exp(-8.5 * clampedDt);
  return Math.abs(next) < 0.002 ? 0 : next;
}

export function getRotatedNpcExtents(
  dims: { width: number; length: number },
  yaw: number
): { halfW: number; halfL: number } {
  const c = Math.abs(Math.cos(yaw));
  const s = Math.abs(Math.sin(yaw));
  return {
    halfW: (dims.width * c + dims.length * s) * 0.5,
    halfL: (dims.length * c + dims.width * s) * 0.5,
  };
}

export function resolveSolidCollisions(
  player: PlayerPhysicsState,
  npcs: NpcVehicle[],
  mapId: MapId = 'shuto_c1',
  oncomingEnabled: boolean = false,
  playerMassMult: number = 1.0,
  hazardOpts?: RoadHazardOptions
): SolidCollisionResult {
  let primaryNpc: NpcVehicle | null = null;
  let primaryKind: 'rear' | 'side' | 'scrape' | 'bump' | null = null;
  let primarySeverity = 0;
  const startX = player.x;
  const startZ = player.z;
  const impactedNpcIds = new Set<number>();

  const roadBounds = getRoadBoundsAtZ(player.z, mapId, hazardOpts);
  const minX = oncomingEnabled
    ? ONCOMING_OUTER_WALL_X + PLAYER_DIMENSIONS.width * 0.5 + 0.06
    : roadBounds.leftEdgeX + PLAYER_DIMENSIONS.width * 0.5 + 0.04;
  const maxX = roadBounds.rightEdgeX - PLAYER_DIMENSIONS.width * 0.5 - 0.04;

  // Slightly tighten effective half-width when diagonally angled so clean diagonal slices feel fair
  const diagSlack = Math.abs(player.headingAngle) * 0.14;
  const playerMass = 1.42 * Math.max(0.7, Math.min(1.5, playerMassMult));
  const boostFactor = player.isBoosting ? 1.28 : 1.0;

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      const dims = NPC_DIMENSIONS[npc.type];
      const npcExt = getRotatedNpcExtents(dims, npc.yaw);

      const halfW = Math.max(0.9, PLAYER_DIMENSIONS.width * 0.5 + npcExt.halfW - diagSlack);
      const halfL = PLAYER_DIMENSIONS.length * 0.5 + npcExt.halfL;

      const dx = player.x - npc.x;
      const dz = player.z - npc.z;
      const absDx = Math.abs(dx);
      const absDz = Math.abs(dz);

      if (absDx < halfW && absDz < halfL) {
        const penX = halfW - absDx;
        const penZ = halfL - absDz;
        const npcMass = getNpcMass(npc.type);
        const pitRamMassMult = (player.pitRamTimer ?? 0) > 0 ? 1.4 : 1.0;
        const effectivePlayerMass = playerMass * pitRamMassMult;
        const impulseRatio = effectivePlayerMass / (effectivePlayerMass + npcMass); // ~0.51 vs coupe, ~0.05 vs semi
        const isHeavyTruck = isImmovableHeavyVehicle(npc.type);
        const firstHitThisFrame = !impactedNpcIds.has(npc.id);
        impactedNpcIds.add(npc.id);

        const npcKickScale = isHeavyTruck
          ? 0
          : Math.max(0.08, impulseRatio * 1.15);
        const playerAbsorbScale = isHeavyTruck
          ? 1.15
          : Math.max(0.35, 1.0 - impulseRatio * 0.55);

        const npcSignedSpeed = npc.isOncoming ? -npc.speedKmh : npc.speedKmh;
        const closingKmh = Math.max(0, player.speedKmh - npcSignedSpeed);
        const lateralImpact = Math.abs(player.vx);
        // Quadratic speed-force scaling: slow touches NEVER launch cars, high-speed slams pack controlled momentum
        const speedForceFactor = Math.pow(Math.min(1.3, Math.max(0, closingKmh) / 150), 1.75);
        const latForceFactor = Math.pow(Math.min(1.25, lateralImpact / 13.5), 1.65);

        // Distinguish shallow side-by-side glancing graze vs rear-end/bumper crash vs heavy side-slam!
        const resolveAlongZ = penZ <= penX * 1.15;
        const isSideBySideGraze = !resolveAlongZ && absDz < halfL * 0.78;
        const isLightScrape =
          isSideBySideGraze &&
          !npc.isOncoming &&
          penX < 0.32 &&
          lateralImpact < 4.8 &&
          !player.isBoosting;

        if (isLightScrape) {
          // Realistic light paint-scrape: gentle nudge + sparks, does NOT fling NPC or trigger hazards!
          const pushDir = dx >= 0 ? 1 : -1;
          const targetX = npc.x + pushDir * (halfW + 0.03);
          player.x = Math.max(minX, Math.min(maxX, targetX));
          if (firstHitThisFrame) {
            player.vx = pushDir * Math.max(1.4, Math.min(3.4, lateralImpact * 0.38));
            player.speedKmh = Math.max(60, player.speedKmh - (2.4 + penX * 9.5));
            player.scrapeSparks = Math.max(player.scrapeSparks, 0.72);
            if (!isHeavyTruck) {
              const tinyKick = Math.min(0.95, (0.18 + latForceFactor * 0.9) * npcKickScale);
              npc.crashVx = (npc.crashVx ?? 0) - pushDir * tinyKick;
              npc.crashYawVel = (npc.crashYawVel ?? 0) + pushDir * (0.12 * npcKickScale);
              npc.crashSpinTimer = Math.max(npc.crashSpinTimer ?? 0, 0.14);
            }
          }

          if (!primaryNpc) {
            primaryNpc = npc;
            primaryKind = 'scrape';
            primarySeverity = Math.max(0.08, Math.min(0.24, (penX / 0.36) * 0.22));
          }
        } else if (resolveAlongZ) {
          // Rear-end or head-on impact: scaled quadratically by closing speed, boost & weight!
          // NEVER classify direct rear-end ramming as a paint scrape!
          const rawImpact = Math.min(1.25, speedForceFactor * boostFactor * 1.18);
          const isGentleBump = closingKmh < 22 && !player.isBoosting && !npc.isOncoming;
          const severity = isGentleBump
            ? Math.max(0.05, (closingKmh / 110) * 0.32)
            : Math.max(0.18, Math.min(1.0, rawImpact));
          const offCenter = Math.max(-1, Math.min(1, dx / Math.max(0.4, halfW)));
          const spinDir = offCenter === 0 ? (player.vx >= 0 ? 1 : -1) : Math.sign(offCenter);

          if (dz <= 0) {
            player.z = npc.z - halfL - 0.08;
            if (firstHitThisFrame) {
              const targetFollow = npc.isOncoming
                ? Math.max(34, player.speedKmh * (0.42 - impulseRatio * 0.14))
                : Math.min(
                    player.speedKmh,
                    Math.max(40, npc.speedKmh - 6 - (isHeavyTruck ? 18 : 0) + severity * 10 * impulseRatio)
                  );
              player.speedKmh = targetFollow;
            }
          } else {
            player.z = npc.z + halfL + 0.08;
            if (firstHitThisFrame) {
              player.speedKmh = Math.max(player.speedKmh, npc.speedKmh + 6);
            }
          }

          if (firstHitThisFrame) {
            if (isHeavyTruck) {
              // Heavy trucks, semi rigs, and buses stay 100% immovable on track — they never spin out or block roads!
              npc.crashVx = 0;
              npc.crashYawVel = 0;
              npc.crashSpinTimer = 0;
              npc.tunnelJackknife = false;
              npc.yaw = 0;
              player.isBoosting = false;
            } else if (isGentleBump) {
              // Light rear tap: gentle speed-scaled nudge without sending traffic flying or flashing hazards
              const gentleScale = Math.max(0.06, speedForceFactor * 1.5);
              npc.crashVx = (npc.crashVx ?? 0) - spinDir * 0.55 * gentleScale * npcKickScale * (0.4 + Math.abs(offCenter) * 0.6);
              npc.crashYawVel = (npc.crashYawVel ?? 0) + spinDir * 0.22 * gentleScale * npcKickScale;
              npc.crashSpinTimer = Math.max(npc.crashSpinTimer ?? 0, 0.14);
              if (!npc.isOncoming) {
                npc.speedKmh = Math.min(220, npc.speedKmh + closingKmh * 0.22 * impulseRatio);
              }
            } else {
              // Controlled high-speed impact: firm slide/spin without launching cars wildly across highway
              const lateralKick =
                -spinDir *
                Math.min(
                  6.8,
                  (0.45 + speedForceFactor * 5.6 * boostFactor) * npcKickScale * (0.35 + Math.abs(offCenter) * 0.75)
                );
              const spinRate =
                spinDir *
                Math.min(
                  3.8,
                  (0.55 + speedForceFactor * 5.2 * boostFactor) * npcKickScale * (0.45 + Math.abs(offCenter) * 0.7)
                );
              npc.crashVx = (npc.crashVx ?? 0) + lateralKick;
              npc.crashYawVel = (npc.crashYawVel ?? 0) + spinRate;
              npc.crashSpinTimer = Math.max(
                npc.crashSpinTimer ?? 0,
                Math.min(1.65, (0.45 + severity * 1.15) * Math.min(1.2, npcKickScale + 0.25))
              );
              if (severity >= 0.48 || npc.isOncoming) {
                npc.crashHazardTimer = Math.max(npc.crashHazardTimer ?? 0, 3.8);
              }
              if (!npc.isOncoming) {
                npc.speedKmh = Math.min(220, npc.speedKmh + closingKmh * (0.42 * impulseRatio) * boostFactor);
              } else {
                npc.speedKmh = Math.max(18, npc.speedKmh * (1 - 0.42 * impulseRatio));
              }
              player.isBoosting = false;
            }
          }

          player.scrapeSparks = Math.max(player.scrapeSparks, Math.min(1.0, 0.45 + severity * 0.6));
          if (!primaryNpc || severity > primarySeverity) {
            primaryNpc = npc;
            primaryKind = isGentleBump ? 'bump' : 'rear';
            primarySeverity = severity;
          }
        } else {
          // Side-swipe / door slam scaled quadratically by lateral velocity, closing speed, boost & mass!
          const pushDir = dx >= 0 ? 1 : -1;
          const speedContrib = Math.min(1.0, latForceFactor * 0.72 + speedForceFactor * 0.28);
          const severity = Math.max(0.06, Math.min(1.0, speedContrib * boostFactor));
          const isLightTap = penX < 0.36 && lateralImpact < 4.6 && !player.isBoosting && closingKmh < 36;

          const targetX = npc.x + pushDir * (halfW + 0.05);
          if (targetX >= minX && targetX <= maxX) {
            player.x = targetX;
            if (firstHitThisFrame) {
              player.vx = pushDir * Math.max(2.2, Math.min(8.5, lateralImpact * 0.5 * playerAbsorbScale));
            }
          } else {
            player.x = Math.max(minX, Math.min(maxX, targetX));
            player.z = npc.z - halfL - 0.06;
            if (firstHitThisFrame) {
              player.speedKmh = Math.min(player.speedKmh, Math.max(48, npc.speedKmh - 8));
            }
          }

          if (firstHitThisFrame) {
            player.speedKmh = Math.max(
              56,
              player.speedKmh * (1 - (0.04 + severity * 0.14 * playerAbsorbScale))
            );
            if (!isLightTap) {
              player.isBoosting = false;
            }
            player.scrapeSparks = Math.max(player.scrapeSparks, Math.min(1.0, 0.4 + severity * 0.6));

            if (isHeavyTruck) {
              // Immovable heavy truck/bus: zero spin, zero lateral slide
              npc.crashVx = 0;
              npc.crashYawVel = 0;
              npc.crashSpinTimer = 0;
              npc.tunnelJackknife = false;
              npc.yaw = 0;
            } else if (isLightTap) {
              npc.crashVx = (npc.crashVx ?? 0) - pushDir * Math.min(1.1, (0.25 + latForceFactor * 1.2) * npcKickScale);
              npc.crashYawVel = (npc.crashYawVel ?? 0) + pushDir * (0.14 + latForceFactor * 0.28) * npcKickScale;
              npc.crashSpinTimer = Math.max(npc.crashSpinTimer ?? 0, 0.18);
            } else {
              const latShove = Math.min(6.4, (0.65 + speedContrib * 5.2 * boostFactor) * npcKickScale);
              const spinRate = Math.min(3.4, (0.28 + speedContrib * 2.8 * boostFactor) * npcKickScale);
              npc.crashVx = (npc.crashVx ?? 0) - pushDir * latShove;
              npc.crashYawVel = (npc.crashYawVel ?? 0) + pushDir * spinRate;
              npc.crashSpinTimer = Math.max(
                npc.crashSpinTimer ?? 0,
                Math.min(1.45, (0.35 + severity * 1.0) * Math.min(1.15, npcKickScale + 0.22))
              );
              if (severity >= 0.46) {
                npc.crashHazardTimer = Math.max(npc.crashHazardTimer ?? 0, 3.2);
              }
            }
          }

          if (!primaryNpc || severity > primarySeverity) {
            primaryNpc = npc;
            primaryKind = isLightTap ? 'scrape' : 'side';
            primarySeverity = severity;
          }
        }

        // Hard post-collision road-separator clamp: neither player nor pushed NPC can EVER be shoved into a separator!
        const pClamp = clampCarOutsideRoadHazards(
          player.x,
          player.z,
          PLAYER_DIMENSIONS.width * 0.5,
          mapId,
          hazardOpts,
          player.vx
        );
        if (pClamp.hitSeparator) {
          player.x = pClamp.x;
          player.vx = pClamp.vx;
          if (Math.abs(player.x - npc.x) < halfW && Math.abs(player.z - npc.z) < halfL) {
            player.z = npc.z - halfL - 0.08;
            player.speedKmh = Math.min(player.speedKmh, Math.max(48, npc.speedKmh - 6));
          }
        }
        if (!npc.isOncoming && !isHeavyTruck) {
          const nClamp = clampCarOutsideRoadHazards(
            npc.x,
            npc.z,
            npcExt.halfW + 0.08,
            mapId,
            hazardOpts,
            npc.crashVx ?? 0
          );
          if (nClamp.hitSeparator) {
            npc.x = nClamp.x;
            npc.crashVx = nClamp.vx;
          }
        }
      }
    }
  }

  // Anti-teleport pileup clamp: never allow multi-car crash clusters to ping-pong or teleport player X/Z
  const maxShiftX = 1.45;
  const maxShiftZBack = 2.6;
  const maxShiftZFwd = 1.0;
  player.x = Math.max(minX, Math.min(maxX, Math.max(startX - maxShiftX, Math.min(startX + maxShiftX, player.x))));
  player.z = Math.max(startZ - maxShiftZBack, Math.min(startZ + maxShiftZFwd, player.z));
  const finalSepClamp = clampCarOutsideRoadHazards(
    player.x,
    player.z,
    PLAYER_DIMENSIONS.width * 0.5,
    mapId,
    hazardOpts,
    player.vx
  );
  if (finalSepClamp.hitSeparator) {
    player.x = finalSepClamp.x;
    player.vx = finalSepClamp.vx;
  }

  return {
    collidedNpc: primaryNpc,
    impactKind: primaryKind,
    impactSeverity: primarySeverity,
  };
}

export interface RivalRamResult {
  rammedRacer: RemoteRacerState | null;
  pushVxOnTarget: number;
  speedDropOnTarget: number;
  intensity: number;
}

export function isBlockedByNpcBetween(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  npcs: NpcVehicle[]
): boolean {
  if (npcs.length === 0) return false;
  const minX = Math.min(ax, bx) - 0.9;
  const maxX = Math.max(ax, bx) + 0.9;
  const minZ = Math.min(az, bz) - 1.3;
  const maxZ = Math.max(az, bz) + 1.3;
  const segDx = bx - ax;
  const segDz = bz - az;
  const lenSq = segDx * segDx + segDz * segDz;

  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    const dims = NPC_DIMENSIONS[npc.type];
    const npcExt = getRotatedNpcExtents(dims, npc.yaw);
    const halfW = npcExt.halfW;
    const halfL = npcExt.halfL;
    if (
      npc.x + halfW <= minX ||
      npc.x - halfW >= maxX ||
      npc.z + halfL <= minZ ||
      npc.z - halfL >= maxZ
    ) {
      continue;
    }
    if (lenSq < 0.001) continue;
    const t = Math.max(0, Math.min(1, ((npc.x - ax) * segDx + (npc.z - az) * segDz) / lenSq));
    const closestX = ax + segDx * t;
    const closestZ = az + segDz * t;
    if (
      Math.abs(npc.x - closestX) < halfW + PLAYER_DIMENSIONS.width * 0.34 &&
      Math.abs(npc.z - closestZ) < halfL + PLAYER_DIMENSIONS.length * 0.32
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Solid 2-pass physical car-to-car ramming between the local player and remote human players / AI bots!
 * Always resolves side-to-side & rear overlaps solidly (zero phasing!) and blocks hits through intervening NPCs.
 */
export function resolveRivalRamming(
  player: PlayerPhysicsState,
  remoteRacers: RemoteRacerState[],
  selfId: string,
  ramMass: number = 1.0,
  mapId: MapId = 'shuto_c1',
  oncomingEnabled: boolean = false,
  npcs: NpcVehicle[] = [],
  hazardOpts?: RoadHazardOptions
): RivalRamResult {
  if (player.passiveMode) {
    return { rammedRacer: null, pushVxOnTarget: 0, speedDropOnTarget: 0, intensity: 0 };
  }

  const roadBounds = getRoadBoundsAtZ(player.z, mapId, hazardOpts);
  const minX = oncomingEnabled
    ? ONCOMING_OUTER_WALL_X + PLAYER_DIMENSIONS.width * 0.5 + 0.06
    : roadBounds.leftEdgeX + PLAYER_DIMENSIONS.width * 0.5 + 0.04;
  const maxX = roadBounds.rightEdgeX - PLAYER_DIMENSIONS.width * 0.5 - 0.04;
  const halfW = PLAYER_DIMENSIONS.width + 0.08;
  const halfL = PLAYER_DIMENSIONS.length + 0.08;

  let result: RivalRamResult = {
    rammedRacer: null,
    pushVxOnTarget: 0,
    speedDropOnTarget: 0,
    intensity: 0,
  };

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < remoteRacers.length; i++) {
      const rival = remoteRacers[i];
      if (rival.id === selfId || rival.passiveMode) continue;

      const dx = player.x - rival.x;
      const dz = player.z - rival.z;
      const absDx = Math.abs(dx);
      const absDz = Math.abs(dz);

      if (absDx < halfW && absDz < halfL) {
        // Never allow players to ram/hit each other through a physical NPC vehicle sitting between them!
        if (isBlockedByNpcBetween(player.x, player.z, rival.x, rival.z, npcs)) {
          continue;
        }

        const penX = halfW - absDx;
        const penZ = halfL - absDz;
        const dirX = dx >= 0 ? 1 : -1;
        const massRatio = Math.max(0.65, Math.min(1.45, ramMass));
        const relSpeed = Math.abs(player.speedKmh - rival.speedKmh);
        const intensity = Math.max(0.35, Math.min(1.0, 0.35 + relSpeed / 95 + Math.abs(player.vx) / 16));

        let pushVxOnTarget = -dirX * (8.5 + intensity * 6.5) * massRatio;
        let speedDropOnTarget = (10 + intensity * 18) * massRatio;

        if (penX < penZ * 1.35) {
          // Solid side-to-side door slam!
          const isLightTouch = penX < 0.28 && Math.abs(player.vx) < 4.5;
          player.x = Math.max(minX, Math.min(maxX, rival.x + dirX * (halfW + 0.06)));
          player.vx = dirX * (isLightTouch ? 3.4 : Math.max(5.8, 8.2 / massRatio));
          player.speedKmh = Math.max(70, player.speedKmh - (isLightTouch ? 3 : (6 + intensity * 7) / massRatio));
          if (!isLightTouch) {
            player.tireSlip = Math.min(1, player.tireSlip + 0.32);
          }
        } else {
          // Solid rear / front shunt!
          if (dz <= 0) {
            player.z = rival.z - halfL - 0.08;
            player.speedKmh = Math.max(65, Math.min(player.speedKmh - 12 / massRatio, rival.speedKmh - 6));
            pushVxOnTarget = (player.vx >= 0 ? 1 : -1) * 5.8 * massRatio;
            speedDropOnTarget = -(8 + intensity * 10);
          } else {
            player.z = rival.z + halfL + 0.08;
            player.speedKmh = Math.min(350, player.speedKmh + 8);
            speedDropOnTarget = 16 * massRatio;
          }
        }

        player.scrapeSparks = 1.0;
        if (!result.rammedRacer && player.ramCooldown <= 0) {
          player.ramCooldown = 0.36;
          result = {
            rammedRacer: rival,
            pushVxOnTarget,
            speedDropOnTarget,
            intensity,
          };
        }
        const pClamp = clampCarOutsideRoadHazards(
          player.x,
          player.z,
          PLAYER_DIMENSIONS.width * 0.5,
          mapId,
          hazardOpts,
          player.vx
        );
        if (pClamp.hitSeparator) {
          player.x = pClamp.x;
          player.vx = pClamp.vx;
        }
      }
    }
  }

  return result;
}

export interface BotNpcCollisionTarget {
  x: number;
  z: number;
  speedKmh: number;
  yaw: number;
  targetLane?: number;
  laneTimer?: number;
  ramStunTimer?: number;
  isBraking: boolean;
}

/**
 * Authoritative solid bot-vs-NPC separation & crash physics so server bots NEVER phase through traffic
 * or ram humans cleanly through a blocking NPC vehicle!
 */
export function resolveBotVsNpcCollisions(
  bot: BotNpcCollisionTarget,
  npcs: NpcVehicle[],
  mapId: MapId = 'shuto_c1',
  oncomingEnabled: boolean = false,
  hazardOpts?: RoadHazardOptions
): NpcVehicle | null {
  const startBotX = bot.x;
  const startBotZ = bot.z;
  const roadBounds = getRoadBoundsAtZ(bot.z, mapId, hazardOpts);
  const minX = oncomingEnabled
    ? ONCOMING_OUTER_WALL_X + PLAYER_DIMENSIONS.width * 0.5 + 0.08
    : roadBounds.leftEdgeX + PLAYER_DIMENSIONS.width * 0.5 + 0.08;
  const maxX = roadBounds.rightEdgeX - PLAYER_DIMENSIONS.width * 0.5 - 0.08;

  let hitNpc: NpcVehicle | null = null;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      const dims = NPC_DIMENSIONS[npc.type];
      const npcExt = getRotatedNpcExtents(dims, npc.yaw);
      const halfW = PLAYER_DIMENSIONS.width * 0.5 + npcExt.halfW + 0.04;
      const halfL = PLAYER_DIMENSIONS.length * 0.5 + npcExt.halfL + 0.04;

      const dx = bot.x - npc.x;
      const dz = bot.z - npc.z;
      const absDx = Math.abs(dx);
      const absDz = Math.abs(dz);

      if (absDx < halfW && absDz < halfL) {
        const penX = halfW - absDx;
        const penZ = halfL - absDz;
        const npcMass = getNpcMass(npc.type);
        const impulseRatio = 1.42 / (1.42 + npcMass);
        const isHeavyTruck = isImmovableHeavyVehicle(npc.type);
        const npcKickScale = isHeavyTruck ? 0 : Math.max(0.06, impulseRatio * 1.15);
        const npcSignedSpeed = npc.isOncoming ? -npc.speedKmh : npc.speedKmh;
        const closingKmh = Math.max(0, bot.speedKmh - npcSignedSpeed);
        const resolveAlongZ =
          penZ <= penX * 1.12 || (absDx < halfW * 0.55 && absDz > halfL * 0.35);

        if (resolveAlongZ) {
          const severity = Math.max(0.14, Math.min(0.95, closingKmh / 145));
          const spinDir = dx === 0 ? 1 : Math.sign(dx);
          if (dz <= 0) {
            bot.z = npc.z - halfL - 0.06;
            bot.speedKmh = Math.max(52, Math.min(bot.speedKmh, Math.max(52, npc.speedKmh - 6)));
          } else {
            bot.z = npc.z + halfL + 0.06;
          }
          bot.isBraking = true;
          bot.ramStunTimer = Math.max(bot.ramStunTimer ?? 0, 0.55);

          if (isHeavyTruck) {
            npc.crashVx = 0;
            npc.crashYawVel = 0;
            npc.crashSpinTimer = 0;
            npc.tunnelJackknife = false;
            npc.yaw = 0;
          } else if (closingKmh > 26) {
            npc.crashVx = (npc.crashVx ?? 0) - spinDir * Math.min(5.5, (1.2 + severity * 3.8) * npcKickScale);
            npc.crashYawVel = (npc.crashYawVel ?? 0) + spinDir * Math.min(3.2, (0.65 + severity * 2.4) * npcKickScale);
            npc.crashSpinTimer = Math.max(
              npc.crashSpinTimer ?? 0,
              Math.min(1.15, (0.35 + severity * 0.75) * Math.min(1.05, npcKickScale + 0.2))
            );
            if (severity >= 0.45) {
              npc.crashHazardTimer = Math.max(npc.crashHazardTimer ?? 0, 3.2);
            }
          }
        } else {
          const pushDir = dx >= 0 ? 1 : -1;
          const pushedX = npc.x + pushDir * (halfW + 0.05);
          if (pushedX >= minX && pushedX <= maxX) {
            bot.x = pushedX;
          } else {
            bot.x = Math.max(minX, Math.min(maxX, pushedX));
            bot.z = npc.z - halfL - 0.06;
          }
          bot.targetLane = xToLane(bot.x);
          bot.laneTimer = 1.25;
          bot.yaw = pushDir * 0.12;
          bot.speedKmh = Math.max(68, bot.speedKmh * 0.9);
          bot.isBraking = true;

          if (isHeavyTruck) {
            npc.crashVx = 0;
            npc.crashYawVel = 0;
            npc.crashSpinTimer = 0;
            npc.tunnelJackknife = false;
            npc.yaw = 0;
          } else {
            npc.crashVx = (npc.crashVx ?? 0) - pushDir * Math.min(4.2, 1.4 * npcKickScale);
            npc.crashYawVel = (npc.crashYawVel ?? 0) + pushDir * Math.min(2.2, 0.7 * npcKickScale);
            npc.crashSpinTimer = Math.max(npc.crashSpinTimer ?? 0, 0.35);
          }
        }

        const bClamp = clampCarOutsideRoadHazards(
          bot.x,
          bot.z,
          PLAYER_DIMENSIONS.width * 0.5 + 0.06,
          mapId,
          hazardOpts,
          0
        );
        if (bClamp.hitSeparator) bot.x = bClamp.x;
        if (!npc.isOncoming && !isHeavyTruck) {
          const nClamp = clampCarOutsideRoadHazards(
            npc.x,
            npc.z,
            npcExt.halfW + 0.08,
            mapId,
            hazardOpts,
            npc.crashVx ?? 0
          );
          if (nClamp.hitSeparator) {
            npc.x = nClamp.x;
            npc.crashVx = nClamp.vx;
          }
        }

        if (!hitNpc) hitNpc = npc;
      }
    }
  }

  bot.x = Math.max(minX, Math.min(maxX, Math.max(startBotX - 1.5, Math.min(startBotX + 1.5, bot.x))));
  bot.z = Math.max(startBotZ - 7.5, Math.min(startBotZ + 1.2, bot.z));
  return hitNpc;
}

export interface RivalMotionState {
  smoothX: number;
  smoothZ: number;
  smoothYaw: number;
  smoothSpeedKmh: number;
  avoidOffsetX: number;
}

export function resolveRivalTrafficAvoidance(
  rival: RivalMotionState,
  targetX: number,
  npcs: NpcVehicle[],
  dt: number,
  mapId: MapId = 'shuto_c1',
  oncomingEnabled: boolean = false,
  hazardOpts?: RoadHazardOptions,
  otherRivals: Array<{ x: number; z: number }> = []
): void {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const road = getRoadBoundsAtZ(rival.smoothZ, mapId, hazardOpts);
  const minX = oncomingEnabled
    ? ONCOMING_OUTER_WALL_X + PLAYER_DIMENSIONS.width * 0.5 + 0.12
    : road.leftEdgeX + PLAYER_DIMENSIONS.width * 0.5 + 0.12;
  const maxX = road.rightEdgeX - PLAYER_DIMENSIONS.width * 0.5 - 0.12;

  let blockingNpc: NpcVehicle | null = null;
  let closestDz = Infinity;
  const desiredBaseX = Math.max(minX, Math.min(maxX, targetX));

  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    const dims = NPC_DIMENSIONS[npc.type];
    const npcExt = getRotatedNpcExtents(dims, npc.yaw);
    const halfL = PLAYER_DIMENSIONS.length * 0.5 + npcExt.halfL;
    const halfW = PLAYER_DIMENSIONS.width * 0.5 + npcExt.halfW;
    const dz = npc.z - rival.smoothZ;

    if (dz > -halfL - 1.5 && dz < 36 + halfL) {
      if (Math.abs(npc.x - (desiredBaseX + rival.avoidOffsetX)) < halfW + 0.5) {
        if (dz < closestDz) {
          closestDz = dz;
          blockingNpc = npc;
        }
      }
    }
  }

  let desiredAvoidX = 0;
  if (blockingNpc) {
    // Only consider immediate adjacent lanes (±1 lane from current X) so rivals never warp across multiple lanes!
    const curLaneApprox = Math.round((rival.smoothX + 7.2) / HIGHWAY_CONFIG.LANE_WIDTH);
    let bestLaneX = desiredBaseX;
    let bestScore = -Infinity;
    for (
      let lane = Math.max(road.activeMinLane, curLaneApprox - 1);
      lane <= Math.min(road.activeMaxLane, curLaneApprox + 1);
      lane++
    ) {
      const lx = laneToX(lane);
      let blocked = false;
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        const d = NPC_DIMENSIONS[n.type];
        const nExt = getRotatedNpcExtents(d, n.yaw);
        const dz = Math.abs(n.z - rival.smoothZ);
        if (dz < PLAYER_DIMENSIONS.length * 0.5 + nExt.halfL + 14) {
          if (Math.abs(n.x - lx) < PLAYER_DIMENSIONS.width * 0.5 + nExt.halfW + 0.45) {
            blocked = true;
            break;
          }
        }
      }
      if (!blocked) {
        for (let rIdx = 0; rIdx < otherRivals.length; rIdx++) {
          const other = otherRivals[rIdx];
          if (
            Math.abs(other.z - rival.smoothZ) < PLAYER_DIMENSIONS.length + 10 &&
            Math.abs(other.x - lx) < PLAYER_DIMENSIONS.width + 0.65
          ) {
            blocked = true;
            break;
          }
        }
      }
      if (!blocked) {
        const score = -Math.abs(lx - rival.smoothX) - Math.abs(lx - desiredBaseX) * 0.35;
        if (score > bestScore) {
          bestScore = score;
          bestLaneX = lx;
        }
      }
    }
    desiredAvoidX = bestLaneX - desiredBaseX;
  }

  const prevX = rival.smoothX;
  // Cap lateral steering velocity so client smoothing NEVER looks like instant teleporting across lanes
  const maxLatStep = 5.8 * clampedDt;
  const avoidDelta = desiredAvoidX - rival.avoidOffsetX;
  rival.avoidOffsetX += Math.sign(avoidDelta) * Math.min(Math.abs(avoidDelta), maxLatStep);

  const targetCombinedX = Math.max(minX, Math.min(maxX, desiredBaseX + rival.avoidOffsetX));
  const rawStepX = (targetCombinedX - rival.smoothX) * (1 - Math.exp(-6.5 * clampedDt));
  rival.smoothX += Math.sign(rawStepX) * Math.min(Math.abs(rawStepX), maxLatStep);

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      const dims = NPC_DIMENSIONS[npc.type];
      const npcExt = getRotatedNpcExtents(dims, npc.yaw);
      const halfW = PLAYER_DIMENSIONS.width * 0.5 + npcExt.halfW + 0.08;
      const halfL = PLAYER_DIMENSIONS.length * 0.5 + npcExt.halfL + 0.12;

      const dx = rival.smoothX - npc.x;
      const dz = rival.smoothZ - npc.z;
      const absDx = Math.abs(dx);
      const absDz = Math.abs(dz);

      if (absDx < halfW && absDz < halfL) {
        const penX = halfW - absDx;
        const penZ = halfL - absDz;

        if (penX < penZ * 1.1) {
          const dir = dx >= 0 ? 1 : -1;
          const pushedX = npc.x + dir * (halfW + 0.06);
          if (pushedX >= minX && pushedX <= maxX) {
            rival.smoothX = pushedX;
            rival.avoidOffsetX = pushedX - desiredBaseX;
          } else {
            const oppX = npc.x - dir * (halfW + 0.06);
            if (oppX >= minX && oppX <= maxX) {
              rival.smoothX = oppX;
              rival.avoidOffsetX = oppX - desiredBaseX;
            } else {
              rival.smoothZ = npc.z - halfL - 0.1;
              rival.smoothSpeedKmh = Math.min(rival.smoothSpeedKmh, npc.speedKmh);
            }
          }
        } else {
          if (dz <= 0) {
            rival.smoothZ = npc.z - halfL - 0.1;
            rival.smoothSpeedKmh = Math.min(rival.smoothSpeedKmh, npc.speedKmh);
          } else {
            rival.smoothZ = npc.z + halfL + 0.1;
          }
        }
      }
    }
  }

  rival.smoothX = Math.max(minX, Math.min(maxX, rival.smoothX));
  const rClamp = clampCarOutsideRoadHazards(
    rival.smoothX,
    rival.smoothZ,
    PLAYER_DIMENSIONS.width * 0.5 + 0.06,
    mapId,
    hazardOpts,
    0
  );
  if (rClamp.hitSeparator) {
    rival.smoothX = rClamp.x;
  }
  const latVel = clampedDt > 0.001 ? (rival.smoothX - prevX) / clampedDt : 0;
  const avoidYaw = Math.max(-0.14, Math.min(0.14, -latVel * 0.018));
  rival.smoothYaw += (avoidYaw - rival.smoothYaw) * (1 - Math.exp(-8.5 * clampedDt));
}

export function applyCollisionImpact(
  state: PlayerPhysicsState,
  npcX: number
): void {
  state.speedKmh = Math.max(60, state.speedKmh * 0.72);
  const pushDir = state.x >= npcX ? 1 : -1;
  state.vx = pushDir * 7.5;
  state.hitCooldown = 0.75;
  state.isBoosting = false;
  state.scrapeSparks = 1.0;
  // Reset clean-driving Flow State streak & Overcharge cap on collision
  state.cleanStreakSec = 0;
  state.flowTier = 0;
  state.flowProgress = 0;
  state.maxNos = 100;
  state.nos = Math.min(state.nos, 100);
}

export interface CatchUpBuffState {
  active: boolean;
  ratio: number;
  speedBonusKmh: number;
  accelMult: number;
  nosRegenMult: number;
  gapMeters: number;
}

/**
 * Pure stateless per-frame catch-up assist for trailing drivers (>280m behind leader while driving clean).
 * Strictly non-permanent: automatically fades to 0 once back within 280m of the pack or upon crashing.
 */
export function computeCatchUpBuff(
  enabled: boolean | undefined,
  player: Pick<
    PlayerPhysicsState,
    'z' | 'speedKmh' | 'cleanStreakSec' | 'hitCooldown' | 'passiveMode' | 'punctureTimer' | 'smokeBlindTimer' | 'empDisabledTimer'
  >,
  leaderZ: number | null
): CatchUpBuffState {
  if (!enabled || leaderZ === null || !Number.isFinite(leaderZ)) {
    return { active: false, ratio: 0, speedBonusKmh: 0, accelMult: 1, nosRegenMult: 1, gapMeters: 0 };
  }
  const gapMeters = Math.max(0, leaderZ - player.z);
  const cleanDrive =
    !player.passiveMode &&
    player.hitCooldown <= 0 &&
    player.cleanStreakSec >= 1.5 &&
    player.speedKmh >= 95 &&
    (player.punctureTimer ?? 0) <= 0 &&
    (player.smokeBlindTimer ?? 0) <= 0 &&
    (player.empDisabledTimer ?? 0) <= 0;
  if (!cleanDrive || gapMeters <= 280) {
    return {
      active: false,
      ratio: 0,
      speedBonusKmh: 0,
      accelMult: 1,
      nosRegenMult: 1,
      gapMeters: Math.round(gapMeters),
    };
  }
  const ratio = Math.min(1, (gapMeters - 280) / (1400 - 280));
  return {
    active: true,
    ratio,
    speedBonusKmh: Math.round(ratio * 18 * 10) / 10,
    accelMult: 1 + ratio * 0.14,
    nosRegenMult: 1 + ratio * 0.65,
    gapMeters: Math.round(gapMeters),
  };
}

