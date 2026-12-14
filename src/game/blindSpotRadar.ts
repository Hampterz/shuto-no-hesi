import {
  ONCOMING_OUTER_WALL_X,
  getRoadBoundsAtZ,
  getRoadHazardAtZ,
  RoadHazardOptions,
} from './roadLayout';
import {
  HIGHWAY_CONFIG,
  MapId,
  NPC_DIMENSIONS,
  NpcVehicle,
  PLAYER_DIMENSIONS,
  PlayerPhysicsState,
  PlayerRole,
  RemoteRacerState,
} from './types';

export type AdjacentLaneStatus = 'safe' | 'danger' | 'wall';

export type AdjacentLaneReason =
  | 'clear'
  | 'blindspot'
  | 'rear_corner'
  | 'front_corner'
  | 'closing'
  | 'oncoming'
  | 'barrier'
  | 'construction'
  | 'fork';

export type ImpactCornerZone = 'none' | 'front' | 'side' | 'rear';

export interface HudNearbyVehicle {
  id: string;
  dx: number; // meters relative to player.x (+right, -left)
  dz: number; // meters relative to player.z (+ahead, -behind)
  halfW: number;
  halfL: number;
  isOncoming: boolean;
  isRival: boolean;
  isCop: boolean;
  isThreat: boolean;
  threatSide: -1 | 0 | 1;
}

export interface AdjacentLaneAssessment {
  status: AdjacentLaneStatus;
  reason: AdjacentLaneReason;
  impactCorner: ImpactCornerZone;
  timeToImpactSec: number | null;
  nearestGapMeters: number | null;
  threatIds: string[];
  targetLaneX: number;
}

export interface BlindSpotAssessment {
  left: AdjacentLaneAssessment;
  right: AdjacentLaneAssessment;
  threatIds: Set<string>;
  nearbyVehicles: HudNearbyVehicle[];
}

export interface BlindSpotEvalInput {
  player: PlayerPhysicsState;
  npcs: NpcVehicle[];
  remoteRacers: RemoteRacerState[];
  selfId: string;
  viewerRole?: PlayerRole;
  mapId?: MapId;
  oncomingTraffic?: boolean;
  roadSplitsEnabled?: boolean;
  constructionZonesEnabled?: boolean;
}

interface RadarTarget {
  id: string;
  x: number;
  z: number;
  speedKmh: number;
  halfW: number;
  halfL: number;
  isOncoming: boolean;
  isRival: boolean;
  isCop: boolean;
}

function getNpcHalfExtents(npc: NpcVehicle): { halfW: number; halfL: number } {
  const dims = NPC_DIMENSIONS[npc.type] ?? { width: 1.9, length: 4.4 };
  if (npc.tunnelJackknife) {
    return {
      halfW: dims.length * 0.45,
      halfL: dims.width * 0.65,
    };
  }
  return {
    halfW: dims.width * 0.5,
    halfL: dims.length * 0.5,
  };
}

/**
 * Exact 2D Separating Axis Theorem (SAT) overlap test between:
 * - Box A (player car during lane-change turn): center (ax, az), half-extents (ahw, ahl), yaw angle (rad)
 * - Box B (axis-aligned highway vehicle): center (bx, bz), half-extents (bhw, bhl)
 * Captures exact rear-corner & front-corner swing-out when angling across lanes at speed.
 */
function obbOverlapsAabb(
  ax: number,
  az: number,
  ahw: number,
  ahl: number,
  yaw: number,
  bx: number,
  bz: number,
  bhw: number,
  bhl: number
): boolean {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const absC = Math.abs(c);
  const absS = Math.abs(s);

  const dx = bx - ax;
  const dz = bz - az;

  // World X axis
  if (Math.abs(dx) > bhw + ahw * absC + ahl * absS) return false;
  // World Z axis
  if (Math.abs(dz) > bhl + ahw * absS + ahl * absC) return false;

  // Box A local X axis (c, -s)
  const projAx = Math.abs(dx * c - dz * s);
  if (projAx > ahw + bhw * absC + bhl * absS) return false;

  // Box A local Z axis (s, c)
  const projAz = Math.abs(dx * s + dz * c);
  if (projAz > ahl + bhw * absS + bhl * absC) return false;

  return true;
}

/**
 * Simulates an immediate lane switch into `side` (-1 left, +1 right) at the player's current speed
 * and checks swept oriented-hitbox overlap against every adjacent-corridor vehicle across t ∈ [0, T_horizon].
 * Accurately predicts rear-corner clips, front-corner clips, side blind-spot overlaps, and fast closers.
 */
function evaluateSide(
  side: -1 | 1,
  player: PlayerPhysicsState,
  targets: RadarTarget[],
  mapId: MapId,
  oncomingOn: boolean,
  hazardOpts: RoadHazardOptions
): AdjacentLaneAssessment {
  const laneW = HIGHWAY_CONFIG.LANE_WIDTH;
  const playerHalfW = PLAYER_DIMENSIONS.width * 0.5;
  const playerHalfL = PLAYER_DIMENSIONS.length * 0.5;
  const targetLaneX = player.x + side * laneW;

  // 1. Check physical highway walls, median divider, construction closures, and JCT fork gores
  const boundsNow = getRoadBoundsAtZ(player.z, mapId, hazardOpts);
  const boundsAhead = getRoadBoundsAtZ(player.z + 20, mapId, hazardOpts);
  const hazardNow = getRoadHazardAtZ(player.z, mapId, hazardOpts);
  const hazardAhead = getRoadHazardAtZ(player.z + 18, mapId, hazardOpts);

  const mainMinX = Math.max(boundsNow.leftEdgeX, boundsAhead.leftEdgeX) + playerHalfW + 0.08;
  const mainMaxX = Math.min(boundsNow.rightEdgeX, boundsAhead.rightEdgeX) - playerHalfW - 0.08;

  let blockedReason: AdjacentLaneReason | null = null;

  if (oncomingOn) {
    const oncomingMinX = ONCOMING_OUTER_WALL_X + playerHalfW + 0.08;
    const medianLeftX = -10.8;
    const medianRightX = Math.min(boundsNow.leftEdgeX, boundsAhead.leftEdgeX);
    const inMain = targetLaneX >= mainMinX && targetLaneX <= mainMaxX;
    const inOncoming = targetLaneX >= oncomingMinX && targetLaneX <= medianLeftX - playerHalfW * 0.5;
    const crossesMedian =
      (player.x >= medianRightX - 0.5 && targetLaneX < medianRightX - 0.25) ||
      (player.x <= medianLeftX + 0.5 && targetLaneX > medianLeftX + 0.25);
    if ((!inMain && !inOncoming) || crossesMedian) {
      blockedReason = 'barrier';
    }
  } else {
    if (targetLaneX < mainMinX || targetLaneX > mainMaxX) {
      blockedReason = 'barrier';
    }
  }

  if (!blockedReason) {
    const checkConstruction = (c: typeof hazardNow.construction) => {
      if (!c?.active) return false;
      return (
        targetLaneX + playerHalfW > c.blockedMinX + 0.05 &&
        targetLaneX - playerHalfW < c.blockedMaxX - 0.05
      );
    };
    if (checkConstruction(hazardNow.construction) || checkConstruction(hazardAhead.construction)) {
      blockedReason = 'construction';
    }
  }

  if (!blockedReason) {
    const checkFork = (f: typeof hazardNow.fork) => {
      if (!f?.active || f.dividerRightX <= 0.35) return false;
      return (
        (player.x <= f.dividerLeftX && targetLaneX + playerHalfW > f.dividerLeftX) ||
        (player.x >= f.dividerRightX && targetLaneX - playerHalfW < f.dividerRightX) ||
        (targetLaneX + playerHalfW > f.dividerLeftX && targetLaneX - playerHalfW < f.dividerRightX)
      );
    };
    if (checkFork(hazardNow.fork) || checkFork(hazardAhead.fork)) {
      blockedReason = 'fork';
    }
  }

  if (blockedReason) {
    return {
      status: 'wall',
      reason: blockedReason,
      impactCorner: 'none',
      timeToImpactSec: null,
      nearestGapMeters: 0,
      threatIds: [],
      targetLaneX,
    };
  }

  // 2. Kinematic Swept-Turn Simulation (accounts for player speed, target speed, yaw angle & rear/front corners)
  const playerMps = Math.max(0, player.speedKmh / 3.6);
  // High-speed weaves complete a 3.6m lane shift in ~0.54s..0.72s; evaluate slightly past settle for fast rear closers
  const shiftDurSec = Math.max(0.52, Math.min(0.72, 0.74 - (playerMps / 95) * 0.2));
  const horizonSec = shiftDurSec + 0.16; // total lookahead (~0.68s..0.88s)
  const STEPS = 16;

  // Safety buffer around hitboxes to reflect visual fender clearance & slight steering overshoot
  const padPlayerW = playerHalfW + 0.16;
  const padPlayerL = playerHalfL + 0.24;

  const threatIds: string[] = [];
  let earliestTti: number | null = null;
  let worstReason: AdjacentLaneReason = 'clear';
  let worstCorner: ImpactCornerZone = 'none';
  let nearestGapMeters: number | null = null;

  for (let i = 0; i < targets.length; i++) {
    const v = targets[i];
    const dxFromPlayer = v.x - player.x;

    // Must be on the evaluated side so cars strictly in our own lane don't trigger false side alerts
    if (side === -1 && dxFromPlayer > -0.65) continue;
    if (side === 1 && dxFromPlayer < 0.65) continue;

    // Lateral corridor check: vehicle overlaps target adjacent lane or the sweep path between lanes
    const lateralReach = playerHalfW + v.halfW + 0.42;
    const inTargetLane = Math.abs(v.x - targetLaneX) <= lateralReach;
    const inSweepPath =
      Math.abs(v.x - (player.x + side * laneW * 0.5)) <= playerHalfW + v.halfW + 0.28;
    if (!inTargetLane && !inSweepPath) continue;

    const vehMps = v.isOncoming ? -Math.abs(v.speedKmh) / 3.6 : v.speedKmh / 3.6;
    const dz0 = v.z - player.z;
    const minClearZ = playerHalfL + v.halfL;
    const bumperGap0 = Math.abs(dz0) - minClearZ;

    // Quick longitudinal rejection: can this vehicle even come near our car during horizonSec?
    const maxHorizon = v.isOncoming ? horizonSec + 0.18 : horizonSec;
    const dzEnd = dz0 + (vehMps - playerMps) * maxHorizon;
    const minDzAlongPath =
      (dz0 <= 0 && dzEnd >= 0) || (dz0 >= 0 && dzEnd <= 0)
        ? 0
        : Math.min(Math.abs(dz0), Math.abs(dzEnd));
    if (minDzAlongPath > minClearZ + 3.2) continue;

    // Step through the curved lane-change trajectory to find earliest swept-hitbox contact
    let hitTime: number | null = null;
    let hitDz = dz0;
    const effPadW = v.halfW + 0.1;
    const effPadL = v.halfL + (v.isOncoming ? 0.55 : 0.18);

    // Also check immediate side-by-side blind spot right next to the car at t=0
    if (Math.abs(dz0) <= minClearZ + 0.85 && Math.abs(v.x - targetLaneX) <= lateralReach) {
      hitTime = 0;
      hitDz = dz0;
    } else {
      for (let step = 1; step <= STEPS; step++) {
        const t = (step / STEPS) * maxHorizon;
        const u = Math.min(1, t / shiftDurSec);
        // Smooth S-curve lateral lane shift + slight influence from existing lateral velocity toward side
        const smoothS = u * u * (3 - 2 * u);
        const latDeriv = u < 1 ? (6 * u * (1 - u)) / shiftDurSec : 0;
        const px = player.x + side * laneW * smoothS;
        const vxPred = side * laneW * latDeriv;
        // Realistic heading yaw during weave (makes rear corner swing outward while nose clears!)
        const rawYaw = Math.atan2(vxPred, Math.max(12, playerMps)) * 1.35;
        const yawPred = Math.max(-0.26, Math.min(0.26, rawYaw));
        const pz = player.z + playerMps * t;

        const vz = v.z + vehMps * t;

        if (obbOverlapsAabb(px, pz, padPlayerW, padPlayerL, yawPred, v.x, vz, effPadW, effPadL)) {
          hitTime = t;
          hitDz = vz - pz;
          break;
        }
      }
    }

    if (hitTime !== null) {
      threatIds.push(v.id);
      const clampedGap = Math.max(0, bumperGap0);
      if (nearestGapMeters === null || clampedGap < nearestGapMeters) {
        nearestGapMeters = clampedGap;
      }

      // Classify exact endangered corner of the player's car!
      let corner: ImpactCornerZone;
      let reason: AdjacentLaneReason;
      if (hitDz < -playerHalfL * 0.28) {
        corner = 'rear';
        reason = v.isOncoming ? 'oncoming' : 'rear_corner';
      } else if (hitDz > playerHalfL * 0.28) {
        corner = 'front';
        reason = v.isOncoming ? 'oncoming' : 'front_corner';
      } else {
        corner = 'side';
        reason = v.isOncoming ? 'oncoming' : hitTime <= 0.05 ? 'blindspot' : 'closing';
      }

      if (earliestTti === null || hitTime < earliestTti) {
        earliestTti = hitTime;
        worstCorner = corner;
        worstReason = reason;
      }
    }
  }

  if (threatIds.length > 0) {
    return {
      status: 'danger',
      reason: worstReason,
      impactCorner: worstCorner,
      timeToImpactSec: earliestTti,
      nearestGapMeters,
      threatIds,
      targetLaneX,
    };
  }

  return {
    status: 'safe',
    reason: 'clear',
    impactCorner: 'none',
    timeToImpactSec: null,
    nearestGapMeters: null,
    threatIds: [],
    targetLaneX,
  };
}

/**
 * Evaluates smart swept-turn left and right lane-change safety for the transparent windshield
 * blind-spot HUD and collects nearby vehicle positions for diegetic in-car rendering.
 */
export function computeAdjacentLaneSafety(input: BlindSpotEvalInput): BlindSpotAssessment {
  const {
    player,
    npcs,
    remoteRacers,
    selfId,
    viewerRole,
    mapId = 'shuto_c1',
    oncomingTraffic = false,
    roadSplitsEnabled,
    constructionZonesEnabled,
  } = input;

  const hazardOpts: RoadHazardOptions = {
    roadSplitsEnabled,
    constructionZonesEnabled,
  };

  const targets: RadarTarget[] = [];

  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    const dz = npc.z - player.z;
    if (dz < -65 || dz > 105) continue;
    const { halfW, halfL } = getNpcHalfExtents(npc);
    targets.push({
      id: `npc:${npc.id}`,
      x: npc.x,
      z: npc.z,
      speedKmh: npc.speedKmh,
      halfW,
      halfL,
      isOncoming: Boolean(npc.isOncoming),
      isRival: false,
      isCop: false,
    });
  }

  for (let i = 0; i < remoteRacers.length; i++) {
    const r = remoteRacers[i];
    if (r.id === selfId || r.bustedOut || r.inLobby) continue;
    if (viewerRole === 'cop' && r.role !== 'cop' && r.jammerActive) continue;
    const dz = r.z - player.z;
    if (dz < -75 || dz > 105) continue;
    targets.push({
      id: `racer:${r.id}`,
      x: r.x,
      z: r.z,
      speedKmh: r.speedKmh,
      halfW: PLAYER_DIMENSIONS.width * 0.52,
      halfL: PLAYER_DIMENSIONS.length * 0.52,
      isOncoming: false,
      isRival: r.role !== 'cop',
      isCop: r.role === 'cop',
    });
  }

  const left = evaluateSide(-1, player, targets, mapId, oncomingTraffic, hazardOpts);
  const right = evaluateSide(1, player, targets, mapId, oncomingTraffic, hazardOpts);

  const leftSet = new Set<string>(left.threatIds);
  const rightSet = new Set<string>(right.threatIds);
  const threatIds = new Set<string>();
  for (const id of left.threatIds) threatIds.add(id);
  for (const id of right.threatIds) threatIds.add(id);

  // Collect nearby vehicles within windshield HUD viewing box (-32m rear to +22m front, ±9.5m wide)
  const nearbyVehicles: HudNearbyVehicle[] = [];
  for (let i = 0; i < targets.length; i++) {
    const v = targets[i];
    const dx = v.x - player.x;
    const dz = v.z - player.z;
    if (Math.abs(dx) > 9.5 || dz < -34 || dz > 24) continue;
    const isLeftThreat = leftSet.has(v.id);
    const isRightThreat = rightSet.has(v.id);
    nearbyVehicles.push({
      id: v.id,
      dx,
      dz,
      halfW: v.halfW,
      halfL: v.halfL,
      isOncoming: v.isOncoming,
      isRival: v.isRival,
      isCop: v.isCop,
      isThreat: isLeftThreat || isRightThreat,
      threatSide: isLeftThreat ? -1 : isRightThreat ? 1 : 0,
    });
  }

  return { left, right, threatIds, nearbyVehicles };
}
