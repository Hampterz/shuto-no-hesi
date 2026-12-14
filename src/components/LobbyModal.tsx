import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Crown,
  Flame,
  Globe,
  Heart,
  Info,
  Link2,
  Lock,
  Play,
  RefreshCw,
  Shield,
  Users,
  Wifi,
  Wind,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { clampMaxHearts, isHeartsEligibleMode } from '../game/modes';
import {
  AiCopDifficulty,
  AiCopHeatMode,
  BotDifficulty,
  CarClassFilter,
  GAME_MODES,
  GAME_MODE_ORDER,
  MAP_ORDER,
  MAP_PRESETS,
  MapId,
  PhysicsTier,
  PlayerRole,
  PvpCaughtMode,
  RemoteRacerState,
  RoomSettings,
  StartType,
  TrafficDensity,
  TrafficPreset,
  TrafficSpeedPreset,
  TuneMode,
} from '../game/types';
import { WEATHER_ORDER, WEATHER_PRESETS } from '../game/weatherPresets';
import { MapPreviewCard } from './MapPreviewCard';
import { SettingTooltip } from './SettingTooltip';

interface LanRoomSummary {
  roomCode: string;
  humanCount: number;
  totalRacers: number;
  phase?: 'lobby' | 'racing';
  gameMode: string;
  mapId: string;
  weather: string;
  density: string;
  hostName: string;
}

interface LanInfoResponse {
  lanIp: string;
  port: number;
  lanUrl: string;
  publicUrl?: string;
  tunnelStatus?: 'idle' | 'starting' | 'ready' | 'error' | 'unavailable';
  tunnelError?: string;
  isLocalRequest?: boolean;
  rooms: LanRoomSummary[];
}

interface InviteRoomPreview {
  found: boolean;
  roomCode: string;
  hostName?: string;
  humanCount?: number;
  maxPlayers?: number;
  phase?: 'lobby' | 'racing';
  settings?: RoomSettings;
  racers?: Array<{
    name: string;
    carModel: string;
    slot: number;
    tagColor: string;
    isHost: boolean;
  }>;
  message?: string;
}

interface LobbyModalProps {
  mode: 'solo' | 'create' | 'join';
  roomCode: string;
  initialJoinCode?: string;
  joinedWaitingInLobby?: boolean;
  roomPhase?: 'lobby' | 'racing';
  playerName: string;
  onPlayerNameChange?: (name: string) => void;
  settings: RoomSettings;
  playerRole: PlayerRole;
  isHost: boolean;
  wsConnected: boolean;
  racers: RemoteRacerState[];
  selfId: string;
  lobbyError: string;
  publicOrigin?: string;
  onPublicOriginChange?: (origin: string) => void;
  onClearError: () => void;
  onSettingsChange: (patch: Partial<RoomSettings>) => void;
  onRoleChange: (role: PlayerRole) => void;
  onJoinLobby: (code: string, preferredRole: PlayerRole) => void;
  onOpenGarage?: () => void;
  onLeaveWaitingLobby?: () => void;
  onLaunchGame: () => void;
  onClose: () => void;
}

const DENSITY_OPTIONS: Array<{ id: TrafficDensity; label: string; tip: string }> = [
  {
    id: 'adaptive',
    label: 'ADAPTIVE',
    tip: 'Dynamic traffic waves that swell from open midnight stretches into intense rush-hour pockets, then ease off again.',
  },
  { id: 'light', label: 'LIGHT', tip: 'Sparse midnight traffic with huge weaving corridors — ideal for 185+ MPH top-speed pulls.' },
  { id: 'normal', label: 'MEDIUM', tip: 'Balanced Tokyo expressway flow with steady lane-cutting pockets.' },
  { id: 'rush_hour', label: 'HEAVY', tip: 'Dense No Hesi traffic requiring razor-sharp diagonal weaving (always leaves escape gaps).' },
  { id: 'midnight_jam', label: 'MAX JAM', tip: 'Extreme wall-to-wall traffic intensity with tight 1-lane escape gaps always preserved.' },
];

const TRAFFIC_PRESET_OPTIONS: Array<{ id: TrafficPreset; label: string; tip: string }> = [
  { id: 'realistic', label: 'REALISTIC', tip: 'Natural commuters signaling cleanly before lane changes and yielding to your high-beams [F].' },
  { id: 'dense', label: 'DENSE 2.0', tip: 'Tighter multi-lane traffic pockets with more frequent overtaking and convoy merges.' },
  { id: 'aggressive', label: 'AGGRESSIVE', tip: 'Unpredictable late-night drivers making quicker lane cuts and sudden braking.' },
];

const TRAFFIC_SPEED_OPTIONS: Array<{ id: TrafficSpeedPreset; label: string; tip: string }> = [
  {
    id: 'adaptive',
    label: 'ADAPTIVE',
    tip: 'Live mixed traffic speeds: spawns slowpokes, normal commuters, fast speeders, and rogue street racers.',
  },
  { id: 'realistic', label: 'REALISTIC', tip: 'Authentic expressway cruising speeds (44–65 MPH) for classic high-speed speed differential.' },
  { id: 'standard', label: 'STANDARD', tip: 'Brisk arcade highway pace (53–78 MPH) with smoother closing speeds.' },
  { id: 'fast', label: 'FAST', tip: 'Fast-moving midnight traffic (65–90 MPH) for flowing high-velocity weaves.' },
];

const PHYSICS_TIER_OPTIONS: Array<{ id: PhysicsTier; label: string; tip: string }> = [
  { id: 'spec', label: 'SPEC', tip: 'Planted, forgiving arcade grip for effortless close-call combos.' },
  { id: 'tuned', label: 'TUNED', tip: 'Balanced street-tuner physics with crisp diagonal weave steering and progressive brake slip.' },
  { id: 'realistic', label: 'SRP REAL', tip: 'Authentic wet-highway weight transfer — hard braking mid-turn triggers tire slip and countersteer.' },
];

const TUNE_MODE_OPTIONS: Array<{ id: TuneMode; label: string; tip: string }> = [
  {
    id: 'tuned',
    label: 'CUSTOM TUNES',
    tip: 'Players bring their custom Garage engine, tire, aero, brake, and weight tunes (balanced with pros and cons).',
  },
  {
    id: 'stock',
    label: 'STOCK ONLY',
    tip: 'Pure driver skill: all cars run equal OEM stock performance while keeping their visual paint and underglow.',
  },
];

const START_TYPE_OPTIONS: Array<{ id: StartType; label: string; tip: string }> = [
  {
    id: 'rolling',
    label: 'ROLLING START',
    tip: 'Instant 113 MPH rolling highway entry onto the Shuto Expressway.',
  },
  {
    id: 'standing',
    label: 'STARTING LINE',
    tip: 'All players and bots line up at 0 MPH on the starting grid for a 3-2-1-GO countdown. Hold [W] to rev.',
  },
];

const AI_COP_HEAT_OPTIONS: Array<{ id: AiCopHeatMode; label: string; tip: string }> = [
  {
    id: 'escalating',
    label: 'ESCALATING 1★→5★',
    tip: 'Wanted heat climbs during active pursuit and cools down when you shake the cops: 1-2★ cruisers & shoulder ambushes, 3★ rolling roadblocks, 4-5★ Interceptors + Helicopter!',
  },
  {
    id: 'static',
    label: 'STATIC PATROL',
    tip: 'Classic steady Keishicho patrol chase from behind without escalating roadblocks or helicopter spotlights.',
  },
];

const AI_COP_DIFFICULTY_OPTIONS: Array<{ id: AiCopDifficulty; label: string; color: string; tip: string }> = [
  { id: 'chill', label: 'CHILL', color: '#4ade80', tip: 'Forgiving cruisers (up to ~154 MPH) with lighter PIT aggression and slower chopper airspeed.' },
  { id: 'street', label: 'STREET', color: '#38bdf8', tip: 'Balanced Keishicho pursuit (up to ~175 MPH) with active PIT rams, EMPs, and lane boxing.' },
  { id: 'pro', label: 'PRO', color: '#fde047', tip: 'Relentless interceptors (up to ~195 MPH) staging shoulder ambushes ahead and fast flanking pins.' },
  { id: 'hard', label: 'HARD', color: '#f43f5e', tip: 'Maximum lockdown units (up to ~214 MPH) with ruthless PIT slams, quick EMPs, and fast chopper pursuit.' },
];

const PVP_CAUGHT_OPTIONS: Array<{ id: PvpCaughtMode; label: string; tip: string }> = [
  {
    id: 'turn_cop',
    label: 'TURN INTO COP',
    tip: 'Infection pursuit: busted robbers switch to Keishicho Cops with Siren EMP [E] and Pit Ram [R] to hunt remaining outlaws.',
  },
  {
    id: 'spectate',
    label: 'SPECTATE PLAYERS',
    tip: 'Elimination pursuit: caught robbers enter live Spectator Cam and can switch freely between any surviving player ([A]/[D]).',
  },
];

const BOT_NAMES = [
  'TOKYO_RUNNER',
  'NEON_PULSE',
  'APEX_99',
  'CHASER_01',
  'WANGAN_GHOST',
  'SHUTO_VIPER',
];

const CLASS_FILTER_OPTIONS: Array<{ id: CarClassFilter; label: string; tip: string }> = [
  { id: 'open', label: 'OPEN ALL', tip: 'All street, JDM, and supercar chassis are allowed in the lobby.' },
  { id: 'jdm_legends', label: 'JDM LEGENDS', tip: 'Restricts live car switching to AWD/touring icons & grand tourers.' },
  { id: 'vtec_rotary', label: 'VTEC / ROTARY', tip: 'Restricts live car switching to agile rotary, VTEC, and lightweight coupes.' },
];

const BOT_DIFFICULTIES: Array<{ id: BotDifficulty; label: string; color: string; tip: string }> = [
  { id: 'chill', label: 'CHILL', color: '#4ade80', tip: 'Relaxed AI cruising around 120–134 MPH — easy to draft and overtake.' },
  { id: 'street', label: 'STREET', color: '#38bdf8', tip: 'Fun street rival pace (134–149 MPH) that weaves realistically around traffic.' },
  { id: 'pro', label: 'PRO', color: '#fde047', tip: 'Fast midnight runner (146–163 MPH) chaining close calls without cheating.' },
  { id: 'wangan', label: 'WANGAN', color: '#f43f5e', tip: 'Top-tier Wangan ace (158–175 MPH) pushing hard on open straights.' },
];

const RULE_TOGGLES = [
  {
    key: 'allowCarSwitch' as const,
    label: 'LIVE CAR [G]',
    tip: 'Allow swapping between unlocked cars mid-drive in Solo runs by pressing [G] (disabled in PvP multiplayer).',
  },
  {
    key: 'passiveModeAllowed' as const,
    label: 'PASSIVE [B]',
    tip: 'Allow drivers to toggle Ghost Passive Mode [B] to cruise without colliding with traffic.',
  },
  {
    key: 'antiCheeseShoulder' as const,
    label: 'ANTI-CHEESE',
    tip: 'Prevents players from farming proximity score by camping safely on the outer shoulder.',
  },
];

export const LobbyModal: React.FC<LobbyModalProps> = ({
  mode,
  roomCode,
  initialJoinCode = '',
  joinedWaitingInLobby = false,
  playerName,
  onPlayerNameChange,
  settings,
  isHost,
  wsConnected,
  racers,
  selfId,
  lobbyError,
  publicOrigin = '',
  onPublicOriginChange,
  onClearError,
  onSettingsChange,
  onRoleChange,
  onJoinLobby,
  onOpenGarage,
  onLeaveWaitingLobby,
  onLaunchGame,
  onClose,
}) => {
  const [lanInfo, setLanInfo] = useState<LanInfoResponse | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState<string>(initialJoinCode);
  const [invitePreview, setInvitePreview] = useState<InviteRoomPreview | null>(null);
  const [preferredJoinRole, setPreferredJoinRole] = useState<PlayerRole>('robber');
  const [copiedField, setCopiedField] = useState<'code' | 'url' | 'lan' | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [hoveredMapId, setHoveredMapId] = useState<MapId | null>(null);
  const [hoverTip, setHoverTip] = useState<string>(
    'Hover over any setting for 1 second for a detailed tooltip, or hover any Map to preview its route!'
  );

  const isConfigMode = mode === 'create' || mode === 'solo';
  const canEdit = mode === 'solo' || isHost;

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCodeInput(initialJoinCode);
    }
  }, [initialJoinCode]);

  const fetchLanInfo = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/lan-info');
      if (res.ok) {
        const data = (await res.json()) as LanInfoResponse;
        setLanInfo(data);
        if (data.publicUrl) {
          onPublicOriginChange?.(data.publicUrl);
        }
      }
    } catch {
      // Ignore offline fetch failures
    } finally {
      setRefreshing(false);
    }
  }, [onPublicOriginChange]);

  useEffect(() => {
    fetchLanInfo();
    const timer = window.setInterval(fetchLanInfo, 3000);
    return () => window.clearInterval(timer);
  }, [fetchLanInfo]);

  useEffect(() => {
    const code = joinCodeInput.trim();
    if (mode !== 'join' || code.length < 3 || joinedWaitingInLobby) {
      setInvitePreview(null);
      return;
    }
    let cancelled = false;
    const loadPreview = async () => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
        const data = (await res.json()) as InviteRoomPreview;
        if (!cancelled) {
          setInvitePreview(data);
        }
      } catch {
        // ignore
      }
    };
    loadPreview();
    const t = window.setInterval(loadPreview, 3500);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [joinCodeInput, mode, joinedWaitingInLobby]);

  const copyText = (text: string, field: 'code' | 'url' | 'lan') => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedField(field);
    window.setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1800);
  };

  const effectivePublicBase =
    lanInfo?.publicUrl ||
    (publicOrigin &&
    !publicOrigin.includes('localhost') &&
    !publicOrigin.includes('127.0.0.1')
      ? publicOrigin
      : '') ||
    (typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1' &&
    !/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(window.location.hostname)
      ? window.location.origin
      : '');
  const shareInviteUrl = effectivePublicBase && roomCode
    ? `${effectivePublicBase}/?room=${encodeURIComponent(roomCode)}`
    : '';
  const lanInviteUrl = lanInfo?.lanUrl && roomCode
    ? `${lanInfo.lanUrl}/?room=${encodeURIComponent(roomCode)}`
    : '';

  const applyPatch = (patch: Partial<RoomSettings>) => {
    if (!canEdit) return;
    onSettingsChange(patch);
  };

  const setBotCount = (count: number) => {
    const clamped = Math.max(0, Math.min(6, count));
    applyPatch({
      botCount: clamped,
      aiBotsEnabled: clamped > 0,
    });
  };

  const setBotDifficultyAt = (index: number, diff: BotDifficulty) => {
    const next = [...(settings.botDifficulties ?? ['street', 'pro', 'chill', 'street', 'pro', 'wangan'])];
    while (next.length < 6) next.push('street');
    next[index] = diff;
    applyPatch({ botDifficulties: next });
  };

  const addBot = () => {
    const cur = settings.aiBotsEnabled ? Math.max(0, Math.min(6, settings.botCount ?? 0)) : 0;
    if (cur >= 6) return;
    setBotCount(cur + 1);
  };

  const removeBotAt = (index: number) => {
    const cur = settings.aiBotsEnabled ? Math.max(0, Math.min(6, settings.botCount ?? 0)) : 0;
    if (cur <= 0) return;
    const nextDiffs = [...(settings.botDifficulties ?? ['street', 'pro', 'chill', 'street', 'pro', 'wangan'])];
    while (nextDiffs.length < 6) nextDiffs.push('street');
    nextDiffs.splice(index, 1);
    nextDiffs.push('street');
    const nextCount = Math.max(0, cur - 1);
    applyPatch({
      botCount: nextCount,
      aiBotsEnabled: nextCount > 0,
      botDifficulties: nextDiffs,
    });
  };

  const humanRacers = racers.filter((r) => !r.isBot);
  const activeModeMeta = GAME_MODES[settings.gameMode] ?? GAME_MODES.endless;
  const previewMapId: MapId = hoveredMapId ?? settings.mapId;
  const effectiveBotCount = settings.aiBotsEnabled ? Math.max(0, Math.min(6, settings.botCount ?? 3)) : 0;

  const isFullPage = mode === 'create';

  return (
    <div
      className={
        isFullPage
          ? 'fixed inset-0 z-40 flex flex-col bg-[#060a14]'
          : 'absolute inset-0 z-40 flex items-center justify-center bg-[#04070f]/86 p-2.5 sm:p-4'
      }
      data-testid={
        mode === 'solo'
          ? 'solo-setup-modal'
          : mode === 'create'
            ? 'create-lobby-modal'
            : 'join-lobby-modal'
      }
    >
      <div
        className={
          isFullPage
            ? 'w-full h-full flex flex-col overflow-hidden bg-[#060a14]'
            : 'pixel-panel w-full max-w-[980px] max-h-[94vh] flex flex-col overflow-hidden bg-[#0a0f1c]/97'
        }
      >
        {/* Top Modal Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b-2 border-[#1f2c46] bg-[#0d1426]">
          <div className="flex items-center gap-2.5">
            {isConfigMode ? (
              <Crown className="w-4 h-4 text-[#fde047]" />
            ) : (
              <Wifi className="w-4 h-4 text-[#38bdf8]" />
            )}
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-pixel text-[11px] sm:text-[13px] tracking-wider text-white">
                  {mode === 'solo'
                    ? 'SOLO EXPRESSWAY SETUP'
                    : mode === 'create'
                      ? 'PARTY LOBBY // ADMIN SETUP'
                      : joinedWaitingInLobby
                        ? `PARTY LOBBY // ${roomCode}`
                        : 'JOIN ONLINE OR WI-FI LOBBY'}
                </h2>
                {mode === 'create' && !canEdit && (
                  <span className="px-1.5 py-0.5 bg-amber-950/90 border border-amber-400 font-pixel text-[6px] text-amber-200 flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5" />
                    HOST ONLY
                  </span>
                )}
              </div>
              <p className="font-retro text-[13px] text-slate-400 leading-none mt-1">
                {mode === 'solo'
                  ? 'CONFIGURE MAPS, MODES, ESCALATING HEAT, TRAFFIC & BOTS · HOVER ANY SETTING 1S FOR INFO'
                  : mode === 'create'
                    ? 'EDIT LOBBY RULES HERE · SHARE YOUR CODE OR INVITE LINK · LAUNCH WHEN READY'
                    : joinedWaitingInLobby
                      ? 'WAITING IN PARTY LOBBY · PICK & TUNE YOUR CAR IN GARAGE WHILE HOST SETS UP'
                      : 'OPEN AN INVITE LINK, ENTER A ROOM CODE, OR PICK AN ACTIVE LOBBY'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="pixel-btn px-2.5 py-1.5 text-slate-300 hover:text-white flex items-center gap-1"
            aria-label="Close Lobby"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Admin Hover Tip Strip (Solo & Create Modes) */}
        {isConfigMode && (
          <div
            className="px-4 py-1.5 bg-[#081326] border-b border-[#203354] flex items-center gap-2"
            data-testid="admin-tooltip-bar"
          >
            <Info className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
            <span className="font-retro text-[14px] text-cyan-100 leading-tight truncate">
              {hoverTip}
            </span>
          </div>
        )}

        {/* Body */}
        <div
          className={`flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-3.5 ${
            isFullPage ? 'max-w-[1440px] w-full mx-auto' : ''
          }`}
        >
          {/* Split Party Codes Banner (Create Mode) */}
          {mode === 'create' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 bg-[#0f172a] border-2 border-[#253656] p-2.5">
              {/* 1. Localhost / Wi-Fi Code */}
              <div
                className={`md:col-span-4 flex flex-col justify-between bg-[#080d18] border p-2 ${
                  lanInfo?.isLocalRequest ? 'border-cyan-400/70' : 'border-[#24324d]'
                }`}
                data-testid="localhost-code-card"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-pixel text-[6.5px] text-cyan-300 tracking-widest flex items-center gap-1">
                    <Wifi className="w-3 h-3" />
                    LOCALHOST CODE
                  </span>
                  {lanInfo?.isLocalRequest && (
                    <span className="px-1 py-0.5 bg-cyan-950 border border-cyan-500/60 font-pixel text-[5px] text-cyan-200">
                      ACTIVE
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <span
                    className="font-pixel text-[14px] sm:text-[15px] text-[#fde047] tracking-widest"
                    data-testid="hosted-room-code"
                  >
                    {roomCode || 'CREATING...'}
                  </span>
                  <button
                    type="button"
                    disabled={!roomCode}
                    onClick={() => copyText(roomCode, 'code')}
                    className="pixel-btn px-2 py-1 font-pixel text-[6.5px] text-cyan-200 flex items-center gap-1 disabled:opacity-40"
                    data-testid="copy-localhost-code"
                  >
                    {copiedField === 'code' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        OK
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        COPY
                      </>
                    )}
                  </button>
                </div>
                <span className="font-retro text-[12px] text-slate-400 truncate mt-1">
                  {lanInviteUrl ? `WI-FI: ${lanInviteUrl}` : 'FOR LOCALHOST / SAME WI-FI'}
                </span>
              </div>

              {/* 2. Render Online Code */}
              <div
                className={`md:col-span-5 flex flex-col justify-between bg-[#080d18] border p-2 ${
                  !lanInfo?.isLocalRequest && shareInviteUrl ? 'border-emerald-400/70' : 'border-[#24324d]'
                }`}
                data-testid="render-code-card"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Globe className="w-3 h-3 text-emerald-400" />
                    <span className="font-pixel text-[6.5px] text-emerald-300 tracking-widest">
                      RENDER CODE
                    </span>
                  </div>
                  {!lanInfo?.isLocalRequest && shareInviteUrl ? (
                    <span className="px-1 py-0.5 bg-emerald-950 border border-emerald-500/60 font-pixel text-[5px] text-emerald-200">
                      LIVE
                    </span>
                  ) : (
                    <span className="font-retro text-[12px] text-slate-400">
                      ONLINE READY
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 mt-1">
                  <span
                    className="font-pixel text-[14px] sm:text-[15px] text-[#fde047] tracking-widest"
                    data-testid="render-room-code"
                  >
                    {roomCode || 'CREATING...'}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!roomCode}
                      onClick={() => copyText(roomCode, 'lan')}
                      className="pixel-btn px-2 py-1 border-emerald-400 bg-[#0d2b20] font-pixel text-[6.5px] text-emerald-200 flex items-center gap-1 disabled:opacity-40"
                      data-testid="copy-render-code"
                    >
                      {copiedField === 'lan' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          OK
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          COPY CODE
                        </>
                      )}
                    </button>
                    {shareInviteUrl && (
                      <button
                        type="button"
                        onClick={() => copyText(shareInviteUrl, 'url')}
                        className="pixel-btn px-2 py-1 border-emerald-400 bg-[#0d2b20] font-pixel text-[6.5px] text-emerald-200 flex items-center gap-1"
                        data-testid="copy-invite-link"
                      >
                        {copiedField === 'url' ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            OK
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3 h-3" />
                            LINK
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
                <span className="font-retro text-[12px] text-slate-400 truncate mt-1">
                  {shareInviteUrl ? shareInviteUrl : 'FRIENDS OPEN YOUR URL & ENTER THIS CODE'}
                </span>
              </div>

              {/* Lobby Roster Count */}
              <div className="md:col-span-3 flex flex-col justify-between bg-[#080d18] border border-[#24324d] p-2">
                <div className="flex items-center justify-between">
                  <span className="font-pixel text-[6.5px] text-slate-400">CONNECTED</span>
                  <span className={`w-2 h-2 ${wsConnected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                </div>
                <div className="flex items-center justify-between mt-1">
                  <span className="font-pixel text-[11px] text-white flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#38bdf8]" />
                    {Math.max(1, humanRacers.length)} HUMAN
                  </span>
                  <span className="font-retro text-[13px] text-cyan-300">
                    +{effectiveBotCount} BOTS
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* CREATE & SOLO MODE: FULL EXPRESSWAY & ADMIN CONTROLS */}
          {isConfigMode && (
            <div className={`grid grid-cols-1 lg:grid-cols-12 gap-3 ${!canEdit ? 'opacity-80' : ''}`}>
              {/* Left Column: Map + Live Map Preview + Game Mode + Weather */}
              <div className="lg:col-span-7 space-y-3">
                {/* Map Selection */}
                <div className="bg-[#0e1525] border border-[#24324d] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-pixel text-[8px] text-[#38bdf8] tracking-widest">
                      EXPRESSWAY MAP (HOVER TO PREVIEW)
                    </span>
                    <span className="font-retro text-[12.5px] text-amber-300">
                      JCT FORKS · CONSTRUCTION · TUNNELS
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {MAP_ORDER.map((mId) => {
                      const m = MAP_PRESETS[mId];
                      const active = settings.mapId === mId;
                      return (
                        <SettingTooltip key={mId} text={`${m.label}: ${m.description}`}>
                          <button
                            type="button"
                            disabled={!canEdit}
                            onMouseEnter={() => {
                              setHoveredMapId(mId);
                              setHoverTip(`MAP — ${m.label}: ${m.description}`);
                            }}
                            onMouseLeave={() => setHoveredMapId(null)}
                            onFocus={() => setHoveredMapId(mId)}
                            onClick={() => applyPatch({ mapId: mId })}
                            className={`w-full text-left px-2 py-1.5 border-2 transition-colors ${
                              active
                                ? 'border-[#38bdf8] bg-[#162847] text-white'
                                : 'border-[#212d45] bg-[#090e1a] text-slate-300 hover:border-slate-400'
                            } disabled:cursor-not-allowed`}
                            data-testid={`map-btn-${mId}`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2 h-2 shrink-0"
                                style={{ backgroundColor: m.accent }}
                              />
                              <span className="font-pixel text-[7px] truncate">{m.shortLabel}</span>
                            </div>
                            <div className="font-retro text-[12px] text-slate-400 leading-tight mt-0.5 truncate">
                              {m.subtitle}
                            </div>
                          </button>
                        </SettingTooltip>
                      );
                    })}
                  </div>

                  <MapPreviewCard mapId={previewMapId} />
                </div>

                {/* Game Modes + Mode-Specific Cops & Robbers Toggles */}
                <div className="bg-[#0e1525] border border-[#24324d] p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-pixel text-[8px] text-[#fde047] tracking-widest">
                      GAME MODE (8 MODES · CROWN TAG &amp; 2x COPS)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {GAME_MODE_ORDER.map((gmId) => {
                      const gm = GAME_MODES[gmId];
                      const active = settings.gameMode === gmId;
                      return (
                        <SettingTooltip key={gmId} text={`${gm.label}: ${gm.summary}`}>
                          <button
                            type="button"
                            disabled={!canEdit}
                            onMouseEnter={() => setHoverTip(`MODE — ${gm.label}: ${gm.summary}`)}
                            onClick={() => applyPatch({ gameMode: gmId })}
                            className={`w-full text-left px-2 py-1.5 border-2 transition-colors ${
                              active
                                ? 'border-[#fde047] bg-[#2a2210] text-white'
                                : 'border-[#212d45] bg-[#090e1a] text-slate-300 hover:border-slate-500'
                            } disabled:cursor-not-allowed`}
                            data-testid={`mode-btn-${gmId}`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-pixel text-[6.5px] truncate">{gm.shortLabel}</span>
                              <span
                                className="w-2 h-2 shrink-0"
                                style={{ backgroundColor: gm.accent }}
                              />
                            </div>
                            <div className="font-retro text-[11.5px] text-slate-400 leading-none mt-1">
                              {gm.durationSec > 0
                                ? `${Math.floor(gm.durationSec / 60)}M MATCH`
                                : 'UNLIMITED'}
                            </div>
                          </button>
                        </SettingTooltip>
                      );
                    })}
                  </div>

                  {/* AI Cops & Robbers: Static Patrol vs Escalating Wanted Heat (1★→5★) */}
                  {settings.gameMode === 'cops_robbers' && (
                    <div
                      className="mt-2.5 pt-2.5 border-t border-[#24324d] space-y-2"
                      data-testid="ai-cop-heat-selector"
                    >
                      <div className="flex items-center justify-between gap-2 bg-[#1e1014] border border-rose-500/60 px-2.5 py-1.5">
                        <span className="font-pixel text-[6.5px] text-rose-200 flex items-center gap-1.5">
                          <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          AI POLICE PURSUIT STYLE · CAUGHT PLAYERS SPECTATE IN MULTIPLAYER
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {AI_COP_HEAT_OPTIONS.map((opt) => {
                          const active = (settings.aiCopHeatMode ?? 'escalating') === opt.id;
                          return (
                            <SettingTooltip key={opt.id} text={opt.tip}>
                              <button
                                type="button"
                                disabled={!canEdit}
                                onMouseEnter={() => setHoverTip(`AI POLICE HEAT (${opt.label}): ${opt.tip}`)}
                                onClick={() => applyPatch({ aiCopHeatMode: opt.id })}
                                className={`w-full py-2 px-2 border-2 font-pixel text-[6.5px] ${
                                  active
                                    ? 'border-amber-400 bg-[#2d180a] text-[#fde047]'
                                    : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                                } disabled:cursor-not-allowed`}
                                data-testid={`ai-heat-${opt.id}`}
                              >
                                {opt.label}
                              </button>
                            </SettingTooltip>
                          );
                        })}
                      </div>

                      {/* AI Police Difficulty & Unit Count */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                        <div className="sm:col-span-7">
                          <div className="font-retro text-[11.5px] text-rose-200 mb-1">
                            AI COP DIFFICULTY
                          </div>
                          <div className="grid grid-cols-4 gap-1" data-testid="ai-cop-difficulty-selector">
                            {AI_COP_DIFFICULTY_OPTIONS.map((opt) => {
                              const active = (settings.aiCopDifficulty ?? 'street') === opt.id;
                              return (
                                <SettingTooltip key={opt.id} text={opt.tip}>
                                  <button
                                    type="button"
                                    disabled={!canEdit}
                                    onMouseEnter={() => setHoverTip(`AI COP DIFFICULTY (${opt.label}): ${opt.tip}`)}
                                    onClick={() => applyPatch({ aiCopDifficulty: opt.id })}
                                    className={`w-full py-1.5 border font-pixel text-[6px] ${
                                      active
                                        ? 'bg-[#2a121a] text-white'
                                        : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                                    } disabled:cursor-not-allowed`}
                                    style={active ? { borderColor: opt.color, color: opt.color } : undefined}
                                    data-testid={`ai-cop-diff-${opt.id}`}
                                  >
                                    {opt.label}
                                  </button>
                                </SettingTooltip>
                              );
                            })}
                          </div>
                        </div>

                        <div className="sm:col-span-5">
                          <div className="font-retro text-[11.5px] text-sky-200 mb-1">
                            {(settings.aiCopHeatMode ?? 'escalating') === 'escalating'
                              ? 'AI POLICE UNITS (SCALES 1★→5★)'
                              : `AI POLICE UNITS (${settings.aiCopCount ?? 2}/6)`}
                          </div>
                          {(settings.aiCopHeatMode ?? 'escalating') === 'escalating' ? (
                            <SettingTooltip text="Ramp Up mode deploys 1 cop at 1★, 2 at 2★, 3 at 3★, 4 at 4★, and 5-6 at 5★ automatically.">
                              <div
                                className="w-full py-1.5 px-2 border border-amber-400/65 bg-[#1b1208] font-pixel text-[6px] text-amber-200 text-center"
                                data-testid="ai-cop-ramp-badge"
                              >
                                AUTO BY STARS: 1★→5★ (1–6 COPS)
                              </div>
                            </SettingTooltip>
                          ) : (
                            <div className="grid grid-cols-6 gap-1" data-testid="ai-cop-count-selector">
                              {[1, 2, 3, 4, 5, 6].map((n) => {
                                const active = (settings.aiCopCount ?? 2) === n;
                                return (
                                  <SettingTooltip
                                    key={n}
                                    text={`Deploy ${n} Keishicho AI interceptor unit${n > 1 ? 's' : ''} (separate from street AI racer bots).`}
                                  >
                                    <button
                                      type="button"
                                      disabled={!canEdit}
                                      onMouseEnter={() =>
                                        setHoverTip(`AI POLICE UNITS: Deploy ${n} pursuing Keishicho interceptor unit${n > 1 ? 's' : ''}.`)
                                      }
                                      onClick={() => applyPatch({ aiCopCount: n })}
                                      className={`w-full py-1.5 border font-pixel text-[6.5px] ${
                                        active
                                          ? 'border-sky-400 bg-[#102b4f] text-white'
                                          : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                                      } disabled:cursor-not-allowed`}
                                      data-testid={`ai-cop-count-${n}`}
                                    >
                                      {n}
                                    </button>
                                  </SettingTooltip>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* PvP Cops & Robbers: Caught Players Turn into Cop vs Spectate */}
                  {settings.gameMode === 'cops_robbers_pvp' && (
                    <div
                      className="mt-2.5 pt-2.5 border-t border-[#24324d] space-y-2"
                      data-testid="pvp-caught-mode-selector"
                    >
                      <div className="flex items-center justify-between gap-2 bg-[#0c1f3a] border border-sky-400/70 px-2.5 py-1.5">
                        <span className="font-pixel text-[6.5px] text-sky-200 flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          WHEN A ROBBER IS CAUGHT IN PVP:
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {PVP_CAUGHT_OPTIONS.map((opt) => {
                          const active = (settings.pvpCaughtMode ?? 'turn_cop') === opt.id;
                          return (
                            <SettingTooltip key={opt.id} text={opt.tip}>
                              <button
                                type="button"
                                disabled={!canEdit}
                                onMouseEnter={() => setHoverTip(`PVP CAUGHT RULE (${opt.label}): ${opt.tip}`)}
                                onClick={() => applyPatch({ pvpCaughtMode: opt.id })}
                                className={`w-full py-2 px-2 border-2 font-pixel text-[6.5px] ${
                                  active
                                    ? 'border-sky-400 bg-[#102b4f] text-white'
                                    : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                                } disabled:cursor-not-allowed`}
                                data-testid={`pvp-caught-${opt.id}`}
                              >
                                {opt.label}
                              </button>
                            </SettingTooltip>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Weather Selection */}
                <div className="bg-[#0e1525] border border-[#24324d] p-2.5">
                  <span className="block font-pixel text-[7.5px] text-cyan-300 tracking-widest mb-1.5">
                    WEATHER &amp; NIGHT LIGHTING
                  </span>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {WEATHER_ORDER.map((wId) => {
                      const wp = WEATHER_PRESETS[wId];
                      const active = settings.weather === wId;
                      const tip =
                        wId === 'pitch_black_night'
                          ? 'Pitch-black midnight expressway lit by your headlights, 360° neon underglow, and traffic brake lights.'
                          : `${wp.label}: Changes sky lighting, wet road grip/glow, rain intensity, and fog visibility.`;
                      return (
                        <SettingTooltip key={wId} text={tip}>
                          <button
                            type="button"
                            disabled={!canEdit}
                            onMouseEnter={() => setHoverTip(`WEATHER — ${tip}`)}
                            onClick={() => applyPatch({ weather: wId })}
                            className={`w-full px-1.5 py-1.5 border text-center font-pixel text-[5.5px] ${
                              active
                                ? 'border-[#38bdf8] bg-[#162847] text-white'
                                : 'border-[#24324d] bg-[#090e1a] text-slate-300 hover:text-white'
                            } disabled:cursor-not-allowed`}
                            data-testid={`lobby-weather-${wId}`}
                          >
                            {wp.shortLabel}
                          </button>
                        </SettingTooltip>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Column: Traffic, Physics & Rules, AI Bots, Roster */}
              <div className="lg:col-span-5 space-y-2.5">
                <div className="bg-[#0e1525] border border-[#24324d] p-2.5 space-y-2">
                  <span className="block font-pixel text-[7.5px] text-[#f97316] tracking-widest">
                    TRAFFIC 2.0 SYNCED ADMIN
                  </span>

                  <div>
                    <div className="font-retro text-[12px] text-slate-400 mb-1">TRAFFIC DENSITY</div>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
                      {DENSITY_OPTIONS.map((opt) => (
                        <SettingTooltip key={opt.id} text={opt.tip}>
                          <button
                            type="button"
                            disabled={!canEdit}
                            onMouseEnter={() => setHoverTip(`DENSITY (${opt.label}): ${opt.tip}`)}
                            onClick={() => applyPatch({ density: opt.id })}
                            className={`w-full py-2 sm:py-1.5 border font-pixel text-[6px] sm:text-[5.5px] ${
                              settings.density === opt.id
                                ? 'border-[#f97316] bg-[#331a0d] text-[#fde047]'
                                : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                            } disabled:cursor-not-allowed`}
                          >
                            {opt.label}
                          </button>
                        </SettingTooltip>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="font-retro text-[12px] text-slate-400 mb-1">NPC TRAFFIC SPEED</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                      {TRAFFIC_SPEED_OPTIONS.map((opt) => (
                        <SettingTooltip key={opt.id} text={opt.tip}>
                          <button
                            type="button"
                            disabled={!canEdit}
                            onMouseEnter={() => setHoverTip(`TRAFFIC SPEED (${opt.label}): ${opt.tip}`)}
                            onClick={() => applyPatch({ trafficSpeed: opt.id })}
                            className={`w-full py-1.5 border font-pixel text-[5.5px] ${
                              settings.trafficSpeed === opt.id
                                ? 'border-[#38bdf8] bg-[#162847] text-white'
                                : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                            } disabled:cursor-not-allowed`}
                          >
                            {opt.label}
                          </button>
                        </SettingTooltip>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="font-retro text-[12px] text-slate-400 mb-1">DRIVER BEHAVIOR</div>
                    <div className="grid grid-cols-3 gap-1">
                      {TRAFFIC_PRESET_OPTIONS.map((opt) => (
                        <SettingTooltip key={opt.id} text={opt.tip}>
                          <button
                            type="button"
                            disabled={!canEdit}
                            onMouseEnter={() => setHoverTip(`BEHAVIOR (${opt.label}): ${opt.tip}`)}
                            onClick={() => applyPatch({ trafficPreset: opt.id })}
                            className={`w-full py-1.5 border font-pixel text-[6px] ${
                              settings.trafficPreset === opt.id
                                ? 'border-[#f97316] bg-[#331a0d] text-[#fde047]'
                                : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                            } disabled:cursor-not-allowed`}
                          >
                            {opt.label}
                          </button>
                        </SettingTooltip>
                      ))}
                    </div>
                  </div>

                  {/* Oncoming 2-Lane Highway Toggle */}
                  <div>
                    <div className="font-retro text-[12px] text-amber-300 mb-1">
                      ONCOMING TRAFFIC SIDE (CROSS CENTER BOLLARDS)
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <SettingTooltip text="Adds a 2-lane opposite-direction highway past the center bollards. Driving wrong-way awards 2.2x flow score.">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onMouseEnter={() =>
                            setHoverTip(
                              'ONCOMING 2-LANE ON: Adds a 2-lane opposite-direction highway past the center bollards for 2.2x flow score!'
                            )
                          }
                          onClick={() => applyPatch({ oncomingTraffic: true })}
                          className={`w-full py-1.5 border font-pixel text-[6px] ${
                            settings.oncomingTraffic
                              ? 'border-amber-400 bg-[#2e1e0c] text-amber-200'
                              : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                          } disabled:cursor-not-allowed`}
                          data-testid="lobby-oncoming-on"
                        >
                          ON · 2-LANE +2.2X
                        </button>
                      </SettingTooltip>
                      <SettingTooltip text="Classic one-way Shuto expressway with no opposite-direction traffic lanes.">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onMouseEnter={() =>
                            setHoverTip(
                              'ONCOMING OFF: Classic one-way Shuto expressway without opposite-direction lanes.'
                            )
                          }
                          onClick={() => applyPatch({ oncomingTraffic: false })}
                          className={`w-full py-1.5 border font-pixel text-[6px] ${
                            !settings.oncomingTraffic
                              ? 'border-[#38bdf8] bg-[#162847] text-white'
                              : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                          } disabled:cursor-not-allowed`}
                          data-testid="lobby-oncoming-off"
                        >
                          OFF · ONE-WAY
                        </button>
                      </SettingTooltip>
                    </div>
                  </div>

                  {/* Road Separators / JCT Fork Splits, Interactive Branching & Construction Roadwork Toggles */}
                  <div>
                    <div className="font-retro text-[12px] text-cyan-300 mb-1">
                      ROAD SEPARATORS, JCT BRANCHING &amp; ROADWORK
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      <SettingTooltip text="Toggles 2-lane JCT highway fork splits and concrete center road separators ON or OFF across all maps.">
                        <button
                          type="button"
                          disabled={!canEdit}
                          data-testid="lobby-road-splits-toggle"
                          onMouseEnter={() =>
                            setHoverTip(
                              'JCT FORK SPLITS: Toggle center concrete road separators & 2-lane highway splits ON or OFF for everyone in the lobby.'
                            )
                          }
                          onClick={() =>
                            applyPatch({ roadSplitsEnabled: settings.roadSplitsEnabled === false })
                          }
                          className={`w-full py-1.5 px-1.5 border font-pixel text-[5.5px] flex items-center justify-between ${
                            settings.roadSplitsEnabled !== false
                              ? 'border-amber-400 bg-[#2d1e0c] text-amber-200'
                              : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                          } disabled:cursor-not-allowed`}
                        >
                          <span>SPLITS</span>
                          <span>{settings.roadSplitsEnabled !== false ? 'ON' : 'OFF'}</span>
                        </button>
                      </SettingTooltip>
                      <SettingTooltip text="Interactive JCT Fork Branching: choosing Left vs Right at highway splits routes you live into a different Tokyo district mid-run!">
                        <button
                          type="button"
                          disabled={!canEdit || settings.roadSplitsEnabled === false}
                          data-testid="toggle-jct-branching"
                          onMouseEnter={() =>
                            setHoverTip(
                              'JCT BRANCHING: Choosing Left or Right at JCT highway forks actually switches you into a new district mid-run!'
                            )
                          }
                          onClick={() =>
                            applyPatch({
                              jctBranchingEnabled: settings.jctBranchingEnabled === false,
                            })
                          }
                          className={`w-full py-1.5 px-1.5 border font-pixel text-[5.5px] flex items-center justify-between ${
                            settings.roadSplitsEnabled !== false &&
                            settings.jctBranchingEnabled !== false
                              ? 'border-cyan-400 bg-[#0d2740] text-cyan-200'
                              : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                          } disabled:cursor-not-allowed disabled:opacity-50`}
                        >
                          <span>BRANCH</span>
                          <span>
                            {settings.roadSplitsEnabled === false
                              ? 'OFF'
                              : settings.jctBranchingEnabled !== false
                                ? 'ON'
                                : 'OFF'}
                          </span>
                        </button>
                      </SettingTooltip>
                      <SettingTooltip text="Toggles highway construction roadwork zones (closed outer lane with cones, striped barricades & amber arrow trailers) ON or OFF.">
                        <button
                          type="button"
                          disabled={!canEdit}
                          data-testid="lobby-roadwork-toggle"
                          onMouseEnter={() =>
                            setHoverTip(
                              'ROADWORK ZONES: Toggle highway construction lane closures, cones & blinking arrow barricades ON or OFF.'
                            )
                          }
                          onClick={() =>
                            applyPatch({
                              constructionZonesEnabled: settings.constructionZonesEnabled === false,
                            })
                          }
                          className={`w-full py-1.5 px-1.5 border font-pixel text-[5.5px] flex items-center justify-between ${
                            settings.constructionZonesEnabled !== false
                              ? 'border-orange-400 bg-[#2f170b] text-orange-200'
                              : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                          } disabled:cursor-not-allowed`}
                        >
                          <span>WORK</span>
                          <span>{settings.constructionZonesEnabled !== false ? 'ON' : 'OFF'}</span>
                        </button>
                      </SettingTooltip>
                    </div>
                  </div>
                </div>

                {/* Physics Tier + Start Type + Tune Mode + Car Class + Rules */}
                <div className="bg-[#0e1525] border border-[#24324d] p-2.5 space-y-2">
                  <span className="block font-pixel text-[7.5px] text-purple-300 tracking-widest">
                    PHYSICS, TUNING &amp; RULES
                  </span>

                  <div className="grid grid-cols-3 gap-1">
                    {PHYSICS_TIER_OPTIONS.map((opt) => (
                      <SettingTooltip key={opt.id} text={opt.tip}>
                        <button
                          type="button"
                          disabled={!canEdit}
                          onMouseEnter={() => setHoverTip(`PHYSICS (${opt.label}): ${opt.tip}`)}
                          onClick={() => applyPatch({ physicsTier: opt.id })}
                          className={`w-full py-1.5 border font-pixel text-[6px] ${
                            settings.physicsTier === opt.id
                              ? 'border-purple-400 bg-[#26143d] text-white'
                              : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                          } disabled:cursor-not-allowed`}
                        >
                          {opt.label}
                        </button>
                      </SettingTooltip>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1">
                    {START_TYPE_OPTIONS.map((opt) => (
                      <SettingTooltip key={opt.id} text={opt.tip}>
                        <button
                          type="button"
                          disabled={!canEdit}
                          data-testid={`start-type-${opt.id}`}
                          onMouseEnter={() => setHoverTip(`START TYPE (${opt.label}): ${opt.tip}`)}
                          onClick={() => applyPatch({ startType: opt.id })}
                          className={`w-full py-1.5 border font-pixel text-[6px] ${
                            (settings.startType ?? 'rolling') === opt.id
                              ? 'border-emerald-400 bg-[#0d2e26] text-white'
                              : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                          } disabled:cursor-not-allowed`}
                        >
                          {opt.label}
                        </button>
                      </SettingTooltip>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1">
                    {TUNE_MODE_OPTIONS.map((opt) => (
                      <SettingTooltip key={opt.id} text={opt.tip}>
                        <button
                          type="button"
                          disabled={!canEdit}
                          onMouseEnter={() => setHoverTip(`TUNE POLICY (${opt.label}): ${opt.tip}`)}
                          onClick={() => applyPatch({ tuneMode: opt.id })}
                          className={`w-full py-1.5 border font-pixel text-[6px] ${
                            settings.tuneMode === opt.id
                              ? 'border-amber-400 bg-[#2e200b] text-amber-200'
                              : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                          } disabled:cursor-not-allowed`}
                          data-testid={`tune-mode-${opt.id}`}
                        >
                          {opt.label}
                        </button>
                      </SettingTooltip>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    {CLASS_FILTER_OPTIONS.map((opt) => (
                      <SettingTooltip key={opt.id} text={opt.tip}>
                        <button
                          type="button"
                          disabled={!canEdit}
                          onMouseEnter={() => setHoverTip(`CAR CLASS (${opt.label}): ${opt.tip}`)}
                          onClick={() => applyPatch({ carClassFilter: opt.id })}
                          className={`w-full py-1 border font-pixel text-[5.5px] ${
                            settings.carClassFilter === opt.id
                              ? 'border-emerald-400 bg-[#102e24] text-emerald-200'
                              : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                          } disabled:cursor-not-allowed`}
                        >
                          {opt.label}
                        </button>
                      </SettingTooltip>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    {RULE_TOGGLES.map((toggle) => {
                      const isMpRestricted =
                        mode === 'create' &&
                        (toggle.key === 'passiveModeAllowed' || toggle.key === 'allowCarSwitch');
                      const val = isMpRestricted ? false : settings[toggle.key];
                      const effectiveTip = isMpRestricted
                        ? `${toggle.label} is strictly disabled in Multiplayer matches so every driver plays on equal solid-collision rules.`
                        : toggle.tip;
                      return (
                        <SettingTooltip key={toggle.key} text={effectiveTip}>
                          <button
                            type="button"
                            disabled={!canEdit || isMpRestricted}
                            onMouseEnter={() => setHoverTip(`${toggle.label}: ${effectiveTip}`)}
                            onClick={() => {
                              if (!isMpRestricted) applyPatch({ [toggle.key]: !val });
                            }}
                            className={`w-full px-1.5 py-1.5 border flex flex-col items-center justify-center font-pixel text-[5.5px] gap-0.5 ${
                              val
                                ? 'border-emerald-500/80 bg-[#102920] text-emerald-200'
                                : 'border-[#24324d] bg-[#090e1a] text-slate-500'
                            } disabled:cursor-not-allowed disabled:opacity-60`}
                          >
                            <span>{toggle.label}</span>
                            <span className="text-[5px]">
                              {isMpRestricted ? 'SOLO ONLY' : val ? 'ON' : 'OFF'}
                            </span>
                          </button>
                        </SettingTooltip>
                      );
                    })}
                  </div>

                  {/* Hearts Modifier — Strictly Normal Runs ONLY */}
                  <div
                    className="pt-2 border-t border-[#1e2c47]"
                    data-testid="hearts-modifier-panel"
                  >
                    {isHeartsEligibleMode(settings.gameMode) ? (
                      <div className="flex items-center justify-between gap-2">
                        <SettingTooltip text="Normal-run survival modifier: lose 1 heart on solid car or pillar crashes (light paint scrapes keep your heart). Run ends at 0 hearts.">
                          <button
                            type="button"
                            disabled={!canEdit}
                            data-testid="toggle-hearts-enabled"
                            onMouseEnter={() =>
                              setHoverTip(
                                'HEARTS MODIFIER (NORMAL RUNS): Enable crash hearts! Hit cars/pillars to lose a heart; 0 hearts ends the run.'
                              )
                            }
                            onClick={() =>
                              applyPatch({ heartsEnabled: !Boolean(settings.heartsEnabled) })
                            }
                            className={`px-2 py-1.5 border font-pixel text-[5.5px] flex items-center gap-1.5 ${
                              settings.heartsEnabled
                                ? 'border-rose-400 bg-[#30101c] text-rose-200'
                                : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                            } disabled:cursor-not-allowed`}
                          >
                            <Heart
                              className={`w-3 h-3 ${
                                settings.heartsEnabled ? 'text-rose-400 fill-rose-500' : 'text-slate-500'
                              }`}
                            />
                            <span>HEARTS: {settings.heartsEnabled ? 'ON' : 'OFF'}</span>
                          </button>
                        </SettingTooltip>

                        {settings.heartsEnabled ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={!canEdit || clampMaxHearts(settings.maxHearts) <= 1}
                              data-testid="hearts-count-minus"
                              onClick={() =>
                                applyPatch({
                                  maxHearts: clampMaxHearts(clampMaxHearts(settings.maxHearts) - 1),
                                })
                              }
                              className="w-6 h-6 border border-[#2d4066] bg-[#090e1a] hover:border-rose-400 text-rose-200 font-pixel text-[8px] disabled:opacity-40"
                              aria-label="Decrease hearts count"
                            >
                              -
                            </button>
                            <span
                              className="px-2 py-1 border border-rose-500/60 bg-[#1a0b12] font-pixel text-[6.5px] text-rose-200 tabular-nums"
                              data-testid="hearts-count-value"
                            >
                              {clampMaxHearts(settings.maxHearts)} ♥
                            </span>
                            <button
                              type="button"
                              disabled={!canEdit || clampMaxHearts(settings.maxHearts) >= 10}
                              data-testid="hearts-count-plus"
                              onClick={() =>
                                applyPatch({
                                  maxHearts: clampMaxHearts(clampMaxHearts(settings.maxHearts) + 1),
                                })
                              }
                              className="w-6 h-6 border border-[#2d4066] bg-[#090e1a] hover:border-rose-400 text-rose-200 font-pixel text-[8px] disabled:opacity-40"
                              aria-label="Increase hearts count"
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <span className="font-retro text-[12px] text-slate-400">
                            CRASH LIVES (1–10 HEARTS)
                          </span>
                        )}
                      </div>
                    ) : (
                      <div
                        className="flex items-center justify-between text-slate-500 px-1 py-0.5"
                        data-testid="hearts-disabled-notice"
                      >
                        <span className="font-pixel text-[5.5px] flex items-center gap-1">
                          <Heart className="w-2.5 h-2.5 text-slate-600" />
                          HEARTS MODIFIER
                        </span>
                        <span className="font-retro text-[12px] text-slate-500">
                          NORMAL RUNS ONLY
                        </span>
                      </div>
                    )}

                    {/* Trailing Pack Catch-Up Buff (Available in ALL Game Modes · Non-Permanent!) */}
                    <div className="pt-1.5 border-t border-[#1e2c48] flex items-center justify-between gap-2">
                      <SettingTooltip text="Non-permanent catch-up boost for trailing drivers (>280m behind & clean): up to +18 km/h and faster NOS regen until you catch the pack, then shuts off!">
                        <button
                          type="button"
                          disabled={!canEdit}
                          data-testid="toggle-catchup-enabled"
                          onMouseEnter={() =>
                            setHoverTip(
                              'CATCH-UP BUFF (ALL MODES): Gives trailing clean drivers up to +18 km/h & faster NOS when >280m behind — shuts off automatically once back in pack!'
                            )
                          }
                          onClick={() =>
                            applyPatch({ catchUpEnabled: !Boolean(settings.catchUpEnabled) })
                          }
                          className={`px-2 py-1.5 border font-pixel text-[5.5px] flex items-center gap-1.5 ${
                            settings.catchUpEnabled
                              ? 'border-[#34d399] bg-[#0b2a22] text-emerald-200'
                              : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                          } disabled:cursor-not-allowed`}
                        >
                          <Wind
                            className={`w-3 h-3 ${
                              settings.catchUpEnabled ? 'text-[#34d399]' : 'text-slate-500'
                            }`}
                          />
                          <span>CATCH-UP BUFF: {settings.catchUpEnabled ? 'ON' : 'OFF'}</span>
                        </button>
                      </SettingTooltip>
                      <span className="font-retro text-[12px] text-slate-400">
                        {settings.catchUpEnabled ? 'SHUTS OFF NEAR PACK' : 'PURE GAP PACE'}
                      </span>
                    </div>

                    {/* Krillion Puffer Party Modifier (Available in ALL Game Modes!) */}
                    <div className="pt-1.5 border-t border-[#1e2c48] flex items-center justify-between gap-2">
                      <SettingTooltip text="Periodic Puffer Party trivia rounds! Cars auto-cruise safely while players type deep/rare answers for Overdrive & NOS buffs (or speed penalties).">
                        <button
                          type="button"
                          disabled={!canEdit}
                          data-testid="toggle-krillion-enabled"
                          onMouseEnter={() =>
                            setHoverTip(
                              'KRILLION PUFFER PARTY (ALL MODES): Periodic trivia rounds during the race — cars auto-cruise while you answer for Overdrive buffs or penalties!'
                            )
                          }
                          onClick={() =>
                            applyPatch({ krillionEnabled: !Boolean(settings.krillionEnabled) })
                          }
                          className={`px-2 py-1.5 border font-pixel text-[5.5px] flex items-center gap-1.5 ${
                            settings.krillionEnabled
                              ? 'border-[#38bdf8] bg-[#102644] text-cyan-200'
                              : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                          } disabled:cursor-not-allowed`}
                        >
                          <Zap
                            className={`w-3 h-3 ${
                              settings.krillionEnabled ? 'text-[#fde047]' : 'text-slate-500'
                            }`}
                          />
                          <span>KRILLION: {settings.krillionEnabled ? 'ON' : 'OFF'}</span>
                        </button>
                      </SettingTooltip>
                      <span className="font-retro text-[12px] text-slate-400">
                        {settings.krillionEnabled ? 'PUFFER PARTY ACTIVE' : 'TRIVIA BUFF/PENALTY'}
                      </span>
                    </div>
                    {settings.krillionEnabled && (
                      <div className="mt-2 pt-2 border-t border-[#24324d] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between font-pixel text-[5.5px] text-cyan-200">
                            <span>TURN TIMER</span>
                            <span className="text-[#fde047] tabular-nums">
                              {Math.round(settings.krillionTurnSec ?? 10)}S
                            </span>
                          </div>
                          <input
                            type="range"
                            min={5}
                            max={20}
                            step={1}
                            disabled={!canEdit}
                            value={Math.round(settings.krillionTurnSec ?? 10)}
                            onChange={(e) =>
                              applyPatch({ krillionTurnSec: Number(e.target.value) })
                            }
                            className="w-full accent-[#38bdf8] cursor-pointer disabled:cursor-not-allowed"
                            data-testid="slider-krillion-turn-sec"
                          />
                          <div className="flex items-center gap-1 pt-0.5">
                            {[5, 8, 10, 15, 20].map((sec) => {
                              const active = Math.round(settings.krillionTurnSec ?? 10) === sec;
                              return (
                                <button
                                  key={sec}
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() => applyPatch({ krillionTurnSec: sec })}
                                  className={`flex-1 py-0.5 border font-pixel text-[5px] ${
                                    active
                                      ? 'border-[#38bdf8] bg-[#102644] text-cyan-200'
                                      : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                                  } disabled:cursor-not-allowed`}
                                >
                                  {sec}S
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between font-pixel text-[5.5px] text-rose-300">
                            <span>PUFFER HEARTS</span>
                            <span className="text-rose-400">
                              {Math.round(settings.krillionHearts ?? 3)} ♥
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((h) => {
                              const active = Math.round(settings.krillionHearts ?? 3) === h;
                              return (
                                <button
                                  key={h}
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() => applyPatch({ krillionHearts: h })}
                                  className={`flex-1 py-1 border font-pixel text-[6px] ${
                                    active
                                      ? 'border-rose-400 bg-rose-950/70 text-rose-200'
                                      : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                                  } disabled:cursor-not-allowed`}
                                  data-testid={`btn-krillion-hearts-${h}`}
                                >
                                  {h}♥
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className="sm:col-span-2 space-y-1">
                          <div className="flex items-center justify-between font-pixel text-[5.5px] text-cyan-200">
                            <span>ROUND LENGTH</span>
                            <span className="text-[#fde047] tabular-nums">
                              {Math.floor((settings.krillionRoundSec ?? 120) / 60)}:
                              {String((settings.krillionRoundSec ?? 120) % 60).padStart(2, '0')} (
                              {Math.round(settings.krillionRoundSec ?? 120)}S)
                            </span>
                          </div>
                          <input
                            type="range"
                            min={30}
                            max={300}
                            step={15}
                            disabled={!canEdit}
                            value={Math.round(settings.krillionRoundSec ?? 120)}
                            onChange={(e) =>
                              applyPatch({ krillionRoundSec: Number(e.target.value) })
                            }
                            className="w-full accent-[#38bdf8] cursor-pointer disabled:cursor-not-allowed"
                            data-testid="slider-krillion-round-sec"
                          />
                          <div className="flex items-center gap-1 pt-0.5">
                            {[
                              [45, '45S'],
                              [60, '1M'],
                              [90, '1.5M'],
                              [120, '2M'],
                              [180, '3M'],
                              [300, '5M'],
                            ].map(([sec, label]) => {
                              const active = Math.round(settings.krillionRoundSec ?? 120) === sec;
                              return (
                                <button
                                  key={sec}
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() => applyPatch({ krillionRoundSec: Number(sec) })}
                                  className={`flex-1 py-0.5 border font-pixel text-[5px] ${
                                    active
                                      ? 'border-[#38bdf8] bg-[#102644] text-cyan-200'
                                      : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                                  } disabled:cursor-not-allowed`}
                                >
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className="sm:col-span-2 flex items-center justify-between gap-2 pt-1 border-t border-[#1e2c48]">
                          <span className="font-pixel text-[5.5px] text-cyan-200">
                            START TRIGGER
                          </span>
                          <div className="flex items-center gap-1.5">
                            {(
                              [
                                ['timer', 'TIMER'],
                                ['shrimp', 'ROAD SHRIMP'],
                              ] as const
                            ).map(([mode, label]) => {
                              const active = (settings.krillionTriggerMode ?? 'timer') === mode;
                              return (
                                <button
                                  key={mode}
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() => applyPatch({ krillionTriggerMode: mode })}
                                  className={`px-2.5 py-1 border font-pixel text-[5.5px] ${
                                    active
                                      ? 'border-[#38bdf8] bg-[#163154] text-[#fde047]'
                                      : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                                  } disabled:cursor-not-allowed`}
                                  data-testid={`btn-krillion-trigger-${mode}`}
                                >
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* AI Bots Customizer */}
                <div className="bg-[#0e1525] border border-[#24324d] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-pixel text-[7.5px] text-emerald-300 flex items-center gap-1.5">
                      <Bot className="w-3.5 h-3.5" />
                      {settings.gameMode === 'cops_robbers' || settings.gameMode === 'cops_robbers_pvp'
                        ? `STREET AI BOTS (${effectiveBotCount}/6)`
                        : `AI BOTS (${effectiveBotCount}/6)`}
                    </span>
                    <div className="flex items-center gap-1">
                      <SettingTooltip text="Add an AI rival driver to the expressway grid (up to 6 bots).">
                        <button
                          type="button"
                          disabled={!canEdit || effectiveBotCount >= 6}
                          data-testid="add-bot-btn"
                          onMouseEnter={() =>
                            setHoverTip('ADD BOT: Add an AI rival driver to the grid (up to 6 bots).')
                          }
                          onClick={addBot}
                          className="px-2 h-5 border border-emerald-500/70 bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-200 font-pixel text-[5.5px] disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          + ADD
                        </button>
                      </SettingTooltip>
                      {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                        <SettingTooltip
                          key={n}
                          text={
                            n === 0
                              ? 'Pure human drivers only on the expressway.'
                              : `Spawn ${n} AI rival cars you can race, slipstream, and overtake.`
                          }
                        >
                          <button
                            type="button"
                            disabled={!canEdit}
                            onMouseEnter={() =>
                              setHoverTip(
                                n === 0
                                  ? '0 BOTS: Pure human players only on the expressway.'
                                  : `${n} AI BOTS: Realistic rivals you can race, draft, overtake & ram!`
                              )
                            }
                            onClick={() => setBotCount(n)}
                            className={`w-5 h-5 border font-pixel text-[6.5px] ${
                              effectiveBotCount === n
                                ? 'border-emerald-400 bg-[#102e24] text-emerald-200'
                                : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                            } disabled:cursor-not-allowed`}
                            data-testid={`bot-count-${n}`}
                          >
                            {n}
                          </button>
                        </SettingTooltip>
                      ))}
                    </div>
                  </div>

                  {effectiveBotCount > 0 && (
                    <div className="space-y-1 max-h-[118px] overflow-y-auto pr-0.5">
                      {Array.from({ length: effectiveBotCount }).map((_, idx) => {
                        const curDiff: BotDifficulty =
                          settings.botDifficulties?.[idx] ?? 'street';
                        const botName = BOT_NAMES[idx] ?? `RIVAL_${idx + 1}`;
                        return (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-1.5 bg-[#080d18] border border-[#1d2a44] px-2 py-1"
                          >
                            <span
                              className="font-pixel text-[6px] text-slate-300 w-24 shrink-0 truncate"
                              title={botName}
                            >
                              #{idx + 1} {botName}
                            </span>
                            <div className="grid grid-cols-4 gap-1 flex-1">
                              {BOT_DIFFICULTIES.map((d) => {
                                const active = curDiff === d.id;
                                return (
                                  <SettingTooltip key={d.id} text={`${botName} (${d.label}): ${d.tip}`}>
                                    <button
                                      type="button"
                                      disabled={!canEdit}
                                      data-testid={`bot-${idx}-diff-${d.id}`}
                                      onMouseEnter={() =>
                                        setHoverTip(`BOT #${idx + 1} ${botName} (${d.label}): ${d.tip}`)
                                      }
                                      onClick={() => setBotDifficultyAt(idx, d.id)}
                                      className={`w-full py-0.5 border font-pixel text-[5.5px] ${
                                        active
                                          ? 'bg-[#17233b] text-white'
                                          : 'border-[#1d2a44] bg-[#060912] text-slate-500 hover:text-slate-200'
                                      } disabled:cursor-not-allowed`}
                                      style={active ? { borderColor: d.color, color: d.color } : undefined}
                                    >
                                      {d.label}
                                    </button>
                                  </SettingTooltip>
                                );
                              })}
                            </div>
                            <button
                              type="button"
                              disabled={!canEdit}
                              data-testid={`remove-bot-${idx}`}
                              onClick={() => removeBotAt(idx)}
                              className="w-5 h-5 flex items-center justify-center border border-[#2b3957] bg-[#060912] hover:border-rose-400 hover:text-rose-300 text-slate-400 font-pixel text-[7px] shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                              title={`Remove ${botName}`}
                            >
                              ✕
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Live Connected Players Roster (Create Mode) */}
                {mode === 'create' && (
                  <div className="bg-[#0e1525] border border-[#24324d] p-2">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-pixel text-[7px] text-slate-300">
                        ROSTER ({Math.max(1, racers.length)})
                      </span>
                      <div className="flex items-center gap-2">
                        {onOpenGarage && (
                          <button
                            type="button"
                            onClick={onOpenGarage}
                            className="font-pixel text-[6px] text-cyan-200 hover:text-white border border-[#2d4066] px-1.5 py-0.5 flex items-center gap-1"
                          >
                            <Wrench className="w-2.5 h-2.5" />
                            PICK / TUNE CAR
                          </button>
                        )}
                        <span className="font-retro text-[12px] text-cyan-300">
                          {isHost ? 'YOU ARE HOST' : 'SYNCED GUEST'}
                        </span>
                      </div>
                    </div>
                    <div className="space-y-0.5 max-h-[68px] overflow-y-auto">
                      {racers.length === 0 ? (
                        <div className="font-retro text-[13px] text-slate-300 flex items-center justify-between px-1.5 py-0.5 bg-[#090e1a]">
                          <span>[HOST] {playerName}</span>
                          <span className="text-emerald-400">READY</span>
                        </div>
                      ) : (
                        racers.slice(0, 8).map((r) => (
                          <div
                            key={r.id}
                            className="font-retro text-[13px] flex items-center justify-between px-1.5 py-0.5 bg-[#090e1a]"
                          >
                            <span className="truncate" style={{ color: r.tagColor }}>
                              {r.id === selfId ? '[YOU]' : `[P${r.slot}]`} {r.name}
                              {r.isHost ? ' ★' : ''}
                            </span>
                            <span className="text-[11px] text-slate-400 uppercase">
                              {r.inLobby
                                ? 'IN LOBBY'
                                : r.role === 'cop'
                                  ? 'COP'
                                  : r.role === 'robber'
                                    ? 'OUTLAW'
                                    : r.isBot
                                      ? `AI·${(r.botDifficulty ?? 'street').toUpperCase()}`
                                      : 'RACING'}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* JOIN MODE: WAITING PARTY LOBBY FOR NON-ADMIN PLAYERS (Read-Only Map/Mode + Player List + Garage Access) */}
          {mode === 'join' && joinedWaitingInLobby ? (
            <div className="space-y-3" data-testid="synced-lobby-waiting">
              <div className="bg-[#0e1525] border-2 border-[#38bdf8] p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-pixel text-[10.5px] text-[#fde047] tracking-wider">
                      PARTY LOBBY · {roomCode}
                    </div>
                    <div className="font-retro text-[15px] text-cyan-200 mt-0.5">
                      HOST CONTROLS MATCH SETTINGS · PICK, PAINT &amp; TUNE YOUR CAR WHILE WAITING
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {onOpenGarage && (
                      <button
                        type="button"
                        onClick={onOpenGarage}
                        className="pixel-btn pixel-btn-primary px-4 py-2 font-pixel text-[8px] text-white flex items-center gap-1.5"
                        data-testid="waiting-lobby-garage-btn"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        GARAGE · PICK &amp; TUNE CAR
                      </button>
                    )}
                    {shareInviteUrl && (
                      <button
                        type="button"
                        onClick={() => copyText(shareInviteUrl, 'url')}
                        className="pixel-btn px-3 py-2 border-emerald-400 font-pixel text-[7px] text-emerald-200 flex items-center gap-1.5"
                      >
                        <Link2 className="w-3 h-3" />
                        {copiedField === 'url' ? 'COPIED!' : 'SHARE LINK'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Read-Only Active Map Preview + Match Info */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-5">
                    <MapPreviewCard mapId={settings.mapId} />
                  </div>
                  <div className="md:col-span-7 flex flex-col justify-between gap-2.5">
                    <div className="grid grid-cols-2 gap-2 bg-[#080d18] border border-[#24324d] p-3">
                      <div>
                        <div className="font-pixel text-[6px] text-slate-400">EXPRESSWAY MAP</div>
                        <div className="font-pixel text-[8px] text-white mt-0.5">
                          {MAP_PRESETS[settings.mapId]?.label ?? settings.mapId}
                        </div>
                      </div>
                      <div>
                        <div className="font-pixel text-[6px] text-slate-400">GAME MODE</div>
                        <div className="font-pixel text-[8px] text-[#fde047] mt-0.5">
                          {activeModeMeta.label}
                        </div>
                      </div>
                      <div>
                        <div className="font-pixel text-[6px] text-slate-400">WEATHER</div>
                        <div className="font-pixel text-[7.5px] text-cyan-200 mt-0.5">
                          {WEATHER_PRESETS[settings.weather]?.label ?? settings.weather}
                        </div>
                      </div>
                      <div>
                        <div className="font-pixel text-[6px] text-slate-400">TUNING POLICY</div>
                        <div className="font-pixel text-[7.5px] text-amber-200 mt-0.5">
                          {settings.tuneMode === 'stock' ? 'STOCK ONLY' : 'CUSTOM TUNES'}
                        </div>
                      </div>
                    </div>

                    {/* Live Party Players List */}
                    <div className="bg-[#080d18] border border-[#24324d] p-2.5 flex-1">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="font-pixel text-[7px] text-emerald-300">
                          PLAYERS IN LOBBY ({Math.max(1, humanRacers.length)}/8 HUMANS · +{effectiveBotCount} BOTS)
                        </span>
                        <span className="font-retro text-[13px] text-slate-400 animate-pulse">
                          SYNCED WITH HOST
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[140px] overflow-y-auto">
                        {racers.map((r) => (
                          <div
                            key={r.id}
                            className="font-retro text-[14px] flex items-center justify-between px-2 py-1 bg-[#0d1426] border border-[#1d2b44]"
                          >
                            <span className="truncate" style={{ color: r.tagColor }}>
                              {r.id === selfId ? '[YOU]' : `[P${r.slot}]`} {r.name}
                              {r.isHost ? ' ★ HOST' : ''}
                            </span>
                            <span className="text-[12px] text-slate-400">
                              {r.isBot ? 'AI RIVAL' : r.inLobby ? 'WAITING' : 'RACING'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : mode === 'join' && (
            <div className="space-y-3.5">
              {lobbyError && (
                <div
                  className="bg-rose-950/90 border-2 border-rose-500 px-3 py-2 flex items-center justify-between"
                  data-testid="lobby-error-banner"
                >
                  <span className="font-pixel text-[8px] text-rose-200">{lobbyError}</span>
                  <button
                    type="button"
                    onClick={onClearError}
                    className="font-pixel text-[7px] text-rose-300 hover:text-white"
                  >
                    DISMISS
                  </button>
                </div>
              )}

              {/* Invite Preview */}
              {invitePreview && (
                <div
                  className={`p-3.5 border-2 ${
                    invitePreview.found
                      ? 'bg-[#0b192b] border-emerald-400'
                      : 'bg-[#211019] border-rose-500/80'
                  }`}
                  data-testid="invite-room-preview"
                >
                  {invitePreview.found && invitePreview.settings ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-pixel text-[7.5px] text-emerald-300 tracking-widest">
                            INVITE LOBBY FOUND · {invitePreview.phase === 'racing' ? 'RACE IN PROGRESS (HOT-JOIN)' : 'WAITING IN LOBBY'}
                          </div>
                          <div className="font-pixel text-[13px] text-[#fde047] mt-1">
                            {invitePreview.roomCode} · HOST: {invitePreview.hostName}
                          </div>
                        </div>
                        <span className="px-2 py-1 bg-[#081221] border border-emerald-400/70 font-pixel text-[8px] text-emerald-200">
                          {invitePreview.humanCount}/8 DRIVERS
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-retro text-[14px] text-slate-200 bg-[#080d18] border border-[#223454] p-2">
                        <div>
                          MAP:{' '}
                          <strong className="text-white">
                            {MAP_PRESETS[invitePreview.settings.mapId]?.shortLabel ?? invitePreview.settings.mapId}
                          </strong>
                        </div>
                        <div>
                          MODE:{' '}
                          <strong className="text-[#fde047]">
                            {GAME_MODES[invitePreview.settings.gameMode]?.shortLabel ?? invitePreview.settings.gameMode}
                          </strong>
                        </div>
                        <div>
                          WEATHER:{' '}
                          <strong className="text-cyan-300">
                            {WEATHER_PRESETS[invitePreview.settings.weather]?.shortLabel ?? invitePreview.settings.weather}
                          </strong>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
                        <div className="flex-1">
                          <label className="block font-pixel text-[6.5px] text-slate-300 mb-1">
                            YOUR DRIVER TAG
                          </label>
                          <input
                            type="text"
                            maxLength={14}
                            value={playerName}
                            onChange={(e) =>
                              onPlayerNameChange?.(
                                e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '')
                              )
                            }
                            className="w-full bg-[#060912] border-2 border-[#2a3858] focus:border-[#38bdf8] px-2.5 py-2 font-pixel text-[10px] text-[#fde047] outline-none"
                            placeholder="RUNNER_99"
                          />
                        </div>
                        {onOpenGarage && (
                          <button
                            type="button"
                            onClick={onOpenGarage}
                            className="pixel-btn px-3 py-2.5 font-pixel text-[7.5px] text-cyan-200 flex items-center justify-center gap-1.5"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            PICK CAR
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onRoleChange(preferredJoinRole);
                            onJoinLobby(invitePreview.roomCode, preferredJoinRole);
                          }}
                          className="pixel-btn pixel-btn-primary px-5 py-2.5 font-pixel text-[9px] text-white flex items-center justify-center gap-2"
                          data-testid="invite-hop-in-btn"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          {invitePreview.phase === 'racing' ? 'HOP IN & RACE' : 'JOIN LOBBY'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="font-pixel text-[8px] text-rose-200">
                      {invitePreview.message || `LOBBY "${invitePreview.roomCode}" NOT FOUND.`}
                    </div>
                  )}
                </div>
              )}

              {/* Direct Code Entry */}
              <div className="bg-[#0e1525] border-2 border-[#253656] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-pixel text-[8.5px] text-[#38bdf8] tracking-widest">
                    ENTER ROOM CODE FROM HOST
                  </span>
                  <span className="font-retro text-[13px] text-slate-400">
                    LOBBY RULES ARE CONTROLLED BY THE ROOM HOST
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={joinCodeInput}
                    maxLength={10}
                    placeholder="E.G. SHU-4821"
                    onChange={(e) => {
                      onClearError();
                      setJoinCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''));
                    }}
                    className="flex-1 bg-[#080c17] border-2 border-[#33486e] focus:border-[#38bdf8] px-3 py-2.5 font-pixel text-[13px] tracking-widest text-[#fde047] outline-none placeholder:text-slate-600"
                    data-testid="join-code-input"
                  />
                  <button
                    type="button"
                    disabled={!joinCodeInput.trim()}
                    onClick={() => {
                      onRoleChange(preferredJoinRole);
                      onJoinLobby(joinCodeInput.trim(), preferredJoinRole);
                    }}
                    className="pixel-btn pixel-btn-primary px-5 py-2.5 font-pixel text-[9px] text-white disabled:opacity-40 flex items-center justify-center gap-2"
                    data-testid="join-code-submit"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    JOIN WITH CODE
                  </button>
                </div>
              </div>

              {/* Active Online & Wi-Fi Rooms Browser */}
              <div className="bg-[#0e1525] border border-[#24324d] p-3.5">
                <div className="flex items-center justify-between mb-2.5">
                  <div className="flex items-center gap-2">
                    <Globe className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="font-pixel text-[8px] text-emerald-300 tracking-widest">
                      ACTIVE ONLINE &amp; WI-FI LOBBIES ({lanInfo?.rooms.length ?? 0})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={fetchLanInfo}
                    className="pixel-btn px-2 py-1 font-pixel text-[6.5px] text-slate-200 flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
                    REFRESH
                  </button>
                </div>

                {!lanInfo || lanInfo.rooms.length === 0 ? (
                  <div className="text-center py-6 bg-[#080d18] border border-[#1d2940]">
                    <p className="font-pixel text-[8px] text-slate-400">
                      NO ACTIVE PUBLIC LOBBIES FOUND YET
                    </p>
                    <p className="font-retro text-[15px] text-slate-500 mt-1">
                      Ask a friend to click CREATE LOBBY and share their invite link or room code!
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {lanInfo.rooms.map((rm) => {
                      const modeLabel =
                        GAME_MODES[rm.gameMode as keyof typeof GAME_MODES]?.shortLabel ??
                        rm.gameMode.toUpperCase();
                      const mapLabel =
                        MAP_PRESETS[rm.mapId as keyof typeof MAP_PRESETS]?.shortLabel ??
                        rm.mapId.toUpperCase();
                      return (
                        <button
                          key={rm.roomCode}
                          type="button"
                          onClick={() => {
                            setPreferredJoinRole('robber');
                            onJoinLobby(rm.roomCode, 'robber');
                          }}
                          className="text-left p-2.5 bg-[#080d18] border-2 border-[#253656] hover:border-[#38bdf8] transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-pixel text-[10px] text-[#fde047]">
                                {rm.roomCode}
                              </span>
                              <span className="font-pixel text-[6.5px] px-1.5 py-0.5 bg-[#162847] text-cyan-200">
                                {modeLabel}
                              </span>
                            </div>
                            <div className="font-retro text-[14px] text-slate-300 mt-0.5 truncate">
                              HOST: {rm.hostName} · {mapLabel}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-pixel text-[8px] text-emerald-300">
                              {rm.humanCount}/8
                            </div>
                            <div className="font-pixel text-[6.5px] text-[#38bdf8] mt-1">
                              {rm.phase === 'lobby' ? 'LOBBY →' : 'JOIN →'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Footer Action Bar */}
        <div className="px-4 py-2.5 border-t-2 border-[#1f2c46] bg-[#0d1426] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (joinedWaitingInLobby && onLeaveWaitingLobby) {
                onLeaveWaitingLobby();
              } else {
                onClose();
              }
            }}
            className="pixel-btn px-4 py-2 font-pixel text-[8px] text-slate-300"
          >
            {joinedWaitingInLobby ? 'LEAVE LOBBY' : 'BACK'}
          </button>

          {isConfigMode ? (
            <button
              type="button"
              onClick={onLaunchGame}
              className="pixel-btn pixel-btn-primary px-6 py-2.5 font-pixel text-[9.5px] text-white flex items-center gap-2"
              data-testid="launch-lobby-btn"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {mode === 'solo'
                ? `LAUNCH SOLO RUN (${activeModeMeta.shortLabel})`
                : `LAUNCH EXPRESSWAY (${activeModeMeta.shortLabel})`}
            </button>
          ) : joinedWaitingInLobby ? (
            <span className="font-pixel text-[7.5px] text-cyan-300 animate-pulse">
              WAITING FOR HOST LAUNCH...
            </span>
          ) : (
            <span className="font-retro text-[14px] text-slate-400">
              {effectivePublicBase ? (
                <>
                  ONLINE URL: <strong className="text-emerald-300">{effectivePublicBase}</strong>
                </>
              ) : (
                <>
                  WI-FI URL: <strong className="text-cyan-300">{lanInfo?.lanUrl || '...'}</strong>
                </>
              )}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
