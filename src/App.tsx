import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { GaragePanel } from './components/GaragePanel';
import { LobbyModal } from './components/LobbyModal';
import { MinimapDataRef } from './components/MinimapCanvas';
import { PauseModal, RunSummaryModal } from './components/StatusModal';
import { TitleScreen } from './components/TitleScreen';
import { MultiplayerClient } from './game/multiplayerClient';
import {
  applyCollisionImpact,
  createInitialPlayerState,
  resolveRivalRamming,
  resolveSolidCollisions,
  stepPlayerPhysics,
  updateProximityMultiplier,
  updateSlipstreamDraft,
} from './game/physics';
import { getRoadBoundsAtZ } from './game/roadLayout';
import { createInitialScoringState, evaluateTrafficScoring } from './game/scoring';
import { ShutoScene } from './game/ShutoScene';
import {
  preloadAllPopularGlbModels,
  preloadGlbCarModel,
  resolveGlbKeyForCar,
} from './game/glbCarLoader';
import { SoundEngine } from './game/soundEngine';
import {
  createTrafficState,
  reconcileSyncedTraffic,
  seedInitialTraffic,
  stepTrafficAI,
} from './game/trafficAI';
import { computeCarPerformance } from './game/tuning';
import {
  CameraMode,
  CopsRobbersState,
  CrewModeState,
  DEFAULT_GRAPHICS_SETTINGS,
  DEFAULT_ROOM_SETTINGS,
  DEFAULT_TUNING_SLIDERS,
  GAME_MODES,
  GameMode,
  GamePhase,
  GraphicsSettings,
  HudSnapshot,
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
  SyncedNpcPacket,
  TrafficDensity,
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
    parsed.model && ALL_CAR_MODELS.includes(parsed.model) ? parsed.model : 'rx7_yellow';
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
    build: createDefaultCustomization('rx7_yellow'),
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
  const initialCamMode: CameraMode =
    initialParams?.get('cam') === 'cockpit' ? 'cockpit' : 'chase';
  const initialModeParam = initialParams?.get('mode') as GameMode | null;
  const initialMapParam = initialParams?.get('map') as MapId | null;
  const initialRoleParam = initialParams?.get('role') as PlayerRole | null;
  const initialRoomParam =
    initialParams?.get('room')?.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12) || '';

  const [phase, setPhase] = useState<GamePhase>(initialAutostart ? 'playing' : 'title');
  const [playerName, setPlayerName] = useState<string>(() =>
    loadSavedDriverName(Boolean(initialRoomParam))
  );
  const [roomCode, setRoomCode] = useState<string>(initialRoomParam || 'SHUTO-01');
  const [isHost, setIsHost] = useState<boolean>(!initialRoomParam);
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
  }));
  const [playerRole, setPlayerRole] = useState<PlayerRole>(() =>
    initialRoleParam === 'cop' || initialRoleParam === 'robber' ? initialRoleParam : 'racer'
  );
  const [graphics, setGraphics] = useState<GraphicsSettings>(() => loadSavedGraphics());
  const [cameraMode, setCameraMode] = useState<CameraMode>(initialCamMode);
  const [muted, setMuted] = useState<boolean>(false);
  const [musicMuted, setMusicMuted] = useState<boolean>(false);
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

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    speedKmh: 182,
    rpm: 6.2,
    gear: 4,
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
    connectedCount: 4,
    roomCode: 'SHUTO-01',
    isHost: true,
    wsConnected: false,
    settings: roomSettings,
    role: playerRole,
    remainingSec: GAME_MODES[roomSettings.gameMode].durationSec,
    copsRobbers: {
      bustProgress: 0,
      targetName: '',
      isBeingBusted: false,
      busts: 0,
      evasions: 0,
      headstartRemainingSec: 0,
      copPlayerName: '',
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

  const playerStateRef = useRef(createInitialPlayerState());
  const scoringStateRef = useRef(createInitialScoringState(loadBestScore()));
  const trafficStateRef = useRef(createTrafficState());
  const syncedTrafficRef = useRef<SyncedNpcPacket[]>([]);
  const lastSyncedTrafficAtRef = useRef<number>(0);
  const remoteRacersRef = useRef<RemoteRacerState[]>([]);
  const popupsRef = useRef<ScorePopupEvent[]>([]);
  const keysPressedRef = useRef<Set<string>>(new Set());
  const touchInputRef = useRef<{
    left: boolean;
    right: boolean;
    boost: boolean;
    brake: boolean;
    handbrake: boolean;
  }>({
    left: false,
    right: false,
    boost: false,
    brake: false,
    handbrake: false,
  });

  const elapsedSecRef = useRef(0);
  const runSecondsRef = useRef(0);
  const remainingSecRef = useRef(GAME_MODES[roomSettings.gameMode].durationSec);
  const launchCountdownSecRef = useRef(0);
  const traumaRef = useRef(0);
  const hitstopRef = useRef(0);
  const speedTrapFlashRef = useRef(0);
  const lightningAlphaRef = useRef(0);
  const nextLightningAtRef = useRef(5.5);
  const overtakenRivalsRef = useRef<Set<string>>(new Set());
  const selfIdRef = useRef('');
  const selfSlotRef = useRef(2);
  const selfTagColorRef = useRef('#facc15');
  const wsConnectedRef = useRef(false);
  const pingMsRef = useRef(0);
  const customDirtyRef = useRef(true);
  const publicOriginRef = useRef(publicOrigin);
  const joinedWaitingInLobbyRef = useRef(false);

  const copsRobbersRef = useRef<CopsRobbersState>({
    bustProgress: 0,
    targetName: '',
    isBeingBusted: false,
    busts: 0,
    evasions: 0,
    headstartRemainingSec: 0,
    copPlayerName: '',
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
    minimapDataRef.current.mapId = roomSettings.mapId;
    minimapDataRef.current.oncomingTraffic = roomSettings.oncomingTraffic;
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
    if (garageOpen) {
      preloadAllPopularGlbModels();
    }
  }, [garageOpen]);

  useEffect(() => {
    const glbKey = resolveGlbKeyForCar(customization.model, playerRoleRef.current);
    if (glbKey) {
      preloadGlbCarModel(glbKey);
    }
  }, [customization.model, playerRole]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      preloadAllPopularGlbModels();
    }, 350);
    return () => window.clearTimeout(timer);
  }, []);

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
    const entries: LeaderboardEntry[] = [];

    for (const r of remoteRacersRef.current) {
      if (r.id === selfId || r.inLobby) continue;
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
    });

    entries.sort((a, b) => b.score - a.score);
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
          p.rpm = 2.1;
        }
      } else if (settingsRef.current.startType === 'standing') {
        p.speedKmh = 0;
        p.gear = 1;
        p.rpm = 2.1;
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
          settingsRef.current.trafficSpeed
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
        targetName: '',
        isBeingBusted: false,
        busts: 0,
        evasions: 0,
        headstartRemainingSec:
          settingsRef.current.gameMode === 'cops_robbers_pvp' ? 10 : 0,
        copPlayerName: copsRobbersRef.current.copPlayerName,
      };
      overtakenRivalsRef.current.clear();
      keysPressedRef.current.clear();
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
    soloSetupOpenRef.current = false;
    pendingCreateRoomRef.current = true;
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
    // Keep existing hosted room alive if returning from Title/Garage instead of kicking friends!
    if (
      wsConnectedRef.current &&
      isHostRef.current &&
      roomCodeRef.current &&
      roomCodeRef.current !== 'SHUTO-01' &&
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
          ? 'cop'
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

  const handleTeleportToPack = useCallback(() => {
    soundRef.current?.unlock();
    mpRef.current?.sendTeleportToPack();
  }, []);

  const handleRoomSettingsPatch = useCallback((patch: Partial<RoomSettings>) => {
    if (!isHostRef.current) return;
    const next: RoomSettings = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    minimapDataRef.current.mapId = next.mapId;
    minimapDataRef.current.oncomingTraffic = next.oncomingTraffic;
    if (patch.gameMode === 'cops_robbers') {
      playerRoleRef.current = 'robber';
      setPlayerRole('robber');
      playerStateRef.current.sirenOn = false;
    } else if (patch.gameMode === 'cops_robbers_pvp') {
      copsRobbersRef.current.headstartRemainingSec = 10;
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

  const finishRun = useCallback(() => {
    const lb = buildLeaderboard();
    const selfIdx = lb.findIndex((e) => e.isSelf);
    const p = playerStateRef.current;
    const s = scoringStateRef.current;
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
      gameMode: settingsRef.current.gameMode,
      bustsCount: copsRobbersRef.current.busts,
    });
    phaseRef.current = 'gameover';
    document.body.dataset.state = 'gameover';
    setPhase('gameover');
  }, [buildLeaderboard]);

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
    if (!settingsRef.current.allowCarSwitch) return;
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

  const togglePassiveMode = useCallback(() => {
    if (!settingsRef.current.passiveModeAllowed) return;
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

  const toggleFogLights = useCallback(() => {
    setCustomization((prev) => {
      const next = { ...prev, fogLightsOn: !prev.fogLightsOn };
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

  const toggleMusic = useCallback(() => {
    soundRef.current?.unlock();
    setMusicMuted((prev) => {
      const next = !prev;
      soundRef.current?.setMusicMuted(next);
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
    (key: 'left' | 'right' | 'boost' | 'brake' | 'handbrake', pressed: boolean) => {
      soundRef.current?.unlock();
      touchInputRef.current[key] = pressed;
    },
    []
  );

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
      if (e.code === 'KeyN' && !e.repeat) {
        toggleMusic();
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
        if (e.code === 'KeyH' && !e.repeat) {
          toggleHazards();
          return;
        }
        if (e.code === 'KeyC' && !e.repeat) {
          toggleCameraMode();
          return;
        }
        if (e.code === 'KeyG' && !e.repeat) {
          cycleCarLive();
          return;
        }
        if (e.code === 'KeyB' && !e.repeat) {
          togglePassiveMode();
          return;
        }
        if (e.code === 'KeyL' && !e.repeat) {
          toggleFogLights();
          return;
        }
        if (e.code === 'KeyI' && !e.repeat) {
          toggleInteriorNeon();
          return;
        }
        if (e.code === 'KeyX' && !e.repeat) {
          toggleDrivetrain();
          return;
        }
        if (e.code === 'KeyK' && !e.repeat) {
          toggleSiren();
          return;
        }
        if (e.code === 'KeyJ' && !e.repeat) {
          handleTeleportToPack();
          return;
        }
        if (e.code === 'KeyR' && !e.repeat) {
          resetRunState(0);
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
      touchInputRef.current.left = false;
      touchInputRef.current.right = false;
      touchInputRef.current.boost = false;
      touchInputRef.current.brake = false;
      touchInputRef.current.handbrake = false;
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
    resetRunState,
    startSoloGame,
    toggleCameraMode,
    toggleDrivetrain,
    toggleFogLights,
    toggleHazards,
    toggleInteriorNeon,
    toggleMusic,
    toggleMute,
    togglePassiveMode,
    togglePause,
    toggleSiren,
    handleTeleportToPack,
  ]);

  // Mount Three.js scene, WebSocket multiplayer, Audio, and Main Simulation Loop ONCE
  useEffect(() => {
    const mountEl = webglMountRef.current;
    const overlayEl = overlayCanvasRef.current;
    if (!mountEl || !overlayEl) return;

    seedInitialTraffic(trafficStateRef.current, 0, settingsRef.current.density, Math.random);

    const sound = new SoundEngine();
    sound.setCarModel(customizationRef.current.model);
    soundRef.current = sound;

    const scene = new ShutoScene(
      mountEl,
      overlayEl,
      customizationRef.current.model,
      settingsRef.current.weather,
      graphicsRef.current.resolution
    );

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
        setRoomSettings(info.settings);
        setRoomPhaseState('racing');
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
      onLobbyError: (message) => {
        pendingCreateRoomRef.current = false;
        pendingJoinStartRef.current = false;
        setJoinedWaitingInLobby(false);
        setLobbyError(message);
      },
      onSettingsUpdate: (settings, hostId) => {
        // Never overwrite user's pending Solo Setup picks with stale background default room broadcasts!
        if (soloSetupOpenRef.current || pendingCreateRoomRef.current) return;
        settingsRef.current = settings;
        minimapDataRef.current.mapId = settings.mapId;
        minimapDataRef.current.oncomingTraffic = settings.oncomingTraffic;
        setRoomSettings(settings);
        const nowHost = hostId === selfIdRef.current;
        isHostRef.current = nowHost;
        setIsHost(nowHost);
      },
      onSessionMeta: (meta) => {
        if (GAME_MODES[settingsRef.current.gameMode].durationSec > 0) {
          remainingSecRef.current = meta.remainingSec;
        }
        launchCountdownSecRef.current = Math.max(0, meta.countdownRemainingSec ?? 0);
        crewStateRef.current = meta.crewState;
        copsRobbersRef.current.headstartRemainingSec = meta.headstartRemainingSec ?? 0;
        if (meta.copPlayerName !== undefined) {
          copsRobbersRef.current.copPlayerName = meta.copPlayerName;
        }
      },
      onRoomEvent: (ev) => {
        scoringStateRef.current.activeBannerTitle = ev.message;
        scoringStateRef.current.activeBannerSub =
          ev.kind === 'bust'
            ? 'KEISHICHO INTERCEPTOR BUST!'
            : ev.kind === 'crew_crash'
              ? 'CREW MULTIPLIER RESET TO x1.0!'
              : 'EXPRESSWAY BROADCAST';
        scoringStateRef.current.bannerTimer = 2.6;

        if (ev.kind === 'bust') {
          const wasMeBusted = ev.robberId === selfIdRef.current;
          const wasMeCop = ev.copId === selfIdRef.current;
          sound.playBustStinger(wasMeBusted);
          if (wasMeCop) {
            copsRobbersRef.current.busts += 1;
            scoringStateRef.current.bustsCount += 1;
            scoringStateRef.current.score += 2500;
          }
          if (wasMeBusted) {
            scoringStateRef.current.combo = 1.0;
            playerStateRef.current.speedKmh = Math.min(playerStateRef.current.speedKmh, 130);
          }
          copsRobbersRef.current.bustProgress = 0;
        } else if (ev.kind === 'crew_crash') {
          scoringStateRef.current.combo = 1.0;
          scoringStateRef.current.speedCombo = 1.0;
        }
      },
      onRammed: (info) => {
        const p = playerStateRef.current;
        if (p.passiveMode) return;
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
        if (me && me.role && me.role !== playerRoleRef.current) {
          playerRoleRef.current = me.role;
          setPlayerRole(me.role);
          playerStateRef.current.sirenOn = me.role === 'cop';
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
    const hasCustomInitParams = Boolean(initialModeParam || initialMapParam || initialRoleParam);
    if (hasCustomInitParams) {
      mp.createLobby(
        playerNameRef.current,
        customizationRef.current.model,
        customizationRef.current,
        settingsRef.current,
        playerRoleRef.current
      );
    } else if (!initialRoomParam) {
      mp.connect(roomCodeRef.current, playerNameRef.current, customizationRef.current.model, {
        strict: false,
        customization: customizationRef.current,
      });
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

      if (curPhase !== 'paused') {
        elapsedSecRef.current += dt;
        traumaRef.current = Math.max(0, traumaRef.current - dt * 1.85);
        speedTrapFlashRef.current = Math.max(0, speedTrapFlashRef.current - dt * 2.8);
        lightningAlphaRef.current = Math.max(0, lightningAlphaRef.current - dt * 2.2);

        // Thunder Storm lightning flashes + rumble
        if (activeSettings.weather === 'thunder_storm') {
          if (elapsedSecRef.current >= nextLightningAtRef.current) {
            lightningAlphaRef.current = 0.95;
            nextLightningAtRef.current = elapsedSecRef.current + 5.5 + Math.random() * 8.5;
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
            }
          );
          stepTrafficAI(traffic, player.z, activeSettings.density, dt, Math.random, player.speedKmh, player.x, false, {
            mapId: activeSettings.mapId,
            trafficPreset: activeSettings.trafficPreset,
            trafficSpeed: activeSettings.trafficSpeed,
            oncomingTraffic: activeSettings.oncomingTraffic,
          });
          resolveSolidCollisions(player, traffic.npcs, activeSettings.mapId, activeSettings.oncomingTraffic);
          minimapDataRef.current.npcs = traffic.npcs;
          minimapDataRef.current.oncomingTraffic = activeSettings.oncomingTraffic;
        }
      } else if (curPhase === 'playing') {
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

          const input: PlayerInput = {
            throttle: keys.has('KeyW') || keys.has('ArrowUp'),
            brake: keys.has('KeyS') || keys.has('ArrowDown') || touch.brake,
            left: keys.has('KeyA') || keys.has('ArrowLeft') || touch.left,
            right: keys.has('KeyD') || keys.has('ArrowRight') || touch.right,
            boost: keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.boost,
            handbrake: keys.has('Space') || touch.handbrake,
            highBeams: keys.has('KeyF'),
            lookLeft: keys.has('KeyQ'),
            lookRight: keys.has('KeyE'),
          };

          const headstartFrozen =
            isPvpCr &&
            playerRoleRef.current === 'cop' &&
            copsRobbersRef.current.headstartRemainingSec > 0;
          const isPvpCopActive = isPvpCr && playerRoleRef.current === 'cop' && !headstartFrozen;

          updateSlipstreamDraft(player, traffic.npcs);
          const physRes = stepPlayerPhysics(player, input, dt, elapsedSecRef.current, true, {
            physicsTier: activeSettings.physicsTier,
            drivetrain: activeBuild.drivetrain,
            mapId: activeSettings.mapId,
            antiCheeseShoulder: activeSettings.antiCheeseShoulder,
            carModel: activeBuild.model,
            tuning: activeBuild.tuning,
            forceStock: activeSettings.tuneMode === 'stock',
            headstartFrozen,
            startHoldFrozen: launchCountdownSecRef.current > 0,
            copSpeedBonusKmh: isPvpCopActive ? 18 : 0,
            copNosBonusMult: isPvpCopActive ? 1.45 : 1.0,
            oncomingTraffic: activeSettings.oncomingTraffic,
          });

          // Use server-authoritative shared traffic when connected on Wi-Fi, else local Traffic 2.0
          const hasFreshServerTraffic =
            wsConnectedRef.current &&
            syncedTrafficRef.current.length > 0 &&
            now - lastSyncedTrafficAtRef.current < 2600;

          let yieldedNpcs: typeof traffic.npcs = [];
          if (hasFreshServerTraffic) {
            const packetAgeSec = Math.max(0, (now - lastSyncedTrafficAtRef.current) / 1000);
            reconcileSyncedTraffic(
              traffic,
              syncedTrafficRef.current,
              dt,
              packetAgeSec,
              activeSettings.mapId
            );
          } else {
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
                mapId: activeSettings.mapId,
                trafficPreset: activeSettings.trafficPreset,
                trafficSpeed: activeSettings.trafficSpeed,
                oncomingTraffic: activeSettings.oncomingTraffic,
              }
            );
            yieldedNpcs = trafficRes.yieldedNpcs;
          }

          // Keep minimap NPC list & oncoming layout synced in real time
          minimapDataRef.current.npcs = traffic.npcs;
          minimapDataRef.current.oncomingTraffic = activeSettings.oncomingTraffic;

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

          // Passive Mode Ghosting skips solid collisions & rival ramming!
          const solidRes = player.passiveMode
            ? { collidedNpc: null, impactKind: null, impactSeverity: 0 }
            : resolveSolidCollisions(
                player,
                traffic.npcs,
                activeSettings.mapId,
                activeSettings.oncomingTraffic,
                playerPerf.ramMass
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
            });
          }

          // Solid Player-to-Player & Player-to-Bot Ramming Physics using EXACT rendered visual positions (blocked by intervening NPCs!)
          if (!player.passiveMode && !headstartFrozen) {
            const renderedMap = new Map(scene.getRenderedRivals().map((v) => [v.id, v]));
            const alignedRivals = remoteRacersRef.current.map((r) => {
              const vis = renderedMap.get(r.id);
              return vis ? { ...r, x: vis.x, z: vis.z } : r;
            });
            const ramRes = resolveRivalRamming(
              player,
              alignedRivals,
              selfIdRef.current,
              playerPerf.ramMass,
              activeSettings.mapId,
              activeSettings.oncomingTraffic,
              traffic.npcs
            );
            if (ramRes.rammedRacer) {
              sound.playRamImpact();
              traumaRef.current = Math.min(1, traumaRef.current + 0.42 + ramRes.intensity * 0.35);
              mp.sendRamHit(ramRes.rammedRacer.id, ramRes.pushVxOnTarget, ramRes.speedDropOnTarget);
              scoring.lastEventId += 1;
              popupsRef.current.push({
                id: scoring.lastEventId,
                kind: 'ram',
                label: `RAM! ${ramRes.rammedRacer.name}`,
                sublabel: 'DOOR-TO-DOOR SLAM',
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
            sound.playExhaustPop();
          }
          if (physRes.hitGuardrail) {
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

          // Cops & Robbers Local Pursuit Meter (both AI Patrol & Player Cop PvP!)
          if (isAnyCr && copsRobbersRef.current.headstartRemainingSec <= 0) {
            const selfId = selfIdRef.current;
            const myRole = playerRoleRef.current;
            let closestDist = Infinity;
            let closestOpponent: RemoteRacerState | null = null;
            for (const r of remoteRacersRef.current) {
              if (r.id === selfId || r.passiveMode) continue;
              const isOpponent =
                (myRole === 'cop' && r.role !== 'cop') || (myRole !== 'cop' && r.role === 'cop');
              if (!isOpponent) continue;
              const d = Math.hypot(r.x - player.x, r.z - player.z);
              if (d < closestDist) {
                closestDist = d;
                closestOpponent = r;
              }
            }
            const cr = copsRobbersRef.current;
            if (closestOpponent && closestDist < 17) {
              cr.targetName = closestOpponent.name;
              cr.isBeingBusted = myRole !== 'cop';
              cr.bustProgress = Math.min(100, cr.bustProgress + dt * 36);
              if (cr.bustProgress >= 100 && !wsConnectedRef.current) {
                cr.bustProgress = 0;
                if (myRole === 'cop') {
                  cr.busts += 1;
                  scoring.bustsCount += 1;
                  scoring.score += 2500;
                  scoring.activeBannerTitle = `BUSTED ${closestOpponent.name}! +2500`;
                  scoring.activeBannerSub = 'KEISHICHO PURSUIT TAKEDOWN';
                  scoring.bannerTimer = 2.4;
                  sound.playBustStinger(false);
                } else {
                  scoring.combo = 1.0;
                  sound.playBustStinger(true);
                }
              }
            } else {
              if (cr.bustProgress > 35 && myRole !== 'cop' && closestDist > 42) {
                cr.evasions += 1;
                scoring.score += 1200;
                scoring.activeBannerTitle = 'PURSUIT EVADED! +1200';
                scoring.activeBannerSub = 'OUTRAN KEISHICHO INTERCEPTOR';
                scoring.bannerTimer = 2.0;
                sound.playBustStinger(false);
                cr.bustProgress = 0;
              } else {
                cr.bustProgress = Math.max(0, cr.bustProgress - dt * 28);
              }
            }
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
          } else if (solidRes.collidedNpc && solidRes.impactKind === 'scrape') {
            // Light paint scrape while needling — subtle metallic graze, NO dead-stop or combo wipe!
            traumaRef.current = Math.max(traumaRef.current, 0.24);
            sound.playRamImpact();
          } else if (solidRes.collidedNpc) {
            traumaRef.current = Math.max(traumaRef.current, 0.28);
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

          // Warm Smooth Engine Synth + Clean NOS Surge + Tire Slip Screech + Cop Siren
          sound.updateEngine(player.rpm, player.isBoosting, player.hazardsOn, elapsedSecRef.current, {
            speedKmh: player.speedKmh,
            sirenOn: player.sirenOn && playerRoleRef.current === 'cop',
            inOverdrive: player.flowTier >= 2,
            isCockpit: cameraModeRef.current === 'cockpit',
            tireSlip: player.tireSlip,
          });

          // Timed mode finish check
          if (modeDuration > 0 && runSecondsRef.current > 2 && remainingSecRef.current <= 0) {
            finishRun();
          }

          // Broadcast player state over WebSocket at ~20Hz (include customization only when changed!)
          if (now - lastNetSend >= 50) {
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
              hazardsOn: player.hazardsOn,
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

      // Render 3D pixel highway, 3D Underground Showroom Bay, flyovers, enclosed cockpit & 2D FX overlay
      const keysForLook = keysPressedRef.current;
      const lookDir: -1 | 0 | 1 =
        keysForLook.has('KeyQ') && !keysForLook.has('KeyE')
          ? -1
          : keysForLook.has('KeyE') && !keysForLook.has('KeyQ')
            ? 1
            : 0;

      const currentRoadInfo = getRoadBoundsAtZ(player.z, activeSettings.mapId);
      const inShowroom = curPhase === 'title' && garageOpenRef.current;
      const rhVal = activeBuild.tuning?.sliders?.rideHeight ?? DEFAULT_TUNING_SLIDERS.rideHeight;
      const rideHeightOffset = ((rhVal - 45) / 55) * 0.095;

      scene.renderFrame(
        {
          phase: curPhase,
          player,
          playerCarModel: activeBuild.model,
          playerCustomization: activeBuild,
          playerRole: inShowroom ? 'racer' : playerRoleRef.current,
          mapId: activeSettings.mapId,
          oncomingTraffic: activeSettings.oncomingTraffic,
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
        },
        dt
      );

      // Push throttled HUD snapshot (~12Hz)
      if (now - lastHudPush >= 80) {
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
          speedKmh: Math.round(player.speedKmh),
          rpm: player.rpm,
          gear: player.gear,
          nos: player.nos,
          maxNos: player.maxNos,
          isBoosting: player.isBoosting,
          hazardsOn: player.hazardsOn,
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
          roomCode: roomCodeRef.current || 'SHUTO-01',
          isHost: isHostRef.current,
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
    <main className="relative w-screen h-screen overflow-hidden bg-[#070b14]">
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

      {/* Subtle retro CRT scanlines */}
      <div className="scanline-overlay absolute inset-0 z-10 opacity-40" aria-hidden="true" />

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
        />
      )}

      {/* Live 3D Underground Showroom Garage, Balanced Tuning & Graphics Drawer */}
      {phase === 'title' && garageOpen && (
        <GaragePanel
          customization={customization}
          graphics={graphics}
          lobbyTuneMode={roomSettings.tuneMode}
          autoSpin={showroomAutoSpin}
          onChange={setCustomization}
          onGraphicsChange={handleGraphicsPatch}
          onToggleAutoSpin={() => setShowroomAutoSpin((prev) => !prev)}
          onResetCamera={() => {
            showroomYawRef.current = 0.68;
            showroomPitchRef.current = 0.22;
          }}
          onClose={() => setGarageOpen(false)}
          onDriveNow={startSoloGame}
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
            mpRef.current?.connect(
              'SHUTO-01',
              playerNameRef.current || 'NIGHT_RUNNER',
              customizationRef.current.model,
              { strict: false, customization: customizationRef.current }
            );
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
          musicMuted={musicMuted}
          onToggleMute={toggleMute}
          onToggleMusic={toggleMusic}
          onTogglePause={togglePause}
          onCycleWeather={cycleWeather}
          onCycleDensity={cycleDensity}
          onToggleCamera={toggleCameraMode}
          onToggleHazards={toggleHazards}
          onCycleCar={cycleCarLive}
          onTogglePassive={togglePassiveMode}
          onToggleSiren={toggleSiren}
          onToggleFog={toggleFogLights}
          onToggleInteriorNeon={toggleInteriorNeon}
          onToggleDrivetrain={toggleDrivetrain}
          onTeleportToPack={handleTeleportToPack}
          onTouchInput={handleTouchInput}
        />
      )}

      {/* Pause & Live Host Admin Modal */}
      {phase === 'paused' && (
        <PauseModal
          roomCode={roomCode}
          publicOrigin={publicOrigin}
          isHost={isHost}
          settings={roomSettings}
          playerRole={playerRole}
          graphics={graphics}
          musicMuted={musicMuted}
          onSettingsChange={handleRoomSettingsPatch}
          onRoleChange={handleRoleChange}
          onGraphicsChange={handleGraphicsPatch}
          onToggleMusic={toggleMusic}
          onResume={togglePause}
          onRestart={() => {
            if (wsConnectedRef.current && isHostRef.current && roomCodeRef.current !== 'SHUTO-01') {
              mpRef.current?.sendLaunchRoom();
            } else {
              resetRunState(0);
              setPhase('playing');
            }
          }}
          onFinishRun={finishRun}
          onReturnTitle={() => {
            keysPressedRef.current.clear();
            mpRef.current?.sendLobbyState(true);
            setPhase('title');
          }}
        />
      )}

      {/* Run Summary Modal */}
      {phase === 'gameover' && runSummary && (
        <RunSummaryModal
          summary={runSummary}
          onPlayAgain={() => {
            if (wsConnectedRef.current && isHostRef.current && roomCodeRef.current !== 'SHUTO-01') {
              mpRef.current?.sendLaunchRoom();
            } else {
              launchPlaying(0);
            }
          }}
          onReturnTitle={() => {
            setRunSummary(null);
            setPhase('title');
          }}
        />
      )}
    </main>
  );
}
