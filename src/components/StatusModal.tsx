import React, { useEffect, useState } from 'react';
import {
  Check,
  Crown,
  Eye,
  Flag,
  HeartCrack,
  Home,
  Link2,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  Siren,
  Trophy,
  Users,
  Wrench,
} from 'lucide-react';
import {
  GAME_MODES,
  GraphicsSettings,
  RunSummary,
  buildRoomInviteUrl,
  kmToMiles,
  kmhToMph,
} from '../game/types';
import { SettingTooltip } from './SettingTooltip';
import {
  GlbPrewarmProgress,
  getGlbPrewarmProgress,
  reloadAllCachedGlbModels,
  subscribeGlbPrewarmProgress,
} from '../game/glbCarLoader';

interface PauseModalProps {
  roomCode: string;
  publicOrigin?: string;
  isHost: boolean;
  isMultiplayerMatch: boolean;
  globalPaused: boolean;
  globalPausedBy: string;
  graphics: GraphicsSettings;
  underglowEnabled?: boolean;
  onToggleUnderglow?: () => void;
  onGraphicsChange: (patch: Partial<GraphicsSettings>) => void;
  onToggleGlobalPause: () => void;
  onAdminReturnLobby: () => void;
  onPlayerReturnLobby: () => void;
  onResume: () => void;
  onRestart: () => void;
  onFinishRun: () => void;
  onReturnTitle: () => void;
}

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
  isMultiplayerMatch,
  globalPaused,
  globalPausedBy,
  graphics,
  underglowEnabled = false,
  onToggleUnderglow,
  onGraphicsChange,
  onToggleGlobalPause,
  onAdminReturnLobby,
  onPlayerReturnLobby,
  onResume,
  onRestart,
  onFinishRun,
  onReturnTitle,
}) => {
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [modelProg, setModelProg] = useState<GlbPrewarmProgress>(() => getGlbPrewarmProgress());
  useEffect(() => subscribeGlbPrewarmProgress(setModelProg), []);

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-[#04070f]/78 p-2.5 sm:p-4"
      data-testid="pause-modal"
    >
      <div className="pixel-panel w-full max-w-[540px] max-h-[92vh] overflow-y-auto p-3.5 sm:p-5 bg-[#0a0f1c]/97 space-y-3.5 sm:space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b-2 border-[#1f2c46] pb-3">
          <div>
            <h2 className="font-pixel text-[13px] text-white tracking-wider">
              {isMultiplayerMatch ? (isHost ? 'PARTY LEADER MENU' : 'MATCH MENU') : 'PAUSED'}
            </h2>
            <p className="font-retro text-[14.5px] text-cyan-300 leading-none mt-1">
              {isMultiplayerMatch
                ? `LOBBY ${roomCode} · ${isHost ? 'ADMIN CONTROLS' : 'MULTIPLAYER DRIVER'}`
                : 'SOLO EXPRESSWAY RUN'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isMultiplayerMatch && roomCode && (
              <SettingTooltip text="Copies a direct join link so friends can hop right into this party lobby.">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(buildRoomInviteUrl(roomCode, publicOrigin)).catch(() => {});
                    setCopiedInvite(true);
                    window.setTimeout(() => setCopiedInvite(false), 1600);
                  }}
                  className="pixel-btn px-2.5 py-1.5 border-emerald-400 font-pixel text-[7px] text-emerald-200 flex items-center gap-1.5"
                >
                  {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                  {copiedInvite ? 'COPIED!' : 'INVITE'}
                </button>
              </SettingTooltip>
            )}
          </div>
        </div>

        {/* Live Multiplayer Status Notice */}
        {isMultiplayerMatch && (
          <div
            className={`p-3 border-2 ${
              globalPaused
                ? 'bg-[#2a1018] border-rose-500 text-rose-100'
                : 'bg-[#0c1b30] border-cyan-400/70 text-cyan-100'
            }`}
            data-testid="mp-pause-status-banner"
          >
            <div className="font-pixel text-[7.5px] tracking-wider flex items-center gap-1.5">
              {isHost ? (
                <Crown className="w-3.5 h-3.5 text-[#fde047] shrink-0" />
              ) : (
                <Users className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              )}
              {globalPaused
                ? `WORLD FROZEN FOR EVERYONE BY ${globalPausedBy || 'HOST'}`
                : 'LIVE MATCH — YOUR CAR KEEPS CRUISING STRAIGHT'}
            </div>
            <p className="font-retro text-[13.5px] text-slate-300 mt-1 leading-snug">
              {isHost
                ? 'Game settings are edited in the Party Lobby. Freeze the match for everyone below, or return everyone to the Party Lobby to change maps and modes.'
                : 'Opening this menu does not freeze the server. Return to the Party Lobby anytime to wait, switch cars, or tune in the Garage.'}
            </p>
          </div>
        )}

        {/* Multiplayer Action Buttons */}
        {isMultiplayerMatch ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={onResume}
              className="pixel-btn pixel-btn-primary w-full py-3 font-pixel text-[9.5px] text-white flex items-center justify-center gap-2"
              data-testid="pause-resume-btn"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              CLOSE MENU &amp; DRIVE
            </button>

            {isHost ? (
              <>
                <SettingTooltip
                  className="w-full"
                  text="Freezes or unfreezes traffic, timers, and every player's car simultaneously across the whole lobby."
                >
                  <button
                    type="button"
                    onClick={onToggleGlobalPause}
                    className={`pixel-btn w-full py-2.5 font-pixel text-[8px] flex items-center justify-center gap-2 ${
                      globalPaused
                        ? 'border-emerald-400 bg-[#0d2b20] text-emerald-200'
                        : 'border-amber-400 bg-[#2b1e0b] text-amber-200'
                    }`}
                    data-testid="admin-global-freeze-btn"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    {globalPaused ? 'UNFREEZE GAME FOR EVERYONE' : 'FREEZE GAME FOR EVERYONE'}
                  </button>
                </SettingTooltip>

                <SettingTooltip
                  className="w-full"
                  text="Pulls every player back to the Party Lobby so you can edit maps, game modes, weather, or traffic settings and relaunch."
                >
                  <button
                    type="button"
                    onClick={onAdminReturnLobby}
                    className="pixel-btn w-full py-2.5 border-[#38bdf8] bg-[#102442] text-cyan-200 font-pixel text-[8px] flex items-center justify-center gap-2"
                    data-testid="admin-return-lobby-btn"
                  >
                    <Users className="w-3.5 h-3.5" />
                    RETURN EVERYONE TO PARTY LOBBY
                  </button>
                </SettingTooltip>
              </>
            ) : (
              <SettingTooltip
                className="w-full"
                text="Leave the active highway and wait inside the Party Lobby. You can view the player list, check the map, and open Garage to switch or tune your car."
              >
                <button
                  type="button"
                  onClick={onPlayerReturnLobby}
                  className="pixel-btn w-full py-2.5 border-[#38bdf8] bg-[#102442] text-cyan-200 font-pixel text-[8px] flex items-center justify-center gap-2"
                  data-testid="player-return-lobby-btn"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  RETURN TO PARTY LOBBY (PICK &amp; TUNE CAR)
                </button>
              </SettingTooltip>
            )}
          </div>
        ) : (
          /* Solo Action Buttons */
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onResume}
              className="pixel-btn pixel-btn-primary col-span-2 py-3 font-pixel text-[9.5px] text-white flex items-center justify-center gap-2"
              data-testid="pause-resume-btn"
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
              RETURN TO HOME
            </button>
          </div>
        )}

        {/* Per-Player Local Graphics Settings (always safe & client-only, with 1s hover tooltips!) */}
        <div className="bg-[#0e1525] border border-[#24324d] p-3.5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#1d2b44] pb-2">
            <div className="flex items-center gap-1.5">
              <Monitor className="w-4 h-4 text-cyan-300" />
              <span className="font-pixel text-[8px] text-cyan-300 tracking-widest">
                LOCAL GRAPHICS (YOUR PC)
              </span>
            </div>
            <span className="font-retro text-[13px] text-slate-400">HOVER 1S FOR INFO</span>
          </div>

          <SettingTooltip text="Reduces eye strain instantly: forces crisp Native resolution (no pixelation), removes CRT scanlines, pushes fog further back, brightens distant taillights, and calms speed flash & FOV zoom.">
            <div className="p-2.5 border border-[#233a44] bg-[#09151d] flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-pixel text-[6.5px] text-emerald-200">
                  <Eye className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span>EYE STRAIN COMFORT MODE</span>
                </div>
                <span className="block font-retro text-[12.5px] text-slate-300 leading-tight mt-0.5">
                  No pixelation, no scanlines, clearer far cars &amp; softer FOV/glare
                </span>
              </div>
              <button
                type="button"
                data-testid="toggle-eye-comfort"
                onClick={() => onGraphicsChange({ eyeComfortMode: !Boolean(graphics.eyeComfortMode) })}
                className={`px-3 py-1.5 border-2 font-pixel text-[6.5px] shrink-0 transition-colors ${
                  graphics.eyeComfortMode
                    ? 'border-emerald-400 bg-emerald-950/90 text-emerald-200'
                    : 'border-[#24324d] bg-[#090e1a] text-slate-300 hover:border-emerald-400/60 hover:text-white'
                }`}
              >
                {graphics.eyeComfortMode ? 'ON' : 'OFF'}
              </button>
            </div>
          </SettingTooltip>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <SettingTooltip text="Enables hardware WebGL Multi-Sample Anti-Aliasing (MSAA) on your PC to smooth shimmering lane lines, guardrails, and distant taillights.">
              <div className="p-2 border border-[#24324d] bg-[#0b1120] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="block font-pixel text-[6px] text-cyan-200">
                    ANTI-ALIASING (MSAA)
                  </span>
                  <span className="block font-retro text-[12px] text-slate-400 leading-tight">
                    Smooth edges (rebuilds WebGL context)
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="toggle-antialiasing"
                  onClick={() => onGraphicsChange({ antialiasing: !Boolean(graphics.antialiasing) })}
                  className={`px-2.5 py-1 border font-pixel text-[6px] shrink-0 ${
                    graphics.antialiasing
                      ? 'border-cyan-400 bg-[#102b44] text-cyan-200'
                      : 'border-[#24324d] bg-[#090e1a] text-slate-300 hover:text-white'
                  }`}
                >
                  {graphics.antialiasing ? 'MSAA ON' : 'OFF'}
                </button>
              </div>
            </SettingTooltip>

            <SettingTooltip text="Hides leaderboard, banners, and non-essential HUD badges for clean highway driving and clips. Press [H] anytime in race!">
              <div className="p-2 border border-[#24324d] bg-[#0b1120] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="block font-pixel text-[6px] text-amber-200">
                    MINIMAL CLEAN HUD [H]
                  </span>
                  <span className="block font-retro text-[12px] text-slate-400 leading-tight">
                    Hides clutter/banners cleanly
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="toggle-minimal-hud"
                  onClick={() => onGraphicsChange({ minimalHud: !Boolean(graphics.minimalHud) })}
                  className={`px-2.5 py-1 border font-pixel text-[6px] shrink-0 ${
                    graphics.minimalHud
                      ? 'border-amber-400 bg-[#2d200d] text-amber-200'
                      : 'border-[#24324d] bg-[#090e1a] text-slate-300 hover:text-white'
                  }`}
                >
                  {graphics.minimalHud ? 'CLEAN ON' : 'OFF'}
                </button>
              </div>
            </SettingTooltip>
          </div>

          <SettingTooltip text="Changes render resolution. Pick 1080P FHD or Native to match your screen with zero pixelation, or lower modes for retro style & higher FPS.">
            <div>
              <SettingRowHeader
                title="RENDER RESOLUTION"
                subtitle="Retro pixel look vs 1080P FHD / Native monitor sharpness"
                accentClass="text-cyan-200"
              />
              <div className="grid grid-cols-5 gap-1">
                {(
                  [
                    { id: '16bit', label: '16-BIT' },
                    { id: '32bit', label: '32-BIT' },
                    { id: 'crisp', label: '768P HD' },
                    { id: 'fhd', label: '1080P' },
                    { id: 'native', label: 'NATIVE' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onGraphicsChange({ resolution: opt.id })}
                    className={`py-1.5 border font-pixel text-[6px] ${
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
          </SettingTooltip>

          <SettingTooltip text="Controls how far down the expressway distant traffic, road signs, and Tokyo skyline towers render.">
            <div>
              <SettingRowHeader
                title="HIGHWAY DRAW DISTANCE"
                subtitle="Skyline horizon & distant traffic range"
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
          </SettingTooltip>

          <SettingTooltip text="Caps or unlocks your frame rate up to 165 FPS. Game physics stay real-time regardless of FPS.">
            <div>
              <div className="flex items-center justify-between mb-1">
                <SettingRowHeader
                  title="MAX FPS LIMIT"
                  subtitle="Up to 165 FPS · real-time decoupled physics"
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
          </SettingTooltip>

          <SettingTooltip text="Controls how intense the speed warp lines and boost flash effects appear when firing NOS.">
            <div>
              <SettingRowHeader
                title="NOS BOOST SCREEN VFX"
                subtitle="Speed warp lines & boost glow intensity"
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
          </SettingTooltip>

          <SettingTooltip text="Shows or hides the transparent first-person windshield blind-spot heads-up display.">
            <div>
              <SettingRowHeader
                title="WINDSHIELD BLIND-SPOT HUD"
                subtitle="First-person transparent windshield turn-safety display"
                accentClass="text-emerald-200"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="settings-windshield-hud-on"
                  onClick={() => onGraphicsChange({ windshieldHud: true })}
                  className={`py-1.5 border font-pixel text-[6.5px] ${
                    graphics.windshieldHud !== false
                      ? 'border-emerald-400 bg-[#0d2b20] text-emerald-100'
                      : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                  }`}
                >
                  HUD ON
                </button>
                <button
                  type="button"
                  data-testid="settings-windshield-hud-off"
                  onClick={() => onGraphicsChange({ windshieldHud: false })}
                  className={`py-1.5 border font-pixel text-[6.5px] ${
                    graphics.windshieldHud === false
                      ? 'border-slate-400 bg-[#1b2333] text-white'
                      : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                  }`}
                >
                  HUD OFF
                </button>
              </div>
            </div>
          </SettingTooltip>

          <SettingTooltip text="Turns exterior rain streaks and tire rain spray on or off for your screen only (works for every player, even non-admin party members). Rain is always off in first person.">
            <div>
              <SettingRowHeader
                title="RAIN EFFECTS (YOUR PC)"
                subtitle="Toggle exterior rain on or off anytime · works in any party"
                accentClass="text-cyan-200"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="settings-rain-on"
                  onClick={() => onGraphicsChange({ rainEffects: true })}
                  className={`py-1.5 border font-pixel text-[6.5px] ${
                    graphics.rainEffects !== false
                      ? 'border-cyan-400 bg-[#0e263b] text-cyan-100'
                      : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                  }`}
                >
                  RAIN ON
                </button>
                <button
                  type="button"
                  data-testid="settings-rain-off"
                  onClick={() => onGraphicsChange({ rainEffects: false })}
                  className={`py-1.5 border font-pixel text-[6.5px] ${
                    graphics.rainEffects === false
                      ? 'border-slate-400 bg-[#1b2333] text-white'
                      : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                  }`}
                >
                  RAIN OFF
                </button>
              </div>
            </div>
          </SettingTooltip>

          {onToggleUnderglow && (
            <SettingTooltip text="Turns your car's 360° neon underglow on or off anytime without losing your saved Garage neon color.">
              <div>
                <SettingRowHeader
                  title="CAR NEON UNDERGLOW"
                  subtitle="Toggle your 360° underbody neon glow on or off"
                  accentClass="text-sky-200"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="settings-underglow-on"
                    onClick={() => {
                      if (!underglowEnabled) onToggleUnderglow();
                    }}
                    className={`py-1.5 border font-pixel text-[6.5px] ${
                      underglowEnabled
                        ? 'border-sky-400 bg-[#122b49] text-sky-100'
                        : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                    }`}
                  >
                    UNDERGLOW ON
                  </button>
                  <button
                    type="button"
                    data-testid="settings-underglow-off"
                    onClick={() => {
                      if (underglowEnabled) onToggleUnderglow();
                    }}
                    className={`py-1.5 border font-pixel text-[6.5px] ${
                      !underglowEnabled
                        ? 'border-slate-400 bg-[#1b2333] text-white'
                        : 'border-[#24324d] bg-[#090e1a] text-slate-400 hover:text-white'
                    }`}
                  >
                    UNDERGLOW OFF
                  </button>
                </div>
              </div>
            </SettingTooltip>
          )}

          {/* Device 3D Model Cache Reset / Reload */}
          <SettingTooltip text="Deletes all locally cached .glb car models on this device and re-downloads them fresh.">
            <div className="pt-1 border-t border-[#1e2c48] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-pixel text-[6.5px] text-cyan-300">
                    ON-DEVICE 3D MODEL CACHE
                  </div>
                  <div className="font-retro text-[12px] text-slate-400">
                    {modelProg.active
                      ? `Downloading ${modelProg.done}/${modelProg.total} (${modelProg.percent}%)`
                      : `${modelProg.done}/${modelProg.total} models stored locally`}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={modelProg.active && modelProg.reloading}
                  onClick={() => void reloadAllCachedGlbModels(() => true)}
                  className="px-2.5 py-1.5 border border-cyan-400/70 bg-[#0d2238] hover:bg-[#133252] font-pixel text-[6px] text-cyan-100 flex items-center gap-1.5 disabled:opacity-50"
                  data-testid="pause-reload-models-btn"
                >
                  <RotateCcw className={`w-3 h-3 ${modelProg.reloading ? 'animate-spin' : ''}`} />
                  <span>
                    {modelProg.reloading ? `RELOADING ${modelProg.percent}%` : 'RELOAD MODELS'}
                  </span>
                </button>
              </div>
              {modelProg.active && (
                <div className="w-full h-1.5 bg-[#060911] border border-[#233252] overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 transition-all duration-200"
                    style={{ width: `${Math.max(4, modelProg.percent)}%` }}
                  />
                </div>
              )}
            </div>
          </SettingTooltip>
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
  const isCrownTag = summary.gameMode === 'crown_tag';
  const isBusted = summary.outcome === 'busted';
  const isWrecked = summary.outcome === 'wrecked';
  const isDefeat = isBusted || isWrecked;

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-[#04070f]/86 p-4"
      data-testid="run-summary-modal"
    >
      <div
        className={`pixel-panel w-full max-w-[480px] p-5 bg-[#0a0f1c]/96 space-y-4 ${
          isDefeat ? 'border-2 border-rose-500' : ''
        }`}
      >
        <div className="flex items-center justify-between border-b-2 border-[#1f2c46] pb-3">
          <div>
            <div className="flex items-center gap-2">
              {isBusted ? (
                <Siren className="w-5 h-5 text-rose-400 animate-pulse" />
              ) : isWrecked ? (
                <HeartCrack className="w-5 h-5 text-rose-400 animate-pulse" />
              ) : isCrownTag ? (
                <Crown className="w-5 h-5 text-[#fde047]" />
              ) : (
                <Trophy className="w-4 h-4 text-[#fde047]" />
              )}
              <h2
                className={`font-pixel text-[14px] ${
                  isDefeat ? 'text-rose-400' : 'text-white'
                }`}
                data-testid="run-summary-heading"
              >
                {isBusted ? 'BUSTED!' : isWrecked ? 'WRECKED!' : 'RUN COMPLETE'}
              </h2>
            </div>
            <p className={`font-retro text-[15px] mt-1 ${isDefeat ? 'text-rose-200' : 'text-cyan-300'}`}>
              {isBusted
                ? `ARRESTED BY ${summary.bustedByName || 'KEISHICHO PATROL'} · ${modeLabel.toUpperCase()}`
                : isWrecked
                  ? `OUT OF HEARTS · ${modeLabel.toUpperCase()}`
                  : isCrownTag
                    ? `CROWN HELD ${Math.round(summary.crownHoldSec ?? 0)}S · RANK #${summary.rank} OF ${summary.totalRacers}`
                    : (summary.leadBonusPts ?? 0) > 0
                      ? `${modeLabel.toUpperCase()} · RANK #${summary.rank} (+${summary.leadBonusPts?.toLocaleString()} LEAD BONUS)`
                      : `${modeLabel.toUpperCase()} · RANK #${summary.rank} OF ${summary.totalRacers}`}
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
              {isCR
                ? isBusted
                  ? 'PURSUITS EVADED'
                  : 'PURSUIT BUSTS'
                : isCrownTag
                  ? 'CROWN HELD'
                  : 'BEST RECORD'}
            </span>
            <span className="font-pixel text-[12px] text-purple-300">
              {isCR
                ? isBusted
                  ? summary.evasionsCount ?? 0
                  : summary.bustsCount ?? 0
                : isCrownTag
                  ? `${Math.round(summary.crownHoldSec ?? 0)}S · ${summary.crownSteals ?? 0} STEALS`
                  : Math.floor(summary.bestScore).toLocaleString()}
            </span>
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onPlayAgain}
            className="pixel-btn pixel-btn-primary flex-1 py-3 font-pixel text-[9px] text-white"
            data-testid="summary-play-again"
          >
            {isDefeat ? 'TRY AGAIN' : 'RACE AGAIN'}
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
