import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  GLB_MODEL_SPECS,
  bakeStaticSkinnedMeshes,
  computeNormalizedCarAnchor,
  evictUnusedGlbTemplates,
  getCachedGlbTemplateCount,
  resolveGlbKeyForCar,
  setProtectedGlbKeys,
  validateGlbBuffer,
} from './glbCarLoader';
import { evaluateMobileDevice } from '../utils/mobileDetect';
import {
  FIRST_PERSON_MAX_LOOK_YAW,
  THIRD_PERSON_MAX_LOOK_YAW,
  applyCollisionImpact,
  computeCatchUpBuff,
  computeFlowTier,
  createInitialPlayerState,
  getNpcMass,
  getRotatedNpcExtents,
  isImmovableHeavyVehicle,
  resolveBotVsNpcCollisions,
  resolveRivalRamming,
  resolveRivalTrafficAvoidance,
  resolveSolidCollisions,
  stepCockpitLookAngle,
  stepPlayerPhysics,
  updateProximityMultiplier,
} from './physics';
import { computeAdjacentLaneSafety } from './blindSpotRadar';
import { UNIFIED_MIRROR_SLICES, createMirroredSlicePlaneGeo } from './cockpitFactory';
import {
  StreetRivalAgent,
  resolveBotVsBotCollisions,
  stepStreetRivalBot,
} from './rivalAI';
import {
  ONCOMING_MEDIAN_CENTER_X,
  clampCarOutsideRoadHazards,
  getRoadBoundsAtZ,
  getRoadHazardAtZ,
  getSafeLaneRangeAtZ,
  getSolidMedianPillarsNearZ,
  isLaneBlockedByRoadHazard,
} from './roadLayout';
import {
  AI_COP_DIFFICULTY_PROFILES,
  AI_COP_HEADSTART_SEC,
  COP_BOT_MODELS,
  PVP_COP_HEADSTART_SEC,
  REAR_COP_FORMATION,
  ROBBER_JAMMER_COOLDOWN_SEC,
  ROBBER_JAMMER_DURATION_SEC,
  ROBBER_SMOKE_COOLDOWN_SEC,
  SPIKE_STRIP_PUNCTURE_SEC,
  buildRoadblockNpcs,
  buildSpikeStripHazard,
  checkSpikeStripHit,
  computeAiCopPursuitCommand,
  computeCopRamHpDamage,
  computeEscalatingHeatLevel,
  isPointInSmokeClouds,
  stepDynamicHeatState,
  stepHelicopterPursuit,
  stepRobberPursuitHp,
} from './pursuit';
import {
  CROWN_TAG_COOLDOWN_SEC,
  HEART_DAMAGE_COOLDOWN_SEC,
  applyHeartDamage,
  checkTollBarrierCross,
  clampMaxHearts,
  computeCrownHoldPointsPerSec,
  evaluateCrownSteal,
  getJctForkBranches,
  getTollGateBarriersAtZ,
  isHeartsEligibleMode,
  resolveJctForkBranch,
} from './modes';
import {
  KRILLION_QUESTIONS,
  KRILLION_TURN_DURATION_SEC,
  advanceKrillionTurn,
  buildLookupIndex,
  computeKrillionAutopilotInput,
  computeKrillionQuestionDurationSec,
  computeKrillionRoundDurationSec,
  damerauLevenshtein,
  evaluateKrillionOutcomes,
  pickKrillionBotAnswer,
  verifyKrillionAnswer,
} from './krillion';
import { SCORING_CONSTANTS, createInitialScoringState, evaluateTrafficScoring } from './scoring';
import { computeCarPerformance, createDefaultTuning } from './tuning';
import {
  countOccupiedLanesNearZ,
  createTrafficState,
  isHeavyVehicle,
  reconcileSyncedTraffic,
  seedInitialTraffic,
  spawnNpcAt,
  stepNpcChainCollisions,
  stepTrafficAI,
} from './trafficAI';
import {
  DEFAULT_GRAPHICS_SETTINGS,
  DEFAULT_ROOM_SETTINGS,
  HIGHWAY_CONFIG,
  MAP_ORDER,
  NPC_DIMENSIONS,
  NpcVehicleType,
  PLAYER_CAR_PRESETS,
  PLAYER_DIMENSIONS,
  PlayerCarModel,
  RemoteRacerState,
  SyncedNpcPacket,
  createDefaultCustomization,
  buildRoomInviteUrl,
  kmToMiles,
  kmhToMph,
  laneToX,
  packNpcTuple,
  roadElevationAtZ,
  unpackNpcTuple,
} from './types';
import { freezeStaticSubtree, mergeStaticGroupMeshes } from './meshOptimizer';
import { SoundEngine } from './soundEngine';
import { generateProceduralVehicleSpec } from './vehicleGenerator';
import { buildJdmPlayerCar, buildProceduralNpcVehicle, disposeVehicleRig } from './vehicleFactory';

function makeSeededRand(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('physics accelerates smoothly, shifts gears 1 through 6, and boosts with NOS', () => {
  const player = createInitialPlayerState();
  player.speedKmh = 45;
  player.gear = 1;
  player.nos = 80;

  let t = 0;
  for (let i = 0; i < 360; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: false, boost: i > 200 },
      1 / 60,
      t,
      false
    );
  }

  assert.ok(player.speedKmh > 250, `Expected high speed > 250 km/h, got ${player.speedKmh}`);
  assert.ok(player.gear >= 5, `Expected gear >= 5, got ${player.gear}`);
  assert.ok(player.nos < 80, `Expected NOS to drain while boosting, got ${player.nos}`);
  assert.ok(player.z > 200, `Expected significant forward travel, got ${player.z}`);
});

test('physics steering updates lateral position, drift yaw, and clamps at highway guardrails', () => {
  const player = createInitialPlayerState();
  let t = 0;
  let minYaw = 0;
  for (let i = 0; i < 120; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: true, boost: false },
      1 / 60,
      t,
      true
    );
    if (player.yaw < minYaw) minYaw = player.yaw;
  }

  assert.ok(player.x > 6.5 && player.x <= HIGHWAY_CONFIG.PLAYER_MAX_X + 0.05);
  assert.ok(minYaw < -0.05, `Steering right should produce negative yaw angle, got minYaw=${minYaw}`);
});

test('No Hesi scoring awards Close Call only above 160 km/h and recharges NOS', () => {
  const player = createInitialPlayerState();
  const scoring = createInitialScoringState(0);
  const traffic = createTrafficState();

  const npc = spawnNpcAt(traffic, 2, 20, 'sedan', makeSeededRand(42));
  player.x = npc.x + 2.35;
  player.z = npc.z + 1.2;
  player.speedKmh = 140;
  player.nos = 30;

  const slowRes = evaluateTrafficScoring(player, traffic.npcs, scoring, 1 / 60, 1.0, false);
  assert.equal(slowRes.events.length, 0, 'Must not award near miss below 160 km/h');
  assert.equal(scoring.closeCalls, 0);

  player.speedKmh = 235;
  const fastRes = evaluateTrafficScoring(player, traffic.npcs, scoring, 1 / 60, 1.1, false);
  assert.equal(fastRes.events.length, 1, 'Should award close call at 235 km/h');
  assert.equal(scoring.closeCalls, 1);
  assert.ok(scoring.combo > 1.0, 'Combo multiplier must increase');
  assert.ok(player.nos > 30, 'Near miss must recharge NOS');
});

test('solid 1:1 hitbox resolution prevents phasing through NPC cars even under sustained full throttle and hitCooldown', () => {
  const player = createInitialPlayerState();
  const scoring = createInitialScoringState(0);
  const traffic = createTrafficState();

  const truck = spawnNpcAt(traffic, 2, 12, 'box_truck', makeSeededRand(99));
  truck.speedKmh = 68;
  player.x = truck.x;
  player.z = 5.0;
  player.speedKmh = 240;

  const minClearZ = (PLAYER_DIMENSIONS.length + NPC_DIMENSIONS.box_truck.length) * 0.5;

  let t = 0;
  for (let frame = 0; frame < 45; frame++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: false, boost: true },
      1 / 60,
      t,
      false
    );
    truck.z += (truck.speedKmh / 3.6) * (1 / 60);
    const solid = resolveSolidCollisions(player, traffic.npcs);
    evaluateTrafficScoring(player, traffic.npcs, scoring, 1 / 60, t, false, solid.collidedNpc);

    assert.ok(
      player.z <= truck.z - minClearZ + 0.01,
      `Frame ${frame}: player phased into truck! player.z=${player.z.toFixed(2)}, truckRear=${(truck.z - minClearZ).toFixed(2)}`
    );
  }

  assert.ok(scoring.collisions >= 1, 'Collision must be recorded');
  assert.equal(scoring.combo, 1.0, 'Combo must reset on collision');
});

test('remote rival cars dodge and never phase through NPC traffic', () => {
  const traffic = createTrafficState();
  const rand = makeSeededRand(2026);
  const semi = spawnNpcAt(traffic, 2, 42, 'semi_truck', rand);
  semi.speedKmh = 62;

  const rival = {
    smoothX: laneToX(2),
    smoothZ: 10,
    smoothYaw: 0,
    smoothSpeedKmh: 225,
    avoidOffsetX: 0,
  };

  const halfW = (PLAYER_DIMENSIONS.width + NPC_DIMENSIONS.semi_truck.width) * 0.5;
  const halfL = (PLAYER_DIMENSIONS.length + NPC_DIMENSIONS.semi_truck.length) * 0.5;

  for (let frame = 0; frame < 90; frame++) {
    const dt = 1 / 60;
    rival.smoothZ += (rival.smoothSpeedKmh / 3.6) * dt;
    semi.z += (semi.speedKmh / 3.6) * dt;
    resolveRivalTrafficAvoidance(rival, laneToX(2), traffic.npcs, dt);

    const overlapped =
      Math.abs(rival.smoothX - semi.x) < halfW - 0.02 &&
      Math.abs(rival.smoothZ - semi.z) < halfL - 0.02;
    assert.equal(
      overlapped,
      false,
      `Frame ${frame}: rival phased through semi! rival=(${rival.smoothX.toFixed(2)},${rival.smoothZ.toFixed(2)}) semi=(${semi.x.toFixed(2)},${semi.z.toFixed(2)})`
    );
  }
});

test('dynamic variable-lane highway smoothly narrows from 5 to 4 to 3 lanes and expands back to 5', () => {
  const seenLaneCounts = new Set<number>();
  let prevLeft = getRoadBoundsAtZ(0).leftEdgeX;
  let prevRight = getRoadBoundsAtZ(0).rightEdgeX;

  for (let z = 0; z <= 2400; z += 10) {
    const b = getRoadBoundsAtZ(z);
    seenLaneCounts.add(b.laneCount);
    assert.ok(b.rightEdgeX > b.leftEdgeX + 8, 'Road must remain at least ~3 lanes wide');
    assert.ok(Math.abs(b.leftEdgeX - prevLeft) < 0.85, `Abrupt left wall jump at z=${z}`);
    assert.ok(Math.abs(b.rightEdgeX - prevRight) < 0.85, `Abrupt right wall jump at z=${z}`);
    prevLeft = b.leftEdgeX;
    prevRight = b.rightEdgeX;
  }

  assert.ok(seenLaneCounts.has(5), 'Must include 5-lane Wangan sections');
  assert.ok(seenLaneCounts.has(4), 'Must include 4-lane merge sections');
  assert.ok(seenLaneCounts.has(3), 'Must include 3-lane C1 pinch sections');
});

test('procedural vehicle generator creates diverse specs across all 16 archetypes', () => {
  const rand = makeSeededRand(777);
  const allTypes: NpcVehicleType[] = [
    'sedan',
    'hatchback',
    'kei_car',
    'kei_truck',
    'coupe',
    'muscle_classic',
    'wagon',
    'taxi',
    'van',
    'suv',
    'pickup',
    'ambulance',
    'box_truck',
    'flatbed_truck',
    'semi_truck',
    'bus',
  ];
  const uniqueColors = new Set<string>();
  const uniquePlates = new Set<string>();

  for (const t of allTypes) {
    const spec = generateProceduralVehicleSpec(t, rand);
    assert.equal(spec.type, t);
    assert.ok(spec.bodyHex.startsWith('#'));
    assert.match(spec.plateCode, /^\d{2}-\d{2}$/);
    uniqueColors.add(spec.bodyHex);
    uniquePlates.add(spec.plateCode);
  }

  assert.ok(uniqueColors.size >= 8, 'Generator should produce rich paint variety across 16 types');
  assert.ok(uniquePlates.size >= 14, 'Generator should produce unique Japanese plates');
});

test('clean high-speed driving unlocks Flow State tiers and 150% Overcharge NOS, resetting on crash', () => {
  const player = createInitialPlayerState();
  player.speedKmh = 210;
  player.nos = 90;

  let t = 0;
  let sawTier1 = false;
  let sawTier2 = false;
  let sawTier3 = false;

  // Drive cleanly at high speed for 32 simulated seconds
  for (let i = 0; i < 32 * 30; i++) {
    t += 1 / 30;
    const res = stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: false, boost: false },
      1 / 30,
      t,
      false
    );
    if (res.flowTierUp === 1) sawTier1 = true;
    if (res.flowTierUp === 2) sawTier2 = true;
    if (res.flowTierUp === 3) sawTier3 = true;
  }

  assert.equal(sawTier1, true, 'Should unlock Tier 1 IN THE ZONE');
  assert.equal(sawTier2, true, 'Should unlock Tier 2 FLOW STATE');
  assert.equal(sawTier3, true, 'Should unlock Tier 3 OVERDRIVE');
  assert.equal(player.flowTier, 3);
  assert.equal(player.maxNos, 150, 'OVERDRIVE must expand max NOS cap to 150%');
  assert.ok(player.nos > 105, `Clean driving should charge Overcharge NOS above 100%, got ${player.nos}`);
  assert.equal(computeFlowTier(35).topSpeedBonusKmh, 20);

  // Crashing resets Flow State & clamps NOS back to standard 100% cap
  applyCollisionImpact(player, player.x + 1.0);
  assert.equal(player.flowTier, 0);
  assert.equal(player.cleanStreakSec, 0);
  assert.equal(player.maxNos, 100);
  assert.ok(player.nos <= 100);
});

test('traffic AI signals blinkers BEFORE merging and yields when player flashes high beams', () => {
  const rand = makeSeededRand(999);
  const traffic = createTrafficState();
  seedInitialTraffic(traffic, 0, 'rush_hour', rand);

  assert.ok(traffic.npcs.length >= 10, 'Should seed dense traffic');

  for (const npc of traffic.npcs) {
    if (isHeavyVehicle(npc.type)) {
      const [minL, maxL] = getSafeLaneRangeAtZ(npc.z, 120);
      assert.ok(
        npc.lane === minL || npc.lane === maxL || npc.lane === 0 || npc.lane === 4,
        `Heavy vehicle ${npc.type} should stay in outer lanes, got lane ${npc.lane}`
      );
    }
    const [minL, maxL] = getSafeLaneRangeAtZ(npc.z, 120);
    const activeCount = maxL - minL + 1;
    assert.ok(
      countOccupiedLanesNearZ(traffic.npcs, npc.z, 12, minL, maxL) < activeCount,
      'Must always preserve at least one navigable weave lane'
    );
  }

  // Test High-Beam Yield: cooperative car within 44m headlight cone blinks FIRST, then merges aside!
  const yieldTraffic = createTrafficState();
  const aheadCar = spawnNpcAt(yieldTraffic, 2, 48, 'sedan', rand);
  aheadCar.lane = 2;
  aheadCar.targetLane = 2;
  aheadCar.x = laneToX(2);
  aheadCar.yieldWillingness = 0.25;

  // First step with highBeamsOn=true -> car should turn on blinker (signalDir != 0) while STILL in lane 2!
  const firstRes = stepTrafficAI(yieldTraffic, 15, 'normal', 1 / 30, rand, 220, laneToX(2), true);
  assert.notEqual(aheadCar.signalDir, 0, 'NPC must flash its turn signal before changing lanes');
  assert.ok(firstRes.yieldedNpcs.length >= 1, 'Yielded NPC should be reported for scoring feedback');

  // After ~1.5s of simulated time, the car finishes gliding into an adjacent lane
  for (let i = 0; i < 65; i++) {
    stepTrafficAI(yieldTraffic, 15, 'normal', 1 / 30, rand, 220, laneToX(2), true);
  }
  assert.notEqual(aheadCar.targetLane, 2, 'Yielding NPC should glide out of the player lane');
});

test('all 4 expressway maps have distinct 3D flyover elevation profiles and road architectural features', () => {
  const seenFeatures = new Set<string>();
  const peakElevations: Record<string, number> = {};

  for (const mapId of MAP_ORDER) {
    let maxY = -Infinity;
    let minY = Infinity;
    for (let z = 0; z <= 3200; z += 40) {
      const y = roadElevationAtZ(z, mapId);
      if (y > maxY) maxY = y;
      if (y < minY) minY = y;
      const b = getRoadBoundsAtZ(z, mapId);
      seenFeatures.add(b.feature);
    }
    peakElevations[mapId] = maxY - minY;
    assert.ok(maxY - minY > 8, `Map ${mapId} must have noticeable 3D elevation relief`);
  }

  assert.ok(
    peakElevations.rainbow_flyover > peakElevations.yokohane_tunnels,
    'Rainbow Skyway Flyover should have the tallest elevation swings'
  );
  assert.ok(seenFeatures.has('tunnel'), 'Maps must include neon tunnels');
  assert.ok(seenFeatures.has('suspension_bridge'), 'Maps must include suspension bridges');
  assert.ok(seenFeatures.has('overpass_crossing'), 'Maps must include crossing elevated flyways');
  assert.ok(seenFeatures.has('toll_plaza'), 'Maps must include ETC toll plazas');
});

test('anti-cheese shoulder penalty disables proximity multiplier after 3 seconds and enforces 3s cooldown', () => {
  const player = createInitialPlayerState();
  player.speedKmh = 210;
  player.z = 50;

  const nearbyRivals: RemoteRacerState[] = [
    {
      id: 'p2',
      slot: 2,
      name: 'RIVAL_A',
      carModel: 'rx7_yellow',
      role: 'racer',
      tagColor: '#fde047',
      isBot: false,
      isHost: false,
      x: 2.0,
      z: 62,
      speedKmh: 210,
      yaw: 0,
      isBraking: false,
      isBoosting: false,
      hazardsOn: false,
      sirenOn: false,
      passiveMode: false,
      score: 1000,
      combo: 2.0,
      busts: 0,
      lastUpdated: 0,
    },
    {
      id: 'p3',
      slot: 3,
      name: 'RIVAL_B',
      carModel: 'nsx_red',
      role: 'racer',
      tagColor: '#f43f5e',
      isBot: false,
      isHost: false,
      x: -1.5,
      z: 58,
      speedKmh: 215,
      yaw: 0,
      isBraking: false,
      isBoosting: false,
      hazardsOn: false,
      sirenOn: false,
      passiveMode: false,
      score: 1200,
      combo: 2.5,
      busts: 0,
      lastUpdated: 0,
    },
  ];

  // Clean in center lane -> Proximity Multiplier should be 2.0x (2 nearby racers)
  player.x = 0;
  updateProximityMultiplier(player, nearbyRivals, 'self', true);
  assert.equal(player.proximityCount, 2);
  assert.equal(player.proximityMult, 2.0);

  // Hug the right shoulder for 3.3 seconds -> triggers Anti-Cheese penalty
  let t = 0;
  for (let i = 0; i < 100; i++) {
    t += 1 / 30;
    player.x = 7.75; // right shoulder edge
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: true, boost: false },
      1 / 30,
      t,
      false,
      { antiCheeseShoulder: true }
    );
  }
  assert.ok(player.shoulderCheeseSec >= 3.0, 'Should record >3s of shoulder riding');
  updateProximityMultiplier(player, nearbyRivals, 'self', true);
  assert.equal(player.proximityMult, 1.0, 'Proximity multiplier must be disabled during shoulder cheese');

  // Return to center lane -> 3-second cooldown still keeps proximity disabled initially
  player.x = 0;
  stepPlayerPhysics(
    player,
    { throttle: true, brake: false, left: false, right: false, boost: false },
    1 / 30,
    t + 0.05,
    false,
    { antiCheeseShoulder: true }
  );
  assert.ok(player.shoulderPenaltyCooldown > 2.5, 'Must enforce 3s cooldown upon returning to traffic');
  updateProximityMultiplier(player, nearbyRivals, 'self', true);
  assert.equal(player.proximityMult, 1.0, 'Proximity must remain disabled during 3s cooldown');
});

test('reconcileSyncedTraffic smoothly syncs server traffic packets without duplicates or desync', () => {
  const traffic = createTrafficState();
  const packets: SyncedNpcPacket[] = [
    {
      id: 101,
      type: 'sedan',
      specSeed: 4001,
      lane: 2,
      targetLane: 2,
      x: 0,
      z: 80,
      speedKmh: 84,
      isBraking: false,
      signalDir: 0,
      yaw: 0,
    },
    {
      id: 102,
      type: 'box_truck',
      specSeed: 4002,
      lane: 4,
      targetLane: 4,
      x: laneToX(4),
      z: 120,
      speedKmh: 72,
      isBraking: true,
      signalDir: -1,
      yaw: 0.05,
    },
  ];

  reconcileSyncedTraffic(traffic, packets, 1 / 60);
  assert.equal(traffic.npcs.length, 2);
  assert.equal(traffic.npcs[0].id, 101);
  assert.equal(traffic.npcs[1].signalDir, -1);

  // Advance server packet smoothly and remove stale ID 101
  const nextPackets: SyncedNpcPacket[] = [
    {
      ...packets[1],
      z: 123,
      x: laneToX(4) - 0.8,
    },
  ];
  reconcileSyncedTraffic(traffic, nextPackets, 1 / 60);
  assert.equal(traffic.npcs.length, 1, 'Removed server NPCs should be pruned cleanly');
  assert.equal(traffic.npcs[0].id, 102);
  assert.ok(traffic.npcs[0].z > 120, 'Synced NPC Z should smoothly track server packet');
});

test('computeCarPerformance enforces balanced pros/cons trade-offs and Lobby forceStock parity', () => {
  const stock = computeCarPerformance('r32_blue', createDefaultTuning(), 'AWD', false);
  assert.equal(stock.deltas.topSpeedKmh, 0);

  const wangan = computeCarPerformance(
    'r32_blue',
    { ...createDefaultTuning(), engine: 'wangan_build', aero: 'low_drag' },
    'AWD',
    false
  );
  assert.ok(wangan.effectiveTopSpeedKmh > stock.effectiveTopSpeedKmh + 20, 'Wangan + low-drag must raise top speed');
  assert.ok(wangan.effectiveTopSpeedKmh <= 308, 'Top speed must remain capped against glitchy OP speeds');
  assert.ok(wangan.gripLevel < stock.gripLevel - 0.15, 'High-power low-drag must trade off grip');
  assert.ok(wangan.slipSensitivity > stock.slipSensitivity + 0.2, 'High-power low-drag must raise brake slip risk');

  const gripSpec = computeCarPerformance(
    'r32_blue',
    { ...createDefaultTuning(), tires: 'semi_slick', aero: 'high_downforce' },
    'AWD',
    false
  );
  assert.ok(gripSpec.gripLevel > stock.gripLevel + 0.2, 'Semi-slick + GT wing must strongly boost grip');
  assert.ok(gripSpec.effectiveTopSpeedKmh < stock.effectiveTopSpeedKmh, 'High downforce + slicks must cost top speed');

  const forcedStock = computeCarPerformance(
    'r32_blue',
    { ...createDefaultTuning(), engine: 'wangan_build', weight: 'carbon_shell' },
    'AWD',
    true
  );
  assert.equal(forcedStock.effectiveTopSpeedKmh, stock.effectiveTopSpeedKmh, 'forceStock must enforce stock parity');
  assert.equal(forcedStock.deltas.topSpeedKmh, 0);
});

test('diagonal headingAngle steering, hard-brake tireSlip, and C&R PvP headstart hold work cleanly', () => {
  const player = createInitialPlayerState();
  player.speedKmh = 240;

  let t = 0;
  for (let i = 0; i < 20; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: true, boost: false },
      1 / 60,
      t,
      false
    );
  }
  assert.ok(player.headingAngle > 0.05, 'Turning right should angle car diagonally to slice gaps');
  assert.ok(player.vx > 4.0, 'Diagonal heading should translate into crisp lateral velocity');

  // Slam brakes while steering at high speed -> triggers tireSlip!
  let peakSlip = 0;
  for (let i = 0; i < 30; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: false, brake: true, left: true, right: false, boost: false },
      1 / 60,
      t,
      false,
      { tuning: { ...createDefaultTuning(), tires: 'drift_spec', brakes: 'carbon_ceramic' } }
    );
    peakSlip = Math.max(peakSlip, player.tireSlip);
  }
  assert.ok(peakSlip > 0.2, `Hard braking mid-turn should induce tire slip (got ${peakSlip})`);

  // C&R PvP Player Cop headstart hold locks car at staging line
  const cop = createInitialPlayerState();
  cop.speedKmh = 120;
  for (let i = 0; i < 90; i++) {
    stepPlayerPhysics(
      cop,
      { throttle: true, brake: false, left: false, right: false, boost: true },
      1 / 60,
      i / 60,
      false,
      { headstartFrozen: true }
    );
  }
  assert.equal(cop.speedKmh, 0, 'Headstart frozen Player Cop must stay pinned at 0 km/h');
  assert.equal(cop.isBoosting, false);
});

test('anti-wall traffic guard guarantees an open lane even in midnight_jam and adaptive modes', () => {
  const rand = makeSeededRand(9001);
  for (const density of ['midnight_jam', 'adaptive'] as const) {
    const traffic = createTrafficState();
    seedInitialTraffic(traffic, 0, density, rand);

    let playerZ = 0;
    for (let step = 0; step < 260; step++) {
      playerZ += 3.2;
      stepTrafficAI(traffic, playerZ, density, 1 / 30, rand, 210, 0, false, {
        mapId: 'shuto_c1',
        trafficSpeed: 'adaptive',
      });
    }

    assert.ok(traffic.npcs.length >= 6, `${density} should populate healthy traffic`);
    for (const npc of traffic.npcs) {
      const [safeMinLane, safeMaxLane] = getSafeLaneRangeAtZ(npc.z, 60, 'shuto_c1');
      const totalActiveLanes = safeMaxLane - safeMinLane + 1;
      const occupied = countOccupiedLanesNearZ(traffic.npcs, npc.z, 15, npc.id);
      if (totalActiveLanes >= 3) {
        assert.ok(
          occupied < totalActiveLanes,
          `Traffic must never form an unpassable ${totalActiveLanes}-lane wall at z=${npc.z.toFixed(1)}`
        );
      }
    }
  }
});

test('adaptive traffic speed spawns diverse driver kinds and multi-player anchorZs populate distant clusters', () => {
  const rand = makeSeededRand(4242);
  const traffic = createTrafficState();
  for (let i = 0; i < 200; i++) {
    stepTrafficAI(traffic, 1200, 'adaptive', 1 / 30, rand, 200, 0, false, {
      mapId: 'all_in_one',
      trafficSpeed: 'adaptive',
      anchorZs: [100, 1200],
    });
  }

  const nearFirst = traffic.npcs.filter((n) => n.z > 80 && n.z < 520).length;
  const nearSecond = traffic.npcs.filter((n) => n.z > 1180 && n.z < 1620).length;
  assert.ok(nearFirst >= 3, `Expected synced traffic near distant player #1 (z=100), got ${nearFirst}`);
  assert.ok(nearSecond >= 3, `Expected synced traffic near distant player #2 (z=1200), got ${nearSecond}`);

  const driverKinds = new Set(traffic.npcs.map((n) => n.driverKind));
  assert.ok(driverKinds.size >= 2, `Adaptive traffic should create varied driver behaviors, got ${[...driverKinds].join(',')}`);
});

test('all_in_one Grand Tour map seamlessly traverses bridges, tunnels, flyovers, and toll plazas', () => {
  assert.ok(MAP_ORDER.includes('all_in_one'), 'all_in_one must be registered in MAP_ORDER');
  const features = new Set<string>();
  for (let z = 0; z < 4400; z += 45) {
    features.add(getRoadBoundsAtZ(z, 'all_in_one').feature);
  }
  assert.ok(features.has('tunnel'), 'Grand Tour should include tunnel segment');
  assert.ok(features.has('suspension_bridge'), 'Grand Tour should include suspension bridge');
  assert.ok(features.has('flyover_climb'), 'Grand Tour should include elevated flyover');
  assert.ok(features.has('toll_plaza'), 'Grand Tour should include Wangan toll plaza');
});

test('resolveRivalRamming resolves physical door-to-door slams and respects passiveMode ghosting', () => {
  const player = createInitialPlayerState();
  player.x = 0.4;
  player.z = 100;
  player.speedKmh = 230;
  player.vx = 5;

  const rival: RemoteRacerState = {
    id: 'rival-1',
    slot: 2,
    name: 'KAZU_GT',
    carModel: 'rx7_yellow',
    role: 'racer',
    tagColor: '#facc15',
    isBot: true,
    isHost: false,
    x: 1.1,
    z: 100.3,
    speedKmh: 210,
    yaw: 0,
    isBraking: false,
    isBoosting: false,
    hazardsOn: false,
    sirenOn: false,
    passiveMode: false,
    score: 500,
    combo: 1.5,
    busts: 0,
    lastUpdated: 0,
  };

  const res = resolveRivalRamming(player, [rival], 'self', 1.1, 'shuto_c1');
  assert.equal(res.rammedRacer?.id, 'rival-1', 'Overlapping non-passive rival should trigger physical ram');
  assert.ok(Math.abs(res.pushVxOnTarget) > 3, 'Ram must emit lateral shove impulse');
  assert.ok(Number.isFinite(player.x) && Number.isFinite(player.speedKmh), 'Player physics must stay finite');

  // Passive mode ghosts cleanly with zero ram hit
  player.passiveMode = true;
  player.ramCooldown = 0;
  player.x = 1.0;
  const ghostRes = resolveRivalRamming(player, [rival], 'self', 1.0, 'shuto_c1');
  assert.equal(ghostRes.rammedRacer, null, 'Passive mode must disable car-to-car ramming');
});

test('Spacebar handbrake initiates sharp drift, triggers progressive rear grip loss when held too long, and recovers smoothly', () => {
  const player = createInitialPlayerState();
  player.speedKmh = 235;

  // Short handbrake tap (0.25s) while steering right -> crisp drift yaw without full spinout
  let t = 0;
  for (let i = 0; i < 15; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: true, boost: false, handbrake: true },
      1 / 60,
      t,
      false
    );
  }
  assert.equal(player.isHandbraking, true);
  assert.ok(player.headingAngle > 0.1, `Short handbrake pull should kick tail into diagonal drift, got heading=${player.headingAngle.toFixed(3)}`);
  assert.ok(player.tireSlip > 0.25, `Handbrake should induce tire slip, got ${player.tireSlip.toFixed(3)}`);
  assert.ok(player.speedKmh < 235, 'Handbrake should scrub forward speed');

  // Keep holding handbrake too hard/too long (~1.4s more) -> rearGripLoss escalates significantly
  for (let i = 0; i < 85; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: true, boost: false, handbrake: true },
      1 / 60,
      t,
      false
    );
  }
  const peakGripLoss = player.rearGripLoss;
  assert.ok(peakGripLoss > 0.55, `Holding handbrake too long at speed must cause major rear grip loss, got ${peakGripLoss.toFixed(3)}`);
  assert.ok(player.handbrakeHoldSec > 1.5, `Expected handbrakeHoldSec > 1.5s, got ${player.handbrakeHoldSec.toFixed(2)}`);

  // Release handbrake and hold throttle -> rearGripLoss recovers cleanly toward 0
  for (let i = 0; i < 120; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: false, boost: false, handbrake: false },
      1 / 60,
      t,
      false
    );
  }
  assert.equal(player.isHandbraking, false);
  assert.ok(player.rearGripLoss < 0.05, `Releasing handbrake should smoothly recover rear traction, got ${player.rearGripLoss.toFixed(3)}`);
});

test('humanized NPC traffic exhibits organic off-center lane wander and varied driver headway without forming walls', () => {
  const rand = makeSeededRand(7331);
  const traffic = createTrafficState();
  seedInitialTraffic(traffic, 0, 'rush_hour', rand);

  const uniqueLaneBiases = new Set(traffic.npcs.map((n) => (n.laneBiasX ?? 0).toFixed(3)));
  const uniqueHeadways = new Set(traffic.npcs.map((n) => (n.headwayFactor ?? 1).toFixed(3)));
  assert.ok(uniqueLaneBiases.size >= 6, 'NPCs should have distinct personal off-center lane biases');
  assert.ok(uniqueHeadways.size >= 6, 'NPCs should have varied following headways');

  let playerZ = 0;
  for (let i = 0; i < 120; i++) {
    playerZ += 1.5;
    stepTrafficAI(traffic, playerZ, 'rush_hour', 1 / 30, rand, 180, 0, false, {
      mapId: 'shuto_c1',
      trafficSpeed: 'adaptive',
    });
  }

  const offRailCount = traffic.npcs.filter((n) => Math.abs(n.x - laneToX(n.lane)) > 0.04).length;
  assert.ok(
    offRailCount >= Math.floor(traffic.npcs.length * 0.5),
    `Expected majority of NPCs to drive organically off exact center rails (${offRailCount}/${traffic.npcs.length})`
  );
});

test('reconcileSyncedTraffic extrapolates 20Hz packets smoothly across 60Hz frames with zero backward rubberband jitter', () => {
  const traffic = createTrafficState();
  const packet: SyncedNpcPacket = {
    id: 501,
    type: 'coupe',
    specSeed: 9001,
    lane: 1,
    targetLane: 1,
    x: laneToX(1),
    z: 100,
    speedKmh: 96,
    isBraking: false,
    signalDir: 0,
    yaw: 0,
  };

  // Initial sync at age 0
  reconcileSyncedTraffic(traffic, [packet], 1 / 60, 0);
  let prevZ = traffic.npcs[0].z;

  // Simulate 4 consecutive 60Hz frames before the next 20Hz server snapshot arrives (same packet, growing packetAgeSec)
  for (let f = 1; f <= 4; f++) {
    const packetAgeSec = f / 60;
    reconcileSyncedTraffic(traffic, [packet], 1 / 60, packetAgeSec);
    const curZ = traffic.npcs[0].z;
    assert.ok(
      curZ > prevZ + 0.15 && curZ < prevZ + 1.5,
      `Frame ${f}: synced NPC must advance smoothly forward without backward jitter or teleporting (prev=${prevZ.toFixed(3)}, cur=${curZ.toFixed(3)})`
    );
    prevZ = curZ;
  }

  // Next 20Hz server packet arrives 50ms later (+1.33m) -> no sudden teleport jump
  const nextPacket: SyncedNpcPacket = {
    ...packet,
    z: packet.z + (packet.speedKmh / 3.6) * 0.05,
  };
  reconcileSyncedTraffic(traffic, [nextPacket], 1 / 60, 0);
  const afterNextZ = traffic.npcs[0].z;
  assert.ok(
    afterNextZ >= prevZ - 0.001 && afterNextZ < prevZ + 1.5,
    `New server packet must never pull NPC backward or jump violently (prev=${prevZ.toFixed(3)}, after=${afterNextZ.toFixed(3)})`
  );

  // Simulate a 0.8s slow-Wi-Fi packet stall: NPC must keep advancing smoothly forward instead of freezing/snapping
  let stallZ = afterNextZ;
  for (let f = 1; f <= 48; f++) {
    const age = f / 60;
    reconcileSyncedTraffic(traffic, [nextPacket], 1 / 60, age);
    const curZ = traffic.npcs[0].z;
    assert.ok(
      curZ > stallZ + 0.15 && curZ < stallZ + 1.5,
      `Slow-WiFi stall frame ${f}: NPC must keep driving smoothly (stallZ=${stallZ.toFixed(3)}, curZ=${curZ.toFixed(3)})`
    );
    stallZ = curZ;
  }
});

test('straight-line driving keeps zero yaw, zero lateral drift, and zero roll bias', () => {
  const player = createInitialPlayerState();
  let t = 0;
  for (let i = 0; i < 120; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: false, boost: i > 60 },
      1 / 60,
      t,
      false
    );
  }
  assert.equal(player.x, 0, 'Straight driving must stay dead center on X=0');
  assert.equal(player.vx, 0, 'Straight driving must have zero lateral velocity');
  assert.equal(player.yaw, 0, 'Straight driving must have strictly zero yaw tilt');
  assert.equal(player.bodyRoll, 0, 'Straight driving must have strictly zero body roll');
});

test('Forza tuning sliders and AWD vs RWD drivetrain create distinct measurable performance trade-offs', () => {
  const baseTuning = createDefaultTuning();
  const awd = computeCarPerformance('r32_blue', baseTuning, 'AWD', false);
  const rwd = computeCarPerformance('r32_blue', baseTuning, 'RWD', false);

  assert.ok(rwd.effectiveTopSpeedKmh > awd.effectiveTopSpeedKmh, 'RWD must have higher top speed than AWD');
  assert.ok(rwd.nosGainMult > awd.nosGainMult, 'RWD must build NOS faster than AWD');
  assert.ok(awd.gripLevel > rwd.gripLevel, 'AWD must have stronger wet/weave grip than RWD');
  assert.ok(awd.accelMult > rwd.accelMult, 'AWD must accelerate harder off the line than RWD');

  const tallGears = computeCarPerformance(
    'r32_blue',
    { ...baseTuning, sliders: { ...baseTuning.sliders!, finalDrive: 0, downforce: 0 } },
    'AWD',
    false
  );
  const shortGears = computeCarPerformance(
    'r32_blue',
    { ...baseTuning, sliders: { ...baseTuning.sliders!, finalDrive: 100, downforce: 100 } },
    'AWD',
    false
  );

  assert.ok(
    tallGears.effectiveTopSpeedKmh > shortGears.effectiveTopSpeedKmh + 8,
    'Tall finalDrive + low downforce must significantly raise top speed'
  );
  assert.ok(
    shortGears.accelMult > tallGears.accelMult && shortGears.gripLevel > tallGears.gripLevel,
    'Short finalDrive + high downforce must boost acceleration and cornering grip'
  );
});

test('light side-scrape preserves combo and momentum while heavy crash spins out NPC realistically', () => {
  const rand = makeSeededRand(5150);
  const traffic = createTrafficState();
  const scoring = createInitialScoringState(0);
  scoring.combo = 4.5;
  scoring.comboTimer = 1.0;

  // 1) Shallow light paint scrape while needling past a sedan
  const npc1 = spawnNpcAt(traffic, 2, 100, 'sedan', rand);
  npc1.x = 0;
  npc1.speedKmh = 95;
  const player = createInitialPlayerState();
  player.z = 100.2;
  player.speedKmh = 220;
  player.vx = 2.0;
  const halfW = (PLAYER_DIMENSIONS.width + NPC_DIMENSIONS.sedan.width) * 0.5;
  player.x = npc1.x + halfW - 0.16; // 16cm shallow graze

  const scrapeRes = resolveSolidCollisions(player, traffic.npcs, 'shuto_c1', false);
  assert.equal(scrapeRes.impactKind, 'scrape', 'Shallow side graze must classify as light scrape');
  assert.ok(player.speedKmh > 205, `Light scrape must not dead-stop player (got ${player.speedKmh})`);

  const scoreAfterScrape = evaluateTrafficScoring(
    player,
    traffic.npcs,
    scoring,
    1 / 60,
    2.0,
    false,
    scrapeRes.collidedNpc,
    0,
    [],
    scrapeRes.impactKind
  );
  assert.equal(scoreAfterScrape.collidedNpc, null, 'Light scrape must not trigger heavy collision wipe');
  assert.ok(scoring.combo >= 4.0, `Light scrape must preserve combo (got ${scoring.combo})`);

  // 2) Heavy high-speed rear-end crash -> launches NPC into realistic spin-out
  const npc2 = spawnNpcAt(traffic, 3, 200, 'coupe', rand);
  npc2.x = laneToX(3);
  npc2.speedKmh = 80;
  player.x = npc2.x + 0.45;
  player.z = npc2.z - ((PLAYER_DIMENSIONS.length + NPC_DIMENSIONS.coupe.length) * 0.5 - 0.45);
  player.speedKmh = 250;

  const heavyRes = resolveSolidCollisions(player, traffic.npcs, 'shuto_c1', false);
  assert.equal(heavyRes.impactKind, 'rear', 'High-speed rear slam must classify as rear crash');
  assert.ok((npc2.crashSpinTimer ?? 0) > 1.0, 'Struck NPC must enter active spin-out timer');
  assert.ok(Math.abs(npc2.crashYawVel ?? 0) > 1.5, 'Struck NPC must gain angular spin velocity');

  const yawBefore = npc2.yaw;
  stepTrafficAI(traffic, player.z, 'normal', 1 / 30, rand, player.speedKmh, player.x, false);
  assert.notEqual(npc2.yaw, yawBefore, 'Traffic AI step must animate NPC crash spin yaw');
});

test('solid side-to-side rival ramming never phases through bots even during ramCooldown', () => {
  const player = createInitialPlayerState();
  player.z = 250;
  player.speedKmh = 225;
  player.vx = 6.5;
  player.ramCooldown = 0.28; // Active cooldown from a previous hit

  const bot: RemoteRacerState = {
    id: 'bot-solid',
    slot: 3,
    name: 'APEX_99',
    carModel: 'nsx_red',
    role: 'racer',
    tagColor: '#c084fc',
    isBot: true,
    isHost: false,
    x: 0.0,
    z: 250.2,
    speedKmh: 215,
    yaw: 0,
    isBraking: false,
    isBoosting: false,
    hazardsOn: false,
    sirenOn: false,
    passiveMode: false,
    score: 800,
    combo: 1.5,
    busts: 0,
    lastUpdated: 0,
  };

  player.x = -0.8; // Overlapping bot from the left side
  resolveRivalRamming(player, [bot], 'self', 1.0, 'shuto_c1', false);
  const minSepX = PLAYER_DIMENSIONS.width + 0.08;
  assert.ok(
    Math.abs(player.x - bot.x) >= minSepX - 0.01,
    `Player must stay solidly outside bot hitbox even during ramCooldown (dx=${Math.abs(player.x - bot.x).toFixed(3)}, min=${minSepX.toFixed(3)})`
  );
});

test('oncoming 2-lane highway spawns wrong-way traffic, awards 2.2x flow score, and guards front spawns', () => {
  const rand = makeSeededRand(8888);
  const traffic = createTrafficState();

  // Step with oncomingTraffic enabled across two human anchors
  for (let i = 0; i < 120; i++) {
    stepTrafficAI(traffic, 400, 'normal', 1 / 30, rand, 210, 0, false, {
      mapId: 'shuto_c1',
      trafficSpeed: 'standard',
      oncomingTraffic: true,
      anchorZs: [400, 620],
    });
  }

  const oncomingCars = traffic.npcs.filter((n) => n.isOncoming);
  assert.ok(oncomingCars.length >= 2, `Expected oncoming cars to spawn, got ${oncomingCars.length}`);

  // Confirm oncoming cars travel toward -Z (head-on toward player)
  const sample = oncomingCars[0];
  const zBefore = sample.z;
  stepTrafficAI(traffic, 400, 'normal', 1 / 30, rand, 210, 0, false, {
    mapId: 'shuto_c1',
    trafficSpeed: 'standard',
    oncomingTraffic: true,
    anchorZs: [400, 620],
  });
  assert.ok(sample.z < zBefore, 'Oncoming cars must drive toward decreasing Z (head-on)');

  // Confirm 2.2x oncoming flow score bonus in scoring engine
  const playerNormal = createInitialPlayerState();
  playerNormal.speedKmh = 230;
  playerNormal.isOncomingLane = false;
  const sNormal = createInitialScoringState(0);
  evaluateTrafficScoring(playerNormal, [], sNormal, 0.05, 1.0, false);

  const playerWrongWay = createInitialPlayerState();
  playerWrongWay.speedKmh = 230;
  playerWrongWay.isOncomingLane = true;
  const sWrongWay = createInitialScoringState(0);
  evaluateTrafficScoring(playerWrongWay, [], sWrongWay, 0.05, 1.0, false);

  assert.ok(
    sWrongWay.score > sNormal.score * 2.0,
    `Oncoming wrong-way driving must award ~2.2x flow score (normal=${sNormal.score.toFixed(1)}, oncoming=${sWrongWay.score.toFixed(1)})`
  );
});

test('Ferrari F40 preset defaults to RWD supercar spec and steps cleanly in physics engine', () => {
  const f40Preset = PLAYER_CAR_PRESETS.ferrari_f40;
  assert.equal(f40Preset.style, 'f40');
  assert.equal(f40Preset.engineType, 'f40_v8');

  const f40Custom = createDefaultCustomization('ferrari_f40');
  assert.equal(f40Custom.model, 'ferrari_f40');
  assert.equal(f40Custom.drivetrain, 'RWD');
  assert.equal(f40Custom.paintHex.toLowerCase(), f40Preset.bodyHex.toLowerCase());

  const f40Perf = computeCarPerformance('ferrari_f40', f40Custom.tuning, f40Custom.drivetrain, false);
  const ae86Perf = computeCarPerformance('ae86_panda', createDefaultTuning(), 'RWD', false);
  assert.ok(
    f40Perf.effectiveTopSpeedKmh > ae86Perf.effectiveTopSpeedKmh + 15,
    `F40 top speed (${f40Perf.effectiveTopSpeedKmh}) should notably exceed AE86 (${ae86Perf.effectiveTopSpeedKmh})`
  );

  const player = createInitialPlayerState();
  let t = 0;
  for (let i = 0; i < 90; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: i > 30 && i < 60, right: false, boost: i > 45 },
      1 / 60,
      t,
      false,
      { carModel: 'ferrari_f40', drivetrain: 'RWD', tuning: f40Custom.tuning }
    );
  }
  assert.ok(player.speedKmh > 140, `Expected F40 to accelerate strongly (got ${player.speedKmh.toFixed(1)} km/h)`);
  assert.ok(player.x < -0.5, `Expected steering left to move F40 into left lane (x=${player.x.toFixed(2)})`);
  assert.ok(player.steerInput < 0, `Expected negative steerInput for left turn (steerInput=${player.steerInput.toFixed(3)})`);
});

test('validateGlbBuffer accepts valid GLB v2 headers and rejects HTML/truncated responses', () => {
  const valid = new ArrayBuffer(64);
  const dv = new DataView(valid);
  dv.setUint32(0, 0x46546c67, true); // "glTF"
  dv.setUint32(4, 2, true);          // version 2
  dv.setUint32(8, 64, true);         // byteLength
  assert.doesNotThrow(() => validateGlbBuffer(valid));

  const html = new TextEncoder().encode('<!doctype html><html><body>Proxy Error</body></html>').buffer;
  assert.throws(() => validateGlbBuffer(html), /Invalid GLB magic header/);

  const truncated = new ArrayBuffer(32);
  const tdv = new DataView(truncated);
  tdv.setUint32(0, 0x46546c67, true);
  tdv.setUint32(4, 2, true);
  tdv.setUint32(8, 3000000, true);
  assert.throws(() => validateGlbBuffer(truncated), /Truncated GLB payload/);
});

test('reconcileSyncedTraffic preserves local crash spin-out across 20Hz server ticks and syncs server crash packets', () => {
  const traffic = createTrafficState();
  const basePacket: SyncedNpcPacket = {
    id: 777,
    type: 'sedan',
    specSeed: 1234,
    lane: 2,
    targetLane: 2,
    x: 0,
    z: 150,
    speedKmh: 92,
    isBraking: false,
    signalDir: 0,
    yaw: 0,
  };

  reconcileSyncedTraffic(traffic, [basePacket], 1 / 60, 0, 'shuto_c1');
  const npc = traffic.npcs[0];

  // Simulate player slamming NPC into a sideways spin-out while server packet is still pre-crash
  npc.crashVx = 6.5;
  npc.crashYawVel = 4.2;
  npc.crashSpinTimer = 1.6;
  npc.crashHazardTimer = 4.0;
  npc.localCrashTimer = 0.5;

  for (let f = 0; f < 6; f++) {
    reconcileSyncedTraffic(traffic, [basePacket], 1 / 30, 0.02, 'shuto_c1');
  }
  assert.ok(Math.abs(npc.yaw) > 0.35, `Local crash spin yaw must NOT be snapped back by uncrashed server ticks (yaw=${npc.yaw.toFixed(3)})`);
  assert.ok(Math.abs(npc.x) > 0.4, `Local crash lateral shove must continue spinning out (x=${npc.x.toFixed(3)})`);

  // Once server receives npc:impact and echoes crashSpinTimer/crashVx, client tracks server crash smoothly
  const crashedPacket: SyncedNpcPacket = {
    ...basePacket,
    x: 1.4,
    yaw: 0.9,
    speedKmh: 62,
    isBraking: true,
    crashVx: 4.1,
    crashYawVel: 2.6,
    crashSpinTimer: 1.1,
    crashHazardTimer: 3.4,
  };
  for (let f = 0; f < 12; f++) {
    reconcileSyncedTraffic(traffic, [crashedPacket], 1 / 30, 0, 'shuto_c1');
  }
  assert.ok((npc.crashSpinTimer ?? 0) > 0.4, 'Synced server crash spin must persist cleanly');
  assert.ok((npc.crashHazardTimer ?? 0) > 1.0, 'Synced crash hazards must remain active');
});

test('intervening NPC vehicle blocks hitting rivals through traffic while allowing clear door-to-door hits', () => {
  const traffic = createTrafficState();
  const blocker = spawnNpcAt(traffic, 2, 102, 'sedan', makeSeededRand(11));
  blocker.x = 0;

  const player = createInitialPlayerState();
  player.x = 0;
  player.z = 100.0;
  player.speedKmh = 235;
  player.vx = 5.0;

  const rival: RemoteRacerState = {
    id: 'rival-blocked',
    slot: 2,
    name: 'TOKYO_RUNNER',
    carModel: 'supra_white',
    role: 'racer',
    tagColor: '#38bdf8',
    isBot: true,
    isHost: false,
    x: 0.2,
    z: 103.8,
    speedKmh: 215,
    yaw: 0,
    isBraking: false,
    isBoosting: false,
    hazardsOn: false,
    sirenOn: false,
    passiveMode: false,
    score: 1200,
    combo: 1.5,
    busts: 0,
    lastUpdated: 0,
  };

  const blockedRes = resolveRivalRamming(player, [rival], 'self', 1.0, 'shuto_c1', false, traffic.npcs);
  assert.equal(blockedRes.rammedRacer, null, 'Player must NEVER ram a rival straight through an intervening NPC car');

  // Move NPC blocker away to outer lane 4 -> direct rival collision now succeeds
  blocker.x = laneToX(4);
  player.x = 0.8;
  player.z = 103.6;
  const openRes = resolveRivalRamming(player, [rival], 'self', 1.0, 'shuto_c1', false, traffic.npcs);
  assert.equal(openRes.rammedRacer?.id, 'rival-blocked', 'Open lane rival ramming must still resolve cleanly');
});

test('resolveBotVsNpcCollisions separates overlapping AI bots from NPCs and spins struck NPCs', () => {
  const traffic = createTrafficState();
  const npc = spawnNpcAt(traffic, 2, 180, 'coupe', makeSeededRand(33));
  npc.x = laneToX(2);
  npc.speedKmh = 84;

  const bot = {
    x: npc.x + 0.15,
    z: npc.z - 2.2,
    speedKmh: 235,
    yaw: 0,
    targetLane: 2,
    laneTimer: 1.0,
    ramStunTimer: 0,
    isBraking: false,
  };

  const hit = resolveBotVsNpcCollisions(bot, traffic.npcs, 'shuto_c1', false);
  assert.equal(hit?.id, npc.id, 'Server bot overlapping NPC must register solid collision');
  assert.equal(bot.isBraking, true, 'Colliding bot must brake');
  assert.ok(bot.z <= npc.z - (PLAYER_DIMENSIONS.length + NPC_DIMENSIONS.coupe.length) * 0.5 + 0.01, 'Bot must not phase forward through NPC');
  assert.ok((npc.crashSpinTimer ?? 0) > 0.5, 'NPC struck by high-speed bot must spin out realistically');
});

test('all 13 car presets, GLB cop routing, and MPH telemetry conversions work consistently', () => {
  const expectedModels: PlayerCarModel[] = [
    'r32_blue',
    'rx7_yellow',
    'nsx_red',
    'supra_white',
    'ae86_panda',
    'evo_purple',
    'ferrari_f40',
    'grotti_cheetah',
    'jdm_sport_99',
    'kiri_94_racemod',
    'low_poly_car',
    'nfr_90',
    'thunderbolt_96',
  ];

  for (const model of expectedModels) {
    assert.ok(PLAYER_CAR_PRESETS[model], `Missing preset for ${model}`);
    const perf = computeCarPerformance(model, createDefaultTuning(), 'RWD', false);
    assert.equal(perf.effectiveTopSpeedMph, kmhToMph(perf.effectiveTopSpeedKmh));
    assert.equal(perf.boostTopSpeedMph, kmhToMph(perf.boostTopSpeedKmh));
  }

  // GLB mapping for upgraded RX-7 / AE86 + 6 new cars + dedicated Cop cruisers
  assert.equal(resolveGlbKeyForCar('rx7_yellow', 'racer'), 'rx7_yellow');
  assert.equal(resolveGlbKeyForCar('ae86_panda', 'racer'), 'ae86_panda');
  assert.equal(resolveGlbKeyForCar('grotti_cheetah', 'racer'), 'grotti_cheetah');
  assert.equal(resolveGlbKeyForCar('jdm_sport_99', 'racer'), 'jdm_sport_99');
  assert.equal(resolveGlbKeyForCar('kiri_94_racemod', 'racer'), 'kiri_94_racemod');
  assert.equal(resolveGlbKeyForCar('low_poly_car', 'racer'), 'low_poly_car');
  assert.equal(resolveGlbKeyForCar('nfr_90', 'racer'), 'nfr_90');
  assert.equal(resolveGlbKeyForCar('thunderbolt_96', 'racer'), 'thunderbolt_96');
  assert.equal(resolveGlbKeyForCar('r32_blue', 'cop'), 'cop_gallo_99');
  assert.equal(resolveGlbKeyForCar('thunderbolt_96', 'cop', 'cop_beta'), 'cop_thunderbolt_96');
  const copVariantSet = new Set([
    resolveGlbKeyForCar('r32_blue', 'cop', 'id_0'),
    resolveGlbKeyForCar('r32_blue', 'cop', 'id_1'),
    resolveGlbKeyForCar('r32_blue', 'cop', 'id_2'),
    resolveGlbKeyForCar('r32_blue', 'cop', 'id_3'),
  ]);
  assert.ok(copVariantSet.has('cop_gallo_99') && copVariantSet.has('cop_thunderbolt_96'));

  // MPH conversion and Orbis Speed Trap banner unit check
  assert.equal(kmhToMph(160.9344), 100);
  assert.ok(Math.abs(kmToMiles(10) - 6.2137) < 0.005);

  const player = createInitialPlayerState();
  player.speedKmh = 240;
  player.z = SCORING_CONSTANTS.SPEED_TRAP_INTERVAL_M + 2;
  const scoring = createInitialScoringState(0);
  const trapRes = evaluateTrafficScoring(player, [], scoring, 1 / 60, 5.0, false);
  assert.equal(trapRes.speedTrapFlash, true);
  assert.match(scoring.activeBannerTitle, /MPH$/);
  assert.doesNotMatch(scoring.activeBannerTitle, /KM\/H/);
  assert.match(trapRes.events[0].label, /MPH/);
});

test('crash calibration scales with speed, boost, and vehicle mass without flinging heavy trucks or triggering hazards on light taps', () => {
  const rand = makeSeededRand(6060);

  // 1) Light low-closing bump does NOT fling NPC or flash hazard lights
  const lightTraffic = createTrafficState();
  const lightSedan = spawnNpcAt(lightTraffic, 2, 100, 'sedan', rand);
  lightSedan.x = 0;
  lightSedan.speedKmh = 95;
  const lightPlayer = createInitialPlayerState();
  lightPlayer.x = 0.25;
  lightPlayer.z = lightSedan.z - ((PLAYER_DIMENSIONS.length + NPC_DIMENSIONS.sedan.length) * 0.5 - 0.15);
  lightPlayer.speedKmh = 110; // only 15 km/h closing speed, no boost
  lightPlayer.isBoosting = false;
  resolveSolidCollisions(lightPlayer, lightTraffic.npcs, 'shuto_c1', false);
  assert.ok(Math.abs(lightSedan.crashVx ?? 0) < 2.2, `Light tap should produce mild lateral nudge, got ${lightSedan.crashVx}`);
  assert.equal(lightSedan.crashHazardTimer ?? 0, 0, 'Light tap must NOT activate crash hazards');

  // 2) Heavy semi truck resists light sports car impulse far more than kei car under identical boosted slam
  const massTraffic = createTrafficState();
  const kei = spawnNpcAt(massTraffic, 1, 200, 'kei_car', rand);
  kei.x = laneToX(1);
  kei.speedKmh = 80;
  const keiPlayer = createInitialPlayerState();
  keiPlayer.x = kei.x + 0.4;
  keiPlayer.z = kei.z - ((PLAYER_DIMENSIONS.length + NPC_DIMENSIONS.kei_car.length) * 0.5 - 0.3);
  keiPlayer.speedKmh = 265;
  keiPlayer.isBoosting = true;
  resolveSolidCollisions(keiPlayer, [kei], 'shuto_c1', false);

  const semi = spawnNpcAt(massTraffic, 3, 200, 'semi_truck', rand);
  semi.x = laneToX(3);
  semi.speedKmh = 80;
  const semiPlayer = createInitialPlayerState();
  semiPlayer.x = semi.x + 0.4;
  semiPlayer.z = semi.z - ((PLAYER_DIMENSIONS.length + NPC_DIMENSIONS.semi_truck.length) * 0.5 - 0.3);
  semiPlayer.speedKmh = 265;
  semiPlayer.isBoosting = true;
  resolveSolidCollisions(semiPlayer, [semi], 'shuto_c1', false);

  assert.ok(getNpcMass('semi_truck') > getNpcMass('kei_car') * 10);
  assert.ok(
    Math.abs(kei.crashVx ?? 0) > Math.abs(semi.crashVx ?? 0) * 3.0,
    `Semi truck must resist lateral fling vs kei car (kei=${kei.crashVx}, semi=${semi.crashVx})`
  );
  assert.ok(
    (kei.crashHazardTimer ?? 0) > 1.0,
    'High-speed boosted crash into kei car should trigger crash hazards'
  );
});

test('stepNpcChainCollisions blocks NPC-vs-NPC phasing, clamps rotated wall bounds, and triggers secondary chain crashes', () => {
  const rand = makeSeededRand(3030);
  const traffic = createTrafficState();

  const striker = spawnNpcAt(traffic, 2, 300, 'coupe', rand);
  striker.x = laneToX(2);
  striker.speedKmh = 135;
  striker.crashVx = 11.5;
  striker.crashYawVel = 3.2;
  striker.crashSpinTimer = 1.4;

  const bystander = spawnNpcAt(traffic, 3, 300.5, 'sedan', rand);
  bystander.x = laneToX(2) + 1.1; // overlapping striker horizontally and longitudinally
  bystander.speedKmh = 80;

  const chains = stepNpcChainCollisions(traffic.npcs, 'shuto_c1');
  assert.ok(chains >= 1, 'High-energy flying NPC must trigger secondary chain crash');
  assert.ok((bystander.crashSpinTimer ?? 0) > 0.3, 'Bystander NPC struck hard must enter spin-out');
  assert.ok(Math.abs(bystander.crashVx ?? 0) > 1.5, 'Bystander must receive momentum kick');

  // Verify zero residual bounding-box overlap after separation
  const extA = getRotatedNpcExtents(NPC_DIMENSIONS[striker.type], striker.yaw);
  const extB = getRotatedNpcExtents(NPC_DIMENSIONS[bystander.type], bystander.yaw);
  const overlapX = extA.halfW + extB.halfW - Math.abs(striker.x - bystander.x);
  const overlapZ = extA.halfL + extB.halfL - Math.abs(striker.z - bystander.z);
  assert.ok(
    overlapX <= 0.01 || overlapZ <= 0.01,
    `Chain collision solver must eliminate NPC-vs-NPC phasing (overlapX=${overlapX.toFixed(3)}, overlapZ=${overlapZ.toFixed(3)})`
  );

  // Verify spinning car at road edge keeps rotated extents inside guardrails
  striker.yaw = Math.PI * 0.48; // ~90 deg sideways!
  striker.x = 20; // push past right edge
  striker.crashVx = 8;
  striker.crashSpinTimer = 1.0;
  stepTrafficAI(traffic, striker.z, 'light', 1 / 30, rand, 180, 0, false, { mapId: 'shuto_c1' });
  const bounds = getRoadBoundsAtZ(striker.z, 'shuto_c1');
  const rotExt = getRotatedNpcExtents(NPC_DIMENSIONS[striker.type], striker.yaw);
  assert.ok(
    striker.x + rotExt.halfW <= bounds.rightEdgeX + 0.05,
    `Rotated spinning NPC must stay inside right wall (x+halfW=${(striker.x + rotExt.halfW).toFixed(2)}, edge=${bounds.rightEdgeX.toFixed(2)})`
  );
});

test('buildRoomInviteUrl prefers public origin over localhost and encodes room codes', () => {
  assert.equal(
    buildRoomInviteUrl('SHU-4821', 'https://tokyo-drift.trycloudflare.com/'),
    'https://tokyo-drift.trycloudflare.com/?room=SHU-4821'
  );
  assert.equal(
    buildRoomInviteUrl('SHU-9999', 'http://localhost:3000'),
    '/?room=SHU-9999'
  );
});

test('starting line countdown hold pins speed at 0 km/h while revving RPM, then launches when released', () => {
  const player = createInitialPlayerState();
  player.speedKmh = 0;

  for (let i = 0; i < 45; i++) {
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: false, boost: true },
      1 / 60,
      i / 60,
      false,
      { startHoldFrozen: true }
    );
  }
  assert.equal(player.speedKmh, 0, 'Starting line hold must keep car pinned at 0 km/h');
  assert.equal(player.gear, 1, 'Starting line hold must keep car in 1st gear');
  assert.ok(player.rpm > 3.5, `Holding throttle on starting line should rev RPM (got ${player.rpm})`);
  assert.equal(player.isBoosting, false, 'Boost must stay disabled during countdown hold');

  for (let i = 0; i < 60; i++) {
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: false, boost: false },
      1 / 60,
      1 + i / 60,
      false,
      { startHoldFrozen: false }
    );
  }
  assert.ok(player.speedKmh > 40, `Releasing countdown hold should launch forward (got ${player.speedKmh})`);
});

test('physics speed and distance are independent of FPS (30 vs 60 vs 165 FPS)', () => {
  const simulateOneSecond = (fps: number) => {
    const p = createInitialPlayerState();
    p.speedKmh = 120;
    const dt = 1 / fps;
    let t = 0;
    for (let i = 0; i < fps; i++) {
      t += dt;
      stepPlayerPhysics(
        p,
        { throttle: true, brake: false, left: false, right: false, boost: false },
        dt,
        t,
        false
      );
    }
    return { speedKmh: p.speedKmh, z: p.z };
  };

  const r30 = simulateOneSecond(30);
  const r60 = simulateOneSecond(60);
  const r165 = simulateOneSecond(165);

  assert.ok(
    Math.abs(r165.speedKmh - r60.speedKmh) < 2.0 && Math.abs(r30.speedKmh - r60.speedKmh) < 2.0,
    `Final speed must match across 30/60/165 FPS (30=${r30.speedKmh.toFixed(2)}, 60=${r60.speedKmh.toFixed(2)}, 165=${r165.speedKmh.toFixed(2)})`
  );
  assert.ok(
    Math.abs(r165.z - r60.z) < 0.6 && Math.abs(r30.z - r60.z) < 0.8,
    `Distance traveled in 1s must match across 30/60/165 FPS (30=${r30.z.toFixed(2)}, 60=${r60.z.toFixed(2)}, 165=${r165.z.toFixed(2)})`
  );
});

test('high-beam yielding stays within ~44m headlight cone and respects stubborn driver noncompliance', () => {
  const rand = makeSeededRand(777);
  const traffic = createTrafficState();

  // Far car 62m ahead (>44m headlight cone) with eager willingness must NOT yield
  const farCar = spawnNpcAt(traffic, 2, 72, 'sedan', rand);
  farCar.lane = 2;
  farCar.targetLane = 2;
  farCar.x = laneToX(2);
  farCar.yieldWillingness = 0.05;

  // Close car 28m ahead with stubborn willingness (>0.60) must ignore high-beams & enter cooldown
  const stubbornCar = spawnNpcAt(traffic, 3, 38, 'sedan', rand);
  stubbornCar.lane = 3;
  stubbornCar.targetLane = 3;
  stubbornCar.x = laneToX(3);
  stubbornCar.driverKind = 'normal';
  stubbornCar.yieldWillingness = 0.92;

  const res = stepTrafficAI(traffic, 10, 'normal', 1 / 30, rand, 200, laneToX(2), true);
  assert.equal(farCar.signalDir, 0, 'Car 62m ahead is outside 44m headlight cone and must not yield');
  assert.equal(res.yieldedNpcs.length, 0, 'Out-of-range car must not award yield event');

  // Flash directly behind stubbornCar in lane 3
  const res2 = stepTrafficAI(traffic, 10, 'normal', 1 / 30, rand, 200, laneToX(3), true);
  assert.equal(stubbornCar.signalDir, 0, 'Stubborn driver must refuse to yield immediately');
  assert.ok((stubbornCar.yieldEvalCooldown ?? 0) > 2.0, 'Stubborn driver enters evaluation cooldown');
  assert.equal(res2.yieldedNpcs.length, 0);
});

test('police siren clears nearby traffic within 38m radius without affecting distant cars', () => {
  const rand = makeSeededRand(555);
  const traffic = createTrafficState();

  const nearbyNpc = spawnNpcAt(traffic, 2, 34, 'sedan', rand);
  nearbyNpc.lane = 2;
  nearbyNpc.targetLane = 2;
  nearbyNpc.x = laneToX(2);
  nearbyNpc.yieldWillingness = 0.35;

  const distantNpc = spawnNpcAt(traffic, 2, 95, 'sedan', rand);
  distantNpc.lane = 2;
  distantNpc.targetLane = 2;
  distantNpc.x = laneToX(2);
  distantNpc.yieldWillingness = 0.1;

  stepTrafficAI(traffic, 10, 'normal', 1 / 30, rand, 210, laneToX(2), false, {
    sirenSources: [{ x: laneToX(2), z: 10 }],
  });

  assert.notEqual(nearbyNpc.signalDir, 0, 'Traffic 24m ahead of active siren must signal to clear lane');
  assert.equal(distantNpc.signalDir, 0, 'Traffic 85m ahead of active siren is outside 38m radius');
});

test('AI cop pursuit brain spawns behind, chases target from rear, weaves around traffic, and eases when ahead', () => {
  assert.ok(REAR_COP_FORMATION.every(([, zOff]) => zOff < 0), 'All AI cops must spawn behind robbers');
  assert.equal(AI_COP_HEADSTART_SEC, 8);
  assert.equal(PVP_COP_HEADSTART_SEC, 10);

  const diff = { minSpeed: 195, maxSpeed: 245, weaveSkill: 0.72, chaseBonus: 18 };
  const traffic = createTrafficState();
  const blocker = spawnNpcAt(traffic, 2, 120, 'sedan', makeSeededRand(11));
  blocker.x = laneToX(2);
  blocker.lane = 2;
  blocker.targetLane = 2;
  blocker.speedKmh = 95;

  // Cop 35m behind robber in lane 2 with a slow blocker ahead -> accelerates & picks clear weave lane
  const chaseCmd = computeAiCopPursuitCommand({
    cop: { x: laneToX(2), z: 100, speedKmh: 190, targetLane: 2 },
    target: { x: laneToX(3), z: 135, speedKmh: 205 },
    copIndex: 0,
    totalCops: 2,
    diff,
    npcs: traffic.npcs,
    mapId: 'shuto_c1',
  });
  assert.equal(chaseCmd.shouldRepositionBehind, false);
  assert.equal(chaseCmd.blockedAhead, true);
  assert.notEqual(chaseCmd.targetLane, 2, 'Blocked AI cop must steer out of blocked lane');

  // Cop overshot 25m ahead -> must ease speed instead of racing off into the distance
  const aheadCmd = computeAiCopPursuitCommand({
    cop: { x: laneToX(2), z: 165, speedKmh: 235, targetLane: 2 },
    target: { x: laneToX(2), z: 140, speedKmh: 200 },
    copIndex: 0,
    totalCops: 2,
    diff: { minSpeed: 195, maxSpeed: 245, weaveSkill: 0.72, chaseBonus: 18 },
    npcs: [],
    mapId: 'shuto_c1',
  });
  assert.ok(aheadCmd.desiredSpeedKmh < 200, `Overshot cop must slow below robber speed (${aheadCmd.desiredSpeedKmh})`);

  // Cop stranded 300m behind -> repositions cleanly behind target
  const warpCmd = computeAiCopPursuitCommand({
    cop: { x: laneToX(2), z: 0, speedKmh: 190 },
    target: { x: laneToX(2), z: 300, speedKmh: 210 },
    copIndex: 0,
    totalCops: 2,
    diff,
    npcs: [],
    mapId: 'shuto_c1',
  });
  assert.equal(warpCmd.shouldRepositionBehind, true);
  assert.ok(warpCmd.nextRearZ < 300);
});

test('robber HP scales ram damage with velocity, drains when boxed in, recovers on escape, and busts at 0 HP', () => {
  const lightTap = computeCopRamHpDamage(8, 3);
  const heavySlam = computeCopRamHpDamage(75, 14);
  assert.ok(lightTap >= 10 && lightTap <= 16, `Light tap should deal modest HP (${lightTap})`);
  assert.ok(heavySlam >= 28 && heavySlam <= 38, `Heavy slam should deal heavy HP (${heavySlam})`);
  assert.ok(heavySlam > lightTap);

  // Close pursuit drains HP (~16.2 HP/s when pinned slow at 100 km/h)
  let drained = stepRobberPursuitHp({
    hp: 100,
    wasPursued: false,
    closestCopDist: 5.0,
    robberSpeedKmh: 100,
    dt: 0.05,
  });
  for (let i = 1; i < 20; i++) {
    drained = stepRobberPursuitHp({
      hp: drained.hp,
      wasPursued: drained.isBeingBusted,
      closestCopDist: 5.0,
      robberSpeedKmh: 100,
      dt: 0.05,
    });
  }
  assert.equal(drained.isBeingBusted, true);
  assert.ok(drained.hp < 88 && drained.hp > 76, `1s box-in drain should leave ~78-86 HP, got ${drained.hp}`);

  // Escaping >48m after pursuit triggers evasion + HP recovery
  const escaped = stepRobberPursuitHp({
    hp: 65,
    wasPursued: true,
    closestCopDist: 55,
    robberSpeedKmh: 235,
    dt: 0.1,
  });
  assert.equal(escaped.evaded, true);
  assert.equal(escaped.hp, 77);

  // Hitting 0 HP triggers bust
  const busted = stepRobberPursuitHp({
    hp: 3,
    wasPursued: true,
    closestCopDist: 4.5,
    robberSpeedKmh: 85,
    dt: 0.2,
  });
  assert.equal(busted.busted, true);
  assert.equal(busted.hp, 0);
  assert.equal(busted.bustProgress, 100);
});

test('computeNormalizedCarAnchor centers F40/Cheetah-style asymmetric multi-mesh cars on wheels and painted body union', () => {
  // 1) Multi-mesh F40-like hierarchy where last traversed Paint mesh sits only on the right side (+0.77m)
  const normRoot = new THREE.Group();
  const raw = new THREE.Group();
  raw.rotation.set(0, Math.PI, 0);
  normRoot.add(raw);

  const paintMat = new THREE.MeshStandardMaterial({ name: 'Paint' });
  const tireMat = new THREE.MeshStandardMaterial({ name: 'Tires' });

  const mainShell = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.8, 4.4), paintMat);
  mainShell.name = 'Object_24';
  mainShell.position.set(0.0, 0.55, 0.0);
  raw.add(mainShell);

  const rightFender = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 3.8), paintMat);
  rightFender.name = 'Object_28';
  rightFender.position.set(0.76, 0.40, -0.15);
  raw.add(rightFender);

  // Asymmetric side mirror pushing raw outer bounds slightly left
  const mirrorMat = new THREE.MeshStandardMaterial({ name: 'Mirror' });
  const sideMirror = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.12, 0.18), mirrorMat);
  sideMirror.position.set(-1.12, 0.9, -0.4);
  raw.add(sideMirror);

  // 4 symmetric wheels shifted +0.08 Z
  for (const [idx, [wx, wz]] of [
    [-0.82, -1.2],
    [0.82, -1.2],
    [-0.86, 1.36],
    [0.86, 1.36],
  ].entries()) {
    const tire = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.64, 0.64), tireMat);
    tire.name = `Tire.${idx + 1}`;
    tire.position.set(wx, 0.32, wz);
    raw.add(tire);
  }

  const anchor = computeNormalizedCarAnchor(normRoot, 'f40');
  assert.equal(anchor.source, 'wheels');
  assert.ok(Math.abs(anchor.centerX) < 0.001, `Wheels centerX must ignore right-side fender mesh & side mirror (got ${anchor.centerX})`);
  assert.ok(Math.abs(anchor.centerZ - -0.08) < 0.001, `After PI yaw, Z midpoint (-1.36+1.2)/2 = -0.08 (got ${anchor.centerZ})`);

  // Applying (-centerX, 0, -centerZ) seats the anchor at (0, 0)
  raw.position.set(-anchor.centerX, 0, -anchor.centerZ);
  const centered = computeNormalizedCarAnchor(normRoot, 'f40');
  assert.ok(Math.abs(centered.centerX) < 0.0001 && Math.abs(centered.centerZ) < 0.0001);

  // 2) Painted-body fallback (RX-7 style without separate wheel objects, with asymmetric exhaust trim)
  const rxRoot = new THREE.Group();
  const rxRaw = new THREE.Group();
  rxRoot.add(rxRaw);

  const rxPaintMat = new THREE.MeshStandardMaterial({ name: '02_-_Default' });
  const rxHull = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.9, 4.4), rxPaintMat);
  rxHull.position.set(0.12, 0.6, -0.05);
  rxRaw.add(rxHull);

  const trimMat = new THREE.MeshStandardMaterial({ name: 'Material_19' });
  const exhaust = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.15, 0.6), trimMat);
  exhaust.position.set(-0.98, 0.25, 2.25);
  rxRaw.add(exhaust);

  const rxAnchor = computeNormalizedCarAnchor(rxRoot, 'rx7');
  assert.equal(rxAnchor.source, 'painted_body');
  assert.ok(Math.abs(rxAnchor.centerX - 0.12) < 0.001, `Painted body anchor must ignore off-center exhaust (got ${rxAnchor.centerX})`);
  assert.ok(Math.abs(rxAnchor.centerZ - -0.05) < 0.001);
});

test('GLB_MODEL_SPECS preserves valid centering configuration and enables custom cockpit for F40 & Cheetah', () => {
  const keys = Object.keys(GLB_MODEL_SPECS) as Array<keyof typeof GLB_MODEL_SPECS>;
  assert.equal(keys.length, 11);
  for (const k of keys) {
    const spec = GLB_MODEL_SPECS[k];
    assert.ok(spec.targetLength >= 4.4 && spec.targetLength <= 4.8);
    assert.ok(Number.isFinite(spec.rotationY));
  }
  assert.equal(GLB_MODEL_SPECS.ferrari_f40.hasBuiltInInterior, false);
  assert.equal(GLB_MODEL_SPECS.grotti_cheetah.hasBuiltInInterior, false);
});

test('bakeStaticSkinnedMeshes converts detached SkinnedMesh car body into regular parent-locked Mesh', () => {
  const root = new THREE.Group();
  const geo = new THREE.BoxGeometry(1.9, 0.7, 4.3);
  const count = geo.attributes.position.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    skinWeights[i * 4] = 1;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const mat = new THREE.MeshStandardMaterial({ color: 0xff2222 });
  const skinned = new THREE.SkinnedMesh(geo, mat);
  skinned.name = 'CheetahBody';
  const bone = new THREE.Bone();
  const skeleton = new THREE.Skeleton([bone]);
  skinned.add(bone);
  skinned.bind(skeleton);
  root.add(skinned);

  bakeStaticSkinnedMeshes(root);

  let foundSkinned = false;
  let foundStaticBody = false;
  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) foundSkinned = true;
    if ((obj as THREE.Mesh).isMesh && obj.name === 'CheetahBody') {
      foundStaticBody = true;
      assert.equal((obj as THREE.Mesh).geometry.getAttribute('skinIndex'), undefined);
    }
  });
  assert.equal(foundSkinned, false, 'All SkinnedMesh nodes must be baked to static Meshes');
  assert.equal(foundStaticBody, true, 'Baked body Mesh must remain attached under parent group');
});

test('speed-scaled impact force prevents slow-bump launches while heavy trucks resist deflection', () => {
  const rand = makeSeededRand(909);
  const trafficSlow = createTrafficState();
  const sedanSlow = spawnNpcAt(trafficSlow, 2, 120, 'sedan', rand);
  sedanSlow.x = 0;
  sedanSlow.speedKmh = 95;

  const slowPlayer = createInitialPlayerState();
  slowPlayer.x = 0.2;
  slowPlayer.z = sedanSlow.z - ((PLAYER_DIMENSIONS.length + NPC_DIMENSIONS.sedan.length) * 0.5 - 0.35);
  slowPlayer.speedKmh = 104; // Only ~9 km/h closing speed!
  resolveSolidCollisions(slowPlayer, trafficSlow.npcs, 'shuto_c1', false);

  assert.ok(
    Math.abs(sedanSlow.crashVx ?? 0) < 3.0 && Math.abs(sedanSlow.crashYawVel ?? 0) < 1.2,
    `Slow bump must not launch sedan (crashVx=${sedanSlow.crashVx}, yawVel=${sedanSlow.crashYawVel})`
  );

  // Heavy semi truck mass resists big lateral fling compared to light sedan at same high speed
  const truckMass = getNpcMass('semi_truck');
  const sedanMass = getNpcMass('sedan');
  assert.ok(truckMass >= sedanMass * 6, `Semi truck must be dramatically heavier than sedan (${truckMass} vs ${sedanMass})`);

  const trafficTruck = createTrafficState();
  const semi = spawnNpcAt(trafficTruck, 2, 120, 'semi_truck', rand);
  semi.x = 0;
  semi.speedKmh = 78;
  const fastPlayer = createInitialPlayerState();
  fastPlayer.x = 0.4;
  fastPlayer.z = semi.z - ((PLAYER_DIMENSIONS.length + NPC_DIMENSIONS.semi_truck.length) * 0.5 - 0.45);
  fastPlayer.speedKmh = 250;
  resolveSolidCollisions(fastPlayer, trafficTruck.npcs, 'shuto_c1', false);
  assert.ok(
    Math.abs(semi.crashVx ?? 0) < 4.5,
    `Heavy semi truck must resist violent lateral fling (got crashVx=${semi.crashVx})`
  );
});

test('roadLayout exposes JCT fork splits and dynamic construction lane closures', () => {
  let sawJct = false;
  let sawConstruction = false;
  for (let z = 0; z < 16000; z += 40) {
    const h = getRoadHazardAtZ(z, 'shuto_c1');
    if (h.fork?.active && h.fork.dividerRightX > 0.8) {
      sawJct = true;
    }
    if (h.construction?.active) {
      sawConstruction = true;
      const [minLane, maxLane] = getSafeLaneRangeAtZ(z, 60, 'shuto_c1');
      assert.ok(
        h.construction.blockedLane < minLane || h.construction.blockedLane > maxLane,
        `Closed construction lane ${h.construction.blockedLane} must be excluded from safe lanes [${minLane}, ${maxLane}]`
      );
    }
  }
  assert.equal(sawJct, true, 'Expected at least one JCT fork split along shuto_c1');
  assert.equal(sawConstruction, true, 'Expected at least one dynamic construction zone along shuto_c1');
});

test('engine overheating locks NOS until engine cools back down, and slipstream boosts NOS recovery', () => {
  const player = createInitialPlayerState();
  player.speedKmh = 260;
  player.nos = 100;
  player.engineTemp = 117;

  // Hold redline + NOS until overheat triggers (>= 120C)
  let t = 0;
  for (let i = 0; i < 120; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: false, boost: true },
      1 / 60,
      t,
      false
    );
  }
  assert.equal(player.nosOverheated, true, 'Sustained NOS near thermal limit must trigger NOS overheat lockout');
  assert.equal(player.isBoosting, false, 'NOS must stay locked out while overheated');

  // Ease off throttle/NOS and verify engine cools down & unlocks NOS
  for (let i = 0; i < 420; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: false, brake: false, left: false, right: false, boost: false },
      1 / 60,
      t,
      false
    );
  }
  assert.equal(player.nosOverheated, false, 'Engine cooling below threshold must unlock NOS again');
});

test('escalating police heat ramps 1-5 stars, roadblocks preserve open escape lane, and Pit Ram adds bonus damage', () => {
  const staticStart = computeEscalatingHeatLevel(180, 'static', 2);
  assert.equal(staticStart.heatLevel, 1);
  assert.equal(staticStart.hasHeli, false);
  assert.equal(staticStart.hasRoadblocks, false);

  const heat1 = computeEscalatingHeatLevel(5, 'escalating', 1);
  const heat3 = computeEscalatingHeatLevel(75, 'escalating', 1);
  const heat5 = computeEscalatingHeatLevel(190, 'escalating', 1);
  assert.equal(heat1.heatLevel, 1);
  assert.equal(heat3.heatLevel, 3);
  assert.equal(heat3.hasRoadblocks, true, 'Heat 3+ must enable rolling roadblocks');
  assert.equal(heat5.heatLevel, 5);
  assert.equal(heat5.hasHeli, true, 'Heat 4-5 must deploy helicopter spotlight');

  let nextId = 9000;
  const roadblock = buildRoadblockNpcs({
    spawnZ: 1000,
    mapId: 'shuto_c1',
    nextId: () => nextId++,
    seed: 1,
  });
  const [minLane, maxLane] = getSafeLaneRangeAtZ(1000, 30, 'shuto_c1');
  const totalLanes = maxLane - minLane + 1;
  assert.ok(
    roadblock.length <= totalLanes - 1,
    `Roadblock must ALWAYS leave at least 1 open escape lane (cars=${roadblock.length}, lanes=${totalLanes})`
  );

  const normalRam = computeCopRamHpDamage(120, 6, false);
  const pitRam = computeCopRamHpDamage(120, 6, true);
  assert.ok(pitRam > normalRam + 6, `Pit Ram Burst must deal noticeably higher damage (${pitRam} vs ${normalRam})`);
});

test('roadSplitsEnabled and constructionZonesEnabled admin toggles cleanly disable road hazards', () => {
  let forkZ = -1;
  let constructionZ = -1;
  for (let z = 0; z < 16000; z += 25) {
    const h = getRoadHazardAtZ(z, 'shuto_c1');
    if (forkZ < 0 && h.fork?.active && h.fork.dividerRightX > 1.2) forkZ = z;
    if (constructionZ < 0 && h.construction?.active) constructionZ = z;
    if (forkZ >= 0 && constructionZ >= 0) break;
  }
  assert.ok(forkZ >= 0 && constructionZ >= 0, 'Baseline shuto_c1 must have both a fork and a construction zone');

  const noForkHazard = getRoadHazardAtZ(forkZ, 'shuto_c1', { roadSplitsEnabled: false });
  assert.equal(noForkHazard.fork, null, 'Fork hazard must be absent when roadSplitsEnabled is false');
  assert.equal(
    isLaneBlockedByRoadHazard(2, forkZ, 120, 'shuto_c1', { roadSplitsEnabled: false }),
    false,
    'Lane 2 must be open when roadSplitsEnabled is false'
  );
  const noForkBounds = getRoadBoundsAtZ(forkZ, 'shuto_c1', { roadSplitsEnabled: false });
  assert.notEqual(noForkBounds.feature, 'jct_fork');

  const baseConstr = getRoadHazardAtZ(constructionZ, 'shuto_c1').construction!;
  const noConstrHazard = getRoadHazardAtZ(constructionZ, 'shuto_c1', { constructionZonesEnabled: false });
  assert.equal(noConstrHazard.construction, null, 'Construction hazard must be absent when constructionZonesEnabled is false');
  assert.equal(
    isLaneBlockedByRoadHazard(baseConstr.blockedLane, constructionZ, 120, 'shuto_c1', { constructionZonesEnabled: false }),
    false,
    'Closed construction lane must reopen when constructionZonesEnabled is false'
  );
});

test('solid road separator clamping blocks player and pushed NPCs from phasing into JCT dividers or construction blocks', () => {
  let forkZ = -1;
  for (let z = 0; z < 16000; z += 20) {
    const h = getRoadHazardAtZ(z, 'shuto_c1');
    if (h.fork?.active && h.fork.dividerRightX > 1.4) {
      forkZ = z;
      break;
    }
  }
  assert.ok(forkZ >= 0);
  const fork = getRoadHazardAtZ(forkZ, 'shuto_c1').fork!;

  const player = createInitialPlayerState();
  player.z = forkZ;
  player.x = 0.0;
  player.speedKmh = 210;
  player.passiveMode = true;
  stepPlayerPhysics(
    player,
    { throttle: true, brake: false, left: false, right: false, boost: false },
    1 / 60,
    1.0,
    false,
    { mapId: 'shuto_c1', roadSplitsEnabled: true, constructionZonesEnabled: true }
  );
  const minClearX = fork.dividerRightX + PLAYER_DIMENSIONS.width * 0.5 - 0.05;
  assert.ok(
    Math.abs(player.x) >= minClearX,
    `Player must stay outside JCT fork divider (|x|=${Math.abs(player.x).toFixed(2)}, min=${minClearX.toFixed(2)})`
  );

  const rand = makeSeededRand(2026);
  const traffic = createTrafficState();
  const npc = spawnNpcAt(traffic, 3, forkZ, 'sedan', rand);
  npc.x = fork.dividerRightX + NPC_DIMENSIONS.sedan.width * 0.5 + 0.12;
  npc.speedKmh = 95;
  const striker = createInitialPlayerState();
  striker.z = forkZ;
  striker.x = npc.x + (PLAYER_DIMENSIONS.width + NPC_DIMENSIONS.sedan.width) * 0.5 - 0.45;
  striker.vx = -14;
  striker.speedKmh = 230;
  resolveSolidCollisions(striker, traffic.npcs, 'shuto_c1', false, 1.0, {
    roadSplitsEnabled: true,
    constructionZonesEnabled: true,
  });
  const npcHalfW = getRotatedNpcExtents(NPC_DIMENSIONS.sedan, npc.yaw).halfW;
  assert.ok(
    npc.x - npcHalfW >= fork.dividerRightX - 0.06 || npc.x + npcHalfW <= fork.dividerLeftX + 0.06,
    `Pushed NPC must never phase into JCT separator (npc.x=${npc.x.toFixed(2)}, divider=[${fork.dividerLeftX.toFixed(2)}, ${fork.dividerRightX.toFixed(2)}])`
  );

  const clamped = clampCarOutsideRoadHazards(laneToX(0), forkZ, 0.9, 'shuto_c1', { roadSplitsEnabled: true });
  assert.equal(clamped.hitSeparator, false);
});

test('direct rear-end bumps never trigger paint scrape and valid scrapes respect cooldown without per-tick spam', () => {
  const rand = makeSeededRand(4141);
  const traffic = createTrafficState();
  const scoring = createInitialScoringState(0);
  scoring.combo = 3.0;
  scoring.comboTimer = 1.0;

  const rearNpc = spawnNpcAt(traffic, 2, 140, 'sedan', rand);
  rearNpc.x = 0;
  rearNpc.speedKmh = 100;
  const player = createInitialPlayerState();
  player.x = 0.05;
  player.z = rearNpc.z - ((PLAYER_DIMENSIONS.length + NPC_DIMENSIONS.sedan.length) * 0.5 - 0.25);
  player.speedKmh = 112;
  const rearTap = resolveSolidCollisions(player, traffic.npcs, 'shuto_c1', false);
  assert.equal(rearTap.impactKind, 'bump', 'Direct rear-end tap must return bump, not scrape');

  const rearScore = evaluateTrafficScoring(
    player,
    traffic.npcs,
    scoring,
    1 / 60,
    1.0,
    false,
    rearTap.collidedNpc,
    0,
    [],
    rearTap.impactKind
  );
  assert.equal(rearScore.scrapeTriggered, false, 'Rear-end bump must never trigger PAINT SCRAPE notification');
  assert.equal(rearScore.events.some((e) => e.label.includes('SCRAPE')), false);

  const sideNpc = spawnNpcAt(traffic, 3, 240, 'sedan', rand);
  sideNpc.x = laneToX(3);
  sideNpc.speedKmh = 110;
  player.z = sideNpc.z;
  player.speedKmh = 132;
  player.vx = 1.8;
  player.hitCooldown = 0;
  player.scrapeCooldown = 0;
  player.x = sideNpc.x - (PLAYER_DIMENSIONS.width + NPC_DIMENSIONS.sedan.width) * 0.5 + 0.14;

  const firstScrape = resolveSolidCollisions(player, [sideNpc], 'shuto_c1', false);
  assert.equal(firstScrape.impactKind, 'scrape');
  const firstScore = evaluateTrafficScoring(
    player,
    [sideNpc],
    scoring,
    1 / 60,
    2.0,
    false,
    firstScrape.collidedNpc,
    0,
    [],
    firstScrape.impactKind
  );
  assert.equal(firstScore.scrapeTriggered, true, 'First valid side graze should trigger paint scrape once');
  assert.ok((player.scrapeCooldown ?? 0) > 1.0, 'Paint scrape must arm cooldown timer');

  const secondScore = evaluateTrafficScoring(
    player,
    [sideNpc],
    scoring,
    1 / 60,
    2.02,
    false,
    sideNpc,
    0,
    [],
    'scrape'
  );
  assert.equal(secondScore.scrapeTriggered, false, 'Consecutive scrape tick within cooldown must be suppressed');
  assert.equal(secondScore.events.length, 0, 'Consecutive scrape tick must not emit duplicate PAINT SCRAPE event');
});

test('NPC traffic avoids spawning or staying inside active JCT fork dividers and construction closures', () => {
  let forkZ = -1;
  for (let z = 0; z < 16000; z += 20) {
    const h = getRoadHazardAtZ(z, 'shuto_c1');
    if (h.fork?.active && h.fork.dividerRightX > 1.4) {
      forkZ = z;
      break;
    }
  }
  assert.ok(forkZ >= 0);

  const rand = makeSeededRand(8080);
  const traffic = createTrafficState();
  let playerZ = forkZ - 260;
  for (let i = 0; i < 180; i++) {
    playerZ += 3.0;
    stepTrafficAI(traffic, playerZ, 'rush_hour', 1 / 30, rand, 210, laneToX(1), false, {
      mapId: 'shuto_c1',
      roadSplitsEnabled: true,
      constructionZonesEnabled: true,
    });

    for (const npc of traffic.npcs) {
      const h = getRoadHazardAtZ(npc.z, 'shuto_c1', { roadSplitsEnabled: true, constructionZonesEnabled: true });
      const rotHalfW = getRotatedNpcExtents(NPC_DIMENSIONS[npc.type], npc.yaw).halfW;
      if (h.fork?.active && h.fork.dividerRightX > 0.35) {
        const insideDivider =
          npc.x + rotHalfW > h.fork.dividerLeftX + 0.15 && npc.x - rotHalfW < h.fork.dividerRightX - 0.15;
        assert.equal(
          insideDivider,
          false,
          `NPC #${npc.id} phased into JCT fork divider at z=${npc.z.toFixed(1)}, x=${npc.x.toFixed(2)}`
        );
      }
      if (h.construction?.active) {
        const insideConstr =
          npc.x + rotHalfW > h.construction.blockedMinX + 0.15 &&
          npc.x - rotHalfW < h.construction.blockedMaxX - 0.15;
        assert.equal(
          insideConstr,
          false,
          `NPC #${npc.id} phased into construction zone at z=${npc.z.toFixed(1)}, x=${npc.x.toFixed(2)}`
        );
      }
    }
  }
});

test('heavy trucks and small/large buses are 100% immovable on crashes and multi-car pileups bound displacement without teleporting', () => {
  const rand = makeSeededRand(777);
  for (const heavyType of ['semi_truck', 'bus', 'box_truck', 'flatbed_truck', 'van', 'ambulance'] as const) {
    assert.equal(isImmovableHeavyVehicle(heavyType), true);
    const traffic = createTrafficState();
    const heavy = spawnNpcAt(traffic, 2, 160, heavyType, rand);
    const startX = heavy.x;
    const player = createInitialPlayerState();
    player.x = heavy.x + 0.4;
    player.z = heavy.z - ((PLAYER_DIMENSIONS.length + NPC_DIMENSIONS[heavyType].length) * 0.5 - 0.4);
    player.speedKmh = 285;
    player.vx = 6;
    resolveSolidCollisions(player, traffic.npcs, 'yokohane_tunnels', false);
    assert.equal(heavy.x, startX, `${heavyType} X position must remain immovable on crash`);
    assert.equal(heavy.crashVx ?? 0, 0, `${heavyType} crashVx must be 0`);
    assert.equal(heavy.crashYawVel ?? 0, 0, `${heavyType} crashYawVel must be 0`);
    assert.equal(heavy.yaw, 0, `${heavyType} must not spin sideways`);
    assert.equal(Boolean(heavy.tunnelJackknife), false, `${heavyType} must not jackknife`);
  }

  // Multi-car pileup: 6 overlapping NPCs around player must not teleport player
  const pileTraffic = createTrafficState();
  for (let i = 0; i < 6; i++) {
    const c = spawnNpcAt(pileTraffic, 2, 200 + (i % 2) * 1.1, 'sedan', rand);
    c.x = (i % 3 === 0 ? -0.4 : 0.4);
    c.yaw = 0.65;
    c.speedKmh = 80;
  }
  const p = createInitialPlayerState();
  p.x = 0.0;
  p.z = 199.5;
  p.speedKmh = 230;
  const origX = p.x;
  const origZ = p.z;
  resolveSolidCollisions(p, pileTraffic.npcs, 'shuto_c1', false);
  assert.ok(
    Math.abs(p.x - origX) <= 1.5 && p.z >= origZ - 2.65 && p.z <= origZ + 1.05,
    `Pileup collision displacement must stay bounded (dx=${(p.x - origX).toFixed(2)}, dz=${(p.z - origZ).toFixed(2)})`
  );
});

test('dynamic heat climbs under pursuit, cools when escaping, chopper speed is outrunnable, and AI cops execute ambush & PIT tactics', () => {
  assert.equal(resolveGlbKeyForCar(COP_BOT_MODELS[0], 'cop'), 'cop_gallo_99');
  assert.equal(resolveGlbKeyForCar(COP_BOT_MODELS[1], 'cop'), 'cop_thunderbolt_96');

  // High-speed nonstop fleeing climbs Wanted Stars even out of cop range; slowing down out of sight cools heat
  let speedRunMeter = 10;
  for (let i = 0; i < 48; i++) {
    const fleeUp = stepDynamicHeatState({
      heatMeter: speedRunMeter,
      mode: 'escalating',
      baseCopCount: 2,
      dt: 0.25,
      closestCopDist: 160,
      inHeliBeam: false,
      robberSpeedKmh: 245,
      recentlyRammed: false,
      difficulty: 'street',
    });
    speedRunMeter = fleeUp.heatMeter;
  }
  assert.ok(
    speedRunMeter > 17 && speedRunMeter < 35,
    `Continuous 245 km/h fleeing should climb Wanted Stars gradually instead of rushing (got ${speedRunMeter.toFixed(1)})`
  );

  // Escalate heat while close to cops, then cool down once laying low (<170 km/h) far away
  let meter = 15;
  for (let i = 0; i < 40; i++) {
    const up = stepDynamicHeatState({
      heatMeter: meter,
      mode: 'escalating',
      baseCopCount: 2,
      dt: 0.25,
      closestCopDist: 10,
      inHeliBeam: true,
      robberSpeedKmh: 225,
      recentlyRammed: i === 5,
      difficulty: 'street',
    });
    meter = up.heatMeter;
  }
  assert.ok(meter > 48 && meter < 68, `Sustained chase + heli beam must raise heat meter steadily without rushing (got ${meter.toFixed(1)})`);

  let coolingSeen = false;
  for (let i = 0; i < 60; i++) {
    const down = stepDynamicHeatState({
      heatMeter: meter,
      mode: 'escalating',
      baseCopCount: 2,
      dt: 0.25,
      closestCopDist: 150,
      inHeliBeam: false,
      robberSpeedKmh: 140,
      recentlyRammed: false,
      difficulty: 'street',
    });
    meter = down.heatMeter;
    if (down.isCooling) coolingSeen = true;
  }
  assert.equal(coolingSeen, true, 'Laying low out of cop sight must trigger cooling');
  assert.ok(meter < 20, `Cooling for 15s while laying low must drop heat meter below 20 (got ${meter.toFixed(1)})`);
  assert.equal(createDefaultCustomization().model, 'jdm_sport_99');

  // World-Z Helicopter pursuit caps below 315 km/h NOS burst so robber pulls out of spotlight beam
  let heliX = 0;
  let heliZ = 500;
  let heliSpeed = 240;
  let sweep = 0;
  let targetZ = 500;
  for (let i = 0; i < 120; i++) {
    targetZ += (318 / 3.6) * 0.05; // 197 MPH NOS sprint
    const h = stepHelicopterPursuit({
      active: true,
      heliX,
      heliZ,
      heliSpeedKmh: heliSpeed,
      sweepPhase: sweep,
      targetX: 0,
      targetZ,
      targetSpeedKmh: 318,
      dt: 0.05,
      difficulty: 'street',
    });
    heliX = h.heliX;
    heliZ = h.heliZ;
    heliSpeed = h.heliSpeedKmh;
    sweep = h.sweepPhase;
  }
  assert.ok(
    heliSpeed <= AI_COP_DIFFICULTY_PROFILES.street.heliSpeedKmh + 1,
    `Chopper airspeed (${heliSpeed.toFixed(1)}) must not magically match 318 km/h NOS`
  );
  assert.ok(
    targetZ - heliZ > 15,
    `Robber boosting at 318 km/h must pull away from helicopter spotlight (gap=${(targetZ - heliZ).toFixed(1)}m)`
  );

  // AI Police tactics: PIT ram behind target, brake-box ahead, shoulder ambush wait -> launch
  const pitCmd = computeAiCopPursuitCommand({
    cop: { x: 1.8, z: 492, speedKmh: 215 },
    target: { x: -3.2, z: 500, speedKmh: 205 },
    copIndex: 0,
    totalCops: 2,
    diff: AI_COP_DIFFICULTY_PROFILES.pro,
    npcs: [],
    mapId: 'shuto_c1',
  });
  assert.equal(pitCmd.tactic, 'pit_ram');
  assert.equal(pitCmd.targetX, -3.2);

  const boxCmd = computeAiCopPursuitCommand({
    cop: { x: 0, z: 525, speedKmh: 220 },
    target: { x: 3.6, z: 500, speedKmh: 205 },
    copIndex: 0,
    totalCops: 2,
    diff: AI_COP_DIFFICULTY_PROFILES.pro,
    npcs: [],
    mapId: 'shuto_c1',
  });
  assert.equal(boxCmd.tactic, 'brake_box');
  assert.ok(boxCmd.desiredSpeedKmh < 205, 'Cop ahead of robber must brake-check instead of racing away');

  const ambushWait = computeAiCopPursuitCommand({
    cop: { x: 8.2, z: 720, speedKmh: 0, isAmbushUnit: true },
    target: { x: 0, z: 500, speedKmh: 220 },
    copIndex: 1,
    totalCops: 2,
    diff: AI_COP_DIFFICULTY_PROFILES.hard,
    npcs: [],
    mapId: 'shuto_c1',
  });
  assert.equal(ambushWait.tactic, 'ambush_wait');
  assert.equal(ambushWait.desiredSpeedKmh, 0);

  const ambushLaunch = computeAiCopPursuitCommand({
    cop: { x: 8.2, z: 580, speedKmh: 0, isAmbushUnit: true },
    target: { x: -1.8, z: 500, speedKmh: 220 },
    copIndex: 1,
    totalCops: 2,
    diff: AI_COP_DIFFICULTY_PROFILES.hard,
    npcs: [],
    mapId: 'shuto_c1',
  });
  assert.equal(ambushLaunch.tactic, 'ambush_launch');
  assert.equal(ambushLaunch.targetX, -1.8);
  assert.ok(ambushLaunch.desiredSpeedKmh > 180);
});

test('Ramp Up scales cop units strictly by stars (1-5), nerfed cop speed is outrunnable, phantom range does not drain HP, and cockpit Q/E rotates 360', () => {
  const star1 = stepDynamicHeatState({
    heatMeter: 5,
    mode: 'escalating',
    baseCopCount: 6,
    dt: 0,
    closestCopDist: 50,
    inHeliBeam: false,
    robberSpeedKmh: 200,
    recentlyRammed: false,
    difficulty: 'street',
  });
  const star3 = stepDynamicHeatState({
    heatMeter: 50,
    mode: 'escalating',
    baseCopCount: 6,
    dt: 0,
    closestCopDist: 50,
    inHeliBeam: false,
    robberSpeedKmh: 200,
    recentlyRammed: false,
    difficulty: 'street',
  });
  const star5 = stepDynamicHeatState({
    heatMeter: 92,
    mode: 'escalating',
    baseCopCount: 1,
    dt: 0,
    closestCopDist: 50,
    inHeliBeam: false,
    robberSpeedKmh: 200,
    recentlyRammed: false,
    difficulty: 'hard',
  });
  const static4 = stepDynamicHeatState({
    heatMeter: 92,
    mode: 'static',
    baseCopCount: 4,
    dt: 0,
    closestCopDist: 50,
    inHeliBeam: false,
    robberSpeedKmh: 200,
    recentlyRammed: false,
    difficulty: 'street',
  });
  assert.equal(star1.targetCopCount, 1);
  assert.equal(star3.targetCopCount, 3);
  assert.equal(star5.targetCopCount, 6);
  assert.equal(static4.targetCopCount, 4);

  // Nerfed AI cop respects maxSpeed cap even when robber boosts 325 km/h
  const fastEscape = computeAiCopPursuitCommand({
    cop: { x: 0, z: 420, speedKmh: 230 },
    target: { x: 0, z: 500, speedKmh: 325 },
    copIndex: 0,
    totalCops: 2,
    diff: AI_COP_DIFFICULTY_PROFILES.street,
    npcs: [],
    mapId: 'shuto_c1',
    heatSpeedBonusKmh: 5,
  });
  assert.ok(
    fastEscape.desiredSpeedKmh <= AI_COP_DIFFICULTY_PROFILES.street.maxSpeed + 6,
    `Street cop (${fastEscape.desiredSpeedKmh}) must not rubberband to 325 km/h`
  );

  // Cop 12m behind at 210 km/h must NOT phantom-drain robber HP
  const phantomCheck = stepRobberPursuitHp({
    hp: 100,
    wasPursued: false,
    closestCopDist: 12.0,
    robberSpeedKmh: 210,
    dt: 0.2,
  });
  assert.equal(phantomCheck.hp, 100);
  assert.equal(phantomCheck.isBeingBusted, false);

  // 3rd-person Q/E look caps strictly at ±180° (Math.PI) — never spins 360° — and returns smoothly to 0 on release
  let thirdYaw = 0;
  for (let i = 0; i < 60; i++) {
    thirdYaw = stepCockpitLookAngle(thirdYaw, -1, 0.05, THIRD_PERSON_MAX_LOOK_YAW);
  }
  assert.ok(
    Math.abs(thirdYaw - Math.PI) < 1e-4,
    `Holding Q in 3rd-person must stop cleanly at +180° (got ${thirdYaw.toFixed(3)} rad)`
  );
  for (let i = 0; i < 60; i++) {
    thirdYaw = stepCockpitLookAngle(thirdYaw, 0, 0.05, THIRD_PERSON_MAX_LOOK_YAW);
  }
  assert.ok(Math.abs(thirdYaw) < 0.02, `Releasing Q in 3rd-person must return cleanly to 0° (got ${thirdYaw.toFixed(3)})`);

  let thirdRightYaw = 0;
  for (let i = 0; i < 60; i++) {
    thirdRightYaw = stepCockpitLookAngle(thirdRightYaw, 1, 0.05, THIRD_PERSON_MAX_LOOK_YAW);
  }
  assert.ok(
    Math.abs(thirdRightYaw + Math.PI) < 1e-4,
    `Holding E in 3rd-person must stop cleanly at -180° (got ${thirdRightYaw.toFixed(3)} rad)`
  );

  // 1st-person Q/E look caps strictly at side-glance (~±80°) and clamps down if switching from 180° 3rd-person
  let fpYaw = 0;
  for (let i = 0; i < 60; i++) {
    fpYaw = stepCockpitLookAngle(fpYaw, -1, 0.05, FIRST_PERSON_MAX_LOOK_YAW);
  }
  assert.ok(
    Math.abs(fpYaw - FIRST_PERSON_MAX_LOOK_YAW) < 1e-4 && fpYaw < Math.PI * 0.5,
    `Holding Q in 1st-person must stop at side-glance (~80°, got ${(fpYaw * 180 / Math.PI).toFixed(1)}°)`
  );
  const clampedOnModeSwitch = stepCockpitLookAngle(Math.PI, -1, 0.05, FIRST_PERSON_MAX_LOOK_YAW);
  assert.ok(
    clampedOnModeSwitch <= FIRST_PERSON_MAX_LOOK_YAW + 1e-6,
    `Entering 1st-person from 180° look must clamp within side-glance limit`
  );
});

test('solid median poles/pillars stop high-speed cars without tunneling and median splitter suppresses NOS and bogs speed down', () => {
  // 1) Solid median poles exist along the center divider (e.g. street light pole at z = 44m, gantry pillar at z = 48m)
  const pillars = getSolidMedianPillarsNearZ(44, 'shuto_c1', true);
  assert.ok(pillars.length >= 1, 'Expected solid street light/gantry pillars along the median at z=44m');
  assert.ok(
    pillars.some((p) => Math.abs(p.x - ONCOMING_MEDIAN_CENTER_X) < 0.05),
    `Expected median pillar centered at x=${ONCOMING_MEDIAN_CENTER_X}`
  );

  // 2) Driving straight down the center median at 270 km/h hits a solid pole instead of phasing through it
  const crasher = createInitialPlayerState();
  crasher.x = ONCOMING_MEDIAN_CENTER_X;
  crasher.z = 38.0;
  crasher.speedKmh = 270;
  crasher.cleanStreakSec = 18;
  crasher.nos = 90;

  let hitPillar = false;
  let hitKind: string | null = null;
  let maxZReached = crasher.z;
  for (let i = 0; i < 20; i++) {
    const res = stepPlayerPhysics(
      crasher,
      { throttle: true, brake: false, left: false, right: false, boost: true },
      1 / 60,
      i / 60,
      false,
      { mapId: 'shuto_c1', oncomingTraffic: true }
    );
    if (res.hitPillar) {
      hitPillar = true;
      hitKind = res.hitPillarKind ?? null;
      break;
    }
    maxZReached = Math.max(maxZReached, crasher.z);
  }
  assert.equal(hitPillar, true, 'High-speed car driving down the median must slam into a solid pole/pillar');
  assert.ok(hitKind !== null, 'Pillar impact must report pillar kind');
  assert.ok(crasher.z < 44.5, `Car must not tunnel past the z=44m light pole (got z=${crasher.z.toFixed(2)}, maxZ=${maxZReached.toFixed(2)})`);
  assert.ok(crasher.speedKmh < 120, `Head-on pillar crash must slash speed heavily (got ${crasher.speedKmh.toFixed(1)} km/h)`);
  assert.equal(crasher.cleanStreakSec, 0, 'Pillar impact must reset clean streak');

  // 3) Holding throttle + NOS on the median splitter between poles suppresses NOS and bogs speed down below 100 km/h
  const splitterCheeser = createInitialPlayerState();
  splitterCheeser.x = -9.6; // squarely on the median splitter strip between -10.8 and leftEdgeX (-9.0)
  splitterCheeser.z = 4.0;
  splitterCheeser.speedKmh = 260;
  splitterCheeser.nos = 100;

  for (let i = 0; i < 90; i++) {
    // Keep z away from poles so we specifically test the rough splitter ground drag + anti-boost
    splitterCheeser.z = 8.0 + (i % 6) * 0.4;
    splitterCheeser.x = -9.6;
    stepPlayerPhysics(
      splitterCheeser,
      { throttle: true, brake: false, left: false, right: false, boost: true },
      1 / 30,
      i / 30,
      false,
      { mapId: 'shuto_c1', oncomingTraffic: true }
    );
    assert.equal(splitterCheeser.isBoosting, false, 'NOS must remain locked while riding on the median splitter');
  }
  assert.ok(
    splitterCheeser.speedKmh < 100,
    `Riding the median splitter with full throttle + NOS must bog speed below 100 km/h (got ${splitterCheeser.speedKmh.toFixed(1)} km/h)`
  );
  assert.equal(splitterCheeser.nos, 100, 'Locked NOS on median should not drain NOS');
});

test('oncoming traffic seeds densely at launch and sustains lively 2-lane oncoming flow without starving or forming walls', () => {
  const rand = makeSeededRand(202612);
  const traffic = createTrafficState();
  seedInitialTraffic(traffic, 0, 'normal', rand, 'shuto_c1', 'standard', undefined, true);

  const initialOncoming = traffic.npcs.filter((n) => n.isOncoming);
  assert.ok(
    initialOncoming.length >= 8,
    `Oncoming mode must seed dense oncoming cars immediately at launch (got ${initialOncoming.length})`
  );

  let playerZ = 0;
  for (let step = 0; step < 180; step++) {
    playerZ += 3.0;
    stepTrafficAI(traffic, playerZ, 'normal', 1 / 30, rand, 215, 0, false, {
      mapId: 'shuto_c1',
      trafficSpeed: 'adaptive',
      oncomingTraffic: true,
    });
  }
  const sustainedNormal = traffic.npcs.filter((n) => n.isOncoming);
  assert.ok(
    sustainedNormal.length >= 10,
    `Normal oncoming traffic should stay lively and dense (got ${sustainedNormal.length})`
  );

  // Rush hour should sustain even denser oncoming traffic across both oncoming lanes (-1 and -2)
  const rushTraffic = createTrafficState();
  seedInitialTraffic(rushTraffic, 0, 'rush_hour', rand, 'shuto_c1', 'standard', undefined, true);
  let rushZ = 0;
  for (let step = 0; step < 180; step++) {
    rushZ += 3.0;
    stepTrafficAI(rushTraffic, rushZ, 'rush_hour', 1 / 30, rand, 215, 0, false, {
      mapId: 'shuto_c1',
      trafficSpeed: 'adaptive',
      oncomingTraffic: true,
    });
  }
  const rushOncoming = rushTraffic.npcs.filter((n) => n.isOncoming);
  assert.ok(
    rushOncoming.length >= 14,
    `Rush hour oncoming traffic must populate densely (got ${rushOncoming.length})`
  );
  const laneMinus1 = rushOncoming.filter((n) => n.lane === -1).length;
  const laneMinus2 = rushOncoming.filter((n) => n.lane === -2).length;
  assert.ok(laneMinus1 >= 4 && laneMinus2 >= 4, `Both oncoming lanes must be active (lane -1: ${laneMinus1}, lane -2: ${laneMinus2})`);

  // Verify no side-by-side dead wall across both oncoming lanes
  for (const car of rushOncoming) {
    const otherLaneCar = rushOncoming.find(
      (o) => o.id !== car.id && o.lane !== car.lane && Math.abs(o.z - car.z) < 8
    );
    assert.equal(
      otherLaneCar,
      undefined,
      `Oncoming lanes must keep a passable stagger instead of a side-by-side dead wall at z=${car.z.toFixed(1)}`
    );
  }
});

test('balanced NOS upgrades keep boost top speed and recharge within fair limits while increasing drain & thermal load', () => {
  const stock = computeCarPerformance('ferrari_f40', createDefaultTuning(), 'RWD', true);
  const maxed = computeCarPerformance(
    'ferrari_f40',
    {
      ...createDefaultTuning(),
      engine: 'wangan_build',
      tires: 'semi_slick',
      aero: 'low_drag',
      weight: 'carbon_shell',
      sliders: { ...createDefaultTuning().sliders!, finalDrive: 0, downforce: 0 },
    },
    'RWD',
    false
  );

  assert.ok(
    maxed.boostTopSpeedKmh > stock.boostTopSpeedKmh + 8,
    'Maxed NOS build should still feel meaningfully faster than stock'
  );
  assert.ok(
    maxed.boostTopSpeedKmh <= 334,
    `Balanced NOS boost cap must stay <= 334 km/h (got ${maxed.boostTopSpeedKmh})`
  );
  assert.ok(
    maxed.nosGainMult <= 1.22,
    `Balanced NOS recharge multiplier must stay <= 1.22 (got ${maxed.nosGainMult})`
  );
  assert.ok(
    maxed.nosDrainMult > stock.nosDrainMult && maxed.nosHeatMult > stock.nosHeatMult,
    'Higher NOS stage must carry real drain & heat trade-offs instead of infinite free boost'
  );
});

test('Robber Radar Jammer & Smoke Screen counter pursuit fairly without being OP', () => {
  assert.ok(ROBBER_JAMMER_COOLDOWN_SEC >= 20 && ROBBER_JAMMER_DURATION_SEC <= 6);
  assert.ok(ROBBER_SMOKE_COOLDOWN_SEC >= 18);

  const heli = stepHelicopterPursuit({
    active: true,
    heliX: 0,
    heliZ: 200,
    heliSpeedKmh: 210,
    sweepPhase: 0,
    targetX: 0,
    targetZ: 200,
    targetSpeedKmh: 210,
    dt: 0.1,
    difficulty: 'pro',
    jammed: true,
  });
  assert.equal(heli.inBeam, false, 'Radar Jammer must break helicopter spotlight lock');

  const heatNormal = stepDynamicHeatState({
    heatMeter: 35,
    mode: 'escalating',
    baseCopCount: 2,
    dt: 0.2,
    closestCopDist: 25,
    inHeliBeam: false,
    robberSpeedKmh: 250,
    recentlyRammed: false,
    difficulty: 'pro',
    jammed: false,
  });
  const heatJammed = stepDynamicHeatState({
    heatMeter: 35,
    mode: 'escalating',
    baseCopCount: 2,
    dt: 0.2,
    closestCopDist: 25,
    inHeliBeam: false,
    robberSpeedKmh: 250,
    recentlyRammed: false,
    difficulty: 'pro',
    jammed: true,
  });
  assert.ok(
    heatJammed.heatMeter < heatNormal.heatMeter,
    `Active Radar Jammer should suppress heat gain (normal=${heatNormal.heatMeter}, jammed=${heatJammed.heatMeter})`
  );

  const clouds = [{ id: 1, ownerId: 'robber-1', x: 0, z: 180, ttl: 3.5 }];
  assert.equal(isPointInSmokeClouds(0.5, 181, 'cop-1', clouds), true);
  assert.equal(isPointInSmokeClouds(0.5, 181, 'robber-1', clouds), false, 'Robber is immune to own smoke');
  assert.equal(isPointInSmokeClouds(8.0, 181, 'cop-1', clouds), false);

  const clearCmd = computeAiCopPursuitCommand({
    cop: { x: 0, z: 170, speedKmh: 220, targetLane: 2 },
    target: { x: 0, z: 205, speedKmh: 215 },
    copIndex: 0,
    totalCops: 2,
    diff: AI_COP_DIFFICULTY_PROFILES.pro,
    npcs: [],
    mapId: 'shuto_c1',
    inSmokeBlind: false,
  });
  const blindedCmd = computeAiCopPursuitCommand({
    cop: { x: 0, z: 170, speedKmh: 220, targetLane: 2 },
    target: { x: 0, z: 205, speedKmh: 215 },
    copIndex: 0,
    totalCops: 2,
    diff: AI_COP_DIFFICULTY_PROFILES.pro,
    npcs: [],
    mapId: 'shuto_c1',
    inSmokeBlind: true,
  });
  assert.ok(
    blindedCmd.desiredSpeedKmh <= clearCmd.desiredSpeedKmh - 20,
    `Smoke-blinded AI cop must slow notably (clear=${clearCmd.desiredSpeedKmh}, blinded=${blindedCmd.desiredSpeedKmh})`
  );
});

test('4-5 star Spike Strips preserve an escape lane, trigger once, and puncture tires in physics', () => {
  let seq = 1;
  const impossible = buildSpikeStripHazard({
    spawnZ: 400,
    mapId: 'shuto_c1',
    nextId: () => seq++,
    blockedLanes: [0, 1, 2, 3],
  });
  assert.equal(impossible, null, 'Spike strip must never seal off the final escape lane');

  const strip = buildSpikeStripHazard({
    spawnZ: 400,
    mapId: 'shuto_c1',
    nextId: () => seq++,
    blockedLanes: [0],
    seed: 7,
  });
  assert.ok(strip !== null, 'Spike strip should deploy when >= 2 safe lanes exist');
  assert.notEqual(strip!.lane, 0, 'Spike strip must not deploy on an already-blocked lane');

  const firstHit = checkSpikeStripHit(395, 405, strip!.x, [strip!]);
  assert.equal(firstHit?.id, strip!.id);
  const secondHit = checkSpikeStripHit(395, 405, strip!.x, [strip!]);
  assert.equal(secondHit, null, 'Triggered spike strip must not hit twice');

  const p = createInitialPlayerState();
  p.speedKmh = 260;
  p.nos = 100;
  p.punctureTimer = SPIKE_STRIP_PUNCTURE_SEC;
  for (let i = 0; i < 60; i++) {
    stepPlayerPhysics(
      p,
      { throttle: true, brake: false, left: false, right: false, boost: true },
      1 / 30,
      i / 30,
      false
    );
  }
  assert.equal(p.isBoosting, false, 'Flat tire from spike strip must lock NOS');
  assert.ok(p.speedKmh < 235, `Punctured tire should drag top speed down (got ${p.speedKmh.toFixed(1)})`);
});

test('Breakaway ETC Toll Gates mix open & closed lanes and distinguish smash vs clean ETC pass', () => {
  let tollZ = -1;
  for (let z = 0; z < 8000; z += 40) {
    if (getRoadBoundsAtZ(z, 'wangan_bayshore').feature === 'toll_plaza') {
      tollZ = z;
      break;
    }
  }
  assert.ok(tollZ >= 0, 'Expected toll_plaza on wangan_bayshore');

  const gate = getTollGateBarriersAtZ(tollZ, 'wangan_bayshore');
  assert.ok(gate !== null && gate.closedLanes.length >= 2 && gate.openLanes.length >= 2);

  const crossed = new Set<string>();
  const closedLane = gate!.closedLanes[0];
  const openLane = gate!.openLanes[0];

  const smashRes = checkTollBarrierCross(
    gate!.gateZ - 4,
    gate!.gateZ + 4,
    laneToX(closedLane),
    'wangan_bayshore',
    crossed
  );
  assert.equal(smashRes?.smashed, true, 'Crossing a closed ETC lane must trigger breakaway smash');

  const repeatSmash = checkTollBarrierCross(
    gate!.gateZ - 4,
    gate!.gateZ + 4,
    laneToX(closedLane),
    'wangan_bayshore',
    crossed
  );
  assert.equal(repeatSmash, null);

  const openRes = checkTollBarrierCross(
    gate!.gateZ - 4,
    gate!.gateZ + 4,
    laneToX(openLane),
    'wangan_bayshore',
    crossed
  );
  assert.equal(openRes?.passedOpen, true, 'Crossing an open green ETC lane must award clean ETC pass');
});

test('Crown Tag, Interactive JCT Fork Branching, and Normal-Run Hearts Modifier obey rules', () => {
  assert.ok(computeCrownHoldPointsPerSec(255) > computeCrownHoldPointsPerSec(140));
  const holder = { id: 'p1', name: 'DRIVER_1', x: 0, z: 300 };
  const contenders = [holder, { id: 'p2', name: 'HUNTER', x: 2.1, z: 302.5 }];
  assert.equal(evaluateCrownSteal(holder, contenders, CROWN_TAG_COOLDOWN_SEC), null, 'Cooldown must protect crown');
  const stolen = evaluateCrownSteal(holder, contenders, 0);
  assert.equal(stolen?.stolenById, 'p2', 'Close rival must steal the Golden Crown');

  const branches = getJctForkBranches('shuto_c1', 0);
  assert.notEqual(branches.leftMap, branches.rightMap);
  assert.notEqual(branches.leftMap, 'shuto_c1');
  assert.equal(resolveJctForkBranch(-3.2, branches), branches.leftMap);
  assert.equal(resolveJctForkBranch(3.2, branches), branches.rightMap);

  assert.equal(isHeartsEligibleMode('endless'), true);
  assert.equal(isHeartsEligibleMode('competitive'), true);
  assert.equal(isHeartsEligibleMode('sprint'), true);
  assert.equal(isHeartsEligibleMode('cruise'), true);
  assert.equal(isHeartsEligibleMode('crew_mode'), true);
  assert.equal(isHeartsEligibleMode('cops_robbers'), false);
  assert.equal(isHeartsEligibleMode('cops_robbers_pvp'), false);
  assert.equal(isHeartsEligibleMode('crown_tag'), false);

  assert.equal(clampMaxHearts(0), 1);
  assert.equal(clampMaxHearts(15), 10);
  assert.equal(clampMaxHearts(5), 5);

  const hit1 = applyHeartDamage(2, 0);
  assert.equal(hit1.lostHeart, true);
  assert.equal(hit1.heartsRemaining, 1);
  assert.equal(hit1.wrecked, false);
  assert.equal(hit1.nextCooldownSec, HEART_DAMAGE_COOLDOWN_SEC);

  const ignoredDuringCd = applyHeartDamage(1, 0.8);
  assert.equal(ignoredDuringCd.lostHeart, false);
  assert.equal(ignoredDuringCd.heartsRemaining, 1);

  const finalHit = applyHeartDamage(1, 0);
  assert.equal(finalHit.lostHeart, true);
  assert.equal(finalHit.heartsRemaining, 0);
  assert.equal(finalHit.wrecked, true);
});

test('smarter traffic weave gaps shift diagonally across pockets while never forming an unpassable dead wall', () => {
  const rand = makeSeededRand(99001);
  const traffic = createTrafficState();
  seedInitialTraffic(traffic, 0, 'rush_hour', rand, 'shuto_c1', 'standard');

  let playerZ = 0;
  const openLanesSeen = new Set<number>();
  for (let step = 0; step < 220; step++) {
    playerZ += 3.2;
    stepTrafficAI(traffic, playerZ, 'rush_hour', 1 / 30, rand, 210, 0, false, {
      mapId: 'shuto_c1',
      trafficSpeed: 'standard',
    });
    if (typeof traffic.openWeaveLane === 'number') {
      openLanesSeen.add(traffic.openWeaveLane);
    }
    const [minLane, maxLane] = getSafeLaneRangeAtZ(playerZ + 60, 40, 'shuto_c1');
    const totalActiveLanes = Math.max(2, maxLane - minLane + 1);
    for (const npc of traffic.npcs) {
      if (npc.isOncoming || npc.isRoadblock || npc.tunnelJackknife) continue;
      const occupied = countOccupiedLanesNearZ(traffic.npcs, npc.z, 14, npc.id);
      assert.ok(
        occupied < totalActiveLanes,
        `Traffic must never seal all ${totalActiveLanes} lanes at z=${npc.z.toFixed(1)} (occupied=${occupied})`
      );
    }
  }
  assert.ok(
    openLanesSeen.size >= 2,
    `Weave gap should shift diagonally across lanes rather than staying an obvious straight runway (saw lanes: ${[...openLanesSeen].join(',')})`
  );
});

test('first-person swept-turn blind-spot HUD accurately predicts rear-corner clips, front-corner clips, speed-aware clears, jammed robbers, and walls/hazards', () => {
  const player = createInitialPlayerState();
  player.x = laneToX(2); // middle lane of 5-lane highway (lanes 0..4)
  player.z = 220;
  player.speedKmh = 180;

  // 1) Completely open adjacent lanes -> both safe
  const openRes = computeAdjacentLaneSafety({
    player,
    npcs: [],
    remoteRacers: [],
    selfId: 'self',
    mapId: 'shuto_c1',
  });
  assert.equal(openRes.left.status, 'safe');
  assert.equal(openRes.right.status, 'safe');

  // 2) NPC barely behind rear bumper in left lane at matching speed -> swept turn catches REAR-CORNER clip!
  const bsTraffic = createTrafficState();
  const rearCornerNpc = spawnNpcAt(bsTraffic, 1, player.z - 5.2, 'sedan', makeSeededRand(101), 'shuto_c1', 'standard');
  rearCornerNpc.x = laneToX(1);
  rearCornerNpc.speedKmh = 175;
  const bsRes = computeAdjacentLaneSafety({
    player,
    npcs: [rearCornerNpc],
    remoteRacers: [],
    selfId: 'self',
    mapId: 'shuto_c1',
  });
  assert.equal(bsRes.left.status, 'danger');
  assert.equal(bsRes.left.impactCorner, 'rear');
  assert.equal(bsRes.left.reason, 'rear_corner');
  assert.equal(bsRes.right.status, 'safe');
  assert.ok(bsRes.threatIds.has(`npc:${rearCornerNpc.id}`));
  assert.ok(bsRes.nearbyVehicles.some((v) => v.id === `npc:${rearCornerNpc.id}` && v.isThreat));

  // 2b) Speed-aware intelligence: player blasting at 280 km/h pulling fast away from 100 km/h sedan 8m behind -> SAFE!
  const fastPlayer = { ...player, speedKmh: 280 };
  const slowPassedNpc = spawnNpcAt(bsTraffic, 3, player.z - 8.2, 'sedan', makeSeededRand(102), 'shuto_c1', 'standard');
  slowPassedNpc.x = laneToX(3);
  slowPassedNpc.speedKmh = 100;
  const fastPullAwayRes = computeAdjacentLaneSafety({
    player: fastPlayer,
    npcs: [slowPassedNpc],
    remoteRacers: [],
    selfId: 'self',
    mapId: 'shuto_c1',
  });
  assert.equal(fastPullAwayRes.right.status, 'safe', 'Fast player pulling cleanly away from slow rear car must read SAFE');

  // 2c) Slow truck 13m ahead in left lane while player rockets at 270 km/h -> FRONT-CORNER clip!
  const slowAheadTruck = spawnNpcAt(bsTraffic, 1, player.z + 13.0, 'box_truck', makeSeededRand(103), 'shuto_c1', 'standard');
  slowAheadTruck.x = laneToX(1);
  slowAheadTruck.speedKmh = 110;
  const frontClipRes = computeAdjacentLaneSafety({
    player: { ...player, speedKmh: 270 },
    npcs: [slowAheadTruck],
    remoteRacers: [],
    selfId: 'self',
    mapId: 'shuto_c1',
  });
  assert.equal(frontClipRes.left.status, 'danger');
  assert.equal(frontClipRes.left.impactCorner, 'front');
  assert.equal(frontClipRes.left.reason, 'front_corner');

  // 3) Fast-closing rival approaching from behind in right lane -> catches REAR-CORNER clip during lane switch
  const fastRival: RemoteRacerState = {
    id: 'rival_fast',
    name: 'FAST',
    slot: 1,
    tagColor: '#38bdf8',
    carModel: 'ferrari_f40',
    isBot: true,
    isHost: false,
    x: laneToX(3),
    z: player.z - 16,
    speedKmh: 280,
    yaw: 0,
    score: 0,
    combo: 1,
    busts: 0,
    passiveMode: false,
    isBraking: false,
    isBoosting: true,
    hazardsOn: false,
    sirenOn: false,
    role: 'racer',
    hp: 100,
    bustedOut: false,
    inLobby: false,
    lastUpdated: 0,
  };
  const closingRes = computeAdjacentLaneSafety({
    player,
    npcs: [],
    remoteRacers: [fastRival],
    selfId: 'self',
    mapId: 'shuto_c1',
  });
  assert.equal(closingRes.right.status, 'danger');
  assert.equal(closingRes.right.impactCorner, 'rear');

  // 4) Jammed robber in right lane is hidden from cop viewer's radar
  const jammedRobber: RemoteRacerState = {
    ...fastRival,
    id: 'robber_jam',
    role: 'robber',
    z: player.z - 3,
    jammerActive: true,
  };
  const jammedForCop = computeAdjacentLaneSafety({
    player,
    npcs: [],
    remoteRacers: [jammedRobber],
    selfId: 'self',
    viewerRole: 'cop',
    mapId: 'shuto_c1',
  });
  assert.equal(jammedForCop.right.status, 'safe', 'Jammed robber must be masked on cop radar');

  // 5) Outer highway wall on leftmost lane (lane 0) -> left wall, right safe
  const wallPlayer = { ...player, x: laneToX(0) };
  const wallRes = computeAdjacentLaneSafety({
    player: wallPlayer,
    npcs: [],
    remoteRacers: [],
    selfId: 'self',
    mapId: 'shuto_c1',
    oncomingTraffic: false,
  });
  assert.equal(wallRes.left.status, 'wall');
  assert.equal(wallRes.left.reason, 'barrier');
  assert.equal(wallRes.right.status, 'safe');

  // 6) Active JCT fork concrete gore -> crossing into gore reports 'wall' ('fork')
  let forkZ = -1;
  for (let z = 0; z <= 5000; z += 20) {
    const h = getRoadHazardAtZ(z, 'shuto_c1', { roadSplitsEnabled: true });
    if (h.fork?.active && h.fork.dividerRightX > 0.6) {
      forkZ = z;
      break;
    }
  }
  assert.ok(forkZ >= 0, 'Expected to locate an active JCT fork zone on shuto_c1');
  const forkPlayer = { ...player, x: laneToX(1), z: forkZ };
  const forkRes = computeAdjacentLaneSafety({
    player: forkPlayer,
    npcs: [],
    remoteRacers: [],
    selfId: 'self',
    mapId: 'shuto_c1',
    roadSplitsEnabled: true,
  });
  assert.equal(forkRes.right.status, 'wall');
  assert.equal(forkRes.right.reason, 'fork');
});

test('street rival AI keeps consistent positions without phantom lapping, steers smoothly without teleporting, and separates solidly from other bots', () => {
  const diff = {
    minSpeed: 120,
    maxSpeed: 280,
    cruiseOffset: 10,
    weaveSkill: 0.85,
    scoreRate: 1.0,
  };
  const rand = makeSeededRand(7741);

  // 1) Ahead rival 420m ahead of human must NEVER warp behind human (no phantom lapping)
  const aheadBot: StreetRivalAgent = {
    id: 'bot_ahead',
    slot: 1,
    role: 'racer',
    isBot: true,
    x: laneToX(2),
    z: 920,
    vx: 0,
    speedKmh: 240,
    yaw: 0,
    isBraking: false,
    isBoosting: false,
    hazardsOn: false,
    score: 0,
    combo: 1,
    targetLane: 2,
    laneTimer: 2,
  };
  const humanZ = 500;
  let prevZ = aheadBot.z;
  for (let i = 0; i < 60; i++) {
    stepStreetRivalBot({
      racer: aheadBot,
      allRacers: [aheadBot],
      npcs: [],
      dt: 0.05,
      anchorZ: humanZ,
      anchorSpeed: 200,
      hasHumans: true,
      gameMode: 'endless',
      diff,
      mapId: 'shuto_c1',
      oncomingTraffic: false,
      hazardOpts: {},
      rng: rand,
    });
    assert.ok(aheadBot.z > prevZ, `Ahead rival z must advance monotonically without warping backward (${aheadBot.z} <= ${prevZ})`);
    assert.ok(aheadBot.z > humanZ + 350, 'Ahead rival must remain genuinely ahead of player rather than teleporting behind');
    prevZ = aheadBot.z;
  }

  // 2) Lane changes use bounded lateral speed (no instant teleport shifts)
  const shifter: StreetRivalAgent = {
    ...aheadBot,
    id: 'bot_shift',
    x: laneToX(2),
    z: 200,
    vx: 0,
    speedKmh: 210,
    targetLane: 3,
    laneTimer: 0,
  };
  let maxLatVel = 0;
  for (let i = 0; i < 30; i++) {
    const beforeX = shifter.x;
    stepStreetRivalBot({
      racer: shifter,
      allRacers: [shifter],
      npcs: [],
      dt: 0.05,
      anchorZ: 180,
      anchorSpeed: 210,
      hasHumans: true,
      gameMode: 'endless',
      diff,
      mapId: 'shuto_c1',
      oncomingTraffic: false,
      hazardOpts: {},
      rng: rand,
    });
    const latVel = Math.abs(shifter.x - beforeX) / 0.05;
    if (latVel > maxLatVel) maxLatVel = latVel;
  }
  assert.ok(
    maxLatVel <= 5.6,
    `Rival lateral steering velocity must remain human-bounded <= 5.6 m/s (got ${maxLatVel.toFixed(2)} m/s)`
  );

  // 3) Solid bot-vs-bot collision separation eliminates overlap so AI players never phase through each other
  const botA: StreetRivalAgent = {
    ...aheadBot,
    id: 'bot_a',
    x: laneToX(2) - 0.35,
    z: 300,
    vx: 1.5,
    targetLane: 2,
  };
  const botB: StreetRivalAgent = {
    ...aheadBot,
    id: 'bot_b',
    slot: 2,
    x: laneToX(2) + 0.35,
    z: 300.6,
    vx: -1.5,
    targetLane: 2,
  };
  const seps = resolveBotVsBotCollisions([botA, botB], 'shuto_c1', false, {});
  assert.ok(seps >= 1, 'Overlapping AI bots must trigger solid collision separation');
  const dxAfter = Math.abs(botB.x - botA.x);
  const dzAfter = Math.abs(botB.z - botA.z);
  assert.ok(
    dxAfter >= PLAYER_DIMENSIONS.width + 0.1 || dzAfter >= PLAYER_DIMENSIONS.length + 0.15,
    `Bots must be cleanly separated after collision resolution (dx=${dxAfter.toFixed(2)}, dz=${dzAfter.toFixed(2)})`
  );
});

test('crashed NPC cars stay solid after impact and never turn into ghosts', () => {
  const rand = makeSeededRand(90210);
  const traffic = createTrafficState();
  const npc = spawnNpcAt(traffic, 2, 204, 'sedan', rand);
  npc.x = laneToX(2);
  npc.speedKmh = 95;
  npc.baseSpeedKmh = 95;

  const player = createInitialPlayerState();
  player.x = npc.x + 0.35;
  player.z = npc.z - 2.0;
  player.speedKmh = 235;

  const impact = resolveSolidCollisions(player, traffic.npcs, 'shuto_c1', false);
  assert.equal(impact.collidedNpc?.id, npc.id, 'Initial crash must be solid');
  assert.ok((npc.crashSpinTimer ?? 0) > 0.3, 'Crashed car must spin out');

  // Advance well past 1.8s (3.0s total) -> car MUST stay solid!
  for (let i = 0; i < 60; i++) {
    stepTrafficAI(traffic, npc.z - 15, 'rush_hour', 0.05, rand, 180, player.x, false, { mapId: 'shuto_c1' });
  }

  player.x = npc.x;
  player.z = npc.z;
  player.speedKmh = 210;
  const laterHit = resolveSolidCollisions(player, [npc], 'shuto_c1', false);
  assert.equal(laterHit.collidedNpc?.id, npc.id, 'Crashed NPC must remain solid and never become a ghost');
});

test('passive ghost mode on player/rival never mutates shared NPC wheel or window materials', () => {
  const prevDoc = (globalThis as unknown as { document?: unknown }).document;
  const fakeGrad = { addColorStop() {} };
  const fakeCtx = new Proxy<Record<string, unknown>>(
    {
      createLinearGradient: () => fakeGrad,
      createRadialGradient: () => fakeGrad,
      measureText: () => ({ width: 32 }),
    },
    {
      get(target, prop: string) {
        if (prop in target) return target[prop];
        return () => {};
      },
      set(target, prop: string, value: unknown) {
        target[prop] = value;
        return true;
      },
    }
  );
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({ width: 64, height: 32, getContext: () => fakeCtx }),
  };

  try {
    const playerRig = buildJdmPlayerCar('rx7_yellow', createDefaultCustomization('rx7_yellow'), 'racer', 'gameplay');
    const npcSpec = generateProceduralVehicleSpec('sedan', makeSeededRand(42));
    const npcRig = buildProceduralNpcVehicle(npcSpec);

    // Toggle passive ghost ON and then OFF on the player rig
    playerRig.setPassiveGhost?.(true);

    // Every single mesh on the NPC rig must remain completely unaffected (never turned translucent!)
    let npcMeshesChecked = 0;
    npcRig.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          const mat = m as THREE.Material & { opacity: number };
          // Only groundGlow / emissive decals intentionally use transparent; solid tires/windows/body must stay opaque
          if (mat.depthWrite !== false) {
            assert.equal(mat.transparent, false, 'NPC solid material must never be mutated to transparent by player passive ghost');
            assert.equal(mat.opacity, 1, 'NPC solid material opacity must remain 1.0');
            npcMeshesChecked++;
          }
        }
      }
    });
    assert.ok(npcMeshesChecked >= 4, `Expected at least 4 solid NPC meshes checked, got ${npcMeshesChecked}`);

    playerRig.setPassiveGhost?.(false);
    disposeVehicleRig(playerRig);
    disposeVehicleRig(npcRig);
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as unknown as { document?: unknown }).document;
    } else {
      (globalThis as unknown as { document: unknown }).document = prevDoc;
    }
  }
});

test('mergeStaticGroupMeshes reduces draw calls with zero triangle loss while respecting skipped, hidden, and protected meshes', () => {
  const root = new THREE.Group();
  const matA = new THREE.MeshStandardMaterial({ color: 0x38bdf8 });
  const matB = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const sharedGeo = new THREE.BoxGeometry(1, 1, 1);
  let sharedDisposed = false;
  const origDispose = sharedGeo.dispose.bind(sharedGeo);
  sharedGeo.dispose = () => {
    sharedDisposed = true;
    origDispose();
  };

  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(sharedGeo, matA);
    m.position.set(i * 2, 0, 0);
    root.add(m);
  }
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1, 8), matB);
    m.position.set(0, 2, i * 2);
    root.add(m);
  }
  // Dynamic skipped mesh and hidden mesh must remain untouched
  const dynamicMesh = new THREE.Mesh(sharedGeo, matA);
  dynamicMesh.position.set(0, 5, 0);
  root.add(dynamicMesh);

  const hiddenMesh = new THREE.Mesh(sharedGeo, matA);
  hiddenMesh.visible = false;
  root.add(hiddenMesh);

  const countTriangles = (group: THREE.Object3D): number => {
    let tris = 0;
    group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.visible) {
        const g = o.geometry;
        tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      }
    });
    return tris;
  };

  const trisBefore = countTriangles(root);
  const stats = mergeStaticGroupMeshes(root, {
    skipObjects: new Set([dynamicMesh]),
    protectedGeometries: new Set([sharedGeo]),
  });
  const trisAfter = countTriangles(root);

  assert.equal(trisAfter, trisBefore, 'Merging static meshes must preserve 100% of visible triangles');
  assert.equal(stats.sourceMeshesMerged, 8, 'Should merge the 5 matA + 3 matB visible static meshes');
  assert.equal(stats.mergedMeshesCreated, 2, 'Should create exactly 2 merged meshes (1 per material)');
  assert.equal(stats.drawCallsSaved, 6);
  assert.equal(sharedDisposed, false, 'Protected shared geometries must never be disposed');
  assert.equal(dynamicMesh.parent, root, 'Skipped dynamic mesh must stay in scene graph');
  assert.equal(dynamicMesh.matrixAutoUpdate, true, 'Skipped dynamic mesh must remain unfrozen');
  assert.equal(hiddenMesh.parent, root, 'Hidden mesh must stay untouched');
  assert.equal(root.matrixAutoUpdate, true, 'Root group itself must stay unfrozen');

  const frozenGroup = new THREE.Group();
  const child = new THREE.Mesh(sharedGeo, matA);
  frozenGroup.add(child);
  freezeStaticSubtree(frozenGroup);
  assert.equal(frozenGroup.matrixAutoUpdate, true);
  assert.equal(child.matrixAutoUpdate, false);
});

test('windshield HUD defaults to enabled and background music sequencer is removed', () => {
  assert.equal(DEFAULT_GRAPHICS_SETTINGS.windshieldHud, true);
  assert.equal(DEFAULT_GRAPHICS_SETTINGS.rainEffects, true);
  const audio = new SoundEngine();
  assert.equal('setMusicMuted' in audio, false, 'Background music API must be removed from SoundEngine');
  assert.equal('isMusicMuted' in audio, false, 'Background music state must be removed from SoundEngine');
});

test('unified single-pass mirror UV slices match physical mirror aspects, reflect horizontally, and merge into 1 draw call', () => {
  const targetW = 1024;
  const targetH = 224;
  const { left, rear, right } = UNIFIED_MIRROR_SLICES;

  for (const [name, slice] of Object.entries(UNIFIED_MIRROR_SLICES)) {
    assert.ok(slice.uMin >= 0 && slice.uMax <= 1 && slice.uMin < slice.uMax, `${name} u range invalid`);
    assert.ok(slice.vMin >= 0 && slice.vMax <= 1 && slice.vMin < slice.vMax, `${name} v range invalid`);
  }

  // Backward-looking camera has -X (left lanes) on +U (u -> 1) and +X (right lanes) on -U (u -> 0)
  assert.ok(left.uMin > 0.5 && left.uMax === 1.0, 'Left wing mirror must sample right (+U) side of rear camera');
  assert.ok(Math.abs((rear.uMin + rear.uMax) * 0.5 - 0.5) < 0.01, 'Center rearview mirror must be centered on u=0.5');
  assert.ok(right.uMin === 0.0 && right.uMax < 0.5, 'Right wing mirror must sample left (-U) side of rear camera');

  // Verify slice aspect ratios match physical mirror pane dimensions within 5% (zero stretching!)
  const sliceAspect = (s: { uMin: number; uMax: number; vMin: number; vMax: number }) =>
    ((s.uMax - s.uMin) * targetW) / ((s.vMax - s.vMin) * targetH);
  assert.ok(Math.abs(sliceAspect(left) - 0.22 / 0.124) / (0.22 / 0.124) < 0.05, 'Left mirror aspect must stay unstretched');
  assert.ok(Math.abs(sliceAspect(rear) - 0.42 / 0.094) / (0.42 / 0.094) < 0.05, 'Rear mirror aspect must stay unstretched');
  assert.ok(Math.abs(sliceAspect(right) - 0.22 / 0.124) / (0.22 / 0.124) < 0.05, 'Right mirror aspect must stay unstretched');

  // Verify createMirroredSlicePlaneGeo flips U horizontally and maps V within the slice
  const rearGeo = createMirroredSlicePlaneGeo(0.42, 0.094, rear);
  const uv = rearGeo.attributes.uv;
  // PlaneGeometry vertex 0 is top-left (origU=0, origV=1), vertex 1 is top-right (origU=1, origV=1)
  assert.ok(Math.abs(uv.getX(0) - rear.uMax) < 1e-6, 'Top-left vertex should map to slice uMax (horizontal mirror flip)');
  assert.ok(Math.abs(uv.getX(1) - rear.uMin) < 1e-6, 'Top-right vertex should map to slice uMin (horizontal mirror flip)');
  assert.ok(Math.abs(uv.getY(0) - rear.vMax) < 1e-6, 'Top vertex should map to slice vMax');
  assert.ok(Math.abs(uv.getY(2) - rear.vMin) < 1e-6, 'Bottom vertex should map to slice vMin');

  // Verify all 3 mirror panes sharing one unified material merge into 1 single draw call
  const mirrorGroup = new THREE.Group();
  const sharedMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  mirrorGroup.add(new THREE.Mesh(createMirroredSlicePlaneGeo(0.22, 0.124, left), sharedMat));
  mirrorGroup.add(new THREE.Mesh(rearGeo, sharedMat));
  mirrorGroup.add(new THREE.Mesh(createMirroredSlicePlaneGeo(0.22, 0.124, right), sharedMat));
  const stats = mergeStaticGroupMeshes(mirrorGroup);
  assert.equal(stats.sourceMeshesMerged, 3);
  assert.equal(stats.mergedMeshesCreated, 1, 'All 3 mirrors must merge into 1 single GPU draw call');
  assert.equal(stats.drawCallsSaved, 2);
});

test('manual throttle keeps car stationary until W/GAS is held, prevents standstill sliding, and coasts to 0', () => {
  const player = createInitialPlayerState();
  player.speedKmh = 0;
  player.gear = 1;
  player.rpm = 1.2;

  let t = 0;
  // Releasing W + pressing steer right at 0 km/h must keep speed=0 and not slide sideways
  for (let i = 0; i < 60; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: false, brake: false, left: false, right: true, boost: false },
      1 / 60,
      t,
      false
    );
  }
  assert.equal(player.speedKmh, 0, 'Car must stay at 0 km/h when throttle is released');
  assert.equal(player.z, 0, 'Car must not move forward when W/GAS is not held');
  assert.ok(Math.abs(player.x) < 0.01, 'Stopped car must not slide sideways when steering');

  // Holding throttle launches cleanly from 0 km/h
  for (let i = 0; i < 90; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: true, brake: false, left: false, right: false, boost: false },
      1 / 60,
      t,
      false
    );
  }
  assert.ok(player.speedKmh > 95, `Holding W must launch from 0 km/h (got ${player.speedKmh.toFixed(1)})`);

  // Releasing W coasts all the way back to 0 km/h (and braking stops faster)
  for (let i = 0; i < 600; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      player,
      { throttle: false, brake: false, left: false, right: false, boost: false },
      1 / 60,
      t,
      false
    );
  }
  assert.equal(player.speedKmh, 0, 'Releasing W in manual mode must coast down to 0 km/h');
});

test('continuous analog steerAxis guides smooth proportional lane weaving for mobile touch pad', () => {
  const gentle = createInitialPlayerState();
  const sharp = createInitialPlayerState();
  gentle.speedKmh = 180;
  sharp.speedKmh = 180;

  let t = 0;
  for (let i = 0; i < 45; i++) {
    t += 1 / 60;
    stepPlayerPhysics(
      gentle,
      { throttle: true, brake: false, left: false, right: false, steerAxis: 0.35, boost: false },
      1 / 60,
      t,
      false
    );
    stepPlayerPhysics(
      sharp,
      { throttle: true, brake: false, left: false, right: false, steerAxis: 1.0, boost: false },
      1 / 60,
      t,
      false
    );
  }

  assert.ok(gentle.x > 0.5, 'Positive analog steerAxis should steer right');
  assert.ok(sharp.x > gentle.x * 1.8, 'Full steerAxis=1.0 should weave notably sharper than steerAxis=0.35');
});

test('evaluateMobileDevice detects phones and honors query overrides cleanly', () => {
  const desktop = evaluateMobileDevice({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0',
    maxTouchPoints: 0,
    coarsePointer: false,
    innerWidth: 1440,
    innerHeight: 900,
    search: '',
  });
  assert.equal(desktop.isMobile, false);
  assert.equal(desktop.isPortrait, false);
  assert.equal(desktop.isCompactLandscape, false);

  const iphonePortrait = evaluateMobileDevice({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148',
    maxTouchPoints: 5,
    coarsePointer: true,
    innerWidth: 390,
    innerHeight: 844,
    search: '',
  });
  assert.equal(iphonePortrait.isMobile, true);
  assert.equal(iphonePortrait.isPortrait, true);
  assert.equal(iphonePortrait.isCompactLandscape, false);

  const phoneLandscape = evaluateMobileDevice({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36',
    maxTouchPoints: 5,
    coarsePointer: true,
    innerWidth: 844,
    innerHeight: 390,
    search: '',
  });
  assert.equal(phoneLandscape.isMobile, true);
  assert.equal(phoneLandscape.isPortrait, false);
  assert.equal(phoneLandscape.isCompactLandscape, true);

  const forcedMobile = evaluateMobileDevice({
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
    maxTouchPoints: 0,
    coarsePointer: false,
    innerWidth: 1440,
    innerHeight: 900,
    search: '?autostart=1&mobile=1',
  });
  assert.equal(forcedMobile.isMobile, true);

  setProtectedGlbKeys(['rx7_yellow']);
  assert.equal(evictUnusedGlbTemplates(['rx7_yellow']), 0);
  assert.ok(getCachedGlbTemplateCount() >= 0);
});

test('multiplayer traffic preserves NPCs ahead of trailing players and populates separated clusters densely', () => {
  const rand = makeSeededRand(4242);
  const traffic = createTrafficState();
  seedInitialTraffic(traffic, 1000, 'adaptive', rand, 'shuto_c1', 'adaptive');
  const trailingNpc = traffic.npcs.find((n) => n.z >= 1020 && n.z <= 1060) ?? traffic.npcs[0];
  assert.ok(trailingNpc, 'Should seed initial NPC ahead of trailing player');
  const trackedId = trailingNpc.id;

  // Player A at 1000, Player B at 1150 (150m apart): trailing player's ahead NPC must NOT vanish!
  for (let i = 0; i < 15; i++) {
    stepTrafficAI(traffic, 1075, 'adaptive', 1 / 20, rand, 190, 0, false, {
      mapId: 'shuto_c1',
      anchorZs: [1000, 1150],
    });
  }
  assert.ok(
    traffic.npcs.some((n) => n.id === trackedId),
    'NPCs ahead of trailing player must stay alive when another player is 150m ahead'
  );

  // Two separated clusters (1000 and 1650): both clusters should populate dense traffic
  for (let i = 0; i < 60; i++) {
    stepTrafficAI(traffic, 1325, 'adaptive', 1 / 20, rand, 195, 0, false, {
      mapId: 'shuto_c1',
      anchorZs: [1000, 1650],
    });
  }
  const nearA = traffic.npcs.filter((n) => n.z >= 980 && n.z <= 1540).length;
  const nearB = traffic.npcs.filter((n) => n.z >= 1630 && n.z <= 2200).length;
  assert.ok(nearA >= 12, `Trailing cluster should have dense traffic (got ${nearA})`);
  assert.ok(nearB >= 12, `Leading cluster should have dense traffic (got ${nearB})`);
});

test('PvP cop interceptors share identical tuned performance and PvP robbers heal slowly', () => {
  const copA = createInitialPlayerState();
  const copB = createInitialPlayerState();
  copA.speedKmh = 120;
  copB.speedKmh = 120;

  for (let i = 0; i < 120; i++) {
    stepPlayerPhysics(copA, { throttle: true, brake: false, left: false, right: false, boost: true }, 1 / 60, i / 60, false, {
      carModel: 'jdm_sport_99',
      copSpeedBonusKmh: 26,
      copAccelBonusMult: 1.15,
      copNosBonusMult: 2.0,
      copInterceptorParity: true,
    });
    stepPlayerPhysics(copB, { throttle: true, brake: false, left: false, right: false, boost: true }, 1 / 60, i / 60, false, {
      carModel: 'thunderbolt_96',
      tuning: { ...createDefaultTuning(), engine: 'stock' },
      copSpeedBonusKmh: 26,
      copAccelBonusMult: 1.15,
      copNosBonusMult: 2.0,
      copInterceptorParity: true,
    });
  }
  assert.ok(Math.abs(copA.speedKmh - copB.speedKmh) < 0.01, `Both cop cars must perform identically (${copA.speedKmh} vs ${copB.speedKmh})`);
  assert.ok(copA.speedKmh > 250, `Tuned PvP cop should reach high interceptor speed in 2s (got ${copA.speedKmh})`);

  // PvP robber must NOT heal at 45m and heals slowly (+1.1/s) past 75m
  const noHeal45 = stepRobberPursuitHp({ hp: 50, wasPursued: true, closestCopDist: 45, robberSpeedKmh: 220, dt: 1.0, isPvp: true });
  assert.equal(noHeal45.hp, 50, 'PvP robber at 45m must not heal');
  const slowHeal80 = stepRobberPursuitHp({ hp: 50, wasPursued: false, closestCopDist: 80, robberSpeedKmh: 220, dt: 1.0, isPvp: true });
  assert.ok(slowHeal80.hp > 50 && slowHeal80.hp <= 52, `PvP robber should heal slowly (got ${slowHeal80.hp})`);
});

test('JCT separator zones balance both split branches and actively prevent 2-lane rolling blocks', () => {
  const rand = makeSeededRand(7788);
  const traffic = createTrafficState();
  // Approach Shibaura JCT fork (300m..900m on shuto_c1)
  seedInitialTraffic(traffic, 220, 'adaptive', rand, 'shuto_c1', 'adaptive');
  for (let i = 0; i < 80; i++) {
    stepTrafficAI(traffic, 220 + i * 2.5, 'adaptive', 1 / 20, rand, 210, 0, false, {
      mapId: 'shuto_c1',
      trafficSpeed: 'adaptive',
      roadSplitsEnabled: true,
    });
  }

  const leftForkCars = traffic.npcs.filter(
    (n) => !n.isOncoming && n.z >= 370 && n.z <= 830 && (n.lane === 0 || n.lane === 1)
  );
  const rightForkCars = traffic.npcs.filter(
    (n) => !n.isOncoming && n.z >= 370 && n.z <= 830 && (n.lane === 3 || n.lane === 4)
  );
  assert.ok(leftForkCars.length >= 2, `Left split branch should have cars (got ${leftForkCars.length})`);
  assert.ok(rightForkCars.length >= 2, `Right split branch should have cars (got ${rightForkCars.length})`);

  // Explicitly create a worst-case 2-car rolling side-by-side bottleneck in [0, 1] inside the fork
  const pairTraffic = createTrafficState();
  const slowA = spawnNpcAt(pairTraffic, 0, 500, 'box_truck', rand, 'shuto_c1', 'standard', { roadSplitsEnabled: true });
  const slowB = spawnNpcAt(pairTraffic, 1, 501, 'sedan', rand, 'shuto_c1', 'standard', { roadSplitsEnabled: true });
  slowA.speedKmh = 64;
  slowA.baseSpeedKmh = 64;
  slowB.speedKmh = 66;
  slowB.baseSpeedKmh = 66;

  for (let i = 0; i < 100; i++) {
    stepTrafficAI(pairTraffic, 420 + i * 0.9, 'adaptive', 1 / 20, rand, 210, 0, false, {
      mapId: 'shuto_c1',
      roadSplitsEnabled: true,
    });
  }
  const splitGap = Math.abs(slowA.z - slowB.z);
  assert.ok(splitGap >= 24, `Rolling split-lane cars must open a real weave gap (got ${splitGap.toFixed(1)}m)`);
});

test('adaptive traffic with oncoming stays dense without huge dead gaps while preserving weave paths', () => {
  const rand = makeSeededRand(55123);
  const traffic = createTrafficState();
  seedInitialTraffic(traffic, 0, 'adaptive', rand, 'shuto_c1', 'adaptive', undefined, true);

  let playerZ = 0;
  let worstMaxGap = 0;
  let minMainAhead = Infinity;
  for (let step = 0; step < 240; step++) {
    playerZ += 3.6; // ~260 km/h at 20Hz
    stepTrafficAI(traffic, playerZ, 'adaptive', 1 / 20, rand, 260, 0, false, {
      mapId: 'shuto_c1',
      trafficSpeed: 'adaptive',
      oncomingTraffic: true,
    });
    if (step > 20 && step % 20 === 0) {
      const aheadMain = traffic.npcs
        .filter((n) => !n.isOncoming && !n.isRoadblock && n.z >= playerZ + 25 && n.z <= playerZ + 600)
        .sort((a, b) => a.z - b.z);
      if (aheadMain.length < minMainAhead) minMainAhead = aheadMain.length;
      let prevZ = playerZ + 25;
      for (const car of aheadMain) {
        worstMaxGap = Math.max(worstMaxGap, car.z - prevZ);
        prevZ = car.z;
      }
    }
  }
  assert.ok(minMainAhead >= 20, `Adaptive mode with oncoming must keep dense main traffic ahead (min=${minMainAhead})`);
  assert.ok(worstMaxGap < 120, `Adaptive mode must avoid huge empty dead zones (worst gap=${worstMaxGap.toFixed(1)}m)`);
});

test('trailing NPC cars brake to 0 and never rear-end a stopped or crashed player', () => {
  const rand = makeSeededRand(31337);
  const traffic = createTrafficState();
  const clearOpts = { roadSplitsEnabled: false };
  // Boxed scenario: lanes 1 and 3 have stopped hazard vehicles beside the player so sedan CANNOT swerve
  const blockerLeft = spawnNpcAt(traffic, 1, 244, 'box_truck', rand, 'shuto_c1', 'standard', clearOpts);
  const blockerRight = spawnNpcAt(traffic, 3, 244, 'box_truck', rand, 'shuto_c1', 'standard', clearOpts);
  blockerLeft.speedKmh = 0;
  blockerLeft.baseSpeedKmh = 0;
  blockerRight.speedKmh = 0;
  blockerRight.baseSpeedKmh = 0;

  const behindSedan = spawnNpcAt(traffic, 2, 205, 'sedan', rand, 'shuto_c1', 'standard', clearOpts);
  behindSedan.speedKmh = 115;
  behindSedan.baseSpeedKmh = 115;

  const stoppedPlayer = {
    x: laneToX(2),
    z: 260,
    speedKmh: 0,
    width: PLAYER_DIMENSIONS.width,
    length: PLAYER_DIMENSIONS.length,
  };

  for (let i = 0; i < 100; i++) {
    blockerLeft.z = 244;
    blockerLeft.speedKmh = 0;
    blockerRight.z = 244;
    blockerRight.speedKmh = 0;
    stepTrafficAI(traffic, stoppedPlayer.z, 'normal', 1 / 20, rand, stoppedPlayer.speedKmh, stoppedPlayer.x, false, {
      mapId: 'shuto_c1',
      roadSplitsEnabled: false,
      playerObstacles: [stoppedPlayer],
    });
    const dx = Math.abs(behindSedan.x - stoppedPlayer.x);
    const dz = Math.abs(behindSedan.z - stoppedPlayer.z);
    assert.ok(
      !(dx < (NPC_DIMENSIONS.sedan.width + PLAYER_DIMENSIONS.width) * 0.5 && dz < (NPC_DIMENSIONS.sedan.length + PLAYER_DIMENSIONS.length) * 0.5),
      `Trailing NPC must never overlap or rear-end stopped player (dx=${dx.toFixed(2)}, dz=${dz.toFixed(2)})`
    );
  }

  const combinedHalfL = (NPC_DIMENSIONS.sedan.length + PLAYER_DIMENSIONS.length) * 0.5;
  const bumperGap = stoppedPlayer.z - behindSedan.z - combinedHalfL;
  assert.ok(bumperGap >= 0.8 && bumperGap <= 6.5, `Trailing NPC must stop tightly behind player without a huge 3-car gap (gap=${bumperGap.toFixed(2)}m)`);
  assert.ok(behindSedan.speedKmh <= 2, `Trailing NPC should come to a full stop behind stopped player (got ${behindSedan.speedKmh.toFixed(1)} km/h)`);
  assert.equal(behindSedan.isBraking, true, 'Trailing NPC must illuminate brake lights when stopped behind player');
  assert.equal(behindSedan.crashHazardTimer ?? 0, 0, 'Un-crashed stopping NPC must not flash false crash hazards');

  // Unboxed scenario: open adjacent lane allows trailing coupe to swerve or stop without ever colliding!
  const swerveTraffic = createTrafficState();
  const fastCoupe = spawnNpcAt(swerveTraffic, 2, 218, 'coupe', rand);
  fastCoupe.speedKmh = 128;
  fastCoupe.baseSpeedKmh = 128;
  fastCoupe.laneChangeCooldown = 0;

  for (let i = 0; i < 70; i++) {
    stepTrafficAI(swerveTraffic, stoppedPlayer.z, 'normal', 1 / 20, rand, 0, stoppedPlayer.x, false, {
      mapId: 'shuto_c1',
      playerObstacles: [stoppedPlayer],
    });
    const dx = Math.abs(fastCoupe.x - stoppedPlayer.x);
    const dz = Math.abs(fastCoupe.z - stoppedPlayer.z);
    assert.ok(
      !(dx < (NPC_DIMENSIONS.coupe.width + PLAYER_DIMENSIONS.width) * 0.5 && dz < (NPC_DIMENSIONS.coupe.length + PLAYER_DIMENSIONS.length) * 0.5),
      `Unboxed trailing NPC must swerve or brake without hitting player (dx=${dx.toFixed(2)}, dz=${dz.toFixed(2)})`
    );
  }
  const movedOrStopped = fastCoupe.targetLane !== 2 || fastCoupe.speedKmh < 5;
  assert.equal(movedOrStopped, true, 'Unboxed trailing NPC should swerve to a clear lane or stop safely');
});

test('chain-reaction braking stops cars behind stopped NPCs and anti-grief unblocks intentional parkers', () => {
  const rand = makeSeededRand(90909);
  const traffic = createTrafficState();

  const bLeft = spawnNpcAt(traffic, 1, 90, 'box_truck', rand);
  const bRight = spawnNpcAt(traffic, 3, 90, 'box_truck', rand);
  bLeft.speedKmh = 0;
  bLeft.baseSpeedKmh = 0;
  bRight.speedKmh = 0;
  bRight.baseSpeedKmh = 0;

  const car1 = spawnNpcAt(traffic, 2, 72, 'sedan', rand);
  car1.speedKmh = 95;
  car1.baseSpeedKmh = 95;

  const car2 = spawnNpcAt(traffic, 2, 25, 'wagon', rand);
  car2.speedKmh = 115;
  car2.baseSpeedKmh = 115;

  const stoppedPlayer = {
    x: laneToX(2),
    z: 110,
    speedKmh: 0,
    width: PLAYER_DIMENSIONS.width,
    length: PLAYER_DIMENSIONS.length,
    stoppedSec: 0,
  };

  for (let i = 0; i < 120; i++) {
    bLeft.z = 90;
    bLeft.speedKmh = 0;
    bRight.z = 90;
    bRight.speedKmh = 0;
    stepTrafficAI(traffic, stoppedPlayer.z, 'normal', 1 / 20, rand, 0, stoppedPlayer.x, false, {
      mapId: 'shuto_c1',
      playerObstacles: [stoppedPlayer],
    });
  }

  assert.ok(car1.speedKmh <= 2, `Lead trailing NPC must stop behind player (got ${car1.speedKmh.toFixed(1)})`);
  assert.ok(car2.speedKmh <= 2, `Second NPC in chain behind stopped NPC must also stop (got ${car2.speedKmh.toFixed(1)})`);
  assert.ok(car1.z - car2.z > (NPC_DIMENSIONS.sedan.length + NPC_DIMENSIONS.wagon.length) * 0.5, 'Chain cars must not overlap each other');

  // Anti-grief: once a player deliberately parks >= 5.5s, trailing traffic resumes rolling past so they cannot freeze the highway
  stoppedPlayer.stoppedSec = 6.0;
  for (let i = 0; i < 60; i++) {
    bLeft.z = 90;
    bLeft.speedKmh = 0;
    bRight.z = 90;
    bRight.speedKmh = 0;
    stepTrafficAI(traffic, stoppedPlayer.z, 'normal', 1 / 20, rand, 0, stoppedPlayer.x, false, {
      mapId: 'shuto_c1',
      playerObstacles: [stoppedPlayer],
    });
  }
  assert.ok(car1.speedKmh > 25, `Anti-grief should let cars resume driving past a 6s parked player (got ${car1.speedKmh.toFixed(1)} km/h)`);
});

test('Krillion Damerau-Levenshtein verifier enforces all 4 autocorrect guardrails and Puffer Party outcomes', () => {
  const instruments = KRILLION_QUESTIONS.find((q) => q.id === 'instruments')!;
  assert.ok(instruments, 'Instruments question must exist');

  // 1) Adjacent transposition within 5..7 char budget -> autocorrected
  assert.equal(damerauLevenshtein('giutar', 'guitar'), 1);
  const guitarRes = verifyKrillionAnswer('giutar', instruments, instruments.lookupIndex);
  assert.equal(guitarRes.valid, true);
  assert.equal(guitarRes.autocorrected, true);
  assert.equal(guitarRes.matched, 'Guitar');
  assert.equal(guitarRes.edits, 1);

  // 2) Long word (8+ chars) allows up to 2 edits
  const hurdyRes = verifyKrillionAnswer('hurdy gurdi', instruments, instruments.lookupIndex);
  assert.equal(hurdyRes.valid, true);
  assert.equal(hurdyRes.autocorrected, true);
  assert.equal(hurdyRes.matched, 'Hurdy-Gurdy');

  // 3) Short word (<=4 chars) requires exact match (catt -> rejected)
  const animals = KRILLION_QUESTIONS.find((q) => q.id === 'animals')!;
  const cattRes = verifyKrillionAnswer('catt', animals, animals.lookupIndex);
  assert.equal(cattRes.valid, false);
  assert.equal(cattRes.reason, 'too_short_for_autocorrect');

  // 4) First-letter lock under 8 chars (beear -> pear rejected)
  const fruits = KRILLION_QUESTIONS.find((q) => q.id === 'fruits_veggies')!;
  const beearRes = verifyKrillionAnswer('beear', fruits, fruits.lookupIndex);
  assert.equal(beearRes.valid, false);

  // 5) Ambiguity rejection when two different canonical answers tie at edit distance 1
  const ambigQ = {
    id: 'ambig_test',
    prompt: 'TEST',
    source: 'category' as const,
    answers: {
      mango: { display: 'Mango', tier: 'surface' as const, rarity: 10 },
      mamey: { display: 'Mamey', tier: 'abyssal' as const, rarity: 90 },
    },
  };
  const ambigIdx = buildLookupIndex(ambigQ);
  const ambigRes = verifyKrillionAnswer('mamgo', ambigQ, ambigIdx);
  // mamgo -> mango (1 sub), mamey (2 subs); test actual 1-edit tie: "manga" vs "mange" -> "mango" (1) & "mange" (1)
  const tieQ = {
    id: 'tie_test',
    prompt: 'TEST',
    source: 'category' as const,
    answers: {
      mango: { display: 'Mango', tier: 'surface' as const, rarity: 10 },
      mange: { display: 'Mange', tier: 'abyssal' as const, rarity: 90 },
    },
  };
  const tieRes = verifyKrillionAnswer('mangx', tieQ, buildLookupIndex(tieQ));
  assert.equal(tieRes.valid, false);
  assert.equal(tieRes.reason, 'ambiguous_typo');
  assert.ok(ambigRes);

  // 6) Lexical prompt disables autocorrect completely (quatar -> qatar rejected)
  const qNoU = {
    id: 'test_lexical_q',
    prompt: 'Word with Q without U',
    source: 'lexical' as const,
    answers: {
      qatar: { display: 'Qatar', tier: 'reef' as const, rarity: 40 },
    },
  };
  const qNoUIndex = buildLookupIndex(qNoU);
  const quatarRes = verifyKrillionAnswer('quatar', qNoU, qNoUIndex);
  assert.equal(quatarRes.valid, false);
  assert.equal(quatarRes.reason, 'exact_required');
  const qatarExact = verifyKrillionAnswer('qatar', qNoU, qNoUIndex);
  assert.equal(qatarExact.valid, true);
  assert.equal(qatarExact.autocorrected, false);

  // 7) Broad categories (100+ questions), 2-min scaled round & 30s per-question rotation
  assert.ok(KRILLION_QUESTIONS.length >= 100, `Expected >= 100 Krillion questions, got ${KRILLION_QUESTIONS.length}`);
  assert.equal(computeKrillionRoundDurationSec(10), 120);
  assert.equal(computeKrillionRoundDurationSec(15), 180);
  assert.equal(computeKrillionRoundDurationSec(20), 240);
  assert.equal(computeKrillionQuestionDurationSec(10), 30);
  assert.equal(computeKrillionQuestionDurationSec(15), 45);
  const animalsQ = KRILLION_QUESTIONS.find((q) => q.id === 'animals')!;
  const monkeyRes = verifyKrillionAnswer('monkey', animalsQ, animalsQ.lookupIndex);
  assert.equal(monkeyRes.valid, true);
  assert.equal(monkeyRes.matched, 'Monkey');

  const chimpRes = verifyKrillionAnswer('chimpanzee', animalsQ, animalsQ.lookupIndex);
  assert.equal(chimpRes.valid, true);
  assert.equal(chimpRes.matched, 'Chimpanzee');
  assert.notEqual(chimpRes.canonicalKey, monkeyRes.canonicalKey);

  const whaleRes = verifyKrillionAnswer('whale', animalsQ, animalsQ.lookupIndex);
  const orcaRes = verifyKrillionAnswer('orca', animalsQ, animalsQ.lookupIndex);
  assert.equal(whaleRes.valid, true);
  assert.equal(orcaRes.valid, true);
  assert.notEqual(whaleRes.canonicalKey, orcaRes.canonicalKey);

  const botPick = pickKrillionBotAnswer(animalsQ, ['dog', 'cat'], () => 0);
  assert.ok(botPick && !['dog', 'cat'].includes(botPick.canonicalKey));

  const turnKr = {
    active: true,
    roundNumber: 1,
    questionId: 'animals',
    prompt: animalsQ.prompt,
    source: animalsQ.source,
    remainingSec: 36,
    totalSec: 36,
    turnPlayerId: 'p1',
    turnRemainingSec: KRILLION_TURN_DURATION_SEC,
    turnTotalSec: KRILLION_TURN_DURATION_SEC,
    turnIndex: 0,
    usedAnswers: [],
    scores: [
      { id: 'p1', name: 'A', score: 0, heartsLeft: 3, answerCount: 0, liveTyping: 'mon' },
      { id: 'p2', name: 'B', score: 0, heartsLeft: 3, answerCount: 0, lastAnswer: 'Cat' },
    ],
  };
  assert.equal(advanceKrillionTurn(turnKr), true);
  assert.equal(turnKr.turnPlayerId, 'p2');
  assert.equal(turnKr.turnIndex, 1);
  assert.equal(turnKr.scores[0].liveTyping, '');
  assert.equal(turnKr.scores[1].lastAnswer, undefined);

  // When questionRemainingSec <= 0 and a turn finishes, advanceKrillionTurn rotates to a new question
  const rotKr = {
    active: true,
    roundNumber: 1,
    questionNumber: 1,
    questionId: 'animals',
    prompt: animalsQ.prompt,
    source: animalsQ.source,
    questionRemainingSec: 0,
    questionTotalSec: 30,
    usedQuestionIds: ['animals'],
    remainingSec: 90,
    totalSec: 120,
    turnPlayerId: 'p1',
    turnRemainingSec: KRILLION_TURN_DURATION_SEC,
    turnTotalSec: KRILLION_TURN_DURATION_SEC,
    turnIndex: 0,
    usedAnswers: ['dog', 'cat'],
    scores: [
      { id: 'p1', name: 'A', score: 100, heartsLeft: 3, answerCount: 1, lastAnswer: 'Dog' },
      { id: 'p2', name: 'B', score: 100, heartsLeft: 3, answerCount: 1, lastAnswer: 'Cat' },
    ],
  };
  assert.equal(advanceKrillionTurn(rotKr), true);
  assert.notEqual(rotKr.questionId, 'animals');
  assert.equal(rotKr.questionNumber, 2);
  assert.equal(rotKr.usedAnswers.length, 0);
  assert.equal(rotKr.scores[0].lastAnswer, undefined);
  assert.equal(rotKr.scores[1].lastAnswer, undefined);

  // 8) Outcome evaluator & safe autopilot cruise
  const out = evaluateKrillionOutcomes(
    [
      { id: 'p1', name: 'A', score: 690, heartsLeft: 3, answerCount: 2 },
      { id: 'p2', name: 'B', score: 0, heartsLeft: 0, answerCount: 0 },
    ],
    true
  );
  assert.equal(out.outcomesById.p1, 'buff_major');
  assert.equal(out.outcomesById.p2, 'penalty');

  const autoPlayer = createInitialPlayerState();
  autoPlayer.speedKmh = 210;
  const autoInput = computeKrillionAutopilotInput(autoPlayer, [], 'shuto_c1');
  assert.equal(autoInput.brake, true, 'Autopilot should gently slow fast cars down to safe cruise');
  assert.equal(autoInput.boost, false, 'Autopilot must never boost');
});

test('compact SyncedNpcTuple round-trips cleanly and stopped players still receive traffic from behind', () => {
  const sample: SyncedNpcPacket = {
    id: 42,
    type: 'box_truck',
    specSeed: 9123,
    driverKind: 'slowpoke',
    lane: 2,
    targetLane: 3,
    x: 1.75,
    z: 840.25,
    speedKmh: 88.5,
    isBraking: true,
    signalDir: 1,
    yaw: -0.042,
    isOncoming: false,
    crashVx: 1.2,
    crashYawVel: -0.5,
    crashSpinTimer: 0.4,
    crashHazardTimer: 2.5,
    tunnelJackknife: false,
    isRoadblock: true,
  };
  const packed = packNpcTuple(sample);
  assert.ok(Array.isArray(packed), 'packNpcTuple should produce compact array');
  const unpacked = unpackNpcTuple(packed);
  assert.equal(unpacked.id, sample.id);
  assert.equal(unpacked.type, sample.type);
  assert.equal(unpacked.driverKind, sample.driverKind);
  assert.equal(unpacked.signalDir, 1);
  assert.equal(unpacked.isBraking, true);
  assert.equal(unpacked.isRoadblock, true);
  assert.equal(unpacked.crashHazardTimer, 2.5);

  const rand = makeSeededRand(77);
  const stoppedState = createTrafficState();
  const stoppedZ = 600;
  for (let i = 0; i < 60; i++) {
    stepTrafficAI(stoppedState, stoppedZ, 'normal', 1 / 60, rand, 0, laneToX(2), false, {
      mapId: 'shuto_c1',
      playerObstacles: [{ x: laneToX(2), z: stoppedZ, speedKmh: 0, stoppedSec: 1.0 }],
    });
  }
  const trailingBehind = stoppedState.npcs.filter((n) => !n.isOncoming && n.z < stoppedZ - 20);
  assert.ok(
    trailingBehind.length >= 2,
    `Stopped player must still get incoming traffic spawning behind them (got ${trailingBehind.length})`
  );
});

test('high-speed boost preserves ahead traffic with zero visible pop-in and JCT branching defaults off', () => {
  assert.equal(
    DEFAULT_ROOM_SETTINGS.jctBranchingEnabled,
    false,
    'Discontinuous mid-run JCT map teleport branching should default off'
  );
  const rand = makeSeededRand(9090);
  const traffic = createTrafficState();
  seedInitialTraffic(traffic, 0, 'adaptive', rand, 'shuto_c1', 'adaptive', {
    roadSplitsEnabled: true,
    constructionZonesEnabled: true,
  }, true);

  let pz = 0;
  const speedKmh = 420;
  let minVisibleAhead = 999;
  const dt = 0.05;
  for (let tick = 0; tick < 1800; tick++) {
    pz += (speedKmh / 3.6) * dt;
    const prevIds = new Set(traffic.npcs.map((n) => n.id));
    stepTrafficAI(traffic, pz, 'adaptive', dt, rand, speedKmh, 0, false, {
      mapId: 'shuto_c1',
      trafficSpeed: 'adaptive',
      oncomingTraffic: true,
      roadSplitsEnabled: true,
      constructionZonesEnabled: true,
    });
    for (const npc of traffic.npcs) {
      if (!prevIds.has(npc.id) && npc.z >= pz - 20 && npc.z <= pz + 510) {
        assert.fail(`Runtime spawned NPC #${npc.id} inside visible front window at z=${npc.z.toFixed(1)} (player=${pz.toFixed(1)})`);
      }
    }
    const visAhead = traffic.npcs.filter((n) => !n.isOncoming && n.z > pz && n.z <= pz + 490).length;
    if (visAhead < minVisibleAhead) minVisibleAhead = visAhead;
  }
  assert.ok(minVisibleAhead >= 12, `Sustained 420 km/h boost must never starve ahead traffic (minVis=${minVisibleAhead})`);
});

test('catch-up buff is toggleable, strictly non-permanent, and eyeComfortMode defaults off', () => {
  assert.equal(DEFAULT_GRAPHICS_SETTINGS.eyeComfortMode, false);
  assert.equal(DEFAULT_GRAPHICS_SETTINGS.antialiasing, false);
  assert.equal(DEFAULT_GRAPHICS_SETTINGS.minimalHud, false);
  assert.equal(DEFAULT_ROOM_SETTINGS.catchUpEnabled, false);

  const p = createInitialPlayerState();
  p.speedKmh = 210;
  p.cleanStreakSec = 4.0;
  p.z = 1000;

  // 1) Disabled toggle -> 0 buff even 2,000m behind
  const offRes = computeCatchUpBuff(false, p, 3000);
  assert.equal(offRes.active, false);
  assert.equal(offRes.speedBonusKmh, 0);
  assert.equal(offRes.accelMult, 1);

  // 2) Enabled & 1,500m behind leader while clean -> full capped assist
  const onRes = computeCatchUpBuff(true, p, 2500);
  assert.equal(onRes.active, true);
  assert.equal(onRes.speedBonusKmh, 18);
  assert.ok(onRes.accelMult > 1.1 && onRes.nosRegenMult > 1.5);

  // 3) Caught back within 280m or 1st place -> shuts off completely (non-permanent)
  p.z = 2320;
  const closeRes = computeCatchUpBuff(true, p, 2500);
  assert.equal(closeRes.active, false);
  assert.equal(closeRes.speedBonusKmh, 0);
  assert.equal(closeRes.accelMult, 1);

  const leaderRes = computeCatchUpBuff(true, { ...p, z: 2600 }, 2500);
  assert.equal(leaderRes.active, false);
  assert.equal(leaderRes.speedBonusKmh, 0);

  // 4) Crash immediately clears buff even if 2,000m back
  const crashed = createInitialPlayerState();
  crashed.z = 500;
  crashed.speedKmh = 180;
  crashed.cleanStreakSec = 5;
  applyCollisionImpact(crashed, 0);
  const crashRes = computeCatchUpBuff(true, crashed, 2500);
  assert.equal(crashRes.active, false);
  assert.equal(crashRes.speedBonusKmh, 0);
});









