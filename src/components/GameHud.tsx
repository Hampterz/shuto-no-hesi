import React, { useState } from 'react';
import {
  AlertTriangle,
  Car,
  Check,
  CloudRain,
  Eye,
  Flame,
  Ghost,
  Link2,
  Music,
  Navigation,
  Pause,
  Shield,
  Siren,
  Sparkles,
  Sun,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  FLOW_TIER_LABELS,
  GAME_MODES,
  HudSnapshot,
  MAP_PRESETS,
  TrafficDensity,
  buildRoomInviteUrl,
} from '../game/types';
import { WEATHER_PRESETS } from '../game/weatherPresets';
import { MinimapCanvas, MinimapDataRef } from './MinimapCanvas';
import { PixelTachometer } from './PixelTachometer';

interface GameHudProps {
  hud: HudSnapshot;
  minimapRef: React.RefObject<MinimapDataRef>;
  muted: boolean;
  musicMuted: boolean;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onTogglePause: () => void;
  onCycleWeather: () => void;
  onCycleDensity: () => void;
  onToggleCamera: () => void;
  onToggleHazards: () => void;
  onCycleCar: () => void;
  onTogglePassive: () => void;
  onToggleSiren: () => void;
  onToggleFog: () => void;
  onToggleInteriorNeon: () => void;
  onToggleDrivetrain: () => void;
  onTeleportToPack?: () => void;
  onTouchInput: (key: 'left' | 'right' | 'boost' | 'brake' | 'handbrake', pressed: boolean) => void;
}

const DENSITY_LABELS: Record<TrafficDensity, string> = {
  light: 'LIGHT',
  normal: 'MEDIUM',
  rush_hour: 'HEAVY',
  midnight_jam: 'MAX JAM',
  adaptive: 'ADAPTIVE',
};

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  minimapRef,
  muted,
  musicMuted,
  onToggleMute,
  onToggleMusic,
  onTogglePause,
  onCycleWeather,
  onCycleDensity,
  onToggleCamera,
  onToggleHazards,
  onCycleCar,
  onTogglePassive,
  onToggleSiren,
  onToggleFog,
  onToggleInteriorNeon,
  onToggleDrivetrain,
  onTeleportToPack,
  onTouchInput,
}) => {
  const [copiedInvite, setCopiedInvite] = useState(false);
  const weatherMeta = WEATHER_PRESETS[hud.weather];
  const modeMeta = GAME_MODES[hud.settings.gameMode] ?? GAME_MODES.endless;
  const mapMeta = MAP_PRESETS[hud.settings.mapId] ?? MAP_PRESETS.shuto_c1;
  const isCruiseMode = hud.settings.gameMode === 'cruise';
  const isCopsRobbers =
    hud.settings.gameMode === 'cops_robbers' || hud.settings.gameMode === 'cops_robbers_pvp';
  const isCopsRobbersPvp = hud.settings.gameMode === 'cops_robbers_pvp';
  const isCrewMode = hud.settings.gameMode === 'crew_mode';
  const isTimedMode = modeMeta.durationSec > 0;

  const comboBars = Math.min(10, Math.max(1, Math.round(hud.combo)));
  const comboColor =
    hud.combo >= 7
      ? '#f43f5e'
      : hud.combo >= 4
        ? '#f97316'
        : hud.combo >= 2
          ? '#fde047'
          : '#38bdf8';

  return (
    <div className="absolute inset-0 z-20 pointer-events-none select-none flex flex-col justify-between p-2.5 sm:p-4">
      {/* TOP BAR: Leaderboard (Left) | Mode/Combo/Alerts (Center) | Controls & Telemetry (Right) */}
      <div className="flex items-start justify-between gap-2">
        {/* TOP-LEFT: Multiplayer Leaderboard (Hidden in minimal Cruise Mode) */}
        {!isCruiseMode ? (
          <div className="flex flex-col gap-1.5">
            <div
              className="pixel-panel px-2.5 py-2 w-[216px] sm:w-[258px] pointer-events-auto"
              data-testid="hud-leaderboard"
            >
              <div className="flex items-center justify-between gap-1.5 border-b border-[#25324d] pb-1 mb-1.5">
                <span className="font-pixel text-[7px] text-[#38bdf8] tracking-wider truncate">
                  {hud.roomCode} · {modeMeta.shortLabel}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {hud.wsConnected && (hud.pingMs ?? 0) > 0 && (
                    <span
                      className={`font-pixel text-[5.5px] ${
                        (hud.pingMs ?? 0) < 90
                          ? 'text-emerald-400'
                          : (hud.pingMs ?? 0) < 170
                            ? 'text-amber-300'
                            : 'text-rose-400'
                      }`}
                      title="Live Server Ping"
                    >
                      {hud.pingMs}MS
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(buildRoomInviteUrl(hud.roomCode, hud.publicOrigin)).catch(() => {});
                      setCopiedInvite(true);
                      window.setTimeout(() => setCopiedInvite(false), 1600);
                    }}
                    className="px-1.5 py-0.5 border border-[#2d4066] hover:border-emerald-400 bg-[#0b1528] font-pixel text-[5.5px] text-emerald-300 flex items-center gap-1"
                    title="Copy Invite Link"
                  >
                    {copiedInvite ? <Check className="w-2.5 h-2.5" /> : <Link2 className="w-2.5 h-2.5" />}
                    {copiedInvite ? 'COPIED' : 'INVITE'}
                  </button>
                </div>
              </div>

              <div className="space-y-0.5">
                {hud.leaderboard.slice(0, 5).map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between gap-1.5 px-1 py-0.5 text-[13px] font-retro leading-tight ${
                      entry.isSelf ? 'bg-[#172544] text-[#fde047]' : 'text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-1 min-w-0">
                      <span
                        className="font-pixel text-[6.5px] shrink-0"
                        style={{
                          color:
                            entry.role === 'cop'
                              ? '#38bdf8'
                              : entry.role === 'robber'
                                ? '#fb923c'
                                : entry.tagColor,
                        }}
                      >
                        {entry.role === 'cop'
                          ? '[COP]'
                          : entry.role === 'robber'
                            ? '[OUT]'
                            : entry.slotLabel}
                      </span>
                      <span className="truncate font-pixel text-[6.5px]">
                        {entry.name}
                        {entry.isHost ? '★' : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {entry.combo > 1.0 && (
                        <span className="font-pixel text-[6px] text-amber-300">
                          x{entry.combo.toFixed(1)}
                        </span>
                      )}
                      <span className="font-pixel text-[7px] tabular-nums">
                        {entry.score.toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* JOIN PACK CATCH-UP BUTTON (when separated >180m from friends) */}
            {onTeleportToPack && (hud.humanCount ?? 1) > 1 && (hud.packGapMeters ?? 0) > 180 && (
              <button
                type="button"
                onClick={onTeleportToPack}
                className="pixel-btn px-2.5 py-1.5 w-[216px] sm:w-[258px] border-cyan-400 bg-[#0b2438]/95 hover:bg-[#123654] font-pixel text-[6.5px] text-cyan-200 flex items-center justify-between gap-2 pointer-events-auto"
                data-testid="teleport-pack-btn"
              >
                <span className="flex items-center gap-1.5">
                  <Navigation className="w-3 h-3 text-[#fde047]" />
                  JOIN PACK [J]
                </span>
                <span className="font-retro text-[13px] text-[#fde047]">
                  {hud.packGapMeters}M GAP
                </span>
              </button>
            )}

            {/* CREW MODE SHARED SCORE CARD */}
            {isCrewMode && (
              <div
                className="pixel-panel px-2.5 py-1.5 w-[216px] sm:w-[258px] border-purple-400/70 bg-[#170e29]/92"
                data-testid="crew-mode-hud"
              >
                <div className="flex items-center justify-between">
                  <span className="font-pixel text-[7px] text-purple-300 flex items-center gap-1">
                    <Users className="w-3 h-3" />
                    CREW SCORE
                  </span>
                  <span className="font-pixel text-[8px] text-[#fde047]">
                    x{hud.crewState.crewCombo.toFixed(1)}
                  </span>
                </div>
                <div className="font-pixel text-[12px] text-white mt-0.5 tabular-nums">
                  {hud.crewState.crewScore.toLocaleString()} PTS
                </div>
                {hud.crewState.lastCrashBy && (
                  <div className="font-retro text-[12px] text-rose-300 leading-none mt-0.5">
                    LAST WIPE: {hud.crewState.lastCrashBy}
                  </div>
                )}
              </div>
            )}

            {/* COPS & ROBBERS PURSUIT STATUS CARD */}
            {isCopsRobbers && (
              <div
                className={`pixel-panel px-2.5 py-1.5 w-[216px] sm:w-[258px] ${
                  hud.role === 'cop'
                    ? 'border-[#38bdf8] bg-[#0b1c36]/92'
                    : 'border-[#f97316] bg-[#29130a]/92'
                }`}
                data-testid="cops-robbers-hud"
              >
                <div className="flex items-center justify-between">
                  <span className="font-pixel text-[7px] flex items-center gap-1 text-white">
                    {hud.role === 'cop' ? (
                      <Siren className="w-3 h-3 text-sky-400" />
                    ) : (
                      <Shield className="w-3 h-3 text-amber-400" />
                    )}
                    {hud.role === 'cop' ? 'KEISHICHO COP' : 'STREET OUTLAW'}
                  </span>
                  <span className="font-retro text-[13px] text-slate-200">
                    {hud.role === 'cop'
                      ? `BUSTS: ${hud.copsRobbers.busts}`
                      : `EVADED: ${hud.copsRobbers.evasions}`}
                  </span>
                </div>
                {isCopsRobbersPvp && hud.copsRobbers.copPlayerName && (
                  <div className="font-retro text-[12px] text-sky-200 leading-none mt-1">
                    PLAYER COP: <strong>{hud.copsRobbers.copPlayerName}</strong>
                  </div>
                )}
                {hud.copsRobbers.bustProgress > 1 && (
                  <div className="mt-1">
                    <div className="flex justify-between font-pixel text-[6px] mb-0.5">
                      <span className="text-rose-300">
                        {hud.copsRobbers.isBeingBusted ? 'BUST WARNING!' : 'LOCKING TARGET'}
                      </span>
                      <span className="text-white">
                        {Math.round(hud.copsRobbers.bustProgress)}%
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[#060912] border border-white/20">
                      <div
                        className="h-full bg-gradient-to-r from-sky-400 to-rose-500 transition-all duration-75"
                        style={{ width: `${Math.min(100, hud.copsRobbers.bustProgress)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="pixel-panel px-2.5 py-1.5 bg-[#0a0f1c]/75">
            <span className="font-pixel text-[7.5px] text-emerald-300">
              CRUISE MODE · {mapMeta.shortLabel}
            </span>
          </div>
        )}

        {/* TOP-CENTER: Timed Mode Clock + Dual-Color Yellow/Purple Combos + Proximity + Banners */}
        <div className="hidden md:flex flex-col items-center gap-1.5 pt-0.5">
          {/* Timed Countdown Clock + Active Map/Feature Pill */}
          <div className="flex items-center gap-2">
            {isTimedMode && (
              <div
                className={`pixel-panel px-3 py-1 font-pixel text-[11px] tabular-nums ${
                  hud.remainingSec <= 20 ? 'text-rose-400 border-rose-500' : 'text-[#fde047]'
                }`}
                data-testid="mode-timer"
              >
                {formatClock(hud.remainingSec)}
              </div>
            )}
            {hud.roadFeatureLabel && (
              <div className="pixel-panel px-2.5 py-1 font-pixel text-[7.5px] text-cyan-200 tracking-wider">
                {hud.roadFeatureLabel}
              </div>
            )}
          </div>

          {/* Starting-Line 3-2-1-GO Countdown Overlay */}
          {(hud.launchCountdownSec ?? 0) > 0 && (
            <div
              className="pixel-panel px-6 py-3 border-2 border-[#fde047] bg-[#0a0f1c]/95 text-center"
              data-testid="launch-countdown-banner"
            >
              <div className="font-pixel text-[22px] sm:text-[28px] text-[#fde047] tracking-widest animate-pulse">
                {Math.ceil(hud.launchCountdownSec ?? 0) > 0
                  ? Math.ceil(hud.launchCountdownSec ?? 0)
                  : 'GO!'}
              </div>
              <div className="font-retro text-[14px] text-cyan-200 leading-none mt-1">
                HOLD [W] TO REV ON THE STARTING LINE!
              </div>
            </div>
          )}

          {/* Cops & Robbers PvP 10s Headstart Countdown Banner */}
          {isCopsRobbersPvp && hud.copsRobbers.headstartRemainingSec > 0 && (
            <div
              className={`pixel-panel px-4 py-2 border-2 text-center ${
                hud.role === 'cop'
                  ? 'border-sky-400 bg-[#0b1d38]/95'
                  : 'border-amber-400 bg-[#2a170a]/95'
              }`}
              data-testid="pvp-headstart-banner"
            >
              <div className="font-pixel text-[9px] text-white tracking-wider">
                {hud.role === 'cop'
                  ? `COP LAUNCH HOLD — ${Math.ceil(hud.copsRobbers.headstartRemainingSec)}S`
                  : `ROBBER HEADSTART — ${Math.ceil(hud.copsRobbers.headstartRemainingSec)}S`}
              </div>
              <div className="font-retro text-[13px] text-cyan-200 leading-none mt-1">
                {hud.role === 'cop'
                  ? 'HOLDING AT START LINE · +11 MPH PURSUIT EDGE UNLOCKS ON LAUNCH!'
                  : 'FLOOR IT! PLAYER COP LAUNCHES WHEN THE TIMER HITS ZERO!'}
              </div>
            </div>
          )}

          {/* Anti-Cheese Shoulder Warning */}
          {hud.shoulderPenaltyActive && (
            <div className="pixel-panel px-3 py-1 border-rose-500 bg-rose-950/90 font-pixel text-[7.5px] text-rose-200 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
              SHOULDER CHEESE DETECTED — PROXIMITY DISABLED!
            </div>
          )}

          {/* Dual-Color No Hesi Combo Meters (Yellow Close-Call + Purple Speed + Cyan Proximity) */}
          {!isCruiseMode &&
            (hud.combo > 1.0 || hud.speedCombo > 1.05 || hud.proximityMult > 1.0) && (
              <div className="flex items-center gap-2">
                {/* Yellow Close Call Combo */}
                {hud.combo > 1.0 && (
                  <div className="flex flex-col items-center bg-[#090d19]/88 border-2 border-[#2b3c5e] px-3 py-1">
                    <div className="flex items-end gap-0.5 mb-0.5 h-3">
                      {Array.from({ length: 10 }).map((_, idx) => (
                        <span
                          key={idx}
                          className="w-1.5 transition-all duration-75"
                          style={{
                            height: `${35 + idx * 7}%`,
                            backgroundColor: idx < comboBars ? comboColor : '#1f2937',
                          }}
                        />
                      ))}
                    </div>
                    <div
                      className="font-pixel text-[12px] tracking-wider"
                      style={{ color: comboColor }}
                    >
                      COMBO x{hud.combo.toFixed(1)}
                    </div>
                    <div className="w-28 h-1 bg-[#111827] mt-0.5">
                      <div
                        className="h-full transition-all duration-75"
                        style={{
                          width: `${Math.round(hud.comboTimer * 100)}%`,
                          backgroundColor: comboColor,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Purple High-Speed Combo */}
                {hud.speedCombo > 1.05 && (
                  <div className="bg-[#1b0e2e]/90 border-2 border-purple-400 px-2.5 py-1 text-center">
                    <div className="font-pixel text-[6.5px] text-purple-300">SPEED CHAIN</div>
                    <div className="font-pixel text-[11px] text-[#e879f9]">
                      x{hud.speedCombo.toFixed(1)}
                    </div>
                  </div>
                )}

                {/* Automatic Proximity Multiplier */}
                {hud.proximityMult > 1.0 && (
                  <div className="bg-[#0b2236]/90 border-2 border-[#38bdf8] px-2.5 py-1 text-center">
                    <div className="font-pixel text-[6.5px] text-cyan-300">
                      PROX ({hud.proximityCount})
                    </div>
                    <div className="font-pixel text-[11px] text-white">
                      x{hud.proximityMult.toFixed(1)}
                    </div>
                  </div>
                )}
              </div>
            )}

          {/* Flow State Streak Badge */}
          {!isCruiseMode && hud.flowTier > 0 && (
            <div className="pixel-panel px-2.5 py-1 border-amber-400/80 bg-[#1a1306]/90 font-pixel text-[7.5px] text-[#fde047] flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-orange-400" />
              {FLOW_TIER_LABELS[hud.flowTier]} · {Math.floor(hud.cleanStreakSec)}S CLEAN
            </div>
          )}

          {/* Event Banner */}
          {hud.bannerVisible && hud.bannerTitle && (
            <div className="pixel-panel px-3.5 py-1.5 bg-[#090e1c]/92 border-[#38bdf8]/80 text-center">
              <div className="font-pixel text-[9px] text-[#fde047] tracking-wider">
                {hud.bannerTitle}
              </div>
              {hud.bannerSub && (
                <div className="font-retro text-[13px] text-cyan-200 leading-none mt-0.5">
                  {hud.bannerSub}
                </div>
              )}
            </div>
          )}
        </div>

        {/* TOP-RIGHT: Quick Action Bar + Score + Zone */}
        <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
          <div className="flex items-center gap-1 flex-wrap justify-end">
            <button
              type="button"
              onClick={onToggleCamera}
              className={`pixel-btn px-2 py-1.5 font-pixel text-[6.5px] flex items-center gap-1 ${
                hud.cameraMode === 'cockpit'
                  ? 'border-emerald-400 text-emerald-300 bg-[#0d281f]'
                  : 'text-slate-200'
              }`}
              title="Toggle First-Person Cockpit [C]"
            >
              <Eye className="w-3 h-3" />
              <span className="hidden sm:inline">
                {hud.cameraMode === 'cockpit' ? 'COCKPIT [C]' : 'CHASE [C]'}
              </span>
            </button>

            {hud.isHost && (
              <button
                type="button"
                onClick={onCycleWeather}
                className="pixel-btn px-2 py-1.5 font-pixel text-[6.5px] text-cyan-200 hidden sm:flex items-center gap-1"
                title="Cycle Weather [V] (Host Only)"
              >
                <CloudRain className="w-3 h-3" />
                {weatherMeta.shortLabel}
              </button>
            )}

            {hud.isHost && (
              <button
                type="button"
                onClick={onCycleDensity}
                className="pixel-btn px-2 py-1.5 font-pixel text-[6.5px] text-amber-200 hidden md:flex items-center gap-1"
                title="Cycle Traffic Density [T] (Host Only)"
              >
                {DENSITY_LABELS[hud.density]}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleMusic}
              className={`pixel-btn px-2 py-1.5 ${
                musicMuted ? 'text-slate-500' : 'text-purple-300'
              }`}
              title="Toggle Synthwave Music [N]"
              aria-label="Toggle Music"
            >
              <Music className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              className="pixel-btn px-2 py-1.5 text-slate-200"
              title="Mute All Audio [M]"
              aria-label="Toggle Mute"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={onTogglePause}
              className="pixel-btn px-2 py-1.5 text-slate-200"
              title="Pause / Room Settings [P]"
              aria-label="Pause"
            >
              <Pause className="w-3.5 h-3.5" />
            </button>
          </div>

          {!isCruiseMode && (
            <div className="flex items-center gap-2.5 bg-[#080d18]/85 border border-[#24324d] px-2.5 py-1">
              <span className="font-pixel text-[8px] text-white tabular-nums">
                SCORE {hud.score.toLocaleString()}
              </span>
              <span className="font-pixel text-[7px] text-[#fde047] tabular-nums hidden sm:inline">
                BEST {hud.bestScore.toLocaleString()}
              </span>
            </div>
          )}

          <div className="font-pixel text-[6.5px] text-slate-300 bg-[#080d18]/75 px-2 py-0.5 flex items-center gap-1.5">
            <span className={hud.roadIsNarrowing ? 'text-amber-300' : 'text-cyan-300'}>
              {hud.roadZoneLabel}
            </span>
            <span className="text-slate-500">·</span>
            <span>{hud.roadLaneCount}L</span>
          </div>
        </div>
      </div>

      {/* BOTTOM BAR: Minimap + Extra Options (Left) | Tachometer & NOS (Right) */}
      <div className="flex items-end justify-between gap-2">
        {/* BOTTOM-LEFT: Radar Minimap + Compact Extra Options Bar (leaves center exhaust/flames 100% clear!) */}
        <div className="flex items-end gap-2">
          {hud.cameraMode !== 'cockpit' && <MinimapCanvas dataRef={minimapRef} />}

          {/* Mobile Touch Controls */}
          <div className="flex sm:hidden items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onPointerDown={() => onTouchInput('left', true)}
              onPointerUp={() => onTouchInput('left', false)}
              onPointerLeave={() => onTouchInput('left', false)}
              className="pixel-btn w-12 h-12 font-pixel text-[12px] text-white"
            >
              ◀
            </button>
            <button
              type="button"
              onPointerDown={() => onTouchInput('right', true)}
              onPointerUp={() => onTouchInput('right', false)}
              onPointerLeave={() => onTouchInput('right', false)}
              className="pixel-btn w-12 h-12 font-pixel text-[12px] text-white"
            >
              ▶
            </button>
          </div>

          {/* Compact No Hesi Extra Options Bar tucked cleanly beside the radar */}
          <div className="hidden lg:flex items-center gap-1 pointer-events-auto bg-[#070b15]/84 border border-[#22304c] px-1.5 py-1">
            <button
              type="button"
              onClick={onToggleHazards}
              className={`px-1.5 py-1 font-pixel text-[6px] border ${
                hud.hazardsOn
                  ? 'border-amber-400 bg-amber-950/80 text-amber-300'
                  : 'border-[#24324d] text-slate-400 hover:text-white'
              }`}
            >
              [H] HAZ
            </button>

            {hud.settings.allowCarSwitch && (
              <button
                type="button"
                onClick={onCycleCar}
                className="px-1.5 py-1 font-pixel text-[6px] border border-[#24324d] text-cyan-200 hover:border-cyan-400 flex items-center gap-1"
              >
                <Car className="w-2.5 h-2.5" />
                [G] CAR
              </button>
            )}

            {hud.settings.passiveModeAllowed && (
              <button
                type="button"
                onClick={onTogglePassive}
                className={`px-1.5 py-1 font-pixel text-[6px] border flex items-center gap-1 ${
                  hud.passiveMode
                    ? 'border-emerald-400 bg-emerald-950/80 text-emerald-300'
                    : 'border-[#24324d] text-slate-400 hover:text-white'
                }`}
              >
                <Ghost className="w-2.5 h-2.5" />
                [B] GHOST
              </button>
            )}

            <button
              type="button"
              onClick={onToggleFog}
              className={`px-1.5 py-1 font-pixel text-[6px] border flex items-center gap-1 ${
                hud.fogLightsOn
                  ? 'border-amber-300/70 text-amber-200'
                  : 'border-[#24324d] text-slate-500'
              }`}
            >
              <Sun className="w-2.5 h-2.5" />
              [L] FOG
            </button>

            <button
              type="button"
              onClick={onToggleInteriorNeon}
              className={`px-1.5 py-1 font-pixel text-[6px] border flex items-center gap-1 ${
                hud.interiorNeonOn
                  ? 'border-cyan-400/70 text-cyan-200'
                  : 'border-[#24324d] text-slate-500'
              }`}
            >
              <Sparkles className="w-2.5 h-2.5" />
              [I] LED
            </button>

            <button
              type="button"
              onClick={onToggleDrivetrain}
              className="px-1.5 py-1 font-pixel text-[6px] border border-purple-500/60 text-purple-200"
            >
              [X] {hud.drivetrain}
            </button>

            {hud.role === 'cop' && (
              <button
                type="button"
                onClick={onToggleSiren}
                className={`px-1.5 py-1 font-pixel text-[6px] border flex items-center gap-1 ${
                  hud.sirenOn
                    ? 'border-rose-400 bg-sky-950 text-sky-200 animate-pulse'
                    : 'border-[#24324d] text-slate-300'
                }`}
              >
                <Siren className="w-2.5 h-2.5 text-rose-400" />
                [K] SIREN
              </button>
            )}
          </div>
        </div>

        {/* BOTTOM-RIGHT: NOS Gauge + Retro Tachometer */}
        <div className="flex items-end gap-2.5">
          {/* Mobile Boost / Brake */}
          <div className="flex sm:hidden flex-col gap-1.5 pointer-events-auto">
            <button
              type="button"
              onPointerDown={() => onTouchInput('boost', true)}
              onPointerUp={() => onTouchInput('boost', false)}
              onPointerLeave={() => onTouchInput('boost', false)}
              className="pixel-btn px-3 py-2 font-pixel text-[7.5px] text-cyan-200"
            >
              NOS
            </button>
            <button
              type="button"
              onPointerDown={() => onTouchInput('handbrake', true)}
              onPointerUp={() => onTouchInput('handbrake', false)}
              onPointerLeave={() => onTouchInput('handbrake', false)}
              className="pixel-btn px-3 py-2 font-pixel text-[7.5px] text-amber-300"
            >
              E-BRK
            </button>
            <button
              type="button"
              onPointerDown={() => onTouchInput('brake', true)}
              onPointerUp={() => onTouchInput('brake', false)}
              onPointerLeave={() => onTouchInput('brake', false)}
              className="pixel-btn px-3 py-2 font-pixel text-[7.5px] text-rose-300"
            >
              BRK
            </button>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            {/* Passive Ghost / Handbrake Grip Loss / Tire Slip / Highbeam / Drafting mini-indicators */}
            <div className="flex items-center gap-1 flex-wrap justify-end">
              {hud.rearGripLoss > 0.48 ? (
                <span
                  className="px-1.5 py-0.5 bg-rose-950/95 border border-rose-400 font-pixel text-[6px] text-rose-200 animate-pulse"
                  data-testid="grip-lost-badge"
                >
                  GRIP LOST! {Math.round((1 - hud.rearGripLoss) * 100)}%
                </span>
              ) : hud.isHandbraking ? (
                <span
                  className="px-1.5 py-0.5 bg-amber-950/90 border border-amber-400 font-pixel text-[6px] text-amber-200"
                  data-testid="handbrake-badge"
                >
                  E-BRAKE DRIFT
                </span>
              ) : hud.tireSlip > 0.25 ? (
                <span className="px-1.5 py-0.5 bg-rose-950/90 border border-rose-400 font-pixel text-[6px] text-rose-200">
                  TIRE SLIP
                </span>
              ) : null}
              {hud.isOncomingLane && (
                <span
                  className="px-1.5 py-0.5 bg-rose-950/95 border border-rose-400 font-pixel text-[6.5px] text-rose-200"
                  data-testid="oncoming-badge"
                >
                  ONCOMING 2.2X!
                </span>
              )}
              {hud.isOnMedian && (
                <span className="px-1.5 py-0.5 bg-amber-950/95 border border-amber-400 font-pixel text-[6px] text-amber-200">
                  DIVIDER STRIP
                </span>
              )}
              {hud.passiveMode && (
                <span className="px-1.5 py-0.5 bg-emerald-950/90 border border-emerald-400 font-pixel text-[6px] text-emerald-300">
                  PASSIVE GHOST
                </span>
              )}
              {hud.isDrafting && (
                <span className="px-1.5 py-0.5 bg-sky-950/90 border border-sky-400 font-pixel text-[6px] text-sky-200">
                  SLIPSTREAM
                </span>
              )}
              {hud.highBeamsOn && (
                <span className="px-1.5 py-0.5 bg-blue-950/90 border border-blue-300 font-pixel text-[6px] text-white">
                  HI-BEAM
                </span>
              )}
            </div>

            <div className="pointer-events-auto">
              <PixelTachometer
                speedKmh={hud.speedKmh}
                rpm={hud.rpm}
                gear={hud.gear}
                nos={hud.nos}
                maxNos={hud.maxNos}
                flowTier={hud.flowTier}
                isBoosting={hud.isBoosting}
                hazardsOn={hud.hazardsOn}
                onToggleHazards={onToggleHazards}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
