import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { GaragePanel } from './components/GaragePanel';
import { LobbyModal } from './components/LobbyModal';
import { MinimapDataRef } from './components/MinimapCanvas';
import { MobileTouchKey } from './components/MobileControls';
import { PauseModal, RunSummaryModal } from './components/StatusModal';
import { KrillionFeedbackToast, KrillionOverlay } from './components/KrillionOverlay';
import { TitleScreen } from './components/TitleScreen';
import { useMobileDevice } from './utils/mobileDetect';
import { MultiplayerClient } from './game/multiplayerClient';
import {
  applyCollisionImpact,
  computeCatchUpBuff,
  createInitialPlayerState,
  resolveRivalRamming,
  resolveSolidCollisions,
  stepPlayerPhysics,
  updateProximityMultiplier,
  updateSlipstreamDraft,
} from './game/physics';
import { getRoadBoundsAtZ, getRoadHazardAtZ, getSafeLaneRangeAtZ } from './game/roadLayout';
import {
  AI_COP_HEADSTART_SEC,
  COP_EMP_COOLDOWN_SEC,
  COP_PIT_RAM_COOLDOWN_SEC,
  COP_PIT_RAM_DURATION_SEC,
  PVP_COP_HEADSTART_SEC,
  ROBBER_JAMMER_COOLDOWN_SEC,
  ROBBER_JAMMER_DURATION_SEC,
  ROBBER_SMOKE_BLIND_SEC,
  ROBBER_SMOKE_COOLDOWN_SEC,
  ROBBER_SMOKE_DURATION_SEC,
  SPIKE_STRIP_HP_DAMAGE,
  SPIKE_STRIP_PUNCTURE_SEC,
  checkSpikeStripHit,
  computeCopRamHpDamage,
  isPointInSmokeClouds,
  stepRobberPursuitHp,
} from './game/pursuit';
import {
  TOLL_BARRIER_HEAT_GAIN,
  TOLL_BARRIER_SPEED_DROP_KMH,
  TOLL_OPEN_PASS_PTS,
  TOLL_SMASH_STYLE_PTS,
  applyHeartDamage,
  checkTollBarrierCross,
  clampMaxHearts,
  getJctForkBranches,
  isHeartsEligibleMode,
  resolveJctForkBranch,
} from './game/modes';
import { createInitialScoringState, evaluateTrafficScoring } from './game/scoring';
import { ShutoScene } from './game/ShutoScene';
import {
  GlbModelKey,
  evictUnusedGlbTemplates,
  preloadGlbCarModel,
  resolveGlbKeyForCar,
  setProtectedGlbKeys,
  startBackgroundGlbDeviceCache,
} from './game/glbCarLoader';
import { SoundEngine } from './game/soundEngine';
import {
  TrafficObstacle,
  createTrafficState,
  reconcileSyncedTraffic,
  seedInitialTraffic,
  stepTrafficAI,
} from './game/trafficAI';
import { computeCarPerformance } from './game/tuning';
import {
  KRILLION_COOLDOWN_SEC,
  KRILLION_FIRST_DELAY_SEC,
  KRILLION_NO_POP_BONUS,
  KRILLION_QUESTION_DURATION_SEC,
  KRILLION_ROUND_DURATION_SEC,
  KRILLION_ROUND_HEARTS,
  KRILLION_TURN_DURATION_SEC,
  advanceKrillionTurn,
  computeKrillionAutopilotInput,
  computeKrillionQuestionDurationSec,
  computeKrillionRoundDurationSec,
  evaluateKrillionOutcomes,
  getKrillionQuestionById,
  pickKrillionBotAnswer,
  pickKrillionQuestion,
  verifyKrillionAnswer,
} from './game/krillion';
import {
  CameraMode,
  CopsRobbersState,
  CrewModeState,
  CrownTagState,
  DEFAULT_GRAPHICS_SETTINGS,
  DEFAULT_ROOM_SETTINGS,
  DEFAULT_TUNING_SLIDERS,
  GAME_MODES,
  GameMode,
  GamePhase,
  GraphicsSettings,
  HudSnapshot,
  KrillionOutcome,
  KrillionShrimpPickup,
  KrillionSyncState,
  LeaderboardEntry,
  MAP_PRESETS,
  MapId,
  PLAYER_CAR_PRESETS,
  PlayerCarCustomization,
  PlayerCarModel,
  PlayerInput,
  PlayerRole,
  RemoteRacerState,
  RoomSettings,
  RunSummary,
  ScorePopupEvent,
  SmokeCloudZone,
  SpikeStripHazard,
  SyncedNpcPacket,
  TrafficDensity,
  WeatherPreset,
  createDefaultCustomization,
  laneToX,
} from './game/types';
import { WEATHER_ORDER } from './game/weatherPresets';

const BEST_SCORE_KEY = 'shuto_no_hesi_best_score_v1';
const CAR_BUILD_KEY = 'shuto_no_hesi_car_build_v1';
const GRAPHICS_KEY = 'shuto_no_hesi_graphics_v1';
const DRIVER_NAME_KEY = 'shuto_no_hesi_driver_name_v1';

function loadSavedDriverName(hasInviteRoom: boolean): string {
  try {
    const raw = window.localStorage.getItem(DRIVER_NAME_KEY);
    if (raw && raw.trim().length >= 2) {
      return raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 14) || 'NIGHT_RUNNER';
    }
  } catch {
    // Ignore storage failures
  }
  if (hasInviteRoom) {
    const num = Math.floor(10 + Math.random() * 90);
    return `RUNNER_${num}`;
  }
  return 'NIGHT_RUNNER';
}

function saveDriverName(name: string): void {
  try {
    window.localStorage.setItem(DRIVER_NAME_KEY, name);
  } catch {
    // Ignore storage failures
  }
}

function setUrlRoomParam(code: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('room', code);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState(null, '', url.toString());
  } catch {
    // Ignore history failures
  }
}

const ALL_CAR_MODELS: PlayerCarModel[] = [
  'rx7_yellow',
  'ferrari_f40',
  'grotti_cheetah',
  'jdm_sport_99',
  'kiri_94_racemod',
  'low_poly_car',
  'nfr_90',
  'thunderbolt_96',
];

const DENSITY_ORDER: TrafficDensity[] = ['adaptive', 'light', 'normal', 'rush_hour', 'midnight_jam'];

function loadBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  try {
    window.localStorage.setItem(BEST_SCORE_KEY, String(Math.floor(score)));
  } catch {
    // Ignore storage failures
  }
}

function normalizeProfileKey(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 14) || 'NIGHT_RUNNER';
}

function getUserBuildKey(username: string): string {
  return `${CAR_BUILD_KEY}_${normalizeProfileKey(username)}`;
}

function sanitizeParsedCustomization(parsed: Partial<PlayerCarCustomization>): PlayerCarCustomization {
  const allowedModel: PlayerCarModel =
    parsed.model && ALL_CAR_MODELS.includes(parsed.model) ? parsed.model : 'jdm_sport_99';
  const base = createDefaultCustomization(allowedModel);
  return {
    ...base,
    ...parsed,
    model: base.model,
    tuning: {
      ...base.tuning,
      ...(parsed.tuning ?? {}),
      sliders: {
        ...DEFAULT_TUNING_SLIDERS,
        ...(parsed.tuning?.sliders ?? {}),
      },
    },
  };
}

function loadSavedCustomizationEntry(
  username: string,
  allowLegacyFallback: boolean
): { build: PlayerCarCustomization; updatedAt: number; found: boolean } {
  try {
    const userRaw = window.localStorage.getItem(getUserBuildKey(username));
    if (userRaw) {
      const parsed = JSON.parse(userRaw) as
        | { customization?: Partial<PlayerCarCustomization>; updatedAt?: number }
        | Partial<PlayerCarCustomization>;
      const customObj =
        parsed && typeof parsed === 'object' && 'customization' in parsed && parsed.customization
          ? parsed.customization
          : (parsed as Partial<PlayerCarCustomization>);
      const updatedAt =
        parsed && typeof parsed === 'object' && 'updatedAt' in parsed
          ? Number(parsed.updatedAt) || 0
          : 0;
      return {
        build: sanitizeParsedCustomization(customObj),
        updatedAt,
        found: true,
      };
    }
    if (allowLegacyFallback) {
      const legacyRaw = window.localStorage.getItem(CAR_BUILD_KEY);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw) as Partial<PlayerCarCustomization>;
        return {
          build: sanitizeParsedCustomization(parsed),
          updatedAt: 0,
          found: true,
        };
      }
    }
  } catch {
    // Ignore storage failures
  }
  return {
    build: createDefaultCustomization('jdm_sport_99'),
    updatedAt: 0,
    found: false,
  };
}

function loadSavedCustomization(username: string): PlayerCarCustomization {
  return loadSavedCustomizationEntry(username, true).build;
}

function saveCustomization(
  build: PlayerCarCustomization,
  username: string,
  updatedAt: number = Date.now()
): void {
  try {
    window.localStorage.setItem(
      getUserBuildKey(username),
      JSON.stringify({ customization: build, updatedAt })
    );
    window.localStorage.setItem(CAR_BUILD_KEY, JSON.stringify(build));
  } catch {
    // Ignore storage failures
  }
}

function loadSavedGraphics(): GraphicsSettings {
  try {
    const raw = window.localStorage.getItem(GRAPHICS_KEY);
    if (!raw) return { ...DEFAULT_GRAPHICS_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GraphicsSettings>;
    const rawFps = Number(parsed.maxFps);
    const maxFps = Number.isFinite(rawFps)
      ? Math.max(30, Math.min(165, Math.round(rawFps)))
      : DEFAULT_GRAPHICS_SETTINGS.maxFps;
    return { ...DEFAULT_GRAPHICS_SETTINGS, ...parsed, maxFps };
  } catch {
    return { ...DEFAULT_GRAPHICS_SETTINGS };
  }
}

function saveGraphics(gfx: GraphicsSettings): void {
  try {
    window.localStorage.setItem(GRAPHICS_KEY, JSON.stringify(gfx));
  } catch {
    // Ignore storage failures
  }
}

export default function App() {
  const initialParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialAutostart = initialParams?.get('autostart') === '1';
  const initialKrillionParam = initialParams?.get('krillion') === '1';
  const initialCamMode: CameraMode =
    initialParams?.get('cam') === 'cockpit' ? 'cockpit' : 'chase';
  const initialModeParam = initialParams?.get('mode') as GameMode | null;
  const initialMapParam = initialParams?.get('map') as MapId | null;
  const initialRoleParam = initialParams?.get('role') as PlayerRole | null;
  const initialRoomParam =
    initialParams?.get('room')?.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12) || '';

  const mobileDevice = useMobileDevice();
  const [phase, setPhase] = useState<GamePhase>(initialAutostart ? 'playing' : 'title');
  const [playerName, setPlayerName] = useState<string>(() =>
    loadSavedDriverName(Boolean(initialRoomParam))
  );
  const [roomCode, setRoomCode] = useState<string>(initialRoomParam || '');
  const [isHost, setIsHost] = useState<boolean>(!initialRoomParam);
  const [globalPaused, setGlobalPaused] = useState<boolean>(false);
  const [globalPausedBy, setGlobalPausedBy] = useState<string>('');
  const [isMultiplayerMatch, setIsMultiplayerMatch] = useState<boolean>(Boolean(initialRoomParam));
  const [customization, setCustomization] = useState<PlayerCarCustomization>(() =>
    loadSavedCustomization(playerName)
  );
  const [roomSettings, setRoomSettings] = useState<RoomSettings>(() => ({
    ...DEFAULT_ROOM_SETTINGS,
    gameMode:
      initialModeParam && initialModeParam in GAME_MODES ? initialModeParam : 'endless',
    mapId:
      initialMapParam && initialMapParam in MAP_PRESETS
        ? initialMapParam
        : 'shuto_c1',
    krillionEnabled: initialKrillionParam ? true : DEFAULT_ROOM_SETTINGS.krillionEnabled,
  }));
  const [playerRole, setPlayerRole] = useState<PlayerRole>(() =>
    initialRoleParam === 'cop' || initialRoleParam === 'robber' ? initialRoleParam : 'racer'
  );
  const [graphics, setGraphics] = useState<GraphicsSettings>(() => loadSavedGraphics());
  const [cameraMode, setCameraMode] = useState<CameraMode>(initialCamMode);
  const [muted, setMuted] = useState<boolean>(false);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);
  const [publicOrigin, setPublicOrigin] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [tunnelStarting, setTunnelStarting] = useState<boolean>(false);
  const [inviteRoomCode, setInviteRoomCode] = useState<string>(initialRoomParam);
  const [joinedWaitingInLobby, setJoinedWaitingInLobby] = useState<boolean>(false);
  const [roomPhaseState, setRoomPhaseState] = useState<'lobby' | 'racing'>('racing');

  // Lobby, Solo Setup & Garage overlay modals + 3D Showroom turntable orbit state
  const [lobbyModalMode, setLobbyModalMode] = useState<null | 'solo' | 'create' | 'join'>(
    initialRoomParam && !initialAutostart ? 'join' : null
  );
  const [garageOpen, setGarageOpen] = useState<boolean>(false);
  const [showroomAutoSpin, setShowroomAutoSpin] = useState<boolean>(true);
  const [lobbyError, setLobbyError] = useState<string>('');
  const [lobbyRacers, setLobbyRacers] = useState<RemoteRacerState[]>([]);
  const bestScoreRef = useRef<number>(loadBestScore());
  const playerStoppedSecRef = useRef<number>(0);
  const [krillionState, setKrillionState] = useState<KrillionSyncState | null>(null);
  const [krillionFeedback, setKrillionFeedback] = useState<KrillionFeedbackToast | null>(null);
  const krillionStateRef = useRef<KrillionSyncState | null>(null);
  const krillionShrimpRef = useRef<KrillionShrimpPickup | null>(null);
  const krillionNextAtRef = useRef<number>(initialKrillionParam ? 1.5 : KRILLION_FIRST_DELAY_SEC);
  const krillionRoundNumRef = useRef<number>(0);
  const krillionBuffSecRef = useRef<number>(0);
  const krillionPenaltySecRef = useRef<number>(0);
  const catchUpHudRef = useRef<{ active: boolean; bonusKmh: number; gapMeters: number }>({
    active: false,
    bonusKmh: 0,
    gapMeters: 0,
  });
  const krillionTestBotRef = useRef<boolean>(Boolean(initialKrillionParam));
  const krillionBotDraftRef = useRef<{
    turnIndex: number;
    canonicalKey: string;
    display: string;
    tier: KrillionSyncState['scores'][number]['lastTier'];
    points: number;
    submitAtRemaining: number;
  }>({ turnIndex: -1, canonicalKey: '', display: '', tier: 'surface', points: 100, submitAtRemaining: 4.0 });

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    speedKmh: initialAutostart ? 0 : 182,
    rpm: initialAutostart ? 1.2 : 6.2,
    gear: initialAutostart ? 1 : 4,
    nos: 55,
    maxNos: 100,
    isBoosting: false,
    hazardsOn: false,
    highBeamsOn: false,
    sirenOn: false,
    passiveMode: false,
    fogLightsOn: customization.fogLightsOn,
    interiorNeonOn: customization.interiorNeonOn,
    drivetrain: customization.drivetrain,
    tireSlip: 0,
    isHandbraking: false,
    rearGripLoss: 0,
    isDrafting: false,
    slipstreamCharge: 0,
    engineTemp: 82,
    jammerCooldown: 0,
    jammerActive: false,
    smokeCooldown: 0,
    smokeActive: false,
    punctureTimer: 0,
    smokeBlindTimer: 0,
    nosOverheated: false,
    turboBoostPsi: 0,
    empDisabledTimer: 0,
    empCooldown: 0,
    pitRamCooldown: 0,
    pitRamActive: false,
    flowTier: 0,
    flowProgress: 0,
    cleanStreakSec: 0,
    proximityCount: 0,
    proximityMult: 1.0,
    shoulderPenaltyActive: false,
    shoulderWarningSec: 0,
    isOncomingLane: false,
    isOnMedian: false,
    cameraMode: initialCamMode,
    roadZoneLabel: '5-LANE WANGAN',
    roadFeatureLabel: '',
    roadLaneCount: 5,
    roadIsNarrowing: false,
    score: 0,
    bestScore: loadBestScore(),
    combo: 1.0,
    speedCombo: 1.0,
    maxCombo: 1.0,
    comboTimer: 0,
    closeCalls: 0,
    laneCuts: 0,
    collisions: 0,
    distanceKm: 0,
    topSpeedKmh: 182,
    bannerTitle: '',
    bannerSub: '',
    bannerVisible: false,
    leaderboard: [],
    connectedCount: 1,
    roomCode: initialRoomParam || '',
    isHost: !initialRoomParam,
    isMultiplayerMatch: Boolean(initialRoomParam),
    globalPaused: false,
    globalPausedBy: '',
    wsConnected: false,
    settings: roomSettings,
    role: playerRole,
    remainingSec: GAME_MODES[roomSettings.gameMode].durationSec,
    copsRobbers: {
      bustProgress: 0,
      robberHp: 100,
      closestCopDist: 999,
      targetName: '',
      isBeingBusted: false,
      busts: 0,
      evasions: 0,
      headstartRemainingSec: 0,
      copPlayerName: '',
      bustedByName: '',
      heatLevel: 1,
      heatProgress: 0,
      heatCooling: false,
      heliActive: false,
      heliSpotZ: 0,
      heliLockedOn: false,
      isSpectating: false,
      spectateTargetName: '',
    },
    crewState: {
      crewScore: 0,
      crewCombo: 1.0,
      activeMembers: 1,
      lastCrashBy: '',
    },
    weather: roomSettings.weather,
    density: roomSettings.density,
    elapsedSeconds: 0,
  }));

  // Isolated canvas mounts
  const webglMountRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Mutable simulation refs for zero-React-reconciliation 60Hz loop
  const phaseRef = useRef<GamePhase>(phase);
  const playerNameRef = useRef<string>(playerName);
  const roomCodeRef = useRef<string>(roomCode);
  const isHostRef = useRef<boolean>(isHost);
  const customizationRef = useRef<PlayerCarCustomization>(customization);
  const settingsRef = useRef<RoomSettings>(roomSettings);
  const playerRoleRef = useRef<PlayerRole>(playerRole);
  const graphicsRef = useRef<GraphicsSettings>(graphics);
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  const lobbyModalOpenRef = useRef<boolean>(false);
  const soloSetupOpenRef = useRef<boolean>(false);
  const garageOpenRef = useRef<boolean>(false);
  const showroomAutoSpinRef = useRef<boolean>(true);
  const showroomYawRef = useRef<number>(0.68);
  const showroomPitchRef = useRef<number>(0.22);
  const showroomDragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });
  const pendingJoinStartRef = useRef<boolean>(false);
  const pendingCreateRoomRef = useRef<boolean>(false);

  const playerStateRef = useRef(
    (() => {
      const p = createInitialPlayerState();
      if (initialAutostart) {
        p.speedKmh = 0;
        p.gear = 1;
        p.rpm = 1.2;
      }
      return p;
    })()
  );
  const scoringStateRef = useRef(createInitialScoringState(loadBestScore()));
  const trafficStateRef = useRef(createTrafficState());
  const syncedTrafficRef = useRef<SyncedNpcPacket[]>([]);
  const lastSyncedTrafficAtRef = useRef<number>(0);
  const remoteRacersRef = useRef<RemoteRacerState[]>([]);
  const popupsRef = useRef<ScorePopupEvent[]>([]);
  const keysPressedRef = useRef<Set<string>>(new Set());
  const touchInputRef = useRef<{
    throttle: boolean;
    left: boolean;
    right: boolean;
    steerAxis: number;
    boost: boolean;
    brake: boolean;
    handbrake: boolean;
    highBeams: boolean;
  }>({
    throttle: false,
    left: false,
    right: false,
    steerAxis: 0,
    boost: false,
    brake: false,
    handbrake: false,
    highBeams: false,
  });

  const elapsedSecRef = useRef(0);
  const runSecondsRef = useRef(0);
  const remainingSecRef = useRef(GAME_MODES[roomSettings.gameMode].durationSec);
  const launchCountdownSecRef = useRef(0);
  const traumaRef = useRef(0);
  const hitstopRef = useRef(0);
  const speedTrapFlashRef = useRef(0);
  const lightningAlphaRef = useRef(0);
  const nextLightningAtRef = useRef(roomSettings.weather === 'thunder_storm' ? 1.2 : 4.0);
  const prevWeatherRef = useRef<WeatherPreset>(roomSettings.weather);
  const overtakenRivalsRef = useRef<Set<string>>(new Set());
  const selfIdRef = useRef('');
  const selfSlotRef = useRef(2);
  const selfTagColorRef = useRef('#facc15');
  const wsConnectedRef = useRef(false);
  const pingMsRef = useRef(0);
  const customDirtyRef = useRef(true);
  const publicOriginRef = useRef(publicOrigin);
  const joinedWaitingInLobbyRef = useRef(false);
  const isSoloRoomRef = useRef<boolean>(true);
  const globalPausedRef = useRef<boolean>(false);
  const globalPausedByRef = useRef<string>('');
  const heliActiveRef = useRef<boolean>(false);
  const heliSpotXRef = useRef<number>(0);
  const heliSpotZRef = useRef<number>(0);
  const heliLockPingAtRef = useRef<number>(0);
  const empPulseAlphaRef = useRef<number>(0);
  const isSpectatingRef = useRef<boolean>(false);
  const spectateTargetIdRef = useRef<string>('');
  const activeMapIdRef = useRef<MapId>(roomSettings.mapId);
  const activeForkBranchRef = useRef<{
    side: 'left' | 'right';
    leftMapId: MapId;
    rightMapId: MapId;
    leftLabel: string;
    rightLabel: string;
  } | null>(null);
  const heartsRemainingRef = useRef<number>(clampMaxHearts(roomSettings.maxHearts ?? 3));
  const heartDamageCooldownRef = useRef<number>(0);
  const spikeStripsRef = useRef<SpikeStripHazard[]>([]);
  const smokeCloudsRef = useRef<SmokeCloudZone[]>([]);
  const crossedTollGatesRef = useRef<Set<string>>(new Set());
  const crownTagRef = useRef<CrownTagState>({
    holderId: '',
    holderName: '',
    tagCooldownSec: 0,
    steals: 0,
  });
  const crownHoldSecRef = useRef<number>(0);
  const crownStealsRef = useRef<number>(0);
  const sceneRef = useRef<ShutoScene | null>(null);

  const copsRobbersRef = useRef<CopsRobbersState>({
    bustProgress: 0,
    robberHp: 100,
    closestCopDist: 999,
    targetName: '',
    isBeingBusted: false,
    busts: 0,
    evasions: 0,
    headstartRemainingSec: 0,
    copPlayerName: '',
    bustedByName: '',
    heatLevel: 1,
    heatProgress: 0,
    heatCooling: false,
    heliActive: false,
    heliSpotZ: 0,
    heliLockedOn: false,
    isSpectating: false,
    spectateTargetName: '',
  });
  const crewStateRef = useRef<CrewModeState>({
    crewScore: 0,
    crewCombo: 1.0,
    activeMembers: 1,
    lastCrashBy: '',
  });

  const mpRef = useRef<MultiplayerClient | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);

  const minimapDataRef = useRef<MinimapDataRef>({
    player: playerStateRef.current,
    npcs: trafficStateRef.current.npcs,
    remoteRacers: remoteRacersRef.current,
    selfId: '',
    mapId: roomSettings.mapId,
    oncomingTraffic: roomSettings.oncomingTraffic,
    roadSplitsEnabled: roomSettings.roadSplitsEnabled,
    constructionZonesEnabled: roomSettings.constructionZonesEnabled,
  });

  // Sync React state -> refs
  useEffect(() => {
    phaseRef.current = phase;
    document.body.dataset.state = phase;
    soundRef.current?.setDrivingActive(phase === 'playing');
  }, [phase]);

  const suppressServerProfilePushRef = useRef(false);
  const profilePutTimerRef = useRef<number | null>(null);
  const lastProfileNameLoadedRef = useRef<string>(normalizeProfileKey(playerName));

  useEffect(() => {
    playerNameRef.current = playerName;
    saveDriverName(playerName);
    const cleanName = normalizeProfileKey(playerName);
    const switchedUser = cleanName !== lastProfileNameLoadedRef.current;
    lastProfileNameLoadedRef.current = cleanName;
    let localUpdatedAt = 0;
    if (cleanName.length >= 2) {
      const localEntry = loadSavedCustomizationEntry(cleanName, false);
      localUpdatedAt = localEntry.updatedAt;
      if (switchedUser && localEntry.found) {
        suppressServerProfilePushRef.current = true;
        setCustomization(localEntry.build);
      }
    }
    if (wsConnectedRef.current && !soloSetupOpenRef.current) {
      mpRef.current?.sendProfileUpdate(
        playerName,
        customizationRef.current.model,
        customizationRef.current
      );
    }
    if (cleanName.length < 2) return;
    let cancelled = false;
    const fetchTimer = window.setTimeout(() => {
      fetch(`/api/profile/${encodeURIComponent(cleanName)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then(
          (
            data: {
              ok?: boolean;
              profile?: { customization?: Partial<PlayerCarCustomization>; updatedAt?: number } | null;
            } | null
          ) => {
            if (cancelled || !data?.ok || !data.profile?.customization) return;
            const serverUpdatedAt = Number(data.profile.updatedAt) || 0;
            if (localUpdatedAt === 0 || serverUpdatedAt > localUpdatedAt) {
              const sanitized = sanitizeParsedCustomization(data.profile.customization);
              saveCustomization(sanitized, cleanName, serverUpdatedAt || Date.now());
              suppressServerProfilePushRef.current = true;
              setCustomization(sanitized);
            }
          }
        )
        .catch(() => {});
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(fetchTimer);
    };
  }, [playerName]);

  useEffect(() => {
    publicOriginRef.current = publicOrigin;
  }, [publicOrigin]);

  useEffect(() => {
    joinedWaitingInLobbyRef.current = joinedWaitingInLobby;
  }, [joinedWaitingInLobby]);

  useEffect(() => {
    roomCodeRef.current = roomCode;
  }, [roomCode]);

  useEffect(() => {
    isHostRef.current = isHost;
  }, [isHost]);

  useEffect(() => {
    customizationRef.current = customization;
    customDirtyRef.current = true;
    const activeUser = normalizeProfileKey(playerNameRef.current);
    const nowTs = Date.now();
    saveCustomization(customization, activeUser, nowTs);
    soundRef.current?.setCarModel(customization.model);
    if (wsConnectedRef.current && !soloSetupOpenRef.current) {
      mpRef.current?.sendProfileUpdate(
        playerNameRef.current,
        customization.model,
        customization
      );
    }
    if (suppressServerProfilePushRef.current) {
      suppressServerProfilePushRef.current = false;
      return;
    }
    if (activeUser.length >= 2) {
      if (profilePutTimerRef.current !== null) {
        window.clearTimeout(profilePutTimerRef.current);
      }
      profilePutTimerRef.current = window.setTimeout(() => {
        profilePutTimerRef.current = null;
        fetch(`/api/profile/${encodeURIComponent(activeUser)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customization: customizationRef.current,
            updatedAt: nowTs,
          }),
        }).catch(() => {});
      }, 450);
    }
  }, [customization]);

  useEffect(() => {
    settingsRef.current = roomSettings;
    activeMapIdRef.current = roomSettings.mapId;
    minimapDataRef.current.mapId = roomSettings.mapId;
    minimapDataRef.current.oncomingTraffic = roomSettings.oncomingTraffic;
    minimapDataRef.current.roadSplitsEnabled = roomSettings.roadSplitsEnabled;
    minimapDataRef.current.constructionZonesEnabled = roomSettings.constructionZonesEnabled;
  }, [roomSettings]);

  useEffect(() => {
    playerRoleRef.current = playerRole;
  }, [playerRole]);

  useEffect(() => {
    graphicsRef.current = graphics;
    saveGraphics(graphics);
  }, [graphics]);

  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    lobbyModalOpenRef.current = lobbyModalMode !== null;
    soloSetupOpenRef.current = lobbyModalMode === 'solo';
  }, [lobbyModalMode]);

  useEffect(() => {
    garageOpenRef.current = garageOpen;
  }, [garageOpen]);

  useEffect(() => {
    const activeKeys = new Set<GlbModelKey>();
    const playerGlb = resolveGlbKeyForCar(customization.model, playerRoleRef.current);
    if (playerGlb) {
      activeKeys.add(playerGlb);
      preloadGlbCarModel(playerGlb);
    }
    for (const r of remoteRacersRef.current) {
      if (r.inLobby) continue;
      const rk = resolveGlbKeyForCar(r.carModel, r.role ?? 'racer', r.id);
      if (rk) activeKeys.add(rk);
    }
    setProtectedGlbKeys(activeKeys);
    evictUnusedGlbTemplates(activeKeys);
  }, [customization.model, playerRole]);

  useEffect(() => {
    showroomAutoSpinRef.current = showroomAutoSpin;
  }, [showroomAutoSpin]);

  const startOnlineTunnelFromHome = useCallback(async () => {
    setTunnelStarting(true);
    try {
      const res = await fetch('/api/tunnel/start', { method: 'POST' });
      const data = (await res.json()) as { ok?: boolean; publicUrl?: string };
      if (res.ok && data.publicUrl) {
        setPublicOrigin(data.publicUrl);
      }
    } catch {
      // ignore
    } finally {
      setTunnelStarting(false);
    }
  }, []);

  useEffect(() => {
    fetch('/api/lan-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.publicUrl) {
          setPublicOrigin(data.publicUrl);
        }
      })
      .catch(() => {});
  }, []);

  const handleGraphicsPatch = useCallback((patch: Partial<GraphicsSettings>) => {
    setGraphics((prev) => {
      const next = { ...prev, ...patch };
      graphicsRef.current = next;
      return next;
    });
  }, []);

  const buildLeaderboard = useCallback((): LeaderboardEntry[] => {
    const selfId = selfIdRef.current || 'local_self';
    const mode = settingsRef.current.gameMode;
    const isCrMode = mode === 'cops_robbers' || mode === 'cops_robbers_pvp';
    const entries: LeaderboardEntry[] = [];

    for (const r of remoteRacersRef.current) {
      if (r.id === selfId || r.inLobby) continue;
      // Exclude patrol NPC cop units from the racer scoreboard in AI Cops & Robbers
      if (mode === 'cops_robbers' && r.isCopUnit) continue;
      entries.push({
        id: r.id,
        slotLabel: `[P${r.slot}]`,
        name: r.name,
        score: Math.floor(r.score),
        combo: r.combo,
        tagColor: r.tagColor,
        role: r.role ?? 'racer',
        isSelf: false,
        isBot: r.isBot,
        isHost: Boolean(r.isHost),
        passiveMode: Boolean(r.passiveMode),
        bustedOut: Boolean(r.bustedOut),
        distanceDeltaMeters: Math.round(r.z - playerStateRef.current.z),
        crownHoldSec: r.crownHoldSec ?? 0,
        busts: r.busts ?? 0,
        evasions: r.evasions ?? 0,
        zMeters: r.z,
      });
    }

    entries.push({
      id: selfId,
      slotLabel: '[YOU]',
      name: playerNameRef.current || 'NIGHT_RUNNER',
      score: Math.floor(scoringStateRef.current.score),
      combo: scoringStateRef.current.combo,
      tagColor: selfTagColorRef.current,
      role: playerRoleRef.current,
      isSelf: true,
      isBot: false,
      isHost: isHostRef.current,
      passiveMode: playerStateRef.current.passiveMode,
      bustedOut: isSpectatingRef.current || copsRobbersRef.current.robberHp <= 0,
      crownHoldSec: crownHoldSecRef.current,
      busts: copsRobbersRef.current.busts,
      evasions: copsRobbersRef.current.evasions,
      zMeters: playerStateRef.current.z,
    });

    entries.sort((a, b) => {
      if (mode === 'crown_tag') {
        const holdDiff = (b.crownHoldSec ?? 0) - (a.crownHoldSec ?? 0);
        if (Math.abs(holdDiff) > 0.05) return holdDiff;
        return b.score - a.score;
      }
      if (isCrMode) {
        const aOut = a.bustedOut ? 1 : 0;
        const bOut = b.bustedOut ? 1 : 0;
        if (aOut !== bOut) return aOut - bOut;
        if (a.role === 'cop' && b.role === 'cop') {
          if ((b.busts ?? 0) !== (a.busts ?? 0)) return (b.busts ?? 0) - (a.busts ?? 0);
        }
        const statA = a.role === 'cop' ? (a.busts ?? 0) * 1500 : (a.evasions ?? 0) * 1500;
        const statB = b.role === 'cop' ? (b.busts ?? 0) * 1500 : (b.evasions ?? 0) * 1500;
        if (statB !== statA) return statB - statA;
        return b.score - a.score;
      }
      if (mode === 'sprint') {
        const distDiff = (b.zMeters ?? 0) - (a.zMeters ?? 0);
        if (Math.abs(distDiff) > 1) return distDiff;
        return b.score - a.score;
      }
      return b.score - a.score;
    });
    return entries;
  }, []);

  const resetRunState = useCallback(
    (spawnZ: number = 0, spawnX: number = 0, spawnSpeedKmh?: number, keepSyncedTraffic: boolean = false) => {
      const best = Math.max(scoringStateRef.current.bestScore, loadBestScore());
      const p = createInitialPlayerState();
      p.z = spawnZ;
      p.x = spawnX;
      if (typeof spawnSpeedKmh === 'number' && Number.isFinite(spawnSpeedKmh)) {
        p.speedKmh = Math.max(0, Math.min(280, spawnSpeedKmh));
        if (p.speedKmh < 10) {
          p.gear = 1;
          p.rpm = 1.2;
        }
      } else {
        // Hold W / GAS to accelerate: live runs always start stationary at 0 MPH
        p.speedKmh = 0;
        p.gear = 1;
        p.rpm = 1.2;
      }
      p.sirenOn = playerRoleRef.current === 'cop';
      playerStateRef.current = p;

      launchCountdownSecRef.current =
        settingsRef.current.startType === 'standing' && typeof spawnSpeedKmh !== 'number' ? 3.5 : 0;

      const s = createInitialScoringState(best);
      s.nextSpeedTrapZ = spawnZ + 420;
      scoringStateRef.current = s;

      if (!keepSyncedTraffic) {
        syncedTrafficRef.current = [];
        lastSyncedTrafficAtRef.current = 0;
        seedInitialTraffic(
          trafficStateRef.current,
          spawnZ,
          settingsRef.current.density,
          Math.random,
          settingsRef.current.mapId,
          settingsRef.current.trafficSpeed,
          {
            roadSplitsEnabled: settingsRef.current.roadSplitsEnabled,
            constructionZonesEnabled: settingsRef.current.constructionZonesEnabled,
          },
          settingsRef.current.oncomingTraffic
        );
      }
      popupsRef.current = [];
      runSecondsRef.current = 0;
      remainingSecRef.current = GAME_MODES[settingsRef.current.gameMode].durationSec;
      traumaRef.current = 0;
      hitstopRef.current = 0;
      speedTrapFlashRef.current = 0;
      copsRobbersRef.current = {
        bustProgress: 0,
        robberHp: 100,
        closestCopDist: 999,
        targetName: '',
        isBeingBusted: false,
        busts: 0,
        evasions: 0,
        headstartRemainingSec:
          settingsRef.current.gameMode === 'cops_robbers_pvp'
            ? PVP_COP_HEADSTART_SEC
            : settingsRef.current.gameMode === 'cops_robbers'
              ? AI_COP_HEADSTART_SEC
              : 0,
        copPlayerName: copsRobbersRef.current.copPlayerName,
        bustedByName: '',
        heatLevel: 1,
        heatProgress: 0,
        heatCooling: false,
        heliActive: false,
        heliSpotZ: 0,
        heliLockedOn: false,
        isSpectating: false,
        spectateTargetName: '',
      };
      isSpectatingRef.current = false;
      spectateTargetIdRef.current = '';
      heliActiveRef.current = false;
      heliSpotXRef.current = 0;
      heliSpotZRef.current = 0;
      heliLockPingAtRef.current = 0;
      empPulseAlphaRef.current = 0;
      activeMapIdRef.current = settingsRef.current.mapId;
      activeForkBranchRef.current = null;
      heartsRemainingRef.current = clampMaxHearts(settingsRef.current.maxHearts ?? 3);
      heartDamageCooldownRef.current = 0;
      spikeStripsRef.current = [];
      smokeCloudsRef.current = [];
      crossedTollGatesRef.current.clear();
      sceneRef.current?.clearSmashedTollGates();
      crownTagRef.current = { holderId: '', holderName: '', tagCooldownSec: 0, steals: 0 };
      crownHoldSecRef.current = 0;
      crownStealsRef.current = 0;
      globalPausedRef.current = false;
      globalPausedByRef.current = '';
      setGlobalPaused(false);
      setGlobalPausedBy('');
      overtakenRivalsRef.current.clear();
      keysPressedRef.current.clear();
      minimapDataRef.current.mapId = settingsRef.current.mapId;
      minimapDataRef.current.player = playerStateRef.current;
      minimapDataRef.current.npcs = trafficStateRef.current.npcs;
    },
    []
  );

  const launchPlaying = useCallback(
    (spawnZ: number = 0, spawnX: number = 0, spawnSpeedKmh?: number, keepSyncedTraffic: boolean = false) => {
      soundRef.current?.unlock();
      soundRef.current?.setCarModel(customizationRef.current.model);
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      resetRunState(spawnZ, spawnX, spawnSpeedKmh, keepSyncedTraffic);
      krillionStateRef.current = null;
      krillionShrimpRef.current = null;
      krillionNextAtRef.current = KRILLION_FIRST_DELAY_SEC;
      krillionRoundNumRef.current = 0;
      krillionBuffSecRef.current = 0;
      krillionPenaltySecRef.current = 0;
      catchUpHudRef.current = { active: false, bonusKmh: 0, gapMeters: 0 };
      setKrillionState(null);
      setKrillionFeedback(null);
      setJoinedWaitingInLobby(false);
      setLobbyModalMode(null);
      setGarageOpen(false);
      setRunSummary(null);
      phaseRef.current = 'playing';
      document.body.dataset.state = 'playing';
      setPhase('playing');
      mpRef.current?.sendLobbyState(false);
    },
    [resetRunState]
  );

  const startSoloGame = useCallback(() => {
    krillionTestBotRef.current = false;
    soloSetupOpenRef.current = false;
    pendingCreateRoomRef.current = true;
    isSoloRoomRef.current = true;
    setIsMultiplayerMatch(false);
    isHostRef.current = true;
    setIsHost(true);
    setUrlRoomParam(null);
    syncedTrafficRef.current = [];
    lastSyncedTrafficAtRef.current = 0;
    mpRef.current?.createLobby(
      playerNameRef.current || 'NIGHT_RUNNER',
      customizationRef.current.model,
      customizationRef.current,
      settingsRef.current,
      settingsRef.current.gameMode === 'cops_robbers'
        ? playerRoleRef.current === 'racer'
          ? 'robber'
          : playerRoleRef.current
        : undefined,
      undefined,
      true
    );
    launchPlaying(0);
  }, [launchPlaying]);

  const startKrillionTestSolo = useCallback(() => {
    soundRef.current?.unlock();
    const nextSettings: RoomSettings = { ...settingsRef.current, krillionEnabled: true };
    settingsRef.current = nextSettings;
    setRoomSettings(nextSettings);
    startSoloGame();
    krillionTestBotRef.current = true;
    krillionNextAtRef.current = 0.8;
  }, [startSoloGame]);

  const handleOpenSoloSetup = useCallback(() => {
    soundRef.current?.unlock();
    setLobbyError('');
    setGarageOpen(false);
    isHostRef.current = true;
    setIsHost(true);
    soloSetupOpenRef.current = true;
    setLobbyModalMode('solo');
  }, []);

  const handleOpenCreateLobby = useCallback(() => {
    soundRef.current?.unlock();
    setLobbyError('');
    setGarageOpen(false);
    setJoinedWaitingInLobby(false);
    isSoloRoomRef.current = false;
    setIsMultiplayerMatch(true);
    // Keep existing hosted room alive if returning from Title/Garage instead of kicking friends!
    if (
      wsConnectedRef.current &&
      isHostRef.current &&
      roomCodeRef.current &&
      !pendingCreateRoomRef.current
    ) {
      setLobbyModalMode('create');
      return;
    }
    pendingCreateRoomRef.current = true;
    syncedTrafficRef.current = [];
    lastSyncedTrafficAtRef.current = 0;
    setLobbyModalMode('create');
    mpRef.current?.createLobby(
      playerNameRef.current || 'NIGHT_RUNNER',
      customizationRef.current.model,
      customizationRef.current,
      settingsRef.current,
      settingsRef.current.gameMode === 'cops_robbers'
        ? playerRoleRef.current === 'racer'
          ? 'robber'
          : playerRoleRef.current
        : undefined,
      undefined,
      false
    );
  }, []);

  const handleOpenJoinLobby = useCallback(() => {
    soundRef.current?.unlock();
    setLobbyError('');
    setGarageOpen(false);
    setJoinedWaitingInLobby(false);
    setLobbyModalMode('join');
  }, []);

  const handleJoinLobbySubmit = useCallback((code: string, preferredRole: PlayerRole) => {
    soundRef.current?.unlock();
    setLobbyError('');
    isSoloRoomRef.current = false;
    setIsMultiplayerMatch(true);
    pendingCreateRoomRef.current = false;
    pendingJoinStartRef.current = true;
    mpRef.current?.connect(
      code,
      playerNameRef.current || 'NIGHT_RUNNER',
      customizationRef.current.model,
      {
        strict: true,
        customization: customizationRef.current,
        preferredRole,
      }
    );
  }, []);

  const handleCycleSpectator = useCallback((dir: -1 | 1) => {
    if (!isSpectatingRef.current) return;
    const candidates = remoteRacersRef.current.filter(
      (r) => r.id !== selfIdRef.current && !r.inLobby && !r.bustedOut && !r.isBot
    );
    const pool =
      candidates.length > 0
        ? candidates
        : remoteRacersRef.current.filter((r) => r.id !== selfIdRef.current && !r.inLobby && !r.bustedOut);
    if (pool.length === 0) return;
    const curIdx = pool.findIndex((r) => r.id === spectateTargetIdRef.current);
    const nextIdx = curIdx < 0 ? 0 : (curIdx + dir + pool.length) % pool.length;
    spectateTargetIdRef.current = pool[nextIdx].id;
  }, []);

  const triggerCopEmp = useCallback(() => {
    if (playerRoleRef.current !== 'cop' || isSpectatingRef.current) return;
    const p = playerStateRef.current;
    if (p.empCooldown > 0) return;
    soundRef.current?.unlock();
    p.empCooldown = COP_EMP_COOLDOWN_SEC;
    empPulseAlphaRef.current = 1.0;
    soundRef.current?.playEmpBlast();
    mpRef.current?.sendCopAbility('emp');
    scoringStateRef.current.activeBannerTitle = 'SIREN EMP DEPLOYED!';
    scoringStateRef.current.activeBannerSub = 'DISRUPTING NEARBY ROBBERS NOS';
    scoringStateRef.current.bannerTimer = 1.6;
  }, []);

  const triggerCopPitRam = useCallback(() => {
    if (playerRoleRef.current !== 'cop' || isSpectatingRef.current) return;
    const p = playerStateRef.current;
    if (p.pitRamCooldown > 0) return;
    soundRef.current?.unlock();
    p.pitRamCooldown = COP_PIT_RAM_COOLDOWN_SEC;
    p.pitRamTimer = COP_PIT_RAM_DURATION_SEC;
    soundRef.current?.playPitRamBurst();
    mpRef.current?.sendCopAbility('pit_ram');
    scoringStateRef.current.activeBannerTitle = 'PIT RAM BURST ACTIVE!';
    scoringStateRef.current.activeBannerSub = 'HEAVY RAM SURGE ENGAGED';
    scoringStateRef.current.bannerTimer = 1.6;
  }, []);

  const triggerRobberJammer = useCallback(() => {
    const mode = settingsRef.current.gameMode;
    if (
      (mode !== 'cops_robbers' && mode !== 'cops_robbers_pvp') ||
      playerRoleRef.current !== 'robber' ||
      isSpectatingRef.current
    ) {
      return;
    }
    const p = playerStateRef.current;
    if (p.jammerCooldown > 0) return;
    soundRef.current?.unlock();
    p.jammerCooldown = ROBBER_JAMMER_COOLDOWN_SEC;
    p.jammerTimer = ROBBER_JAMMER_DURATION_SEC;
    soundRef.current?.playJammerPulse();
    mpRef.current?.sendRobberAbility('jammer');
    scoringStateRef.current.activeBannerTitle = 'RADAR JAMMER ACTIVE!';
    scoringStateRef.current.activeBannerSub = `HELI LOCK BROKEN · RADAR HIDDEN (${ROBBER_JAMMER_DURATION_SEC}s)`;
    scoringStateRef.current.bannerTimer = 1.8;
  }, []);

  const triggerRobberSmoke = useCallback(() => {
    const mode = settingsRef.current.gameMode;
    if (
      (mode !== 'cops_robbers' && mode !== 'cops_robbers_pvp') ||
      playerRoleRef.current !== 'robber' ||
      isSpectatingRef.current
    ) {
      return;
    }
    const p = playerStateRef.current;
    if (p.smokeCooldown > 0) return;
    soundRef.current?.unlock();
    p.smokeCooldown = ROBBER_SMOKE_COOLDOWN_SEC;
    p.smokeTimer = ROBBER_SMOKE_DURATION_SEC;
    soundRef.current?.playSmokeDeploy();
    mpRef.current?.sendRobberAbility('smoke');
    scoringStateRef.current.activeBannerTitle = 'SMOKE SCREEN DEPLOYED!';
    scoringStateRef.current.activeBannerSub = 'BLINDING PURSUING UNITS BEHIND YOU';
    scoringStateRef.current.bannerTimer = 1.8;
  }, []);

  const handleToggleGlobalPause = useCallback(() => {
    if (!isHostRef.current || isSoloRoomRef.current) return;
    mpRef.current?.sendAdminGlobalPause(!globalPausedRef.current);
  }, []);

  const handleAdminReturnLobby = useCallback(() => {
    if (!isHostRef.current || isSoloRoomRef.current) return;
    keysPressedRef.current.clear();
    mpRef.current?.sendAdminReturnLobby();
  }, []);

  const handlePlayerReturnLobby = useCallback(() => {
    keysPressedRef.current.clear();
    mpRef.current?.sendPlayerReturnLobby();
    setJoinedWaitingInLobby(true);
    setLobbyModalMode('join');
    phaseRef.current = 'title';
    document.body.dataset.state = 'title';
    setPhase('title');
  }, []);

  const handleRoomSettingsPatch = useCallback((patch: Partial<RoomSettings>) => {
    if (!isHostRef.current) return;
    const next: RoomSettings = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    minimapDataRef.current.mapId = next.mapId;
    minimapDataRef.current.oncomingTraffic = next.oncomingTraffic;
    minimapDataRef.current.roadSplitsEnabled = next.roadSplitsEnabled;
    minimapDataRef.current.constructionZonesEnabled = next.constructionZonesEnabled;
    if (patch.gameMode === 'cops_robbers') {
      playerRoleRef.current = 'robber';
      setPlayerRole('robber');
      playerStateRef.current.sirenOn = false;
    } else if (patch.gameMode === 'cops_robbers_pvp') {
      copsRobbersRef.current.headstartRemainingSec = PVP_COP_HEADSTART_SEC;
    } else if (patch.gameMode) {
      playerRoleRef.current = 'racer';
      setPlayerRole('racer');
      playerStateRef.current.sirenOn = false;
    }
    if (patch.gameMode) {
      remainingSecRef.current = GAME_MODES[patch.gameMode].durationSec;
    }
    setRoomSettings(next);
    if (!soloSetupOpenRef.current) {
      mpRef.current?.sendRoomSettings(patch);
    }
  }, []);

  const handleRoleChange = useCallback((role: PlayerRole) => {
    playerRoleRef.current = role;
    setPlayerRole(role);
    playerStateRef.current.sirenOn = role === 'cop';
    mpRef.current?.sendRoleChange(role);
  }, []);

  const finishRun = useCallback(
    (opts?: { outcome?: RunSummary['outcome']; bustedByName?: string }) => {
      const p = playerStateRef.current;
      const s = scoringStateRef.current;
      const outcome = opts?.outcome ?? 'complete';
      const mode = settingsRef.current.gameMode;

      // Award a Lead Distance Finish Bonus when ahead of rivals in Sprint / Competitive
      let leadBonusPts = 0;
      if (outcome === 'complete' && (mode === 'sprint' || mode === 'competitive')) {
        const rivals = remoteRacersRef.current.filter(
          (r) => r.id !== selfIdRef.current && !r.inLobby && !r.isCopUnit
        );
        if (rivals.length > 0) {
          const bestRivalZ = Math.max(...rivals.map((r) => r.z));
          const leadMeters = p.z - bestRivalZ;
          if (leadMeters > 20) {
            leadBonusPts = Math.min(18000, Math.round(2500 + leadMeters * 4));
            s.score += leadBonusPts;
            s.bestScore = Math.max(s.bestScore, s.score);
          }
        }
      }

      const lb = buildLeaderboard();
      const selfIdx = lb.findIndex((e) => e.isSelf);
      saveBestScore(s.bestScore);
      setRunSummary({
        score: s.score,
        bestScore: s.bestScore,
        maxCombo: s.maxCombo,
        closeCalls: s.closeCalls,
        laneCuts: s.laneCuts,
        collisions: s.collisions,
        distanceKm: p.distanceKm,
        topSpeedKmh: p.topSpeedKmh,
        elapsedSeconds: runSecondsRef.current,
        rank: selfIdx >= 0 ? selfIdx + 1 : 1,
        totalRacers: Math.max(1, lb.length),
        gameMode: mode,
        bustsCount: copsRobbersRef.current.busts,
        evasionsCount: copsRobbersRef.current.evasions,
        crownHoldSec: Math.round(crownHoldSecRef.current),
        crownSteals: crownStealsRef.current,
        leadBonusPts,
        outcome,
        bustedByName: opts?.bustedByName,
      });
      phaseRef.current = 'gameover';
      document.body.dataset.state = 'gameover';
      setPhase('gameover');
    },
    [buildLeaderboard]
  );

  const toggleHazards = useCallback(() => {
    soundRef.current?.unlock();
    playerStateRef.current.hazardsOn = !playerStateRef.current.hazardsOn;
  }, []);

  const toggleCameraMode = useCallback(() => {
    setCameraMode((prev) => {
      const next: CameraMode = prev === 'chase' ? 'cockpit' : 'chase';
      cameraModeRef.current = next;
      return next;
    });
  }, []);

  const cycleWeather = useCallback(() => {
    if (!isHostRef.current) return;
    const idx = WEATHER_ORDER.indexOf(settingsRef.current.weather);
    const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
    handleRoomSettingsPatch({ weather: next });
  }, [handleRoomSettingsPatch]);

  const cycleDensity = useCallback(() => {
    if (!isHostRef.current) return;
    const idx = DENSITY_ORDER.indexOf(settingsRef.current.density);
    const next = DENSITY_ORDER[(idx + 1) % DENSITY_ORDER.length];
    handleRoomSettingsPatch({ density: next });
  }, [handleRoomSettingsPatch]);

  const cycleCarLive = useCallback(() => {
    // Strictly disabled in Multiplayer matches!
    if (!isSoloRoomRef.current || !settingsRef.current.allowCarSwitch) return;
    const filter = settingsRef.current.carClassFilter;
    const allowed = ALL_CAR_MODELS.filter((m) =>
      filter === 'open' ? true : PLAYER_CAR_PRESETS[m].carClass === filter
    );
    if (allowed.length === 0) return;
    setCustomization((prev) => {
      const idx = allowed.indexOf(prev.model);
      const nextModel = allowed[(idx + 1) % allowed.length];
      const preset = PLAYER_CAR_PRESETS[nextModel];
      const next: PlayerCarCustomization = {
        ...prev,
        model: nextModel,
        paintHex: preset.bodyHex,
        accentHex: preset.accentHex,
      };
      customizationRef.current = next;
      scoringStateRef.current.activeBannerTitle = `CAR SWAPPED: ${preset.name}`;
      scoringStateRef.current.activeBannerSub = preset.subtitle.toUpperCase();
      scoringStateRef.current.bannerTimer = 1.6;
      return next;
    });
  }, []);

  const lastUnderglowHexRef = useRef<string>(
    customization.underglowHex && customization.underglowHex !== 'none'
      ? customization.underglowHex
      : '#38bdf8'
  );
  if (customization.underglowHex && customization.underglowHex !== 'none') {
    lastUnderglowHexRef.current = customization.underglowHex;
  }

  const togglePassiveMode = useCallback(() => {
    // Strictly disabled in Multiplayer matches!
    if (!isSoloRoomRef.current || !settingsRef.current.passiveModeAllowed) return;
    playerStateRef.current.passiveMode = !playerStateRef.current.passiveMode;
    scoringStateRef.current.activeBannerTitle = playerStateRef.current.passiveMode
      ? 'PASSIVE GHOST MODE ON'
      : 'PASSIVE GHOST MODE OFF';
    scoringStateRef.current.activeBannerSub = playerStateRef.current.passiveMode
      ? 'NO TRAFFIC COLLISIONS · CRUISING SAFE'
      : 'FULL SOLID COLLISIONS RESTORED';
    scoringStateRef.current.bannerTimer = 1.6;
  }, []);

  const toggleSiren = useCallback(() => {
    if (playerRoleRef.current !== 'cop') return;
    soundRef.current?.unlock();
    playerStateRef.current.sirenOn = !playerStateRef.current.sirenOn;
  }, []);

  const toggleUnderglow = useCallback(() => {
    setCustomization((prev) => {
      const currentlyOn = prev.underglowHex !== 'none';
      const restored = lastUnderglowHexRef.current || '#38bdf8';
      const next: PlayerCarCustomization = currentlyOn
        ? { ...prev, underglowHex: 'none', interiorNeonOn: false }
        : { ...prev, underglowHex: restored, interiorNeonHex: restored, interiorNeonOn: true };
      customizationRef.current = next;
      return next;
    });
  }, []);

  const toggleInteriorNeon = useCallback(() => {
    setCustomization((prev) => {
      const next = { ...prev, interiorNeonOn: !prev.interiorNeonOn };
      customizationRef.current = next;
      return next;
    });
  }, []);

  const toggleDrivetrain = useCallback(() => {
    // Strictly disabled in Multiplayer matches!
    if (!isSoloRoomRef.current) return;
    setCustomization((prev) => {
      const nextDrivetrain = prev.drivetrain === 'AWD' ? 'RWD' : 'AWD';
      const next: PlayerCarCustomization = { ...prev, drivetrain: nextDrivetrain };
      customizationRef.current = next;
      scoringStateRef.current.activeBannerTitle = `DRIVETRAIN: ${nextDrivetrain}`;
      scoringStateRef.current.activeBannerSub =
        nextDrivetrain === 'AWD' ? 'MAXIMUM GRIP & ACCEL' : 'HIGHER TOP SPEED & DRIFT';
      scoringStateRef.current.bannerTimer = 1.5;
      return next;
    });
  }, []);

  const toggleMute = useCallback(() => {
    soundRef.current?.unlock();
    setMuted((prev) => {
      const next = !prev;
      soundRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const togglePause = useCallback(() => {
    setPhase((prev) => {
      if (prev === 'playing') {
        keysPressedRef.current.clear();
        return 'paused';
      }
      if (prev === 'paused') {
        keysPressedRef.current.clear();
        return 'playing';
      }
      return prev;
    });
  }, []);

  const handleTouchInput = useCallback(
    (key: MobileTouchKey, pressed: boolean) => {
      soundRef.current?.unlock();
      touchInputRef.current[key] = pressed;
    },
    []
  );

  const handleSteerAxis = useCallback((axis: number) => {
    soundRef.current?.unlock();
    touchInputRef.current.steerAxis = Math.max(-1, Math.min(1, axis));
  }, []);

  // Unified Keyboard Input Hub
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA';

      if (phaseRef.current === 'title') {
        if (
          !isTyping &&
          !lobbyModalOpenRef.current &&
          !garageOpenRef.current &&
          (e.code === 'Enter' || e.code === 'Space')
        ) {
          e.preventDefault();
          startSoloGame();
        }
        return;
      }

      if (isTyping) return;

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (!e.repeat && (phaseRef.current === 'playing' || phaseRef.current === 'paused')) {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (e.code === 'KeyM' && !e.repeat) {
        toggleMute();
        return;
      }
      if (e.code === 'KeyH' && !e.repeat && (phaseRef.current === 'playing' || phaseRef.current === 'paused')) {
        handleGraphicsPatch({ minimalHud: !Boolean(graphicsRef.current.minimalHud) });
        return;
      }
      if (e.code === 'KeyV' && !e.repeat) {
        cycleWeather();
        return;
      }
      if (e.code === 'KeyT' && !e.repeat) {
        cycleDensity();
        return;
      }

      if (phaseRef.current === 'playing') {
        // Spectator camera switching with A/D or Left/Right arrows!
        if (isSpectatingRef.current && !e.repeat) {
          if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
            e.preventDefault();
            handleCycleSpectator(-1);
            return;
          }
          if (e.code === 'KeyD' || e.code === 'ArrowRight') {
            e.preventDefault();
            handleCycleSpectator(1);
            return;
          }
        }
        if (e.code === 'KeyC' && !e.repeat) {
          toggleCameraMode();
          return;
        }
        if (e.code === 'KeyG' && !e.repeat && isSoloRoomRef.current) {
          cycleCarLive();
          return;
        }
        if (e.code === 'KeyB' && !e.repeat && isSoloRoomRef.current) {
          togglePassiveMode();
          return;
        }
        if (e.code === 'KeyX' && !e.repeat && isSoloRoomRef.current) {
          toggleDrivetrain();
          return;
        }
        if (e.code === 'KeyK' && !e.repeat) {
          toggleSiren();
          return;
        }
        if (e.code === 'Digit1' && !e.repeat) {
          if (playerRoleRef.current === 'cop') {
            triggerCopEmp();
          } else {
            triggerRobberJammer();
          }
          return;
        }
        if (e.code === 'Digit2' && !e.repeat) {
          if (playerRoleRef.current === 'cop') {
            triggerCopPitRam();
          } else {
            triggerRobberSmoke();
          }
          return;
        }
        if (e.code === 'KeyE' && !e.repeat && playerRoleRef.current === 'cop') {
          triggerCopEmp();
          return;
        }
        if (e.code === 'KeyR' && !e.repeat) {
          if (playerRoleRef.current === 'cop') {
            triggerCopPitRam();
            return;
          }
          if (isSoloRoomRef.current) {
            resetRunState(0);
            return;
          }
        }
        if (e.code === 'KeyJ' && !e.repeat) {
          const curMode = settingsRef.current.gameMode;
          if (
            (curMode === 'cops_robbers' || curMode === 'cops_robbers_pvp') &&
            playerRoleRef.current === 'robber'
          ) {
            triggerRobberJammer();
          }
          return;
        }
        if (
          e.code === 'ArrowUp' ||
          e.code === 'ArrowDown' ||
          e.code === 'ArrowLeft' ||
          e.code === 'ArrowRight' ||
          e.code === 'Space'
        ) {
          e.preventDefault();
        }
        soundRef.current?.unlock();
        keysPressedRef.current.add(e.code);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.code);
    };

    const clearInputs = () => {
      keysPressedRef.current.clear();
      touchInputRef.current.throttle = false;
      touchInputRef.current.left = false;
      touchInputRef.current.right = false;
      touchInputRef.current.steerAxis = 0;
      touchInputRef.current.boost = false;
      touchInputRef.current.brake = false;
      touchInputRef.current.handbrake = false;
      touchInputRef.current.highBeams = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', clearInputs);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', clearInputs);
    };
  }, [
    cycleCarLive,
    cycleDensity,
    cycleWeather,
    handleCycleSpectator,
    handleGraphicsPatch,
    resetRunState,
    startSoloGame,
    toggleCameraMode,
    toggleDrivetrain,
    toggleMute,
    togglePassiveMode,
    togglePause,
    toggleSiren,
    triggerCopEmp,
    triggerCopPitRam,
    triggerRobberJammer,
    triggerRobberSmoke,
  ]);

  // Mount Three.js scene, WebSocket multiplayer, Audio, and Main Simulation Loop ONCE
  useEffect(() => {
    const mountEl = webglMountRef.current;
    const overlayEl = overlayCanvasRef.current;
    if (!mountEl || !overlayEl) return;

    seedInitialTraffic(
      trafficStateRef.current,
      0,
      settingsRef.current.density,
      Math.random,
      settingsRef.current.mapId,
      settingsRef.current.trafficSpeed,
      {
        roadSplitsEnabled: settingsRef.current.roadSplitsEnabled,
        constructionZonesEnabled: settingsRef.current.constructionZonesEnabled,
      },
      settingsRef.current.oncomingTraffic
    );

    const sound = new SoundEngine();
    sound.setCarModel(customizationRef.current.model);
    soundRef.current = sound;

    const scene = new ShutoScene(
      mountEl,
      overlayEl,
      customizationRef.current.model,
      settingsRef.current.weather,
      graphicsRef.current.resolution,
      Boolean(graphicsRef.current.antialiasing)
    );
    sceneRef.current = scene;
    startBackgroundGlbDeviceCache(() => phaseRef.current !== 'playing');

    const mp = new MultiplayerClient({
      onConnectionChange: (connected) => {
        wsConnectedRef.current = connected;
        setWsConnected(connected);
      },
      onPingUpdate: (ping) => {
        pingMsRef.current = ping;
      },
      onWelcome: (info) => {
        pendingCreateRoomRef.current = false;
        selfIdRef.current = info.clientId;
        selfSlotRef.current = info.slot;
        selfTagColorRef.current = info.tagColor;
        roomCodeRef.current = info.roomCode;
        isHostRef.current = info.isHost;
        playerRoleRef.current = info.role;
        playerStateRef.current.sirenOn = info.role === 'cop';
        minimapDataRef.current.selfId = info.clientId;

        setRoomCode(info.roomCode);
        setIsHost(info.isHost);
        setPlayerRole(info.role);
        setRoomPhaseState(info.roomPhase);
        setLobbyError('');

        if (info.roomCode && info.roomCode !== 'SHUTO-01') {
          setUrlRoomParam(info.roomCode);
        }

        if (info.settings && !soloSetupOpenRef.current) {
          settingsRef.current = info.settings;
          minimapDataRef.current.mapId = info.settings.mapId;
          minimapDataRef.current.oncomingTraffic = info.settings.oncomingTraffic;
          minimapDataRef.current.roadSplitsEnabled = info.settings.roadSplitsEnabled;
          minimapDataRef.current.constructionZonesEnabled = info.settings.constructionZonesEnabled;
          setRoomSettings(info.settings);
        }

        if (pendingJoinStartRef.current) {
          pendingJoinStartRef.current = false;
          if (info.roomPhase === 'lobby' && !info.isHost) {
            setJoinedWaitingInLobby(true);
            setLobbyModalMode('join');
          } else {
            launchPlaying(info.spawnZ || 0, info.spawnX || 0, info.spawnSpeedKmh, true);
          }
        }
      },
      onRoomLaunch: (info) => {
        if (soloSetupOpenRef.current) return;
        settingsRef.current = info.settings;
        minimapDataRef.current.mapId = info.settings.mapId;
        minimapDataRef.current.oncomingTraffic = info.settings.oncomingTraffic;
        minimapDataRef.current.roadSplitsEnabled = info.settings.roadSplitsEnabled;
        minimapDataRef.current.constructionZonesEnabled = info.settings.constructionZonesEnabled;
        setRoomSettings(info.settings);
        setRoomPhaseState('racing');
        const me = info.racers.find((r) => r.id === selfIdRef.current);
        if (me && me.role) {
          playerRoleRef.current = me.role;
          setPlayerRole(me.role);
        }
        if (info.traffic.length > 0) {
          syncedTrafficRef.current = info.traffic;
          lastSyncedTrafficAtRef.current = performance.now();
          reconcileSyncedTraffic(
            trafficStateRef.current,
            info.traffic,
            1 / 60,
            0,
            info.settings.mapId
          );
        }
        launchPlaying(info.spawnZ || 0, info.spawnX || 0, info.spawnSpeedKmh, true);
        launchCountdownSecRef.current = Number(info.countdownRemainingSec || 0);
      },
      onReturnedToLobby: (info) => {
        keysPressedRef.current.clear();
        isSpectatingRef.current = false;
        spectateTargetIdRef.current = '';
        globalPausedRef.current = false;
        globalPausedByRef.current = '';
        setGlobalPaused(false);
        setGlobalPausedBy('');
        settingsRef.current = info.settings;
        minimapDataRef.current.mapId = info.settings.mapId;
        minimapDataRef.current.oncomingTraffic = info.settings.oncomingTraffic;
        minimapDataRef.current.roadSplitsEnabled = info.settings.roadSplitsEnabled;
        minimapDataRef.current.constructionZonesEnabled = info.settings.constructionZonesEnabled;
        setRoomSettings(info.settings);
        const nowHost = info.hostId === selfIdRef.current;
        isHostRef.current = nowHost;
        setIsHost(nowHost);
        setRoomPhaseState('lobby');
        setJoinedWaitingInLobby(!nowHost);
        setLobbyModalMode(nowHost ? 'create' : 'join');
        phaseRef.current = 'title';
        document.body.dataset.state = 'title';
        setPhase('title');
      },
      onEmpHit: (info) => {
        const p = playerStateRef.current;
        p.empDisabledTimer = Math.max(p.empDisabledTimer, info.durationSec);
        p.speedKmh = Math.max(95, p.speedKmh - 16);
        p.isBoosting = false;
        empPulseAlphaRef.current = 0.85;
        traumaRef.current = Math.min(1, traumaRef.current + 0.4);
        sound.playEmpBlast();
        scoringStateRef.current.activeBannerTitle = `SIREN EMP HIT BY ${info.byName}!`;
        scoringStateRef.current.activeBannerSub = `NOS DISABLED FOR ${info.durationSec.toFixed(1)}s`;
        scoringStateRef.current.bannerTimer = 2.2;
      },
      onTeleported: (info) => {
        const p = playerStateRef.current;
        p.x = info.x;
        p.z = info.z;
        p.vx = 0;
        p.yaw = 0;
        p.speedKmh = info.speedKmh;
        p.hitCooldown = 0.75;
        scoringStateRef.current.activeBannerTitle = 'WARPED TO PACK!';
        scoringStateRef.current.activeBannerSub = 'BACK IN FORMATION';
        scoringStateRef.current.bannerTimer = 1.6;
      },
      onKrillionFeedback: (info) => {
        setKrillionFeedback(info);
      },
      onKrillionOutcome: (info) => {
        const p = playerStateRef.current;
        const s = scoringStateRef.current;
        if (info.outcome === 'buff_major') {
          krillionBuffSecRef.current = 8.5;
          krillionPenaltySecRef.current = 0;
          p.nos = p.maxNos * 1.5;
          s.score += 2500;
          if (settingsRef.current.heartsEnabled) {
            heartsRemainingRef.current = Math.min(
              clampMaxHearts(settingsRef.current.maxHearts ?? 3),
              heartsRemainingRef.current + 1
            );
          }
          s.activeBannerTitle = 'KRILLION WINNER!';
          s.activeBannerSub = 'OVERDRIVE + FULL NOS + 2,500 PTS';
          s.bannerTimer = 3.2;
        } else if (info.outcome === 'buff_minor') {
          krillionBuffSecRef.current = 4.5;
          krillionPenaltySecRef.current = 0;
          p.nos = Math.min(p.maxNos * 1.3, p.nos + p.maxNos * 0.45);
          s.score += 1000;
          s.activeBannerTitle = 'PUFFER SURVIVED!';
          s.activeBannerSub = `${info.winnerName} WON · +45% NOS & +1,000 PTS`;
          s.bannerTimer = 2.8;
        } else if (info.outcome === 'penalty') {
          krillionPenaltySecRef.current = 4.5;
          krillionBuffSecRef.current = 0;
          p.nos = Math.min(p.nos, 10);
          s.activeBannerTitle = 'PUFFERED!';
          s.activeBannerSub = '-22 KM/H PENALTY FOR 4.5S';
          s.bannerTimer = 3.0;
        }
      },
      onLobbyError: (message) => {
        pendingCreateRoomRef.current = false;
        pendingJoinStartRef.current = false;
        setJoinedWaitingInLobby(false);
        setLobbyError(message);
      },
      onSettingsUpdate: (settings, hostId) => {
        if (soloSetupOpenRef.current || pendingCreateRoomRef.current) return;
        settingsRef.current = settings;
        minimapDataRef.current.mapId = settings.mapId;
        minimapDataRef.current.oncomingTraffic = settings.oncomingTraffic;
        minimapDataRef.current.roadSplitsEnabled = settings.roadSplitsEnabled;
        minimapDataRef.current.constructionZonesEnabled = settings.constructionZonesEnabled;
        setRoomSettings(settings);
        const nowHost = hostId === selfIdRef.current;
        isHostRef.current = nowHost;
        setIsHost(nowHost);
      },
      onSessionMeta: (meta) => {
        if (!isSoloRoomRef.current) {
          const prevActive = Boolean(krillionStateRef.current?.active);
          const nextKr = meta.krillionState ?? null;
          krillionStateRef.current = nextKr;
          krillionShrimpRef.current = meta.krillionShrimp ?? null;
          setKrillionState(nextKr);
          if (!prevActive && nextKr?.active) {
            setKrillionFeedback(null);
          }
        }
        if (GAME_MODES[settingsRef.current.gameMode].durationSec > 0) {
          remainingSecRef.current = meta.remainingSec;
        }
        launchCountdownSecRef.current = Math.max(0, meta.countdownRemainingSec ?? 0);
        crewStateRef.current = meta.crewState;
        copsRobbersRef.current.headstartRemainingSec = meta.headstartRemainingSec ?? 0;
        copsRobbersRef.current.heatLevel = meta.heatLevel ?? 1;
        copsRobbersRef.current.heatProgress = meta.heatProgress ?? 0;
        copsRobbersRef.current.heatCooling = Boolean(meta.heatCooling);
        copsRobbersRef.current.heliActive = Boolean(meta.heliActive);
        copsRobbersRef.current.heliSpotZ = meta.heliSpotZ ?? 0;
        heliActiveRef.current = Boolean(meta.heliActive);
        heliSpotXRef.current = meta.heliSpotX ?? 0;
        heliSpotZRef.current = meta.heliSpotZ ?? playerStateRef.current.z;
        if (meta.copPlayerName !== undefined) {
          copsRobbersRef.current.copPlayerName = meta.copPlayerName;
        }
        if (meta.spikeStrips) {
          spikeStripsRef.current = meta.spikeStrips;
        }
        if (meta.smokeClouds) {
          smokeCloudsRef.current = meta.smokeClouds;
        }
        if (meta.crownTag) {
          crownTagRef.current = meta.crownTag;
        }
        if (meta.globalPaused !== globalPausedRef.current || meta.globalPausedBy !== globalPausedByRef.current) {
          globalPausedRef.current = Boolean(meta.globalPaused);
          globalPausedByRef.current = meta.globalPausedBy || '';
          setGlobalPaused(Boolean(meta.globalPaused));
          setGlobalPausedBy(meta.globalPausedBy || '');
        }
      },
      onRoomEvent: (ev) => {
        scoringStateRef.current.activeBannerTitle = ev.message;
        scoringStateRef.current.activeBannerSub =
          ev.kind === 'bust'
            ? ev.convertedToCop
              ? 'SWITCHED TO KEISHICHO INTERCEPTOR SIDE!'
              : ev.spectateMode
                ? 'SPECTATING REMAINING PLAYERS (A/D TO SWITCH)'
                : 'KEISHICHO INTERCEPTOR BUST!'
            : ev.kind === 'evade'
              ? 'OUTRAN KEISHICHO PATROL!'
              : ev.kind === 'crown_steal'
                ? 'HOLD THE CROWN AT HIGH SPEED TO SCORE!'
                : ev.kind === 'pvp_round_over'
                  ? 'NEW ROUND STARTING!'
                  : ev.kind === 'crew_crash'
                    ? 'CREW MULTIPLIER RESET TO x1.0!'
                    : 'EXPRESSWAY BROADCAST';
        scoringStateRef.current.bannerTimer = 2.8;

        if (ev.kind === 'crown_steal') {
          sound.playCrownSteal();
          if (ev.newHolderId === selfIdRef.current) {
            crownStealsRef.current += 1;
            scoringStateRef.current.score += 650;
          }
        }

        if (ev.kind === 'bust') {
          const wasMeBusted = ev.robberId === selfIdRef.current;
          const wasMeCop = ev.copId === selfIdRef.current;
          sound.playBustStinger(wasMeBusted);
          if (wasMeCop) {
            copsRobbersRef.current.busts += 1;
            scoringStateRef.current.bustsCount += 1;
            scoringStateRef.current.score += 3500;
          }
          if (wasMeBusted) {
            scoringStateRef.current.combo = 1.0;
            if (ev.mode === 'cops_robbers_pvp' && ev.convertedToCop) {
              playerRoleRef.current = 'cop';
              setPlayerRole('cop');
              playerStateRef.current.sirenOn = true;
              copsRobbersRef.current.robberHp = 100;
              copsRobbersRef.current.bustProgress = 0;
              copsRobbersRef.current.isBeingBusted = false;
              isSpectatingRef.current = false;
              scoringStateRef.current.activeBannerTitle = 'BUSTED! YOU ARE NOW A COP!';
              scoringStateRef.current.activeBannerSub =
                typeof ev.remainingRobbers === 'number' && ev.remainingRobbers > 0
                  ? `HUNT THE ${ev.remainingRobbers} REMAINING ROBBER${ev.remainingRobbers > 1 ? 'S' : ''}!`
                  : 'ROUND ENDING...';
            } else if (ev.spectateMode) {
              // Caught in PvP Spectate mode or Multiplayer AI C&R -> seamlessly spectate surviving players!
              isSpectatingRef.current = true;
              copsRobbersRef.current.robberHp = 0;
              copsRobbersRef.current.bustProgress = 100;
              copsRobbersRef.current.isBeingBusted = false;
              copsRobbersRef.current.bustedByName = ev.copName || 'KEISHICHO PATROL';
              const survivor = remoteRacersRef.current.find(
                (r) => r.id !== selfIdRef.current && !r.inLobby && !r.bustedOut && !r.isBot
              );
              if (survivor) {
                spectateTargetIdRef.current = survivor.id;
              }
            } else {
              copsRobbersRef.current.robberHp = 0;
              copsRobbersRef.current.bustProgress = 100;
              copsRobbersRef.current.isBeingBusted = true;
              copsRobbersRef.current.bustedByName = ev.copName || 'KEISHICHO PATROL';
              if (phaseRef.current === 'playing') {
                finishRun({
                  outcome: 'busted',
                  bustedByName: ev.copName || 'KEISHICHO PATROL',
                });
              }
            }
          } else {
            copsRobbersRef.current.bustProgress = 0;
          }
        } else if (ev.kind === 'evade') {
          if (ev.robberId === selfIdRef.current) {
            copsRobbersRef.current.evasions += 1;
            scoringStateRef.current.score += 1500;
            copsRobbersRef.current.isBeingBusted = false;
          }
        } else if (ev.kind === 'pvp_round_over') {
          isSpectatingRef.current = false;
          spectateTargetIdRef.current = '';
          copsRobbersRef.current.robberHp = 100;
          copsRobbersRef.current.bustProgress = 0;
          copsRobbersRef.current.isBeingBusted = false;
          copsRobbersRef.current.headstartRemainingSec = PVP_COP_HEADSTART_SEC;
        } else if (ev.kind === 'crew_crash') {
          scoringStateRef.current.combo = 1.0;
          scoringStateRef.current.speedCombo = 1.0;
        }
      },
      onRammed: (info) => {
        const p = playerStateRef.current;
        if (p.passiveMode) return;
        const attacker = remoteRacersRef.current.find((r) => r.name === info.byName && !r.inLobby);
        if (attacker && (Math.abs(attacker.x - p.x) > 2.65 || Math.abs(attacker.z - p.z) > 6.4)) {
          return;
        }
        p.vx += info.pushVx;
        p.speedKmh = Math.max(82, p.speedKmh - info.speedDrop);
        p.scrapeSparks = Math.max(p.scrapeSparks, 0.45);
        p.tireSlip = Math.min(1, p.tireSlip + 0.45);
        traumaRef.current = Math.min(1, traumaRef.current + 0.65);
        sound.playRamImpact();
        scoringStateRef.current.activeBannerTitle = `RAMMED BY ${info.byName}!`;
        scoringStateRef.current.activeBannerSub = 'HOLD YOUR LINE!';
        scoringStateRef.current.bannerTimer = 1.5;
      },
      onRacersUpdate: (racers) => {
        remoteRacersRef.current = racers;
        minimapDataRef.current.remoteRacers = racers.filter((r) => !r.inLobby);
        const me = racers.find((r) => r.id === selfIdRef.current);
        if (me) {
          if (me.role && me.role !== playerRoleRef.current) {
            playerRoleRef.current = me.role;
            setPlayerRole(me.role);
            playerStateRef.current.sirenOn = me.role === 'cop';
          }
          if (typeof me.crownHoldSec === 'number') {
            crownHoldSecRef.current = me.crownHoldSec;
          }
          if (typeof me.hp === 'number') {
            copsRobbersRef.current.robberHp = me.hp;
            if (me.role !== 'cop') {
              copsRobbersRef.current.bustProgress = Math.round(Math.max(0, 100 - me.hp));
            }
          }
        }
        if (lobbyModalOpenRef.current) {
          setLobbyRacers(racers);
        }
      },
      onTrafficUpdate: (packets) => {
        if (pendingCreateRoomRef.current) return;
        syncedTrafficRef.current = packets;
        lastSyncedTrafficAtRef.current = performance.now();
      },
    });
    mpRef.current = mp;
    // IMPORTANT: Do NOT auto-create or auto-join any default lobby on boot!
    // Only connect automatically if opened with explicit URL test/mode params.
    const hasCustomInitParams = Boolean(initialModeParam || initialMapParam || initialRoleParam);
    if (hasCustomInitParams) {
      isSoloRoomRef.current = true;
      mp.createLobby(
        playerNameRef.current,
        customizationRef.current.model,
        customizationRef.current,
        settingsRef.current,
        playerRoleRef.current,
        undefined,
        true
      );
    }

    const resizeObserver = new ResizeObserver(() => {
      scene.resizeOverlay();
    });
    resizeObserver.observe(mountEl);

    let frameId = 0;
    let lastTime = performance.now();
    let lastHudPush = 0;
    let lastNetSend = 0;
    let cancelled = false;

    const tick = () => {
      if (cancelled) return;
      const now = performance.now();
      const targetFps = Math.max(
        30,
        Math.min(165, Math.round(graphicsRef.current.maxFps ?? 165))
      );
      // Frame-rate cap without coupling game time to FPS:
      // skipped frames leave `lastTime` untouched so the next executed frame
      // advances by the full real elapsed wall-clock `dt`.
      if (!scene.isSoftwareGl && targetFps < 165) {
        const minFrameMs = 1000 / targetFps;
        if (now - lastTime < minFrameMs - 2.5) {
          frameId = requestAnimationFrame(tick);
          return;
        }
      }
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.0005), 0.05);

      const curPhase = phaseRef.current;
      const player = playerStateRef.current;
      const scoring = scoringStateRef.current;
      const traffic = trafficStateRef.current;
      const activeSettings = settingsRef.current;
      const activeBuild = customizationRef.current;

      // Determine whether live physics should continue:
      // - In Solo: paused freezes everything.
      // - In Multiplayer: opening the Pause overlay does NOT pause your car — it keeps cruising straight!
      //   Only when Admin activates Global Freeze (`globalPausedRef.current`) does simulation freeze for everyone.
      const isMpLive = !isSoloRoomRef.current && wsConnectedRef.current && Boolean(roomCodeRef.current);
      const isGloballyFrozen = isMpLive && globalPausedRef.current;
      const isSimFrozen = isGloballyFrozen || (curPhase === 'paused' && !isMpLive);
      const isMpPausedCruise = isMpLive && curPhase === 'paused' && !isGloballyFrozen;

      if (!isSimFrozen) {
        elapsedSecRef.current += dt;
        traumaRef.current = Math.max(0, traumaRef.current - dt * 1.85);
        speedTrapFlashRef.current = Math.max(0, speedTrapFlashRef.current - dt * 2.8);
        lightningAlphaRef.current = Math.max(0, lightningAlphaRef.current - dt * 1.38);
        empPulseAlphaRef.current = Math.max(0, empPulseAlphaRef.current - dt * 1.45);

        // Thunder Storm branching lightning strikes + 3D sky flash + thunder rumble
        if (activeSettings.weather !== prevWeatherRef.current) {
          prevWeatherRef.current = activeSettings.weather;
          if (activeSettings.weather === 'thunder_storm') {
            nextLightningAtRef.current = elapsedSecRef.current + 0.35;
          }
        }
        if (activeSettings.weather === 'thunder_storm') {
          if (elapsedSecRef.current >= nextLightningAtRef.current) {
            lightningAlphaRef.current = 1.0;
            nextLightningAtRef.current = elapsedSecRef.current + 2.8 + Math.random() * 3.8;
            sound.playThunder();
          }
        }
      }

      if (curPhase === 'title') {
        if (garageOpenRef.current) {
          // Gentle turntable auto-spin in 3D Underground Showroom Bay!
          if (showroomAutoSpinRef.current && !showroomDragRef.current.active) {
            showroomYawRef.current += dt * 0.36;
          }
        } else {
          // Gentle autopilot weaving cruise on the live neon expressway
          let steerLeft = false;
          let steerRight = false;
          let blockedAhead = false;

          for (let i = 0; i < traffic.npcs.length; i++) {
            const npc = traffic.npcs[i];
            const dz = npc.z - player.z;
            if (dz > 4 && dz < 42 && Math.abs(npc.x - player.x) < 2.6) {
              blockedAhead = true;
              if (player.x > 3.0) steerLeft = true;
              else if (player.x < -3.0) steerRight = true;
              else if (npc.x >= player.x) steerLeft = true;
              else steerRight = true;
              break;
            }
          }
          if (!blockedAhead) {
            const targetX = Math.sin(elapsedSecRef.current * 0.45) * laneToX(3);
            if (targetX - player.x > 0.6) steerRight = true;
            if (targetX - player.x < -0.6) steerLeft = true;
          }

          stepPlayerPhysics(
            player,
            { throttle: true, brake: false, left: steerLeft, right: steerRight, boost: false },
            dt,
            elapsedSecRef.current,
            true,
            {
              physicsTier: activeSettings.physicsTier,
              drivetrain: activeBuild.drivetrain,
              mapId: activeSettings.mapId,
              antiCheeseShoulder: false,
              carModel: activeBuild.model,
              tuning: activeBuild.tuning,
              forceStock: activeSettings.tuneMode === 'stock',
              oncomingTraffic: activeSettings.oncomingTraffic,
              roadSplitsEnabled: activeSettings.roadSplitsEnabled,
              constructionZonesEnabled: activeSettings.constructionZonesEnabled,
            }
          );
          const demoHazardOpts = {
            roadSplitsEnabled: activeSettings.roadSplitsEnabled,
            constructionZonesEnabled: activeSettings.constructionZonesEnabled,
          };
          stepTrafficAI(traffic, player.z, activeSettings.density, dt, Math.random, player.speedKmh, player.x, false, {
            mapId: activeSettings.mapId,
            trafficPreset: activeSettings.trafficPreset,
            trafficSpeed: activeSettings.trafficSpeed,
            oncomingTraffic: activeSettings.oncomingTraffic,
            roadSplitsEnabled: activeSettings.roadSplitsEnabled,
            constructionZonesEnabled: activeSettings.constructionZonesEnabled,
            playerObstacles: [{ x: player.x, z: player.z, speedKmh: player.speedKmh }],
          });
          resolveSolidCollisions(
            player,
            traffic.npcs,
            activeSettings.mapId,
            activeSettings.oncomingTraffic,
            1.0,
            demoHazardOpts
          );
          minimapDataRef.current.npcs = traffic.npcs;
          minimapDataRef.current.oncomingTraffic = activeSettings.oncomingTraffic;
          minimapDataRef.current.roadSplitsEnabled = activeSettings.roadSplitsEnabled;
          minimapDataRef.current.constructionZonesEnabled = activeSettings.constructionZonesEnabled;
        }
      } else if ((curPhase === 'playing' || isMpPausedCruise) && !isGloballyFrozen) {
        if (hitstopRef.current > 0) {
          hitstopRef.current = Math.max(0, hitstopRef.current - dt);
        } else {
          if (launchCountdownSecRef.current > 0) {
            launchCountdownSecRef.current = Math.max(0, launchCountdownSecRef.current - dt);
          } else {
            runSecondsRef.current += dt;
          }
          const modeDuration = GAME_MODES[activeSettings.gameMode].durationSec;
          if (modeDuration > 0 && !wsConnectedRef.current && launchCountdownSecRef.current <= 0) {
            remainingSecRef.current = Math.max(0, modeDuration - runSecondsRef.current);
          }

          const isPvpCr = activeSettings.gameMode === 'cops_robbers_pvp';
          const isAnyCr = activeSettings.gameMode === 'cops_robbers' || isPvpCr;
          if (
            !wsConnectedRef.current &&
            launchCountdownSecRef.current <= 0 &&
            isPvpCr &&
            copsRobbersRef.current.headstartRemainingSec > 0
          ) {
            copsRobbersRef.current.headstartRemainingSec = Math.max(
              0,
              copsRobbersRef.current.headstartRemainingSec - dt
            );
          }

          const keys = keysPressedRef.current;
          const touch = touchInputRef.current;

          // If player opened Pause in live Multiplayer (without Admin Global Freeze), car keeps cruising straight!
          const input: PlayerInput =
            isMpPausedCruise || isSpectatingRef.current
              ? {
                  throttle: true,
                  brake: false,
                  left: false,
                  right: false,
                  boost: false,
                  handbrake: false,
                  highBeams: false,
                  lookLeft: false,
                  lookRight: false,
                }
              : {
                  throttle: keys.has('KeyW') || keys.has('ArrowUp') || touch.throttle,
                  brake: keys.has('KeyS') || keys.has('ArrowDown') || touch.brake,
                  left: keys.has('KeyA') || keys.has('ArrowLeft') || touch.left,
                  right: keys.has('KeyD') || keys.has('ArrowRight') || touch.right,
                  steerAxis:
                    Math.abs(touch.steerAxis) > 0.01 &&
                    !keys.has('KeyA') &&
                    !keys.has('KeyD') &&
                    !keys.has('ArrowLeft') &&
                    !keys.has('ArrowRight')
                      ? touch.steerAxis
                      : undefined,
                  boost: keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.boost,
                  handbrake: keys.has('Space') || touch.handbrake,
                  highBeams: keys.has('KeyF') || touch.highBeams,
                  lookLeft: keys.has('KeyQ'),
                  lookRight: keys.has('KeyE'),
                };

          const headstartFrozen =
            isPvpCr &&
            playerRoleRef.current === 'cop' &&
            copsRobbersRef.current.headstartRemainingSec > 0;
          const isPvpCopActive = isPvpCr && playerRoleRef.current === 'cop' && !headstartFrozen;

          // Strictly disable Ghost Mode in Multiplayer matches!
          if (!isSoloRoomRef.current && player.passiveMode) {
            player.passiveMode = false;
          }

          const activeHazardOpts = {
            roadSplitsEnabled: activeSettings.roadSplitsEnabled,
            constructionZonesEnabled: activeSettings.constructionZonesEnabled,
          };

          const currentMapId = activeMapIdRef.current;
          const prevPlayerZ = player.z;
          heartDamageCooldownRef.current = Math.max(0, heartDamageCooldownRef.current - dt);
          krillionBuffSecRef.current = Math.max(0, krillionBuffSecRef.current - dt);
          krillionPenaltySecRef.current = Math.max(0, krillionPenaltySecRef.current - dt);

          // Solo Krillion Puffer Party round ticker (8s turn-by-turn with CPU shrimp rival)
          if (
            isSoloRoomRef.current &&
            activeSettings.krillionEnabled &&
            curPhase === 'playing' &&
            launchCountdownSecRef.current <= 0
          ) {
            const kr = krillionStateRef.current;
            const selfKey = selfIdRef.current || 'local_self';
            if (kr && kr.active) {
              kr.remainingSec = Math.max(0, kr.remainingSec - dt);
              kr.turnRemainingSec = Math.max(0, kr.turnRemainingSec - dt);
              kr.questionRemainingSec = Math.max(
                0,
                (kr.questionRemainingSec ?? KRILLION_QUESTION_DURATION_SEC) - dt
              );

              const activeTurnScore = kr.scores.find((s) => s.id === kr.turnPlayerId);
              if (activeTurnScore?.isBot && kr.remainingSec > 0) {
                const q = getKrillionQuestionById(kr.questionId);
                if (q) {
                  if (krillionBotDraftRef.current.turnIndex !== kr.turnIndex) {
                    const pick = pickKrillionBotAnswer(q, kr.usedAnswers, Math.random);
                    krillionBotDraftRef.current = {
                      turnIndex: kr.turnIndex,
                      canonicalKey: pick?.canonicalKey ?? '',
                      display: pick?.display ?? '',
                      tier: pick?.tier ?? 'surface',
                      points: pick?.points ?? 100,
                      submitAtRemaining: 3.1 + Math.random() * 1.4,
                    };
                  }
                  const draft = krillionBotDraftRef.current;
                  if (draft.display) {
                    const totalTypeWindow = Math.max(0.5, kr.turnTotalSec - draft.submitAtRemaining);
                    const elapsedInTurn = Math.max(0, kr.turnTotalSec - kr.turnRemainingSec);
                    const progress = Math.min(1, elapsedInTurn / totalTypeWindow);
                    const charCount = Math.max(1, Math.floor(progress * draft.display.length));
                    activeTurnScore.liveTyping = draft.display.slice(0, charCount);
                    if (kr.turnRemainingSec <= draft.submitAtRemaining) {
                      if (!kr.usedAnswers.includes(draft.canonicalKey)) {
                        kr.usedAnswers.push(draft.canonicalKey);
                        activeTurnScore.score += draft.points;
                        activeTurnScore.answerCount += 1;
                        activeTurnScore.lastAnswer = draft.display;
                        activeTurnScore.lastTier = draft.tier;
                        activeTurnScore.bestMatch = draft.display;
                        activeTurnScore.bestTier = draft.tier;
                      }
                      activeTurnScore.liveTyping = undefined;
                      const hasNext = advanceKrillionTurn(kr);
                      if (!hasNext) kr.remainingSec = 0;
                    }
                  }
                }
              }

              if (kr.turnRemainingSec <= 0 && kr.remainingSec > 0) {
                const timedOutPlayer = kr.scores.find((s) => s.id === kr.turnPlayerId);
                if (timedOutPlayer) {
                  timedOutPlayer.heartsLeft = Math.max(0, timedOutPlayer.heartsLeft - 1);
                  timedOutPlayer.liveTyping = undefined;
                  if (timedOutPlayer.id === selfKey) {
                    setKrillionFeedback({ ok: false, message: 'TIME OUT! PUFFER POPPED (-1 ♥)' });
                  }
                }
                const hasNext = advanceKrillionTurn(kr);
                if (!hasNext) {
                  kr.remainingSec = 0;
                }
              }

              if (kr.remainingSec <= 0) {
                const startHearts = Math.max(
                  1,
                  Math.min(5, Math.round(activeSettings.krillionHearts ?? KRILLION_ROUND_HEARTS))
                );
                for (const sc of kr.scores) {
                  if (sc.score > 0 && sc.heartsLeft >= startHearts) {
                    sc.score += KRILLION_NO_POP_BONUS;
                  }
                }
                const summary = evaluateKrillionOutcomes(kr.scores, kr.scores.length > 1);
                const myOut = summary.outcomesById[selfKey] ?? 'penalty';
                kr.active = false;
                kr.lastResultSummary = { roundNumber: kr.roundNumber, ...summary };
                krillionNextAtRef.current = initialKrillionParam ? 2.5 : KRILLION_COOLDOWN_SEC;
                setKrillionState({ ...kr });
                if (myOut === 'buff_major') {
                  krillionBuffSecRef.current = 8.5;
                  krillionPenaltySecRef.current = 0;
                  player.nos = player.maxNos * 1.5;
                  scoring.score += 2500;
                  if (activeSettings.heartsEnabled) {
                    heartsRemainingRef.current = Math.min(
                      clampMaxHearts(activeSettings.maxHearts ?? 3),
                      heartsRemainingRef.current + 1
                    );
                  }
                  scoring.activeBannerTitle = 'KRILLION OVERDRIVE!';
                  scoring.activeBannerSub = '+2,500 PTS & FULL NOS REFILL';
                  scoring.bannerTimer = 3.2;
                } else if (myOut === 'buff_minor') {
                  krillionBuffSecRef.current = 4.5;
                  krillionPenaltySecRef.current = 0;
                  player.nos = Math.min(player.maxNos * 1.3, player.nos + player.maxNos * 0.45);
                  scoring.score += 1000;
                  scoring.activeBannerTitle = 'PUFFER SURVIVED!';
                  scoring.activeBannerSub = '+1,000 PTS & +45% NOS';
                  scoring.bannerTimer = 2.8;
                } else {
                  krillionPenaltySecRef.current = 4.5;
                  krillionBuffSecRef.current = 0;
                  player.nos = Math.min(player.nos, 10);
                  scoring.activeBannerTitle = 'PUFFERED!';
                  scoring.activeBannerSub = '-22 KM/H PENALTY FOR 4.5S';
                  scoring.bannerTimer = 3.0;
                }
              } else {
                setKrillionState({ ...kr });
              }
            } else {
              const triggerMode = krillionTestBotRef.current
                ? 'timer'
                : (activeSettings.krillionTriggerMode ?? 'timer');

              const startSoloKrillionRound = () => {
                krillionRoundNumRef.current += 1;
                const q = pickKrillionQuestion(krillionRoundNumRef.current, Math.random);
                const turnSec = Math.max(
                  5,
                  Math.min(20, Math.round(activeSettings.krillionTurnSec ?? KRILLION_TURN_DURATION_SEC))
                );
                const roundSec = Math.max(
                  30,
                  Math.min(
                    300,
                    Math.round(
                      activeSettings.krillionRoundSec ?? computeKrillionRoundDurationSec(turnSec)
                    )
                  )
                );
                const qSec = computeKrillionQuestionDurationSec(turnSec);
                const startHearts = Math.max(
                  1,
                  Math.min(5, Math.round(activeSettings.krillionHearts ?? KRILLION_ROUND_HEARTS))
                );
                krillionShrimpRef.current = null;
                const nextKr: KrillionSyncState = {
                  active: true,
                  roundNumber: krillionRoundNumRef.current,
                  questionNumber: 1,
                  questionId: q.id,
                  prompt: q.prompt,
                  source: q.source,
                  questionRemainingSec: qSec,
                  questionTotalSec: qSec,
                  usedQuestionIds: [q.id],
                  remainingSec: roundSec,
                  totalSec: roundSec,
                  turnPlayerId: selfKey,
                  turnRemainingSec: turnSec,
                  turnTotalSec: turnSec,
                  turnIndex: 0,
                  maxHearts: startHearts,
                  usedAnswers: [],
                  scores: [
                    {
                      id: selfKey,
                      name: playerNameRef.current || 'YOU',
                      score: 0,
                      heartsLeft: startHearts,
                      answerCount: 0,
                    },
                    ...(krillionTestBotRef.current
                      ? [
                          {
                            id: 'krillion_bot_1',
                            name: 'TAKU_SHRIMP',
                            score: 0,
                            heartsLeft: startHearts,
                            answerCount: 0,
                            isBot: true,
                          },
                        ]
                      : []),
                  ],
                  lastResultSummary: kr?.lastResultSummary,
                };
                krillionStateRef.current = nextKr;
                setKrillionFeedback(null);
                setKrillionState(nextKr);
              };

              if (triggerMode === 'shrimp') {
                if (!krillionShrimpRef.current?.active) {
                  krillionNextAtRef.current -= dt;
                  if (krillionNextAtRef.current <= 0) {
                    const spawnZ = Math.round(player.z + 210);
                    const [minLane, maxLane] = getSafeLaneRangeAtZ(spawnZ, 60, currentMapId, activeHazardOpts);
                    const lane =
                      minLane + Math.floor(Math.random() * Math.max(1, maxLane - minLane + 1));
                    krillionShrimpRef.current = {
                      active: true,
                      x: laneToX(lane),
                      z: spawnZ,
                    };
                  }
                } else {
                  const shrimp = krillionShrimpRef.current;
                  if (
                    Math.abs(player.z - shrimp.z) <= 4.5 &&
                    Math.abs(player.x - shrimp.x) <= 2.4
                  ) {
                    startSoloKrillionRound();
                  } else if (player.z > shrimp.z + 65) {
                    const spawnZ = Math.round(player.z + 210);
                    const [minLane, maxLane] = getSafeLaneRangeAtZ(spawnZ, 60, currentMapId, activeHazardOpts);
                    const lane =
                      minLane + Math.floor(Math.random() * Math.max(1, maxLane - minLane + 1));
                    krillionShrimpRef.current = {
                      active: true,
                      x: laneToX(lane),
                      z: spawnZ,
                    };
                  }
                }
              } else {
                krillionShrimpRef.current = null;
                krillionNextAtRef.current -= dt;
                if (krillionNextAtRef.current <= 0) {
                  startSoloKrillionRound();
                }
              }
            }
          } else if (!activeSettings.krillionEnabled && (krillionStateRef.current || krillionShrimpRef.current)) {
            krillionStateRef.current = null;
            krillionShrimpRef.current = null;
            setKrillionState(null);
          }

          const krillionActive = Boolean(krillionStateRef.current?.active && curPhase === 'playing');
          const effectiveInput = krillionActive
            ? computeKrillionAutopilotInput(player, traffic.npcs, currentMapId, activeHazardOpts)
            : input;

          const isAnyCrCatchUp =
            activeSettings.gameMode === 'cops_robbers' || activeSettings.gameMode === 'cops_robbers_pvp';
          const catchUpContenders = remoteRacersRef.current.filter((r) => {
            if (r.id === selfIdRef.current || r.inLobby) return false;
            if (isAnyCrCatchUp) {
              return r.role === 'robber' && !r.bustedOut && !r.isCopUnit;
            }
            return !r.isCopUnit;
          });
          const leadContenderZ =
            catchUpContenders.length > 0 ? Math.max(...catchUpContenders.map((r) => r.z)) : null;
          const catchUpBuff = computeCatchUpBuff(
            !krillionActive &&
              !isSpectatingRef.current &&
              !isMpPausedCruise &&
              launchCountdownSecRef.current <= 0 &&
              Boolean(activeSettings.catchUpEnabled),
            player,
            leadContenderZ
          );
          catchUpHudRef.current = {
            active: catchUpBuff.active,
            bonusKmh: catchUpBuff.speedBonusKmh,
            gapMeters: catchUpBuff.gapMeters,
          };

          updateSlipstreamDraft(player, traffic.npcs, remoteRacersRef.current, selfIdRef.current, dt);
          const physRes = stepPlayerPhysics(
            player,
            effectiveInput,
            dt,
            elapsedSecRef.current,
            isMpPausedCruise || isSpectatingRef.current,
            {
            physicsTier: activeSettings.physicsTier,
            drivetrain: activeBuild.drivetrain,
            mapId: currentMapId,
            antiCheeseShoulder: activeSettings.antiCheeseShoulder,
            carModel: activeBuild.model,
            tuning: activeBuild.tuning,
            forceStock: activeSettings.tuneMode === 'stock',
            headstartFrozen,
            startHoldFrozen: launchCountdownSecRef.current > 0,
            copSpeedBonusKmh: isPvpCopActive ? 26 : 0,
            copNosBonusMult: isPvpCopActive ? 2.0 : 1.0,
            copAccelBonusMult: isPvpCopActive ? 1.15 : 1.0,
            copInterceptorParity: isPvpCopActive && activeSettings.tuneMode !== 'stock',
            oncomingTraffic: activeSettings.oncomingTraffic,
            roadSplitsEnabled: activeSettings.roadSplitsEnabled,
            constructionZonesEnabled: activeSettings.constructionZonesEnabled,
            krillionSpeedModKmh:
              krillionBuffSecRef.current > 0 ? 18 : krillionPenaltySecRef.current > 0 ? -22 : 0,
            krillionAccelMult:
              krillionBuffSecRef.current > 0 ? 1.16 : krillionPenaltySecRef.current > 0 ? 0.82 : 1.0,
            catchUpSpeedBonusKmh: catchUpBuff.speedBonusKmh,
            catchUpAccelMult: catchUpBuff.accelMult,
            catchUpNosRegenMult: catchUpBuff.nosRegenMult,
          });

          // Use server-authoritative shared traffic in MP; fall back seamlessly to local traffic if stalled or ahead of stale packets
          const syncAgeMs = now - lastSyncedTrafficAtRef.current;
          const packetAgeSec = Math.max(0, syncAgeMs / 1000);
          const hasAheadSyncedCar =
            syncAgeMs < 950 ||
            syncedTrafficRef.current.some(
              (p) => !p.isOncoming && p.z + (p.speedKmh / 3.6) * Math.min(2.4, packetAgeSec) > player.z + 15
            );
          const hasFreshServerTraffic =
            !isSoloRoomRef.current &&
            wsConnectedRef.current &&
            syncedTrafficRef.current.length > 0 &&
            syncAgeMs < 2600 &&
            hasAheadSyncedCar;

          let yieldedNpcs: typeof traffic.npcs = [];
          if (hasFreshServerTraffic) {
            reconcileSyncedTraffic(
              traffic,
              syncedTrafficRef.current,
              dt,
              packetAgeSec,
              currentMapId
            );
          } else {
            const localSirenSources: Array<{ x: number; z: number }> = [];
            if (playerRoleRef.current === 'cop' && player.sirenOn && !player.passiveMode) {
              localSirenSources.push({ x: player.x, z: player.z });
            }
            for (const rr of remoteRacersRef.current) {
              if (rr.id !== selfIdRef.current && rr.role === 'cop' && rr.sirenOn && !rr.passiveMode && !rr.inLobby) {
                localSirenSources.push({ x: rr.x, z: rr.z });
              }
            }
            playerStoppedSecRef.current =
              player.speedKmh < 16 ? playerStoppedSecRef.current + dt : 0;
            const localObstacles: TrafficObstacle[] = [];
            if (!player.passiveMode) {
              localObstacles.push({
                x: player.x,
                z: player.z,
                speedKmh: player.speedKmh,
                stoppedSec: playerStoppedSecRef.current,
              });
            }
            for (const rr of remoteRacersRef.current) {
              if (rr.id !== selfIdRef.current && !rr.passiveMode && !rr.inLobby) {
                localObstacles.push({ x: rr.x, z: rr.z, speedKmh: rr.speedKmh });
              }
            }
            const trafficRes = stepTrafficAI(
              traffic,
              player.z,
              activeSettings.density,
              dt,
              Math.random,
              player.speedKmh,
              player.x,
              player.highBeamsOn,
              {
                mapId: currentMapId,
                trafficPreset: activeSettings.trafficPreset,
                trafficSpeed: activeSettings.trafficSpeed,
                oncomingTraffic: activeSettings.oncomingTraffic,
                roadSplitsEnabled: activeSettings.roadSplitsEnabled,
                constructionZonesEnabled: activeSettings.constructionZonesEnabled,
                sirenSources: localSirenSources,
                playerObstacles: localObstacles,
              }
            );
            yieldedNpcs = trafficRes.yieldedNpcs;
          }

          // Keep minimap NPC list, active branched map, cop role & hazard layout synced in real time
          minimapDataRef.current.npcs = traffic.npcs;
          minimapDataRef.current.mapId = currentMapId;
          minimapDataRef.current.viewerRole = playerRoleRef.current;
          minimapDataRef.current.oncomingTraffic = activeSettings.oncomingTraffic;
          minimapDataRef.current.roadSplitsEnabled = activeSettings.roadSplitsEnabled;
          minimapDataRef.current.constructionZonesEnabled = activeSettings.constructionZonesEnabled;

          // Automatic No Hesi Proximity Multiplier!
          updateProximityMultiplier(
            player,
            remoteRacersRef.current,
            selfIdRef.current,
            activeSettings.antiCheeseShoulder
          );

          const playerPerf = computeCarPerformance(
            activeBuild.model,
            activeBuild.tuning,
            activeBuild.drivetrain,
            activeSettings.tuneMode === 'stock'
          );

          // Passive Mode Ghosting (Solo only) & Krillion Autopilot skip solid collisions!
          const solidRes =
            player.passiveMode || krillionActive
              ? { collidedNpc: null, impactKind: null, impactSeverity: 0 }
              : resolveSolidCollisions(
                player,
                traffic.npcs,
                currentMapId,
                activeSettings.oncomingTraffic,
                playerPerf.ramMass,
                activeHazardOpts
              );

          if (solidRes.collidedNpc) {
            const hitNpc = solidRes.collidedNpc;
            hitNpc.localCrashTimer = Math.max(hitNpc.localCrashTimer ?? 0, 0.55);
            mp.sendNpcImpact({
              npcId: hitNpc.id,
              crashVx: hitNpc.crashVx ?? 0,
              crashYawVel: hitNpc.crashYawVel ?? 0,
              crashSpinTimer: hitNpc.crashSpinTimer ?? 0,
              crashHazardTimer: hitNpc.crashHazardTimer ?? 0,
              speedKmh: hitNpc.speedKmh,
              tunnelJackknife: Boolean(hitNpc.tunnelJackknife),
            });
            if (hitNpc.tunnelJackknife) {
              scoring.activeBannerTitle = 'TUNNEL TRUCK JACKKNIFE!';
              scoring.activeBannerSub = 'TRAFFIC PILEUP BLOCKING LANES!';
              scoring.bannerTimer = 2.4;
            }
          }

          // Solid Player-to-Player & Player-to-Bot Ramming Physics using EXACT rendered visual positions (blocked by intervening NPCs!)
          if (!player.passiveMode && !headstartFrozen && !isSpectatingRef.current) {
            const renderedMap = new Map(scene.getRenderedRivals().map((v) => [v.id, v]));
            const alignedRivals = remoteRacersRef.current.map((r) => {
              const vis = renderedMap.get(r.id);
              return vis ? { ...r, x: vis.x, z: vis.z } : r;
            });
            const ramMassEffective = player.pitRamTimer > 0 ? playerPerf.ramMass * 1.48 : playerPerf.ramMass;
            const ramRes = resolveRivalRamming(
              player,
              alignedRivals,
              selfIdRef.current,
              ramMassEffective,
              currentMapId,
              activeSettings.oncomingTraffic,
              traffic.npcs,
              activeHazardOpts
            );
            if (ramRes.rammedRacer) {
              sound.playRamImpact();
              traumaRef.current = Math.min(1, traumaRef.current + 0.42 + ramRes.intensity * 0.35);
              mp.sendRamHit(ramRes.rammedRacer.id, ramRes.pushVxOnTarget, ramRes.speedDropOnTarget);
              if (
                !wsConnectedRef.current &&
                isAnyCr &&
                playerRoleRef.current !== 'cop' &&
                ramRes.rammedRacer.role === 'cop'
              ) {
                const dmg = computeCopRamHpDamage(
                  Math.abs(player.speedKmh - ramRes.rammedRacer.speedKmh),
                  ramRes.pushVxOnTarget
                );
                copsRobbersRef.current.robberHp = Math.max(0, copsRobbersRef.current.robberHp - dmg);
              }
              scoring.lastEventId += 1;
              popupsRef.current.push({
                id: scoring.lastEventId,
                kind: 'ram',
                label: `RAM! ${ramRes.rammedRacer.name}`,
                sublabel: player.pitRamTimer > 0 ? 'PIT RAM BURST!' : 'DOOR-TO-DOOR SLAM',
                points: 150,
                worldX: player.x,
                worldZ: player.z + 4,
                createdAt: elapsedSecRef.current,
                accentColor: '#fb7185',
              });
              scoring.score += 150;
            }
          }

          if (physRes.shiftedUp) {
            const highPowerBuild =
              activeBuild.tuning.engine === 'twin_turbo' || activeBuild.tuning.engine === 'wangan_build';
            if (highPowerBuild) {
              sound.playAntiLagPop();
            } else {
              sound.playExhaustPop();
            }
          } else if (physRes.antiLagPop) {
            sound.playAntiLagPop();
          }
          if (physRes.hitPillar) {
            sound.playCollision();
            hitstopRef.current = 0.045;
            traumaRef.current = Math.min(1, traumaRef.current + 0.68);
            scoring.combo = 1.0;
            scoring.comboTimer = 0;
            scoring.activeBannerTitle =
              physRes.hitPillarKind === 'light_pole'
                ? 'LIGHT POLE IMPACT!'
                : physRes.hitPillarKind === 'gantry_pillar'
                  ? 'GANTRY PILLAR CRASH!'
                  : 'BRIDGE PILLAR CRASH!';
            scoring.activeBannerSub = 'COMBO RESET';
            scoring.bannerTimer = 1.6;
          } else if (physRes.hitGuardrail) {
            traumaRef.current = Math.min(1, traumaRef.current + 0.32);
          }
          if (player.isBoosting) {
            traumaRef.current = Math.max(traumaRef.current, 0.28);
          } else if (player.rearGripLoss > 0.45) {
            traumaRef.current = Math.max(traumaRef.current, (player.rearGripLoss - 0.4) * 0.36);
          }

          const scoreRes = evaluateTrafficScoring(
            player,
            traffic.npcs,
            scoring,
            dt,
            elapsedSecRef.current,
            physRes.laneChanged,
            solidRes.collidedNpc,
            physRes.flowTierUp,
            yieldedNpcs,
            solidRes.impactKind
          );

          if (scoreRes.speedTrapFlash) {
            speedTrapFlashRef.current = 1.0;
            sound.playSpeedTrapShutter();
          }

          // Breakaway ETC Toll Gates (smash closed barrier arms for dramatic shatter + instant Heat, or thread open green ETC!)
          if (!isSpectatingRef.current && !player.passiveMode) {
            const tollRes = checkTollBarrierCross(
              prevPlayerZ,
              player.z,
              player.x,
              currentMapId,
              crossedTollGatesRef.current
            );
            if (tollRes?.smashed) {
              scene.triggerTollBarrierSmash(tollRes.gateZ, tollRes.lane, currentMapId);
              sound.playTollBarrierSmash();
              player.speedKmh = Math.max(70, player.speedKmh - TOLL_BARRIER_SPEED_DROP_KMH);
              traumaRef.current = Math.min(1, traumaRef.current + 0.45);
              scoring.score += TOLL_SMASH_STYLE_PTS;
              if (isAnyCr) {
                mp.sendTollSmash(TOLL_BARRIER_HEAT_GAIN);
              }
              scoring.activeBannerTitle = `ETC BARRIER SHATTERED! +${TOLL_SMASH_STYLE_PTS}`;
              scoring.activeBannerSub = isAnyCr
                ? `INSTANT HEAT +${TOLL_BARRIER_HEAT_GAIN}! KEISHICHO ALERTED!`
                : 'DRAMATIC TOLL GATE SMASH';
              scoring.bannerTimer = 1.9;
            } else if (tollRes?.passedOpen) {
              scoring.score += TOLL_OPEN_PASS_PTS;
              sound.playCloseCall(scoring.combo, false);
              scoring.lastEventId += 1;
              scoreRes.events.push({
                id: scoring.lastEventId,
                kind: 'lane_cut',
                label: `+${TOLL_OPEN_PASS_PTS} CLEAN ETC`,
                sublabel: 'OPEN GATE THREAD',
                points: TOLL_OPEN_PASS_PTS,
                worldX: player.x,
                worldZ: player.z + 5,
                createdAt: elapsedSecRef.current,
                accentColor: '#4ade80',
              });
            }
          }

          // 4-5★ Police Spike Strips collision check (robbers only)
          if (
            isAnyCr &&
            playerRoleRef.current === 'robber' &&
            !player.passiveMode &&
            !isSpectatingRef.current &&
            spikeStripsRef.current.length > 0
          ) {
            const hitStrip = checkSpikeStripHit(prevPlayerZ, player.z, player.x, spikeStripsRef.current);
            if (hitStrip) {
              hitStrip.triggered = true;
              player.punctureTimer = SPIKE_STRIP_PUNCTURE_SEC;
              player.isBoosting = false;
              player.speedKmh = Math.max(85, player.speedKmh - 36);
              traumaRef.current = 0.85;
              sound.playTireBlowout();
              mp.sendSpikeHit(hitStrip.id);
              if (!wsConnectedRef.current) {
                copsRobbersRef.current.robberHp = Math.max(
                  0,
                  copsRobbersRef.current.robberHp - SPIKE_STRIP_HP_DAMAGE
                );
              }
              scoring.activeBannerTitle = 'SPIKE STRIP HIT! TIRES PUNCTURED!';
              scoring.activeBannerSub = `SPEED REDUCED & NOS LOCKED (${SPIKE_STRIP_PUNCTURE_SEC}s)`;
              scoring.bannerTimer = 2.4;
            }
          }

          // PvP Cop driving through Robber Smoke Screen gets blinded/slowed briefly
          if (
            isAnyCr &&
            playerRoleRef.current === 'cop' &&
            !isSpectatingRef.current &&
            smokeCloudsRef.current.length > 0 &&
            isPointInSmokeClouds(player.x, player.z, selfIdRef.current, smokeCloudsRef.current)
          ) {
            player.smokeBlindTimer = Math.max(player.smokeBlindTimer, ROBBER_SMOKE_BLIND_SEC);
          }

          // Keep road continuity unbroken past JCT Forks (instant mid-run map switches caused jarring visual teleports!)
          if (activeSettings.roadSplitsEnabled !== false && activeSettings.jctBranchingEnabled === true) {
            const forkNow = getRoadHazardAtZ(player.z, currentMapId, activeHazardOpts).fork;
            if (forkNow?.active) {
              const branches = getJctForkBranches(currentMapId);
              activeForkBranchRef.current = {
                side: player.x < 0 ? 'left' : 'right',
                leftMapId: branches.leftMap,
                rightMapId: branches.rightMap,
                leftLabel: branches.leftLabel,
                rightLabel: branches.rightLabel,
              };
            } else if (activeForkBranchRef.current) {
              const chosen = activeForkBranchRef.current;
              activeForkBranchRef.current = null;
              const nextMapId = resolveJctForkBranch(chosen.side === 'left' ? -4 : 4, {
                leftMap: chosen.leftMapId,
                rightMap: chosen.rightMapId,
                leftLabel: chosen.leftLabel,
                rightLabel: chosen.rightLabel,
              });
              // Show directional ramp badge without teleporting 3D road splines or desyncing MP server geometry
              sound.playLaneCut(scoring.combo);
              scoring.activeBannerTitle = `${chosen.side === 'left' ? 'LEFT' : 'RIGHT'} EXPRESS RAMP (${MAP_PRESETS[nextMapId].label.toUpperCase()})`;
              scoring.activeBannerSub = 'SMOOTH JCT MERGE · ZERO CUT TELEPORT';
              scoring.bannerTimer = 2.0;
            }
          } else {
            activeForkBranchRef.current = null;
          }

          // Crown Tag mode: track player's crown hold time + offline score accumulation
          if (activeSettings.gameMode === 'crown_tag' && crownTagRef.current.holderId === selfIdRef.current) {
            crownHoldSecRef.current += dt;
          }

          // Live 1st-Place Lead Bonus: earn bonus score per second for gapping rivals down the highway
          if (
            !isSpectatingRef.current &&
            !player.passiveMode &&
            launchCountdownSecRef.current <= 0 &&
            player.speedKmh >= 140 &&
            activeSettings.gameMode !== 'cruise' &&
            activeSettings.gameMode !== 'crown_tag' &&
            activeSettings.gameMode !== 'cops_robbers' &&
            activeSettings.gameMode !== 'cops_robbers_pvp'
          ) {
            const trackRivals = remoteRacersRef.current.filter(
              (r) => r.id !== selfIdRef.current && !r.inLobby && !r.isCopUnit
            );
            if (trackRivals.length > 0) {
              const bestRivalZ = Math.max(...trackRivals.map((r) => r.z));
              const leadMeters = player.z - bestRivalZ;
              if (leadMeters > 20) {
                const leadPtsPerSec = 45 + Math.min(280, leadMeters * 0.14);
                scoring.score += leadPtsPerSec * dt;
                scoring.bestScore = Math.max(scoring.bestScore, scoring.score);
              }
            }
          }

          // Hearts Modifier (strictly Normal Runs only — deduct 1 heart on solid car or pillar crash!)
          const heartsActiveNow =
            Boolean(activeSettings.heartsEnabled) && isHeartsEligibleMode(activeSettings.gameMode);
          if (
            heartsActiveNow &&
            !player.passiveMode &&
            !isSpectatingRef.current &&
            (Boolean(scoreRes.collidedNpc) || physRes.hitPillar)
          ) {
            const hRes = applyHeartDamage(
              heartsRemainingRef.current,
              heartDamageCooldownRef.current
            );
            if (hRes.lostHeart) {
              heartsRemainingRef.current = hRes.heartsRemaining;
              heartDamageCooldownRef.current = hRes.nextCooldownSec;
              sound.playHeartLoss();
              const maxH = clampMaxHearts(activeSettings.maxHearts ?? 3);
              if (hRes.wrecked) {
                scoring.activeBannerTitle = 'OUT OF HEARTS — CAR WRECKED!';
                scoring.activeBannerSub = 'RUN TERMINATED';
                scoring.bannerTimer = 2.2;
                finishRun({ outcome: 'wrecked' });
              } else {
                scoring.activeBannerTitle = `HEART LOST! (${hRes.heartsRemaining}/${maxH} LEFT)`;
                scoring.activeBannerSub = 'AVOID SOLID COLLISIONS!';
                scoring.bannerTimer = 1.8;
              }
            }
          }

          // Cops & Robbers Pursuit Meter & Robber HP Tracking (Server-synced when WS connected, full fallback offline)
          if (isAnyCr && copsRobbersRef.current.headstartRemainingSec <= 0) {
            const selfId = selfIdRef.current;
            const myRole = playerRoleRef.current;
            let closestDist = Infinity;
            let closestOpponent: RemoteRacerState | null = null;
            for (const r of remoteRacersRef.current) {
              if (r.id === selfId || r.passiveMode || r.inLobby) continue;
              const isOpponent =
                (myRole === 'cop' && r.role !== 'cop') || (myRole !== 'cop' && r.role === 'cop');
              if (!isOpponent) continue;
              const d = Math.hypot((r.x - player.x) * 1.25, r.z - player.z);
              if (d < closestDist) {
                closestDist = d;
                closestOpponent = r;
              }
            }
            const cr = copsRobbersRef.current;
            cr.closestCopDist = Number.isFinite(closestDist) ? Math.round(closestDist) : 999;

            if (myRole === 'cop') {
              cr.isBeingBusted = false;
              if (closestOpponent && closestDist < 32) {
                cr.targetName = closestOpponent.name;
                cr.bustProgress =
                  typeof closestOpponent.hp === 'number'
                    ? Math.round(Math.max(0, 100 - closestOpponent.hp))
                    : closestDist < 17
                      ? Math.min(100, cr.bustProgress + dt * 36)
                      : Math.max(0, cr.bustProgress - dt * 20);
                if (!wsConnectedRef.current && cr.bustProgress >= 100) {
                  cr.bustProgress = 0;
                  cr.busts += 1;
                  scoring.bustsCount += 1;
                  scoring.score += 3500;
                  scoring.activeBannerTitle = `BUSTED ${closestOpponent.name}! +3500`;
                  scoring.activeBannerSub = 'KEISHICHO PURSUIT TAKEDOWN';
                  scoring.bannerTimer = 2.4;
                  sound.playBustStinger(false);
                }
              } else {
                cr.targetName = '';
                cr.bustProgress = Math.max(0, cr.bustProgress - dt * 28);
              }
            } else {
              cr.targetName = closestOpponent?.name ?? '';
              cr.isBeingBusted = Boolean(closestOpponent && closestDist < 8.5);
              const inHeliSpotlight =
                heliActiveRef.current &&
                !isSpectatingRef.current &&
                Math.abs(player.x - heliSpotXRef.current) < 3.4 &&
                Math.abs(player.z - heliSpotZRef.current) < 7.2;
              cr.heliLockedOn = inHeliSpotlight;
              if (
                inHeliSpotlight &&
                curPhase === 'playing' &&
                elapsedSecRef.current >= heliLockPingAtRef.current
              ) {
                heliLockPingAtRef.current = elapsedSecRef.current + 0.78;
                sound.playHeliLockPing();
              }

              if (!wsConnectedRef.current) {
                const hpRes = stepRobberPursuitHp({
                  hp: cr.robberHp,
                  wasPursued: cr.bustProgress > 12,
                  closestCopDist: closestDist,
                  robberSpeedKmh: player.speedKmh,
                  dt,
                });
                cr.robberHp = hpRes.hp;
                cr.bustProgress = hpRes.bustProgress;
                cr.isBeingBusted = hpRes.isBeingBusted;
                if (hpRes.evaded) {
                  cr.evasions += 1;
                  scoring.score += 1500;
                  scoring.activeBannerTitle = 'PURSUIT EVADED! +1500';
                  scoring.activeBannerSub = 'OUTRAN KEISHICHO INTERCEPTOR';
                  scoring.bannerTimer = 2.0;
                  sound.playBustStinger(false);
                } else if (hpRes.busted) {
                  const copLabel = closestOpponent?.name || 'KEISHICHO PATROL';
                  cr.bustedByName = copLabel;
                  sound.playBustStinger(true);
                  finishRun({ outcome: 'busted', bustedByName: copLabel });
                }
              }
            }
          } else {
            copsRobbersRef.current.heliLockedOn = false;
          }

          // Rival Overtake Bounty
          if (player.speedKmh >= 180 && player.hitCooldown <= 0) {
            const selfId = selfIdRef.current;
            for (const r of remoteRacersRef.current) {
              if (r.id === selfId) continue;
              const dz = player.z - r.z;
              if (dz < -22) {
                overtakenRivalsRef.current.delete(r.id);
              } else if (dz > 2.2 && dz < 14 && !overtakenRivalsRef.current.has(r.id)) {
                overtakenRivalsRef.current.add(r.id);
                scoring.rivalsOvertaken += 1;
                scoring.combo = Math.min(12.0, Number((scoring.combo + 0.5).toFixed(1)));
                scoring.maxCombo = Math.max(scoring.maxCombo, scoring.combo);
                scoring.comboTimer = 1.0;
                const pts = Math.round(600 * scoring.combo * player.proximityMult);
                scoring.score += pts;
                scoring.bestScore = Math.max(scoring.bestScore, scoring.score);
                player.nos = Math.min(player.maxNos, player.nos + 15);
                scoring.activeBannerTitle = `RIVAL OVERTAKE! +${pts}`;
                scoring.activeBannerSub = `PASSED ${r.name} · +15 NOS`;
                scoring.bannerTimer = 2.0;
                scoring.lastEventId += 1;
                scoreRes.events.push({
                  id: scoring.lastEventId,
                  kind: 'overtake',
                  label: `+${pts} OVERTAKE!`,
                  sublabel: `PASSED ${r.name}`,
                  points: pts,
                  worldX: player.x,
                  worldZ: player.z + 6,
                  createdAt: elapsedSecRef.current,
                  accentColor: '#f472b6',
                });
              }
            }
          }

          if (scoreRes.collidedNpc && !player.passiveMode) {
            // Heavy rear/head-on/door-slam impact
            applyCollisionImpact(player, scoreRes.collidedNpc.x);
            hitstopRef.current = 0.05;
            traumaRef.current = Math.min(1, 0.55 + solidRes.impactSeverity * 0.45);
            sound.playCollision();
            if (activeSettings.gameMode === 'crew_mode') {
              mp.sendCrewCrash();
            }
          } else if (scoreRes.scrapeTriggered) {
            // Light glancing paint scrape (gated by 1.35s scrapeCooldown — plays ONCE, never spams every tick!)
            traumaRef.current = Math.max(traumaRef.current, 0.24);
            sound.playRamImpact();
          } else if (solidRes.collidedNpc && solidRes.impactKind === 'bump' && scoreRes.shouldShake > 0) {
            traumaRef.current = Math.max(traumaRef.current, 0.16);
          }

          if (scoreRes.shouldShake > 0) {
            traumaRef.current = Math.min(1, Math.max(traumaRef.current, scoreRes.shouldShake));
          }

          for (const ev of scoreRes.events) {
            popupsRef.current.push(ev);
            if (ev.kind === 'lane_cut' || ev.kind === 'flow_bonus' || ev.kind === 'overtake') {
              sound.playLaneCut(scoring.combo);
            } else if (
              ev.kind === 'close_call' ||
              ev.kind === 'extreme_call' ||
              ev.kind === 'swerve_combo' ||
              ev.kind === 'yield'
            ) {
              sound.playCloseCall(scoring.combo, ev.kind === 'extreme_call');
              if (ev.kind === 'close_call' || ev.kind === 'extreme_call') {
                sound.playPassWhoosh(player.speedKmh, elapsedSecRef.current);
              }
            }
          }

          // Prune expired floating popups
          if (popupsRef.current.length > 0) {
            const cutoff = elapsedSecRef.current - 1.5;
            while (popupsRef.current.length > 0 && popupsRef.current[0].createdAt < cutoff) {
              popupsRef.current.shift();
            }
          }

          // Warm Smooth Engine Synth + Turbo Spool + Slipstream + Tire Slip + Cop Siren
          sound.updateEngine(player.rpm, player.isBoosting, false, elapsedSecRef.current, {
            speedKmh: player.speedKmh,
            sirenOn: player.sirenOn && playerRoleRef.current === 'cop',
            inOverdrive: player.flowTier >= 2,
            isCockpit: cameraModeRef.current === 'cockpit',
            tireSlip: player.tireSlip,
            turboBoostPsi: player.turboBoostPsi,
            isDrafting: player.isDrafting,
          });

          // Timed mode finish check
          if (modeDuration > 0 && runSecondsRef.current > 2 && remainingSecRef.current <= 0) {
            finishRun();
          }

          // Broadcast player state over WebSocket at ~30Hz for silky-smooth multiplayer tracking
          if (now - lastNetSend >= 33) {
            lastNetSend = now;
            const sendCustom = customDirtyRef.current;
            customDirtyRef.current = false;
            mp.sendPlayerUpdate({
              x: player.x,
              z: player.z,
              speedKmh: player.speedKmh,
              yaw: player.yaw,
              isBraking: player.isBraking,
              isBoosting: player.isBoosting,
              hazardsOn: false,
              highBeamsOn: player.highBeamsOn,
              sirenOn: player.sirenOn,
              passiveMode: player.passiveMode,
              score: Math.floor(scoring.score),
              combo: scoring.combo,
              carModel: activeBuild.model,
              ...(sendCustom ? { customization: activeBuild } : {}),
            });
          }
        }
      }

      // Resolve active Spectator target (if busted in spectate mode!)
      let spectateTarget: { id: string; x: number; z: number; yaw: number; speedKmh: number } | null = null;
      let spectateTargetName = '';
      if (isSpectatingRef.current) {
        const candidates = remoteRacersRef.current.filter(
          (r) => r.id !== selfIdRef.current && !r.inLobby && !r.bustedOut && !r.isBot
        );
        const pool =
          candidates.length > 0
            ? candidates
            : remoteRacersRef.current.filter((r) => r.id !== selfIdRef.current && !r.inLobby && !r.bustedOut);
        let picked = pool.find((r) => r.id === spectateTargetIdRef.current) ?? pool[0] ?? null;
        if (picked) {
          spectateTargetIdRef.current = picked.id;
          spectateTargetName = picked.name;
          spectateTarget = {
            id: picked.id,
            x: picked.x,
            z: picked.z,
            yaw: picked.yaw,
            speedKmh: picked.speedKmh,
          };
        }
      }
      copsRobbersRef.current.isSpectating = isSpectatingRef.current;
      copsRobbersRef.current.spectateTargetName = spectateTargetName;

      // Render 3D pixel highway, 3D Underground Showroom Bay, flyovers, enclosed cockpit & 2D FX overlay
      const keysForLook = keysPressedRef.current;
      const lookDir: -1 | 0 | 1 =
        keysForLook.has('KeyQ') && !keysForLook.has('KeyE')
          ? -1
          : keysForLook.has('KeyE') && !keysForLook.has('KeyQ')
            ? 1
            : 0;

      const focusRoadZ = spectateTarget ? spectateTarget.z : player.z;
      const renderMapId = activeMapIdRef.current;
      const currentRoadInfo = getRoadBoundsAtZ(focusRoadZ, renderMapId, {
        roadSplitsEnabled: activeSettings.roadSplitsEnabled,
        constructionZonesEnabled: activeSettings.constructionZonesEnabled,
      });
      const inShowroom = curPhase === 'title' && garageOpenRef.current;
      const rhVal = activeBuild.tuning?.sliders?.rideHeight ?? DEFAULT_TUNING_SLIDERS.rideHeight;
      const rideHeightOffset = ((rhVal - 45) / 55) * 0.095;

      scene.renderFrame(
        {
          phase: isGloballyFrozen ? 'paused' : isMpPausedCruise ? 'playing' : curPhase,
          player,
          playerCarModel: activeBuild.model,
          playerCustomization: activeBuild,
          playerRole: inShowroom ? 'racer' : playerRoleRef.current,
          mapId: renderMapId,
          oncomingTraffic: activeSettings.oncomingTraffic,
          roadSplitsEnabled: activeSettings.roadSplitsEnabled,
          jctBranchingEnabled: activeSettings.jctBranchingEnabled,
          constructionZonesEnabled: activeSettings.constructionZonesEnabled,
          rideHeightOffset,
          cameraMode: cameraModeRef.current,
          lookDir,
          npcs: traffic.npcs,
          remoteRacers: remoteRacersRef.current,
          popups: popupsRef.current,
          weather: activeSettings.weather,
          resolution: graphicsRef.current.resolution,
          graphics: graphicsRef.current,
          showroomMode: inShowroom,
          showroomYaw: showroomYawRef.current,
          showroomPitch: showroomPitchRef.current,
          elapsedSec: elapsedSecRef.current,
          trauma: traumaRef.current,
          selfId: selfIdRef.current,
          roadZoneLabel: currentRoadInfo.shortLabel,
          speedTrapFlashAlpha: speedTrapFlashRef.current,
          lightningAlpha: lightningAlphaRef.current,
          heliActive: heliActiveRef.current,
          heliSpotX: heliSpotXRef.current,
          heliSpotZ: heliSpotZRef.current,
          empPulseAlpha: empPulseAlphaRef.current,
          pitRamActive: player.pitRamTimer > 0,
          spikeStrips: spikeStripsRef.current,
          smokeClouds: smokeCloudsRef.current,
          crownHolderId:
            activeSettings.gameMode === 'crown_tag' ? crownTagRef.current.holderId : '',
          krillionShrimp: krillionShrimpRef.current,
          spectateTarget,
        },
        isSimFrozen ? 0 : dt
      );

      // Push throttled HUD snapshot (~12Hz, skip redundant React re-renders while in Garage Showroom or solo pause)
      if (now - lastHudPush >= 85 && !inShowroom && !isSimFrozen) {
        lastHudPush = now;
        const lb = buildLeaderboard();
        if (scoring.bestScore > bestScoreRef.current) {
          bestScoreRef.current = scoring.bestScore;
          saveBestScore(scoring.bestScore);
        }
        const shoulderPenaltyActive =
          activeSettings.antiCheeseShoulder &&
          (player.shoulderCheeseSec >= 3.0 || player.shoulderPenaltyCooldown > 0);

        let minHumanGap = Infinity;
        let humanRacerCount = 1;
        for (let i = 0; i < remoteRacersRef.current.length; i++) {
          const rr = remoteRacersRef.current[i];
          if (rr.id === selfIdRef.current || rr.isBot || rr.inLobby) continue;
          humanRacerCount += 1;
          const gap = Math.abs(rr.z - player.z);
          if (gap < minHumanGap) minHumanGap = gap;
        }
        const packGapMeters = Number.isFinite(minHumanGap) ? Math.round(minHumanGap) : 0;

        setHud({
          speedKmh: Math.round(spectateTarget ? spectateTarget.speedKmh : player.speedKmh),
          rpm: player.rpm,
          gear: player.gear,
          nos: player.nos,
          maxNos: player.maxNos,
          isBoosting: player.isBoosting,
          hazardsOn: false,
          highBeamsOn: player.highBeamsOn,
          sirenOn: player.sirenOn,
          passiveMode: player.passiveMode,
          fogLightsOn: activeBuild.fogLightsOn,
          interiorNeonOn: activeBuild.interiorNeonOn,
          drivetrain: activeBuild.drivetrain,
          tireSlip: player.tireSlip,
          isHandbraking: player.isHandbraking,
          rearGripLoss: player.rearGripLoss,
          isDrafting: player.isDrafting,
          slipstreamCharge: player.slipstreamCharge,
          engineTemp: Math.round(player.engineTemp),
          nosOverheated: player.nosOverheated,
          turboBoostPsi: Math.round(player.turboBoostPsi * 10) / 10,
          empDisabledTimer: Math.round(player.empDisabledTimer * 10) / 10,
          empCooldown: Math.round(player.empCooldown * 10) / 10,
          pitRamCooldown: Math.round(player.pitRamCooldown * 10) / 10,
          pitRamActive: player.pitRamTimer > 0,
          jammerCooldown: Math.round(player.jammerCooldown * 10) / 10,
          jammerActive: player.jammerTimer > 0,
          smokeCooldown: Math.round(player.smokeCooldown * 10) / 10,
          smokeActive: player.smokeTimer > 0,
          punctureTimer: Math.round(player.punctureTimer * 10) / 10,
          smokeBlindTimer: Math.round(player.smokeBlindTimer * 10) / 10,
          heartsActive:
            Boolean(activeSettings.heartsEnabled) && isHeartsEligibleMode(activeSettings.gameMode),
          heartsRemaining: heartsRemainingRef.current,
          maxHearts: clampMaxHearts(activeSettings.maxHearts ?? 3),
          activeMapId: renderMapId,
          forkBranchPrompt:
            activeSettings.roadSplitsEnabled !== false &&
            activeSettings.jctBranchingEnabled !== false
              ? (() => {
                  const hazAhead =
                    getRoadHazardAtZ(player.z, renderMapId, {
                      roadSplitsEnabled: activeSettings.roadSplitsEnabled,
                      constructionZonesEnabled: activeSettings.constructionZonesEnabled,
                    }).fork ||
                    getRoadHazardAtZ(player.z + 95, renderMapId, {
                      roadSplitsEnabled: activeSettings.roadSplitsEnabled,
                      constructionZonesEnabled: activeSettings.constructionZonesEnabled,
                    }).fork;
                  if (!hazAhead?.active) return null;
                  const b = getJctForkBranches(renderMapId);
                  return {
                    leftLabel: b.leftLabel,
                    rightLabel: b.rightLabel,
                    activeSide: player.x < 0 ? ('left' as const) : ('right' as const),
                  };
                })()
              : null,
          crownTag:
            activeSettings.gameMode === 'crown_tag' ? { ...crownTagRef.current } : undefined,
          cleanStreakSec: player.cleanStreakSec,
          flowTier: player.flowTier,
          flowProgress: player.flowProgress,
          proximityCount: player.proximityCount,
          proximityMult: player.proximityMult,
          shoulderPenaltyActive,
          shoulderWarningSec: player.shoulderCheeseSec,
          isOncomingLane: Boolean(player.isOncomingLane),
          isOnMedian: Boolean(player.isOnMedian),
          cameraMode: cameraModeRef.current,
          roadZoneLabel: currentRoadInfo.shortLabel,
          roadFeatureLabel:
            currentRoadInfo.feature === 'open_viaduct' ? '' : currentRoadInfo.featureLabel,
          roadLaneCount: currentRoadInfo.laneCount,
          roadIsNarrowing: currentRoadInfo.isNarrowing,
          score: Math.floor(scoring.score),
          bestScore: Math.floor(scoring.bestScore),
          combo: scoring.combo,
          speedCombo: scoring.speedCombo,
          maxCombo: scoring.maxCombo,
          comboTimer: scoring.comboTimer,
          closeCalls: scoring.closeCalls,
          laneCuts: scoring.laneCuts,
          collisions: scoring.collisions,
          distanceKm: player.distanceKm,
          topSpeedKmh: player.topSpeedKmh,
          bannerTitle: scoring.activeBannerTitle,
          bannerSub: scoring.activeBannerSub,
          bannerVisible: scoring.bannerTimer > 0,
          leaderboard: lb,
          connectedCount: Math.max(1, lb.length),
          humanCount: humanRacerCount,
          roomCode: roomCodeRef.current,
          isHost: isHostRef.current,
          isMultiplayerMatch: isMpLive,
          globalPaused: globalPausedRef.current,
          globalPausedBy: globalPausedByRef.current,
          wsConnected: wsConnectedRef.current,
          pingMs: pingMsRef.current,
          packGapMeters,
          publicOrigin: publicOriginRef.current,
          settings: activeSettings,
          role: playerRoleRef.current,
          remainingSec: remainingSecRef.current,
          launchCountdownSec: launchCountdownSecRef.current,
          copsRobbers: { ...copsRobbersRef.current },
          crewState: { ...crewStateRef.current },
          weather: activeSettings.weather,
          density: activeSettings.density,
          elapsedSeconds: runSecondsRef.current,
          catchUpActive: catchUpHudRef.current.active,
          catchUpBonusKmh: catchUpHudRef.current.bonusKmh,
          catchUpGapMeters: catchUpHudRef.current.gapMeters,
        });
      }

      if (scene.isSoftwareGl) {
        frameId = scene.scheduleNextSoftwareFrame(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (scene.isSoftwareGl) {
      frameId = window.setTimeout(tick, 16);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      mp.disconnect();
      sound.dispose();
      scene.dispose();
      sceneRef.current = null;
    };
  }, [buildLeaderboard, finishRun, launchPlaying]);

  const handleShowroomPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phase !== 'title' || !garageOpen) return;
    showroomDragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleShowroomPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!showroomDragRef.current.active) return;
    const dx = e.clientX - showroomDragRef.current.lastX;
    const dy = e.clientY - showroomDragRef.current.lastY;
    showroomDragRef.current.lastX = e.clientX;
    showroomDragRef.current.lastY = e.clientY;
    showroomYawRef.current -= dx * 0.0085;
    showroomPitchRef.current = Math.max(
      0.08,
      Math.min(0.72, showroomPitchRef.current + dy * 0.0055)
    );
  };

  const handleShowroomPointerUp = () => {
    showroomDragRef.current.active = false;
  };

  return (
    <main
      className="relative w-screen h-screen overflow-hidden bg-[#070b14]"
      data-mobile-mode={mobileDevice.isMobile ? 'true' : 'false'}
      data-lightning-active={hud.weather === 'thunder_storm' ? 'storm' : 'none'}
    >
      {/* Isolated WebGL retro pixel-art viewport (interactive 360° drag orbit in Garage Showroom!) */}
      <div
        ref={webglMountRef}
        onPointerDown={handleShowroomPointerDown}
        onPointerMove={handleShowroomPointerMove}
        onPointerUp={handleShowroomPointerUp}
        onPointerCancel={handleShowroomPointerUp}
        className={`absolute inset-0 w-full h-full ${
          phase === 'title' && garageOpen ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        data-testid="highway-viewport"
      />

      {/* 2D Pixel Rain, NOS Speed-Lines, Floating Multiplayer Name Tags & Score Popups Overlay */}
      <canvas
        ref={overlayCanvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none z-10"
        data-testid="fx-overlay"
      />

      {/* Subtle retro CRT scanlines (automatically disabled in Eye Comfort mode) */}
      {!graphics.eyeComfortMode && (
        <div className="scanline-overlay absolute inset-0 z-10 opacity-40" aria-hidden="true" />
      )}

      {/* Home / Title Screen */}
      {phase === 'title' && !garageOpen && (
        <TitleScreen
          playerName={playerName}
          onPlayerNameChange={setPlayerName}
          roomCode={roomCode}
          customization={customization}
          settings={roomSettings}
          bestScore={hud.bestScore}
          wsConnected={wsConnected}
          connectedCount={hud.connectedCount}
          publicOrigin={publicOrigin}
          tunnelStarting={tunnelStarting}
          isMobile={mobileDevice.isMobile}
          isCompactLandscape={mobileDevice.isCompactLandscape}
          onStartOnlineTunnel={startOnlineTunnelFromHome}
          onOpenCreateLobby={handleOpenCreateLobby}
          onOpenJoinLobby={handleOpenJoinLobby}
          onOpenSoloSetup={handleOpenSoloSetup}
          onOpenGarage={() => {
            soundRef.current?.unlock();
            setLobbyModalMode(null);
            setGarageOpen(true);
          }}
          onStartSolo={startSoloGame}
          onTestKrillion={startKrillionTestSolo}
        />
      )}

      {/* Live 3D Underground Showroom Garage, Balanced Tuning & Graphics Drawer */}
      {phase === 'title' && garageOpen && (
        <GaragePanel
          customization={customization}
          graphics={graphics}
          lobbyTuneMode={roomSettings.tuneMode}
          autoSpin={showroomAutoSpin}
          inPartyLobby={joinedWaitingInLobby || lobbyModalMode === 'create'}
          onChange={setCustomization}
          onGraphicsChange={handleGraphicsPatch}
          onToggleAutoSpin={() => setShowroomAutoSpin((prev) => !prev)}
          onResetCamera={() => {
            showroomYawRef.current = 0.68;
            showroomPitchRef.current = 0.22;
          }}
          onClose={() => setGarageOpen(false)}
          onDriveNow={
            joinedWaitingInLobby || lobbyModalMode === 'create'
              ? () => setGarageOpen(false)
              : startSoloGame
          }
        />
      )}

      {/* Solo Setup / Create Lobby / Join Lobby Modal */}
      {phase === 'title' && !garageOpen && lobbyModalMode !== null && (
        <LobbyModal
          mode={lobbyModalMode}
          roomCode={roomCode}
          initialJoinCode={inviteRoomCode}
          joinedWaitingInLobby={joinedWaitingInLobby}
          roomPhase={roomPhaseState}
          playerName={playerName}
          onPlayerNameChange={setPlayerName}
          settings={roomSettings}
          playerRole={playerRole}
          isHost={lobbyModalMode === 'solo' ? true : isHost}
          wsConnected={wsConnected}
          racers={lobbyRacers}
          selfId={selfIdRef.current}
          lobbyError={lobbyError}
          publicOrigin={publicOrigin}
          onPublicOriginChange={setPublicOrigin}
          onClearError={() => setLobbyError('')}
          onSettingsChange={handleRoomSettingsPatch}
          onRoleChange={handleRoleChange}
          onJoinLobby={handleJoinLobbySubmit}
          onOpenGarage={() => {
            soundRef.current?.unlock();
            setGarageOpen(true);
          }}
          onLeaveWaitingLobby={() => {
            setJoinedWaitingInLobby(false);
            setInviteRoomCode('');
            setUrlRoomParam(null);
            mpRef.current?.disconnect();
            setRoomCode('');
            roomCodeRef.current = '';
            setLobbyRacers([]);
            setIsMultiplayerMatch(false);
            isSoloRoomRef.current = true;
            setLobbyModalMode(null);
          }}
          onLaunchGame={() => {
            if (lobbyModalMode === 'solo') {
              startSoloGame();
            } else if (wsConnectedRef.current && isHostRef.current) {
              mpRef.current?.sendLaunchRoom();
            } else {
              launchPlaying(0);
            }
          }}
          onClose={() => {
            setJoinedWaitingInLobby(false);
            setLobbyModalMode(null);
          }}
        />
      )}

      {/* Playing / Paused HUD */}
      {(phase === 'playing' || phase === 'paused') && (
        <GameHud
          hud={hud}
          minimapRef={minimapDataRef}
          muted={muted}
          minimalHud={Boolean(graphics.minimalHud)}
          isMobile={mobileDevice.isMobile}
          isPortrait={mobileDevice.isPortrait}
          isCompactLandscape={mobileDevice.isCompactLandscape}
          onToggleMute={toggleMute}
          onTogglePause={togglePause}
          onCycleWeather={cycleWeather}
          onCycleDensity={cycleDensity}
          onToggleCamera={toggleCameraMode}
          onToggleHazards={toggleHazards}
          onCycleCar={cycleCarLive}
          onTogglePassive={togglePassiveMode}
          onToggleSiren={toggleSiren}
          onToggleInteriorNeon={toggleInteriorNeon}
          onToggleDrivetrain={toggleDrivetrain}
          onTriggerEmp={triggerCopEmp}
          onTriggerPitRam={triggerCopPitRam}
          onTriggerJammer={triggerRobberJammer}
          onTriggerSmoke={triggerRobberSmoke}
          onCycleSpectator={handleCycleSpectator}
          onTouchInput={handleTouchInput}
          onSteerAxis={handleSteerAxis}
        />
      )}

      {/* Krillion Puffer Party Trivia Overlay */}
      {phase === 'playing' && krillionState?.active && (
        <KrillionOverlay
          krillionState={krillionState}
          selfId={selfIdRef.current || 'local_self'}
          feedback={krillionFeedback}
          onTypingChange={(txt) => {
            if (!isSoloRoomRef.current && wsConnectedRef.current) {
              mpRef.current?.sendKrillionTyping(txt);
              return;
            }
            const kr = krillionStateRef.current;
            const selfKey = selfIdRef.current || 'local_self';
            if (!kr || !kr.active || kr.turnPlayerId !== selfKey) return;
            const sc = kr.scores.find((s) => s.id === selfKey);
            if (sc) {
              sc.liveTyping = txt;
              setKrillionState({ ...kr });
            }
          }}
          onSubmitAnswer={(ans) => {
            if (!isSoloRoomRef.current && wsConnectedRef.current) {
              mpRef.current?.sendKrillionAnswer(ans);
              return;
            }
            const kr = krillionStateRef.current;
            if (!kr || !kr.active) return;
            const selfKey = selfIdRef.current || 'local_self';
            if (kr.turnPlayerId !== selfKey) {
              setKrillionFeedback({ ok: false, message: 'WAIT YOUR TURN!' });
              return;
            }
            const q = getKrillionQuestionById(kr.questionId);
            if (!q) return;
            const sc = kr.scores.find((s) => s.id === selfKey);
            if (!sc || sc.heartsLeft <= 0) return;
            const res = verifyKrillionAnswer(ans, q, q.lookupIndex);
            if (res.valid && res.canonicalKey) {
              if (kr.usedAnswers.includes(res.canonicalKey)) {
                setKrillionFeedback({
                  ok: false,
                  message: `Already used: ${res.matched} — try another!`,
                });
                return;
              }
              kr.usedAnswers.push(res.canonicalKey);
              const pts = res.points ?? 100;
              sc.score += pts;
              sc.answerCount += 1;
              sc.lastAnswer = res.matched;
              sc.lastTier = res.tier;
              sc.liveTyping = undefined;
              sc.bestMatch = res.matched;
              sc.bestTier = res.tier;
              setKrillionFeedback({
                ok: true,
                message: res.autocorrected
                  ? `Accepted: ${res.matched} (corrected from "${res.typed}")`
                  : `Accepted: ${res.matched}`,
                tier: res.tier,
                points: pts,
              });
              const hasNext = advanceKrillionTurn(kr);
              if (!hasNext) {
                kr.remainingSec = 0;
              }
            } else {
              setKrillionFeedback({
                ok: false,
                message:
                  res.reason === 'ambiguous_typo'
                    ? 'Ambiguous typo — be more specific!'
                    : res.reason === 'exact_required'
                      ? 'Exact spelling required on this prompt!'
                      : res.reason === 'too_short_for_autocorrect'
                        ? 'Too short for autocorrect — exact spelling needed!'
                        : 'Not recognized — try another!',
              });
            }
            setKrillionState({ ...kr });
          }}
        />
      )}

      {/* Pause Modal (No Room Settings for Leader; Multiplayer Cruise-Straight + Admin Freeze & Party Lobby Return!) */}
      {phase === 'paused' && (
        <PauseModal
          roomCode={roomCode}
          publicOrigin={publicOrigin}
          isHost={isHost}
          isMultiplayerMatch={isMultiplayerMatch}
          globalPaused={globalPaused}
          globalPausedBy={globalPausedBy}
          graphics={graphics}
          underglowEnabled={customization.underglowHex !== 'none'}
          onToggleUnderglow={toggleUnderglow}
          onGraphicsChange={handleGraphicsPatch}
          onToggleGlobalPause={handleToggleGlobalPause}
          onAdminReturnLobby={handleAdminReturnLobby}
          onPlayerReturnLobby={handlePlayerReturnLobby}
          onResume={togglePause}
          onRestart={() => {
            if (wsConnectedRef.current && isHostRef.current) {
              mpRef.current?.sendLaunchRoom();
            } else {
              launchPlaying(0);
            }
          }}
          onFinishRun={() => finishRun()}
          onReturnTitle={() => {
            keysPressedRef.current.clear();
            mpRef.current?.disconnect();
            setRoomCode('');
            roomCodeRef.current = '';
            setIsMultiplayerMatch(false);
            isSoloRoomRef.current = true;
            setPhase('title');
          }}
        />
      )}

      {/* Run Summary Modal */}
      {phase === 'gameover' && runSummary && (
        <RunSummaryModal
          summary={runSummary}
          onPlayAgain={() => {
            if (wsConnectedRef.current && isHostRef.current) {
              mpRef.current?.sendLaunchRoom();
            } else {
              launchPlaying(0);
            }
          }}
          onReturnTitle={() => {
            setRunSummary(null);
            if (!isSoloRoomRef.current && wsConnectedRef.current) {
              if (isHostRef.current) {
                mpRef.current?.sendAdminReturnLobby();
              } else {
                handlePlayerReturnLobby();
              }
            } else {
              mpRef.current?.disconnect();
              setRoomCode('');
              roomCodeRef.current = '';
              setPhase('title');
            }
          }}
        />
      )}
    </main>
  );
}
