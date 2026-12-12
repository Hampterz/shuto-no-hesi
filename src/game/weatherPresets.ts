import { WeatherPreset } from './types';

export interface WeatherVisualConfig {
  id: WeatherPreset;
  label: string;
  shortLabel: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPos: [number, number, number];
  rimColor: string;
  rimIntensity: number;
  roadTint: string;
  reflectionTintA: string; // Cyan / Gold primary neon puddle glow
  reflectionTintB: string; // Magenta / Sunset secondary puddle glow
  rainColor: string;
  rainOpacity: number;
  rainCount: number;
  rainAngle: number;
  lampGlow: string;
  exposure: number;
  hasLightning?: boolean;
}

export const WEATHER_PRESETS: Record<WeatherPreset, WeatherVisualConfig> = {
  midnight_neon: {
    id: 'midnight_neon',
    label: 'Midnight Neon',
    shortLabel: 'MIDNIGHT',
    skyTop: '#060a16',
    skyMid: '#0d1b30',
    skyHorizon: '#17324d',
    fogColor: '#102136',
    fogNear: 58,
    fogFar: 255,
    hemiSky: '#5ca4e6',
    hemiGround: '#1a1228',
    hemiIntensity: 1.05,
    keyColor: '#ffd9a8',
    keyIntensity: 1.45,
    keyPos: [18, 36, 22],
    rimColor: '#38bdf8',
    rimIntensity: 0.95,
    roadTint: '#1a2230',
    reflectionTintA: '#22d3ee',
    reflectionTintB: '#f43f5e',
    rainColor: 'rgba(186, 230, 253, 0.52)',
    rainOpacity: 0.55,
    rainCount: 150,
    rainAngle: 0.24,
    lampGlow: '#fbbf24',
    exposure: 1.18,
  },
  pitch_black_night: {
    id: 'pitch_black_night',
    label: 'Pitch-Black Dark Night',
    shortLabel: 'DARK NIGHT',
    skyTop: '#010103',
    skyMid: '#02040a',
    skyHorizon: '#050914',
    fogColor: '#020308',
    fogNear: 28,
    fogFar: 165,
    hemiSky: '#0f172a',
    hemiGround: '#020308',
    hemiIntensity: 0.08,
    keyColor: '#3b4f78',
    keyIntensity: 0.08,
    keyPos: [12, 34, 18],
    rimColor: '#1e3a5f',
    rimIntensity: 0.14,
    roadTint: '#04060b',
    reflectionTintA: '#0d2638',
    reflectionTintB: '#260a1c',
    rainColor: 'rgba(148, 163, 184, 0.24)',
    rainOpacity: 0.28,
    rainCount: 90,
    rainAngle: 0.20,
    lampGlow: '#1f190c',
    exposure: 1.02,
  },
  golden_dusk: {
    id: 'golden_dusk',
    label: 'Golden Dusk Storm',
    shortLabel: 'EVENING',
    skyTop: '#241b3d',
    skyMid: '#6b3a5e',
    skyHorizon: '#f59e42',
    fogColor: '#694158',
    fogNear: 68,
    fogFar: 275,
    hemiSky: '#f7b267',
    hemiGround: '#2c1e38',
    hemiIntensity: 1.35,
    keyColor: '#ffad5c',
    keyIntensity: 2.1,
    keyPos: [-28, 22, -40],
    rimColor: '#c084fc',
    rimIntensity: 0.85,
    roadTint: '#26232e',
    reflectionTintA: '#fb923c',
    reflectionTintB: '#e879f9',
    rainColor: 'rgba(254, 215, 170, 0.42)',
    rainOpacity: 0.45,
    rainCount: 120,
    rainAngle: 0.28,
    lampGlow: '#fde047',
    exposure: 1.22,
  },
  rainy_dawn: {
    id: 'rainy_dawn',
    label: 'Overcast Dawn',
    shortLabel: 'OVERCAST',
    skyTop: '#4e6b7c',
    skyMid: '#7999a8',
    skyHorizon: '#a9c4cf',
    fogColor: '#84a4b3',
    fogNear: 52,
    fogFar: 225,
    hemiSky: '#d2e8f2',
    hemiGround: '#2f3d47',
    hemiIntensity: 1.65,
    keyColor: '#eef8ff',
    keyIntensity: 1.85,
    keyPos: [20, 38, 12],
    rimColor: '#7dd3fc',
    rimIntensity: 0.7,
    roadTint: '#2c3842',
    reflectionTintA: '#93c5fd',
    reflectionTintB: '#fda4af',
    rainColor: 'rgba(226, 242, 250, 0.56)',
    rainOpacity: 0.58,
    rainCount: 165,
    rainAngle: 0.22,
    lampGlow: '#fef08a',
    exposure: 1.12,
  },
  dense_mist: {
    id: 'dense_mist',
    label: 'Dense Night Mist',
    shortLabel: 'RAIN MIST',
    skyTop: '#050d12',
    skyMid: '#0d222b',
    skyHorizon: '#1c3f4a',
    fogColor: '#15323d',
    fogNear: 34,
    fogFar: 165,
    hemiSky: '#4dd0e1',
    hemiGround: '#0e1720',
    hemiIntensity: 0.98,
    keyColor: '#bae6fd',
    keyIntensity: 1.35,
    keyPos: [10, 30, 18],
    rimColor: '#2dd4bf',
    rimIntensity: 1.15,
    roadTint: '#17232b',
    reflectionTintA: '#2dd4bf',
    reflectionTintB: '#fb7185',
    rainColor: 'rgba(153, 246, 228, 0.45)',
    rainOpacity: 0.48,
    rainCount: 135,
    rainAngle: 0.16,
    lampGlow: '#38bdf8',
    exposure: 1.16,
  },
  thunder_storm: {
    id: 'thunder_storm',
    label: 'Tokyo Thunder Storm',
    shortLabel: 'THUNDER',
    skyTop: '#04060f',
    skyMid: '#121329',
    skyHorizon: '#2a224d',
    fogColor: '#14152e',
    fogNear: 42,
    fogFar: 195,
    hemiSky: '#7c8cf8',
    hemiGround: '#130e24',
    hemiIntensity: 0.95,
    keyColor: '#e0e7ff',
    keyIntensity: 1.65,
    keyPos: [-16, 40, -18],
    rimColor: '#a855f7',
    rimIntensity: 1.25,
    roadTint: '#161b2a',
    reflectionTintA: '#818cf8',
    reflectionTintB: '#22d3ee',
    rainColor: 'rgba(199, 210, 254, 0.68)',
    rainOpacity: 0.70,
    rainCount: 180,
    rainAngle: 0.34,
    lampGlow: '#f472b6',
    exposure: 1.18,
    hasLightning: true,
  },
};

export const WEATHER_ORDER: WeatherPreset[] = [
  'midnight_neon',
  'pitch_black_night',
  'golden_dusk',
  'rainy_dawn',
  'dense_mist',
  'thunder_storm',
];
