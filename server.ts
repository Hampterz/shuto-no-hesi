import express from 'express';
import { ChildProcess, spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  AiCopDifficulty,
  BotDifficulty,
  CrownTagState,
  DEFAULT_ROOM_SETTINGS,
  GAME_MODES,
  KrillionPlayerScore,
  KrillionShrimpPickup,
  KrillionSyncState,
  NPC_DIMENSIONS,
  PLAYER_DIMENSIONS,
  PlayerCarCustomization,
  PlayerCarModel,
  PlayerRole,
  RoomSettings,
  SmokeCloudZone,
  SpikeStripHazard,
  SyncedNpcPacket,
  SyncedNpcTuple,
  createDefaultCustomization,
  laneToX,
  packNpcTuple,
} from './src/game/types';
import {
  clampCarOutsideRoadHazards,
  getRoadBoundsAtZ,
  getSafeLaneRangeAtZ,
  isLaneBlockedByRoadHazard,
} from './src/game/roadLayout';
import {
  TrafficManagerState,
  createSeededRand,
  createTrafficState,
  seedInitialTraffic,
  stepTrafficAI,
} from './src/game/trafficAI';
import { isBlockedByNpcBetween, resolveBotVsNpcCollisions } from './src/game/physics';
import { resolveBotVsBotCollisions, stepStreetRivalBot } from './src/game/rivalAI';
import {
  AI_COP_DIFFICULTY_PROFILES,
  AI_COP_HEADSTART_SEC,
  COP_BOT_MODELS,
  COP_EMP_COOLDOWN_SEC,
  COP_EMP_DISABLE_SEC,
  COP_EMP_RADIUS_M,
  COP_PIT_RAM_COOLDOWN_SEC,
  COP_PIT_RAM_DURATION_SEC,
  PVP_COP_HEADSTART_SEC,
  REAR_COP_FORMATION,
  ROBBER_JAMMER_COOLDOWN_SEC,
  ROBBER_JAMMER_DURATION_SEC,
  ROBBER_SMOKE_BLIND_SEC,
  ROBBER_SMOKE_CLOUD_TTL_SEC,
  ROBBER_SMOKE_COOLDOWN_SEC,
  ROBBER_SMOKE_DURATION_SEC,
  SPIKE_STRIP_HP_DAMAGE,
  buildRoadblockNpcs,
  buildSpikeStripHazard,
  computeAiCopPursuitCommand,
  computeCopRamHpDamage,
  isPointInSmokeClouds,
  stepDynamicHeatState,
  stepHelicopterPursuit,
  stepRobberPursuitHp,
} from './src/game/pursuit';
import {
  CROWN_STEAL_BONUS_PTS,
  CROWN_TAG_COOLDOWN_SEC,
  clampMaxHearts,
  computeCrownHoldPointsPerSec,
  evaluateCrownSteal,
} from './src/game/modes';
import {
  KRILLION_COOLDOWN_SEC,
  KRILLION_FIRST_DELAY_SEC,
  KRILLION_NO_POP_BONUS,
  KRILLION_QUESTION_DURATION_SEC,
  KRILLION_ROUND_DURATION_SEC,
  KRILLION_ROUND_HEARTS,
  KRILLION_TURN_DURATION_SEC,
  advanceKrillionTurn,
  computeKrillionQuestionDurationSec,
  computeKrillionRoundDurationSec,
  evaluateKrillionOutcomes,
  getKrillionQuestionById,
  pickKrillionQuestion,
  verifyKrillionAnswer,
} from './src/game/krillion';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RacerRecord {
  id: string;
  slot: number;
  name: string;
  carModel: PlayerCarModel;
  customization: PlayerCarCustomization;
  customVer: number;
  customUpdatedAt: number;
  role: PlayerRole;
  tagColor: string;
  isBot: boolean;
  isCopUnit?: boolean;
  isAmbushUnit?: boolean;
  isHost: boolean;
  inLobby: boolean;
  botDifficulty?: BotDifficulty;
  x: number;
  z: number;
  speedKmh: number;
  yaw: number;
  isBraking: boolean;
  isBoosting: boolean;
  hazardsOn: boolean;
  highBeamsOn: boolean;
  sirenOn: boolean;
  passiveMode: boolean;
  score: number;
  combo: number;
  busts: number;
  evasions: number;
  crownHoldSec?: number;
  hp: number; // 0..100 escape integrity for robbers
  bustedOut?: boolean;
  lastCopHitAt?: number;
  lastHeatRamAt?: number;
  bustProgress: number; // 0..100 for robbers being pursued
  pursuedByName: string;
  stoppedSec?: number;
  lastUpdated: number;
  // Cop tactical abilities
  empReadyAt?: number;
  empActiveUntil?: number;
  pitRamReadyAt?: number;
  pitRamUntil?: number;
  // Robber counter-abilities & hazards
  jammerReadyAt?: number;
  jammerUntil?: number;
  smokeReadyAt?: number;
  smokeUntil?: number;
  lastSmokeEmitAt?: number;
  smokeBlindUntil?: number;
  // Bot-only fields
  vx?: number;
  targetLane?: number;
  laneTimer?: number;
  laneCommitTimer?: number;
  targetOffsetZ?: number;
  minOffsetZ?: number;
  maxOffsetZ?: number;
  ramStunTimer?: number;
}

interface RoomState {
  code: string;
  hostId: string;
  isPublic: boolean;
  phase: 'lobby' | 'racing';
  globalPaused: boolean;
  globalPausedBy: string;
  settings: RoomSettings;
  racers: Map<string, RacerRecord>;
  clients: Map<string, WebSocket>;
  traffic: TrafficManagerState;
  trafficRand: () => number;
  sessionRemainingSec: number;
  countdownRemainingSec: number;
  headstartRemainingSec: number;
  pursuitElapsedSec: number;
  heatMeter: number;
  heatLevel: 1 | 2 | 3 | 4 | 5;
  heatProgress: number;
  heatCooling: boolean;
  heliActive: boolean;
  heliSpotX: number;
  heliSpotZ: number;
  heliSpeedKmh: number;
  heliSweepPhase: number;
  nextAmbushAt: number;
  nextRoadblockZ: number;
  nextSpikeStripZ: number;
  spikeStrips: SpikeStripHazard[];
  smokeClouds: SmokeCloudZone[];
  nextHazardId: number;
  pendingHeatBoost: number;
  crownHolderId: string;
  crownTagCooldownSec: number;
  crownSteals: number;
  pvpCopId: string;
  crewScore: number;
  crewCombo: number;
  lastCrewCrashBy: string;
  krillionState?: KrillionSyncState | null;
  krillionShrimp?: KrillionShrimpPickup | null;
  krillionNextAtSec: number;
  krillionRoundCounter: number;
  trafficBroadcastTick?: number;
  missedTrafficCids?: Set<string>;
  createdAt: number;
}

const SLOT_COLORS = [
  '#38bdf8', // P1 Cyan
  '#facc15', // P2 Gold
  '#f472b6', // P3 Pink
  '#4ade80', // P4 Emerald
  '#fb923c', // P5 Orange
  '#a78bfa', // P6 Violet
  '#f87171', // P7 Coral
  '#2dd4bf', // P8 Teal
];

const BOT_DIFFICULTY_PROFILES: Record<
  BotDifficulty,
  { minSpeed: number; maxSpeed: number; cruiseOffset: number; scoreRate: number; weaveSkill: number; chaseBonus: number }
> = {
  chill: { minSpeed: 152, maxSpeed: 202, cruiseOffset: -16, scoreRate: 0.42, weaveSkill: 0.62, chaseBonus: -8 },
  street: { minSpeed: 178, maxSpeed: 234, cruiseOffset: 4, scoreRate: 0.72, weaveSkill: 0.80, chaseBonus: 4 },
  pro: { minSpeed: 204, maxSpeed: 262, cruiseOffset: 16, scoreRate: 1.0, weaveSkill: 0.92, chaseBonus: 14 },
  wangan: { minSpeed: 228, maxSpeed: 286, cruiseOffset: 28, scoreRate: 1.25, weaveSkill: 1.0, chaseBonus: 24 },
};

const BOT_PROFILES: Array<{
  id: string;
  name: string;
  carModel: PlayerCarModel;
  tagColor: string;
  baseOffsetZ: number;
  minOffsetZ: number;
  maxOffsetZ: number;
  baseLane: number;
  baseScore: number;
}> = [
  {
    id: 'bot_tokyo_runner',
    name: 'TOKYO_RUNNER',
    carModel: 'jdm_sport_99',
    tagColor: '#38bdf8',
    baseOffsetZ: 22,
    minOffsetZ: 14,
    maxOffsetZ: 30,
    baseLane: 1,
    baseScore: 2400,
  },
  {
    id: 'bot_neon_pulse',
    name: 'NEON_PULSE',
    carModel: 'rx7_yellow',
    tagColor: '#f472b6',
    baseOffsetZ: 38,
    minOffsetZ: 28,
    maxOffsetZ: 48,
    baseLane: 3,
    baseScore: 1950,
  },
  {
    id: 'bot_apex_99',
    name: 'APEX_99',
    carModel: 'nfr_90',
    tagColor: '#a78bfa',
    baseOffsetZ: 56,
    minOffsetZ: 46,
    maxOffsetZ: 68,
    baseLane: 0,
    baseScore: 1480,
  },
  {
    id: 'bot_chaser_01',
    name: 'CHASER_01',
    carModel: 'grotti_cheetah',
    tagColor: '#4ade80',
    baseOffsetZ: -16,
    minOffsetZ: -24,
    maxOffsetZ: -8,
    baseLane: 4,
    baseScore: 1120,
  },
  {
    id: 'bot_wangan_ghost',
    name: 'WANGAN_GHOST',
    carModel: 'thunderbolt_96',
    tagColor: '#fb923c',
    baseOffsetZ: 74,
    minOffsetZ: 60,
    maxOffsetZ: 88,
    baseLane: 2,
    baseScore: 980,
  },
  {
    id: 'bot_shuto_viper',
    name: 'SHUTO_VIPER',
    carModel: 'ae86_panda',
    tagColor: '#2dd4bf',
    baseOffsetZ: -32,
    minOffsetZ: -42,
    maxOffsetZ: -22,
    baseLane: 1,
    baseScore: 760,
  },
];

const rooms = new Map<string, RoomState>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  const code = `SHU-${suffix}`;
  return rooms.has(code) ? generateRoomCode() : code;
}

function sanitizeRoomCode(rawCode: string): string {
  return (rawCode || 'SHUTO-01').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12) || 'SHUTO-01';
}

function getLocalLanIp(): string {
  try {
    const nets = os.networkInterfaces();
    const candidates: string[] = [];
    for (const iface of Object.values(nets)) {
      if (!iface) continue;
      for (const info of iface) {
        if (info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.')) {
          candidates.push(info.address);
        }
      }
    }
    const preferred = candidates.find(
      (ip) => ip.startsWith('192.168.') || ip.startsWith('10.') || /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)
    );
    if (preferred) return preferred;
    if (candidates.length > 0) return candidates[0];
  } catch {
    // Fallback
  }
  return 'localhost';
}

function sanitizeBotDifficulties(raw: unknown, fallback: BotDifficulty[]): BotDifficulty[] {
  const valid: BotDifficulty[] = ['chill', 'street', 'pro', 'wangan'];
  if (!Array.isArray(raw)) return [...fallback];
  const out: BotDifficulty[] = [];
  for (let i = 0; i < 6; i++) {
    const v = raw[i];
    out.push(valid.includes(v as BotDifficulty) ? (v as BotDifficulty) : fallback[i] ?? 'street');
  }
  return out;
}

function sanitizeSettings(partial: Partial<RoomSettings>, base: RoomSettings): RoomSettings {
  const rawBotCount =
    typeof partial.botCount === 'number'
      ? Math.max(0, Math.min(6, Math.round(partial.botCount)))
      : typeof partial.aiBotsEnabled === 'boolean'
        ? partial.aiBotsEnabled
          ? Math.max(1, base.botCount)
          : 0
        : base.botCount;
  const rawCopCount =
    typeof partial.aiCopCount === 'number'
      ? Math.max(1, Math.min(6, Math.round(partial.aiCopCount)))
      : base.aiCopCount ?? 2;
  const validCopDiffs: AiCopDifficulty[] = ['chill', 'street', 'pro', 'hard'];
  const rawCopDiff: AiCopDifficulty = validCopDiffs.includes(partial.aiCopDifficulty as AiCopDifficulty)
    ? (partial.aiCopDifficulty as AiCopDifficulty)
    : base.aiCopDifficulty ?? 'street';

  return {
    mapId: partial.mapId ?? base.mapId,
    gameMode: partial.gameMode ?? base.gameMode,
    weather: partial.weather ?? base.weather,
    trafficPreset: partial.trafficPreset ?? base.trafficPreset,
    density: partial.density ?? base.density,
    trafficSpeed: partial.trafficSpeed ?? base.trafficSpeed,
    physicsTier: partial.physicsTier ?? base.physicsTier,
    tuneMode: partial.tuneMode === 'stock' ? 'stock' : partial.tuneMode === 'tuned' ? 'tuned' : base.tuneMode,
    startType: partial.startType === 'standing' ? 'standing' : partial.startType === 'rolling' ? 'rolling' : base.startType,
    carClassFilter: partial.carClassFilter ?? base.carClassFilter,
    aiBotsEnabled: rawBotCount > 0,
    botCount: rawBotCount,
    botDifficulties: sanitizeBotDifficulties(partial.botDifficulties, base.botDifficulties),
    aiCopCount: rawCopCount,
    aiCopDifficulty: rawCopDiff,
    allowCarSwitch: typeof partial.allowCarSwitch === 'boolean' ? partial.allowCarSwitch : base.allowCarSwitch,
    passiveModeAllowed:
      typeof partial.passiveModeAllowed === 'boolean' ? partial.passiveModeAllowed : base.passiveModeAllowed,
    antiCheeseShoulder:
      typeof partial.antiCheeseShoulder === 'boolean' ? partial.antiCheeseShoulder : base.antiCheeseShoulder,
    oncomingTraffic:
      typeof partial.oncomingTraffic === 'boolean' ? partial.oncomingTraffic : base.oncomingTraffic,
    roadSplitsEnabled:
      typeof partial.roadSplitsEnabled === 'boolean'
        ? partial.roadSplitsEnabled
        : base.roadSplitsEnabled !== false,
    jctBranchingEnabled:
      typeof partial.jctBranchingEnabled === 'boolean'
        ? partial.jctBranchingEnabled
        : base.jctBranchingEnabled !== false,
    constructionZonesEnabled:
      typeof partial.constructionZonesEnabled === 'boolean'
        ? partial.constructionZonesEnabled
        : base.constructionZonesEnabled !== false,
    heartsEnabled:
      typeof partial.heartsEnabled === 'boolean' ? partial.heartsEnabled : Boolean(base.heartsEnabled),
    maxHearts:
      typeof partial.maxHearts === 'number'
        ? clampMaxHearts(partial.maxHearts)
        : clampMaxHearts(base.maxHearts ?? 3),
    catchUpEnabled:
      typeof partial.catchUpEnabled === 'boolean' ? partial.catchUpEnabled : Boolean(base.catchUpEnabled),
    krillionEnabled:
      typeof partial.krillionEnabled === 'boolean' ? partial.krillionEnabled : Boolean(base.krillionEnabled),
    krillionTurnSec:
      typeof partial.krillionTurnSec === 'number' && Number.isFinite(partial.krillionTurnSec)
        ? Math.max(5, Math.min(20, Math.round(partial.krillionTurnSec)))
        : Math.max(5, Math.min(20, Math.round(base.krillionTurnSec ?? 10))),
    krillionRoundSec:
      typeof partial.krillionRoundSec === 'number' && Number.isFinite(partial.krillionRoundSec)
        ? Math.max(30, Math.min(300, Math.round(partial.krillionRoundSec)))
        : Math.max(30, Math.min(300, Math.round(base.krillionRoundSec ?? 120))),
    krillionHearts:
      typeof partial.krillionHearts === 'number' && Number.isFinite(partial.krillionHearts)
        ? Math.max(1, Math.min(5, Math.round(partial.krillionHearts)))
        : Math.max(1, Math.min(5, Math.round(base.krillionHearts ?? 3))),
    krillionTriggerMode:
      partial.krillionTriggerMode === 'shrimp' || partial.krillionTriggerMode === 'timer'
        ? partial.krillionTriggerMode
        : (base.krillionTriggerMode ?? 'timer'),
    pvpCaughtMode:
      partial.pvpCaughtMode === 'spectate' || partial.pvpCaughtMode === 'turn_cop'
        ? partial.pvpCaughtMode
        : base.pvpCaughtMode,
    aiCopHeatMode:
      partial.aiCopHeatMode === 'static' || partial.aiCopHeatMode === 'escalating'
        ? partial.aiCopHeatMode
        : base.aiCopHeatMode,
    trafficSeed: typeof partial.trafficSeed === 'number' ? partial.trafficSeed : base.trafficSeed,
  };
}

function createRoom(
  rawCode: string,
  hostId: string,
  initialSettings?: Partial<RoomSettings>,
  options?: { isPublic?: boolean; phase?: 'lobby' | 'racing' }
): RoomState {
  const code = sanitizeRoomCode(rawCode);
  const seed = Math.floor(1000 + Math.random() * 89999);
  const settings = sanitizeSettings({ ...initialSettings, trafficSeed: seed }, DEFAULT_ROOM_SETTINGS);
  const traffic = createTrafficState();
  const trafficRand = createSeededRand(seed);
  seedInitialTraffic(
    traffic,
    0,
    settings.density,
    trafficRand,
    settings.mapId,
    settings.trafficSpeed,
    {
      roadSplitsEnabled: settings.roadSplitsEnabled,
      constructionZonesEnabled: settings.constructionZonesEnabled,
    },
    settings.oncomingTraffic
  );

  const modeMeta = GAME_MODES[settings.gameMode] ?? GAME_MODES.endless;
  const room: RoomState = {
    code,
    hostId,
    isPublic: options?.isPublic ?? true,
    phase: options?.phase ?? 'racing',
    globalPaused: false,
    globalPausedBy: '',
    settings,
    racers: new Map(),
    clients: new Map(),
    traffic,
    trafficRand,
    sessionRemainingSec: modeMeta.durationSec,
    countdownRemainingSec: 0,
    headstartRemainingSec:
      settings.gameMode === 'cops_robbers_pvp'
        ? PVP_COP_HEADSTART_SEC
        : settings.gameMode === 'cops_robbers'
          ? AI_COP_HEADSTART_SEC
          : 0,
    pursuitElapsedSec: 0,
    heatMeter: 0,
    heatLevel: 1,
    heatProgress: 0,
    heatCooling: false,
    heliActive: false,
    heliSpotX: 0,
    heliSpotZ: 0,
    heliSpeedKmh: 0,
    heliSweepPhase: 0,
    nextAmbushAt: 0,
    nextRoadblockZ: 550,
    nextSpikeStripZ: 420,
    spikeStrips: [],
    smokeClouds: [],
    nextHazardId: 1,
    pendingHeatBoost: 0,
    crownHolderId: '',
    crownTagCooldownSec: 0,
    crownSteals: 0,
    pvpCopId: '',
    crewScore: 0,
    crewCombo: 1.0,
    lastCrewCrashBy: '',
    krillionState: null,
    krillionShrimp: null,
    krillionNextAtSec: KRILLION_FIRST_DELAY_SEC,
    krillionRoundCounter: 0,
    createdAt: Date.now(),
  };
  rooms.set(code, room);
  reconcileRoomBotsAndRoles(room, false);
  return room;
}

function getOrCreateRoom(rawCode: string, hostId: string): RoomState {
  const code = sanitizeRoomCode(rawCode);
  const existing = rooms.get(code);
  if (existing) return existing;
  return createRoom(code, hostId, undefined, { isPublic: code !== 'SHUTO-01', phase: 'racing' });
}

function findSafeSpawnNearPack(
  room: RoomState,
  targetZ: number,
  fallbackSlot: number
): { x: number; z: number } {
  const zOffsets = [-14, -22, -30, -8, -38, -46];
  const preferredLane = (fallbackSlot - 1) % 5;

  for (const dz of zOffsets) {
    const candZ = Math.max(0, targetZ + dz);
    const [minLane, maxLane] = getSafeLaneRangeAtZ(candZ, 60, room.settings.mapId);
    const lanes: number[] = [];
    for (let l = minLane; l <= maxLane; l++) lanes.push(l);
    lanes.sort((a, b) => Math.abs(a - preferredLane) - Math.abs(b - preferredLane));

    for (const lane of lanes) {
      const candX = laneToX(lane);
      let blocked = false;
      for (const npc of room.traffic.npcs) {
        const dims = NPC_DIMENSIONS[npc.type];
        const minDz = (PLAYER_DIMENSIONS.length + dims.length) * 0.5 + 8.0;
        const minDx = (PLAYER_DIMENSIONS.width + dims.width) * 0.5 + 0.8;
        if (Math.abs(npc.z - candZ) < minDz && Math.abs(npc.x - candX) < minDx) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        for (const r of room.racers.values()) {
          if (Math.abs(r.z - candZ) < 10 && Math.abs(r.x - candX) < 2.6) {
            blocked = true;
            break;
          }
        }
      }
      if (!blocked) {
        return { x: candX, z: candZ };
      }
    }
  }

  const [safeMinLane, safeMaxLane] = getSafeLaneRangeAtZ(Math.max(0, targetZ - 16), 60, room.settings.mapId);
  const clampedLane = Math.max(safeMinLane, Math.min(safeMaxLane, preferredLane));
  return { x: laneToX(clampedLane), z: Math.max(0, targetZ - 16) };
}

function nextAvailableSlot(room: RoomState): number {
  const used = new Set<number>();
  for (const r of room.racers.values()) {
    used.add(r.slot);
  }
  for (let s = 1; s <= 8; s++) {
    if (!used.has(s)) return s;
  }
  return 8;
}

function broadcastRoom(room: RoomState, payload: unknown): void {
  const str = JSON.stringify(payload);
  for (const ws of room.clients.values()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(str);
    }
  }
}

/**
 * Reconciles AI street racer bots AND separate AI Police Interceptor units cleanly!
 * - Normal `BOT_PROFILES` (`bot_tokyo_runner`..) ALWAYS remain street AI racers (`role = 'robber'` in C&R modes, `'racer'` otherwise).
 * - Separate `cop_unit_0..N` patrol units spawn ONLY in `cops_robbers`, alternating both GLB cruiser models (`cop_gallo_99` & `cop_thunderbolt_96`).
 * - `cops_robbers_pvp`: picks 1 random human player as Player Cop + triggers 5s Robber headstart.
 */
function reconcileRoomBotsAndRoles(
  room: RoomState,
  triggerHeadstartIfNewCop: boolean = false,
  resetPvpRoles: boolean = false,
  desiredCopUnitsOverride?: number
): void {
  const humans = Array.from(room.racers.values()).filter((r) => !r.isBot);
  const mode = room.settings.gameMode;
  const minHumanZ = humans.length > 0 ? Math.min(...humans.map((h) => h.z)) : 0;
  const leadZ = humans.length > 0 ? Math.max(...humans.map((h) => h.z)) : 0;

  // 1. Reconcile Normal Street AI Racer Bots (count = room.settings.botCount, strictly separate from Police!)
  // In Solo Crown Tag (<=1 human and 0 bots selected), ensure at least 3 AI rivals so Crown Tag always has hunters!
  const minCrownBots = mode === 'crown_tag' && humans.length <= 1 ? 3 : 0;
  const desiredStreetBots = Math.max(minCrownBots, Math.min(6, room.settings.botCount));
  const existingStreetBots = Array.from(room.racers.values()).filter((r) => r.isBot && !r.isCopUnit);
  if (existingStreetBots.length > desiredStreetBots) {
    for (const b of existingStreetBots.slice(desiredStreetBots)) {
      room.racers.delete(b.id);
    }
  } else if (existingStreetBots.length < desiredStreetBots) {
    for (let idx = 0; idx < BOT_PROFILES.length; idx++) {
      const profile = BOT_PROFILES[idx];
      if (Array.from(room.racers.values()).filter((r) => r.isBot && !r.isCopUnit).length >= desiredStreetBots) break;
      if (room.racers.has(profile.id)) continue;
      const diff = room.settings.botDifficulties[idx] ?? 'street';
      room.racers.set(profile.id, {
        id: profile.id,
        slot: 9 + idx,
        name: profile.name,
        carModel: profile.carModel,
        customization: createDefaultCustomization(profile.carModel),
        customVer: 1,
        customUpdatedAt: Date.now(),
        role: mode === 'cops_robbers' || mode === 'cops_robbers_pvp' ? 'robber' : 'racer',
        tagColor: profile.tagColor,
        isBot: true,
        isCopUnit: false,
        isHost: false,
        inLobby: false,
        botDifficulty: diff,
        x: laneToX(profile.baseLane),
        z: leadZ + profile.baseOffsetZ,
        speedKmh: 192 + Math.random() * 20,
        yaw: 0,
        isBraking: false,
        isBoosting: false,
        hazardsOn: false,
        highBeamsOn: false,
        sirenOn: false,
        passiveMode: false,
        score: profile.baseScore,
        combo: 1.5,
        busts: 0,
        evasions: 0,
        hp: 100,
        bustedOut: false,
        bustProgress: 0,
        pursuedByName: '',
        lastUpdated: Date.now(),
        targetLane: profile.baseLane,
        laneTimer: 2.0 + Math.random() * 2.5,
        targetOffsetZ: profile.baseOffsetZ,
        minOffsetZ: profile.minOffsetZ,
        maxOffsetZ: profile.maxOffsetZ,
        ramStunTimer: 0,
      });
    }
  }

  // 2. Reconcile Separate AI Police Patrol Units (`cop_unit_0..N`, ONLY active in `cops_robbers`)
  const isEscalatingHeat = (room.settings.aiCopHeatMode ?? 'escalating') === 'escalating';
  const baseCopSetting = isEscalatingHeat
    ? room.heatLevel === 5 && ((room.settings.aiCopDifficulty ?? 'street') === 'pro' || (room.settings.aiCopDifficulty ?? 'street') === 'hard')
      ? 6
      : room.heatLevel
    : Math.max(1, Math.min(6, room.settings.aiCopCount ?? 2));
  const desiredCopUnits =
    mode === 'cops_robbers'
      ? Math.max(1, Math.min(6, desiredCopUnitsOverride ?? baseCopSetting))
      : 0;
  const existingCopUnits = Array.from(room.racers.values()).filter((r) => r.isBot && r.isCopUnit);

  if (existingCopUnits.length > desiredCopUnits) {
    for (const c of existingCopUnits.slice(desiredCopUnits)) {
      room.racers.delete(c.id);
    }
  } else if (existingCopUnits.length < desiredCopUnits) {
    for (let idx = 0; idx < desiredCopUnits; idx++) {
      const copId = `cop_unit_${idx}`;
      if (room.racers.has(copId)) continue;
      const [rearLane, rearOffset] = REAR_COP_FORMATION[idx % REAR_COP_FORMATION.length];
      const copModel = COP_BOT_MODELS[idx % COP_BOT_MODELS.length];
      room.racers.set(copId, {
        id: copId,
        slot: 15 + idx,
        name: `KEISHICHO_0${idx + 1}`,
        carModel: copModel,
        customization: createDefaultCustomization(copModel),
        customVer: 1,
        customUpdatedAt: Date.now(),
        role: 'cop',
        tagColor: '#38bdf8',
        isBot: true,
        isCopUnit: true,
        isAmbushUnit: false,
        isHost: false,
        inLobby: false,
        botDifficulty: 'pro',
        x: laneToX(rearLane),
        z: minHumanZ + rearOffset,
        speedKmh: 204,
        yaw: 0,
        isBraking: false,
        isBoosting: false,
        hazardsOn: false,
        highBeamsOn: true,
        sirenOn: true,
        passiveMode: false,
        score: 0,
        combo: 1.0,
        busts: 0,
        evasions: 0,
        hp: 100,
        bustedOut: false,
        bustProgress: 0,
        pursuedByName: '',
        lastUpdated: Date.now(),
        targetLane: rearLane,
        laneTimer: 0.4,
        targetOffsetZ: rearOffset,
        ramStunTimer: 0,
      });
    }
  }

  // Sync per-bot difficulties for normal street AI bots
  let streetIdx = 0;
  for (const r of room.racers.values()) {
    if (r.isBot && !r.isCopUnit) {
      r.botDifficulty = room.settings.botDifficulties[streetIdx] ?? 'street';
      streetIdx++;
    }
  }

  // 3. Assign mode-specific roles!
  if (mode === 'cops_robbers') {
    room.pvpCopId = '';
    if (resetPvpRoles) {
      room.headstartRemainingSec = AI_COP_HEADSTART_SEC;
    }
    let copUnitNum = 1;
    for (const r of room.racers.values()) {
      if (r.isBot && r.isCopUnit) {
        const copIdx = copUnitNum - 1;
        const copModel = COP_BOT_MODELS[copIdx % COP_BOT_MODELS.length];
        r.role = 'cop';
        r.sirenOn = true;
        r.highBeamsOn = true;
        r.name = `KEISHICHO_0${copUnitNum++}`;
        r.tagColor = '#38bdf8';
        if (r.carModel !== copModel) {
          r.carModel = copModel;
          r.customization = createDefaultCustomization(copModel);
          r.customVer += 1;
          r.customUpdatedAt = Date.now();
        }
        if (resetPvpRoles) {
          const [rearLane, rearOffset] = REAR_COP_FORMATION[copIdx % REAR_COP_FORMATION.length];
          r.isAmbushUnit = false;
          r.x = laneToX(rearLane);
          r.targetLane = rearLane;
          r.z = minHumanZ + rearOffset;
          r.targetOffsetZ = rearOffset;
          r.hp = 100;
          r.bustedOut = false;
        }
      } else {
        const roleChanged = r.role !== 'robber';
        r.role = 'robber';
        r.sirenOn = false;
        if (r.isBot && roleChanged) {
          const prof = BOT_PROFILES.find((p) => p.id === r.id);
          if (prof) {
            r.name = prof.name;
            r.tagColor = prof.tagColor;
            if (r.carModel !== prof.carModel) {
              r.carModel = prof.carModel;
              r.customization = createDefaultCustomization(prof.carModel);
              r.customVer += 1;
              r.customUpdatedAt = Date.now();
            }
          }
        }
        if (roleChanged || resetPvpRoles) {
          r.hp = 100;
          r.bustedOut = false;
          r.bustProgress = 0;
          r.pursuedByName = '';
        }
      }
    }
  } else if (mode === 'cops_robbers_pvp') {
    const currentCopStillHuman = humans.some((h) => h.id === room.pvpCopId);
    let pickedNewCop = false;
    if (!currentCopStillHuman && humans.length > 0) {
      const picked = humans[Math.floor(Math.random() * humans.length)];
      room.pvpCopId = picked.id;
      room.headstartRemainingSec = PVP_COP_HEADSTART_SEC;
      pickedNewCop = true;
      if (triggerHeadstartIfNewCop) {
        broadcastRoom(room, {
          type: 'room:event',
          kind: 'info',
          message: `INTERCEPTOR SELECTED: ${picked.name}! ROBBERS GET ${PVP_COP_HEADSTART_SEC}s HEADSTART!`,
        });
      }
    } else if (humans.length === 0) {
      room.pvpCopId = '';
      room.headstartRemainingSec = 0;
    }

    let bIndex = 0;
    for (const r of room.racers.values()) {
      const shouldInitRole = resetPvpRoles || r.role === 'racer' || (!r.isBot && r.id === room.pvpCopId && r.role !== 'cop');
      if (shouldInitRole) {
        if (!r.isBot && r.id === room.pvpCopId) {
          r.role = 'cop';
          r.sirenOn = true;
        } else {
          r.role = 'robber';
          r.sirenOn = false;
        }
        r.hp = 100;
        r.bustedOut = false;
        r.bustProgress = 0;
        r.pursuedByName = '';
      }
      if (r.isBot) {
        if (r.role !== 'robber') {
          r.role = 'robber';
          r.sirenOn = false;
        }
        const prof = BOT_PROFILES[bIndex % BOT_PROFILES.length];
        r.name = prof.name;
        r.tagColor = prof.tagColor;
        if (r.carModel !== prof.carModel) {
          r.carModel = prof.carModel;
          r.customization = createDefaultCustomization(prof.carModel);
          r.customVer += 1;
          r.customUpdatedAt = Date.now();
        }
        bIndex++;
      }
    }
  } else {
    room.pvpCopId = '';
    room.headstartRemainingSec = 0;
    let bIndex = 0;
    for (const r of room.racers.values()) {
      r.role = 'racer';
      r.sirenOn = false;
      r.hp = 100;
      r.bustedOut = false;
      r.bustProgress = 0;
      r.pursuedByName = '';
      if (r.isBot) {
        const prof = BOT_PROFILES[bIndex % BOT_PROFILES.length];
        r.name = prof.name;
        r.tagColor = prof.tagColor;
        if (r.carModel !== prof.carModel) {
          r.carModel = prof.carModel;
          r.customization = createDefaultCustomization(prof.carModel);
          r.customVer += 1;
          r.customUpdatedAt = Date.now();
        }
        bIndex++;
      }
    }
  }
}

function serializeTrafficPackets(traffic: TrafficManagerState): SyncedNpcTuple[] {
  return serializeTrafficPacketsList(traffic.npcs);
}

function serializeTrafficPacketsForZ(traffic: TrafficManagerState, viewerZ: number): SyncedNpcTuple[] {
  const minZ = viewerZ - 210;
  const maxZ = viewerZ + 960;
  return serializeTrafficPacketsList(traffic.npcs.filter((n) => n.z >= minZ && n.z <= maxZ));
}

function serializeTrafficPacketsList(npcs: TrafficManagerState['npcs']): SyncedNpcTuple[] {
  return npcs.map((n) =>
    packNpcTuple({
      id: n.id,
      type: n.type,
      specSeed: n.spec.seed,
      lane: n.lane,
      targetLane: n.targetLane,
      x: n.x,
      z: n.z,
      speedKmh: n.speedKmh,
      isBraking: n.isBraking,
      signalDir: n.signalDir,
      yaw: n.yaw,
      driverKind: n.driverKind,
      isOncoming: Boolean(n.isOncoming),
      crashVx: n.crashVx,
      crashYawVel: n.crashYawVel,
      crashSpinTimer: n.crashSpinTimer,
      crashHazardTimer: n.crashHazardTimer,
      tunnelJackknife: Boolean(n.tunnelJackknife),
      isRoadblock: Boolean(n.isRoadblock),
    })
  );
}

function serializeRacer(r: RacerRecord, room: RoomState, now: number, forceCustom: boolean = false) {
  const includeCustom = forceCustom || now - r.customUpdatedAt < 900;
  return {
    id: r.id,
    slot: r.slot,
    name: r.name,
    carModel: r.carModel,
    ...(includeCustom ? { customization: r.customization } : {}),
    customVer: r.customVer,
    role: r.role,
    tagColor: r.tagColor,
    isBot: r.isBot,
    isCopUnit: Boolean(r.isCopUnit),
    isHost: r.id === room.hostId,
    inLobby: r.inLobby,
    bustedOut: Boolean(r.bustedOut),
    empActive: (r.empActiveUntil ?? 0) > now,
    pitRamActive: (r.pitRamUntil ?? 0) > now,
    jammerActive: (r.jammerUntil ?? 0) > now,
    smokeActive: (r.smokeUntil ?? 0) > now,
    hasCrown: room.settings.gameMode === 'crown_tag' && room.crownHolderId === r.id,
    botDifficulty: r.botDifficulty,
    x: Math.round(r.x * 100) / 100,
    z: Math.round(r.z * 100) / 100,
    speedKmh: Math.round(r.speedKmh),
    yaw: Math.round(r.yaw * 1000) / 1000,
    isBraking: r.isBraking,
    isBoosting: r.isBoosting,
    hazardsOn: r.hazardsOn,
    sirenOn: r.sirenOn,
    passiveMode: r.passiveMode,
    score: Math.floor(r.score),
    combo: Math.round(r.combo * 10) / 10,
    busts: r.busts,
    evasions: r.evasions,
    crownHoldSec: Math.round((r.crownHoldSec ?? 0) * 10) / 10,
    hp: Math.round(r.hp),
    bustProgress: Math.round(r.bustProgress),
    pursuedByName: r.pursuedByName,
    lastUpdated: r.lastUpdated,
  };
}

// 20 Hz server simulation: shared multi-cluster traffic, difficulty-scaled bots, C&R AI & PvP, Crew Mode!
const TICK_MS = 50;
setInterval(() => {
  const now = Date.now();
  const dt = TICK_MS / 1000;

  for (const [code, room] of rooms.entries()) {
    if (room.clients.size === 0 && now - room.createdAt > 120_000) {
      rooms.delete(code);
      continue;
    }

    const humans = Array.from(room.racers.values()).filter((r) => !r.isBot);
    const activeHumans = humans.filter((h) => !h.inLobby);
    const driveHumans = activeHumans.length > 0 ? activeHumans : humans;
    const hasHumans = driveHumans.length > 0;
    const humanZs = driveHumans.map((h) => h.z);
    const minHumanZ = hasHumans ? Math.min(...humanZs) : 0;
    const maxHumanZ = hasHumans ? Math.max(...humanZs) : 0;
    const anchorZ = hasHumans ? humanZs.reduce((acc, z) => acc + z, 0) / driveHumans.length : 0;
    const anchorSpeed = hasHumans
      ? driveHumans.reduce((acc, h) => acc + h.speedKmh, 0) / driveHumans.length
      : 198;

    const isCopsMode =
      room.settings.gameMode === 'cops_robbers' || room.settings.gameMode === 'cops_robbers_pvp';

    // If Host has frozen the game for everyone, keep broadcasting state without advancing simulation!
    if (room.globalPaused) {
      if (room.clients.size > 0) {
        const copRecord = room.pvpCopId ? room.racers.get(room.pvpCopId) : undefined;
        broadcastRoom(room, {
          type: 'room:state',
          roomCode: room.code,
          hostId: room.hostId,
          roomPhase: room.phase,
          globalPaused: true,
          globalPausedBy: room.globalPausedBy,
          settings: room.settings,
          sessionRemainingSec: Math.round(room.sessionRemainingSec),
          countdownRemainingSec: Math.round(room.countdownRemainingSec * 10) / 10,
          headstartRemainingSec: Math.ceil(room.headstartRemainingSec),
          heatLevel: room.heatLevel,
          heatProgress: Math.round(room.heatProgress * 100) / 100,
          heatCooling: room.heatCooling,
          heliActive: room.heliActive,
          heliSpotX: Math.round(room.heliSpotX * 100) / 100,
          heliSpotZ: Math.round(room.heliSpotZ * 100) / 100,
          copPlayerName: copRecord?.name ?? '',
          crewState: {
            crewScore: room.crewScore,
            crewCombo: room.crewCombo,
            activeMembers: humans.length,
            lastCrashBy: room.lastCrewCrashBy,
          },
          spikeStrips: room.spikeStrips,
          smokeClouds: room.smokeClouds,
          crownTag:
            room.settings.gameMode === 'crown_tag'
              ? ({
                  holderId: room.crownHolderId,
                  holderName: room.racers.get(room.crownHolderId)?.name ?? '',
                  tagCooldownSec: Math.round(room.crownTagCooldownSec * 10) / 10,
                  steals: room.crownSteals,
                } satisfies CrownTagState)
              : undefined,
          serverTime: now,
          traffic: room.phase === 'racing' ? serializeTrafficPackets(room.traffic) : [],
          racers: Array.from(room.racers.values()).map((r) => serializeRacer(r, room, now, false)),
        });
      }
      continue;
    }

    // 0. Starting-line 3-2-1-GO countdown (only while racing!)
    if (room.phase === 'racing' && room.countdownRemainingSec > 0 && hasHumans) {
      room.countdownRemainingSec = Math.max(0, room.countdownRemainingSec - dt);
    }
    const isStartHold = room.phase === 'racing' && room.countdownRemainingSec > 0;

    // 0A. Periodic Krillion Puffer Party Trivia Rounds (when krillionEnabled modifier is ON)
    if (room.phase === 'racing' && !isStartHold && room.settings.krillionEnabled && hasHumans) {
      if (room.krillionState?.active) {
        room.krillionState.remainingSec = Math.max(0, room.krillionState.remainingSec - dt);
        room.krillionState.turnRemainingSec = Math.max(0, room.krillionState.turnRemainingSec - dt);
        room.krillionState.questionRemainingSec = Math.max(
          0,
          (room.krillionState.questionRemainingSec ?? KRILLION_QUESTION_DURATION_SEC) - dt
        );
        const startHearts = Math.max(
          1,
          Math.min(5, Math.round(room.settings.krillionHearts ?? KRILLION_ROUND_HEARTS))
        );
        // Ensure any newly joined human appears in round scores
        for (const h of humans) {
          if (!room.krillionState.scores.some((s) => s.id === h.id)) {
            room.krillionState.scores.push({
              id: h.id,
              name: h.name,
              score: 0,
              heartsLeft: startHearts,
              answerCount: 0,
            });
          }
        }
        // 8s Turn-by-turn fuse expiration: puffer pops on active player (-1 heart), advance turn
        if (room.krillionState.turnRemainingSec <= 0 && room.krillionState.remainingSec > 0) {
          const turnPlayer = room.krillionState.scores.find(
            (s) => s.id === room.krillionState!.turnPlayerId
          );
          if (turnPlayer) {
            turnPlayer.heartsLeft = Math.max(0, turnPlayer.heartsLeft - 1);
            turnPlayer.liveTyping = undefined;
            const turnSock = room.clients.get(turnPlayer.id);
            if (turnSock && turnSock.readyState === WebSocket.OPEN) {
              turnSock.send(
                JSON.stringify({
                  type: 'krillion:feedback',
                  ok: false,
                  message: 'TIME OUT! PUFFER POPPED (-1 ♥)',
                })
              );
            }
          }
          const hasNext = advanceKrillionTurn(room.krillionState);
          if (!hasNext) {
            room.krillionState.remainingSec = 0;
          }
        }
        if (room.krillionState.remainingSec <= 0) {
          for (const sc of room.krillionState.scores) {
            if (sc.score > 0 && sc.heartsLeft >= startHearts) {
              sc.score += KRILLION_NO_POP_BONUS;
            }
          }
          const summary = evaluateKrillionOutcomes(room.krillionState.scores, humans.length > 1);
          room.krillionState.active = false;
          room.krillionState.lastResultSummary = {
            roundNumber: room.krillionState.roundNumber,
            ...summary,
          };
          room.krillionNextAtSec = KRILLION_COOLDOWN_SEC;
          for (const [cid, sock] of room.clients.entries()) {
            if (sock.readyState === WebSocket.OPEN) {
              sock.send(
                JSON.stringify({
                  type: 'krillion:outcome',
                  roundNumber: room.krillionState.roundNumber,
                  outcome: summary.outcomesById[cid] ?? 'none',
                  winnerName: summary.winnerName,
                  winnerScore: summary.winnerScore,
                })
              );
            }
          }
        }
      } else {
        const triggerMode = room.settings.krillionTriggerMode ?? 'timer';
        const startNewKrillionRound = () => {
          room.krillionRoundCounter += 1;
          const q = pickKrillionQuestion(room.krillionRoundCounter, Math.random);
          const turnSec = Math.max(
            5,
            Math.min(20, Math.round(room.settings.krillionTurnSec ?? KRILLION_TURN_DURATION_SEC))
          );
          const roundSec = Math.max(
            30,
            Math.min(
              300,
              Math.round(room.settings.krillionRoundSec ?? computeKrillionRoundDurationSec(turnSec))
            )
          );
          const qSec = computeKrillionQuestionDurationSec(turnSec);
          const startHearts = Math.max(
            1,
            Math.min(5, Math.round(room.settings.krillionHearts ?? KRILLION_ROUND_HEARTS))
          );
          const initialScores: KrillionPlayerScore[] = humans.map((h) => ({
            id: h.id,
            name: h.name,
            score: 0,
            heartsLeft: startHearts,
            answerCount: 0,
          }));
          room.krillionShrimp = null;
          room.krillionState = {
            active: true,
            roundNumber: room.krillionRoundCounter,
            questionNumber: 1,
            questionId: q.id,
            prompt: q.prompt,
            source: q.source,
            questionRemainingSec: qSec,
            questionTotalSec: qSec,
            usedQuestionIds: [q.id],
            remainingSec: roundSec,
            totalSec: roundSec,
            turnPlayerId: initialScores[0]?.id ?? '',
            turnRemainingSec: turnSec,
            turnTotalSec: turnSec,
            turnIndex: 0,
            maxHearts: startHearts,
            usedAnswers: [],
            scores: initialScores,
            lastResultSummary: room.krillionState?.lastResultSummary,
          };
        };

        if (triggerMode === 'shrimp') {
          if (!room.krillionShrimp?.active) {
            room.krillionNextAtSec -= dt;
            if (room.krillionNextAtSec <= 0) {
              const leadZ = humans.reduce((mx, h) => Math.max(mx, h.z), 0);
              const spawnZ = Math.round(leadZ + 210);
              const [minLane, maxLane] = getSafeLaneRangeAtZ(spawnZ, 60, room.settings.mapId, {
                roadSplitsEnabled: room.settings.roadSplitsEnabled,
                constructionZonesEnabled: room.settings.constructionZonesEnabled,
              });
              const lane =
                minLane + Math.floor(Math.random() * Math.max(1, maxLane - minLane + 1));
              room.krillionShrimp = {
                active: true,
                x: laneToX(lane),
                z: spawnZ,
              };
            }
          } else {
            const shrimp = room.krillionShrimp;
            const hitHuman = humans.some(
              (h) =>
                !h.inLobby &&
                !h.passiveMode &&
                Math.abs(h.z - shrimp.z) <= 4.5 &&
                Math.abs(h.x - shrimp.x) <= 2.4
            );
            if (hitHuman) {
              startNewKrillionRound();
            } else {
              const minZ = humans.reduce((mn, h) => Math.min(mn, h.z), Infinity);
              if (Number.isFinite(minZ) && minZ > shrimp.z + 65) {
                const leadZ = humans.reduce((mx, h) => Math.max(mx, h.z), 0);
                const spawnZ = Math.round(leadZ + 210);
                const [minLane, maxLane] = getSafeLaneRangeAtZ(spawnZ, 60, room.settings.mapId, {
                  roadSplitsEnabled: room.settings.roadSplitsEnabled,
                  constructionZonesEnabled: room.settings.constructionZonesEnabled,
                });
                const lane =
                  minLane + Math.floor(Math.random() * Math.max(1, maxLane - minLane + 1));
                room.krillionShrimp = {
                  active: true,
                  x: laneToX(lane),
                  z: spawnZ,
                };
              }
            }
          }
        } else {
          room.krillionShrimp = null;
          room.krillionNextAtSec -= dt;
          if (room.krillionNextAtSec <= 0) {
            startNewKrillionRound();
          }
        }
      }
    } else if (!room.settings.krillionEnabled && (room.krillionState || room.krillionShrimp)) {
      room.krillionState = null;
      room.krillionShrimp = null;
    }

    // 0B. Dynamic Wanted Heat (1★ <-> 5★ up & down) + World-Z Helicopter + Shoulder Ambush Cops!
    const copDiffId: AiCopDifficulty = room.settings.aiCopDifficulty ?? 'street';
    const copDiffProfile = AI_COP_DIFFICULTY_PROFILES[copDiffId] ?? AI_COP_DIFFICULTY_PROFILES.street;
    let heatProfile = stepDynamicHeatState({
      heatMeter: room.heatMeter,
      mode: room.settings.aiCopHeatMode ?? 'escalating',
      baseCopCount: room.settings.aiCopCount ?? 2,
      dt: 0,
      closestCopDist: 999,
      inHeliBeam: false,
      robberSpeedKmh: 180,
      recentlyRammed: false,
      difficulty: copDiffId,
    });

    if (
      room.phase === 'racing' &&
      room.settings.gameMode === 'cops_robbers' &&
      !isStartHold &&
      room.headstartRemainingSec <= 0 &&
      hasHumans
    ) {
      room.pursuitElapsedSec += dt;
      const humanRobbers = driveHumans.filter((h) => h.role === 'robber' && !h.bustedOut && !h.passiveMode);
      const leadRobber = humanRobbers.length > 0
        ? humanRobbers.reduce((best, h) => (h.z > best.z ? h : best), humanRobbers[0])
        : driveHumans[0];
      const activeCopsList = Array.from(room.racers.values()).filter((r) => r.role === 'cop' && !r.inLobby);
      let closestGlobalCopDist = Infinity;
      for (const rb of humanRobbers) {
        for (const cp of activeCopsList) {
          const d = Math.hypot((cp.x - rb.x) * 1.25, cp.z - rb.z);
          if (d < closestGlobalCopDist) closestGlobalCopDist = d;
        }
      }
      const prevInBeam =
        room.heliActive &&
        Boolean(leadRobber) &&
        Math.abs(leadRobber.x - room.heliSpotX) < 3.4 &&
        Math.abs(leadRobber.z - room.heliSpotZ) < 7.2;
      let recentlyRammed = false;
      for (const rb of humanRobbers) {
        if ((rb.lastCopHitAt ?? 0) > (rb.lastHeatRamAt ?? 0)) {
          rb.lastHeatRamAt = rb.lastCopHitAt;
          recentlyRammed = true;
        }
      }

      const leadRobberJammed = Boolean(leadRobber && now < (leadRobber.jammerUntil ?? 0));
      const instantHeatBoost = room.pendingHeatBoost;
      room.pendingHeatBoost = 0;

      heatProfile = stepDynamicHeatState({
        heatMeter: room.heatMeter,
        mode: room.settings.aiCopHeatMode ?? 'escalating',
        baseCopCount: room.settings.aiCopCount ?? 2,
        dt,
        closestCopDist: closestGlobalCopDist,
        inHeliBeam: prevInBeam,
        robberSpeedKmh: leadRobber?.speedKmh ?? anchorSpeed,
        recentlyRammed,
        difficulty: copDiffId,
        jammed: leadRobberJammed,
        instantHeatBoost,
      });

      room.heatMeter = heatProfile.heatMeter;
      room.heatProgress = heatProfile.progress;
      room.heatCooling = heatProfile.isCooling;

      if (heatProfile.heatLevel !== room.heatLevel) {
        const wentUp = heatProfile.heatLevel > room.heatLevel;
        room.heatLevel = heatProfile.heatLevel;
        if ((room.settings.aiCopHeatMode ?? 'escalating') === 'escalating') {
          broadcastRoom(room, {
            type: 'room:event',
            kind: 'info',
            message: wentUp
              ? `${heatProfile.label} ENGAGED!`
              : `HEAT COOLED TO ${heatProfile.heatLevel}★!`,
          });
        }
        reconcileRoomBotsAndRoles(room, false, false, heatProfile.targetCopCount);
      }

      if (heatProfile.hasHeli && leadRobber) {
        const leadBounds = getRoadBoundsAtZ(leadRobber.z, room.settings.mapId);
        const heliState = stepHelicopterPursuit({
          active: true,
          heliX: room.heliSpotX,
          heliZ: room.heliSpotZ,
          heliSpeedKmh: room.heliSpeedKmh,
          sweepPhase: room.heliSweepPhase,
          targetX: leadRobber.x,
          targetZ: leadRobber.z,
          targetSpeedKmh: leadRobber.speedKmh,
          dt,
          difficulty: copDiffId,
          leftEdgeX: leadBounds.leftEdgeX,
          rightEdgeX: leadBounds.rightEdgeX,
          jammed: leadRobberJammed,
        });
        room.heliActive = heliState.active;
        room.heliSpotX = heliState.heliX;
        room.heliSpotZ = heliState.heliZ;
        room.heliSpeedKmh = heliState.heliSpeedKmh;
        room.heliSweepPhase = heliState.sweepPhase;
      } else {
        room.heliActive = false;
        room.heliSpotX = leadRobber?.x ?? 0;
        room.heliSpotZ = leadRobber?.z ?? 0;
        room.heliSpeedKmh = 0;
      }

      // Shoulder-camping Ambush Police Patrols ahead of the robber pack (Heat 2★+ or Pro/Hard difficulty)
      if (heatProfile.hasAmbush && leadRobber && now >= room.nextAmbushAt) {
        const aiCopsNow = Array.from(room.racers.values()).filter((r) => r.isBot && r.isCopUnit);
        const existingAmbushCount = aiCopsNow.filter((c) => c.isAmbushUnit).length;
        const maxAmbush = heatProfile.heatLevel >= 4 ? 2 : 1;
        const nonAmbushCops = aiCopsNow.filter((c) => !c.isAmbushUnit);
        if (existingAmbushCount < maxAmbush && nonAmbushCops.length >= 1 && aiCopsNow.length >= 2) {
          // Pick furthest trailing non-ambush unit to stage an ambush 255m ahead on the right shoulder!
          const candidate = nonAmbushCops.reduce(
            (furthest, c) => (c.z < furthest.z ? c : furthest),
            nonAmbushCops[0]
          );
          const ambushZ = leadRobber.z + 255;
          const ambushBounds = getRoadBoundsAtZ(ambushZ, room.settings.mapId);
          candidate.isAmbushUnit = true;
          candidate.z = ambushZ;
          candidate.x = ambushBounds.rightEdgeX - 1.3;
          candidate.speedKmh = 0;
          candidate.yaw = -0.18;
          candidate.sirenOn = true;
          room.nextAmbushAt = now + 13_000;
          broadcastRoom(room, {
            type: 'room:event',
            kind: 'info',
            message: `${candidate.name} STAGING SHOULDER AMBUSH AHEAD!`,
          });
        } else {
          room.nextAmbushAt = now + 8_000;
        }
      }

      // 3★+ Rolling Police Roadblocks ahead of the fugitive pack!
      if (heatProfile.hasRoadblocks && maxHumanZ + 220 >= room.nextRoadblockZ) {
        const spawnZ = Math.max(room.nextRoadblockZ, maxHumanZ + 210);
        const rbNpcs = buildRoadblockNpcs({
          spawnZ,
          mapId: room.settings.mapId,
          nextId: () => room.traffic.nextId++,
          seed: Math.floor(spawnZ),
        });
        for (const n of rbNpcs) {
          room.traffic.npcs.push(n);
        }
        room.nextRoadblockZ = spawnZ + 340;
        broadcastRoom(room, {
          type: 'room:event',
          kind: 'info',
          message: 'POLICE ROADBLOCK SPOTTED AHEAD — FIND THE GAP!',
        });
      }

      // 4★–5★ Single-lane dodgeable Police Spike Strips ahead of the fugitive pack!
      if (heatProfile.heatLevel >= 4 && leadRobber && maxHumanZ + 195 >= room.nextSpikeStripZ) {
        const spawnZ = Math.max(room.nextSpikeStripZ, maxHumanZ + 185);
        const strip = buildSpikeStripHazard({
          spawnZ,
          mapId: room.settings.mapId,
          nextId: () => room.nextHazardId++,
          seed: Math.floor(spawnZ),
        });
        if (strip) {
          room.spikeStrips.push(strip);
          broadcastRoom(room, {
            type: 'room:event',
            kind: 'info',
            message: 'WARNING: POLICE SPIKE STRIP DEPLOYED AHEAD!',
          });
        }
        room.nextSpikeStripZ = spawnZ + (heatProfile.heatLevel >= 5 ? 205 : 265);
      }
      // Prune passed spike strips
      if (room.spikeStrips.length > 0) {
        room.spikeStrips = room.spikeStrips.filter((s) => s.z >= minHumanZ - 60);
      }
    } else {
      room.heliActive = false;
      room.heliSpotX = 0;
      room.heliSpotZ = 0;
      room.heliSpeedKmh = 0;
      room.heatCooling = false;
      room.pendingHeatBoost = 0;
      if (room.spikeStrips.length > 0) room.spikeStrips = [];
    }

    // 0C. Robber Smoke Screen emission & cloud TTL decay (both AI C&R & PvP C&R)
    if (room.phase === 'racing' && isCopsMode && !isStartHold) {
      for (const r of room.racers.values()) {
        if (r.role === 'robber' && !r.inLobby && !r.bustedOut && now < (r.smokeUntil ?? 0)) {
          if (now - (r.lastSmokeEmitAt ?? 0) >= 130) {
            r.lastSmokeEmitAt = now;
            room.smokeClouds.push({
              id: room.nextHazardId++,
              ownerId: r.id,
              x: Math.round(r.x * 100) / 100,
              z: Math.round((r.z - 3.6) * 100) / 100,
              ttl: ROBBER_SMOKE_CLOUD_TTL_SEC,
            });
          }
        }
      }
      if (room.smokeClouds.length > 0) {
        for (const c of room.smokeClouds) {
          c.ttl -= dt;
        }
        room.smokeClouds = room.smokeClouds.filter((c) => c.ttl > 0 && c.z >= minHumanZ - 95);
        if (room.smokeClouds.length > 40) {
          room.smokeClouds = room.smokeClouds.slice(-40);
        }
      }
    } else if (room.smokeClouds.length > 0) {
      room.smokeClouds = [];
    }

    // Helper to reset & rotate a fresh PvP Cops & Robbers round
    const startNextPvpRound = (winner: 'cops' | 'robbers', headline: string) => {
      room.sessionRemainingSec = GAME_MODES.cops_robbers_pvp.durationSec;
      const nextCop = humans.length > 0 ? humans[Math.floor(Math.random() * humans.length)] : null;
      room.pvpCopId = nextCop ? nextCop.id : '';
      room.headstartRemainingSec = PVP_COP_HEADSTART_SEC;
      reconcileRoomBotsAndRoles(room, false, true);
      const packZ = anchorZ;
      let rIdx = 0;
      for (const r of room.racers.values()) {
        r.hp = 100;
        r.bustedOut = false;
        r.bustProgress = 0;
        r.pursuedByName = '';
        if (r.role === 'cop') {
          r.z = packZ - 14;
          r.x = laneToX(2);
          r.speedKmh = 0;
          if (!r.isBot) {
            const cWs = room.clients.get(r.id);
            if (cWs && cWs.readyState === WebSocket.OPEN) {
              cWs.send(
                JSON.stringify({
                  type: 'player:teleported',
                  x: r.x,
                  z: r.z,
                  speedKmh: 0,
                })
              );
            }
          }
        } else {
          r.z = packZ + (r.isBot ? 18 + rIdx * 12 : rIdx * 6);
          rIdx++;
        }
      }
      broadcastRoom(room, {
        type: 'room:event',
        kind: 'pvp_round_over',
        winner,
        copId: nextCop?.id ?? '',
        copName: nextCop?.name ?? '',
        message: `${headline}${nextCop ? ` NEXT COP: ${nextCop.name} (${PVP_COP_HEADSTART_SEC}s HEADSTART)` : ''}`,
      });
    };

    // 1. Timed mode countdown + PvP Cop 5s Headstart countdown (paused during 3-2-1-GO hold!)
    const modeDuration = GAME_MODES[room.settings.gameMode]?.durationSec ?? 0;
    if (!isStartHold && room.phase === 'racing' && modeDuration > 0 && hasHumans) {
      if (room.sessionRemainingSec > 0) {
        room.sessionRemainingSec = Math.max(0, room.sessionRemainingSec - dt);
      } else {
        room.sessionRemainingSec = modeDuration;
        if (room.settings.gameMode === 'cops_robbers_pvp' && humans.length > 0) {
          for (const rb of room.racers.values()) {
            if (rb.role === 'robber' && !rb.bustedOut) {
              rb.score += 2000;
              rb.evasions += 1;
            }
          }
          startNextPvpRound('robbers', 'TIME UP — ROBBERS ESCAPED!');
        }
      }
    }

    if (!isStartHold && room.phase === 'racing' && room.headstartRemainingSec > 0 && hasHumans) {
      const prevSec = Math.ceil(room.headstartRemainingSec);
      room.headstartRemainingSec = Math.max(0, room.headstartRemainingSec - dt);
      if (prevSec > 0 && room.headstartRemainingSec <= 0) {
        broadcastRoom(room, {
          type: 'room:event',
          kind: 'info',
          message: 'INTERCEPTOR LAUNCHED — PURSUIT IS LIVE!',
        });
      }
    }

    // 2. Authoritative multi-cluster shared highway traffic (EVERY human player gets full synced traffic!)
    if (room.clients.size > 0 && room.phase === 'racing') {
      const highBeamSources = humans
        .filter((h) => h.highBeamsOn && !h.inLobby)
        .map((h) => ({ x: h.x, z: h.z }));
      const sirenSources = Array.from(room.racers.values())
        .filter((r) => r.role === 'cop' && r.sirenOn && !r.inLobby && !r.passiveMode)
        .map((r) => ({ x: r.x, z: r.z }));
      const playerObstacles = Array.from(room.racers.values())
        .filter((r) => !r.inLobby && !r.passiveMode)
        .map((r) => {
          r.stoppedSec = r.speedKmh < 16 ? (r.stoppedSec ?? 0) + dt : 0;
          return {
            x: r.x,
            z: r.z,
            speedKmh: r.speedKmh,
            width: PLAYER_DIMENSIONS.width,
            length: PLAYER_DIMENSIONS.length,
            stoppedSec: r.stoppedSec,
          };
        });

      stepTrafficAI(
        room.traffic,
        anchorZ,
        room.settings.density,
        dt,
        room.trafficRand,
        anchorSpeed,
        0,
        highBeamSources.length > 0,
        {
          mapId: room.settings.mapId,
          trafficPreset: room.settings.trafficPreset,
          trafficSpeed: room.settings.trafficSpeed,
          oncomingTraffic: room.settings.oncomingTraffic,
          roadSplitsEnabled: room.settings.roadSplitsEnabled,
          constructionZonesEnabled: room.settings.constructionZonesEnabled,
          highBeamSources,
          sirenSources,
          playerObstacles,
          anchorMinZ: minHumanZ,
          anchorMaxZ: maxHumanZ,
          anchorZs: humanZs,
        }
      );
    }

    // 3. Step server-controlled rival bots & AI Police Interceptors!
    if (room.phase === 'racing') {
    const activeAiCops = Array.from(room.racers.values()).filter((r) => r.isBot && r.role === 'cop');
    let copUnitIndex = 0;

    for (const racer of room.racers.values()) {
      if (!racer.isBot) continue;
      if (isStartHold) {
        racer.speedKmh = 0;
        racer.isBraking = true;
        racer.isBoosting = false;
        racer.lastUpdated = now;
        continue;
      }

      const diff = BOT_DIFFICULTY_PROFILES[racer.botDifficulty ?? 'street'];
      racer.ramStunTimer = Math.max(0, (racer.ramStunTimer ?? 0) - dt);

      const isAiCop = room.settings.gameMode === 'cops_robbers' && Boolean(racer.isCopUnit);
      if (isAiCop && room.headstartRemainingSec > 0) {
        racer.speedKmh = 0;
        racer.isBraking = true;
        racer.isBoosting = false;
        racer.sirenOn = true;
        racer.lastUpdated = now;
        continue;
      }
      if (isAiCop) {
        const curCopIdx = copUnitIndex++;
        const robbers = Array.from(room.racers.values()).filter(
          (r) => r.role === 'robber' && !r.passiveMode && !r.bustedOut && !r.inLobby
        );
        if (robbers.length > 0) {
          // Prefer chasing human robbers aggressively; pick nearest human robber first
          const humanRobbersOnly = robbers.filter((rb) => !rb.isBot);
          const targetPool = humanRobbersOnly.length > 0 ? humanRobbersOnly : robbers;
          let nearest = targetPool[0];
          let bestDist = Math.abs(nearest.z - racer.z);
          for (const rb of targetPool) {
            const d = Math.abs(rb.z - racer.z);
            if (d < bestDist) {
              bestDist = d;
              nearest = rb;
            }
          }

          const targetJammed = now < (nearest.jammerUntil ?? 0);
          if (room.smokeClouds.length > 0 && isPointInSmokeClouds(racer.x, racer.z, racer.id, room.smokeClouds)) {
            racer.smokeBlindUntil = now + ROBBER_SMOKE_BLIND_SEC * 1000;
          }
          const inSmokeBlind = now < (racer.smokeBlindUntil ?? 0);

          const aiPitActive = (racer.pitRamUntil ?? 0) > now && !inSmokeBlind;
          const distToTarget = Math.hypot((nearest.x - racer.x) * 1.2, nearest.z - racer.z);
          if (
            heatProfile.aiCanUseEmp &&
            !nearest.isBot &&
            !targetJammed &&
            !inSmokeBlind &&
            distToTarget < COP_EMP_RADIUS_M - 3 &&
            now >= (racer.empReadyAt ?? 0)
          ) {
            racer.empReadyAt = now + heatProfile.aiAbilityIntervalSec * 1000;
            racer.empActiveUntil = now + 900;
            const targetWs = room.clients.get(nearest.id);
            if (targetWs && targetWs.readyState === WebSocket.OPEN) {
              targetWs.send(
                JSON.stringify({
                  type: 'player:emp_hit',
                  byName: racer.name,
                  durationSec: COP_EMP_DISABLE_SEC,
                })
              );
            }
            broadcastRoom(room, {
              type: 'room:event',
              kind: 'info',
              message: `${racer.name} DEPLOYED SIREN EMP — NOS DISRUPTED!`,
            });
          } else if (
            heatProfile.aiCanUsePitRam &&
            !racer.isAmbushUnit &&
            !inSmokeBlind &&
            distToTarget < 42 &&
            distToTarget > 3.5 &&
            now >= (racer.pitRamReadyAt ?? 0)
          ) {
            racer.pitRamReadyAt = now + Math.max(6, heatProfile.aiAbilityIntervalSec - 1) * 1000;
            racer.pitRamUntil = now + COP_PIT_RAM_DURATION_SEC * 1000;
          }

          const cmd = computeAiCopPursuitCommand({
            cop: racer,
            target: nearest,
            copIndex: curCopIdx,
            totalCops: activeAiCops.length,
            diff: copDiffProfile,
            npcs: room.traffic.npcs,
            mapId: room.settings.mapId,
            heatSpeedBonusKmh: heatProfile.speedBonusKmh,
            pitRamActive: aiPitActive,
            targetJammed,
            inSmokeBlind,
          });

          // Clear ambush flag once robber has passed behind ambush launch zone
          if (racer.isAmbushUnit && nearest.z - racer.z > 24) {
            racer.isAmbushUnit = false;
          }

          if (cmd.shouldRepositionBehind) {
            // Always reposition rear-spawned AI cops behind the robber so they catch up from behind rather than popping in front
            racer.isAmbushUnit = false;
            racer.z = cmd.nextRearZ;
            racer.speedKmh = Math.min(cmd.desiredSpeedKmh, nearest.speedKmh + 18);
            racer.targetLane = cmd.targetLane;
            racer.x = laneToX(cmd.targetLane);
          } else {
            const accelRate =
              cmd.tactic === 'ambush_wait'
                ? 8.0
                : cmd.tactic === 'ambush_launch' || cmd.tactic === 'pit_ram' || cmd.tactic === 'brake_box'
                  ? 4.2
                  : cmd.blockedAhead
                    ? 3.4
                    : 2.6;
            racer.speedKmh += (cmd.desiredSpeedKmh - racer.speedKmh) * Math.min(1, dt * accelRate);
            racer.z += (racer.speedKmh / 3.6) * dt;
            racer.isBoosting =
              cmd.tactic !== 'ambush_wait' &&
              (aiPitActive || (racer.speedKmh > nearest.speedKmh + 6 && !cmd.blockedAhead));
            racer.isBraking =
              cmd.tactic === 'ambush_wait' ||
              cmd.tactic === 'brake_box' ||
              cmd.blockedAhead ||
              racer.speedKmh > cmd.desiredSpeedKmh + 14;
            racer.sirenOn = true;
            racer.highBeamsOn = true;

            racer.targetLane = cmd.targetLane;
            const useDirectTargetX =
              cmd.tactic === 'pit_ram' ||
              cmd.tactic === 'pin_side' ||
              cmd.tactic === 'brake_box' ||
              cmd.tactic === 'ambush_launch' ||
              cmd.tactic === 'ambush_wait';
            const targetX = useDirectTargetX ? cmd.targetX : laneToX(cmd.targetLane);
            const dx = targetX - racer.x;
            const steerBase = useDirectTargetX
              ? 6.2 + copDiffProfile.steerGain * 1.15
              : 4.6 + copDiffProfile.steerGain;
            const steerSpeed = steerBase * dt;
            const stepX = Math.sign(dx) * Math.min(Math.abs(dx), steerSpeed);
            racer.x += stepX;
            racer.yaw =
              cmd.tactic === 'ambush_wait'
                ? -0.18
                : Math.abs(dx) > 0.12
                  ? -Math.sign(dx) * 0.105
                  : racer.yaw * 0.84;

            const aiHazardOpts = {
              roadSplitsEnabled: room.settings.roadSplitsEnabled,
              constructionZonesEnabled: room.settings.constructionZonesEnabled,
            };
            if (cmd.tactic !== 'ambush_wait') {
              const copSep = clampCarOutsideRoadHazards(racer.x, racer.z, 1.0, room.settings.mapId, aiHazardOpts, 0);
              if (copSep.hitSeparator) racer.x = copSep.x;

              resolveBotVsNpcCollisions(
                racer,
                room.traffic.npcs,
                room.settings.mapId,
                room.settings.oncomingTraffic,
                aiHazardOpts
              );
            }

            // Solid AI Cop PIT / Ram contact check against active Robbers (tight physical overlap + NPC occlusion + latency comp!)
            for (const rb of robbers) {
              if (rb.isBot) continue;
              const rbLagSec = Math.min(0.08, Math.max(0, (now - rb.lastUpdated) / 1000));
              const rbProjZ = rb.z + (rb.speedKmh / 3.6) * rbLagSec;
              const gapX = Math.abs(racer.x - rb.x);
              const gapZ = Math.abs(racer.z - rbProjZ);
              const relClosing = racer.speedKmh >= rb.speedKmh - 10 || gapX < 1.72;
              if (
                room.pursuitElapsedSec > 2.5 &&
                gapX < 1.84 &&
                gapZ < 4.25 &&
                relClosing &&
                !isBlockedByNpcBetween(racer.x, racer.z, rb.x, rbProjZ, room.traffic.npcs) &&
                now - (rb.lastCopHitAt ?? 0) > 1650
              ) {
                rb.lastCopHitAt = now;
                const pushDir = rb.x >= racer.x ? 1 : -1;
                const pushVx = pushDir * (aiPitActive ? 11.2 : 8.0) * (0.72 + copDiffProfile.pitAggression * 0.32);
                const rawDmg = computeCopRamHpDamage(
                  Math.abs(racer.speedKmh - rb.speedKmh),
                  pushVx,
                  aiPitActive
                );
                const dmg = Math.max(8, Math.min(22, Math.round(rawDmg * 0.58)));
                rb.hp = Math.max(0, rb.hp - dmg);
                rb.bustProgress = Math.round(100 - rb.hp);
                rb.pursuedByName = racer.name;
                racer.ramStunTimer = 0.45;
                const targetWs = room.clients.get(rb.id);
                if (targetWs && targetWs.readyState === WebSocket.OPEN) {
                  targetWs.send(
                    JSON.stringify({
                      type: 'player:rammed',
                      byName: racer.name,
                      pushVx,
                      speedDrop: aiPitActive ? 22 : 14,
                    })
                  );
                }
              }
            }
          }
          racer.score += Math.round((racer.speedKmh / 200) * 10 * dt * 10);
          racer.lastUpdated = now;
          continue;
        }
      }

      const botHazardOpts = {
        roadSplitsEnabled: room.settings.roadSplitsEnabled,
        constructionZonesEnabled: room.settings.constructionZonesEnabled,
      };
      const allRoomRacers = Array.from(room.racers.values());
      const crownHolder = room.crownHolderId ? room.racers.get(room.crownHolderId) ?? null : null;
      const pvpCop = room.pvpCopId ? room.racers.get(room.pvpCopId) ?? null : null;

      stepStreetRivalBot({
        racer,
        allRacers: allRoomRacers,
        npcs: room.traffic.npcs,
        dt,
        anchorZ,
        anchorSpeed,
        hasHumans,
        gameMode: room.settings.gameMode,
        crownHolder,
        pvpCop,
        diff,
        mapId: room.settings.mapId,
        oncomingTraffic: room.settings.oncomingTraffic,
        hazardOpts: botHazardOpts,
      });

      resolveBotVsNpcCollisions(
        racer,
        room.traffic.npcs,
        room.settings.mapId,
        room.settings.oncomingTraffic,
        botHazardOpts
      );

      racer.lastUpdated = now;
    }

    // Solid 2-pass bot-vs-bot separation so AI player rivals NEVER phase through each other!
    resolveBotVsBotCollisions(
      Array.from(room.racers.values()),
      room.settings.mapId,
      room.settings.oncomingTraffic,
      {
        roadSplitsEnabled: room.settings.roadSplitsEnabled,
        constructionZonesEnabled: room.settings.constructionZonesEnabled,
      }
    );
    }

    // 4. Server-authoritative Cops & Robbers Robber HP Pursuit / Bust / PvP Cop Conversion
    if (room.phase === 'racing' && isCopsMode && !isStartHold && room.headstartRemainingSec <= 0) {
      const cops = Array.from(room.racers.values()).filter(
        (r) => r.role === 'cop' && !r.passiveMode && !r.inLobby
      );
      const robbers = Array.from(room.racers.values()).filter(
        (r) => r.role === 'robber' && !r.passiveMode && !r.bustedOut && !r.inLobby
      );

      for (const robber of robbers) {
        const rbLagSec = !robber.isBot ? Math.min(0.08, Math.max(0, (now - robber.lastUpdated) / 1000)) : 0;
        const robberProjZ = robber.z + (robber.speedKmh / 3.6) * rbLagSec;
        let closestCop: RacerRecord | null = null;
        let closestDist = Infinity;
        for (const cop of cops) {
          const dz = Math.abs(cop.z - robberProjZ);
          const dx = Math.abs(cop.x - robber.x);
          const dist = Math.hypot(dx * 1.25, dz);
          if (dist < closestDist) {
            closestDist = dist;
            closestCop = cop;
          }
        }

        const inHeliBeam =
          room.heliActive &&
          Math.abs(robber.x - room.heliSpotX) < 3.4 &&
          Math.abs(robber.z - room.heliSpotZ) < 7.2;
        const hpRes = stepRobberPursuitHp({
          hp: robber.hp,
          wasPursued: Boolean(robber.pursuedByName),
          closestCopDist: closestDist,
          robberSpeedKmh: robber.speedKmh,
          dt,
          inHeliSpotlight: inHeliBeam,
          isPvp: room.settings.gameMode === 'cops_robbers_pvp',
        });
        robber.hp = hpRes.hp;
        robber.bustProgress = hpRes.bustProgress;
        if (hpRes.isBeingBusted && closestCop) {
          robber.pursuedByName = closestCop.name;
        } else if (hpRes.evaded) {
          robber.evasions += 1;
          robber.score += 1500;
          robber.pursuedByName = '';
          broadcastRoom(room, {
            type: 'room:event',
            kind: 'evade',
            robberId: robber.id,
            robberName: robber.name,
            message: `${robber.name} EVADED PURSUIT! (+1,500)`,
          });
        } else if (closestDist > 34) {
          robber.pursuedByName = '';
        }

        if (hpRes.busted && (closestCop || inHeliBeam)) {
          const busterName = closestCop?.name ?? 'AIR SUPPORT';
          const busterId = closestCop?.id ?? 'heli';
          if (closestCop) {
            closestCop.busts += 1;
            closestCop.score += 3500;
          }

          if (room.settings.gameMode === 'cops_robbers_pvp') {
            const otherHumansAlive = Array.from(room.racers.values()).filter(
              (r) => !r.isBot && r.id !== robber.id && r.role === 'robber' && !r.inLobby && !r.bustedOut
            ).length;
            const otherAnyAlive = Array.from(room.racers.values()).filter(
              (r) => r.id !== robber.id && r.role === 'robber' && !r.inLobby && !r.bustedOut
            ).length;
            const remainingAfterBust = humans.length >= 2 ? otherHumansAlive : otherAnyAlive;

            // Only convert busted human robbers to Cop when another robber remains alive in the round;
            // never turn AI street bots into cops, and never flip the last robber just before round reset!
            const turnToCop =
              !robber.isBot &&
              room.settings.pvpCaughtMode !== 'spectate' &&
              remainingAfterBust > 0;

            if (turnToCop) {
              robber.role = 'cop';
              robber.sirenOn = true;
              robber.hp = 100;
              robber.bustProgress = 0;
              robber.pursuedByName = '';
            } else {
              robber.bustedOut = true;
              robber.hp = 0;
              robber.bustProgress = 100;
              robber.pursuedByName = '';
            }

            broadcastRoom(room, {
              type: 'room:event',
              kind: 'bust',
              mode: 'cops_robbers_pvp',
              convertedToCop: turnToCop,
              spectateMode: !robber.isBot && !turnToCop && remainingAfterBust > 0,
              remainingRobbers: remainingAfterBust,
              copId: busterId,
              copName: busterName,
              robberId: robber.id,
              robberName: robber.name,
              message: turnToCop
                ? `${busterName} BUSTED ${robber.name}! SWITCHED TO COP SIDE!`
                : remainingAfterBust > 0 && !robber.isBot
                  ? `${busterName} BUSTED ${robber.name}! NOW SPECTATING!`
                  : `${busterName} BUSTED ${robber.name}!`,
            });

            if (remainingAfterBust === 0) {
              startNextPvpRound('cops', 'ALL ROBBERS BUSTED — COPS WIN!');
              break;
            }
          } else {
            robber.bustedOut = true;
            robber.hp = 0;
            robber.bustProgress = 100;
            robber.score = Math.max(0, robber.score - 500);
            const activeHumanRobbers = humans.filter(
              (h) => !h.inLobby && !h.bustedOut && h.role === 'robber'
            ).length;
            const isMpSpectate = humans.length > 1 && activeHumanRobbers > 0;
            broadcastRoom(room, {
              type: 'room:event',
              kind: 'bust',
              mode: 'cops_robbers',
              convertedToCop: false,
              spectateMode: isMpSpectate,
              remainingRobbers: activeHumanRobbers,
              copId: busterId,
              copName: busterName,
              robberId: robber.id,
              robberName: robber.name,
              message: isMpSpectate
                ? `${busterName} BUSTED ${robber.name}! SPECTATING SURVIVORS!`
                : `${busterName} BUSTED ${robber.name}!`,
            });
          }
        }
      }
    }

    // 5. Crew Mode unified team score calculation
    if (room.phase === 'racing' && room.settings.gameMode === 'crew_mode' && hasHumans) {
      const minScore = Math.min(...humans.map((h) => h.score));
      const avgCombo = humans.reduce((acc, h) => acc + h.combo, 0) / humans.length;
      room.crewScore = Math.floor(minScore * humans.length);
      room.crewCombo = Math.round(avgCombo * 10) / 10;
    }

    // 5B. Crown / Tag Mode authoritative holder scoring & proximity steals!
    if (room.phase === 'racing' && room.settings.gameMode === 'crown_tag' && !isStartHold) {
      const activeRacers = Array.from(room.racers.values()).filter((r) => !r.inLobby);
      if (activeRacers.length > 0) {
        if (!room.crownHolderId || !room.racers.has(room.crownHolderId) || room.racers.get(room.crownHolderId)?.inLobby) {
          // Assign initial Crown to a front-running bot if present so player hunts right away, else first active racer
          const botCandidate = activeRacers.find((r) => r.isBot);
          const starter = botCandidate ?? activeRacers[0];
          room.crownHolderId = starter.id;
          room.crownTagCooldownSec = 1.5;
        }
        room.crownTagCooldownSec = Math.max(0, room.crownTagCooldownSec - dt);
        const holder = room.racers.get(room.crownHolderId);
        if (holder) {
          holder.crownHoldSec = (holder.crownHoldSec ?? 0) + dt;
          const ptsPerSec = computeCrownHoldPointsPerSec(holder.speedKmh);
          holder.score += ptsPerSec * dt;
          const steal = evaluateCrownSteal(
            {
              id: holder.id,
              name: holder.name,
              x: holder.x,
              z: holder.z,
              passiveMode: holder.passiveMode,
              inLobby: holder.inLobby,
            },
            activeRacers.map((r) => ({
              id: r.id,
              name: r.name,
              x: r.x,
              z: r.z,
              passiveMode: r.passiveMode,
              inLobby: r.inLobby,
            })),
            room.crownTagCooldownSec
          );
          if (steal) {
            const newHolder = room.racers.get(steal.stolenById);
            const prevName = holder.name;
            room.crownHolderId = steal.stolenById;
            room.crownTagCooldownSec = CROWN_TAG_COOLDOWN_SEC;
            room.crownSteals += 1;
            if (newHolder) {
              newHolder.score += CROWN_STEAL_BONUS_PTS;
              broadcastRoom(room, {
                type: 'room:event',
                kind: 'crown_steal',
                newHolderId: newHolder.id,
                newHolderName: newHolder.name,
                prevHolderName: prevName,
                message: `CROWN STOLEN! ${newHolder.name} TOOK THE CROWN FROM ${prevName}! (+${CROWN_STEAL_BONUS_PTS})`,
              });
            }
          }
        }
      }
    } else if (room.settings.gameMode !== 'crown_tag') {
      room.crownHolderId = '';
      room.crownTagCooldownSec = 0;
    }

    // 6. Broadcast full synchronized room state + shared traffic at 20Hz
    if (room.clients.size > 0) {
      const copRecord = room.pvpCopId ? room.racers.get(room.pvpCopId) : undefined;
      room.trafficBroadcastTick = (room.trafficBroadcastTick ?? 0) + 1;
      const includeTraffic = room.phase === 'racing' && room.trafficBroadcastTick % 2 === 0;
      const baseStatePayload = {
        type: 'room:state',
        roomCode: room.code,
        hostId: room.hostId,
        roomPhase: room.phase,
        globalPaused: room.globalPaused,
        globalPausedBy: room.globalPausedBy,
        settings: room.settings,
        sessionRemainingSec: Math.round(room.sessionRemainingSec),
        countdownRemainingSec: Math.round(room.countdownRemainingSec * 10) / 10,
        headstartRemainingSec: Math.ceil(room.headstartRemainingSec),
        heatLevel: room.heatLevel,
        heatProgress: Math.round(room.heatProgress * 100) / 100,
        heatCooling: room.heatCooling,
        heliActive: room.heliActive,
        heliSpotX: Math.round(room.heliSpotX * 100) / 100,
        heliSpotZ: Math.round(room.heliSpotZ * 100) / 100,
        copPlayerName: copRecord?.name ?? '',
        crewState: {
          crewScore: room.crewScore,
          crewCombo: room.crewCombo,
          activeMembers: humans.length,
          lastCrashBy: room.lastCrewCrashBy,
        },
        spikeStrips: room.spikeStrips,
        smokeClouds: room.smokeClouds,
        crownTag:
          room.settings.gameMode === 'crown_tag'
            ? ({
                holderId: room.crownHolderId,
                holderName: room.racers.get(room.crownHolderId)?.name ?? '',
                tagCooldownSec: Math.round(room.crownTagCooldownSec * 10) / 10,
                steals: room.crownSteals,
              } satisfies CrownTagState)
            : undefined,
        krillionState: room.krillionState ?? null,
        krillionShrimp: room.krillionShrimp ?? null,
        serverTime: now,
        racers: Array.from(room.racers.values()).map((r) => serializeRacer(r, room, now, false)),
      };

      if (!includeTraffic && !(room.missedTrafficCids && room.missedTrafficCids.size > 0)) {
        const str = JSON.stringify(baseStatePayload);
        for (const ws of room.clients.values()) {
          if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount <= 160_000) {
            ws.send(str);
          }
        }
      } else {
        let baseStr: string | null = null;
        if (!room.missedTrafficCids) room.missedTrafficCids = new Set();
        for (const [cid, ws] of room.clients.entries()) {
          if (ws.readyState !== WebSocket.OPEN) continue;
          const wantsTraffic = includeTraffic || room.missedTrafficCids.has(cid);
          if (wantsTraffic) {
            if (ws.bufferedAmount > 160_000) {
              room.missedTrafficCids.add(cid);
              continue;
            }
            room.missedTrafficCids.delete(cid);
            const viewerRacer = room.racers.get(cid);
            const viewerZ = viewerRacer ? viewerRacer.z : 0;
            ws.send(
              JSON.stringify({
                ...baseStatePayload,
                traffic: serializeTrafficPacketsForZ(room.traffic, viewerZ),
              })
            );
          } else if (ws.bufferedAmount <= 160_000) {
            if (!baseStr) baseStr = JSON.stringify(baseStatePayload);
            ws.send(baseStr);
          }
        }
      }
    }
  }
}, TICK_MS);

type TunnelStatus = 'idle' | 'starting' | 'ready' | 'error' | 'unavailable';

function findCloudflaredBinary(): string | null {
  const candidates = [
    'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
    'C:\\Program Files\\cloudflared\\cloudflared.exe',
    'cloudflared',
  ];
  for (const c of candidates) {
    if (c === 'cloudflared') return c;
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      // ignore
    }
  }
  return null;
}

function findSshBinary(): string | null {
  const candidates = [
    'C:\\Windows\\System32\\OpenSSH\\ssh.exe',
    'ssh',
  ];
  for (const c of candidates) {
    if (c === 'ssh') return c;
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      // ignore
    }
  }
  return null;
}

function isLoopbackIp(ip: string | undefined): boolean {
  if (!ip) return false;
  return (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip === '::ffff:127.0.0.1' ||
    ip.startsWith('127.')
  );
}

function isPrivateOrLocalHost(hostHeader: string | undefined): boolean {
  if (!hostHeader) return true;
  const host = hostHeader.split(':')[0].toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') return true;
  if (host.startsWith('192.168.') || host.startsWith('10.') || /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) {
    return true;
  }
  return false;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json());

  const PORT = Number(process.env.PORT) || 3000;
  let tunnelProcess: ChildProcess | null = null;
  let tunnelUrl = process.env.PUBLIC_URL ? process.env.PUBLIC_URL.replace(/\/+$/, '') : '';
  let tunnelStatus: TunnelStatus = tunnelUrl ? 'ready' : 'idle';
  let tunnelError = '';
  let tunnelStartPromise: Promise<string> | null = null;

  const stopQuickTunnel = () => {
    if (tunnelProcess) {
      try {
        tunnelProcess.kill();
      } catch {
        // ignore
      }
      tunnelProcess = null;
    }
    if (!process.env.PUBLIC_URL) {
      tunnelUrl = '';
      tunnelStatus = 'idle';
      tunnelError = '';
    }
  };

  const startCloudflaredTunnel = (bin: string): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      let settled = false;
      let lastErrLine = '';
      const proc = spawn(bin, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${PORT}`], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      tunnelProcess = proc;

      const handleChunk = (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
          if (/error|failed|x509|refused|timeout/i.test(lines[i])) {
            lastErrLine = lines[i];
            break;
          }
        }
        const matches = text.matchAll(/https:\/\/([a-z0-9-]+)\.trycloudflare\.com/gi);
        for (const m of matches) {
          const sub = (m[1] || '').toLowerCase();
          if (sub === 'api' || sub === 'www' || sub.length < 6) continue;
          if (!settled) {
            settled = true;
            const url = m[0].replace(/\/+$/, '');
            tunnelUrl = url;
            tunnelStatus = 'ready';
            console.log(`SHUTO NO HESI public tunnel ready (cloudflared): ${url}`);
            resolve(url);
            break;
          }
        }
      };

      proc.stdout?.on('data', handleChunk);
      proc.stderr?.on('data', handleChunk);

      proc.on('error', (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      proc.on('exit', (code) => {
        if (tunnelProcess === proc) tunnelProcess = null;
        if (!settled) {
          settled = true;
          const msg = lastErrLine
            ? `cloudflared exited (${code ?? 'unknown'}): ${lastErrLine}`
            : `cloudflared exited (${code ?? 'unknown'})`;
          reject(new Error(msg));
        } else if (!process.env.PUBLIC_URL) {
          tunnelUrl = '';
          tunnelStatus = 'idle';
        }
      });

      setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            proc.kill();
          } catch {
            // ignore
          }
          reject(new Error('Timed out waiting for Cloudflare Quick Tunnel URL'));
        }
      }, 10_000);
    });

  const startPinggyTunnel = (sshBin: string): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      let settled = false;
      let lastErrLine = '';
      const proc = spawn(
        sshBin,
        [
          '-T',
          '-o',
          'StrictHostKeyChecking=no',
          '-o',
          'ExitOnForwardFailure=yes',
          '-o',
          'ServerAliveInterval=25',
          '-o',
          'ConnectTimeout=10',
          '-p',
          '443',
          '-R',
          `0:127.0.0.1:${PORT}`,
          'qr@a.pinggy.io',
        ],
        {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        }
      );
      tunnelProcess = proc;

      const handleChunk = (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
          if (/error|denied|refused|timeout|failed|closed/i.test(lines[i])) {
            lastErrLine = lines[i];
            break;
          }
        }
        const match = text.match(/https:\/\/[a-z0-9-]+\.free\.pinggy\.net/i);
        if (match && !settled) {
          settled = true;
          const url = match[0].replace(/\/+$/, '');
          tunnelUrl = url;
          tunnelStatus = 'ready';
          console.log(`SHUTO NO HESI public tunnel ready (pinggy): ${url}`);
          resolve(url);
        }
      };

      proc.stdout?.on('data', handleChunk);
      proc.stderr?.on('data', handleChunk);

      proc.on('error', (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      proc.on('exit', (code) => {
        if (tunnelProcess === proc) tunnelProcess = null;
        if (!settled) {
          settled = true;
          const msg = lastErrLine
            ? `pinggy tunnel exited (${code ?? 'unknown'}): ${lastErrLine}`
            : `pinggy tunnel exited (${code ?? 'unknown'})`;
          reject(new Error(msg));
        } else if (!process.env.PUBLIC_URL) {
          tunnelUrl = '';
          tunnelStatus = 'idle';
        }
      });

      setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            proc.kill();
          } catch {
            // ignore
          }
          reject(new Error('Timed out waiting for Pinggy tunnel URL'));
        }
      }, 15_000);
    });

  const startLocalhostRunTunnel = (sshBin: string): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      let settled = false;
      let lastErrLine = '';
      const proc = spawn(
        sshBin,
        [
          '-T',
          '-o',
          'StrictHostKeyChecking=no',
          '-o',
          'ExitOnForwardFailure=yes',
          '-o',
          'ServerAliveInterval=30',
          '-o',
          'ConnectTimeout=10',
          '-R',
          `80:127.0.0.1:${PORT}`,
          'nokey@localhost.run',
        ],
        {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        }
      );
      tunnelProcess = proc;

      const handleChunk = (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
          if (/error|denied|refused|timeout|failed|closed/i.test(lines[i])) {
            lastErrLine = lines[i];
            break;
          }
        }
        const match = text.match(/https:\/\/[a-z0-9-]+\.(?:[a-z0-9-]+\.)?lhr\.life/i);
        if (match && !settled) {
          settled = true;
          const url = match[0].replace(/\/+$/, '');
          tunnelUrl = url;
          tunnelStatus = 'ready';
          console.log(`SHUTO NO HESI public tunnel ready (localhost.run): ${url}`);
          resolve(url);
        }
      };

      proc.stdout?.on('data', handleChunk);
      proc.stderr?.on('data', handleChunk);

      proc.on('error', (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      proc.on('exit', (code) => {
        if (tunnelProcess === proc) tunnelProcess = null;
        if (!settled) {
          settled = true;
          const msg = lastErrLine
            ? `ssh tunnel exited (${code ?? 'unknown'}): ${lastErrLine}`
            : `ssh tunnel exited (${code ?? 'unknown'})`;
          reject(new Error(msg));
        } else if (!process.env.PUBLIC_URL) {
          tunnelUrl = '';
          tunnelStatus = 'idle';
        }
      });

      setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            proc.kill();
          } catch {
            // ignore
          }
          reject(new Error('Timed out waiting for localhost.run tunnel URL'));
        }
      }, 15_000);
    });

  const ensureQuickTunnel = (): Promise<string> => {
    if (tunnelUrl && tunnelStatus === 'ready') {
      return Promise.resolve(tunnelUrl);
    }
    if (tunnelStartPromise) {
      return tunnelStartPromise;
    }

    tunnelStatus = 'starting';
    tunnelError = '';
    tunnelStartPromise = (async () => {
      const errors: string[] = [];
      const cfBin = findCloudflaredBinary();
      if (cfBin) {
        try {
          const url = await startCloudflaredTunnel(cfBin);
          tunnelStartPromise = null;
          return url;
        } catch (err) {
          errors.push(err instanceof Error ? err.message : String(err));
        }
      }

      const sshBin = findSshBinary();
      if (sshBin) {
        try {
          const url = await startPinggyTunnel(sshBin);
          tunnelStartPromise = null;
          return url;
        } catch (err) {
          errors.push(err instanceof Error ? err.message : String(err));
        }
        try {
          const url = await startLocalhostRunTunnel(sshBin);
          tunnelStartPromise = null;
          return url;
        } catch (err) {
          errors.push(err instanceof Error ? err.message : String(err));
        }
      }

      tunnelStatus = errors.length > 0 ? 'error' : 'unavailable';
      tunnelError = errors.join(' | ') || 'No tunnel binary (cloudflared/ssh) available';
      tunnelStartPromise = null;
      throw new Error(tunnelError);
    })();

    return tunnelStartPromise;
  };

  process.once('SIGINT', () => {
    stopQuickTunnel();
    process.exit(0);
  });
  process.once('SIGTERM', () => {
    stopQuickTunnel();
    process.exit(0);
  });
  process.once('exit', () => {
    stopQuickTunnel();
  });

  const resolvePublicBaseUrl = (req: express.Request): string => {
    if (tunnelUrl) return tunnelUrl;
    const rawForwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim();
    const host = rawForwardedHost || req.get('host');
    if (host && !isPrivateOrLocalHost(host)) {
      const proto = req.get('x-forwarded-proto')?.split(',')[0]?.trim() || req.protocol || 'https';
      return `${proto}://${host}`;
    }
    return '';
  };

  const buildModelManifest = (): Record<string, string> => {
    const manifest: Record<string, string> = {};
    const candidateDirs = [
      path.resolve(__dirname, 'public', 'models'),
      path.resolve(__dirname, 'dist', 'models'),
    ];
    for (const dir of candidateDirs) {
      if (!fs.existsSync(dir)) continue;
      for (const file of fs.readdirSync(dir)) {
        if (!file.toLowerCase().endsWith('.glb')) continue;
        const full = path.join(dir, file);
        try {
          const st = fs.statSync(full);
          const urlKey = `/models/${file}`;
          if (!(urlKey in manifest)) {
            manifest[urlKey] = `${st.size}-${Math.round(st.mtimeMs)}`;
          }
        } catch {
          // Ignore unreadable file
        }
      }
    }
    return manifest;
  };
  const MODEL_MANIFEST = buildModelManifest();

  app.get('/api/model-manifest', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.json({ models: MODEL_MANIFEST });
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      publicUrl: tunnelUrl || null,
      tunnelStatus,
      rooms: Array.from(rooms.values()).map((r) => ({
        code: r.code,
        players: r.clients.size,
        totalRacers: r.racers.size,
        phase: r.phase,
        isPublic: r.isPublic,
        gameMode: r.settings.gameMode,
        mapId: r.settings.mapId,
      })),
    });
  });

  // Per-username saved car tunes & customizations (in-memory + data/profiles.json)
  const profilesDir = path.resolve(__dirname, 'data');
  const profilesFile = path.join(profilesDir, 'profiles.json');
  const savedProfiles = new Map<
    string,
    { customization: PlayerCarCustomization; updatedAt: number }
  >();
  try {
    if (fs.existsSync(profilesFile)) {
      const raw = fs.readFileSync(profilesFile, 'utf8');
      const parsed = JSON.parse(raw) as Record<
        string,
        { customization: PlayerCarCustomization; updatedAt: number }
      >;
      for (const [k, v] of Object.entries(parsed)) {
        if (v && v.customization && typeof v.customization === 'object') {
          savedProfiles.set(k, {
            customization: v.customization,
            updatedAt: Number(v.updatedAt) || Date.now(),
          });
        }
      }
    }
  } catch {
    // Ignore corrupt or unreadable profile cache on startup
  }

  let profileFlushTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleProfileFlush = () => {
    if (profileFlushTimer) return;
    profileFlushTimer = setTimeout(() => {
      profileFlushTimer = null;
      try {
        fs.mkdirSync(profilesDir, { recursive: true });
        const obj: Record<string, { customization: PlayerCarCustomization; updatedAt: number }> = {};
        for (const [k, v] of savedProfiles.entries()) {
          obj[k] = v;
        }
        fs.writeFile(profilesFile, JSON.stringify(obj), () => {});
      } catch {
        // Ignore disk write failures on read-only filesystems
      }
    }, 600);
  };

  const normalizeProfileName = (raw: string): string =>
    raw
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 14);

  app.get('/api/profile/:name', (req, res) => {
    const key = normalizeProfileName(req.params.name || '');
    if (key.length < 2) {
      res.json({ ok: false, profile: null });
      return;
    }
    const found = savedProfiles.get(key) ?? null;
    res.json({
      ok: Boolean(found),
      name: key,
      profile: found,
    });
  });

  app.put('/api/profile/:name', (req, res) => {
    const key = normalizeProfileName(req.params.name || '');
    if (key.length < 2) {
      res.status(400).json({ ok: false, error: 'Username must be at least 2 characters.' });
      return;
    }
    const body = req.body as { customization?: PlayerCarCustomization; updatedAt?: number } | undefined;
    if (!body?.customization || typeof body.customization !== 'object') {
      res.status(400).json({ ok: false, error: 'Missing customization payload.' });
      return;
    }
    const updatedAt = Number(body.updatedAt) || Date.now();
    savedProfiles.set(key, {
      customization: body.customization,
      updatedAt,
    });
    scheduleProfileFlush();
    res.json({ ok: true, name: key, updatedAt });
  });

  // Returns local Wi-Fi IP + public online URL + active public rooms!
  app.get('/api/lan-info', (req, res) => {
    const lanIp = getLocalLanIp();
    const publicUrl = resolvePublicBaseUrl(req);
    const isLocalRequest = isLoopbackIp(req.ip) || isLoopbackIp(req.socket.remoteAddress);
    res.json({
      lanIp,
      port: PORT,
      lanUrl: `http://${lanIp}:${PORT}`,
      publicUrl,
      tunnelStatus,
      tunnelError,
      isLocalRequest,
      rooms: Array.from(rooms.values())
        .filter((r) => r.clients.size > 0 && r.isPublic)
        .map((r) => {
          const hostRec = r.racers.get(r.hostId);
          return {
            roomCode: r.code,
            code: r.code,
            hostName: hostRec?.name ?? 'HOST',
            humanCount: r.clients.size,
            players: r.clients.size,
            totalRacers: r.racers.size,
            maxPlayers: 8,
            phase: r.phase,
            gameMode: r.settings.gameMode,
            mapId: r.settings.mapId,
            weather: r.settings.weather,
            density: r.settings.density,
          };
        }),
    });
  });

  // Room preview endpoint for ?room=CODE invite links
  app.get('/api/rooms/:code', (req, res) => {
    const code = sanitizeRoomCode(req.params.code);
    const room = rooms.get(code);
    if (!room || room.clients.size === 0) {
      res.status(404).json({
        found: false,
        roomCode: code,
        message: `LOBBY "${code}" NOT FOUND OR ENDED.`,
      });
      return;
    }
    const hostRec = room.racers.get(room.hostId);
    const humans = Array.from(room.racers.values()).filter((r) => !r.isBot);
    res.json({
      found: true,
      roomCode: room.code,
      hostName: hostRec?.name ?? 'HOST',
      humanCount: humans.length,
      maxPlayers: 8,
      phase: room.phase,
      settings: room.settings,
      racers: humans.map((h) => ({
        name: h.name,
        carModel: h.carModel,
        slot: h.slot,
        tagColor: h.tagColor,
        isHost: h.id === room.hostId,
      })),
    });
  });

  app.post('/api/tunnel/start', async (req, res) => {
    const remoteIp = req.socket.remoteAddress || req.ip;
    if (!isLoopbackIp(remoteIp)) {
      res.status(403).json({ ok: false, error: 'Only the host machine can start a public tunnel.' });
      return;
    }
    try {
      const url = await ensureQuickTunnel();
      res.json({ ok: true, publicUrl: url, tunnelStatus: 'ready' });
    } catch (err) {
      res.status(500).json({
        ok: false,
        publicUrl: '',
        tunnelStatus,
        error: err instanceof Error ? err.message : 'Failed to start public tunnel',
      });
    }
  });

  app.post('/api/tunnel/stop', (req, res) => {
    const remoteIp = req.socket.remoteAddress || req.ip;
    if (!isLoopbackIp(remoteIp)) {
      res.status(403).json({ ok: false, error: 'Only the host machine can stop the public tunnel.' });
      return;
    }
    stopQuickTunnel();
    res.json({ ok: true, publicUrl: '', tunnelStatus });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: {
      zlibDeflateOptions: { level: 1 },
      threshold: 512,
    },
  });
  const aliveMap = new WeakMap<WebSocket, boolean>();

  // Keep WebSocket connections alive across proxies/tunnels & prune dead sockets cleanly
  setInterval(() => {
    for (const client of wss.clients) {
      if (aliveMap.get(client) === false) {
        client.terminate();
        continue;
      }
      aliveMap.set(client, false);
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    }
  }, 15_000);

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = request.url || '';
    if (reqUrl.startsWith('/ws')) {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    aliveMap.set(ws, true);
    ws.on('pong', () => {
      aliveMap.set(ws, true);
    });
    const clientId = `p_${Math.random().toString(36).slice(2, 10)}`;
    let currentRoom: RoomState | null = null;

    const leaveCurrentRoom = () => {
      if (!currentRoom) return;
      currentRoom.clients.delete(clientId);
      currentRoom.racers.delete(clientId);
      if (currentRoom.hostId === clientId) {
        const nextHuman = Array.from(currentRoom.racers.values()).find((r) => !r.isBot);
        if (nextHuman) {
          currentRoom.hostId = nextHuman.id;
          nextHuman.isHost = true;
          broadcastRoom(currentRoom, {
            type: 'room:event',
            kind: 'info',
            message: `${nextHuman.name} IS NOW THE ROOM HOST!`,
          });
        }
      }
      reconcileRoomBotsAndRoles(currentRoom, true);
      currentRoom = null;
    };

    const joinRoomRecord = (
      room: RoomState,
      safeName: string,
      carModel: PlayerCarModel,
      custom?: Partial<PlayerCarCustomization>,
      inLobbyFlag: boolean = false
    ) => {
      const existingHumans = Array.from(room.racers.values()).filter((r) => !r.isBot && r.id !== clientId);
      if (existingHumans.length >= 8) {
        ws.send(
          JSON.stringify({
            type: 'lobby:error',
            message: `LOBBY "${room.code}" IS FULL (8/8 PLAYERS)!`,
          })
        );
        return false;
      }

      currentRoom = room;
      if (room.racers.size >= 8) {
        const bot = Array.from(room.racers.values()).find((r) => r.isBot);
        if (bot) room.racers.delete(bot.id);
      }

      const slot = nextAvailableSlot(room);
      const tagColor = SLOT_COLORS[(slot - 1) % SLOT_COLORS.length];
      const baseCustom = createDefaultCustomization(carModel);
      const mergedCustom: PlayerCarCustomization = { ...baseCustom, ...custom, model: carModel };

      const activeHumans = existingHumans.filter((h) => !h.inLobby);
      const packRef = activeHumans.length > 0 ? activeHumans : existingHumans;
      let startX = laneToX((slot - 1) % 5);
      let startZ = 0;
      let startSpeedKmh = 182;

      if (room.phase === 'racing' && packRef.length > 0) {
        const sortedZs = packRef.map((h) => h.z).sort((a, b) => a - b);
        const targetZ = sortedZs[Math.floor(sortedZs.length / 2)];
        const safeSpawn = findSafeSpawnNearPack(room, targetZ, slot);
        startX = safeSpawn.x;
        startZ = safeSpawn.z;
        const avgSpeed = packRef.reduce((acc, h) => acc + h.speedKmh, 0) / packRef.length;
        startSpeedKmh = Math.max(178, Math.min(238, Math.round(avgSpeed)));
      }

      const now = Date.now();
      const record: RacerRecord = {
        id: clientId,
        slot,
        name: safeName,
        carModel,
        customization: mergedCustom,
        customVer: 1,
        customUpdatedAt: now,
        role: 'racer',
        tagColor,
        isBot: false,
        isHost: room.hostId === clientId,
        inLobby: inLobbyFlag,
        x: startX,
        z: startZ,
        speedKmh: startSpeedKmh,
        yaw: 0,
        isBraking: false,
        isBoosting: false,
        hazardsOn: false,
        highBeamsOn: false,
        sirenOn: false,
        passiveMode: false,
        score: 0,
        combo: 1.0,
        busts: 0,
        evasions: 0,
        hp: 100,
        bustedOut: false,
        bustProgress: 0,
        pursuedByName: '',
        lastUpdated: now,
      };

      room.clients.set(clientId, ws);
      room.racers.set(clientId, record);

      const humanCount = Array.from(room.racers.values()).filter((r) => !r.isBot).length;
      // In PvP Cops & Robbers lobby (not mid-race!), when a 2nd human joins, pick a random human Cop
      if (room.settings.gameMode === 'cops_robbers_pvp' && room.phase === 'lobby' && humanCount === 2) {
        room.pvpCopId = '';
      }
      reconcileRoomBotsAndRoles(room, room.phase === 'lobby');

      if (humanCount === 1) {
        let streetIdx = 0;
        let copIdx = 0;
        const streetFormation: Array<[number, number]> = [
          [1, 22],
          [3, 38],
          [0, 58],
          [4, -14],
          [2, 74],
          [1, -30],
        ];
        for (const r of room.racers.values()) {
          if (!r.isBot) continue;
          if (r.isCopUnit) {
            const [lane, offsetZ] = REAR_COP_FORMATION[copIdx % REAR_COP_FORMATION.length];
            r.x = laneToX(lane);
            r.targetLane = lane;
            r.z = record.z + offsetZ;
            r.targetOffsetZ = offsetZ;
            r.speedKmh = record.speedKmh + 14;
            r.empReadyAt = now + 8000 + copIdx * 2000;
            r.pitRamReadyAt = now + 6000 + copIdx * 1800;
            r.pitRamUntil = 0;
            copIdx++;
          } else {
            const [lane, offsetZ] = streetFormation[streetIdx % streetFormation.length];
            r.x = laneToX(lane);
            r.targetLane = lane;
            r.z = record.z + offsetZ;
            r.targetOffsetZ = offsetZ;
            r.speedKmh = record.speedKmh;
            streetIdx++;
          }
        }
      }

      if (room.settings.gameMode === 'cops_robbers_pvp' && record.role === 'cop' && room.headstartRemainingSec > 0) {
        record.z = record.z - 14;
        record.speedKmh = 0;
      }

      ws.send(
        JSON.stringify({
          type: 'lobby:welcome',
          clientId,
          slot,
          tagColor,
          roomCode: room.code,
          roomPhase: room.phase,
          isHost: room.hostId === clientId,
          hostId: room.hostId,
          role: record.role,
          spawnX: record.x,
          spawnZ: record.z,
          spawnSpeedKmh: record.speedKmh,
          settings: room.settings,
          traffic: room.phase === 'racing' ? serializeTrafficPackets(room.traffic) : [],
          racers: Array.from(room.racers.values()).map((r) => serializeRacer(r, room, now, true)),
        })
      );

      if (room.hostId !== clientId) {
        broadcastRoom(room, {
          type: 'room:event',
          kind: 'info',
          message: `${safeName} JOINED THE EXPRESSWAY!`,
        });
      }
      return true;
    };

    ws.on('message', (raw) => {
      aliveMap.set(ws, true);
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      if (msg.type === 'net:ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'net:pong',
              t: msg.t,
              serverTime: Date.now(),
            })
          );
        }
        return;
      }

      if (msg.type === 'lobby:create') {
        leaveCurrentRoom();
        const rawName = typeof msg.name === 'string' ? msg.name : 'NIGHT_RUNNER';
        const safeName = rawName.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 14) || 'NIGHT_RUNNER';
        const carModel = (typeof msg.carModel === 'string' ? msg.carModel : 'jdm_sport_99') as PlayerCarModel;
        const requestedCode =
          typeof msg.roomCode === 'string' && msg.roomCode.trim().length >= 3
            ? sanitizeRoomCode(msg.roomCode)
            : generateRoomCode();
        const isSolo = Boolean(msg.solo);
        const initialSettings = (msg.settings ?? {}) as Partial<RoomSettings>;
        const room = createRoom(requestedCode, clientId, initialSettings, {
          isPublic: !isSolo,
          phase: isSolo ? 'racing' : 'lobby',
        });
        joinRoomRecord(
          room,
          safeName,
          carModel,
          msg.customization as Partial<PlayerCarCustomization>,
          !isSolo
        );
        return;
      }

      if (msg.type === 'lobby:join') {
        const roomCode = sanitizeRoomCode(typeof msg.roomCode === 'string' ? msg.roomCode : 'SHUTO-01');
        const strict = Boolean(msg.strict);
        if (strict && !rooms.has(roomCode)) {
          ws.send(
            JSON.stringify({
              type: 'lobby:error',
              message: `LOBBY "${roomCode}" NOT FOUND. CHECK CODE OR CREATE ONE!`,
            })
          );
          return;
        }
        leaveCurrentRoom();
        const rawName = typeof msg.name === 'string' ? msg.name : 'NIGHT_RUNNER';
        const safeName = rawName.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 14) || 'NIGHT_RUNNER';
        const carModel = (typeof msg.carModel === 'string' ? msg.carModel : 'jdm_sport_99') as PlayerCarModel;
        const room = getOrCreateRoom(roomCode, clientId);
        if (room.clients.size === 0) {
          room.hostId = clientId;
        }
        joinRoomRecord(
          room,
          safeName,
          carModel,
          msg.customization as Partial<PlayerCarCustomization>,
          room.phase === 'lobby'
        );
        return;
      }

      if (!currentRoom) return;
      const racer = currentRoom.racers.get(clientId);
      if (!racer) return;

      if (msg.type === 'player:profile') {
        if (typeof msg.name === 'string') {
          racer.name = msg.name.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 14) || racer.name;
        }
        if (typeof msg.carModel === 'string') {
          racer.carModel = msg.carModel as PlayerCarModel;
        }
        if (msg.customization && typeof msg.customization === 'object') {
          racer.customization = {
            ...racer.customization,
            ...(msg.customization as Partial<PlayerCarCustomization>),
          };
          racer.customVer += 1;
          racer.customUpdatedAt = Date.now();
        }
        racer.lastUpdated = Date.now();
        return;
      }

      if (msg.type === 'player:lobby_state') {
        racer.inLobby = Boolean(msg.inLobby);
        return;
      }

      if (msg.type === 'room:global_pause') {
        if (currentRoom.hostId !== clientId) return;
        const nextPaused = typeof msg.paused === 'boolean' ? msg.paused : !currentRoom.globalPaused;
        currentRoom.globalPaused = nextPaused;
        currentRoom.globalPausedBy = nextPaused ? racer.name : '';
        broadcastRoom(currentRoom, {
          type: 'room:event',
          kind: 'info',
          message: nextPaused
            ? `GAME PAUSED BY HOST (${racer.name})`
            : `GAME RESUMED BY HOST (${racer.name})`,
        });
        return;
      }

      if (msg.type === 'room:return_lobby') {
        if (currentRoom.hostId !== clientId) return;
        currentRoom.phase = 'lobby';
        currentRoom.globalPaused = false;
        currentRoom.globalPausedBy = '';
        currentRoom.pursuitElapsedSec = 0;
        currentRoom.heatMeter = 0;
        currentRoom.heatLevel = 1;
        currentRoom.heatProgress = 0;
        currentRoom.heatCooling = false;
        currentRoom.heliActive = false;
        currentRoom.heliSpotX = 0;
        currentRoom.heliSpotZ = 0;
        currentRoom.heliSpeedKmh = 0;
        currentRoom.nextRoadblockZ = 550;
        currentRoom.nextSpikeStripZ = 420;
        currentRoom.spikeStrips = [];
        currentRoom.smokeClouds = [];
        currentRoom.pendingHeatBoost = 0;
        currentRoom.crownHolderId = '';
        currentRoom.crownTagCooldownSec = 0;
        currentRoom.crownSteals = 0;
        for (const r of currentRoom.racers.values()) {
          if (!r.isBot) {
            r.inLobby = true;
            r.bustedOut = false;
            r.hp = 100;
            r.bustProgress = 0;
            r.pursuedByName = '';
            r.lastCopHitAt = 0;
            r.lastHeatRamAt = 0;
            r.jammerReadyAt = 0;
            r.jammerUntil = 0;
            r.smokeReadyAt = 0;
            r.smokeUntil = 0;
          }
        }
        broadcastRoom(currentRoom, {
          type: 'room:returned_lobby',
          roomCode: currentRoom.code,
          hostId: currentRoom.hostId,
          settings: currentRoom.settings,
          byName: racer.name,
        });
        return;
      }

      if (msg.type === 'player:return_lobby') {
        racer.inLobby = true;
        racer.bustedOut = false;
        racer.pursuedByName = '';
        broadcastRoom(currentRoom, {
          type: 'room:event',
          kind: 'info',
          message: `${racer.name} RETURNED TO PARTY LOBBY`,
        });
        return;
      }

      if (msg.type === 'cop:ability') {
        if (racer.role !== 'cop' || racer.inLobby || racer.passiveMode) return;
        const ability = msg.ability === 'pit_ram' ? 'pit_ram' : 'emp';
        const nowTs = Date.now();
        if (ability === 'emp') {
          if (nowTs < (racer.empReadyAt ?? 0)) return;
          racer.empReadyAt = nowTs + COP_EMP_COOLDOWN_SEC * 1000;
          racer.empActiveUntil = nowTs + 950;
          let hits = 0;
          for (const other of currentRoom.racers.values()) {
            if (other.id === racer.id || other.role !== 'robber' || other.inLobby || other.bustedOut || other.passiveMode) {
              continue;
            }
            const dist = Math.hypot((other.x - racer.x) * 1.2, other.z - racer.z);
            if (dist <= COP_EMP_RADIUS_M) {
              hits++;
              if (other.isBot) {
                other.speedKmh = Math.max(105, other.speedKmh - 42);
                other.isBoosting = false;
              } else {
                const targetWs = currentRoom.clients.get(other.id);
                if (targetWs && targetWs.readyState === WebSocket.OPEN) {
                  targetWs.send(
                    JSON.stringify({
                      type: 'player:emp_hit',
                      byName: racer.name,
                      durationSec: COP_EMP_DISABLE_SEC,
                    })
                  );
                }
              }
            }
          }
          broadcastRoom(currentRoom, {
            type: 'room:event',
            kind: 'info',
            message:
              hits > 0
                ? `${racer.name} FIRED SIREN EMP — ${hits} TARGET${hits > 1 ? 'S' : ''} JAMMED!`
                : `${racer.name} FIRED SIREN EMP PULSE!`,
          });
        } else {
          if (nowTs < (racer.pitRamReadyAt ?? 0)) return;
          racer.pitRamReadyAt = nowTs + COP_PIT_RAM_COOLDOWN_SEC * 1000;
          racer.pitRamUntil = nowTs + COP_PIT_RAM_DURATION_SEC * 1000;
          broadcastRoom(currentRoom, {
            type: 'room:event',
            kind: 'info',
            message: `${racer.name} ACTIVATED PIT RAM BURST!`,
          });
        }
        return;
      }

      if (msg.type === 'robber:ability') {
        if (racer.role !== 'robber' || racer.inLobby || racer.bustedOut || racer.passiveMode) return;
        const ability = msg.ability === 'smoke' ? 'smoke' : 'jammer';
        const nowTs = Date.now();
        if (ability === 'jammer') {
          if (nowTs < (racer.jammerReadyAt ?? 0)) return;
          racer.jammerReadyAt = nowTs + ROBBER_JAMMER_COOLDOWN_SEC * 1000;
          racer.jammerUntil = nowTs + ROBBER_JAMMER_DURATION_SEC * 1000;
          broadcastRoom(currentRoom, {
            type: 'room:event',
            kind: 'info',
            message: `${racer.name} ACTIVATED RADAR JAMMER — SIGNAL SCRAMBLED!`,
          });
        } else {
          if (nowTs < (racer.smokeReadyAt ?? 0)) return;
          racer.smokeReadyAt = nowTs + ROBBER_SMOKE_COOLDOWN_SEC * 1000;
          racer.smokeUntil = nowTs + ROBBER_SMOKE_DURATION_SEC * 1000;
          racer.lastSmokeEmitAt = 0;
          broadcastRoom(currentRoom, {
            type: 'room:event',
            kind: 'info',
            message: `${racer.name} DEPLOYED SMOKE SCREEN!`,
          });
        }
        return;
      }

      if (msg.type === 'toll:smash') {
        const boost = typeof msg.heatBoost === 'number' ? Math.max(0, Math.min(24, msg.heatBoost)) : 16;
        if (currentRoom.settings.gameMode === 'cops_robbers') {
          currentRoom.pendingHeatBoost += boost;
        }
        return;
      }

      if (msg.type === 'spike:hit') {
        const stripId = typeof msg.stripId === 'number' ? msg.stripId : -1;
        const strip = currentRoom.spikeStrips.find((s) => s.id === stripId);
        if (strip && !strip.triggered && racer.role === 'robber' && !racer.bustedOut) {
          strip.triggered = true;
          racer.hp = Math.max(0, racer.hp - SPIKE_STRIP_HP_DAMAGE);
          racer.bustProgress = Math.round(100 - racer.hp);
          broadcastRoom(currentRoom, {
            type: 'room:event',
            kind: 'info',
            message: `${racer.name} HIT A POLICE SPIKE STRIP — TIRES PUNCTURED!`,
          });
        }
        return;
      }

      if (msg.type === 'room:launch') {
        if (currentRoom.hostId !== clientId) return;
        const isStanding = currentRoom.settings.startType === 'standing';
        currentRoom.phase = 'racing';
        currentRoom.globalPaused = false;
        currentRoom.globalPausedBy = '';
        currentRoom.pursuitElapsedSec = 0;
        currentRoom.heatMeter = 0;
        currentRoom.heatLevel = 1;
        currentRoom.heatProgress = 0;
        currentRoom.heatCooling = false;
        currentRoom.heliActive = false;
        currentRoom.heliSpotX = 0;
        currentRoom.heliSpotZ = 0;
        currentRoom.heliSpeedKmh = 0;
        currentRoom.nextAmbushAt = Date.now() + 18_000;
        currentRoom.nextRoadblockZ = 550;
        currentRoom.nextSpikeStripZ = 420;
        currentRoom.spikeStrips = [];
        currentRoom.smokeClouds = [];
        currentRoom.pendingHeatBoost = 0;
        currentRoom.crownHolderId = '';
        currentRoom.crownTagCooldownSec = 0;
        currentRoom.crownSteals = 0;
        currentRoom.sessionRemainingSec =
          GAME_MODES[currentRoom.settings.gameMode]?.durationSec ?? 0;
        currentRoom.countdownRemainingSec = isStanding ? 3.5 : 0;
        currentRoom.headstartRemainingSec =
          currentRoom.settings.gameMode === 'cops_robbers_pvp'
            ? PVP_COP_HEADSTART_SEC
            : currentRoom.settings.gameMode === 'cops_robbers'
              ? AI_COP_HEADSTART_SEC
              : 0;
        currentRoom.crewScore = 0;
        currentRoom.crewCombo = 1.0;
        currentRoom.lastCrewCrashBy = '';
        reconcileRoomBotsAndRoles(currentRoom, true, true);

        seedInitialTraffic(
          currentRoom.traffic,
          isStanding ? 45 : 0,
          currentRoom.settings.density,
          currentRoom.trafficRand,
          currentRoom.settings.mapId,
          currentRoom.settings.trafficSpeed,
          {
            roadSplitsEnabled: currentRoom.settings.roadSplitsEnabled,
            constructionZonesEnabled: currentRoom.settings.constructionZonesEnabled,
          },
          currentRoom.settings.oncomingTraffic
        );

        const spawnPositions: Record<string, { x: number; z: number; speedKmh: number }> = {};
        let humanIdx = 0;
        let streetIdx = 0;
        let copIdx = 0;
        const isPvpCopsMode = currentRoom.settings.gameMode === 'cops_robbers_pvp';
        const streetFormation: Array<[number, number]> = isStanding
          ? [
              [1, 9],
              [3, 9],
              [0, 18],
              [4, 18],
              [2, 27],
              [1, -9],
            ]
          : [
              [1, 22],
              [3, 38],
              [0, 58],
              [4, -14],
              [2, 74],
              [1, -30],
            ];
        const [safeMinLane, safeMaxLane] = getSafeLaneRangeAtZ(0, 60, currentRoom.settings.mapId);
        const spanLanes = Math.max(1, safeMaxLane - safeMinLane + 1);

        for (const r of currentRoom.racers.values()) {
          if (!r.isBot) {
            const lane = isPvpCopsMode && r.role === 'cop' ? 2 : safeMinLane + (humanIdx % spanLanes);
            const z =
              isPvpCopsMode && r.role === 'cop'
                ? -14
                : isPvpCopsMode
                  ? Math.floor(humanIdx / spanLanes) * 9
                  : -(Math.floor(humanIdx / spanLanes) * 9);
            r.inLobby = false;
            r.x = laneToX(lane);
            r.z = z;
            r.speedKmh = isStanding || (isPvpCopsMode && r.role === 'cop') ? 0 : 182;
            r.yaw = 0;
            r.score = 0;
            r.combo = 1.0;
            r.hp = 100;
            r.bustedOut = false;
            r.bustProgress = 0;
            r.crownHoldSec = 0;
            r.pursuedByName = '';
            r.lastCopHitAt = 0;
            r.lastHeatRamAt = 0;
            r.empReadyAt = 0;
            r.empActiveUntil = 0;
            r.pitRamReadyAt = 0;
            r.pitRamUntil = 0;
            r.jammerReadyAt = 0;
            r.jammerUntil = 0;
            r.smokeReadyAt = 0;
            r.smokeUntil = 0;
            r.smokeBlindUntil = 0;
            spawnPositions[r.id] = { x: r.x, z: r.z, speedKmh: r.speedKmh };
            if (!(isPvpCopsMode && r.role === 'cop')) humanIdx++;
          } else if (r.isCopUnit) {
            const [lane, offsetZ] = REAR_COP_FORMATION[copIdx % REAR_COP_FORMATION.length];
            r.isAmbushUnit = false;
            r.x = laneToX(lane);
            r.targetLane = lane;
            r.z = offsetZ;
            r.targetOffsetZ = offsetZ;
            r.speedKmh = isStanding || currentRoom.headstartRemainingSec > 0 ? 0 : 184;
            r.score = 0;
            r.combo = 1.0;
            r.hp = 100;
            r.bustedOut = false;
            r.bustProgress = 0;
            r.crownHoldSec = 0;
            r.empReadyAt = Date.now() + 8000 + copIdx * 2000;
            r.pitRamReadyAt = Date.now() + 6000 + copIdx * 1800;
            r.pitRamUntil = 0;
            copIdx++;
          } else {
            const [lane, offsetZ] = streetFormation[streetIdx % streetFormation.length];
            r.x = laneToX(lane);
            r.targetLane = lane;
            r.z = offsetZ;
            r.targetOffsetZ = offsetZ;
            r.speedKmh = isStanding ? 0 : 186;
            r.score = 0;
            r.combo = 1.0;
            r.hp = 100;
            r.bustedOut = false;
            r.bustProgress = 0;
            r.crownHoldSec = 0;
            streetIdx++;
          }
        }

        const now = Date.now();
        currentRoom.krillionState = null;
        currentRoom.krillionNextAtSec = KRILLION_FIRST_DELAY_SEC;
        currentRoom.krillionRoundCounter = 0;
        broadcastRoom(currentRoom, {
          type: 'room:launch',
          roomCode: currentRoom.code,
          hostId: currentRoom.hostId,
          settings: currentRoom.settings,
          countdownRemainingSec: currentRoom.countdownRemainingSec,
          spawnPositions,
          traffic: serializeTrafficPackets(currentRoom.traffic),
          racers: Array.from(currentRoom.racers.values()).map((r) => serializeRacer(r, currentRoom!, now, true)),
          serverTime: now,
        });
        return;
      }

      if (msg.type === 'krillion:typing') {
        const kr = currentRoom.krillionState;
        if (!kr || !kr.active || currentRoom.phase !== 'racing') return;
        if (kr.turnPlayerId !== clientId) return;
        const playerScore = kr.scores.find((s) => s.id === clientId);
        if (playerScore) {
          playerScore.liveTyping = typeof msg.text === 'string' ? msg.text.slice(0, 32) : '';
        }
        return;
      }

      if (msg.type === 'krillion:answer') {
        const kr = currentRoom.krillionState;
        if (!kr || !kr.active || currentRoom.phase !== 'racing') return;
        if (kr.turnPlayerId !== clientId) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'krillion:feedback', ok: false, message: 'WAIT YOUR TURN!' }));
          }
          return;
        }
        const q = getKrillionQuestionById(kr.questionId);
        if (!q) return;
        let playerScore = kr.scores.find((s) => s.id === clientId);
        if (!playerScore) {
          playerScore = {
            id: clientId,
            name: racer.name,
            score: 0,
            heartsLeft: KRILLION_ROUND_HEARTS,
            answerCount: 0,
          };
          kr.scores.push(playerScore);
        }
        if (playerScore.heartsLeft <= 0) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'krillion:feedback', ok: false, message: 'OUT OF HEARTS THIS ROUND!' }));
          }
          return;
        }
        const rawAnswer = typeof msg.answer === 'string' ? msg.answer : '';
        const res = verifyKrillionAnswer(rawAnswer, q, q.lookupIndex);
        if (res.valid && res.canonicalKey) {
          if (kr.usedAnswers.includes(res.canonicalKey)) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'krillion:feedback',
                  ok: false,
                  message: `ALREADY USED: ${res.matched} — try another!`,
                })
              );
            }
            return;
          }
          kr.usedAnswers.push(res.canonicalKey);
          const pts = res.points ?? 100;
          playerScore.score += pts;
          playerScore.answerCount += 1;
          playerScore.lastAnswer = res.matched;
          playerScore.lastTier = res.tier;
          playerScore.liveTyping = undefined;
          playerScore.bestMatch = res.matched;
          playerScore.bestTier = res.tier;
          const feedbackMsg = res.autocorrected
            ? `Accepted: ${res.matched} (corrected from "${res.typed}")`
            : `Accepted: ${res.matched}`;
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'krillion:feedback',
                ok: true,
                message: feedbackMsg,
                tier: res.tier,
                points: pts,
              })
            );
          }
          const hasNext = advanceKrillionTurn(kr);
          if (!hasNext) {
            kr.remainingSec = 0;
          }
        } else {
          const reasonMsg =
            res.reason === 'ambiguous_typo'
              ? 'Ambiguous typo — be more specific!'
              : res.reason === 'exact_required'
                ? 'Exact spelling required on this prompt!'
                : res.reason === 'too_short_for_autocorrect'
                  ? 'Too short for autocorrect — exact spelling needed!'
                  : 'Not recognized — try another!';
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'krillion:feedback', ok: false, message: reasonMsg }));
          }
        }
        return;
      }

      if (msg.type === 'player:teleport_pack') {
        if (currentRoom.settings.gameMode === 'cops_robbers_pvp') return;
        const others = Array.from(currentRoom.racers.values()).filter(
          (r) => !r.isBot && r.id !== clientId && !r.inLobby
        );
        const fallback = Array.from(currentRoom.racers.values()).filter(
          (r) => r.id !== clientId && !r.inLobby
        );
        const pool = others.length > 0 ? others : fallback;
        if (pool.length === 0) return;

        const sortedZs = pool.map((p) => p.z).sort((a, b) => a - b);
        const targetZ = sortedZs[Math.floor(sortedZs.length / 2)];
        const safe = findSafeSpawnNearPack(currentRoom, targetZ, racer.slot);
        const avgSpeed = pool.reduce((acc, p) => acc + p.speedKmh, 0) / pool.length;
        const matchSpeed = Math.max(175, Math.min(245, Math.round(avgSpeed)));
        racer.x = safe.x;
        racer.z = safe.z;
        racer.speedKmh = matchSpeed;
        racer.yaw = 0;
        racer.lastUpdated = Date.now();
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'player:teleported',
              x: safe.x,
              z: safe.z,
              speedKmh: matchSpeed,
            })
          );
        }
        return;
      }

      if (msg.type === 'player:update') {
        racer.inLobby = false;
        if (currentRoom.phase === 'lobby' && currentRoom.hostId === clientId) {
          currentRoom.phase = 'racing';
        }
        const minAllowedX = currentRoom.settings.oncomingTraffic ? -17.6 : -9.0;
        if (typeof msg.x === 'number' && Number.isFinite(msg.x)) {
          racer.x = Math.max(minAllowedX, Math.min(9, msg.x));
        }
        if (typeof msg.z === 'number' && Number.isFinite(msg.z)) racer.z = msg.z;
        if (typeof msg.speedKmh === 'number' && Number.isFinite(msg.speedKmh)) racer.speedKmh = msg.speedKmh;
        if (typeof msg.yaw === 'number' && Number.isFinite(msg.yaw)) racer.yaw = msg.yaw;
        if (typeof msg.isBraking === 'boolean') racer.isBraking = msg.isBraking;
        if (typeof msg.isBoosting === 'boolean') racer.isBoosting = msg.isBoosting;
        if (typeof msg.hazardsOn === 'boolean') racer.hazardsOn = msg.hazardsOn;
        if (typeof msg.highBeamsOn === 'boolean') racer.highBeamsOn = msg.highBeamsOn;
        if (typeof msg.sirenOn === 'boolean') racer.sirenOn = msg.sirenOn;
        // Ghost / Passive Mode is strictly disabled in Multiplayer lobbies!
        racer.passiveMode = false;
        if (typeof msg.score === 'number' && Number.isFinite(msg.score)) racer.score = Math.max(0, msg.score);
        if (typeof msg.combo === 'number' && Number.isFinite(msg.combo)) racer.combo = Math.max(1, Math.min(12, msg.combo));
        if (typeof msg.carModel === 'string') racer.carModel = msg.carModel as PlayerCarModel;
        if (msg.customization && typeof msg.customization === 'object') {
          racer.customization = {
            ...racer.customization,
            ...(msg.customization as Partial<PlayerCarCustomization>),
          };
          racer.customVer += 1;
          racer.customUpdatedAt = Date.now();
        }
        racer.lastUpdated = Date.now();
        return;
      }

      // Car-to-car ramming between players and bots (solid lateral shove updates targetLane so bots don't snap back!)
      if (msg.type === 'player:ram') {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const pushVx = Math.max(-18, Math.min(18, Number(msg.pushVx) || 0));
        const speedDrop = Math.max(-20, Math.min(35, Number(msg.speedDrop) || 12));
        const target = currentRoom.racers.get(targetId);
        if (!target || target.passiveMode || racer.passiveMode) return;

        if (target.isBot) {
          target.x = Math.max(-7.4, Math.min(7.4, target.x + pushVx * 0.28));
          target.targetLane = Math.max(0, Math.min(4, Math.round(target.x / 3.6) + 2));
          target.laneTimer = 1.6;
          target.speedKmh = Math.max(85, target.speedKmh - speedDrop);
          target.yaw = -Math.sign(pushVx) * 0.18;
          target.ramStunTimer = 1.05;
          target.combo = 1.0;
        } else {
          const targetWs = currentRoom.clients.get(targetId);
          if (targetWs && targetWs.readyState === WebSocket.OPEN) {
            targetWs.send(
              JSON.stringify({
                type: 'player:rammed',
                byName: racer.name,
                pushVx,
                speedDrop,
              })
            );
          }
        }

        // Apply Cop-vs-Robber ram damage to Robber HP (cooldown-guarded so one scrape doesn't multi-proc!)
        const isCrActive =
          (currentRoom.settings.gameMode === 'cops_robbers' ||
            currentRoom.settings.gameMode === 'cops_robbers_pvp') &&
          currentRoom.headstartRemainingSec <= 0;
        if (isCrActive) {
          const copSide = racer.role === 'cop' ? racer : target.role === 'cop' ? target : null;
          const robSide = racer.role === 'robber' ? racer : target.role === 'robber' ? target : null;
          const hitNow = Date.now();
          if (copSide && robSide && !robSide.bustedOut && hitNow - (robSide.lastCopHitAt ?? 0) > 850) {
            robSide.lastCopHitAt = hitNow;
            const copPitActive = (copSide.pitRamUntil ?? 0) > hitNow;
            const dmg = computeCopRamHpDamage(
              Math.abs(copSide.speedKmh - robSide.speedKmh),
              pushVx,
              copPitActive
            );
            robSide.hp = Math.max(0, robSide.hp - dmg);
            robSide.bustProgress = Math.round(100 - robSide.hp);
            robSide.pursuedByName = copSide.name;
          }
        }
        return;
      }

      if (msg.type === 'npc:impact') {
        const npcId = Number(msg.npcId);
        const crashVx = Number(msg.crashVx);
        const crashYawVel = Number(msg.crashYawVel);
        const crashSpinTimer = Number(msg.crashSpinTimer);
        const crashHazardTimer = Number(msg.crashHazardTimer);
        const speedKmh = Number(msg.speedKmh);
        if (!Number.isFinite(npcId) || racer.passiveMode) return;

        const targetNpc = currentRoom.traffic.npcs.find((n) => n.id === npcId);
        if (!targetNpc) return;
        // Sanity check: only apply impact if NPC is near the reporting player
        if (Math.abs(targetNpc.z - racer.z) > 36 || Math.abs(targetNpc.x - racer.x) > 12) return;
        // Heavy trucks & buses stay 100% immovable on track
        if (
          targetNpc.type === 'semi_truck' ||
          targetNpc.type === 'bus' ||
          targetNpc.type === 'box_truck' ||
          targetNpc.type === 'flatbed_truck'
        ) {
          targetNpc.crashVx = 0;
          targetNpc.crashYawVel = 0;
          targetNpc.crashSpinTimer = 0;
          targetNpc.tunnelJackknife = false;
          targetNpc.yaw = 0;
          return;
        }

        if (Number.isFinite(crashVx)) {
          targetNpc.crashVx = Math.max(-9, Math.min(9, crashVx));
        }
        if (Number.isFinite(crashYawVel)) {
          targetNpc.crashYawVel = Math.max(-5, Math.min(5, crashYawVel));
        }
        if (Number.isFinite(crashSpinTimer)) {
          targetNpc.crashSpinTimer = Math.max(targetNpc.crashSpinTimer ?? 0, Math.min(1.8, crashSpinTimer));
        }
        if (Number.isFinite(crashHazardTimer)) {
          targetNpc.crashHazardTimer = Math.max(targetNpc.crashHazardTimer ?? 0, Math.min(5.0, crashHazardTimer));
        }
        if (Number.isFinite(speedKmh)) {
          targetNpc.speedKmh = Math.max(20, Math.min(225, speedKmh));
        }
        return;
      }

      if (msg.type === 'player:role') {
        // Only allow manual role swap in AI Patrol if Host permits; PvP Cop is randomly picked from humans!
        if (currentRoom.settings.gameMode === 'cops_robbers' && currentRoom.hostId === clientId) {
          const nextRole = msg.role === 'cop' ? 'cop' : 'robber';
          racer.role = nextRole;
          racer.sirenOn = nextRole === 'cop';
          racer.bustProgress = 0;
        }
        return;
      }

      if (msg.type === 'crew:crash') {
        if (currentRoom.settings.gameMode === 'crew_mode') {
          currentRoom.lastCrewCrashBy = racer.name;
          currentRoom.crewCombo = 1.0;
          broadcastRoom(currentRoom, {
            type: 'room:event',
            kind: 'crew_crash',
            message: `${racer.name} CRASHED — CREW MULTIPLIER WIPED!`,
          });
        }
        return;
      }

      if (msg.type === 'room:update_settings' || msg.type === 'room:config') {
        // STRICT HOST-ONLY LOCK: only the room creator/host can change ANY lobby setting!
        if (currentRoom.hostId !== clientId) {
          return;
        }

        const prevMode = currentRoom.settings.gameMode;
        const prevMap = currentRoom.settings.mapId;
        const incoming =
          msg.type === 'room:update_settings'
            ? ((msg.settings ?? {}) as Partial<RoomSettings>)
            : ({
                weather: msg.weather,
                density: msg.density,
              } as Partial<RoomSettings>);

        currentRoom.settings = sanitizeSettings(incoming, currentRoom.settings);

        if (currentRoom.settings.gameMode !== prevMode) {
          currentRoom.sessionRemainingSec =
            GAME_MODES[currentRoom.settings.gameMode]?.durationSec ?? 0;
          if (currentRoom.settings.gameMode === 'cops_robbers_pvp') {
            currentRoom.pvpCopId = '';
          }
        }
        if (currentRoom.settings.mapId !== prevMap) {
          seedInitialTraffic(
            currentRoom.traffic,
            racer.z,
            currentRoom.settings.density,
            currentRoom.trafficRand,
            currentRoom.settings.mapId,
            currentRoom.settings.trafficSpeed,
            {
              roadSplitsEnabled: currentRoom.settings.roadSplitsEnabled,
              constructionZonesEnabled: currentRoom.settings.constructionZonesEnabled,
            },
            currentRoom.settings.oncomingTraffic
          );
        }
        reconcileRoomBotsAndRoles(currentRoom, currentRoom.settings.gameMode !== prevMode);

        broadcastRoom(currentRoom, {
          type: 'room:settings',
          roomCode: currentRoom.code,
          hostId: currentRoom.hostId,
          settings: currentRoom.settings,
        });
        return;
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom();
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use('/models', express.static(path.join(distPath, 'models'), { maxAge: '7d', etag: true }));
    app.use('/draco', express.static(path.join(distPath, 'draco'), { maxAge: '30d', etag: true }));
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SHUTO NO HESI server listening on http://localhost:${PORT} (LAN: http://${getLocalLanIp()}:${PORT})`);
    if (process.env.ONLINE_TUNNEL === '1' || process.argv.includes('--online')) {
      ensureQuickTunnel().catch((err) => {
        console.warn('Public tunnel auto-start failed:', err instanceof Error ? err.message : err);
      });
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

