export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type WeatherPreset =
  | 'midnight_neon'
  | 'pitch_black_night'
  | 'golden_dusk'
  | 'rainy_dawn'
  | 'dense_mist'
  | 'thunder_storm';

export type TrafficDensity = 'light' | 'normal' | 'rush_hour' | 'midnight_jam' | 'adaptive';

export type TrafficPreset = 'realistic' | 'dense' | 'aggressive';

export type TrafficSpeedPreset = 'realistic' | 'standard' | 'fast' | 'adaptive';

export type PhysicsTier = 'spec' | 'tuned' | 'realistic';

export type TuneMode = 'tuned' | 'stock';

export type StartType = 'rolling' | 'standing';

export type BotDifficulty = 'chill' | 'street' | 'pro' | 'wangan';

export type GameMode =
  | 'endless'
  | 'competitive'
  | 'sprint'
  | 'cruise'
  | 'cops_robbers'
  | 'cops_robbers_pvp'
  | 'crew_mode'
  | 'crown_tag';

export type MapId =
  | 'shuto_c1'
  | 'wangan_bayshore'
  | 'rainbow_flyover'
  | 'yokohane_tunnels'
  | 'all_in_one';

export type CarClassFilter = 'open' | 'jdm_legends' | 'vtec_rotary';

export type PlayerRole = 'racer' | 'cop' | 'robber';

export type DrivetrainMode = 'AWD' | 'RWD';

export type PixelResolution = '16bit' | '32bit' | 'crisp' | 'fhd' | 'native';

export type CameraMode = 'chase' | 'cockpit';

export type PlayerCarModel =
  | 'r32_blue'
  | 'rx7_yellow'
  | 'nsx_red'
  | 'supra_white'
  | 'ae86_panda'
  | 'evo_purple'
  | 'ferrari_f40'
  | 'grotti_cheetah'
  | 'jdm_sport_99'
  | 'kiri_94_racemod'
  | 'low_poly_car'
  | 'nfr_90'
  | 'thunderbolt_96';

export type PlayerChassisStyle =
  | 'gtr'
  | 'rx7'
  | 'nsx'
  | 'supra'
  | 'ae86'
  | 'evo'
  | 'f40'
  | 'cheetah'
  | 'jdm99'
  | 'kiri94'
  | 'lowpoly'
  | 'nfr90'
  | 'thunder96';

export type CustomSpoilerOption = 'stock' | 'gt_wing' | 'ducktail' | 'none';
export type CustomLiveryOption = 'clean' | 'racing_stripe' | 'two_tone' | 'itasha_cyber' | 'carbon_hood';
export type CustomFlameOption = 'orange' | 'cyan' | 'purple' | 'emerald';
export type CustomBodyKitOption = 'stock' | 'street_lip' | 'widebody_gt' | 'time_attack';
export type CustomHoodOption = 'stock' | 'vented' | 'carbon_scoop';
export type CustomRoofOption = 'body' | 'gloss_black' | 'carbon';
export type CustomExhaustOption = 'dual' | 'quad' | 'titanium_angled' | 'center_twin';
export type CustomHeadlightOption = 'white' | 'jdm_yellow' | 'ice_blue' | 'crimson';
export type CustomStanceOption = 'stock' | 'lowered' | 'slammed';
export type CustomWindowTintOption = 'clear' | 'dark' | 'mirror_cyan';

export interface ForzaTuningSliders {
  finalDrive: number; // 0..100 (short accel <-> tall top speed)
  suspensionStiffness: number; // 0..100 (soft <-> stiff track)
  brakePressure: number; // 0..100 (progressive <-> high bite)
  downforce: number; // 0..100 (low drag <-> high downforce)
  diffLock: number; // 0..100 (open <-> locked drift)
  rideHeight: number; // 0..100 (slammed <-> street clearance)
}

export const DEFAULT_TUNING_SLIDERS: ForzaTuningSliders = {
  finalDrive: 50,
  suspensionStiffness: 50,
  brakePressure: 55,
  downforce: 50,
  diffLock: 45,
  rideHeight: 45,
};

export interface CarTuningConfig {
  engine: 'stock' | 'street_ecu' | 'twin_turbo' | 'wangan_build';
  suspension: 'stock' | 'coilovers' | 'track_stiff';
  tires: 'street' | 'semi_slick' | 'drift_spec';
  aero: 'balanced' | 'low_drag' | 'high_downforce';
  brakes: 'stock' | 'brembo_sport' | 'carbon_ceramic';
  weight: 'stock' | 'stripped' | 'carbon_shell';
  sliders?: ForzaTuningSliders;
}

export interface PlayerCarCustomization {
  model: PlayerCarModel;
  paintHex: string;
  accentHex: string;
  livery: CustomLiveryOption;
  spoiler: CustomSpoilerOption;
  wheels: WheelStyle;
  underglowHex: string; // 'none' or hex string
  flameColor: CustomFlameOption;
  drivetrain: DrivetrainMode;
  fogLightsOn: boolean;
  interiorNeonOn: boolean;
  interiorNeonHex: string;
  // Expanded custom car builder options
  bodyKit: CustomBodyKitOption;
  hoodStyle: CustomHoodOption;
  roofStyle: CustomRoofOption;
  exhaustStyle: CustomExhaustOption;
  headlightTint: CustomHeadlightOption;
  stance: CustomStanceOption;
  windowTint: CustomWindowTintOption;
  tuning: CarTuningConfig;
}

export interface GraphicsSettings {
  resolution: PixelResolution;
  viewDistance: 'standard' | 'far' | 'ultra';
  reflections: 'low' | 'high';
  particles: 'low' | 'medium' | 'high';
  boostVfx: 'subtle' | 'arcade' | 'overdrive';
  maxFps: number;
  windshieldHud: boolean;
  rainEffects: boolean;
  eyeComfortMode: boolean;
  antialiasing: boolean;
  minimalHud: boolean;
}

export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = {
  resolution: '32bit',
  viewDistance: 'far',
  reflections: 'high',
  particles: 'high',
  boostVfx: 'arcade',
  maxFps: 165,
  windshieldHud: true,
  rainEffects: true,
  eyeComfortMode: false,
  antialiasing: false,
  minimalHud: false,
};

export type PvpCaughtMode = 'turn_cop' | 'spectate';
export type AiCopHeatMode = 'static' | 'escalating';
export type AiCopDifficulty = 'chill' | 'street' | 'pro' | 'hard';

export interface RoomSettings {
  mapId: MapId;
  gameMode: GameMode;
  weather: WeatherPreset;
  trafficPreset: TrafficPreset;
  density: TrafficDensity;
  trafficSpeed: TrafficSpeedPreset;
  physicsTier: PhysicsTier;
  tuneMode: TuneMode;
  startType: StartType;
  carClassFilter: CarClassFilter;
  aiBotsEnabled: boolean;
  botCount: number; // 0..6 customizable normal street AI bot count
  botDifficulties: BotDifficulty[]; // per-bot difficulty
  aiCopCount?: number; // 1..6 AI Police pursuit units in cops_robbers
  aiCopDifficulty?: AiCopDifficulty; // AI Police difficulty preset
  allowCarSwitch: boolean;
  passiveModeAllowed: boolean;
  antiCheeseShoulder: boolean;
  oncomingTraffic: boolean;
  roadSplitsEnabled?: boolean;
  jctBranchingEnabled?: boolean;
  constructionZonesEnabled?: boolean;
  heartsEnabled?: boolean;
  maxHearts?: number; // 1..10 hearts on normal runs only
  catchUpEnabled?: boolean; // Optional non-permanent trailing pack assist across all modes
  krillionEnabled?: boolean;
  krillionTurnSec?: number; // 5..20s per turn in Krillion Puffer Party (default 10s)
  krillionRoundSec?: number; // 60..300s total round length (default 120s)
  krillionHearts?: number; // 1..5 hearts per Krillion round (default 3)
  krillionTriggerMode?: 'timer' | 'shrimp'; // 'timer' = periodic, 'shrimp' = road pickup
  pvpCaughtMode?: PvpCaughtMode;
  aiCopHeatMode?: AiCopHeatMode;
  trafficSeed: number;
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  mapId: 'shuto_c1',
  gameMode: 'endless',
  weather: 'midnight_neon',
  trafficPreset: 'realistic',
  density: 'adaptive',
  trafficSpeed: 'adaptive',
  physicsTier: 'tuned',
  tuneMode: 'tuned',
  startType: 'rolling',
  carClassFilter: 'open',
  aiBotsEnabled: true,
  botCount: 3,
  botDifficulties: ['street', 'pro', 'chill', 'street', 'pro', 'wangan'],
  aiCopCount: 2,
  aiCopDifficulty: 'street',
  allowCarSwitch: true,
  passiveModeAllowed: true,
  antiCheeseShoulder: true,
  oncomingTraffic: false,
  roadSplitsEnabled: true,
  jctBranchingEnabled: false,
  constructionZonesEnabled: true,
  heartsEnabled: false,
  maxHearts: 3,
  catchUpEnabled: false,
  krillionEnabled: false,
  krillionTurnSec: 10,
  krillionRoundSec: 120,
  krillionHearts: 3,
  krillionTriggerMode: 'timer',
  pvpCaughtMode: 'turn_cop',
  aiCopHeatMode: 'escalating',
  trafficSeed: 1337,
};

export interface GameModeMeta {
  id: GameMode;
  label: string;
  shortLabel: string;
  durationSec: number; // 0 = unlimited
  summary: string;
  accent: string;
}

export const GAME_MODES: Record<GameMode, GameModeMeta> = {
  endless: {
    id: 'endless',
    label: 'Endless',
    shortLabel: 'ENDLESS',
    durationSec: 0,
    summary: 'Unlimited high-speed traffic weaving with no run clock.',
    accent: '#38bdf8',
  },
  competitive: {
    id: 'competitive',
    label: 'Competitive',
    shortLabel: 'COMP 10M',
    durationSec: 600,
    summary: 'Official 10-minute No Hesi score attack lobby.',
    accent: '#f97316',
  },
  sprint: {
    id: 'sprint',
    label: 'Sprint',
    shortLabel: 'SPRINT 3M',
    durationSec: 180,
    summary: 'High-intensity 3-minute dash for maximum score.',
    accent: '#fde047',
  },
  cruise: {
    id: 'cruise',
    label: 'Cruise',
    shortLabel: 'CRUISE',
    durationSec: 0,
    summary: 'Minimal HUD focused purely on chilled midnight cruising.',
    accent: '#4ade80',
  },
  cops_robbers: {
    id: 'cops_robbers',
    label: 'Cops & Robbers (AI Patrol)',
    shortLabel: 'C&R AI COPS',
    durationSec: 300,
    summary: '8s robber headstart — outrun escalating Keishicho AI Police patrols!',
    accent: '#ef4444',
  },
  cops_robbers_pvp: {
    id: 'cops_robbers_pvp',
    label: 'Cops & Robbers (Player Cop)',
    shortLabel: 'C&R PVP COP',
    durationSec: 300,
    summary: '1 random human is picked as Cop! 10s headstart — busted Robbers switch to Cop!',
    accent: '#38bdf8',
  },
  crew_mode: {
    id: 'crew_mode',
    label: 'Crew Mode',
    shortLabel: 'CREW MODE',
    durationSec: 300,
    summary: 'Shared team score — one crash wipes the entire crew multiplier!',
    accent: '#c084fc',
  },
  crown_tag: {
    id: 'crown_tag',
    label: 'Crown Tag',
    shortLabel: 'CROWN TAG',
    durationSec: 300,
    summary: 'Hold the Golden Crown at speed for points — close pass or bump the holder to steal it!',
    accent: '#facc15',
  },
};

export const GAME_MODE_ORDER: GameMode[] = [
  'endless',
  'competitive',
  'sprint',
  'cruise',
  'cops_robbers',
  'cops_robbers_pvp',
  'crew_mode',
  'crown_tag',
];

export interface MapMeta {
  id: MapId;
  label: string;
  shortLabel: string;
  subtitle: string;
  description: string;
  accent: string;
  skyTop: string;
  skyBottom: string;
  highlights: string[];
}

export const MAP_PRESETS: Record<MapId, MapMeta> = {
  shuto_c1: {
    id: 'shuto_c1',
    label: 'Shuto C1 Inner Loop',
    shortLabel: 'SHUTO C1',
    subtitle: 'Tight curves, flyovers, tunnels & Ginza merges',
    description: 'Classic Tokyo midnight loop combining 3-lane technical pinches, glowing tunnels, and elevated flyovers over city cross-traffic.',
    accent: '#38bdf8',
    skyTop: '#081226',
    skyBottom: '#1c2b4a',
    highlights: ['3-5 Lanes', 'Elevated Flyovers', 'C1 Neon Tunnel'],
  },
  wangan_bayshore: {
    id: 'wangan_bayshore',
    label: 'Wangan Bayshore Line',
    shortLabel: 'WANGAN LINE',
    subtitle: 'High-speed 5-lane straights & suspension bridge',
    description: 'Wide-open waterfront expressway built for 185+ MPH top-speed pulls across the towering Rainbow Suspension Bridge.',
    accent: '#f97316',
    skyTop: '#160d24',
    skyBottom: '#3b1d36',
    highlights: ['5-Lane Straights', 'Rainbow Bridge', 'High Top Speed'],
  },
  rainbow_flyover: {
    id: 'rainbow_flyover',
    label: 'Rainbow Skyway Flyovers',
    shortLabel: 'SKYWAY FLYOVER',
    subtitle: 'Dramatic climbs OVER cross-highways & sweeping decks',
    description: 'Soar high above lower Tokyo expressways with steep elevation crests, multi-level flyways, and sweeping skyway bends.',
    accent: '#a855f7',
    skyTop: '#120b29',
    skyBottom: '#2d1c57',
    highlights: ['Tallest Climbs', 'Under-Deck Traffic', 'Skyway Bends'],
  },
  yokohane_tunnels: {
    id: 'yokohane_tunnels',
    label: 'Yokohane Neon Tunnels',
    shortLabel: 'NEON TUNNELS',
    subtitle: 'Glowing underground tubes, toll plazas & pinches',
    description: 'High-pressure underground neon tubes, sudden 3-lane merges, and bright ETC toll gates demanding razor-sharp reflexes.',
    accent: '#4ade80',
    skyTop: '#061918',
    skyBottom: '#123836',
    highlights: ['Long Neon Tubes', 'ETC Toll Gates', 'Tight Weaves'],
  },
  all_in_one: {
    id: 'all_in_one',
    label: 'Tokyo Grand Tour (All-In-One)',
    shortLabel: 'ALL-IN-ONE',
    subtitle: 'Seamless loop through ALL 4 Tokyo expressway districts!',
    description: 'The ultimate non-repeating grand tour: seamlessly flows through Shuto C1, Wangan Bayshore, Rainbow Skyway Flyovers, and Yokohane Tunnels!',
    accent: '#fde047',
    skyTop: '#0e1326',
    skyBottom: '#33224a',
    highlights: ['All 4 Maps Linked', 'Zero Repetition', 'Every Landmark'],
  },
};

export const MAP_ORDER: MapId[] = [
  'all_in_one',
  'shuto_c1',
  'wangan_bayshore',
  'rainbow_flyover',
  'yokohane_tunnels',
];

export const CUSTOM_PAINT_SWATCHES: Array<{ name: string; hex: string; accent: string }> = [
  { name: 'Bayside Blue', hex: '#1d4ed8', accent: '#60a5fa' },
  { name: 'Championship White', hex: '#f1f5f9', accent: '#38bdf8' },
  { name: 'Sunburst Yellow', hex: '#facc15', accent: '#f97316' },
  { name: 'Formula Red', hex: '#dc2626', accent: '#fca5a5' },
  { name: 'Midnight Purple', hex: '#6b21a8', accent: '#e879f9' },
  { name: 'Stealth Black', hex: '#181d28', accent: '#f43f5e' },
  { name: 'Cyber Cyan', hex: '#0891b2', accent: '#67e8f9' },
  { name: 'Emerald Jade', hex: '#059669', accent: '#6ee7b7' },
  { name: 'Sakura Pink', hex: '#db2777', accent: '#f9a8d4' },
  { name: 'Sunset Orange', hex: '#ea580c', accent: '#fde047' },
  { name: 'Nardo Grey', hex: '#64748b', accent: '#38bdf8' },
  { name: 'Chrome Silver', hex: '#cbd5e1', accent: '#f97316' },
  { name: 'Millennium Jade', hex: '#4d7c6f', accent: '#a7f3d0' },
  { name: 'Imperial Gold', hex: '#ca8a04', accent: '#fef08a' },
  { name: 'Hyper Lime', hex: '#65a30d', accent: '#bef264' },
  { name: 'Crimson Wine', hex: '#881337', accent: '#fda4af' },
];

export const UNDERGLOW_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: 'Off', hex: 'none' },
  { name: 'Cyan', hex: '#38bdf8' },
  { name: 'Hot Pink', hex: '#f43f5e' },
  { name: 'Violet', hex: '#a855f7' },
  { name: 'Neon Green', hex: '#4ade80' },
  { name: 'Amber Gold', hex: '#fde047' },
  { name: 'Sunset', hex: '#fb923c' },
];

export type NpcVehicleType =
  | 'sedan'
  | 'hatchback'
  | 'kei_car'
  | 'coupe'
  | 'muscle_classic'
  | 'wagon'
  | 'taxi'
  | 'van'
  | 'ambulance'
  | 'suv'
  | 'pickup'
  | 'kei_truck'
  | 'flatbed_truck'
  | 'box_truck'
  | 'semi_truck'
  | 'bus';

export type NpcDriverKind = 'normal' | 'slowpoke' | 'speeder' | 'street_racer';

export type SpoilerStyle = 'none' | 'lip' | 'wing';
export type RoofAccessory =
  | 'none'
  | 'rack'
  | 'taxi_sign'
  | 'cargo_box'
  | 'ac_pods'
  | 'police_bar'
  | 'ambulance_bar';
export type TaillightStyle = 'quad_round' | 'bar' | 'vertical' | 'split' | 'wide_led';
export type WheelStyle =
  | 'alloy_5'
  | 'deep_dish'
  | 'bbs_mesh'
  | 'advan_3'
  | 'watanabe'
  | 'aero_disc'
  | 'steelie'
  | 'heavy_truck';
export type LiveryStyle = 'clean' | 'stripe' | 'two_tone' | 'taxi' | 'logistics' | 'express' | 'police';

export interface ProceduralVehicleSpec {
  seed: number;
  type: NpcVehicleType;
  bodyHex: string;
  accentHex: string;
  roofHex: string;
  livery: LiveryStyle;
  spoiler: SpoilerStyle;
  roofAccessory: RoofAccessory;
  taillightStyle: TaillightStyle;
  wheelStyle: WheelStyle;
  plateCode: string;
  cargoVariant: number;
  lengthScale: number;
  widthScale: number;
  heightScale: number;
}

export interface VehicleDimensions {
  width: number;
  length: number;
  height: number;
}

export const HIGHWAY_CONFIG = {
  LANE_COUNT: 5,
  LANE_WIDTH: 3.6,
  ROAD_WIDTH: 18.0,
  ROAD_HALF_WIDTH: 9.0,
  PLAYER_MAX_X: 8.0,
  KMH_TO_MPS: 1 / 3.6,
  MPS_TO_KMH: 3.6,
  KMH_TO_MPH: 0.62137119,
  MPH_TO_KMH: 1.609344,
  KM_TO_MILES: 0.62137119,
} as const;

export function kmhToMph(kmh: number): number {
  return Math.round(kmh * HIGHWAY_CONFIG.KMH_TO_MPH);
}

export function kmToMiles(km: number): number {
  return km * HIGHWAY_CONFIG.KM_TO_MILES;
}

export const PLAYER_DIMENSIONS: VehicleDimensions = {
  width: 1.98,
  length: 4.55,
  height: 1.32,
};

export const NPC_DIMENSIONS: Record<NpcVehicleType, VehicleDimensions> = {
  kei_car: { width: 1.72, length: 3.55, height: 1.62 },
  kei_truck: { width: 1.68, length: 3.55, height: 1.82 },
  hatchback: { width: 1.88, length: 4.05, height: 1.46 },
  coupe: { width: 1.96, length: 4.42, height: 1.28 },
  muscle_classic: { width: 1.98, length: 4.58, height: 1.32 },
  sedan: { width: 1.94, length: 4.62, height: 1.46 },
  taxi: { width: 1.94, length: 4.66, height: 1.54 },
  wagon: { width: 1.96, length: 4.92, height: 1.54 },
  suv: { width: 2.08, length: 4.90, height: 1.88 },
  pickup: { width: 2.08, length: 5.38, height: 1.86 },
  van: { width: 2.06, length: 5.25, height: 2.26 },
  ambulance: { width: 2.10, length: 5.50, height: 2.45 },
  box_truck: { width: 2.38, length: 7.45, height: 3.25 },
  flatbed_truck: { width: 2.36, length: 7.55, height: 2.65 },
  semi_truck: { width: 2.50, length: 10.6, height: 3.62 },
  bus: { width: 2.48, length: 9.65, height: 3.18 },
};

export interface PlayerCarPreset {
  id: PlayerCarModel;
  name: string;
  subtitle: string;
  bodyHex: string;
  accentHex: string;
  roofHex: string;
  tagColor: string;
  style: PlayerChassisStyle;
  plateCode: string;
  engineType: 'rb26_i6' | 'rotary_13b' | 'vtec_v6' | '2jz_i6' | '4age_i4' | '4g63_turbo' | 'f40_v8';
  carClass: 'jdm_legends' | 'vtec_rotary';
}

export const PLAYER_CAR_PRESETS: Record<PlayerCarModel, PlayerCarPreset> = {
  r32_blue: {
    id: 'r32_blue',
    name: 'R32 GT-R',
    subtitle: 'Midnight Pearl',
    bodyHex: '#1f4178',
    accentHex: '#60a5fa',
    roofHex: '#1f4178',
    tagColor: '#38bdf8',
    style: 'gtr',
    plateCode: '32-99',
    engineType: 'rb26_i6',
    carClass: 'jdm_legends',
  },
  rx7_yellow: {
    id: 'rx7_yellow',
    name: 'RX-7 FD3S',
    subtitle: '3D Rotary Twin-Turbo',
    bodyHex: '#eab308',
    accentHex: '#fef08a',
    roofHex: '#171c26',
    tagColor: '#facc15',
    style: 'rx7',
    plateCode: '13-07',
    engineType: 'rotary_13b',
    carClass: 'vtec_rotary',
  },
  nsx_red: {
    id: 'nsx_red',
    name: 'NSX-R NA2',
    subtitle: 'Formula Red',
    bodyHex: '#c81e2c',
    accentHex: '#fda4af',
    roofHex: '#0f131b',
    tagColor: '#f43f5e',
    style: 'nsx',
    plateCode: '92-00',
    engineType: 'vtec_v6',
    carClass: 'vtec_rotary',
  },
  supra_white: {
    id: 'supra_white',
    name: 'SUPRA MK4',
    subtitle: 'Wangan 2JZ',
    bodyHex: '#e2e8f0',
    accentHex: '#38bdf8',
    roofHex: '#e2e8f0',
    tagColor: '#f8fafc',
    style: 'supra',
    plateCode: '80-22',
    engineType: '2jz_i6',
    carClass: 'jdm_legends',
  },
  ae86_panda: {
    id: 'ae86_panda',
    name: 'AE86 TRUENO',
    subtitle: '3D Panda Apex',
    bodyHex: '#f1f5f9',
    accentHex: '#111827',
    roofHex: '#f1f5f9',
    tagColor: '#cbd5e1',
    style: 'ae86',
    plateCode: '86-13',
    engineType: '4age_i4',
    carClass: 'vtec_rotary',
  },
  evo_purple: {
    id: 'evo_purple',
    name: 'EVO VI GSR',
    subtitle: 'Midnight Violet',
    bodyHex: '#581c87',
    accentHex: '#e879f9',
    roofHex: '#581c87',
    tagColor: '#e879f9',
    style: 'evo',
    plateCode: '66-04',
    engineType: '4g63_turbo',
    carClass: 'jdm_legends',
  },
  ferrari_f40: {
    id: 'ferrari_f40',
    name: 'FERRARI F40',
    subtitle: 'Twin-Turbo V8',
    bodyHex: '#dc2626',
    accentHex: '#fde047',
    roofHex: '#dc2626',
    tagColor: '#ef4444',
    style: 'f40',
    plateCode: 'F40-87',
    engineType: 'f40_v8',
    carClass: 'jdm_legends',
  },
  grotti_cheetah: {
    id: 'grotti_cheetah',
    name: 'GROTTI CHEETAH',
    subtitle: '80s Classic Wedge',
    bodyHex: '#dc2626',
    accentHex: '#181d28',
    roofHex: '#dc2626',
    tagColor: '#fb7185',
    style: 'cheetah',
    plateCode: 'CC-86',
    engineType: 'f40_v8',
    carClass: 'jdm_legends',
  },
  jdm_sport_99: {
    id: 'jdm_sport_99',
    name: 'GALLO 99 GT',
    subtitle: '99 Street Coupe',
    bodyHex: '#1d4ed8',
    accentHex: '#60a5fa',
    roofHex: '#1d4ed8',
    tagColor: '#38bdf8',
    style: 'jdm99',
    plateCode: '99-GT',
    engineType: 'rb26_i6',
    carClass: 'jdm_legends',
  },
  kiri_94_racemod: {
    id: 'kiri_94_racemod',
    name: 'KIRI 94 RACE',
    subtitle: '94 Track Spec',
    bodyHex: '#059669',
    accentHex: '#fde047',
    roofHex: '#059669',
    tagColor: '#4ade80',
    style: 'kiri94',
    plateCode: '94-KR',
    engineType: 'vtec_v6',
    carClass: 'vtec_rotary',
  },
  low_poly_car: {
    id: 'low_poly_car',
    name: 'RETRO WANGAN',
    subtitle: '90s Street Spec',
    bodyHex: '#f97316',
    accentHex: '#38bdf8',
    roofHex: '#f97316',
    tagColor: '#fb923c',
    style: 'lowpoly',
    plateCode: 'RW-01',
    engineType: '4g63_turbo',
    carClass: 'vtec_rotary',
  },
  nfr_90: {
    id: 'nfr_90',
    name: 'NFR 90 TURBO',
    subtitle: '90s Drift Icon',
    bodyHex: '#881337',
    accentHex: '#fda4af',
    roofHex: '#881337',
    tagColor: '#f43f5e',
    style: 'nfr90',
    plateCode: '90-NF',
    engineType: '2jz_i6',
    carClass: 'jdm_legends',
  },
  thunderbolt_96: {
    id: 'thunderbolt_96',
    name: 'THUNDERBOLT 96',
    subtitle: '96 Muscle Sedan',
    bodyHex: '#ea580c',
    accentHex: '#fde047',
    roofHex: '#ea580c',
    tagColor: '#f97316',
    style: 'thunder96',
    plateCode: '96-TB',
    engineType: 'f40_v8',
    carClass: 'jdm_legends',
  },
};

export function createDefaultCustomization(model: PlayerCarModel = 'jdm_sport_99'): PlayerCarCustomization {
  const preset = PLAYER_CAR_PRESETS[model] ?? PLAYER_CAR_PRESETS.jdm_sport_99;
  return {
    model: preset.id,
    paintHex: preset.bodyHex,
    accentHex: preset.accentHex,
    livery: 'clean',
    spoiler: 'stock',
    wheels: 'alloy_5',
    underglowHex: '#38bdf8',
    flameColor: 'orange',
    drivetrain: preset.style === 'gtr' || preset.style === 'evo' ? 'AWD' : 'RWD',
    fogLightsOn: true,
    interiorNeonOn: true,
    interiorNeonHex: '#38bdf8',
    bodyKit: 'stock',
    hoodStyle: 'stock',
    roofStyle: 'body',
    exhaustStyle: 'dual',
    headlightTint: 'white',
    stance: 'stock',
    windowTint: 'dark',
    tuning: {
      engine: 'stock',
      suspension: 'stock',
      tires: 'street',
      aero: 'balanced',
      brakes: 'stock',
      weight: 'stock',
      sliders: { ...DEFAULT_TUNING_SLIDERS },
    },
  };
}

export const FLOW_TIER_LABELS = ['', 'IN THE ZONE', 'FLOW STATE', 'OVERDRIVE'] as const;
export type FlowTier = 0 | 1 | 2 | 3;

export interface PlayerInput {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  steerAxis?: number; // optional continuous -1..1 steering (e.g. mobile touch steering pad)
  boost: boolean;
  handbrake?: boolean;
  highBeams?: boolean;
  lookLeft?: boolean;
  lookRight?: boolean;
}

export interface PlayerPhysicsState {
  x: number;
  z: number;
  vx: number;
  speedKmh: number;
  steerInput: number;
  headingAngle: number; // diagonal weave heading in radians!
  yaw: number;
  bodyRoll: number;
  tireSlip: number; // 0..1 tire skid/slip under hard braking, handbrake, or low grip!
  isHandbraking: boolean;
  handbrakeHoldSec: number; // continuous seconds Space handbrake is held
  rearGripLoss: number; // 0..1 rear traction loss when holding handbrake too hard/too long
  gear: number;
  rpm: number; // 0..9.5 (x1000 RPM)
  nos: number; // 0..150
  maxNos: number;
  isBoosting: boolean;
  isBraking: boolean;
  hazardsOn: boolean;
  highBeamsOn: boolean;
  sirenOn: boolean;
  passiveMode: boolean;
  isDrafting: boolean;
  cleanStreakSec: number;
  flowTier: FlowTier;
  flowProgress: number;
  shoulderCheeseSec: number;
  shoulderPenaltyCooldown: number;
  isOnShoulder: boolean;
  isOncomingLane?: boolean;
  isOnMedian?: boolean;
  proximityCount: number;
  proximityMult: number;
  currentLane: number;
  lastLaneChangeTime: number;
  lastLaneChangeDir: number;
  swerveChain: number;
  hitCooldown: number;
  scrapeCooldown?: number;
  ramCooldown: number;
  scrapeSparks: number;
  exhaustPopTimer: number;
  engineTemp: number; // 78..130 °C (overheat >= 120 locks NOS until < 95)
  nosOverheated: boolean;
  turboBoostPsi: number; // -4..28 PSI
  slipstreamCharge: number; // 0..1 drafting behind traffic/rivals
  dirtyAirShake: number; // 0..1 aerodynamic buffeting close behind fast cars
  empDisabledTimer: number; // seconds NOS is locked by Cop Siren EMP
  pitRamTimer: number; // seconds Cop Pit Ram Burst is active
  empCooldown: number; // seconds until Cop EMP is ready
  pitRamCooldown: number; // seconds until Cop Pit Ram Burst is ready
  jammerTimer: number; // seconds Robber Radar Jammer is active
  jammerCooldown: number; // seconds until Robber Radar Jammer is ready
  smokeTimer: number; // seconds Robber Smoke Screen emitter is active
  smokeCooldown: number; // seconds until Robber Smoke Screen is ready
  punctureTimer: number; // seconds tires are punctured after hitting a 4-5★ Spike Strip
  smokeBlindTimer: number; // seconds a Cop is blinded/slowed inside Robber smoke
  distanceKm: number;
  topSpeedKmh: number;
}

export interface NpcVehicle {
  id: number;
  type: NpcVehicleType;
  spec: ProceduralVehicleSpec;
  driverKind?: NpcDriverKind;
  lane: number;
  targetLane: number;
  x: number;
  z: number;
  speedKmh: number;
  baseSpeedKmh: number;
  colorHex: string;
  accentHex: string;
  isBraking: boolean;
  signalDir: -1 | 0 | 1;
  signalTimer: number;
  laneChangeCooldown: number;
  nearMissAwarded: boolean;
  laneCutAwarded: boolean;
  yieldNotified?: boolean;
  yaw: number;
  // Humanized organic driver behavior (prevents robotic laser-rail driving & uniform gaps)
  laneBiasX?: number; // persistent personal off-center lane preference (-0.24..+0.24m)
  wanderPhase?: number; // slow organic steering wander phase
  wanderFreq?: number; // slow steering drift frequency
  speedWavePhase?: number; // gentle throttle breathing phase
  headwayFactor?: number; // personal following distance comfort (0.82..1.48)
  mergeAggression?: number; // personal lane-change speed multiplier (0.76..1.34)
  brakeReactionTimer?: number; // human reaction delay before reacting to slowing car ahead
  overshootOffsetX?: number; // subtle lane-merge overshoot that settles naturally
  yieldWillingness?: number; // 0..1 per-driver compliance roll (lower = more likely to yield)
  yieldEvalCooldown?: number; // seconds before re-evaluating high-beam / siren yield
  isOncoming?: boolean;
  crashVx?: number;
  crashYawVel?: number;
  crashSpinTimer?: number;
  crashHazardTimer?: number;
  localCrashTimer?: number;
  tunnelJackknife?: boolean;
  isRoadblock?: boolean;
}

export interface SyncedNpcPacket {
  id: number;
  type: NpcVehicleType;
  specSeed: number;
  driverKind?: NpcDriverKind;
  lane: number;
  targetLane: number;
  x: number;
  z: number;
  speedKmh: number;
  isBraking: boolean;
  signalDir: -1 | 0 | 1;
  yaw: number;
  isOncoming?: boolean;
  crashVx?: number;
  crashYawVel?: number;
  crashSpinTimer?: number;
  crashHazardTimer?: number;
  tunnelJackknife?: boolean;
  isRoadblock?: boolean;
}

export const NPC_TYPE_ORDER: NpcVehicleType[] = [
  'sedan',
  'hatchback',
  'kei_car',
  'coupe',
  'muscle_classic',
  'wagon',
  'taxi',
  'van',
  'ambulance',
  'suv',
  'pickup',
  'kei_truck',
  'flatbed_truck',
  'box_truck',
  'semi_truck',
  'bus',
];

export const NPC_DRIVER_ORDER: NpcDriverKind[] = ['normal', 'slowpoke', 'speeder', 'street_racer'];

export type SyncedNpcTuple = [
  number, // 0: id
  number, // 1: typeIdx
  number, // 2: specSeed
  number, // 3: lane
  number, // 4: targetLane
  number, // 5: x
  number, // 6: z
  number, // 7: speedKmh
  number, // 8: yaw
  number, // 9: bitflags (bit0=isBraking, bit1=isOncoming, bit2=tunnelJackknife, bit3=isRoadblock, bits4..5=signalDir+1)
  number, // 10: driverIdx
  number?, // 11: crashVx
  number?, // 12: crashYawVel
  number?, // 13: crashSpinTimer
  number?, // 14: crashHazardTimer
];

export function packNpcTuple(p: SyncedNpcPacket): SyncedNpcTuple {
  const typeIdx = Math.max(0, NPC_TYPE_ORDER.indexOf(p.type));
  const driverIdx = Math.max(0, NPC_DRIVER_ORDER.indexOf(p.driverKind ?? 'normal'));
  const sigBits = ((p.signalDir + 1) & 3) << 4;
  const flags =
    (p.isBraking ? 1 : 0) |
    (p.isOncoming ? 2 : 0) |
    (p.tunnelJackknife ? 4 : 0) |
    (p.isRoadblock ? 8 : 0) |
    sigBits;
  const cVx = p.crashVx ? Math.round(p.crashVx * 100) / 100 : 0;
  const cYaw = p.crashYawVel ? Math.round(p.crashYawVel * 100) / 100 : 0;
  const cSpin = p.crashSpinTimer ? Math.round(p.crashSpinTimer * 100) / 100 : 0;
  const cHaz = p.crashHazardTimer ? Math.round(p.crashHazardTimer * 100) / 100 : 0;
  const base: SyncedNpcTuple = [
    p.id,
    typeIdx,
    p.specSeed,
    p.lane,
    p.targetLane,
    Math.round(p.x * 100) / 100,
    Math.round(p.z * 100) / 100,
    Math.round(p.speedKmh * 10) / 10,
    Math.round(p.yaw * 1000) / 1000,
    flags,
    driverIdx,
  ];
  if (cVx !== 0 || cYaw !== 0 || cSpin !== 0 || cHaz !== 0) {
    base.push(cVx, cYaw, cSpin, cHaz);
  }
  return base;
}

export function unpackNpcTuple(row: SyncedNpcTuple | SyncedNpcPacket): SyncedNpcPacket {
  if (!Array.isArray(row)) return row;
  const flags = Number(row[9] || 0);
  const sigRaw = ((flags >> 4) & 3) - 1;
  const signalDir: -1 | 0 | 1 = sigRaw <= -1 ? -1 : sigRaw >= 1 ? 1 : 0;
  return {
    id: row[0],
    type: NPC_TYPE_ORDER[row[1]] ?? 'sedan',
    specSeed: row[2],
    lane: row[3],
    targetLane: row[4],
    x: row[5],
    z: row[6],
    speedKmh: row[7],
    yaw: row[8],
    isBraking: (flags & 1) !== 0,
    isOncoming: (flags & 2) !== 0,
    tunnelJackknife: (flags & 4) !== 0,
    isRoadblock: (flags & 8) !== 0,
    signalDir,
    driverKind: NPC_DRIVER_ORDER[row[10]] ?? 'normal',
    crashVx: row[11] ?? 0,
    crashYawVel: row[12] ?? 0,
    crashSpinTimer: row[13] ?? 0,
    crashHazardTimer: row[14] ?? 0,
  };
}

export type ScoreEventKind =
  | 'close_call'
  | 'extreme_call'
  | 'lane_cut'
  | 'swerve_combo'
  | 'flow_bonus'
  | 'speed_trap'
  | 'overtake'
  | 'yield'
  | 'bust'
  | 'evade'
  | 'ram'
  | 'collision';

export interface ScorePopupEvent {
  id: number;
  kind: ScoreEventKind;
  label: string;
  sublabel?: string;
  points: number;
  worldX: number;
  worldZ: number;
  createdAt: number;
  accentColor: string;
}

export interface ScoringState {
  score: number;
  bestScore: number;
  combo: number;
  speedCombo: number;
  maxCombo: number;
  comboTimer: number;
  closeCalls: number;
  laneCuts: number;
  collisions: number;
  speedTrapsCleared: number;
  rivalsOvertaken: number;
  bustsCount: number;
  nextSpeedTrapZ: number;
  nextCleanMilestoneSec: number;
  activeBannerTitle: string;
  activeBannerSub: string;
  bannerTimer: number;
  lastEventId: number;
}

export interface RemoteRacerState {
  id: string;
  slot: number;
  name: string;
  carModel: PlayerCarModel;
  customization?: PlayerCarCustomization;
  customVer?: number;
  role: PlayerRole;
  tagColor: string;
  isBot: boolean;
  isCopUnit?: boolean;
  botDifficulty?: BotDifficulty;
  isHost: boolean;
  inLobby?: boolean;
  x: number;
  z: number;
  speedKmh: number;
  yaw: number;
  isBraking: boolean;
  isBoosting: boolean;
  hazardsOn: boolean;
  sirenOn: boolean;
  passiveMode: boolean;
  score: number;
  combo: number;
  busts: number;
  evasions?: number;
  crownHoldSec?: number;
  hp?: number;
  bustedOut?: boolean;
  empActive?: boolean;
  pitRamActive?: boolean;
  empDisabledTimer?: number;
  jammerActive?: boolean;
  smokeActive?: boolean;
  hasCrown?: boolean;
  lastUpdated: number;
}

export interface SpikeStripHazard {
  id: number;
  lane: number;
  x: number;
  z: number;
  triggered: boolean;
}

export interface SmokeCloudZone {
  id: number;
  ownerId: string;
  x: number;
  z: number;
  ttl: number;
}

export interface CrownTagState {
  holderId: string;
  holderName: string;
  tagCooldownSec: number;
  selfHoldSeconds?: number;
  stealsCount?: number;
  steals?: number;
}

export interface CopsRobbersState {
  bustProgress: number;
  robberHp: number;
  closestCopDist: number;
  targetName: string;
  isBeingBusted: boolean;
  busts: number;
  evasions: number;
  headstartRemainingSec: number;
  copPlayerName: string;
  bustedByName?: string;
  heatLevel?: number; // 1..5 in Escalating AI Heat mode
  heatProgress?: number; // 0..1 progress to next star
  heatCooling?: boolean; // true while outrunning heat to drop stars
  heliActive?: boolean;
  heliSweepX?: number;
  heliSpotZ?: number;
  heliLockedOn?: boolean;
  empCooldown?: number;
  pitRamCooldown?: number;
  pitRamActive?: boolean;
  empDisabledTimer?: number;
  jammerCooldown?: number;
  jammerActive?: boolean;
  smokeCooldown?: number;
  smokeActive?: boolean;
  punctureTimer?: number;
  smokeBlindTimer?: number;
  isSpectating?: boolean;
  spectatingId?: string | null;
  spectatingName?: string | null;
  spectateTargetName?: string;
}

export interface CrewModeState {
  crewScore: number;
  crewCombo: number;
  activeMembers: number;
  lastCrashBy: string;
}

export interface LeaderboardEntry {
  id: string;
  slotLabel: string;
  name: string;
  score: number;
  combo: number;
  tagColor: string;
  role: PlayerRole;
  isSelf: boolean;
  isBot: boolean;
  isHost: boolean;
  passiveMode: boolean;
  bustedOut?: boolean;
  inLobby?: boolean;
  distanceDeltaMeters?: number;
  crownHoldSec?: number;
  busts?: number;
  evasions?: number;
  zMeters?: number;
}

export type KrillionTier = 'surface' | 'reef' | 'twilight' | 'midnight' | 'abyssal' | 'krillion';
export type KrillionOutcome = 'buff_major' | 'buff_minor' | 'penalty' | 'none';

export interface KrillionPlayerScore {
  id: string;
  name: string;
  score: number;
  heartsLeft: number;
  bestMatch?: string;
  bestTier?: KrillionTier;
  answerCount: number;
  liveTyping?: string;
  lastAnswer?: string;
  lastTier?: KrillionTier;
  isBot?: boolean;
}

export interface KrillionShrimpPickup {
  active: boolean;
  x: number;
  z: number;
}

export interface KrillionSyncState {
  active: boolean;
  roundNumber: number;
  questionNumber?: number;
  questionId: string;
  prompt: string;
  source: 'category' | 'lexical';
  questionRemainingSec?: number;
  questionTotalSec?: number;
  usedQuestionIds?: string[];
  turnPlayerId: string;
  turnRemainingSec: number;
  turnTotalSec: number;
  turnIndex: number;
  maxHearts?: number;
  remainingSec: number;
  totalSec: number;
  usedAnswers: string[];
  scores: KrillionPlayerScore[];
  lastResultSummary?: {
    roundNumber: number;
    winnerName: string;
    winnerScore: number;
    outcomesById: Record<string, KrillionOutcome>;
  };
}

export interface HudSnapshot {
  speedKmh: number;
  rpm: number;
  gear: number;
  nos: number;
  maxNos: number;
  isBoosting: boolean;
  engineTemp: number;
  nosOverheated: boolean;
  turboBoostPsi: number;
  slipstreamCharge: number;
  empDisabledTimer: number;
  empCooldown: number;
  pitRamCooldown: number;
  pitRamActive: boolean;
  jammerCooldown: number;
  jammerActive: boolean;
  smokeCooldown: number;
  smokeActive: boolean;
  punctureTimer: number;
  smokeBlindTimer: number;
  heartsActive?: boolean;
  heartsRemaining?: number;
  maxHearts?: number;
  activeMapId?: MapId;
  forkBranchPrompt?: { leftLabel: string; rightLabel: string; activeSide?: 'left' | 'right' } | null;
  crownTag?: CrownTagState;
  hazardsOn: boolean;
  highBeamsOn: boolean;
  sirenOn: boolean;
  passiveMode: boolean;
  fogLightsOn: boolean;
  interiorNeonOn: boolean;
  drivetrain: DrivetrainMode;
  tireSlip: number;
  isHandbraking: boolean;
  rearGripLoss: number;
  isDrafting: boolean;
  flowTier: FlowTier;
  flowProgress: number;
  cleanStreakSec: number;
  proximityCount: number;
  proximityMult: number;
  shoulderPenaltyActive: boolean;
  shoulderWarningSec: number;
  isOncomingLane?: boolean;
  isOnMedian?: boolean;
  cameraMode: CameraMode;
  roadZoneLabel: string;
  roadFeatureLabel: string;
  roadLaneCount: number;
  roadIsNarrowing: boolean;
  roadForkActive?: boolean;
  roadConstructionActive?: boolean;
  score: number;
  bestScore: number;
  combo: number;
  speedCombo: number;
  maxCombo: number;
  comboTimer: number;
  closeCalls: number;
  laneCuts: number;
  collisions: number;
  distanceKm: number;
  topSpeedKmh: number;
  bannerTitle: string;
  bannerSub: string;
  bannerVisible: boolean;
  leaderboard: LeaderboardEntry[];
  connectedCount: number;
  humanCount?: number;
  roomCode: string;
  isHost: boolean;
  wsConnected: boolean;
  isMultiplayerMatch?: boolean;
  globalPaused?: boolean;
  globalPausedBy?: string;
  isSpectating?: boolean;
  spectatingName?: string;
  pingMs?: number;
  packGapMeters?: number;
  publicOrigin?: string;
  settings: RoomSettings;
  role: PlayerRole;
  remainingSec: number;
  launchCountdownSec?: number;
  copsRobbers: CopsRobbersState;
  crewState: CrewModeState;
  weather: WeatherPreset;
  density: TrafficDensity;
  elapsedSeconds: number;
  krillionState?: KrillionSyncState | null;
  krillionShrimp?: KrillionShrimpPickup | null;
  krillionBuffSec?: number;
  krillionPenaltySec?: number;
  catchUpActive?: boolean;
  catchUpBonusKmh?: number;
  catchUpGapMeters?: number;
}

export interface RunSummary {
  score: number;
  bestScore: number;
  maxCombo: number;
  closeCalls: number;
  laneCuts: number;
  collisions: number;
  distanceKm: number;
  topSpeedKmh: number;
  elapsedSeconds: number;
  rank: number;
  totalRacers: number;
  gameMode: GameMode;
  bustsCount?: number;
  evasionsCount?: number;
  crownHoldSec?: number;
  crownSteals?: number;
  leadBonusPts?: number;
  outcome?: 'complete' | 'busted' | 'cops_win' | 'robbers_win' | 'wrecked';
  bustedByName?: string;
}

export function laneToX(lane: number): number {
  return (lane - 2) * HIGHWAY_CONFIG.LANE_WIDTH;
}

export function xToLane(x: number): number {
  const raw = Math.round(x / HIGHWAY_CONFIG.LANE_WIDTH) + 2;
  return Math.max(0, Math.min(HIGHWAY_CONFIG.LANE_COUNT - 1, raw));
}

export function roadCurveOffset(zMeters: number, mapId: MapId = 'shuto_c1'): number {
  switch (mapId) {
    case 'wangan_bayshore':
      return Math.sin(zMeters * 0.0021) * 9.5 + Math.cos(zMeters * 0.0009) * 5.0;
    case 'rainbow_flyover':
      return Math.sin(zMeters * 0.0036) * 18.0 + Math.cos(zMeters * 0.0017) * 9.5;
    case 'yokohane_tunnels':
      return Math.sin(zMeters * 0.0046) * 12.0 + Math.sin(zMeters * 0.0022) * 7.5;
    case 'all_in_one':
      return Math.sin(zMeters * 0.0034) * 15.5 + Math.cos(zMeters * 0.0014) * 8.5;
    case 'shuto_c1':
    default:
      return Math.sin(zMeters * 0.0042) * 14.5 + Math.cos(zMeters * 0.0019) * 8.0;
  }
}

export function roadCurveSlope(zMeters: number, mapId: MapId = 'shuto_c1'): number {
  switch (mapId) {
    case 'wangan_bayshore':
      return Math.cos(zMeters * 0.0021) * 9.5 * 0.0021 - Math.sin(zMeters * 0.0009) * 5.0 * 0.0009;
    case 'rainbow_flyover':
      return Math.cos(zMeters * 0.0036) * 18.0 * 0.0036 - Math.sin(zMeters * 0.0017) * 9.5 * 0.0017;
    case 'yokohane_tunnels':
      return Math.cos(zMeters * 0.0046) * 12.0 * 0.0046 + Math.cos(zMeters * 0.0022) * 7.5 * 0.0022;
    case 'all_in_one':
      return Math.cos(zMeters * 0.0034) * 15.5 * 0.0034 - Math.sin(zMeters * 0.0014) * 8.5 * 0.0014;
    case 'shuto_c1':
    default:
      return Math.cos(zMeters * 0.0042) * 14.5 * 0.0042 - Math.sin(zMeters * 0.0019) * 8.0 * 0.0019;
  }
}

/**
 * Deterministic vertical elevation profile (meters) creating dramatic highway flyovers
 * where our road climbs high OVER lower cross-highways, swoops over bridges, and dips into tunnels!
 */
export function roadElevationAtZ(zMeters: number, mapId: MapId = 'shuto_c1'): number {
  switch (mapId) {
    case 'rainbow_flyover':
      return Math.sin(zMeters * 0.0052) * 14.0 + Math.sin(zMeters * 0.0021) * 7.5;
    case 'wangan_bayshore':
      return Math.sin(zMeters * 0.0034) * 8.5 + Math.cos(zMeters * 0.0015) * 4.0;
    case 'yokohane_tunnels':
      return Math.sin(zMeters * 0.0045) * 7.0 - Math.cos(zMeters * 0.0024) * 3.5;
    case 'all_in_one':
      return Math.sin(zMeters * 0.0044) * 12.5 + Math.cos(zMeters * 0.0018) * 6.0;
    case 'shuto_c1':
    default:
      return Math.sin(zMeters * 0.0048) * 10.0 + Math.cos(zMeters * 0.0022) * 4.0;
  }
}

export function roadPitchSlopeAtZ(zMeters: number, mapId: MapId = 'shuto_c1'): number {
  switch (mapId) {
    case 'rainbow_flyover':
      return Math.cos(zMeters * 0.0052) * 14.0 * 0.0052 + Math.cos(zMeters * 0.0021) * 7.5 * 0.0021;
    case 'wangan_bayshore':
      return Math.cos(zMeters * 0.0034) * 8.5 * 0.0034 - Math.sin(zMeters * 0.0015) * 4.0 * 0.0015;
    case 'yokohane_tunnels':
      return Math.cos(zMeters * 0.0045) * 7.0 * 0.0045 + Math.sin(zMeters * 0.0024) * 3.5 * 0.0024;
    case 'all_in_one':
      return Math.cos(zMeters * 0.0044) * 12.5 * 0.0044 - Math.sin(zMeters * 0.0018) * 6.0 * 0.0018;
    case 'shuto_c1':
    default:
      return Math.cos(zMeters * 0.0048) * 10.0 * 0.0048 - Math.sin(zMeters * 0.0022) * 4.0 * 0.0022;
  }
}

/**
 * Resolves the best shareable invite URL for a room, preferring an explicit public origin/tunnel
 * over localhost/LAN addresses when available.
 */
export function buildRoomInviteUrl(roomCode: string, publicOrigin?: string): string {
  const origin =
    publicOrigin &&
    !publicOrigin.includes('localhost') &&
    !publicOrigin.includes('127.0.0.1')
      ? publicOrigin.replace(/\/+$/, '')
      : typeof window !== 'undefined'
        ? window.location.origin
        : '';
  return `${origin}/?room=${encodeURIComponent(roomCode || 'SHUTO-01')}`;
}
