import {
  LiveryStyle,
  NpcVehicleType,
  ProceduralVehicleSpec,
  RoofAccessory,
  SpoilerStyle,
  TaillightStyle,
  WheelStyle,
} from './types';

export type RandFn = () => number;

interface PaintChoice {
  body: string;
  accent: string;
  roof?: string;
}

const PASSENGER_PAINTS: PaintChoice[] = [
  { body: '#d4c7a9', accent: '#6b5e46' }, // Classic Champagne Crown Beige
  { body: '#e5e7eb', accent: '#475569' }, // Pearl White
  { body: '#94a3b8', accent: '#334155' }, // Sonic Silver Metallic
  { body: '#475569', accent: '#1e293b' }, // Gunmetal Grey
  { body: '#1e293b', accent: '#64748b' }, // Obsidian Jet Black
  { body: '#1e3a5f', accent: '#93c5fd' }, // Midnight Sapphire Navy
  { body: '#7f1d1d', accent: '#fca5a5' }, // Burgundy Wine
  { body: '#14532d', accent: '#86efac' }, // JDM Deep Forest Green
  { body: '#0f4c5c', accent: '#67e8f9' }, // Teal Pearl
  { body: '#3f3f46', accent: '#a1a1aa' }, // Charcoal Slate
  { body: '#cbd5e1', accent: '#1e293b' }, // Ice Silver Two-Tone
  { body: '#a16207', accent: '#422006' }, // Bronze Metallic
  { body: '#312e81', accent: '#a5b4fc' }, // Indigo Night
  { body: '#881337', accent: '#fda4af' }, // Deep Plum Rose
];

const SPORT_COUPE_PAINTS: PaintChoice[] = [
  { body: '#dc2626', accent: '#111827' }, // Championship Crimson
  { body: '#facc15', accent: '#1e293b' }, // Sunburst Yellow
  { body: '#2563eb', accent: '#e2e8f0' }, // Bayside Blue
  { body: '#f8fafc', accent: '#dc2626' }, // Championship White
  { body: '#ea580c', accent: '#1e293b' }, // Sunset Tangerine
  { body: '#16a34a', accent: '#052e16' }, // Signal Emerald
  { body: '#7c3aed', accent: '#e9d5ff' }, // Midnight Purple
  { body: '#0891b2', accent: '#cffafe' }, // Aqua Cyan
  { body: '#18181b', accent: '#ef4444' }, // Stealth Black / Red Trim
  { body: '#db2777', accent: '#1e293b' }, // Tokyo Magenta
];

const CLASSIC_GT_PAINTS: PaintChoice[] = [
  { body: '#1e3a8a', accent: '#e2e8f0', roof: '#1e3a8a' }, // Devil Z Midnight Blue
  { body: '#b91c1c', accent: '#f8fafc', roof: '#b91c1c' }, // Fairlady Scarlet
  { body: '#d97706', accent: '#1c1917', roof: '#1c1917' }, // Safari Gold / Black Top
  { body: '#e2e8f0', accent: '#dc2626', roof: '#e2e8f0' }, // Hakosuka Silver/Red
  { body: '#065f46', accent: '#fef08a', roof: '#065f46' }, // British Racing Green
  { body: '#334155', accent: '#f59e0b', roof: '#1e293b' }, // Gunmetal Classic
];

const KEI_HATCH_PAINTS: PaintChoice[] = [
  { body: '#fef08a', accent: '#713f12', roof: '#f8fafc' }, // Cream Lemon + White Roof
  { body: '#bae6fd', accent: '#0369a1', roof: '#f8fafc' }, // Sky Mint + White Roof
  { body: '#fecdd3', accent: '#9f1239', roof: '#f8fafc' }, // Sakura Coral + White Roof
  { body: '#d9f99d', accent: '#365314', roof: '#1e293b' }, // Matcha Lime + Dark Roof
  { body: '#f1f5f9', accent: '#475569' }, // Clean White
  { body: '#cbd5e1', accent: '#0f172a' }, // Silver
  { body: '#fb923c', accent: '#431407', roof: '#18181b' }, // Kei Orange + Black Roof
  { body: '#3b82f6', accent: '#1e3a8a', roof: '#f8fafc' }, // Cobalt Blue
];

const COMMERCIAL_PAINTS: PaintChoice[] = [
  { body: '#f1f5f9', accent: '#2563eb' }, // Sagawa-style Blue/White Logistics
  { body: '#e2e8f0', accent: '#15803d' }, // Yamato-style Green/Silver Freight
  { body: '#f8fafc', accent: '#ea580c' }, // Nippon Express Orange/White
  { body: '#dbeafe', accent: '#1e3a8a' }, // Cold-Chain Ice Blue
  { body: '#fef3c7', accent: '#b45309' }, // Cream Bakery / Courier Freight
  { body: '#cbd5e1', accent: '#dc2626' }, // Red-Stripe Express Cargo
  { body: '#d6d3d1', accent: '#44403c' }, // Industrial Aluminum
];

const SEMI_PAINTS: PaintChoice[] = [
  { body: '#e2e8f0', accent: '#1d4ed8', roof: '#1e3a8a' }, // Marine Blue Container
  { body: '#dc2626', accent: '#f8fafc', roof: '#991b1b' }, // Crimson Shipping Container
  { body: '#047857', accent: '#fde047', roof: '#064e3b' }, // Evergreen-style Container
  { body: '#f59e0b', accent: '#1e293b', roof: '#b45309' }, // Amber Highway Freight
  { body: '#334155', accent: '#38bdf8', roof: '#0f172a' }, // Stealth Steel Hauler
  { body: '#f1f5f9', accent: '#ea580c', roof: '#0f172a' }, // Tokyo Port Express
];

const TAXI_PAINTS: PaintChoice[] = [
  { body: '#facc15', accent: '#dc2626', roof: '#facc15' }, // Classic Tokyo Yellow Taxi
  { body: '#15803d', accent: '#facc15', roof: '#facc15' }, // Tokyo Green/Yellow Crown Taxi
  { body: '#111827', accent: '#f59e0b', roof: '#111827' }, // Midnight Executive Black Cab
  { body: '#ea580c', accent: '#f8fafc', roof: '#f8fafc' }, // Orange/White Checker Cab
];

const BUS_PAINTS: PaintChoice[] = [
  { body: '#dce4cc', accent: '#2f6f4e', roof: '#e2e8f0' }, // Tokyo Toei Green/Cream
  { body: '#f1f5f9', accent: '#ea580c', roof: '#f8fafc' }, // Airport Limousine Orange
  { body: '#e2e8f0', accent: '#1d4ed8', roof: '#dbeafe' }, // Shuto Highway Express Blue
  { body: '#fef2f2', accent: '#dc2626', roof: '#f8fafc' }, // Tokyu Red Stripe Coach
];

function pick<T>(arr: T[], rand: RandFn): T {
  return arr[Math.floor(rand() * arr.length) % arr.length];
}

function generatePlateCode(rand: RandFn): string {
  const a = 10 + Math.floor(rand() * 89);
  const b = 10 + Math.floor(rand() * 89);
  return `${a}-${b}`;
}

/**
 * Generates a rich, realistic, procedurally assembled vehicle specification
 * across ALL 16 distinct archetypes with varied paint, two-tone trim, liveries,
 * spoilers, roof accessories, taillights, wheels, cargo loads, and micro-scaling.
 */
export function generateProceduralVehicleSpec(
  type: NpcVehicleType,
  rand: RandFn = Math.random
): ProceduralVehicleSpec {
  const seed = Math.floor(rand() * 1_000_000);
  const plateCode = generatePlateCode(rand);

  let paint: PaintChoice = pick(PASSENGER_PAINTS, rand);
  let livery: LiveryStyle = 'clean';
  let spoiler: SpoilerStyle = 'none';
  let roofAccessory: RoofAccessory = 'none';
  let taillightStyle: TaillightStyle = 'split';
  let wheelStyle: WheelStyle = 'alloy_5';
  let cargoVariant = Math.floor(rand() * 4);

  switch (type) {
    case 'sedan': {
      if (rand() < 0.11) {
        paint = { body: '#f8fafc', accent: '#0f172a', roof: '#f8fafc' };
        livery = 'police';
        roofAccessory = 'police_bar';
        taillightStyle = 'bar';
        wheelStyle = 'steelie';
      } else {
        paint = pick(PASSENGER_PAINTS, rand);
        livery = rand() < 0.38 ? 'two_tone' : 'clean';
        spoiler = rand() < 0.25 ? 'lip' : 'none';
        taillightStyle = pick(['bar', 'split', 'wide_led'], rand);
        wheelStyle = pick(['alloy_5', 'deep_dish', 'steelie'], rand);
      }
      break;
    }
    case 'hatchback': {
      paint = rand() < 0.5 ? pick(KEI_HATCH_PAINTS, rand) : pick(SPORT_COUPE_PAINTS, rand);
      livery = rand() < 0.35 ? 'stripe' : 'clean';
      spoiler = rand() < 0.55 ? 'lip' : 'none';
      roofAccessory = rand() < 0.2 ? 'rack' : 'none';
      taillightStyle = pick(['split', 'vertical', 'wide_led'], rand);
      wheelStyle = pick(['alloy_5', 'deep_dish'], rand);
      break;
    }
    case 'kei_car': {
      paint = pick(KEI_HATCH_PAINTS, rand);
      livery = rand() < 0.45 ? 'two_tone' : 'clean';
      roofAccessory = rand() < 0.28 ? 'rack' : 'none';
      taillightStyle = pick(['vertical', 'split'], rand);
      wheelStyle = 'steelie';
      break;
    }
    case 'coupe': {
      paint = pick(SPORT_COUPE_PAINTS, rand);
      livery = rand() < 0.35 ? 'stripe' : 'clean';
      spoiler = pick(['wing', 'lip', 'wing'], rand);
      taillightStyle = pick(['quad_round', 'bar', 'wide_led'], rand);
      wheelStyle = 'deep_dish';
      break;
    }
    case 'muscle_classic': {
      paint = pick(CLASSIC_GT_PAINTS, rand);
      livery = rand() < 0.5 ? 'stripe' : 'two_tone';
      spoiler = rand() < 0.6 ? 'lip' : 'none';
      taillightStyle = pick(['quad_round', 'bar'], rand);
      wheelStyle = 'deep_dish';
      break;
    }
    case 'wagon': {
      paint = pick(PASSENGER_PAINTS, rand);
      livery = rand() < 0.35 ? 'two_tone' : 'clean';
      roofAccessory = rand() < 0.5 ? 'cargo_box' : 'rack';
      taillightStyle = pick(['bar', 'vertical', 'split'], rand);
      wheelStyle = pick(['alloy_5', 'steelie'], rand);
      break;
    }
    case 'taxi': {
      paint = pick(TAXI_PAINTS, rand);
      livery = 'taxi';
      roofAccessory = 'taxi_sign';
      taillightStyle = 'split';
      wheelStyle = 'steelie';
      break;
    }
    case 'van': {
      paint = pick(COMMERCIAL_PAINTS, rand);
      livery = rand() < 0.65 ? 'logistics' : 'clean';
      roofAccessory = rand() < 0.35 ? 'rack' : 'none';
      taillightStyle = 'vertical';
      wheelStyle = 'steelie';
      break;
    }
    case 'ambulance': {
      paint = { body: '#f8fafc', accent: '#dc2626', roof: '#f8fafc' };
      livery = 'stripe';
      roofAccessory = 'ambulance_bar';
      taillightStyle = 'vertical';
      wheelStyle = 'steelie';
      break;
    }
    case 'suv': {
      paint = pick(PASSENGER_PAINTS, rand);
      livery = rand() < 0.45 ? 'two_tone' : 'clean';
      roofAccessory = rand() < 0.5 ? 'rack' : 'cargo_box';
      taillightStyle = pick(['vertical', 'wide_led', 'split'], rand);
      wheelStyle = pick(['alloy_5', 'deep_dish'], rand);
      break;
    }
    case 'pickup': {
      paint = rand() < 0.5 ? pick(COMMERCIAL_PAINTS, rand) : pick(PASSENGER_PAINTS, rand);
      livery = rand() < 0.3 ? 'stripe' : 'clean';
      roofAccessory = rand() < 0.25 ? 'rack' : 'none';
      taillightStyle = 'vertical';
      wheelStyle = pick(['steelie', 'alloy_5'], rand);
      cargoVariant = Math.floor(rand() * 4);
      break;
    }
    case 'kei_truck': {
      paint = pick(
        [
          { body: '#f8fafc', accent: '#64748b' },
          { body: '#dbeafe', accent: '#1d4ed8' },
          { body: '#fef3c7', accent: '#92400e' },
          { body: '#dcfce7', accent: '#166534' },
        ],
        rand
      );
      livery = 'clean';
      taillightStyle = 'split';
      wheelStyle = 'steelie';
      cargoVariant = Math.floor(rand() * 4);
      break;
    }
    case 'flatbed_truck': {
      paint = pick(COMMERCIAL_PAINTS, rand);
      livery = 'logistics';
      taillightStyle = 'bar';
      wheelStyle = 'heavy_truck';
      cargoVariant = Math.floor(rand() * 4);
      break;
    }
    case 'box_truck': {
      paint = pick(COMMERCIAL_PAINTS, rand);
      livery = 'logistics';
      taillightStyle = 'split';
      wheelStyle = 'heavy_truck';
      break;
    }
    case 'semi_truck': {
      paint = pick(SEMI_PAINTS, rand);
      livery = 'express';
      taillightStyle = 'bar';
      wheelStyle = 'heavy_truck';
      break;
    }
    case 'bus': {
      paint = pick(BUS_PAINTS, rand);
      livery = 'express';
      roofAccessory = 'ac_pods';
      taillightStyle = 'vertical';
      wheelStyle = 'heavy_truck';
      break;
    }
  }

  return {
    seed,
    type,
    bodyHex: paint.body,
    accentHex: paint.accent,
    roofHex: paint.roof ?? paint.body,
    livery,
    spoiler,
    roofAccessory,
    taillightStyle,
    wheelStyle,
    plateCode,
    cargoVariant,
    lengthScale: 0.97 + rand() * 0.06,
    widthScale: 0.98 + rand() * 0.04,
    heightScale: 0.97 + rand() * 0.06,
  };
}

/**
 * Picks an NPC archetype naturally tailored to outer slow lanes vs inner fast lanes,
 * ensuring broad visual diversity across all 16 vehicle types!
 */
export function pickProceduralNpcType(
  lane: number,
  activeMinLane: number,
  activeMaxLane: number,
  rand: RandFn = Math.random
): NpcVehicleType {
  const isOuter = lane === activeMinLane || lane === activeMaxLane;
  const r = rand();

  if (isOuter) {
    if (r < 0.12) return 'box_truck';
    if (r < 0.21) return 'semi_truck';
    if (r < 0.30) return 'flatbed_truck';
    if (r < 0.38) return 'bus';
    if (r < 0.49) return 'kei_truck';
    if (r < 0.60) return 'van';
    if (r < 0.70) return 'pickup';
    if (r < 0.79) return 'kei_car';
    if (r < 0.87) return 'wagon';
    if (r < 0.94) return 'taxi';
    return 'sedan';
  }

  // Inner / fast lanes: rich variety of commuters, JDM coupes, classics, ambulances, taxis, SUVs, hatches!
  if (r < 0.14) return 'sedan';
  if (r < 0.26) return 'coupe';
  if (r < 0.37) return 'muscle_classic';
  if (r < 0.48) return 'hatchback';
  if (r < 0.58) return 'suv';
  if (r < 0.68) return 'taxi';
  if (r < 0.77) return 'wagon';
  if (r < 0.84) return 'kei_car';
  if (r < 0.90) return 'van';
  if (r < 0.95) return 'ambulance';
  return 'pickup';
}
