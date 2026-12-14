import {
  CarTuningConfig,
  DEFAULT_TUNING_SLIDERS,
  DrivetrainMode,
  HIGHWAY_CONFIG,
  PLAYER_CAR_PRESETS,
  PlayerCarModel,
} from './types';

export interface TuningPartOption<T extends string> {
  id: T;
  label: string;
  pros: string;
  cons: string;
  topSpeedDelta: number; // km/h delta (strictly balanced, no glitchy OP speeds)
  accelMult: number; // multiplier delta around 0
  handlingMult: number; // steering responsiveness & agility delta
  gripDelta: number; // lateral & braking grip (-0.25..+0.25)
  brakeMult: number; // braking deceleration delta
  slipRiskDelta: number; // probability/intensity of hard-brake or sharp-steer slip
  massDelta: number; // ramming resistance delta (-0.25..+0.25)
  nosGainMult: number; // NOS charge rate delta
}

export const ENGINE_OPTIONS: TuningPartOption<CarTuningConfig['engine']>[] = [
  {
    id: 'stock',
    label: 'STOCK OEM',
    pros: 'Balanced power & predictable grip',
    cons: 'Standard top speed',
    topSpeedDelta: 0,
    accelMult: 0,
    handlingMult: 0,
    gripDelta: 0,
    brakeMult: 0,
    slipRiskDelta: 0,
    massDelta: 0,
    nosGainMult: 0,
  },
  {
    id: 'street_ecu',
    label: 'STAGE 1 ECU',
    pros: '+5 MPH top speed, +8% accel',
    cons: '-4% grip under hard throttle',
    topSpeedDelta: 8,
    accelMult: 0.08,
    handlingMult: -0.02,
    gripDelta: -0.04,
    brakeMult: 0,
    slipRiskDelta: 0.06,
    massDelta: 0,
    nosGainMult: 0.02,
  },
  {
    id: 'twin_turbo',
    label: 'TWIN TURBO KIT',
    pros: '+10 MPH top speed, +16% accel',
    cons: '-9% grip, heavier nose, higher NOS heat & wheel-slip',
    topSpeedDelta: 16,
    accelMult: 0.16,
    handlingMult: -0.06,
    gripDelta: -0.09,
    brakeMult: -0.04,
    slipRiskDelta: 0.14,
    massDelta: 0.04,
    nosGainMult: 0.04,
  },
  {
    id: 'wangan_build',
    label: 'WANGAN 800HP',
    pros: '+15 MPH top speed, +22% accel',
    cons: '-15% grip, slower turn-in, heavy braking slip & NOS heat',
    topSpeedDelta: 24,
    accelMult: 0.22,
    handlingMult: -0.11,
    gripDelta: -0.15,
    brakeMult: -0.08,
    slipRiskDelta: 0.24,
    massDelta: 0.06,
    nosGainMult: 0.05,
  },
];

export const SUSPENSION_OPTIONS: TuningPartOption<CarTuningConfig['suspension']>[] = [
  {
    id: 'stock',
    label: 'OEM SPRINGS',
    pros: 'Forgiving & stable over bumps',
    cons: 'Softer body roll on quick weaves',
    topSpeedDelta: 0,
    accelMult: 0,
    handlingMult: 0,
    gripDelta: 0,
    brakeMult: 0,
    slipRiskDelta: 0,
    massDelta: 0,
    nosGainMult: 0,
  },
  {
    id: 'coilovers',
    label: 'STREET COILOVERS',
    pros: '+12% crisp turn-in & +6% grip',
    cons: 'Slightly twitchier if braking while turning',
    topSpeedDelta: 1,
    accelMult: 0.02,
    handlingMult: 0.12,
    gripDelta: 0.06,
    brakeMult: 0.04,
    slipRiskDelta: 0.05,
    massDelta: 0,
    nosGainMult: 0,
  },
  {
    id: 'track_stiff',
    label: 'TRACK RIGID',
    pros: '+20% razor-sharp diagonal weave agility',
    cons: '-6% wet grip, snaps sideways under hard braking',
    topSpeedDelta: 2,
    accelMult: 0.03,
    handlingMult: 0.20,
    gripDelta: -0.06,
    brakeMult: 0.06,
    slipRiskDelta: 0.16,
    massDelta: -0.03,
    nosGainMult: 0.02,
  },
];

export const TIRE_OPTIONS: TuningPartOption<CarTuningConfig['tires']>[] = [
  {
    id: 'street',
    label: 'SPORT RADIAL',
    pros: 'All-weather rain balance',
    cons: 'Moderate peak cornering bite',
    topSpeedDelta: 0,
    accelMult: 0,
    handlingMult: 0,
    gripDelta: 0,
    brakeMult: 0,
    slipRiskDelta: 0,
    massDelta: 0,
    nosGainMult: 0,
  },
  {
    id: 'semi_slick',
    label: 'SEMI-SLICK R',
    pros: '+18% grip, +14% braking, resists tire slip',
    cons: '-4 MPH top speed from rolling drag',
    topSpeedDelta: -7,
    accelMult: 0.05,
    handlingMult: 0.08,
    gripDelta: 0.18,
    brakeMult: 0.14,
    slipRiskDelta: -0.22,
    massDelta: 0.02,
    nosGainMult: -0.04,
  },
  {
    id: 'drift_spec',
    label: 'DRIFT COMPOUND',
    pros: '+10% NOS recharge, wider diagonal slide angles',
    cons: '-14% grip, easily slips under heavy braking',
    topSpeedDelta: 3,
    accelMult: -0.02,
    handlingMult: 0.06,
    gripDelta: -0.14,
    brakeMult: -0.10,
    slipRiskDelta: 0.26,
    massDelta: 0,
    nosGainMult: 0.10,
  },
];

export const AERO_OPTIONS: TuningPartOption<CarTuningConfig['aero']>[] = [
  {
    id: 'balanced',
    label: 'STREET AERO',
    pros: 'Clean top speed & balanced stability',
    cons: 'No specialized downforce or drag bonus',
    topSpeedDelta: 0,
    accelMult: 0,
    handlingMult: 0,
    gripDelta: 0,
    brakeMult: 0,
    slipRiskDelta: 0,
    massDelta: 0,
    nosGainMult: 0,
  },
  {
    id: 'low_drag',
    label: 'WANGAN LOW-DRAG',
    pros: '+7 MPH top speed on long straights',
    cons: '-10% high-speed cornering grip & stability',
    topSpeedDelta: 11,
    accelMult: 0.03,
    handlingMult: -0.08,
    gripDelta: -0.10,
    brakeMult: -0.05,
    slipRiskDelta: 0.12,
    massDelta: -0.02,
    nosGainMult: 0,
  },
  {
    id: 'high_downforce',
    label: 'TIME ATTACK GT',
    pros: '+15% high-speed grip & planted braking',
    cons: '-6 MPH top speed from rear wing drag',
    topSpeedDelta: -9,
    accelMult: -0.02,
    handlingMult: 0.11,
    gripDelta: 0.15,
    brakeMult: 0.09,
    slipRiskDelta: -0.14,
    massDelta: 0.04,
    nosGainMult: 0,
  },
];

export const BRAKE_OPTIONS: TuningPartOption<CarTuningConfig['brakes']>[] = [
  {
    id: 'stock',
    label: 'OEM DISCS',
    pros: 'Smooth progressive braking',
    cons: 'Longer stopping distance above 150 MPH',
    topSpeedDelta: 0,
    accelMult: 0,
    handlingMult: 0,
    gripDelta: 0,
    brakeMult: 0,
    slipRiskDelta: 0,
    massDelta: 0,
    nosGainMult: 0,
  },
  {
    id: 'brembo_sport',
    label: '6-POT BREMBO',
    pros: '+18% stopping power, reliable modulation',
    cons: 'Slightly heavier front unsprung weight',
    topSpeedDelta: -1,
    accelMult: 0,
    handlingMult: -0.02,
    gripDelta: 0.02,
    brakeMult: 0.18,
    slipRiskDelta: 0.03,
    massDelta: 0.03,
    nosGainMult: 0,
  },
  {
    id: 'carbon_ceramic',
    label: 'CARBON CERAMIC',
    pros: '+30% bite & lighter rotors (+3% handling)',
    cons: 'Aggressive lock-up slip if braking mid-turn!',
    topSpeedDelta: 1,
    accelMult: 0.02,
    handlingMult: 0.03,
    gripDelta: 0,
    brakeMult: 0.30,
    slipRiskDelta: 0.18,
    massDelta: -0.03,
    nosGainMult: 0,
  },
];

export const WEIGHT_OPTIONS: TuningPartOption<CarTuningConfig['weight']>[] = [
  {
    id: 'stock',
    label: 'FULL INTERIOR',
    pros: 'Heavy ramming stability vs rivals & cops',
    cons: 'Standard acceleration & weight transfer',
    topSpeedDelta: 0,
    accelMult: 0,
    handlingMult: 0,
    gripDelta: 0,
    brakeMult: 0,
    slipRiskDelta: 0,
    massDelta: 0.10,
    nosGainMult: 0,
  },
  {
    id: 'stripped',
    label: 'STRIPPED CABIN',
    pros: '+8% accel, +8% weave agility, +6% braking',
    cons: '-12% ramming mass (easier to get bumped)',
    topSpeedDelta: 2,
    accelMult: 0.08,
    handlingMult: 0.08,
    gripDelta: 0.03,
    brakeMult: 0.06,
    slipRiskDelta: 0.04,
    massDelta: -0.12,
    nosGainMult: 0.02,
  },
  {
    id: 'carbon_shell',
    label: 'FULL CARBON TUB',
    pros: '+15% accel, +14% agility, +10% braking',
    cons: '-24% ramming mass & twitchy in crosswinds',
    topSpeedDelta: 4,
    accelMult: 0.15,
    handlingMult: 0.14,
    gripDelta: -0.02,
    brakeMult: 0.10,
    slipRiskDelta: 0.10,
    massDelta: -0.24,
    nosGainMult: 0.04,
  },
];

export interface ComputedCarPerformance {
  effectiveTopSpeedKmh: number;
  boostTopSpeedKmh: number;
  effectiveTopSpeedMph: number;
  boostTopSpeedMph: number;
  accelMult: number;
  handlingMult: number;
  gripLevel: number; // 0.45..1.35 (higher = tighter grip, less brake slip)
  brakeMult: number;
  slipSensitivity: number; // 0.10..1.0 (higher = easier to trigger tire slip when braking hard)
  ramMass: number; // 0.65..1.35 (higher = harder to push around in PvP/bot ramming)
  nosGainMult: number;
  nosDrainMult: number; // higher-power tunes consume NOS faster so upgrades aren't OP
  nosHeatMult: number; // higher-power tunes generate more engine heat under NOS
  // 0..100 UI estimation ratings + delta vs stock!
  ratings: {
    topSpeed: number;
    accel: number;
    handling: number;
    grip: number;
    braking: number;
    ramMass: number;
  };
  deltas: {
    topSpeedKmh: number;
    topSpeedMph: number;
    accel: number;
    handling: number;
    grip: number;
    braking: number;
    ramMass: number;
  };
}

export function createDefaultTuning(): CarTuningConfig {
  return {
    engine: 'stock',
    suspension: 'stock',
    tires: 'street',
    aero: 'balanced',
    brakes: 'stock',
    weight: 'stock',
    sliders: { ...DEFAULT_TUNING_SLIDERS },
  };
}

function findPart<T extends string>(
  list: TuningPartOption<T>[],
  id: T
): TuningPartOption<T> {
  return list.find((item) => item.id === id) ?? list[0];
}

/**
 * Pure balanced performance calculator with genuine trade-offs (strictly capped so no 1000mph glitches!).
 * When `forceStock === true` (Host set Lobby to STOCK), returns stock physics while preserving visual custom builds!
 */
export function computeCarPerformance(
  model: PlayerCarModel,
  tuning: CarTuningConfig | undefined,
  drivetrain: DrivetrainMode = 'AWD',
  forceStock: boolean = false
): ComputedCarPerformance {
  const preset = PLAYER_CAR_PRESETS[model] ?? PLAYER_CAR_PRESETS.jdm_sport_99;

  // Base chassis character (subtle, authentic JDM personality)
  const chassisBase = {
    gtr: { topSpeed: 266, accel: 1.03, handling: 1.0, grip: 1.04, brake: 1.0, mass: 1.08 },
    rx7: { topSpeed: 264, accel: 1.02, handling: 1.08, grip: 1.0, brake: 1.02, mass: 0.92 },
    nsx: { topSpeed: 265, accel: 1.01, handling: 1.06, grip: 1.05, brake: 1.04, mass: 0.96 },
    supra: { topSpeed: 270, accel: 1.04, handling: 0.95, grip: 0.97, brake: 0.98, mass: 1.06 },
    ae86: { topSpeed: 256, accel: 0.97, handling: 1.12, grip: 0.96, brake: 1.02, mass: 0.86 },
    evo: { topSpeed: 262, accel: 1.06, handling: 1.05, grip: 1.08, brake: 1.02, mass: 1.02 },
    f40: { topSpeed: 282, accel: 1.08, handling: 1.12, grip: 1.07, brake: 1.08, mass: 0.90 },
    cheetah: { topSpeed: 280, accel: 1.07, handling: 1.09, grip: 1.04, brake: 1.06, mass: 0.93 },
    jdm99: { topSpeed: 268, accel: 1.04, handling: 1.05, grip: 1.03, brake: 1.03, mass: 1.00 },
    kiri94: { topSpeed: 264, accel: 1.03, handling: 1.11, grip: 1.06, brake: 1.06, mass: 0.94 },
    lowpoly: { topSpeed: 260, accel: 1.00, handling: 1.09, grip: 1.00, brake: 1.01, mass: 0.89 },
    nfr90: { topSpeed: 267, accel: 1.03, handling: 1.06, grip: 0.98, brake: 1.00, mass: 0.97 },
    thunder96: { topSpeed: 274, accel: 1.06, handling: 0.98, grip: 0.99, brake: 1.01, mass: 1.15 },
  }[preset.style];

  const stockCalc = (t: CarTuningConfig, dtMode: DrivetrainMode) => {
    const eng = findPart(ENGINE_OPTIONS, t.engine);
    const sus = findPart(SUSPENSION_OPTIONS, t.suspension);
    const tir = findPart(TIRE_OPTIONS, t.tires);
    const aer = findPart(AERO_OPTIONS, t.aero);
    const brk = findPart(BRAKE_OPTIONS, t.brakes);
    const wgt = findPart(WEIGHT_OPTIONS, t.weight);
    const s = { ...DEFAULT_TUNING_SLIDERS, ...(t.sliders ?? {}) };

    // Normalized Forza slider offsets (-1..+1 around default midpoints)
    const fdN = (s.finalDrive - 50) / 50; // +1 = short gears (accel), -1 = tall gears (top speed)
    const suspN = (s.suspensionStiffness - 50) / 50; // +1 = stiff track, -1 = soft compliant
    const brkN = (s.brakePressure - 55) / 45; // +1 = high race bite, -1 = progressive
    const aeroN = (s.downforce - 50) / 50; // +1 = high downforce, -1 = low drag Wangan
    const diffN = (s.diffLock - 45) / 55; // +1 = locked drift diff, -1 = open stable
    const rideN = (s.rideHeight - 45) / 55; // -1 = slammed low CG, +1 = raised street

    // Genuine AWD vs RWD drivetrain engineering difference:
    // AWD: superior wet/cornering traction, harder launch acceleration, lower oversteer risk, slight drivetrain drag
    // RWD: higher straight-line top speed (less parasitic loss), livelier drift/weave angle, faster NOS buildup
    const driveTopMod = dtMode === 'RWD' ? 7 : -2;
    const driveGripMod = dtMode === 'AWD' ? 0.13 : -0.07;
    const driveAccelMod = dtMode === 'AWD' ? 0.09 : -0.03;
    const driveSlipMod = dtMode === 'RWD' ? 0.14 : -0.10;
    const driveNosMod = dtMode === 'RWD' ? 0.05 : 0.0;

    const sliderTopSpeedDelta = -fdN * 12 - aeroN * 10 - Math.max(0, rideN) * 2;
    const sliderAccelDelta = fdN * 0.14 - Math.max(0, aeroN) * 0.03;
    const sliderHandlingDelta = suspN * 0.14 + aeroN * 0.07 - rideN * 0.06;
    const sliderGripDelta = aeroN * 0.12 - suspN * 0.04 - rideN * 0.05 - Math.max(0, diffN) * 0.04;
    const sliderBrakeDelta = brkN * 0.18 + aeroN * 0.04;
    const sliderSlipDelta =
      suspN * 0.07 + brkN * 0.11 + diffN * 0.14 - aeroN * 0.08 + (rideN < -0.4 ? 0.05 : 0);
    const sliderNosDelta = Math.max(0, diffN) * 0.06;

    const topSpeedDelta =
      eng.topSpeedDelta +
      sus.topSpeedDelta +
      tir.topSpeedDelta +
      aer.topSpeedDelta +
      brk.topSpeedDelta +
      wgt.topSpeedDelta +
      sliderTopSpeedDelta;

    const effectiveTopSpeedKmh = Math.max(
      235,
      Math.min(308, chassisBase.topSpeed + driveTopMod + topSpeedDelta)
    );
    // Balanced NOS speed ceiling: diminishing boost delta on already-high-power tunes so upgraded NOS stays fair!
    const balancedBoostBonus = Math.max(22, Math.round(35 - Math.max(0, effectiveTopSpeedKmh - 266) * 0.32));
    const boostTopSpeedKmh = Math.min(334, effectiveTopSpeedKmh + balancedBoostBonus);

    const accelMult = Math.max(
      0.78,
      Math.min(
        1.48,
        chassisBase.accel +
          driveAccelMod +
          eng.accelMult +
          sus.accelMult +
          tir.accelMult +
          aer.accelMult +
          brk.accelMult +
          wgt.accelMult +
          sliderAccelDelta
      )
    );

    const handlingMult = Math.max(
      0.72,
      Math.min(
        1.48,
        chassisBase.handling +
          eng.handlingMult +
          sus.handlingMult +
          tir.handlingMult +
          aer.handlingMult +
          brk.handlingMult +
          wgt.handlingMult +
          sliderHandlingDelta
      )
    );

    const gripLevel = Math.max(
      0.52,
      Math.min(
        1.42,
        chassisBase.grip +
          driveGripMod +
          eng.gripDelta +
          sus.gripDelta +
          tir.gripDelta +
          aer.gripDelta +
          brk.gripDelta +
          wgt.gripDelta +
          sliderGripDelta
      )
    );

    const brakeMult = Math.max(
      0.75,
      Math.min(
        1.52,
        chassisBase.brake +
          eng.brakeMult +
          sus.brakeMult +
          tir.brakeMult +
          aer.brakeMult +
          brk.brakeMult +
          wgt.brakeMult +
          sliderBrakeDelta
      )
    );

    const slipSensitivity = Math.max(
      0.08,
      Math.min(
        0.96,
        0.32 +
          driveSlipMod +
          eng.slipRiskDelta +
          sus.slipRiskDelta +
          tir.slipRiskDelta +
          aer.slipRiskDelta +
          brk.slipRiskDelta +
          wgt.slipRiskDelta +
          sliderSlipDelta
      )
    );

    const ramMass = Math.max(
      0.65,
      Math.min(
        1.32,
        chassisBase.mass +
          eng.massDelta +
          sus.massDelta +
          tir.massDelta +
          aer.massDelta +
          brk.massDelta +
          wgt.massDelta
      )
    );

    const nosGainMult = Math.max(
      0.85,
      Math.min(
        1.22,
        1.0 +
          driveNosMod +
          eng.nosGainMult +
          sus.nosGainMult +
          tir.nosGainMult +
          aer.nosGainMult +
          brk.nosGainMult +
          wgt.nosGainMult +
          sliderNosDelta
      )
    );

    const nosDrainMult =
      t.engine === 'wangan_build'
        ? 1.24
        : t.engine === 'twin_turbo'
          ? 1.14
          : t.engine === 'street_ecu'
            ? 1.06
            : 1.0;
    const nosHeatMult =
      t.engine === 'wangan_build'
        ? 1.28
        : t.engine === 'twin_turbo'
          ? 1.16
          : t.engine === 'street_ecu'
            ? 1.07
            : 1.0;

    const toRating = (val: number, min: number, max: number) =>
      Math.round(Math.max(10, Math.min(100, ((val - min) / (max - min)) * 100)));

    return {
      effectiveTopSpeedKmh,
      boostTopSpeedKmh,
      effectiveTopSpeedMph: Math.round(effectiveTopSpeedKmh * HIGHWAY_CONFIG.KMH_TO_MPH),
      boostTopSpeedMph: Math.round(boostTopSpeedKmh * HIGHWAY_CONFIG.KMH_TO_MPH),
      accelMult,
      handlingMult,
      gripLevel,
      brakeMult,
      slipSensitivity,
      ramMass,
      nosGainMult,
      nosDrainMult,
      nosHeatMult,
      ratings: {
        topSpeed: toRating(effectiveTopSpeedKmh, 232, 310),
        accel: toRating(accelMult, 0.76, 1.48),
        handling: toRating(handlingMult, 0.72, 1.48),
        grip: toRating(gripLevel, 0.50, 1.42),
        braking: toRating(brakeMult, 0.75, 1.52),
        ramMass: toRating(ramMass, 0.65, 1.32),
      },
    };
  };

  const stockDrivetrain: DrivetrainMode = preset.style === 'gtr' || preset.style === 'evo' ? 'AWD' : 'RWD';
  const stock = stockCalc(createDefaultTuning(), stockDrivetrain);
  const active = stockCalc(
    forceStock ? createDefaultTuning() : tuning ?? createDefaultTuning(),
    forceStock ? stockDrivetrain : drivetrain
  );

  return {
    ...active,
    deltas: {
      topSpeedKmh: Math.round(active.effectiveTopSpeedKmh - stock.effectiveTopSpeedKmh),
      topSpeedMph:
        Math.round(active.effectiveTopSpeedKmh * HIGHWAY_CONFIG.KMH_TO_MPH) -
        Math.round(stock.effectiveTopSpeedKmh * HIGHWAY_CONFIG.KMH_TO_MPH),
      accel: active.ratings.accel - stock.ratings.accel,
      handling: active.ratings.handling - stock.ratings.handling,
      grip: active.ratings.grip - stock.ratings.grip,
      braking: active.ratings.braking - stock.ratings.braking,
      ramMass: active.ratings.ramMass - stock.ratings.ramMass,
    },
  };
}
