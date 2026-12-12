import { HIGHWAY_CONFIG, MapId, laneToX } from './types';

export type RoadFeatureKind =
  | 'open_viaduct'
  | 'flyover_climb'
  | 'overpass_crossing'
  | 'suspension_bridge'
  | 'tunnel'
  | 'toll_plaza';

export interface RoadZoneSpec {
  name: string;
  shortLabel: string;
  feature: RoadFeatureKind;
  featureLabel: string;
  minLane: number; // inclusive 0..4
  maxLane: number; // inclusive 0..4
  lengthMeters: number;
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
export function getRoadBoundsAtZ(zMeters: number, mapId: MapId = 'shuto_c1'): RoadBoundsAtZ {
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
      feature: curZone.feature,
      featureLabel: curZone.featureLabel,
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
    zoneName: curZone.name,
    shortLabel: curZone.shortLabel,
    feature: curZone.feature,
    featureLabel: curZone.featureLabel,
    isTransitioning: false,
    isNarrowing: false,
    upcomingLaneCount: nextLaneCount,
    distanceToNextChange: Math.max(0, distToEnd - ROAD_TRANSITION_LENGTH),
  };
}

export function getSafeLaneRangeAtZ(
  zMeters: number,
  lookaheadMeters: number = 140,
  mapId: MapId = 'shuto_c1'
): [number, number] {
  const nowB = getRoadBoundsAtZ(zMeters, mapId);
  const aheadB = getRoadBoundsAtZ(zMeters + lookaheadMeters, mapId);
  const minLane = Math.max(nowB.activeMinLane, aheadB.activeMinLane);
  const maxLane = Math.min(nowB.activeMaxLane, aheadB.activeMaxLane);
  if (minLane > maxLane) {
    return [nowB.activeMinLane, nowB.activeMaxLane];
  }
  return [minLane, maxLane];
}
