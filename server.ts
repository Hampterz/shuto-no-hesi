import express from 'express';
import { ChildProcess, spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  BotDifficulty,
  DEFAULT_ROOM_SETTINGS,
  GAME_MODES,
  NPC_DIMENSIONS,
  PLAYER_DIMENSIONS,
  PlayerCarCustomization,
  PlayerCarModel,
  PlayerRole,
  RoomSettings,
  SyncedNpcPacket,
  createDefaultCustomization,
  laneToX,
} from './src/game/types';
import {
  clampCarOutsideRoadHazards,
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
import { resolveBotVsNpcCollisions } from './src/game/physics';
import {
  COP_BOT_MODELS,
  COP_EMP_COOLDOWN_SEC,
  COP_EMP_DISABLE_SEC,
  COP_EMP_RADIUS_M,
  COP_PIT_RAM_COOLDOWN_SEC,
  COP_PIT_RAM_DURATION_SEC,
  PVP_COP_HEADSTART_SEC,
  REAR_COP_FORMATION,
  buildRoadblockNpcs,
  computeAiCopPursuitCommand,
  computeCopRamHpDamage,
  computeEscalatingHeatLevel,
  computeHelicopterSweepX,
  stepRobberPursuitHp,
} from './src/game/pursuit';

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
  hp: number; // 0..100 escape integrity for robbers
  bustedOut?: boolean;
  lastCopHitAt?: number;
  bustProgress: number; // 0..100 for robbers being pursued
  pursuedByName: string;
  lastUpdated: number;
  // Cop tactical abilities
  empReadyAt?: number;
  empActiveUntil?: number;
  pitRamReadyAt?: number;
  pitRamUntil?: number;
  // Bot-only fields
  targetLane?: number;
  laneTimer?: number;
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
  heatLevel: 1 | 2 | 3 | 4 | 5;
  heliActive: boolean;
  heliSpotX: number;
  nextRoadblockZ: number;
  pvpCopId: string;
  crewScore: number;
  crewCombo: number;
  lastCrewCrashBy: string;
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
    constructionZonesEnabled:
      typeof partial.constructionZonesEnabled === 'boolean'
        ? partial.constructionZonesEnabled
        : base.constructionZonesEnabled !== false,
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
  seedInitialTraffic(traffic, 0, settings.density, trafficRand, settings.mapId, settings.trafficSpeed);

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
    headstartRemainingSec: settings.gameMode === 'cops_robbers_pvp' ? PVP_COP_HEADSTART_SEC : 0,
    pursuitElapsedSec: 0,
    heatLevel: 1,
    heliActive: false,
    heliSpotX: 0,
    nextRoadblockZ: 550,
    pvpCopId: '',
    crewScore: 0,
    crewCombo: 1.0,
    lastCrewCrashBy: '',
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
 * Reconciles AI bot count, per-bot difficulties, and Cops & Robbers roles cleanly!
 * - `cops_robbers`: All humans are Robbers; AI bots become Keishicho Police Patrol units spawning BEHIND robbers (min 2 AI cops!).
 * - `cops_robbers_pvp`: Randomly picks 1 ACTUAL HUMAN PLAYER (never a bot!) as the Player Cop + triggers 5s Robber headstart.
 *   Busted robbers converted to Cop during an active PvP round keep their `'cop'` role unless `resetPvpRoles` is true.
 */
function reconcileRoomBotsAndRoles(
  room: RoomState,
  triggerHeadstartIfNewCop: boolean = false,
  resetPvpRoles: boolean = false
): void {
  const humans = Array.from(room.racers.values()).filter((r) => !r.isBot);
  const mode = room.settings.gameMode;
  const maxAllowedBots = Math.max(0, 8 - humans.length);

  // In AI Patrol Cops & Robbers, ensure at least 2 AI police interceptors patrol the highway!
  const requestedBots = mode === 'cops_robbers' ? Math.max(2, room.settings.botCount) : room.settings.botCount;
  const desiredBots = Math.min(maxAllowedBots, Math.max(0, requestedBots));
  const existingBots = Array.from(room.racers.values()).filter((r) => r.isBot);
  const minHumanZ = humans.length > 0 ? Math.min(...humans.map((h) => h.z)) : 0;
  const leadZ = humans.length > 0 ? Math.max(...humans.map((h) => h.z)) : 0;

  if (existingBots.length > desiredBots) {
    const toRemove = existingBots.slice(desiredBots);
    for (const b of toRemove) {
      room.racers.delete(b.id);
    }
  } else if (existingBots.length < desiredBots) {
    for (let idx = 0; idx < BOT_PROFILES.length; idx++) {
      const profile = BOT_PROFILES[idx];
      if (Array.from(room.racers.values()).filter((r) => r.isBot).length >= desiredBots) break;
      if (room.racers.has(profile.id)) continue;
      const slot = nextAvailableSlot(room);
      const diff = room.settings.botDifficulties[idx] ?? 'street';
      const isAiCopMode = mode === 'cops_robbers';
      const [rearLane, rearOffset] = REAR_COP_FORMATION[idx % REAR_COP_FORMATION.length];
      const botModel: PlayerCarModel = isAiCopMode
        ? COP_BOT_MODELS[idx % COP_BOT_MODELS.length]
        : profile.carModel;
      room.racers.set(profile.id, {
        id: profile.id,
        slot,
        name: profile.name,
        carModel: botModel,
        customization: createDefaultCustomization(botModel),
        customVer: 1,
        customUpdatedAt: Date.now(),
        role: 'racer',
        tagColor: profile.tagColor,
        isBot: true,
        isHost: false,
        inLobby: false,
        botDifficulty: diff,
        x: laneToX(isAiCopMode ? rearLane : profile.baseLane),
        z: isAiCopMode ? minHumanZ + rearOffset : leadZ + profile.baseOffsetZ,
        speedKmh: isAiCopMode ? 202 : 192 + Math.random() * 20,
        yaw: 0,
        isBraking: false,
        isBoosting: false,
        hazardsOn: false,
        highBeamsOn: false,
        sirenOn: isAiCopMode,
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
        targetLane: isAiCopMode ? rearLane : profile.baseLane,
        laneTimer: 2.0 + Math.random() * 2.5,
        targetOffsetZ: isAiCopMode ? rearOffset : profile.baseOffsetZ,
        minOffsetZ: profile.minOffsetZ,
        maxOffsetZ: profile.maxOffsetZ,
        ramStunTimer: 0,
      });
    }
  }

  // Sync per-bot difficulties from room settings
  let botIdx = 0;
  for (const r of room.racers.values()) {
    if (r.isBot) {
      r.botDifficulty = room.settings.botDifficulties[botIdx] ?? 'street';
      botIdx++;
    }
  }

  // Assign mode-specific roles!
  if (mode === 'cops_robbers') {
    room.pvpCopId = '';
    room.headstartRemainingSec = 0;
    let copUnitNum = 1;
    for (const r of room.racers.values()) {
      if (r.isBot) {
        const copIdx = copUnitNum - 1;
        const copModel = COP_BOT_MODELS[copIdx % COP_BOT_MODELS.length];
        const wasCop = r.role === 'cop';
        r.role = 'cop';
        r.sirenOn = true;
        r.name = `KEISHICHO_0${copUnitNum++}`;
        r.tagColor = '#38bdf8';
        if (r.carModel !== copModel) {
          r.carModel = copModel;
          r.customization = createDefaultCustomization(copModel);
          r.customVer += 1;
          r.customUpdatedAt = Date.now();
        }
        // If switching into AI Patrol mid-session, ensure AI cops start behind the robber pack!
        if (!wasCop || resetPvpRoles) {
          const [rearLane, rearOffset] = REAR_COP_FORMATION[copIdx % REAR_COP_FORMATION.length];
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
        if (roleChanged || resetPvpRoles) {
          r.hp = 100;
          r.bustedOut = false;
          r.bustProgress = 0;
          r.pursuedByName = '';
        }
      }
    }
  } else if (mode === 'cops_robbers_pvp') {
    // Pick 1 RANDOM ACTUAL HUMAN PLAYER (never a bot!) as the Player Cop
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
      const shouldResetRole = resetPvpRoles || pickedNewCop || r.role === 'racer';
      if (shouldResetRole) {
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

function serializeTrafficPackets(traffic: TrafficManagerState): SyncedNpcPacket[] {
  return traffic.npcs.map((n) => ({
    id: n.id,
    type: n.type,
    specSeed: n.spec.seed,
    lane: n.lane,
    targetLane: n.targetLane,
    x: Math.round(n.x * 100) / 100,
    z: Math.round(n.z * 100) / 100,
    speedKmh: Math.round(n.speedKmh * 10) / 10,
    isBraking: n.isBraking,
    signalDir: n.signalDir,
    yaw: Math.round(n.yaw * 1000) / 1000,
    driverKind: n.driverKind,
    isOncoming: Boolean(n.isOncoming),
    crashVx: n.crashVx ? Math.round(n.crashVx * 100) / 100 : 0,
    crashYawVel: n.crashYawVel ? Math.round(n.crashYawVel * 100) / 100 : 0,
    crashSpinTimer: n.crashSpinTimer ? Math.round(n.crashSpinTimer * 100) / 100 : 0,
    crashHazardTimer: n.crashHazardTimer ? Math.round(n.crashHazardTimer * 100) / 100 : 0,
    tunnelJackknife: Boolean(n.tunnelJackknife),
    isRoadblock: Boolean(n.isRoadblock),
  }));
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
    isHost: r.id === room.hostId,
    inLobby: r.inLobby,
    bustedOut: Boolean(r.bustedOut),
    empActive: (r.empActiveUntil ?? 0) > now,
    pitRamActive: (r.pitRamUntil ?? 0) > now,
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
          heliActive: room.heliActive,
          heliSpotX: Math.round(room.heliSpotX * 100) / 100,
          copPlayerName: copRecord?.name ?? '',
          crewState: {
            crewScore: room.crewScore,
            crewCombo: room.crewCombo,
            activeMembers: humans.length,
            lastCrashBy: room.lastCrewCrashBy,
          },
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

    // 0B. Escalating Police Heat Level (1★ -> 5★) for AI Cops & Robbers!
    let heatProfile = computeEscalatingHeatLevel(0, 'static', room.settings.botCount);
    if (room.phase === 'racing' && room.settings.gameMode === 'cops_robbers' && !isStartHold && hasHumans) {
      room.pursuitElapsedSec += dt;
      heatProfile = computeEscalatingHeatLevel(
        room.pursuitElapsedSec,
        room.settings.aiCopHeatMode ?? 'escalating',
        room.settings.botCount
      );
      if (heatProfile.heatLevel !== room.heatLevel) {
        room.heatLevel = heatProfile.heatLevel;
        if (room.settings.aiCopHeatMode === 'escalating') {
          broadcastRoom(room, {
            type: 'room:event',
            kind: 'info',
            message: `${heatProfile.label} ENGAGED!`,
          });
        }
      }
      room.heliActive = heatProfile.hasHeli;
      room.heliSpotX = heatProfile.hasHeli ? computeHelicopterSweepX(room.pursuitElapsedSec) : 0;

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
        room.nextRoadblockZ = spawnZ + 520;
        broadcastRoom(room, {
          type: 'room:event',
          kind: 'info',
          message: 'POLICE ROADBLOCK SPOTTED AHEAD — FIND THE GAP!',
        });
      }
    } else {
      room.heliActive = false;
      room.heliSpotX = 0;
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

      const isAiCop = room.settings.gameMode === 'cops_robbers' && racer.role === 'cop';
      if (isAiCop) {
        const curCopIdx = copUnitIndex++;
        const robbers = Array.from(room.racers.values()).filter(
          (r) => r.role === 'robber' && !r.passiveMode && !r.bustedOut && !r.inLobby
        );
        if (robbers.length > 0) {
          let nearest = robbers[0];
          let bestDist = Math.abs(nearest.z - racer.z);
          for (const rb of robbers) {
            const d = Math.abs(rb.z - racer.z);
            if (d < bestDist) {
              bestDist = d;
              nearest = rb;
            }
          }

          const aiPitActive = (racer.pitRamUntil ?? 0) > now;
          // AI Cops can deploy tactical Siren EMP & Pit Ram Burst on fair cooldowns!
          const distToTarget = Math.hypot((nearest.x - racer.x) * 1.2, nearest.z - racer.z);
          if (
            heatProfile.aiCanUseEmp &&
            !nearest.isBot &&
            distToTarget < COP_EMP_RADIUS_M - 4 &&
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
            distToTarget < 34 &&
            distToTarget > 6 &&
            now >= (racer.pitRamReadyAt ?? 0)
          ) {
            racer.pitRamReadyAt = now + (heatProfile.aiAbilityIntervalSec + 2) * 1000;
            racer.pitRamUntil = now + COP_PIT_RAM_DURATION_SEC * 1000;
          }

          const cmd = computeAiCopPursuitCommand({
            cop: racer,
            target: nearest,
            copIndex: curCopIdx,
            totalCops: activeAiCops.length,
            diff,
            npcs: room.traffic.npcs,
            mapId: room.settings.mapId,
            heatSpeedBonusKmh: heatProfile.speedBonusKmh,
            pitRamActive: aiPitActive,
          });

          if (cmd.shouldRepositionBehind) {
            racer.z = cmd.nextRearZ;
            racer.speedKmh = cmd.desiredSpeedKmh;
            racer.targetLane = cmd.targetLane;
            racer.x = laneToX(cmd.targetLane);
          } else {
            const accelRate = cmd.blockedAhead ? 3.2 : 2.35;
            racer.speedKmh += (cmd.desiredSpeedKmh - racer.speedKmh) * Math.min(1, dt * accelRate);
            racer.z += (racer.speedKmh / 3.6) * dt;
            racer.isBoosting = aiPitActive || (racer.speedKmh > nearest.speedKmh + 8 && !cmd.blockedAhead);
            racer.isBraking = cmd.blockedAhead || racer.speedKmh > cmd.desiredSpeedKmh + 14;

            racer.laneTimer = (racer.laneTimer ?? 0.35) - dt;
            if ((racer.ramStunTimer ?? 0) <= 0 && (racer.laneTimer <= 0 || cmd.blockedAhead)) {
              racer.laneTimer = cmd.blockedAhead ? 0.35 + Math.random() * 0.25 : 0.42 + Math.random() * 0.28;
              racer.targetLane = cmd.targetLane;
            }

            const targetX = laneToX(racer.targetLane ?? 2);
            const dx = targetX - racer.x;
            const steerSpeed = (4.2 + diff.weaveSkill * 2.1) * dt;
            const stepX = Math.sign(dx) * Math.min(Math.abs(dx), steerSpeed);
            racer.x += stepX;
            racer.yaw = Math.abs(dx) > 0.14 ? -Math.sign(dx) * 0.095 : racer.yaw * 0.84;

            const aiHazardOpts = {
              roadSplitsEnabled: room.settings.roadSplitsEnabled,
              constructionZonesEnabled: room.settings.constructionZonesEnabled,
            };
            const copSep = clampCarOutsideRoadHazards(racer.x, racer.z, 1.0, room.settings.mapId, aiHazardOpts, 0);
            if (copSep.hitSeparator) racer.x = copSep.x;

            resolveBotVsNpcCollisions(
              racer,
              room.traffic.npcs,
              room.settings.mapId,
              room.settings.oncomingTraffic,
              aiHazardOpts
            );

            // Solid AI Cop PIT / Ram contact check against active Robbers!
            for (const rb of robbers) {
              if (rb.isBot) continue;
              const gapX = Math.abs(racer.x - rb.x);
              const gapZ = Math.abs(racer.z - rb.z);
              if (gapX < 1.92 && gapZ < 4.55 && now - (rb.lastCopHitAt ?? 0) > 900) {
                rb.lastCopHitAt = now;
                const pushDir = rb.x >= racer.x ? 1 : -1;
                const pushVx = pushDir * (aiPitActive ? 12.5 : 8.5);
                const dmg = computeCopRamHpDamage(
                  Math.abs(racer.speedKmh - rb.speedKmh),
                  pushVx,
                  aiPitActive
                );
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

      const minOff = racer.minOffsetZ ?? 16;
      const maxOff = racer.maxOffsetZ ?? 34;

      let modePaceBonus = 0;
      let desiredZ = anchorZ + (racer.targetOffsetZ ?? (minOff + maxOff) * 0.5) + diff.cruiseOffset;

      if (room.settings.gameMode === 'cruise') {
        modePaceBonus = -12;
        desiredZ = anchorZ + Math.max(-20, Math.min(36, racer.targetOffsetZ ?? 16));
      } else if (room.settings.gameMode === 'crew_mode') {
        desiredZ = anchorZ + Math.max(-14, Math.min(24, (racer.targetOffsetZ ?? 12) * 0.55));
      } else if (room.settings.gameMode === 'competitive' || room.settings.gameMode === 'sprint') {
        modePaceBonus = 12;
      } else if (room.settings.gameMode === 'cops_robbers_pvp' && racer.role === 'robber') {
        const pvpCop = room.pvpCopId ? room.racers.get(room.pvpCopId) : undefined;
        if (pvpCop && Math.abs(pvpCop.z - racer.z) < 75) {
          modePaceBonus = 16;
          desiredZ = Math.max(desiredZ, pvpCop.z + 58);
        }
      }

      let blockedAhead = false;
      let blockerSpeed = 145;
      for (let i = 0; i < room.traffic.npcs.length; i++) {
        const npc = room.traffic.npcs[i];
        if (npc.isOncoming) continue;
        const dz = npc.z - racer.z;
        if (dz > 0 && dz < 32 && Math.abs(npc.x - racer.x) < 2.25) {
          blockedAhead = true;
          blockerSpeed = Math.min(blockerSpeed, npc.speedKmh + 8);
          break;
        }
      }

      const zErr = desiredZ - racer.z;
      if (Math.abs(zErr) > 360 && hasHumans) {
        racer.z = minHumanZ - 115 - Math.random() * 45;
        racer.speedKmh = Math.min(diff.maxSpeed, Math.max(diff.minSpeed, anchorSpeed + 18));
      }

      const speedCorrection = Math.max(-34, Math.min(44, zErr * 0.85));
      const baseTarget = anchorSpeed + modePaceBonus + speedCorrection;
      let desiredSpeed = Math.max(diff.minSpeed, Math.min(diff.maxSpeed, baseTarget));
      if (blockedAhead) {
        desiredSpeed = Math.min(desiredSpeed, Math.max(82, blockerSpeed));
      }
      if ((racer.ramStunTimer ?? 0) > 0) {
        desiredSpeed = Math.min(desiredSpeed, racer.speedKmh);
      }

      racer.speedKmh += (desiredSpeed - racer.speedKmh) * Math.min(1, dt * (blockedAhead ? 3.2 : 1.9));
      racer.z += (racer.speedKmh / 3.6) * dt;
      racer.isBoosting = racer.speedKmh > diff.maxSpeed - 14 && !blockedAhead;
      racer.isBraking = blockedAhead || racer.speedKmh > desiredSpeed + 16;

      racer.laneTimer = (racer.laneTimer ?? 2.4) - dt;
      if ((racer.ramStunTimer ?? 0) <= 0 && (racer.laneTimer <= 0 || blockedAhead)) {
        racer.laneTimer = (blockedAhead ? 0.95 : 2.3) + Math.random() * 2.4;
        const curLane = racer.targetLane ?? 2;
        const candidateDeltas = Math.random() < 0.5 ? [-1, 1] : [1, -1];
        for (const delta of candidateDeltas) {
          const nextLane = Math.max(0, Math.min(4, curLane + delta));
          if (nextLane === curLane) continue;
          const nextX = laneToX(nextLane);
          let laneClear = true;
          for (const other of room.racers.values()) {
            if (other.id === racer.id) continue;
            if (Math.abs(other.z - racer.z) < 16 && Math.abs(other.x - nextX) < 2.6) {
              laneClear = false;
              break;
            }
          }
          for (const npc of room.traffic.npcs) {
            if (npc.isOncoming) continue;
            if (Math.abs(npc.z - racer.z) < 20 && Math.abs(npc.x - nextX) < 2.3) {
              laneClear = false;
              break;
            }
          }
          if (laneClear) {
            racer.targetLane = nextLane;
            break;
          }
        }
        racer.targetOffsetZ = minOff + Math.random() * (maxOff - minOff);
        racer.hazardsOn = false;
        racer.combo = Math.min(
          diff.scoreRate * 5.2 + 1.5,
          Math.round((racer.combo + 0.15 * diff.scoreRate) * 10) / 10
        );
        if (blockedAhead && Math.random() > diff.weaveSkill) {
          racer.combo = 1.0;
        }
        racer.score += Math.round((70 + Math.random() * 140) * racer.combo * diff.scoreRate * 0.45);
      }

      const botHazardOpts = {
        roadSplitsEnabled: room.settings.roadSplitsEnabled,
        constructionZonesEnabled: room.settings.constructionZonesEnabled,
      };
      if (isLaneBlockedByRoadHazard(racer.targetLane ?? 2, racer.z, 130, room.settings.mapId, botHazardOpts)) {
        const curL = racer.targetLane ?? 2;
        const [sMin, sMax] = getSafeLaneRangeAtZ(racer.z, 130, room.settings.mapId, botHazardOpts);
        const alt =
          curL + 1 <= sMax && !isLaneBlockedByRoadHazard(curL + 1, racer.z, 130, room.settings.mapId, botHazardOpts)
            ? curL + 1
            : curL - 1 >= sMin && !isLaneBlockedByRoadHazard(curL - 1, racer.z, 130, room.settings.mapId, botHazardOpts)
              ? curL - 1
              : sMin;
        racer.targetLane = alt;
      }

      const targetX = laneToX(racer.targetLane ?? 2);
      const dx = targetX - racer.x;
      const steerSpeed = (3.4 + diff.weaveSkill * 1.8) * dt;
      const stepX = Math.sign(dx) * Math.min(Math.abs(dx), steerSpeed);
      racer.x += stepX;
      const botSep = clampCarOutsideRoadHazards(racer.x, racer.z, 1.0, room.settings.mapId, botHazardOpts, 0);
      if (botSep.hitSeparator) racer.x = botSep.x;
      racer.yaw = Math.abs(dx) > 0.14 ? -Math.sign(dx) * 0.085 : racer.yaw * 0.85;

      resolveBotVsNpcCollisions(
        racer,
        room.traffic.npcs,
        room.settings.mapId,
        room.settings.oncomingTraffic,
        botHazardOpts
      );

      racer.score += Math.round((racer.speedKmh / 200) * 12 * diff.scoreRate * dt * 10);
      racer.lastUpdated = now;
    }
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
        let closestCop: RacerRecord | null = null;
        let closestDist = Infinity;
        for (const cop of cops) {
          const dz = Math.abs(cop.z - robber.z);
          const dx = Math.abs(cop.x - robber.x);
          const dist = Math.hypot(dx * 1.25, dz);
          if (dist < closestDist) {
            closestDist = dist;
            closestCop = cop;
          }
        }

        const inHeliBeam = room.heliActive && Math.abs(robber.x - room.heliSpotX) < 3.4;
        const hpRes = stepRobberPursuitHp({
          hp: robber.hp,
          wasPursued: Boolean(robber.pursuedByName),
          closestCopDist: closestDist,
          robberSpeedKmh: robber.speedKmh,
          dt,
          inHeliSpotlight: inHeliBeam,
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
            const turnToCop = room.settings.pvpCaughtMode !== 'spectate';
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
            const remainingRobbers = Array.from(room.racers.values()).filter(
              (r) => r.role === 'robber' && !r.inLobby && !r.bustedOut
            ).length;

            broadcastRoom(room, {
              type: 'room:event',
              kind: 'bust',
              mode: 'cops_robbers_pvp',
              convertedToCop: turnToCop,
              spectateMode: !turnToCop,
              remainingRobbers,
              copId: busterId,
              copName: busterName,
              robberId: robber.id,
              robberName: robber.name,
              message: turnToCop
                ? `${busterName} BUSTED ${robber.name}! SWITCHED TO COP SIDE!`
                : `${busterName} BUSTED ${robber.name}! NOW SPECTATING!`,
            });

            if (remainingRobbers === 0) {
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

    // 6. Broadcast full synchronized room state + shared traffic at 20Hz
    if (room.clients.size > 0) {
      const copRecord = room.pvpCopId ? room.racers.get(room.pvpCopId) : undefined;
      broadcastRoom(room, {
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
        heliActive: room.heliActive,
        heliSpotX: Math.round(room.heliSpotX * 100) / 100,
        copPlayerName: copRecord?.name ?? '',
        crewState: {
          crewScore: room.crewScore,
          crewCombo: room.crewCombo,
          activeMembers: humans.length,
          lastCrashBy: room.lastCrewCrashBy,
        },
        serverTime: now,
        traffic: room.phase === 'racing' ? serializeTrafficPackets(room.traffic) : [],
        racers: Array.from(room.racers.values()).map((r) => serializeRacer(r, room, now, false)),
      });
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
  const wss = new WebSocketServer({ noServer: true });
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
      // In PvP Cops & Robbers, when a 2nd human joins, re-roll random human Cop & start fresh headstart!
      if (room.settings.gameMode === 'cops_robbers_pvp' && humanCount === 2) {
        room.pvpCopId = '';
      }
      reconcileRoomBotsAndRoles(room, true);

      if (humanCount === 1) {
        let botIdx = 0;
        const isAiCops = room.settings.gameMode === 'cops_robbers';
        const startFormation: Array<[number, number]> = isAiCops
          ? REAR_COP_FORMATION
          : [
              [1, 22],
              [3, 38],
              [0, 58],
              [4, -14],
              [2, 74],
              [1, -30],
            ];
        for (const r of room.racers.values()) {
          if (!r.isBot) continue;
          const [lane, offsetZ] = startFormation[botIdx % startFormation.length];
          r.x = laneToX(lane);
          r.targetLane = lane;
          r.z = record.z + offsetZ;
          r.targetOffsetZ = offsetZ;
          r.speedKmh = isAiCops ? record.speedKmh + 14 : record.speedKmh;
          botIdx++;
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
        const carModel = (typeof msg.carModel === 'string' ? msg.carModel : 'r32_blue') as PlayerCarModel;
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
        const carModel = (typeof msg.carModel === 'string' ? msg.carModel : 'r32_blue') as PlayerCarModel;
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
        currentRoom.heatLevel = 1;
        currentRoom.heliActive = false;
        currentRoom.nextRoadblockZ = 550;
        for (const r of currentRoom.racers.values()) {
          if (!r.isBot) {
            r.inLobby = true;
            r.bustedOut = false;
            r.hp = 100;
            r.bustProgress = 0;
            r.pursuedByName = '';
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

      if (msg.type === 'room:launch') {
        if (currentRoom.hostId !== clientId) return;
        const isStanding = currentRoom.settings.startType === 'standing';
        currentRoom.phase = 'racing';
        currentRoom.globalPaused = false;
        currentRoom.globalPausedBy = '';
        currentRoom.pursuitElapsedSec = 0;
        currentRoom.heatLevel = 1;
        currentRoom.heliActive = false;
        currentRoom.nextRoadblockZ = 550;
        currentRoom.sessionRemainingSec =
          GAME_MODES[currentRoom.settings.gameMode]?.durationSec ?? 0;
        currentRoom.countdownRemainingSec = isStanding ? 3.5 : 0;
        currentRoom.headstartRemainingSec =
          currentRoom.settings.gameMode === 'cops_robbers_pvp' ? PVP_COP_HEADSTART_SEC : 0;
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
          currentRoom.settings.trafficSpeed
        );

        const spawnPositions: Record<string, { x: number; z: number; speedKmh: number }> = {};
        let humanIdx = 0;
        let botIdx = 0;
        const isAiCopsMode = currentRoom.settings.gameMode === 'cops_robbers';
        const isPvpCopsMode = currentRoom.settings.gameMode === 'cops_robbers_pvp';
        const botFormation: Array<[number, number]> = isAiCopsMode
          ? REAR_COP_FORMATION
          : isStanding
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
            r.pursuedByName = '';
            spawnPositions[r.id] = { x: r.x, z: r.z, speedKmh: r.speedKmh };
            if (!(isPvpCopsMode && r.role === 'cop')) humanIdx++;
          } else {
            const [lane, offsetZ] = botFormation[botIdx % botFormation.length];
            r.x = laneToX(lane);
            r.targetLane = lane;
            r.z = offsetZ;
            r.targetOffsetZ = offsetZ;
            r.speedKmh = isStanding ? 0 : isAiCopsMode ? 202 : 186;
            r.score = 0;
            r.combo = 1.0;
            r.hp = 100;
            r.bustedOut = false;
            r.bustProgress = 0;
            botIdx++;
          }
        }

        const now = Date.now();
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

      if (msg.type === 'player:teleport_pack') {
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

        if (Number.isFinite(crashVx)) {
          targetNpc.crashVx = Math.max(-24, Math.min(24, crashVx));
        }
        if (Number.isFinite(crashYawVel)) {
          targetNpc.crashYawVel = Math.max(-14, Math.min(14, crashYawVel));
        }
        if (Number.isFinite(crashSpinTimer)) {
          targetNpc.crashSpinTimer = Math.max(targetNpc.crashSpinTimer ?? 0, Math.min(3.5, crashSpinTimer));
        }
        if (Number.isFinite(crashHazardTimer)) {
          targetNpc.crashHazardTimer = Math.max(targetNpc.crashHazardTimer ?? 0, Math.min(6.0, crashHazardTimer));
        }
        if (Number.isFinite(speedKmh)) {
          targetNpc.speedKmh = Math.max(0, Math.min(245, speedKmh));
        }
        if (msg.tunnelJackknife === true) {
          targetNpc.tunnelJackknife = true;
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
            currentRoom.settings.trafficSpeed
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

