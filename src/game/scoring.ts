import {
  FLOW_TIER_LABELS,
  FlowTier,
  NPC_DIMENSIONS,
  NpcVehicle,
  PLAYER_DIMENSIONS,
  PlayerPhysicsState,
  ScorePopupEvent,
  ScoringState,
  kmhToMph,
} from './types';

export const SCORING_CONSTANTS = {
  MIN_NEAR_MISS_SPEED_KMH: 160,
  HIGH_SPEED_THRESHOLD_KMH: 225,
  NEAR_MISS_LAT_MARGIN: 1.38,
  EXTREME_LAT_MARGIN: 0.62,
  NEAR_MISS_Z_WINDOW: 3.4,
  LANE_CUT_Z_MIN: 0.8,
  LANE_CUT_Z_MAX: 9.5,
  COMBO_DECAY_SECONDS: 4.8,
  MAX_COMBO: 12.0,
  HAZARD_BONUS_MULT: 1.1,
  SPEED_TRAP_INTERVAL_M: 420,
  SPEED_TRAP_MIN_KMH: 200,
} as const;

export function createInitialScoringState(bestScore: number = 0): ScoringState {
  return {
    score: 0,
    bestScore,
    combo: 1.0,
    speedCombo: 1.0,
    maxCombo: 1.0,
    comboTimer: 0,
    closeCalls: 0,
    laneCuts: 0,
    collisions: 0,
    speedTrapsCleared: 0,
    rivalsOvertaken: 0,
    bustsCount: 0,
    nextSpeedTrapZ: SCORING_CONSTANTS.SPEED_TRAP_INTERVAL_M,
    nextCleanMilestoneSec: 15,
    activeBannerTitle: '',
    activeBannerSub: '',
    bannerTimer: 0,
    lastEventId: 0,
  };
}

export interface ScoringTickResult {
  events: ScorePopupEvent[];
  collidedNpc: NpcVehicle | null;
  nosGained: number;
  shouldShake: number;
  speedTrapFlash: boolean;
  scrapeTriggered: boolean;
}

export function checkNpcCollision(
  player: PlayerPhysicsState,
  npc: NpcVehicle
): boolean {
  const dims = NPC_DIMENSIONS[npc.type];
  const halfW = (PLAYER_DIMENSIONS.width + dims.width) * 0.5;
  const halfL = (PLAYER_DIMENSIONS.length + dims.length) * 0.5;
  return (
    Math.abs(player.x - npc.x) < halfW &&
    Math.abs(player.z - npc.z) < halfL
  );
}

export function evaluateTrafficScoring(
  player: PlayerPhysicsState,
  npcs: NpcVehicle[],
  scoring: ScoringState,
  dt: number,
  elapsedSec: number,
  laneChanged: boolean,
  preResolvedCollisionNpc: NpcVehicle | null = null,
  flowTierUp: FlowTier | 0 = 0,
  yieldedNpcs: NpcVehicle[] = [],
  impactKind: 'rear' | 'side' | 'scrape' | 'bump' | null = null
): ScoringTickResult {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const events: ScorePopupEvent[] = [];
  let collidedNpc: NpcVehicle | null = null;
  let nosGained = 0;
  let shouldShake = 0;
  let speedTrapFlash = false;
  let scrapeTriggered = false;

  const flowMult = 1 + (player.flowTier === 3 ? 0.5 : player.flowTier === 2 ? 0.3 : player.flowTier === 1 ? 0.15 : 0);
  const hazardMult = player.hazardsOn ? SCORING_CONSTANTS.HAZARD_BONUS_MULT : 1.0;
  const proxMult = Math.max(1.0, player.proximityMult || 1.0);
  const oncomingFlowMult = player.isOncomingLane ? 2.2 : 1.0;

  // Dual-Color No Hesi Purple Speed Combo (grows continuously above 215 km/h cleanly!)
  if (player.speedKmh >= 215 && player.hitCooldown <= 0) {
    const rate = player.speedKmh >= 260 ? 0.34 : 0.18;
    scoring.speedCombo = Math.min(5.0, Math.round((scoring.speedCombo + rate * clampedDt) * 100) / 100);
  } else if (player.speedKmh < 195) {
    scoring.speedCombo = Math.max(1.0, Math.round((scoring.speedCombo - 0.42 * clampedDt) * 100) / 100);
  }
  const speedBonusMult = 1 + (scoring.speedCombo - 1) * 0.25;

  // Passive high-speed flow score (> 180 km/h) with 2.2x ONCOMING adrenaline bonus!
  if (player.speedKmh > 180) {
    const speedFactor = (player.speedKmh - 170) / 100;
    const flowPoints =
      speedFactor * 36 * scoring.combo * speedBonusMult * proxMult * flowMult * oncomingFlowMult * clampedDt;
    scoring.score += flowPoints;
  }

  // Decay yellow close-call combo timer
  if (scoring.combo > 1.0) {
    scoring.comboTimer = Math.max(
      0,
      scoring.comboTimer - clampedDt / SCORING_CONSTANTS.COMBO_DECAY_SECONDS
    );
    if (scoring.comboTimer <= 0) {
      scoring.combo = 1.0;
    }
  }

  if (scoring.bannerTimer > 0) {
    scoring.bannerTimer = Math.max(0, scoring.bannerTimer - clampedDt);
  }

  // Flow State Tier-Up celebration & Overcharge NOS reward!
  if (flowTierUp > 0) {
    const tierName = FLOW_TIER_LABELS[flowTierUp];
    const bonusPts = Math.round((flowTierUp === 3 ? 2000 : flowTierUp === 2 ? 1200 : 600) * scoring.combo);
    scoring.score += bonusPts;
    scoring.activeBannerTitle = `${tierName}! +${bonusPts}`;
    scoring.activeBannerSub =
      flowTierUp === 3
        ? 'OVERCHARGE NOS 150% + SPEED BOOST!'
        : flowTierUp === 2
          ? 'OVERCHARGE NOS 130% UNLOCKED!'
          : 'CLEAN STREAK · FASTER NOS REGEN!';
    scoring.bannerTimer = 2.1;
    scoring.lastEventId += 1;
    events.push({
      id: scoring.lastEventId,
      kind: 'flow_bonus',
      label: `${tierName} +${bonusPts}`,
      sublabel: `MAX NOS ${player.maxNos}%`,
      points: bonusPts,
      worldX: player.x,
      worldZ: player.z + 5,
      createdAt: elapsedSec,
      accentColor: flowTierUp === 3 ? '#22d3ee' : '#a855f7',
    });
  }

  // Recurring Clean-Driving Milestone bonuses while staying untouchable!
  if (player.cleanStreakSec >= scoring.nextCleanMilestoneSec && player.hitCooldown <= 0) {
    const milestonePts = Math.round(1000 * flowMult * scoring.combo);
    scoring.score += milestonePts;
    scoring.nextCleanMilestoneSec += 15;
    nosGained += 25;
    scoring.lastEventId += 1;
    events.push({
      id: scoring.lastEventId,
      kind: 'flow_bonus',
      label: `UNTOUCHABLE +${milestonePts}`,
      sublabel: '+25 OVERCHARGE NOS',
      points: milestonePts,
      worldX: player.x,
      worldZ: player.z + 4,
      createdAt: elapsedSec,
      accentColor: '#38bdf8',
    });
  }

  // Highway Orbis Speed Trap Cameras every 420m!
  if (player.z >= scoring.nextSpeedTrapZ) {
    scoring.nextSpeedTrapZ += SCORING_CONSTANTS.SPEED_TRAP_INTERVAL_M;
    if (player.speedKmh >= SCORING_CONSTANTS.SPEED_TRAP_MIN_KMH && player.hitCooldown <= 0) {
      scoring.speedTrapsCleared += 1;
      const spd = Math.round(player.speedKmh);
      const mph = kmhToMph(player.speedKmh);
      const pts = Math.round((450 + (spd - 190) * 8) * scoring.combo * flowMult);
      scoring.score += pts;
      nosGained += 20;
      speedTrapFlash = true;
      scoring.activeBannerTitle = `ORBIS SPEED TRAP ${mph} MPH`;
      scoring.activeBannerSub = `+${pts} PTS · +20 NOS`;
      scoring.bannerTimer = 1.9;
      scoring.lastEventId += 1;
      events.push({
        id: scoring.lastEventId,
        kind: 'speed_trap',
        label: `SPEED TRAP ${mph} MPH +${pts}`,
        points: pts,
        worldX: player.x,
        worldZ: player.z + 6,
        createdAt: elapsedSec,
        accentColor: '#f8fafc',
      });
    }
  }

  // High-beam yield bonus popup when flashing [F] makes an NPC pull aside!
  for (let i = 0; i < yieldedNpcs.length; i++) {
    const yNpc = yieldedNpcs[i];
    const pts = Math.round(150 * scoring.combo);
    scoring.score += pts;
    scoring.lastEventId += 1;
    events.push({
      id: scoring.lastEventId,
      kind: 'yield',
      label: `TRAFFIC YIELDED +${pts}`,
      points: pts,
      worldX: yNpc.x,
      worldZ: yNpc.z,
      createdAt: elapsedSec,
      accentColor: '#7dd3fc',
    });
  }

  // Handle collision detected by solid physics solver (light side paint scrapes NEVER wipe combo!)
  const detectedHit =
    preResolvedCollisionNpc ??
    npcs.find((n) => checkNpcCollision(player, n)) ??
    null;

  if (detectedHit) {
    if (impactKind === 'scrape') {
      if ((player.scrapeCooldown ?? 0) <= 0 && player.hitCooldown <= 0) {
        player.scrapeCooldown = 1.35;
        scrapeTriggered = true;
        shouldShake = Math.max(shouldShake, 0.24);
        scoring.lastEventId += 1;
        events.push({
          id: scoring.lastEventId,
          kind: 'close_call',
          label: 'PAINT SCRAPE!',
          sublabel: 'COMBO SAVED',
          points: 0,
          worldX: (player.x + detectedHit.x) * 0.5,
          worldZ: player.z + 2.0,
          createdAt: elapsedSec,
          accentColor: '#fbbf24',
        });
      }
    } else if (impactKind === 'bump') {
      // Tiny low-speed rear bumper tap — no combo wipe and no Paint Scrape spam!
      if ((player.scrapeCooldown ?? 0) <= 0 && player.hitCooldown <= 0) {
        player.scrapeCooldown = 0.75;
        shouldShake = Math.max(shouldShake, 0.14);
      }
    } else {
      detectedHit.nearMissAwarded = true;
      detectedHit.laneCutAwarded = true;
      if (player.hitCooldown <= 0) {
        collidedNpc = detectedHit;
        player.scrapeCooldown = 1.1;
        scoring.collisions += 1;
        scoring.combo = 1.0;
        scoring.speedCombo = 1.0;
        scoring.comboTimer = 0;
        scoring.nextCleanMilestoneSec = 15;
        scoring.activeBannerTitle = 'COLLISION!';
        scoring.activeBannerSub = 'COMBO & FLOW RESET';
        scoring.bannerTimer = 1.4;
        scoring.lastEventId += 1;
        shouldShake = 1.0;

        events.push({
          id: scoring.lastEventId,
          kind: 'collision',
          label: 'IMPACT — COMBO LOST',
          points: 0,
          worldX: player.x,
          worldZ: player.z + 2.5,
          createdAt: elapsedSec,
          accentColor: '#ef4444',
        });
      }
    }
  }

  // Evaluate near misses and lane cuts
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    const dims = NPC_DIMENSIONS[npc.type];

    if (
      (!detectedHit || impactKind === 'scrape' || impactKind === 'bump') &&
      !npc.nearMissAwarded &&
      player.speedKmh > SCORING_CONSTANTS.MIN_NEAR_MISS_SPEED_KMH &&
      player.hitCooldown <= 0
    ) {
      const dz = player.z - npc.z;
      const halfL = (PLAYER_DIMENSIONS.length + dims.length) * 0.5;
      if (dz >= -halfL * 0.35 && dz <= halfL + SCORING_CONSTANTS.NEAR_MISS_Z_WINDOW) {
        const minClearLat = (PLAYER_DIMENSIONS.width + dims.width) * 0.5;
        const latGap = Math.abs(player.x - npc.x) - minClearLat;

        if (latGap >= 0 && latGap <= SCORING_CONSTANTS.NEAR_MISS_LAT_MARGIN) {
          npc.nearMissAwarded = true;
          scoring.closeCalls += 1;

          const isOncomingPass = Boolean(npc.isOncoming || player.isOncomingLane);
          const oncomingBonus = isOncomingPass ? 2.2 : 1.0;
          const isExtreme =
            isOncomingPass ||
            latGap <= SCORING_CONSTANTS.EXTREME_LAT_MARGIN ||
            player.speedKmh >= SCORING_CONSTANTS.HIGH_SPEED_THRESHOLD_KMH;

          const comboGain = isOncomingPass ? 0.8 : isExtreme ? 0.55 : 0.35;
          scoring.combo = Math.min(
            SCORING_CONSTANTS.MAX_COMBO,
            Math.round((scoring.combo + comboGain) * 10) / 10
          );
          scoring.maxCombo = Math.max(scoring.maxCombo, scoring.combo);
          scoring.comboTimer = 1.0;

          const basePts = isExtreme ? 400 : 250;
          const totalPts = Math.round(
            basePts * scoring.combo * speedBonusMult * proxMult * hazardMult * flowMult * oncomingBonus
          );
          scoring.score += totalPts;

          nosGained += isOncomingPass ? 24 : isExtreme ? 18 : 12;
          shouldShake = Math.max(shouldShake, isOncomingPass ? 0.38 : isExtreme ? 0.32 : 0.18);

          const isSwerve = player.swerveChain >= 2;
          const label = isOncomingPass
            ? `ONCOMING PASS +${totalPts}`
            : isExtreme
              ? `CLOSE CALL +${totalPts}`
              : `NEAR MISS +${totalPts}`;
          const sub = isOncomingPass
            ? 'ONCOMING 2.2x BONUS!'
            : isSwerve
              ? 'SWERVE COMBO!'
              : player.hazardsOn
                ? 'HAZARD BONUS +10%'
                : undefined;

          scoring.activeBannerTitle = label;
          scoring.activeBannerSub = sub ?? (isExtreme ? 'RAZOR THREAD!' : 'CLEAN PASS');
          scoring.bannerTimer = 1.75;
          scoring.lastEventId += 1;

          events.push({
            id: scoring.lastEventId,
            kind: isSwerve ? 'swerve_combo' : isExtreme ? 'extreme_call' : 'close_call',
            label,
            sublabel: sub,
            points: totalPts,
            worldX: (player.x + npc.x) * 0.5,
            worldZ: npc.z + 1.5,
            createdAt: elapsedSec,
            accentColor: isOncomingPass ? '#f43f5e' : isExtreme ? '#fb923c' : '#facc15',
          });
        }
      }
    }

    if (
      laneChanged &&
      !npc.laneCutAwarded &&
      player.speedKmh > SCORING_CONSTANTS.MIN_NEAR_MISS_SPEED_KMH &&
      player.hitCooldown <= 0
    ) {
      const dzAhead = player.z - npc.z;
      const sameLane = Math.abs(player.x - npc.x) < 1.9;
      if (
        sameLane &&
        dzAhead >= SCORING_CONSTANTS.LANE_CUT_Z_MIN &&
        dzAhead <= SCORING_CONSTANTS.LANE_CUT_Z_MAX
      ) {
        npc.laneCutAwarded = true;
        scoring.laneCuts += 1;
        scoring.combo = Math.min(
          SCORING_CONSTANTS.MAX_COMBO,
          Math.round((scoring.combo + 0.45) * 10) / 10
        );
        scoring.maxCombo = Math.max(scoring.maxCombo, scoring.combo);
        scoring.comboTimer = 1.0;

        const totalPts = Math.round(350 * scoring.combo * speedBonusMult * proxMult * hazardMult * flowMult);
        scoring.score += totalPts;
        nosGained += 16;

        scoring.activeBannerTitle = `LANE CUT +${totalPts}`;
        scoring.activeBannerSub =
          player.swerveChain >= 2 ? 'SWERVE COMBO!' : 'NO HESI CUT!';
        scoring.bannerTimer = 1.75;
        scoring.lastEventId += 1;

        events.push({
          id: scoring.lastEventId,
          kind: 'lane_cut',
          label: `LANE CUT +${totalPts}`,
          sublabel: player.swerveChain >= 2 ? 'SWERVE COMBO!' : undefined,
          points: totalPts,
          worldX: player.x,
          worldZ: player.z + 3.0,
          createdAt: elapsedSec,
          accentColor: '#38bdf8',
        });
      }
    }
  }

  if (nosGained > 0) {
    player.nos = Math.min(player.maxNos, player.nos + nosGained);
  }

  if (scoring.score > scoring.bestScore) {
    scoring.bestScore = Math.floor(scoring.score);
  }

  return {
    events,
    collidedNpc,
    nosGained,
    shouldShake,
    speedTrapFlash,
    scrapeTriggered,
  };
}
