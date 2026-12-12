import React, { useState } from 'react';
import { Check, Crown, Flag, Home, Link2, Lock, Monitor, Music, Play, RotateCcw, Trophy } from 'lucide-react';
import {
  GAME_MODES,
  GAME_MODE_ORDER,
  GraphicsSettings,
  MAP_ORDER,
  MAP_PRESETS,
  PhysicsTier,
  PlayerRole,
  RoomSettings,
  RunSummary,
  TrafficDensity,
  TrafficPreset,
  TrafficSpeedPreset,
  TuneMode,
  buildRoomInviteUrl,
  kmToMiles,
  kmhToMph,
} from '../game/types';
import { WEATHER_ORDER, WEATHER_PRESETS } from '../game/weatherPresets';

interface PauseModalProps {
  roomCode: string;
  publicOrigin?: string;
  isHost: boolean;
  settings: RoomSettings;
  playerRole: PlayerRole;
  graphics: GraphicsSettings;
  musicMuted: boolean;
  onSettingsChange: (patch: Partial<RoomSettings>) => void;
  onRoleChange: (role: PlayerRole) => void;
  onGraphicsChange: (patch: Partial<GraphicsSettings>) => void;
  onToggleMusic: () => void;
  onResume: () => void;
  onRestart: () => void;
  onFinishRun: () => void;
  onReturnTitle: () => void;
}

const DENSITY_OPTIONS: Array<{ id: TrafficDensity; label: string }> = [
  { id: 'adaptive', label: 'ADAPTIVE' },
  { id: 'light', label: 'LIGHT' },
  { id: 'normal', label: 'MEDIUM' },
  { id: 'rush_hour', label: 'HEAVY' },
  { id: 'midnight_jam', label: 'MAX JAM' },
];

const TRAFFIC_SPEED_OPTIONS: Array<{ id: TrafficSpeedPreset; label: string }> = [
  { id: 'adaptive', label: 'ADAPTIVE' },
  { id: 'realistic', label: 'REALISTIC' },
  { id: 'standard', label: 'STANDARD' },
  { id: 'fast', label: 'FAST' },
];

const TRAFFIC_PRESET_OPTIONS: Array<{ id: TrafficPreset; label: string }> = [
  { id: 'realistic', label: 'REALISTIC' },
  { id: 'dense', label: 'DENSE 2.0' },
  { id: 'aggressive', label: 'AGGRESSIVE' },
];

const PHYSICS_TIERS: Array<{ id: PhysicsTier; label: string }> = [
  { id: 'spec', label: 'SPEC' },
  { id: 'tuned', label: 'TUNED' },
  { id: 'realistic', label: 'SRP REAL' },
];

const TUNE_MODES: Array<{ id: TuneMode; label: string }> = [
  { id: 'tuned', label: 'CUSTOM TUNES' },
  { id: 'stock', label: 'STOCK ONLY' },
];

function SettingRowHeader({
  title,
  subtitle,
  accentClass = 'text-slate-200',
}: {
  title: string;
  subtitle: string;
  accentClass?: string;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-1 mb-1">
      <span className={`font-pixel text-[7px] tracking-wider ${accentClass}`}>{title}</span>
      <span className="font-retro text-[13px] text-slate-400 leading-none">{subtitle}</span>
    </div>
  );
}

export const PauseModal: React.FC<PauseModalProps> = ({
  roomCode,
  publicOrigin = '',
  isHost,
  settings,
  graphics,
  musicMuted,
  onSettingsChange,
  onGraphicsChange,
  onToggleMusic,
  onResume,
  onRestart,
  onFinishRun,
  onReturnTitle,
}) => {
  const [copiedInvite, setCopiedInvite] = useState(false);
  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-[#04070f]/82 backdrop-blur-[3px] p-4"
      data-testid="pause-modal"
    >
      <div className="pixel-panel w-full max-w-[600px] max-h-[92vh] overflow-y-auto p-5 bg-[#0a0f1c]/97 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-[#1f2c46] pb-3">
          <div>
            <h2 className="font-pixel text-[13px] text-white tracking-wider">PAUSED</h2>
            <p className="font-retro text-[14.5px] text-cyan-300 leading-none mt-1">
              LOBBY {roomCode} · {isHost ? 'HOST ADMIN ACTIVE' : 'GUEST (ROOM LOCKED TO HOST)'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(buildRoomInviteUrl(roomCode, publicOrigin)).catch(() => {});
                setCopiedInvite(true);
                window.setTimeout(() => setCopiedInvite(false), 1600);
              }}
              className="pixel-btn px-3 py-1.5 border-emerald-400 font-pixel text-[7px] text-emerald-200 flex items-center gap-1.5"
            >
              {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
              {copiedInvite ? 'LINK COPIED!' : 'INVITE LINK'}
            </button>
            <button
              type="button"
              onClick={onToggleMusic}
              className={`pixel-btn px-3 py-1.5 font-pixel text-[7px] flex items-center gap-1.5 ${
                musicMuted ? 'text-slate-400' : 'text-purple-200 border-purple-400'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              MUSIC: {musicMuted ? 'OFF' : 'ON'}
            </button>
          </div>
        </div>

        {/* Host Admin Live Room Controls — STRICTLY HOST ONLY */}
        {isHost ? (
          <div className="bg-[#0e1525] border border-[#24324d] p-3.5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#1d2b44] pb-2">
              <div className="flex items-center gap-1.5">
                <Crown className="w-4 h-4 text-[#fde047]" />
                <span className="font-pixel text-[8px] text-[#fde047] tracking-widest">
                  LIVE HOST ADMIN SETTINGS
                </span>
              </div>
              <span className="font-retro text-[13px] text-slate-400">SYNCS TO ALL PLAYERS</span>
            </div>

            {/* Map */}
            <div>
              <SettingRowHeader
                title="EXPRESSWAY MAP"
                subtitle="Tokyo route, bridges, tunnels & flyovers"
                accentClass="text-[#38bdf8]"
              />
              <div className="grid grid-cols-3 gap-1.5">
                {MAP_ORDER.map((mId) => (
                  <button
                    key={mId}
                    type="button"
                    onClick={() => onSettingsChange({ mapId: mId })}
                    className={`py-1.5 border font-pixel text-[6.5px] ${
                      settings.mapId === mId
                        ? 'border-[#38bdf8] bg-[#162847] text-white'
                        : 'border-[#24324d] bg-[#090e1a] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {MAP_PRESETS[mId].shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {/* Mode */}
            <div>
              <SettingRowHeader
                title="GAME MODE"
                subtitle="Scoring rules, Cops & Robbers, Crew or Sprint"
                accentClass="text-[#fde047]"
              />
              <div className="grid grid-cols-4 gap-1.5">
                {GAME_MODE_ORDER.map((gmId) => (
                  <button
                    key={gmId}
                    type="button"
                    onClick={() => onSettingsChange({ gameMode: gmId })}
                    className={`py-1.5 border font-pixel text-[6px] ${
                      settings.gameMode === gmId
                        ? 'border-[#fde047] bg-[#2a2210] text-[#fde047]'
                        : 'border-[#24324d] bg-[#090e1a] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {GAME_MODES[gmId].shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {/* Weather & Night Lighting */}
            <div>
              <SettingRowHeader
                title="WEATHER & NIGHT LIGHTING"
                subtitle="Includes pitch-black Dark Night headlights mode"
                accentClass="text-cyan-300"
              />
              <div className="grid grid-cols-3 gap-1.5">
                {WEATHER_ORDER.map((wId) => (
                  <button
                    key={wId}
                    type="button"
                    onClick={() => onSettingsChange({ weather: wId })}
                    className={`py-1.5 border font-pixel text-[6.5px] ${
                      settings.weather === wId
                        ? 'border-[#38bdf8] bg-[#162847] text-white'
                        : 'border-[#24324d] bg-[#090e1a] text-slate-300 hover:border-slate-500'
                    }`}
                    data-testid={`pause-weather-${wId}`}
                  >
                    {WEATHER_PRESETS[wId].shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {/* Oncoming 2-Lane Traffic Toggle */}
            <div>
              <SettingRowHeader
                title="ONCOMING TRAFFIC LANES"
                subtitle="2-lane wrong-way highway across center divider (+2.2x flow score)"
                accentClass="text-amber-300"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSettingsChange({ oncomingTraffic: true })}
                  className={`py-1.5 border font-pixel text-[6.5px] ${
                    settings.oncomingTraffic
                      ? 'border-amber-400 bg-[#2e1e0c] text-amber-200'
                      : 'border-[#24324d] bg-[#090e1a] text-slate-400'
                  }`}
                  data-testid="pause-oncoming-on"
                >
                  ON · 2-LANE +2.2X BONUS
                </button>
                <button
                  type="button"
                  onClick={() => onSettingsChange({ oncomingTraffic: false })}
                  className={`py-1.5 border font-pixel text-[6.5px] ${
                    !settings.oncomingTraffic
                      ? 'border-[#38bdf8] bg-[#162847] text-white'
                      : 'border-[#24324d] bg-[#090e1a] text-slate-400'
                  }`}
                  data-testid="pause-oncoming-off"
                >
                  OFF · ONE-WAY HIGHWAY
                </button>
              </div>
            </div>

            {/* Traffic Density */}
            <div>
              <SettingRowHeader
                title="TRAFFIC DENSITY"
                subtitle="How packed the highway lanes feel (Adaptive ebbs & swells)"
                accentClass="text-[#f97316]"
              />
              <div className="grid grid-cols-5 gap-1">
                {DENSITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSettingsChange({ density: opt.id })}
                    className={`py-1.5 border font-pixel text-[6px] ${
                      settings.density === opt.id
                        ? 'border-[#f97316] bg-[#331a0d] text-white'
                        : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Traffic Speed */}
            <div>
              <SettingRowHeader
                title="NPC TRAFFIC SPEED"
                subtitle="Commuter pace (Adaptive spawns slowpokes & street racers)"
                accentClass="text-sky-300"
              />
              <div className="grid grid-cols-4 gap-1">
                {TRAFFIC_SPEED_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSettingsChange({ trafficSpeed: opt.id })}
                    className={`py-1.5 border font-pixel text-[6px] ${
                      settings.trafficSpeed === opt.id
                        ? 'border-[#38bdf8] bg-[#162847] text-white'
                        : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Traffic Behavior */}
            <div>
              <SettingRowHeader
                title="TRAFFIC AI BEHAVIOR"
                subtitle="Lane-change frequency, merging & commuter reactions"
                accentClass="text-orange-300"
              />
              <div className="grid grid-cols-3 gap-1">
                {TRAFFIC_PRESET_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSettingsChange({ trafficPreset: opt.id })}
                    className={`py-1.5 border font-pixel text-[6.5px] ${
                      settings.trafficPreset === opt.id
                        ? 'border-[#f97316] bg-[#331a0d] text-[#fde047]'
                        : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Physics Tier */}
            <div>
              <SettingRowHeader
                title="HANDLING & PHYSICS TIER"
                subtitle="Planted Spec grip vs realistic SRP wet weight transfer"
                accentClass="text-purple-300"
              />
              <div className="grid grid-cols-3 gap-1">
                {PHYSICS_TIERS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSettingsChange({ physicsTier: opt.id })}
                    className={`py-1.5 border font-pixel text-[6.5px] ${
                      settings.physicsTier === opt.id
                        ? 'border-purple-400 bg-[#26143d] text-white'
                        : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Start Type */}
            <div>
              <SettingRowHeader
                title="START TYPE"
                subtitle="113 MPH rolling start or 3-2-1-GO starting line grid"
                accentClass="text-[#fde047]"
              />
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'rolling', label: 'ROLLING START' },
                    { id: 'standing', label: 'STARTING LINE' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSettingsChange({ startType: opt.id })}
                    className={`py-1.5 border font-pixel text-[6.5px] ${
                      (settings.startType ?? 'rolling') === opt.id
                        ? 'border-[#fde047] bg-[#2a220c] text-[#fde047]'
                        : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Lobby Tuning Policy */}
            <div>
              <SettingRowHeader
                title="GARAGE TUNING POLICY"
                subtitle="Use custom garage builds or force equal OEM stock cars"
                accentClass="text-amber-300"
              />
              <div className="grid grid-cols-2 gap-1.5">
                {TUNE_MODES.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSettingsChange({ tuneMode: opt.id })}
                    className={`py-1.5 border font-pixel text-[6.5px] ${
                      settings.tuneMode === opt.id
                        ? 'border-amber-400 bg-[#2e200b] text-amber-200'
                        : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-[#0e1525] border border-[#24324d] p-3 flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="font-retro text-[14.5px] text-slate-300 leading-tight">
              <strong className="text-amber-200">LOBBY SETTINGS LOCKED TO HOST:</strong>{' '}
              {MAP_PRESETS[settings.mapId]?.shortLabel} · {GAME_MODES[settings.gameMode]?.shortLabel}{' '}
              · {settings.tuneMode === 'stock' ? 'STOCK ONLY' : 'CUSTOM TUNES'}
            </div>
          </div>
        )}

        {/* Per-Player Local Graphics Settings (always editable by every player!) */}
        <div className="bg-[#0e1525] border border-[#24324d] p-3.5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#1d2b44] pb-2">
            <div className="flex items-center gap-1.5">
              <Monitor className="w-4 h-4 text-cyan-300" />
              <span className="font-pixel text-[8px] text-cyan-300 tracking-widest">
                YOUR LOCAL GRAPHICS SETTINGS
              </span>
            </div>
            <span className="font-retro text-[13px] text-slate-400">ONLY AFFECTS YOUR PC</span>
          </div>

          <div>
            <SettingRowHeader
              title="PIXEL RESOLUTION"
              subtitle="Sharpness vs retro pixel look & frame rate"
              accentClass="text-cyan-200"
            />
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: '16bit', label: '16-BIT' },
                  { id: '32bit', label: '32-BIT' },
                  { id: 'crisp', label: 'CRISP HD' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onGraphicsChange({ resolution: opt.id })}
                  className={`py-1.5 border font-pixel text-[6.5px] ${
                    graphics.resolution === opt.id
                      ? 'border-cyan-400 bg-[#162847] text-white'
                      : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <SettingRowHeader
              title="HIGHWAY DRAW DISTANCE"
              subtitle="How far down the expressway skyline & cars render"
              accentClass="text-amber-200"
            />
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'standard', label: 'STANDARD' },
                  { id: 'far', label: 'FAR' },
                  { id: 'ultra', label: 'ULTRA' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onGraphicsChange({ viewDistance: opt.id })}
                  className={`py-1.5 border font-pixel text-[6.5px] ${
                    graphics.viewDistance === opt.id
                      ? 'border-amber-400 bg-[#2d200d] text-amber-200'
                      : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <SettingRowHeader
                title="MAX FPS LIMIT"
                subtitle="Up to 165 FPS · time &amp; physics stay decoupled from FPS"
                accentClass="text-emerald-200"
              />
              <span
                className="px-2 py-0.5 border border-emerald-400/70 bg-[#0b261d] font-pixel text-[7px] text-emerald-200 shrink-0"
                data-testid="settings-max-fps-value"
              >
                {graphics.maxFps ?? 165} FPS
              </span>
            </div>
            <input
              type="range"
              min={30}
              max={165}
              step={5}
              value={graphics.maxFps ?? 165}
              data-testid="settings-max-fps-slider"
              onChange={(e) =>
                onGraphicsChange({
                  maxFps: Math.max(30, Math.min(165, Number(e.target.value))),
                })
              }
              className="w-full accent-emerald-400 cursor-pointer"
            />
            <div className="flex items-center justify-between mt-1 font-pixel text-[5.5px] text-slate-400">
              {[30, 60, 120, 144, 165].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onGraphicsChange({ maxFps: preset })}
                  className={`px-1.5 py-0.5 border ${
                    (graphics.maxFps ?? 165) === preset
                      ? 'border-emerald-400 text-emerald-200 bg-[#0b261d]'
                      : 'border-[#24324d] text-slate-400 hover:text-white'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <SettingRowHeader
              title="NOS BOOST SCREEN VFX"
              subtitle="Intensity of speed warp lines & boost screen glow"
              accentClass="text-purple-200"
            />
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'subtle', label: 'SUBTLE' },
                  { id: 'arcade', label: 'PLASMA' },
                  { id: 'overdrive', label: 'OVERDRIVE' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onGraphicsChange({ boostVfx: opt.id })}
                  className={`py-1.5 border font-pixel text-[6.5px] ${
                    graphics.boostVfx === opt.id
                      ? 'border-purple-400 bg-[#26143d] text-purple-100'
                      : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={onResume}
            className="pixel-btn pixel-btn-primary col-span-2 py-3 font-pixel text-[9.5px] text-white flex items-center justify-center gap-2"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            RESUME RUN
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="pixel-btn py-2.5 font-pixel text-[7.5px] text-slate-200 flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            RESTART
          </button>
          <button
            type="button"
            onClick={onFinishRun}
            className="pixel-btn py-2.5 font-pixel text-[7.5px] text-amber-200 flex items-center justify-center gap-1.5"
          >
            <Flag className="w-3.5 h-3.5" />
            END RUN
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="pixel-btn col-span-2 py-2.5 font-pixel text-[7.5px] text-slate-300 flex items-center justify-center gap-1.5"
          >
            <Home className="w-3.5 h-3.5" />
            RETURN TO HOME / LOBBY
          </button>
        </div>
      </div>
    </div>
  );
};

interface RunSummaryModalProps {
  summary: RunSummary;
  onPlayAgain: () => void;
  onReturnTitle: () => void;
}

export const RunSummaryModal: React.FC<RunSummaryModalProps> = ({
  summary,
  onPlayAgain,
  onReturnTitle,
}) => {
  const modeLabel = GAME_MODES[summary.gameMode]?.label ?? 'Endless';
  const isCR =
    summary.gameMode === 'cops_robbers' || summary.gameMode === 'cops_robbers_pvp';

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#04070f]/84 backdrop-blur-[3px] p-4">
      <div className="pixel-panel w-full max-w-[480px] p-5 bg-[#0a0f1c]/96 space-y-4">
        <div className="flex items-center justify-between border-b-2 border-[#1f2c46] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#fde047]" />
              <h2 className="font-pixel text-[13px] text-white">RUN COMPLETE</h2>
            </div>
            <p className="font-retro text-[15px] text-cyan-300 mt-1">
              {modeLabel.toUpperCase()} · RANK #{summary.rank} OF {summary.totalRacers}
            </p>
          </div>
          <div className="text-right">
            <div className="font-pixel text-[7px] text-slate-400">FINAL SCORE</div>
            <div className="font-pixel text-[15px] text-[#fde047] tabular-nums">
              {Math.floor(summary.score).toLocaleString()}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 font-retro text-[15px]">
          <div className="bg-[#0e1525] border border-[#24324d] p-2.5">
            <span className="block font-pixel text-[6.5px] text-slate-400">MAX COMBO</span>
            <span className="font-pixel text-[12px] text-amber-300">
              x{summary.maxCombo.toFixed(1)}
            </span>
          </div>
          <div className="bg-[#0e1525] border border-[#24324d] p-2.5">
            <span className="block font-pixel text-[6.5px] text-slate-400">TOP SPEED</span>
            <span className="font-pixel text-[12px] text-cyan-300">
              {kmhToMph(summary.topSpeedKmh)} MPH
            </span>
          </div>
          <div className="bg-[#0e1525] border border-[#24324d] p-2.5">
            <span className="block font-pixel text-[6.5px] text-slate-400">CLOSE CALLS</span>
            <span className="font-pixel text-[12px] text-white">{summary.closeCalls}</span>
          </div>
          <div className="bg-[#0e1525] border border-[#24324d] p-2.5">
            <span className="block font-pixel text-[6.5px] text-slate-400">LANE CUTS</span>
            <span className="font-pixel text-[12px] text-white">{summary.laneCuts}</span>
          </div>
          <div className="bg-[#0e1525] border border-[#24324d] p-2.5">
            <span className="block font-pixel text-[6.5px] text-slate-400">DISTANCE</span>
            <span className="font-pixel text-[12px] text-emerald-300">
              {kmToMiles(summary.distanceKm).toFixed(2)} MI
            </span>
          </div>
          <div className="bg-[#0e1525] border border-[#24324d] p-2.5">
            <span className="block font-pixel text-[6.5px] text-slate-400">
              {isCR ? 'PURSUIT BUSTS' : 'BEST RECORD'}
            </span>
            <span className="font-pixel text-[12px] text-purple-300">
              {isCR
                ? summary.bustsCount ?? 0
                : Math.floor(summary.bestScore).toLocaleString()}
            </span>
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onPlayAgain}
            className="pixel-btn pixel-btn-primary flex-1 py-3 font-pixel text-[9px] text-white"
          >
            RACE AGAIN
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="pixel-btn px-4 py-3 font-pixel text-[8px] text-slate-200"
          >
            LOBBY HOME
          </button>
        </div>
      </div>
    </div>
  );
};
