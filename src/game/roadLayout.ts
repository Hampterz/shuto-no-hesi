import { HIGHWAY_CONFIG, MapId, laneToX } from './types';

export type RoadFeatureKind =
  | 'open_viaduct'
  | 'flyover_climb'
  | 'overpass_crossing'
  | 'suspension_bridge'
  | 'tunnel'
  | 'toll_plaza'
  | 'jct_fork'
  | 'construction';

export interface RoadZoneSpec {
  name: string;
  shortLabel: string;
  feature: RoadFeatureKind;
  featureLabel: string;
  minLane: number; // inclusive 0..4
  maxLane: number; // inclusive 0..4
  lengthMeters: number;
  constructionBlockedLane?: number; // closed lane (0 or 4) during construction zones
}

export interface RoadForkInfo {
  active: boolean;
  approaching: boolean;
  dividerLeftX: number;
  dividerRightX: number;
  distToSplit: number;
  distToRejoin: number;
  progress: number; // 0..1 along the 600m split
}

export interface RoadConstructionInfo {
  active: boolean;
  approaching: boolean;
  blockedLane: number;
  blockedSide: 'left' | 'right';
  blockedMinX: number;
  blockedMaxX: number;
  progress: number;
}

export interface RoadHazardAtZ {
  fork: RoadForkInfo | null;
  construction: RoadConstructionInfo | null;
}

export interface RoadHazardOptions {
  roadSplitsEnabled?: boolean;
  constructionZonesEnabled?: boolean;
}

export interface RoadBoundsAtZ {
  leftEdgeX: number;
  rightEdgeX: number;
  activeMinLane: number;
  activeMaxLane: number;
  laneCount: number;
  zoneName: string;
  shortLabel: string;
  feature: RoadFeatureKind;
  featureLabel: string;
  isTransitioning: boolean;
  isNarrowing: boolean;
  upcomingLaneCount: number;
  distanceToNextChange: number;
  forkActive?: boolean;
  constructionBlockedLane?: number;
}

/**
 * 4 Distinct Tokyo Expressway Map Loops featuring varied flyovers, neon tunnels,
 * Rainbow suspension bridges, crossing skyway overpasses, ETC toll plazas, & lane pinches!
 */
export const MAP_ZONE_SEQUENCES: Record<MapId, RoadZoneSpec[]> = {
  shuto_c1: [
    {
      name: 'WANGAN BAYSHORE // 5-LANE',
      shortLabel: '5-LANE WANGAN',
      feature: 'open_viaduct',
      featureLabel: 'TOKYO VIADUCT',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 300,
    },
    {
      name: 'SHIBAURA JCT // 2-LANE FORK',
      shortLabel: 'JCT FORK SPLIT',
      feature: 'jct_fork',
      featureLabel: 'JCT 2-LANE SPLIT',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 600,
    },
    {
      name: 'SHIBAURA FLYOVER // 4-LANE',
      shortLabel: '4-LANE FLYOVER',
      feature: 'flyover_climb',
      featureLabel: 'SKYWAY FLYOVER',
      minLane: 0,
      maxLane: 3,
      lengthMeters: 320,
    },
    {
      name: 'C1 INNER TUNNEL // 3-LANE',
      shortLabel: '3-LANE TUNNEL',
      feature: 'tunnel',
      featureLabel: 'C1 NEON TUNNEL',
      minLane: 1,
      maxLane: 3,
      lengthMeters: 280,
    },
    {
      name: 'GINZA ROADWORK // LANE CLOSED',
      shortLabel: 'ROADWORK ZONE',
      feature: 'construction',
      featureLabel: 'CONSTRUCTION ZONE',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 240,
      constructionBlockedLane: 4,
    },
    {
      name: 'GINZA OVERPASS // 4-LANE',
      shortLabel: '4-LANE GINZA',
      feature: 'overpass_crossing',
      featureLabel: 'OVERPASS JUNCTION',
      minLane: 1,
      maxLane: 4,
      lengthMeters: 320,
    },
    {
      name: 'RAINBOW BRIDGE // 5-LANE',
      shortLabel: '5-LANE BRIDGE',
      feature: 'suspension_bridge',
      featureLabel: 'RAINBOW BRIDGE',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 360,
    },
    {
      name: 'TOLL PLAZA // 5-LANE',
      shortLabel: 'ETC TOLL PLAZA',
      feature: 'toll_plaza',
      featureLabel: 'ETC TOLL GATE',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 240,
    },
  ],
  wangan_bayshore: [
    {
      name: 'BAYSHORE STRAIGHT // 5-LANE',
      shortLabel: '5-LANE BAYSHORE',
      feature: 'open_viaduct',
      featureLabel: 'BAYSHORE EXPRESS',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 420,
    },
    {
      name: 'RAINBOW SUSPENSION // 5-LANE',
      shortLabel: '5-LANE BRIDGE',
      feature: 'suspension_bridge',
      featureLabel: 'RAINBOW BRIDGE',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 420,
    },
    {
      name: 'ODAIBA OVERPASS // 4-LANE',
      shortLabel: '4-LANE ODAIBA',
      feature: 'overpass_crossing',
      featureLabel: 'HARBOR OVERPASS',
      minLane: 0,
      maxLane: 3,
      lengthMeters: 320,
    },
    {
      name: 'HANEDA TUNNEL // 4-LANE',
      shortLabel: '4-LANE TUNNEL',
      feature: 'tunnel',
      featureLabel: 'BAY TUNNEL',
      minLane: 1,
      maxLane: 4,
      lengthMeters: 300,
    },
    {
      name: 'ARIAKE JCT // 2-LANE FORK',
      shortLabel: 'JCT FORK SPLIT',
      feature: 'jct_fork',
      featureLabel: 'BAYSHORE JCT SPLIT',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 600,
    },
    {
      name: 'HANEDA ROADWORK // LANE CLOSED',
      shortLabel: 'ROADWORK ZONE',
      feature: 'construction',
      featureLabel: 'NIGHT ROADWORK',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 240,
      constructionBlockedLane: 0,
    },
    {
      name: 'OI TOLL PLAZA // 5-LANE',
      shortLabel: 'ETC TOLL PLAZA',
      feature: 'toll_plaza',
      featureLabel: 'WANGAN ETC',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 280,
    },
  ],
  rainbow_flyover: [
    {
      name: 'SKYWAY CLIMB // 5-LANE',
      shortLabel: '5-LANE SKYWAY',
      feature: 'flyover_climb',
      featureLabel: 'HIGH FLYOVER',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 360,
    },
    {
      name: 'DOUBLE-DECK CROSSING // 4-LANE',
      shortLabel: '4-LANE CROSSING',
      feature: 'overpass_crossing',
      featureLabel: 'CROSSING FLYWAYS',
      minLane: 0,
      maxLane: 3,
      lengthMeters: 320,
    },
    {
      name: 'RAINBOW TOWERS // 5-LANE',
      shortLabel: '5-LANE TOWERS',
      feature: 'suspension_bridge',
      featureLabel: 'RAINBOW BRIDGE',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 380,
    },
    {
      name: 'SHIBUYA RAMP PINCH // 3-LANE',
      shortLabel: '3-LANE SKY RAMP',
      feature: 'flyover_climb',
      featureLabel: 'ELEVATED RAMP',
      minLane: 1,
      maxLane: 3,
      lengthMeters: 280,
    },
    {
      name: 'ROPPONGI JCT // 2-LANE FORK',
      shortLabel: 'JCT FORK SPLIT',
      feature: 'jct_fork',
      featureLabel: 'SKYWAY JCT SPLIT',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 600,
    },
    {
      name: 'ROPPONGI OVERPASS // 4-LANE',
      shortLabel: '4-LANE OVERPASS',
      feature: 'overpass_crossing',
      featureLabel: 'NEON OVERPASS',
      minLane: 1,
      maxLane: 4,
      lengthMeters: 320,
    },
  ],
  yokohane_tunnels: [
    {
      name: 'YOKOHANE TUBE NORTH // 4-LANE',
      shortLabel: '4-LANE TUNNEL',
      feature: 'tunnel',
      featureLabel: 'NEON TUNNEL',
      minLane: 0,
      maxLane: 3,
      lengthMeters: 360,
    },
    {
      name: 'TOLL APPROACH // 5-LANE',
      shortLabel: 'ETC TOLL PLAZA',
      feature: 'toll_plaza',
      featureLabel: 'YOKOHANE ETC',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 260,
    },
    {
      name: 'YAMATE DEEP TUBE // 3-LANE',
      shortLabel: '3-LANE DEEP TUBE',
      feature: 'tunnel',
      featureLabel: 'YAMATE TUNNEL',
      minLane: 1,
      maxLane: 3,
      lengthMeters: 340,
    },
    {
      name: 'KAWASAKI OVERPASS // 4-LANE',
      shortLabel: '4-LANE OVERPASS',
      feature: 'overpass_crossing',
      featureLabel: 'INDUSTRIAL FLYWAY',
      minLane: 1,
      maxLane: 4,
      lengthMeters: 300,
    },
    {
      name: 'DAIKOKU JCT // 2-LANE FORK',
      shortLabel: 'JCT FORK SPLIT',
      feature: 'jct_fork',
      featureLabel: 'DAIKOKU JCT SPLIT',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 600,
    },
    {
      name: 'DAIKOKU ROADWORK // LANE CLOSED',
      shortLabel: 'ROADWORK ZONE',
      feature: 'construction',
      featureLabel: 'LANE WORK ZONE',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 240,
      constructionBlockedLane: 4,
    },
    {
      name: 'DAIKOKU FLYOVER // 5-LANE',
      shortLabel: '5-LANE DAIKOKU',
      feature: 'flyover_climb',
      featureLabel: 'DAIKOKU LOOP',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 320,
    },
  ],
  all_in_one: [
    // District 1: Shuto C1 Inner Loop
    {
      name: 'SHUTO C1 // WANGAN ENTRY',
      shortLabel: 'C1 · 5-LANE',
      feature: 'open_viaduct',
      featureLabel: 'DISTRICT 1: SHUTO C1',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 280,
    },
    {
      name: 'SHUTO C1 // SHIBAURA FLYOVER',
      shortLabel: 'C1 · FLYOVER',
      feature: 'flyover_climb',
      featureLabel: 'C1 ELEVATED FLYOVER',
      minLane: 0,
      maxLane: 3,
      lengthMeters: 300,
    },
    // District 2: Wangan Bayshore Line
    {
      name: 'WANGAN BAYSHORE // RAINBOW BRIDGE',
      shortLabel: 'WANGAN · BRIDGE',
      feature: 'suspension_bridge',
      featureLabel: 'DISTRICT 2: WANGAN BRIDGE',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 380,
    },
    {
      name: 'WANGAN BAYSHORE // OI ETC TOLL',
      shortLabel: 'WANGAN · TOLL',
      feature: 'toll_plaza',
      featureLabel: 'WANGAN ETC PLAZA',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 240,
    },
    // District 3: Rainbow Skyway Flyovers
    {
      name: 'SKYWAY // HIGH CROSSING FLYOVER',
      shortLabel: 'SKYWAY · HIGH',
      feature: 'flyover_climb',
      featureLabel: 'DISTRICT 3: SKYWAY OVERPASS',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 340,
    },
    {
      name: 'SKYWAY // DOUBLE-DECK JUNCTION',
      shortLabel: 'SKYWAY · 4-LANE',
      feature: 'overpass_crossing',
      featureLabel: 'SKYWAY CROSSING',
      minLane: 1,
      maxLane: 4,
      lengthMeters: 300,
    },
    // District 4: Yokohane Neon Tunnels
    {
      name: 'YOKOHANE // NEON DEEP TUNNEL',
      shortLabel: 'YOKOHANE · TUBE',
      feature: 'tunnel',
      featureLabel: 'DISTRICT 4: NEON TUNNELS',
      minLane: 1,
      maxLane: 3,
      lengthMeters: 340,
    },
    {
      name: 'DAIKOKU JCT // 2-LANE FORK',
      shortLabel: 'JCT FORK SPLIT',
      feature: 'jct_fork',
      featureLabel: 'DAIKOKU JCT SPLIT',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 600,
    },
    {
      name: 'YOKOHANE ROADWORK // LANE CLOSED',
      shortLabel: 'ROADWORK ZONE',
      feature: 'construction',
      featureLabel: 'NIGHT ROADWORK',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 240,
      constructionBlockedLane: 4,
    },
    {
      name: 'YOKOHANE // DAIKOKU EXIT RAMP',
      shortLabel: 'YOKOHANE · 5-LANE',
      feature: 'open_viaduct',
      featureLabel: 'DAIKOKU EXPRESS',
      minLane: 0,
      maxLane: 4,
      lengthMeters: 280,
    },
  ],
};

export const ROAD_ZONE_SEQUENCE: RoadZoneSpec[] = MAP_ZONE_SEQUENCES.shuto_c1;

export const ROAD_TRANSITION_LENGTH = 115; // smooth 115m merge/expand taper

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function zoneEdges(zone: RoadZoneSpec): [number, number] {
  const halfLane = HIGHWAY_CONFIG.LANE_WIDTH * 0.5;
  const leftEdge = laneToX(zone.minLane) - halfLane;
  const rightEdge = laneToX(zone.maxLane) + halfLane;
  return [leftEdge, rightEdge];
}

/**
 * Deterministic, smooth road-width, active-lane, and architectural feature query
 * for any longitudinal distance `z` on the selected map.
 */
export function getRoadBoundsAtZ(
  zMeters: number,
  mapId: MapId = 'shuto_c1',
  opts?: RoadHazardOptions
): RoadBoundsAtZ {
  const splitsOn = opts?.roadSplitsEnabled !== false;
  const constructionOn = opts?.constructionZonesEnabled !== false;
  const seq = MAP_ZONE_SEQUENCES[mapId] ?? MAP_ZONE_SEQUENCES.shuto_c1;
  const totalLen = seq.reduce((sum, z) => sum + z.lengthMeters, 0);
  const safeZ = Math.max(0, zMeters);
  const loopZ = safeZ % totalLen;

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
  const nextZone = seq[(zoneIdx + 1) % seq.length];
  const localZ = loopZ - acc;
  const distToEnd = curZone.lengthMeters - localZ;

  const [curLeft, curRight] = zoneEdges(curZone);
  const [nextLeft, nextRight] = zoneEdges(nextZone);
  const curLaneCount = curZone.maxLane - curZone.minLane + 1;
  const nextLaneCount = nextZone.maxLane - nextZone.minLane + 1;

  const effectiveFeature =
    curZone.feature === 'jct_fork' && !splitsOn
      ? 'open_viaduct'
      : curZone.feature === 'construction' && !constructionOn
        ? 'open_viaduct'
        : curZone.feature;
  const effectiveZoneName =
    effectiveFeature === 'open_viaduct' && curZone.feature !== 'open_viaduct'
      ? 'TOKYO EXPRESSWAY // 5-LANE'
      : curZone.name;
  const effectiveShortLabel =
    effectiveFeature === 'open_viaduct' && curZone.feature !== 'open_viaduct'
      ? '5-LANE EXPRESS'
      : curZone.shortLabel;
  const effectiveFeatureLabel =
    effectiveFeature === 'open_viaduct' && curZone.feature !== 'open_viaduct'
      ? 'TOKYO VIADUCT'
      : curZone.featureLabel;

  if (distToEnd < ROAD_TRANSITION_LENGTH && (curLeft !== nextLeft || curRight !== nextRight)) {
    const t = smoothstep(1 - distToEnd / ROAD_TRANSITION_LENGTH);
    const leftEdgeX = curLeft + (nextLeft - curLeft) * t;
    const rightEdgeX = curRight + (nextRight - curRight) * t;
    const activeMinLane = t > 0.25 ? Math.max(curZone.minLane, nextZone.minLane) : curZone.minLane;
    const activeMaxLane = t > 0.25 ? Math.min(curZone.maxLane, nextZone.maxLane) : curZone.maxLane;

    return {
      leftEdgeX,
      rightEdgeX,
      activeMinLane,
      activeMaxLane,
      laneCount: Math.max(1, activeMaxLane - activeMinLane + 1),
      zoneName: nextLaneCount < curLaneCount ? 'LANE MERGE AHEAD' : 'LANES EXPANDING',
      shortLabel: nextLaneCount < curLaneCount ? `MERGE -> ${nextLaneCount}L` : `OPEN -> ${nextLaneCount}L`,
      feature: effectiveFeature,
      featureLabel: effectiveFeatureLabel,
      isTransitioning: true,
      isNarrowing: nextLaneCount < curLaneCount,
      upcomingLaneCount: nextLaneCount,
      distanceToNextChange: distToEnd,
    };
  }

  return {
    leftEdgeX: curLeft,
    rightEdgeX: curRight,
    activeMinLane: curZone.minLane,
    activeMaxLane: curZone.maxLane,
    laneCount: curLaneCount,
    zoneName: effectiveZoneName,
    shortLabel: effectiveShortLabel,
    feature: effectiveFeature,
    featureLabel: effectiveFeatureLabel,
    isTransitioning: false,
    isNarrowing: false,
    upcomingLaneCount: nextLaneCount,
    distanceToNextChange: Math.max(0, distToEnd - ROAD_TRANSITION_LENGTH),
    forkActive:
      splitsOn &&
      curZone.feature === 'jct_fork' &&
      localZ >= 55 &&
      localZ <= curZone.lengthMeters - 55,
    constructionBlockedLane:
      constructionOn &&
      curZone.feature === 'construction' &&
      localZ >= 35 &&
      localZ <= curZone.lengthMeters - 30
        ? (curZone.constructionBlockedLane ?? 4)
        : undefined,
  };
}

/**
 * Deterministic query for active or approaching 2-Lane JCT Fork Splits (left ramp vs right expressway
 * rejoining 600m later) and Dynamic Construction Zones (closed outer lane with cones & amber arrows).
 */
export function getRoadHazardAtZ(
  zMeters: number,
  mapId: MapId = 'shuto_c1',
  opts?: RoadHazardOptions
): RoadHazardAtZ {
  const splitsOn = opts?.roadSplitsEnabled !== false;
  const constructionOn = opts?.constructionZonesEnabled !== false;
  const seq = MAP_ZONE_SEQUENCES[mapId] ?? MAP_ZONE_SEQUENCES.shuto_c1;
  const totalLen = seq.reduce((sum, z) => sum + z.lengthMeters, 0);
  const safeZ = Math.max(0, zMeters);
  const loopZ = safeZ % totalLen;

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
  const nextZone = seq[(zoneIdx + 1) % seq.length];
  const localZ = loopZ - acc;
  const distToEnd = curZone.lengthMeters - localZ;

  let fork: RoadForkInfo | null = null;
  if (splitsOn) {
    if (curZone.feature === 'jct_fork') {
      const splitStart = 55;
      const splitEnd = curZone.lengthMeters - 55;
      const active = localZ >= splitStart && localZ <= splitEnd;
      const approaching = localZ < splitStart;
      // Taper divider width smoothly at entry (55..90m) and exit (510..545m)
      const entryT = active ? Math.min(1, (localZ - splitStart) / 35) : 0;
      const exitT = active ? Math.min(1, (splitEnd - localZ) / 35) : 0;
      const halfDivider = active ? 0.55 + Math.min(entryT, exitT) * 1.10 : 0;
      fork = {
        active,
        approaching,
        dividerLeftX: -halfDivider,
        dividerRightX: halfDivider,
        distToSplit: approaching ? splitStart - localZ : 0,
        distToRejoin: Math.max(0, splitEnd - localZ),
        progress: Math.max(0, Math.min(1, (localZ - splitStart) / Math.max(1, splitEnd - splitStart))),
      };
    } else if (nextZone.feature === 'jct_fork' && distToEnd < 160) {
      fork = {
        active: false,
        approaching: true,
        dividerLeftX: 0,
        dividerRightX: 0,
        distToSplit: distToEnd + 55,
        distToRejoin: distToEnd + nextZone.lengthMeters - 55,
        progress: 0,
      };
    }
  }

  let construction: RoadConstructionInfo | null = null;
  if (constructionOn) {
    if (curZone.feature === 'construction') {
      const blockedLane = curZone.constructionBlockedLane ?? 4;
      const active = localZ >= 35 && localZ <= curZone.lengthMeters - 30;
      const approaching = localZ < 35;
      const laneCenter = laneToX(blockedLane);
      const halfLane = HIGHWAY_CONFIG.LANE_WIDTH * 0.5;
      construction = {
        active,
        approaching,
        blockedLane,
        blockedSide: blockedLane <= 1 ? 'left' : 'right',
        blockedMinX: laneCenter - halfLane,
        blockedMaxX: laneCenter + halfLane,
        progress: Math.max(0, Math.min(1, (localZ - 35) / Math.max(1, curZone.lengthMeters - 65))),
      };
    } else if (nextZone.feature === 'construction' && distToEnd < 130) {
      const blockedLane = nextZone.constructionBlockedLane ?? 4;
      const laneCenter = laneToX(blockedLane);
      const halfLane = HIGHWAY_CONFIG.LANE_WIDTH * 0.5;
      construction = {
        active: false,
        approaching: true,
        blockedLane,
        blockedSide: blockedLane <= 1 ? 'left' : 'right',
        blockedMinX: laneCenter - halfLane,
        blockedMaxX: laneCenter + halfLane,
        progress: 0,
      };
    }
  }

  return { fork, construction };
}

export function getSafeLaneRangeAtZ(
  zMeters: number,
  lookaheadMeters: number = 140,
  mapId: MapId = 'shuto_c1',
  opts?: RoadHazardOptions
): [number, number] {
  const nowB = getRoadBoundsAtZ(zMeters, mapId, opts);
  const aheadB = getRoadBoundsAtZ(zMeters + lookaheadMeters, mapId, opts);
  let minLane = Math.max(nowB.activeMinLane, aheadB.activeMinLane);
  let maxLane = Math.min(nowB.activeMaxLane, aheadB.activeMaxLane);

  // Exclude construction-closed outer lanes when active or immediately ahead
  const nowHaz = getRoadHazardAtZ(zMeters, mapId, opts);
  const aheadHaz = getRoadHazardAtZ(zMeters + Math.min(lookaheadMeters, 110), mapId, opts);
  const blocked =
    nowHaz.construction?.active
      ? nowHaz.construction.blockedLane
      : aheadHaz.construction?.active
        ? aheadHaz.construction.blockedLane
        : undefined;
  if (blocked !== undefined) {
    if (blocked === minLane && minLane < maxLane) minLane += 1;
    if (blocked === maxLane && maxLane > minLane) maxLane -= 1;
  }

  if (minLane > maxLane) {
    return [nowB.activeMinLane, nowB.activeMaxLane];
  }
  return [minLane, maxLane];
}

/**
 * Returns true if a specific lane (0..4) is blocked by an active or soon-approaching
 * JCT Fork concrete center separator (lane 2) or dynamic Construction barrier!
 */
export function isLaneBlockedByRoadHazard(
  lane: number,
  zMeters: number,
  lookaheadMeters: number = 150,
  mapId: MapId = 'shuto_c1',
  opts?: RoadHazardOptions
): boolean {
  const probes = [zMeters, zMeters + Math.min(55, lookaheadMeters * 0.45), zMeters + lookaheadMeters];
  for (let i = 0; i < probes.length; i++) {
    const h = getRoadHazardAtZ(probes[i], mapId, opts);
    if (lane === 2 && h.fork) {
      if (h.fork.active || (h.fork.approaching && h.fork.distToSplit <= 45)) {
        return true;
      }
    }
    if (h.construction && h.construction.blockedLane === lane) {
      if (h.construction.active || (h.construction.approaching && i === 0)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Hard physical barrier clamp so neither the player nor shoved/spinning NPC traffic can EVER
 * phase inside a JCT Fork concrete divider or a Construction Zone barricade!
 */
export function clampCarOutsideRoadHazards(
  x: number,
  zMeters: number,
  halfWidth: number,
  mapId: MapId = 'shuto_c1',
  opts?: RoadHazardOptions,
  vx: number = 0
): { x: number; vx: number; hitSeparator: boolean; pushDir: -1 | 0 | 1 } {
  let outX = x;
  let outVx = vx;
  let hitSeparator = false;
  let pushDir: -1 | 0 | 1 = 0;

  const haz = getRoadHazardAtZ(zMeters, mapId, opts);
  if (haz.fork?.active) {
    const pad = halfWidth + 0.08;
    const leftSafe = haz.fork.dividerLeftX - pad;
    const rightSafe = haz.fork.dividerRightX + pad;
    if (outX > leftSafe && outX < rightSafe) {
      const goRight = outX >= 0;
      outX = goRight ? rightSafe : leftSafe;
      pushDir = goRight ? 1 : -1;
      outVx = goRight ? Math.max(2.0, Math.abs(outVx) * 0.48) : -Math.max(2.0, Math.abs(outVx) * 0.48);
      hitSeparator = true;
    }
  }

  if (haz.construction?.active) {
    const c = haz.construction;
    const pad = halfWidth + 0.06;
    if (c.blockedSide === 'right' && outX + pad > c.blockedMinX) {
      outX = c.blockedMinX - pad;
      pushDir = -1;
      outVx = Math.min(-1.8, outVx * -0.42);
      hitSeparator = true;
    } else if (c.blockedSide === 'left' && outX - pad < c.blockedMaxX) {
      outX = c.blockedMaxX + pad;
      pushDir = 1;
      outVx = Math.max(1.8, outVx * -0.42);
      hitSeparator = true;
    }
  }

  return { x: outX, vx: outVx, hitSeparator, pushDir };
}

// Shared 1:1 world geometry constants synced between physics colliders & ShutoScene 3D meshes!
export const HIGHWAY_SEGMENT_LENGTH = 22;
export const HIGHWAY_GANTRY_SPACING = 118;
export const HIGHWAY_GANTRY_PHASE_Z = 48;
export const ONCOMING_MEDIAN_CENTER_X = -9.9;
export const ONCOMING_MEDIAN_OUTER_X = -10.8;
export const ONCOMING_OUTER_WALL_X = -18.0;

export type SolidPillarKind =
  | 'light_pole'
  | 'gantry_pillar'
  | 'bridge_pylon'
  | 'overpass_pier'
  | 'toll_column';

export interface SolidRoadPillar {
  kind: SolidPillarKind;
  x: number;
  z: number;
  halfW: number;
  halfL: number;
}

/**
 * Deterministically enumerates every solid physical pole, gantry column, bridge pylon,
 * overpass pier, and toll pillar near `zMeters` (1:1 matched to ShutoScene 3D meshes!).
 */
export function getSolidMedianPillarsNearZ(
  zMeters: number,
  mapId: MapId = 'shuto_c1',
  oncomingEnabled: boolean = false
): SolidRoadPillar[] {
  if (!oncomingEnabled) return [];
  const pillars: SolidRoadPillar[] = [];
  const centerSeg = Math.round(zMeters / HIGHWAY_SEGMENT_LENGTH);

  for (let segIdx = centerSeg - 2; segIdx <= centerSeg + 2; segIdx++) {
    const segZ = segIdx * HIGHWAY_SEGMENT_LENGTH;
    const absIdx = Math.abs(segIdx);
    const bounds = getRoadBoundsAtZ(segZ, mapId);

    // 1. Center-median highway street light pole (every 2 segments = 44m)
    if (absIdx % 2 === 0) {
      pillars.push({
        kind: 'light_pole',
        x: ONCOMING_MEDIAN_CENTER_X,
        z: segZ,
        halfW: 0.42,
        halfL: 0.42,
      });
    }

    // 2. Rainbow suspension bridge massive tower pylon
    if (bounds.feature === 'suspension_bridge' && absIdx % 5 === 0) {
      pillars.push({
        kind: 'bridge_pylon',
        x: ONCOMING_MEDIAN_CENTER_X,
        z: segZ,
        halfW: 0.78,
        halfL: 0.92,
      });
    }

    // 3. Crossing overpass median concrete pier (matches ShutoScene hashA/hashB!)
    const hashA = (absIdx * 37 + 11) % 13;
    const hashB = (absIdx * 23 + 5) % 17;
    const showOverpass =
      (bounds.feature === 'overpass_crossing' || bounds.feature === 'flyover_climb') &&
      (hashA === 0 || hashB === 0);
    if (showOverpass) {
      pillars.push({
        kind: 'overpass_pier',
        x: ONCOMING_MEDIAN_CENTER_X,
        z: segZ,
        halfW: 0.68,
        halfL: 0.95,
      });
    }

    // 4. Toll plaza canopy median column
    if (bounds.feature === 'toll_plaza' && absIdx % 5 === 1) {
      pillars.push({
        kind: 'toll_column',
        x: ONCOMING_MEDIAN_CENTER_X,
        z: segZ,
        halfW: 0.65,
        halfL: 0.85,
      });
    }
  }

  // 5. Overhead highway LED gantry median pillar (every 118m at +48m phase)
  const centerGantry = Math.round((zMeters - HIGHWAY_GANTRY_PHASE_Z) / HIGHWAY_GANTRY_SPACING);
  for (let gIdx = centerGantry - 1; gIdx <= centerGantry + 1; gIdx++) {
    const gz = gIdx * HIGHWAY_GANTRY_SPACING + HIGHWAY_GANTRY_PHASE_Z;
    const boundsAtG = getRoadBoundsAtZ(gz, mapId);
    if (boundsAtG.feature !== 'tunnel') {
      pillars.push({
        kind: 'gantry_pillar',
        x: ONCOMING_MEDIAN_CENTER_X,
        z: gz,
        halfW: 0.52,
        halfL: 0.56,
      });
    }
  }

  return pillars;
}

export interface SolidPillarHitResult {
  x: number;
  z: number;
  vx: number;
  hitPillar: boolean;
  headOn: boolean;
  pillarKind: SolidPillarKind | null;
}

/**
 * Swept-Z + lateral AABB collision solver against solid highway poles and bridge/gantry pillars.
 * Prevents high-speed cars from ever tunneling or phasing through median poles!
 */
export function resolveSolidPillarCollision(
  prevX: number,
  prevZ: number,
  nextX: number,
  nextZ: number,
  vx: number,
  carHalfW: number,
  carHalfL: number,
  mapId: MapId = 'shuto_c1',
  oncomingEnabled: boolean = false
): SolidPillarHitResult {
  if (!oncomingEnabled) {
    return { x: nextX, z: nextZ, vx, hitPillar: false, headOn: false, pillarKind: null };
  }

  const pillars = getSolidMedianPillarsNearZ((prevZ + nextZ) * 0.5, mapId, oncomingEnabled);
  let outX = nextX;
  let outZ = nextZ;
  let outVx = vx;
  let hitPillar = false;
  let headOn = false;
  let pillarKind: SolidPillarKind | null = null;

  // Sweep in small sub-steps so even a 230 MPH car (~5m per frame) never tunnels past a 0.84m pole!
  const dzTotal = nextZ - prevZ;
  const steps = Math.max(1, Math.min(8, Math.ceil(Math.abs(dzTotal) / 0.75)));

  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const curX = prevX + (outX - prevX) * t;
    const curZ = prevZ + (outZ - prevZ) * t;

    for (let i = 0; i < pillars.length; i++) {
      const p = pillars[i];
      const sumW = carHalfW + p.halfW;
      const sumL = carHalfL + p.halfL;
      const dx = curX - p.x;
      const dz = curZ - p.z;
      if (Math.abs(dx) < sumW && Math.abs(dz) < sumL) {
        const overlapX = sumW - Math.abs(dx);
        const overlapZ = sumL - Math.abs(dz);
        const pushRight = dx === 0 ? (outVx >= 0 ? 1 : -1) : dx > 0 ? 1 : -1;

        // Head-on impact if car approached from behind the pillar or is deeply centered on it
        const approachedFromRear = prevZ + carHalfL <= p.z - p.halfL + 0.55;
        const isHeadOn = approachedFromRear || overlapX > overlapZ * 0.58;

        hitPillar = true;
        pillarKind = p.kind;

        if (isHeadOn) {
          headOn = true;
          // Hard solid stop + violent lateral deflection out of the pillar footprint!
          outZ = Math.min(outZ, p.z - sumL - 0.14);
          outX = p.x + pushRight * (sumW + 0.22);
          outVx = pushRight * Math.max(4.5, Math.abs(outVx) * 0.55);
        } else {
          // Glancing side slam off the pole/column
          outX = p.x + pushRight * (sumW + 0.12);
          outVx = pushRight * Math.max(3.6, Math.abs(outVx) * 0.52);
        }

        return { x: outX, z: outZ, vx: outVx, hitPillar, headOn, pillarKind };
      }
    }
  }

  return { x: outX, z: outZ, vx: outVx, hitPillar, headOn, pillarKind };
}

