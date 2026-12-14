import {
  ONCOMING_OUTER_WALL_X,
  clampCarOutsideRoadHazards,
  getRoadBoundsAtZ,
  getSafeLaneRangeAtZ,
  isLaneBlockedByRoadHazard,
  RoadHazardOptions,
} from './roadLayout';
import {
  HIGHWAY_CONFIG,
  MapId,
  NpcVehicle,
  PLAYER_DIMENSIONS,
  PlayerRole,
  laneToX,
} from './types';

export interface StreetRivalDifficultyProfile {
  minSpeed: number;
  maxSpeed: number;
  cruiseOffset: number;
  weaveSkill: number;
  scoreRate: number;
}

export interface StreetRivalAgent {
  id: string;
  slot: number;
  role: PlayerRole;
  isBot: boolean;
  isCopUnit?: boolean;
  inLobby?: boolean;
  bustedOut?: boolean;
  passiveMode?: boolean;
  x: number;
  z: number;
  vx?: number;
  speedKmh: number;
  yaw: number;
  isBraking: boolean;
  isBoosting: boolean;
  hazardsOn: boolean;
  score: number;
  combo: number;
  targetLane?: number;
  laneTimer?: number;
  laneCommitTimer?: number;
  targetOffsetZ?: number;
  minOffsetZ?: number;
  maxOffsetZ?: number;
  ramStunTimer?: number;
}

export interface StepStreetRivalParams {
  racer: StreetRivalAgent;
  allRacers: StreetRivalAgent[];
  npcs: NpcVehicle[];
  dt: number;
  anchorZ: number;
  anchorSpeed: number;
  hasHumans: boolean;
  gameMode: string;
  crownHolder?: StreetRivalAgent | null;
  pvpCop?: StreetRivalAgent | null;
  diff: StreetRivalDifficultyProfile;
  mapId: MapId;
  oncomingTraffic: boolean;
  hazardOpts: RoadHazardOptions;
  rng?: () => number;
}

function nearestLaneIndex(x: number, minLane: number, maxLane: number): number {
  const raw = Math.round((x + 7.2) / HIGHWAY_CONFIG.LANE_WIDTH);
  return Math.max(minLane, Math.min(maxLane, raw));
}

/**
 * Evaluates whether a candidate lane is safe to move into RIGHT NOW without cutting off
 * or phasing into any NPC vehicle or another rival racer, and scores its open sightline ahead.
 */
function evaluateCandidateLane(
  lane: number,
  racer: StreetRivalAgent,
  allRacers: StreetRivalAgent[],
  npcs: NpcVehicle[],
  mapId: MapId,
  hazardOpts: RoadHazardOptions,
  preferredLane: number
): { safe: boolean; score: number } {
  if (isLaneBlockedByRoadHazard(lane, racer.z, 130, mapId, hazardOpts)) {
    return { safe: false, score: -1e6 };
  }

  const laneX = laneToX(lane);
  const botMps = racer.speedKmh / 3.6;
  let nearestForwardGap = 110;

  // Check NPC traffic in candidate lane (side blind spot + forward closing gap)
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    if (npc.isOncoming) continue;
    if (Math.abs(npc.x - laneX) > 2.25) continue;
    const dz = npc.z - racer.z;
    // Immediate side-by-side / blind-spot safety envelope
    if (dz > -13 && dz < 16) {
      return { safe: false, score: -1e5 };
    }
    if (dz >= 16 && dz < nearestForwardGap) {
      nearestForwardGap = dz;
    }
    // Check fast closing from behind or slow vehicle just ahead
    const relMps = npc.speedKmh / 3.6 - botMps;
    if (dz >= 16 && dz < 34 && relMps < -6 && dz + relMps * 0.9 < 10) {
      return { safe: false, score: -1e5 };
    }
  }

  // Check ALL other rival racers (bots & humans) — full mutual awareness!
  for (let i = 0; i < allRacers.length; i++) {
    const other = allRacers[i];
    if (other.id === racer.id || other.inLobby || other.bustedOut || other.passiveMode) continue;
    // Account for where the other rival currently is AND where they are steering toward
    const otherLaneX = other.targetLane !== undefined ? laneToX(other.targetLane) : other.x;
    const inCandidate =
      Math.abs(other.x - laneX) < 2.45 ||
      (other.isBot && Math.abs(otherLaneX - laneX) < 1.6 && Math.abs(other.z - racer.z) < 16);
    if (!inCandidate) continue;

    const dz = other.z - racer.z;
    const relMps = other.speedKmh / 3.6 - botMps;
    // Never swerve into another rival's side or blind spot!
    if (dz > -15 && dz < 17) {
      return { safe: false, score: -1e5 };
    }
    // Fast rival approaching from behind in that lane -> yield / don't cut them off
    if (dz <= -15 && dz > -34 && relMps > 5 && dz + relMps * 0.9 > -10) {
      return { safe: false, score: -1e5 };
    }
    if (dz >= 17 && dz < nearestForwardGap) {
      nearestForwardGap = dz;
    }
  }

  // Human-like preference: reward wide open road ahead, gently bias toward natural slot lane
  const prefPenalty = Math.abs(lane - preferredLane) * 4.5;
  const distPenalty = Math.abs(laneX - racer.x) * 1.4;
  return {
    safe: true,
    score: nearestForwardGap - prefPenalty - distPenalty,
  };
}

/**
 * Human-like street-racer AI step with:
 * - Smooth bounded lateral acceleration & velocity (vx) — zero teleporting across lanes!
 * - Full mutual awareness of NPC traffic AND all other rival racers (drafting, overtaking, braking when boxed in).
 * - Physically consistent highway positions — NEVER warps an ahead rival behind the player ("no phantom lapping").
 */
export function stepStreetRivalBot(params: StepStreetRivalParams): void {
  const {
    racer,
    allRacers,
    npcs,
    dt,
    anchorZ,
    anchorSpeed,
    hasHumans,
    gameMode,
    crownHolder,
    pvpCop,
    diff,
    mapId,
    oncomingTraffic,
    hazardOpts,
    rng = Math.random,
  } = params;

  const clampedDt = Math.max(0.001, Math.min(0.1, dt));
  const [safeMinLane, safeMaxLane] = getSafeLaneRangeAtZ(racer.z, 130, mapId, hazardOpts);
  const currentLane = nearestLaneIndex(racer.x, safeMinLane, safeMaxLane);
  if (racer.targetLane === undefined) {
    racer.targetLane = currentLane;
  }
  racer.targetLane = Math.max(safeMinLane, Math.min(safeMaxLane, racer.targetLane));

  // Subtle per-slot human personality (preferred cruise lane + patience)
  const preferredLane = Math.max(
    safeMinLane,
    Math.min(safeMaxLane, (racer.slot % 3) + 1)
  );
  const minOff = racer.minOffsetZ ?? 16;
  const maxOff = racer.maxOffsetZ ?? 34;

  let modePaceBonus = 0;
  let desiredZ = anchorZ + (racer.targetOffsetZ ?? (minOff + maxOff) * 0.5) + diff.cruiseOffset;

  if (gameMode === 'cruise') {
    modePaceBonus = -12;
    desiredZ = anchorZ + Math.max(-20, Math.min(36, racer.targetOffsetZ ?? 16));
  } else if (gameMode === 'crew_mode') {
    desiredZ = anchorZ + Math.max(-14, Math.min(24, (racer.targetOffsetZ ?? 12) * 0.55));
  } else if (gameMode === 'competitive' || gameMode === 'sprint') {
    modePaceBonus = 10;
  } else if (gameMode === 'cops_robbers_pvp' && racer.role === 'robber') {
    if (pvpCop && Math.abs(pvpCop.z - racer.z) < 75) {
      modePaceBonus = 14;
      desiredZ = Math.max(desiredZ, pvpCop.z + 58);
    }
  } else if (gameMode === 'crown_tag' && crownHolder) {
    if (crownHolder.id === racer.id) {
      modePaceBonus = 12;
      desiredZ = anchorZ + 24;
    } else {
      modePaceBonus = 14;
      desiredZ = crownHolder.z + 1.5;
    }
  }

  // 1. Scan forward corridor for BOTH NPC traffic AND other rival racers!
  let blockedAhead = false;
  let blockerDist = Infinity;
  let blockerSpeed = diff.maxSpeed;
  let sideBlockedLeft = false;
  let sideBlockedRight = false;

  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    if (npc.isOncoming) continue;
    const dz = npc.z - racer.z;
    const dx = npc.x - racer.x;
    if (dz > 0 && dz < 36 && Math.abs(dx) < 2.25) {
      blockedAhead = true;
      if (dz < blockerDist) {
        blockerDist = dz;
        blockerSpeed = Math.min(blockerSpeed, npc.speedKmh);
      }
    }
    if (dz > -10 && dz < 12) {
      if (dx < -1.2 && dx > -4.8) sideBlockedLeft = true;
      if (dx > 1.2 && dx < 4.8) sideBlockedRight = true;
    }
  }

  for (let i = 0; i < allRacers.length; i++) {
    const other = allRacers[i];
    if (other.id === racer.id || other.inLobby || other.bustedOut || other.passiveMode) continue;
    const dz = other.z - racer.z;
    const dx = other.x - racer.x;
    if (dz > 0 && dz < 34 && Math.abs(dx) < 2.3) {
      blockedAhead = true;
      if (dz < blockerDist) {
        blockerDist = dz;
        blockerSpeed = Math.min(blockerSpeed, other.speedKmh);
      }
    }
    if (dz > -9 && dz < 11) {
      if (dx < -1.1 && dx > -4.7) sideBlockedLeft = true;
      if (dx > 1.1 && dx < 4.7) sideBlockedRight = true;
    }
  }

  // 2. Consistent longitudinal pacing (ZERO warping an ahead rival behind the human!)
  const zErr = desiredZ - racer.z; // negative = rival is ahead of desiredZ; positive = rival is behind
  let speedCorrection: number;
  if (hasHumans && zErr < -60) {
    // Rival genuinely pulled ahead — ease off naturally to a smooth cruise so the player can reel them back in
    speedCorrection = Math.max(-42, zErr * 0.35);
  } else {
    speedCorrection = Math.max(-28, Math.min(36, zErr * 0.55));
  }

  const baseTarget = anchorSpeed + modePaceBonus + speedCorrection;
  let desiredSpeed = Math.max(diff.minSpeed, Math.min(diff.maxSpeed, baseTarget));

  if (blockedAhead) {
    // Realistic following / braking curve based on gap to blocker (NPC or rival)
    const followBuffer = blockerDist < 14 ? -12 : blockerDist < 22 ? -3 : 4;
    desiredSpeed = Math.min(desiredSpeed, Math.max(72, blockerSpeed + followBuffer));
  }
  if ((racer.ramStunTimer ?? 0) > 0) {
    desiredSpeed = Math.min(desiredSpeed, racer.speedKmh);
  }

  const accelRate = desiredSpeed < racer.speedKmh ? 3.8 : 1.75;
  racer.speedKmh += (desiredSpeed - racer.speedKmh) * Math.min(1, clampedDt * accelRate);
  racer.z += (racer.speedKmh / 3.6) * clampedDt;
  racer.isBoosting = racer.speedKmh > diff.maxSpeed - 12 && !blockedAhead && zErr > -20;
  racer.isBraking =
    (blockedAhead && blockerDist < 26) || racer.speedKmh > desiredSpeed + 12;

  // 3. Human-like single-lane-at-a-time lane selection with commit cooldown
  racer.laneTimer = (racer.laneTimer ?? 2.8) - clampedDt;
  racer.laneCommitTimer = Math.max(0, (racer.laneCommitTimer ?? 0) - clampedDt);

  const curTargetHazardBlocked = isLaneBlockedByRoadHazard(
    racer.targetLane,
    racer.z,
    130,
    mapId,
    hazardOpts
  );

  // Urgent reaction if road hazard ahead OR boxed behind slower car once current maneuver finishes
  const wantsOvertake =
    (blockedAhead && blockerDist < 32 && racer.laneCommitTimer <= 0) ||
    curTargetHazardBlocked;
  const wantsCruiseShift = racer.laneTimer <= 0 && racer.laneCommitTimer <= 0;

  if ((racer.ramStunTimer ?? 0) <= 0 && (wantsOvertake || wantsCruiseShift)) {
    const baseLane = currentLane;
    const candidates: number[] = [];
    if (baseLane - 1 >= safeMinLane && !sideBlockedLeft) candidates.push(baseLane - 1);
    if (baseLane + 1 <= safeMaxLane && !sideBlockedRight) candidates.push(baseLane + 1);

    let chosenLane = curTargetHazardBlocked ? baseLane : racer.targetLane;
    let bestScore = curTargetHazardBlocked
      ? -1e6
      : evaluateCandidateLane(baseLane, racer, allRacers, npcs, mapId, hazardOpts, preferredLane).score;

    // In Crown Tag, hunters subtly bias toward the crown holder's side (still 1 lane at a time!)
    const crownTargetLane =
      gameMode === 'crown_tag' && crownHolder && crownHolder.id !== racer.id
        ? nearestLaneIndex(crownHolder.x, safeMinLane, safeMaxLane)
        : null;

    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      const evalRes = evaluateCandidateLane(
        cand,
        racer,
        allRacers,
        npcs,
        mapId,
        hazardOpts,
        preferredLane
      );
      if (!evalRes.safe) continue;
      let score = evalRes.score;
      if (crownTargetLane !== null) {
        const curDist = Math.abs(baseLane - crownTargetLane);
        const candDist = Math.abs(cand - crownTargetLane);
        if (candDist < curDist) score += 26;
      }
      // Require meaningful sightline improvement before changing lanes so bots don't weave pointlessly
      const threshold = wantsOvertake ? 6 : 18;
      if (score > bestScore + threshold) {
        bestScore = score;
        chosenLane = cand;
      }
    }

    // Emergency fallback if current lane is closed by construction/fork and both neighbors were tight
    if (isLaneBlockedByRoadHazard(chosenLane, racer.z, 130, mapId, hazardOpts)) {
      if (
        baseLane + 1 <= safeMaxLane &&
        !isLaneBlockedByRoadHazard(baseLane + 1, racer.z, 130, mapId, hazardOpts)
      ) {
        chosenLane = baseLane + 1;
      } else if (
        baseLane - 1 >= safeMinLane &&
        !isLaneBlockedByRoadHazard(baseLane - 1, racer.z, 130, mapId, hazardOpts)
      ) {
        chosenLane = baseLane - 1;
      } else {
        chosenLane = safeMinLane;
      }
    }

    if (chosenLane !== racer.targetLane) {
      racer.targetLane = chosenLane;
      racer.laneCommitTimer = 0.85; // Commit smoothly through the lane change
    }
    racer.laneTimer = (blockedAhead ? 0.65 : 3.2) + rng() * 2.6;
    racer.targetOffsetZ = minOff + rng() * (maxOff - minOff);
    racer.hazardsOn = false;
    racer.combo = Math.min(
      diff.scoreRate * 5.2 + 1.5,
      Math.round((racer.combo + 0.12 * diff.scoreRate) * 10) / 10
    );
    if (blockedAhead && blockerDist < 12 && rng() > diff.weaveSkill) {
      racer.combo = 1.0;
    }
    racer.score += Math.round((65 + rng() * 110) * racer.combo * diff.scoreRate * 0.4);
  }

  // 4. Smooth human-like lateral steering physics (bounded vx & acceleration — ZERO teleport shifts!)
  const targetX = laneToX(racer.targetLane);
  const dx = targetX - racer.x;
  const maxLatSpeed = 3.6 + diff.weaveSkill * 1.45; // ~4.2..5.0 m/s -> ~0.8-1.0s realistic lane change
  const maxLatAccel = 11.5; // m/s^2 smooth steering ramp in & out
  const desiredVx = Math.max(-maxLatSpeed, Math.min(maxLatSpeed, dx * 2.35));
  const prevVx = racer.vx ?? 0;
  const dvx = desiredVx - prevVx;
  const nextVx =
    prevVx + Math.sign(dvx) * Math.min(Math.abs(dvx), maxLatAccel * clampedDt);
  racer.vx = Math.abs(dx) < 0.04 && Math.abs(nextVx) < 0.08 ? 0 : nextVx;
  racer.x += racer.vx * clampedDt;

  // Clamp cleanly within highway bounds & outside road hazards
  const roadBounds = getRoadBoundsAtZ(racer.z, mapId, hazardOpts);
  const minX = oncomingTraffic
    ? ONCOMING_OUTER_WALL_X + PLAYER_DIMENSIONS.width * 0.5 + 0.1
    : roadBounds.leftEdgeX + PLAYER_DIMENSIONS.width * 0.5 + 0.08;
  const maxX = roadBounds.rightEdgeX - PLAYER_DIMENSIONS.width * 0.5 - 0.08;
  if (racer.x < minX) {
    racer.x = minX;
    racer.vx = Math.max(0, racer.vx);
  } else if (racer.x > maxX) {
    racer.x = maxX;
    racer.vx = Math.min(0, racer.vx);
  }

  const botSep = clampCarOutsideRoadHazards(racer.x, racer.z, 1.0, mapId, hazardOpts, racer.vx);
  if (botSep.hitSeparator) {
    racer.x = botSep.x;
    racer.vx = botSep.vx;
  }

  // Realistic steering yaw proportional to actual lateral velocity
  const targetYaw = Math.max(-0.135, Math.min(0.135, -racer.vx * 0.022));
  racer.yaw += (targetYaw - racer.yaw) * (1 - Math.exp(-9.5 * clampedDt));

  racer.score += Math.round((racer.speedKmh / 200) * 12 * diff.scoreRate * clampedDt * 10);
}

/**
 * Authoritative 2-pass solid bot-vs-bot separation so AI player rivals NEVER phase through each other!
 * Resolves both side-by-side overlaps and front-to-rear bumper shunts cleanly within road bounds.
 */
export function resolveBotVsBotCollisions(
  racers: StreetRivalAgent[],
  mapId: MapId = 'shuto_c1',
  oncomingTraffic: boolean = false,
  hazardOpts?: RoadHazardOptions
): number {
  const minW = PLAYER_DIMENSIONS.width + 0.14;
  const minL = PLAYER_DIMENSIONS.length + 0.22;
  let separations = 0;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < racers.length; i++) {
      const a = racers[i];
      if (!a.isBot || a.inLobby || a.bustedOut || a.passiveMode) continue;

      for (let j = i + 1; j < racers.length; j++) {
        const b = racers[j];
        if (!b.isBot || b.inLobby || b.bustedOut || b.passiveMode) continue;

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const absDx = Math.abs(dx);
        const absDz = Math.abs(dz);
        if (absDx >= minW || absDz >= minL) continue;

        separations++;
        const penX = minW - absDx;
        const penZ = minL - absDz;

        const boundsA = getRoadBoundsAtZ(a.z, mapId, hazardOpts);
        const minX = oncomingTraffic
          ? ONCOMING_OUTER_WALL_X + PLAYER_DIMENSIONS.width * 0.5 + 0.08
          : boundsA.leftEdgeX + PLAYER_DIMENSIONS.width * 0.5 + 0.08;
        const maxX = boundsA.rightEdgeX - PLAYER_DIMENSIONS.width * 0.5 - 0.08;

        if (penX < penZ * 1.25) {
          // Side-by-side separation: push each car half the overlap apart cleanly
          const dir = dx >= 0 ? 1 : -1;
          const push = penX * 0.52 + 0.03;
          a.x = Math.max(minX, Math.min(maxX, a.x - dir * push));
          b.x = Math.max(minX, Math.min(maxX, b.x + dir * push));
          // Damp inward lateral velocity and nudge target lanes apart so they stop colliding
          a.vx = Math.min(a.vx ?? 0, -dir * 1.4);
          b.vx = Math.max(b.vx ?? 0, dir * 1.4);
          if (a.targetLane !== undefined && a.targetLane === b.targetLane) {
            const [sMin, sMax] = getSafeLaneRangeAtZ(a.z, 100, mapId, hazardOpts);
            if (dir > 0 && b.targetLane + 1 <= sMax) b.targetLane += 1;
            else if (dir < 0 && a.targetLane + 1 <= sMax) a.targetLane += 1;
            else if (a.targetLane - 1 >= sMin) a.targetLane -= 1;
          }
        } else {
          // Front-to-rear bumper contact: trailing bot backs off, matches speed & triggers overtake
          const rear = dz >= 0 ? a : b;
          const front = dz >= 0 ? b : a;
          rear.z = front.z - minL - 0.06;
          rear.speedKmh = Math.max(68, Math.min(rear.speedKmh, front.speedKmh - 3));
          rear.isBraking = true;
          rear.laneTimer = Math.min(rear.laneTimer ?? 0.3, 0.25);
        }
      }
    }
  }

  return separations;
}
