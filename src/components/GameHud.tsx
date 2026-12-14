import React, { useState } from 'react';
import {
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudFog,
  CloudRain,
  Crown,
  Eye,
  Flame,
  Ghost,
  Heart,
  Link2,
  Pause,
  Radio,
  Shield,
  Siren,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  FLOW_TIER_LABELS,
  GAME_MODES,
  HudSnapshot,
  MAP_PRESETS,
  TrafficDensity,
  buildRoomInviteUrl,
  kmhToMph,
} from '../game/types';
import { WEATHER_PRESETS } from '../game/weatherPresets';
import { MinimapCanvas, MinimapDataRef } from './MinimapCanvas';
import { MobileControls, MobileTouchKey } from './MobileControls';
import { PixelTachometer } from './PixelTachometer';

interface GameHudProps {
  hud: HudSnapshot;
  minimapRef: React.RefObject<MinimapDataRef>;
  muted: boolean;
  minimalHud?: boolean;
  isMobile?: boolean;
  isPortrait?: boolean;
  isCompactLandscape?: boolean;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onCycleWeather: () => void;
  onCycleDensity: () => void;
  onToggleCamera: () => void;
  onToggleHazards?: () => void;
  onCycleCar: () => void;
  onTogglePassive: () => void;
  onToggleSiren: () => void;
  onToggleFog?: () => void;
  onToggleInteriorNeon?: () => void;
  onToggleDrivetrain: () => void;
  onTriggerEmp?: () => void;
  onTriggerPitRam?: () => void;
  onTriggerJammer?: () => void;
  onTriggerSmoke?: () => void;
  onCycleSpectator?: (dir: -1 | 1) => void;
  onTouchInput: (key: MobileTouchKey, pressed: boolean) => void;
  onSteerAxis?: (axis: number) => void;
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

export const GameHud: React.FC<GameHudProps> = React.memo(({
  hud,
  minimapRef,
  muted,
  minimalHud = false,
  isMobile = false,
  isPortrait = false,
  isCompactLandscape = false,
  onToggleMute,
  onTogglePause,
  onCycleWeather,
  onCycleDensity,
  onToggleCamera,
  onCycleCar,
  onTogglePassive,
  onToggleSiren,
  onToggleDrivetrain,
  onTriggerEmp,
  onTriggerPitRam,
  onTriggerJammer,
  onTriggerSmoke,
  onCycleSpectator,
  onTouchInput,
  onSteerAxis,
}) => {
  const [copiedInvite, setCopiedInvite] = useState(false);
  const isCockpit = hud.cameraMode === 'cockpit';
  const speedMph = kmhToMph(hud.speedKmh);
  const weatherMeta = WEATHER_PRESETS[hud.weather];
  const modeMeta = GAME_MODES[hud.settings.gameMode] ?? GAME_MODES.endless;
  const activeMapId = hud.activeMapId ?? hud.settings.mapId;
  const mapMeta = MAP_PRESETS[activeMapId] ?? MAP_PRESETS.shuto_c1;
  const isCruiseMode = hud.settings.gameMode === 'cruise';
  const isCopsRobbers =
    hud.settings.gameMode === 'cops_robbers' || hud.settings.gameMode === 'cops_robbers_pvp';
  const isCopsRobbersPvp = hud.settings.gameMode === 'cops_robbers_pvp';
  const isAiCopsRobbers = hud.settings.gameMode === 'cops_robbers';
  const isCrewMode = hud.settings.gameMode === 'crew_mode';
  const isCrownTag = hud.settings.gameMode === 'crown_tag';
  const isTimedMode = modeMeta.durationSec > 0;
  const isMpMatch = Boolean(hud.isMultiplayerMatch);

  const comboColor =
    hud.combo >= 7
      ? '#f43f5e'
      : hud.combo >= 4
        ? '#f97316'
        : hud.combo >= 2
          ? '#fde047'
          : '#38bdf8';
  const showTelemetryStrip =
    !minimalHud &&
    (hud.launchCountdownSec ?? 0) <= 0 &&
    (isTimedMode ||
      (!isCruiseMode &&
        (hud.combo > 1.0 ||
          hud.speedCombo > 1.05 ||
          hud.proximityMult > 1.0 ||
          hud.flowTier > 0)));

  const empCd = Math.ceil(hud.empCooldown ?? 0);
  const pitCd = Math.ceil(hud.pitRamCooldown ?? 0);
  const jammerCd = Math.ceil(hud.jammerCooldown ?? 0);
  const smokeCd = Math.ceil(hud.smokeCooldown ?? 0);
  const heatLevel = Math.max(1, Math.min(5, hud.copsRobbers.heatLevel ?? 1));
  const smokeBlindIntensity = Math.max(0, Math.min(1, (hud.smokeBlindTimer ?? 0) / 3.4));

  return (
    <div className="absolute inset-0 z-20 pointer-events-none select-none flex flex-col justify-between p-2.5 sm:p-4">
      {/* Smoke-Screen Blind Haze Overlay when a chasing Cop drives through a Robber's smoke cloud */}
      {smokeBlindIntensity > 0.03 && (
        <div
          className="fixed inset-0 z-10 pointer-events-none transition-opacity duration-100"
          data-testid="smoke-blind-overlay"
          style={{
            opacity: 0.58 + smokeBlindIntensity * 0.38,
            backdropFilter: `blur(${(2 + smokeBlindIntensity * 6).toFixed(1)}px)`,
            background:
              'radial-gradient(circle at 50% 50%, rgba(203,213,225,0.72) 0%, rgba(100,116,139,0.88) 55%, rgba(30,41,59,0.96) 100%)',
          }}
        />
      )}
      {/* Global Pause Overlay Banner (visible to all multiplayer players when Host freezes the world) */}
      {hud.globalPaused && (
        <div
          className="fixed top-20 left-1/2 -translate-x-1/2 z-30 pixel-panel px-5 py-2.5 border-2 border-rose-500 bg-[#240a14]/94 text-center"
          data-testid="global-paused-banner"
        >
          <div className="font-pixel text-[10px] text-rose-300 tracking-widest">
            GAME FROZEN BY {hud.globalPausedBy || 'PARTY LEADER'}
          </div>
          <div className="font-retro text-[13.5px] text-slate-200 leading-none mt-1">
            WAITING FOR HOST TO UNFREEZE OR RETURN TO LOBBY...
          </div>
        </div>
      )}

      {/* TOP BAR: Leaderboard/Mobile Speed (Left) | Mode/Combo/Alerts (Center - clear in Cockpit!) | Controls & Telemetry (Right) */}
      <div className="flex items-start justify-between gap-2">
        {/* TOP-LEFT: Compact Mobile Card OR Desktop Leaderboard + Mode Status Cards */}
        {isMobile ? (
          <div className="flex flex-col gap-1.5 pointer-events-auto" data-testid="mobile-top-left-hud">
            {/* Compact Mobile Speed/Gear + Score Strip (never crowds rearview mirror!) */}
            <div className="pixel-panel px-2.5 py-1.5 bg-[#08101e]/88 border-[#2d4066] flex items-center gap-2.5">
              {!isCockpit && (
                <div className="flex items-baseline gap-1 pr-2 border-r border-white/15">
                  <span
                    className="font-pixel text-[15px] text-white tabular-nums leading-none"
                    data-testid="mobile-speed-readout"
                  >
                    {speedMph}
                  </span>
                  <span className="font-pixel text-[6.5px] text-cyan-300">MPH</span>
                  <span className="ml-1 px-1 py-0.5 bg-[#12203a] border border-cyan-400/50 font-pixel text-[7px] text-[#fde047]">
                    G{hud.gear}
                  </span>
                </div>
              )}
              <div className="flex flex-col">
                {!isCruiseMode ? (
                  <>
                    <span className="font-pixel text-[9px] text-white tabular-nums leading-tight">
                      {hud.score.toLocaleString()}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {hud.combo > 1.0 && (
                        <span className="font-pixel text-[6.5px]" style={{ color: comboColor }}>
                          x{hud.combo.toFixed(1)}
                        </span>
                      )}
                      {isTimedMode && (
                        <span
                          className={`font-pixel text-[6.5px] tabular-nums ${
                            hud.remainingSec <= 20 ? 'text-rose-400' : 'text-[#fde047]'
                          }`}
                          data-testid="mode-timer"
                        >
                          {formatClock(hud.remainingSec)}
                        </span>
                      )}
                      {!isTimedMode && hud.combo <= 1.0 && (
                        <span className="font-pixel text-[6px] text-cyan-300">
                          {modeMeta.shortLabel}
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <span className="font-pixel text-[7px] text-emerald-300">CRUISE</span>
                )}
              </div>
            </div>

            {isCopsRobbers && (
              <div
                className={`pixel-panel px-2 py-1 border ${
                  hud.role === 'cop'
                    ? 'border-[#38bdf8] bg-[#0b1c36]/92'
                    : hud.copsRobbers.isBeingBusted
                      ? 'border-rose-500 bg-[#2d0c14]/94'
                      : 'border-[#f97316] bg-[#29130a]/92'
                }`}
                data-testid="cops-robbers-hud"
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-pixel text-[6.5px] text-white">
                    {hud.role === 'cop' ? 'COP' : `HP ${Math.round(hud.copsRobbers.robberHp)}%`}
                  </span>
                  {isAiCopsRobbers && (
                    <span className="font-pixel text-[7px] text-[#fde047]">
                      {'★'.repeat(heatLevel)}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : !isCruiseMode && !minimalHud ? (
          <div className="flex flex-col gap-1.5">
            <div
              className="pixel-panel px-2.5 py-2 w-[212px] sm:w-[252px] pointer-events-auto"
              data-testid="hud-leaderboard"
            >
              <div className="flex items-center justify-between gap-1.5 border-b border-[#25324d] pb-1 mb-1.5">
                <span className="font-pixel text-[7px] text-[#38bdf8] tracking-wider truncate">
                  {hud.roomCode ? `${hud.roomCode} · ` : ''}
                  {modeMeta.shortLabel}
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
                  {hud.roomCode && !isMpMatch && (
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
                  )}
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
                        {entry.bustedOut
                          ? '[OUT]'
                          : entry.role === 'cop'
                            ? '[COP]'
                            : entry.role === 'robber'
                              ? '[ROB]'
                              : entry.slotLabel}
                      </span>
                      <span className="truncate font-pixel text-[6.5px]">
                        {entry.name}
                        {entry.isHost ? '★' : ''}
                      </span>
                      {!entry.isSelf && typeof entry.distanceDeltaMeters === 'number' && (
                        <span
                          className={`font-retro text-[12px] shrink-0 ${
                            entry.distanceDeltaMeters >= 0 ? 'text-cyan-300' : 'text-slate-400'
                          }`}
                          data-testid={`leaderboard-dist-${entry.id}`}
                        >
                          {entry.distanceDeltaMeters >= 0
                            ? `+${entry.distanceDeltaMeters}m`
                            : `${entry.distanceDeltaMeters}m`}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {hud.settings.gameMode === 'crown_tag' ? (
                        <span className="font-pixel text-[7px] text-[#fde047] tabular-nums">
                          {Math.round(entry.crownHoldSec ?? 0)}S
                        </span>
                      ) : isCopsRobbers ? (
                        <span className="font-pixel text-[6.5px] text-cyan-200 tabular-nums">
                          {entry.bustedOut
                            ? 'BUSTED'
                            : entry.role === 'cop'
                              ? `BUST x${entry.busts ?? 0}`
                              : `EVD x${entry.evasions ?? 0}`}
                        </span>
                      ) : (
                        <>
                          {entry.combo > 1.0 && (
                            <span className="font-pixel text-[6px] text-amber-300">
                              x{entry.combo.toFixed(1)}
                            </span>
                          )}
                          <span className="font-pixel text-[7px] tabular-nums">
                            {entry.score.toLocaleString()}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* CREW MODE SHARED SCORE CARD */}
            {isCrewMode && (
              <div
                className="pixel-panel px-2.5 py-1.5 w-[212px] sm:w-[252px] border-purple-400/70 bg-[#170e29]/92"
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

            {/* CROWN TAG MODE HOLDER CARD */}
            {isCrownTag &&
              hud.crownTag &&
              (() => {
                const selfHasCrown = hud.leaderboard.some(
                  (e) => e.isSelf && e.id === hud.crownTag?.holderId
                );
                return (
                  <div
                    className={`pixel-panel px-2.5 py-1.5 w-[212px] sm:w-[252px] ${
                      selfHasCrown
                        ? 'border-[#fde047] bg-[#2e2309]/92'
                        : 'border-amber-500/70 bg-[#1a1409]/90'
                    }`}
                    data-testid="crown-tag-hud"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-pixel text-[7px] text-[#fde047] flex items-center gap-1">
                        <Crown className="w-3 h-3 text-[#fde047]" />
                        {selfHasCrown ? 'YOU HOLD CROWN!' : 'GOLDEN CROWN'}
                      </span>
                      {(hud.crownTag.tagCooldownSec ?? 0) > 0.1 && (
                        <span className="font-pixel text-[5.5px] text-cyan-300">
                          SAFE {hud.crownTag.tagCooldownSec.toFixed(1)}S
                        </span>
                      )}
                    </div>
                    <div className="font-pixel text-[8px] text-white mt-0.5 truncate">
                      {hud.crownTag.holderName || 'CONTESTED'}
                    </div>
                    <div className="font-retro text-[12px] text-amber-200/90 leading-none mt-0.5">
                      {selfHasCrown
                        ? 'OUTRUN HUNTERS — FASTER = MORE PTS!'
                        : 'PULL SIDE-BY-SIDE TO STEAL CROWN!'}
                    </div>
                  </div>
                );
              })()}

            {/* COPS & ROBBERS PURSUIT STATUS, WANTED HEAT STARS & ROBBER HP */}
            {isCopsRobbers && (
              <div
                className={`pixel-panel px-2.5 py-2 w-[212px] sm:w-[252px] ${
                  hud.role === 'cop'
                    ? 'border-[#38bdf8] bg-[#0b1c36]/92'
                    : hud.copsRobbers.isBeingBusted
                      ? 'border-rose-500 bg-[#2d0c14]/94'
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

                {/* Escalating Wanted Heat Stars (AI Cops & Robbers) */}
                {isAiCopsRobbers && (
                  <div className="mt-1 pt-1 border-t border-white/10 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-pixel text-[6px] text-amber-300 tracking-wider flex items-center gap-1">
                        {hud.settings.aiCopHeatMode === 'static'
                          ? 'STATIC PATROL'
                          : hud.copsRobbers.heatCooling
                            ? 'COOLING HEAT'
                            : 'WANTED HEAT'}
                      </span>
                      <div className="flex items-center gap-1" data-testid="wanted-heat-stars">
                        {Array.from({ length: 5 }).map((_, idx) => (
                          <span
                            key={idx}
                            className={`font-pixel text-[8px] ${
                              idx < heatLevel
                                ? heatLevel >= 4
                                  ? 'text-rose-400 animate-pulse'
                                  : 'text-[#fde047]'
                                : 'text-slate-600'
                            }`}
                          >
                            ★
                          </span>
                        ))}
                      </div>
                    </div>
                    {hud.settings.aiCopHeatMode !== 'static' && (
                      <div className="w-full h-1 bg-[#060912] border border-white/15">
                        <div
                          className={`h-full transition-all duration-150 ${
                            hud.copsRobbers.heatCooling
                              ? 'bg-cyan-400'
                              : heatLevel >= 4
                                ? 'bg-rose-500'
                                : 'bg-amber-400'
                          }`}
                          style={{
                            width: `${Math.max(4, Math.min(100, Math.round((hud.copsRobbers.heatProgress ?? 0) * 100)))}%`,
                          }}
                        />
                      </div>
                    )}
                  </div>
                )}

                {hud.copsRobbers.heliActive && (
                  <div
                    className={`mt-1 px-1.5 py-0.5 border font-pixel text-[5.5px] flex items-center justify-between ${
                      hud.copsRobbers.heliLockedOn
                        ? 'bg-rose-950/95 border-rose-400 text-rose-100 animate-pulse'
                        : 'bg-sky-950/85 border-sky-400/80 text-sky-200'
                    }`}
                    data-testid="heli-spotlight-badge"
                  >
                    <span>{hud.copsRobbers.heliLockedOn ? 'SPOTLIGHT LOCKED!' : 'CHOPPER TRACKING'}</span>
                    <span>{hud.copsRobbers.heliLockedOn ? 'DRAINING HP!' : 'BOOST TO SHAKE'}</span>
                  </div>
                )}

                {isCopsRobbersPvp && hud.copsRobbers.copPlayerName && (
                  <div className="font-retro text-[12px] text-sky-200 leading-none mt-1">
                    PLAYER COP: <strong>{hud.copsRobbers.copPlayerName}</strong>
                  </div>
                )}

                {hud.role !== 'cop' ? (
                  <div className="mt-1.5">
                    {(() => {
                      const hp = Math.max(0, Math.min(100, Math.round(hud.copsRobbers.robberHp ?? 100)));
                      const dist = hud.copsRobbers.closestCopDist ?? 999;
                      const barColor =
                        hp > 60 ? 'bg-emerald-400' : hp > 30 ? 'bg-amber-400' : 'bg-rose-500';
                      const statusLabel = hud.copsRobbers.isSpectating
                        ? 'SPECTATING'
                        : dist < 9
                          ? `BOXED IN! ${dist}M`
                          : dist < 48
                            ? `PURSUED · ${dist}M`
                            : dist < 240
                              ? `COP ${dist}M`
                              : 'CLEAR';
                      return (
                        <>
                          <div className="flex justify-between font-pixel text-[6px] mb-0.5">
                            <span className={dist < 9 ? 'text-rose-300 animate-pulse' : 'text-amber-200'}>
                              ESCAPE HP · {statusLabel}
                            </span>
                            <span className="text-white tabular-nums">{hp}%</span>
                          </div>
                          <div
                            className="w-full h-2.5 bg-[#060912] border border-white/25"
                            data-testid="robber-hp-bar"
                          >
                            <div
                              className={`h-full ${barColor} transition-all duration-75`}
                              style={{ width: `${hp}%` }}
                            />
                          </div>
                        </>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="mt-1.5">
                    <div className="flex justify-between font-pixel text-[6px] mb-0.5">
                      <span className="text-sky-200">
                        {hud.copsRobbers.targetName
                          ? `LOCK: ${hud.copsRobbers.targetName}`
                          : 'PURSUIT READY'}
                      </span>
                      <span className="text-white tabular-nums">
                        {hud.copsRobbers.closestCopDist < 240
                          ? `${hud.copsRobbers.closestCopDist}M`
                          : 'SCANNING'}
                      </span>
                    </div>
                    {hud.copsRobbers.bustProgress > 1 && (
                      <div className="w-full h-2 bg-[#060912] border border-white/20">
                        <div
                          className="h-full bg-gradient-to-r from-sky-400 to-rose-500 transition-all duration-75"
                          style={{ width: `${Math.min(100, hud.copsRobbers.bustProgress)}%` }}
                        />
                      </div>
                    )}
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

        {/* TOP-CENTER: Timed Mode Clock + Combos + Alerts + Spectator Bar */}
        <div className="hidden md:flex flex-col items-center gap-1.5 pt-0.5">
          {/* Spectator Switcher Bar when busted out in Multiplayer */}
          {hud.copsRobbers.isSpectating && (
            <div
              className="pixel-panel px-3 py-1.5 border-2 border-cyan-400 bg-[#081529]/94 flex items-center gap-2.5 pointer-events-auto"
              data-testid="spectator-control-bar"
            >
              <button
                type="button"
                onClick={() => onCycleSpectator?.(-1)}
                className="px-1.5 py-0.5 border border-cyan-400/70 bg-[#0f2544] font-pixel text-[6.5px] text-cyan-200 flex items-center gap-0.5"
              >
                <ChevronLeft className="w-3 h-3" />
                [A]
              </button>
              <div className="text-center">
                <div className="font-pixel text-[6px] text-amber-300 tracking-widest">
                  BUSTED · SPECTATOR CAM
                </div>
                <div className="font-pixel text-[8.5px] text-white">
                  {hud.copsRobbers.spectateTargetName || 'FOLLOWING SURVIVOR'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onCycleSpectator?.(1)}
                className="px-1.5 py-0.5 border border-cyan-400/70 bg-[#0f2544] font-pixel text-[6.5px] text-cyan-200 flex items-center gap-0.5"
              >
                [D]
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          )}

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

          {/* Cops & Robbers Headstart Countdown Banner (AI Patrol 8s + PvP 10s) */}
          {isCopsRobbers && hud.copsRobbers.headstartRemainingSec > 0 && (
            <div
              className={`pixel-panel px-4 py-1.5 border-2 text-center ${
                hud.role === 'cop'
                  ? 'border-sky-400 bg-[#0b1d38]/95'
                  : 'border-amber-400 bg-[#2a170a]/95'
              }`}
              data-testid="pvp-headstart-banner"
            >
              <div className="font-pixel text-[8.5px] text-white tracking-wider">
                {hud.role === 'cop'
                  ? `COP LAUNCH HOLD — ${Math.ceil(hud.copsRobbers.headstartRemainingSec)}S`
                  : `ROBBER HEADSTART — ${Math.ceil(hud.copsRobbers.headstartRemainingSec)}S`}
              </div>
              <div className="font-retro text-[12px] text-cyan-200 leading-none mt-0.5">
                {hud.role === 'cop'
                  ? 'EMP [E] & PIT RAM [R] READY ON LAUNCH!'
                  : isAiCopsRobbers
                    ? 'FLOOR IT! KEISHICHO UNITS LAUNCH IN FORMATION SOON!'
                    : hud.settings.pvpCaughtMode === 'spectate'
                      ? 'FLOOR IT! CAUGHT ROBBERS ENTER SPECTATOR CAM!'
                      : 'FLOOR IT! CAUGHT ROBBERS SWITCH TO COP!'}
              </div>
            </div>
          )}

          {/* Single Unified Top-Center Telemetry Strip — ONLY in 3rd-Person Chase so 1st-Person Rearview Mirror is 100% unobstructed! */}
          {showTelemetryStrip && !isCockpit && !isMobile && (
            <div
              className="relative overflow-hidden bg-[#060a14]/75 border-b border-white/15 px-3.5 py-1.5 flex items-center gap-3 whitespace-nowrap"
              data-testid="hud-top-center-strip"
            >
              {isTimedMode && (
                <span
                  className={`font-pixel text-[10px] tabular-nums ${
                    hud.remainingSec <= 20 ? 'text-rose-400' : 'text-[#fde047]'
                  }`}
                  data-testid="mode-timer"
                >
                  {formatClock(hud.remainingSec)}
                </span>
              )}

              {!isCruiseMode && hud.combo > 1.0 && (
                <span
                  className="font-pixel text-[11px] tracking-wider tabular-nums"
                  style={{ color: comboColor }}
                >
                  COMBO x{hud.combo.toFixed(1)}
                </span>
              )}

              {!isCruiseMode && hud.speedCombo > 1.05 && (
                <>
                  {(isTimedMode || hud.combo > 1.0) && (
                    <span className="text-slate-500 font-pixel text-[8px]" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <span className="font-pixel text-[8px] text-[#e879f9] tabular-nums">
                    SPEED x{hud.speedCombo.toFixed(1)}
                  </span>
                </>
              )}

              {!isCruiseMode && hud.proximityMult > 1.0 && (
                <>
                  {(isTimedMode || hud.combo > 1.0 || hud.speedCombo > 1.05) && (
                    <span className="text-slate-500 font-pixel text-[8px]" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <span className="font-pixel text-[8px] text-cyan-300 tabular-nums">
                    PROX x{hud.proximityMult.toFixed(1)}
                  </span>
                </>
              )}

              {!isCruiseMode && hud.flowTier > 0 && (
                <>
                  {(isTimedMode ||
                    hud.combo > 1.0 ||
                    hud.speedCombo > 1.05 ||
                    hud.proximityMult > 1.0) && (
                    <span className="text-slate-500 font-pixel text-[8px]" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <span className="font-pixel text-[7.5px] text-amber-300 tabular-nums">
                    {FLOW_TIER_LABELS[hud.flowTier]} {Math.floor(hud.cleanStreakSec)}S
                  </span>
                </>
              )}

              {!isCruiseMode && hud.combo > 1.0 && (
                <div className="absolute left-0 right-0 bottom-0 h-[2px] bg-white/10">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${Math.round(hud.comboTimer * 100)}%`,
                      backgroundColor: comboColor,
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Event Callout Line — ONLY in 3rd-Person Chase (moved to top-right in Cockpit so Rearview Mirror stays 100% clear; hidden in Minimal HUD!) */}
          {!minimalHud &&
            (hud.launchCountdownSec ?? 0) <= 0 &&
            !isCockpit &&
            !isMobile &&
            hud.bannerVisible &&
            hud.bannerTitle && (
              <div className="flex items-center gap-2 max-w-[440px] [text-shadow:0_2px_0_#05070d,0_0_8px_rgba(5,7,13,0.95)]">
                <span className="font-pixel text-[8px] text-[#fde047] tracking-wider truncate">
                  {hud.bannerTitle}
                </span>
                {hud.bannerSub && (
                  <>
                    <span className="font-pixel text-[7px] text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-pixel text-[7px] text-cyan-200 tracking-wide truncate">
                      {hud.bannerSub}
                    </span>
                  </>
                )}
              </div>
            )}
        </div>

        {/* TOP-RIGHT: Quick Action Bar (In Multiplayer, ONLY the Pause button!) + Score + Zone */}
        <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
          <div className="flex items-center gap-1.5 flex-wrap justify-end" data-testid="hud-top-right-controls">
            {!isMpMatch && !minimalHud && (
              <>
                <button
                  type="button"
                  onClick={onToggleCamera}
                  className={`pixel-btn ${
                    isMobile ? 'h-[44px] px-3 text-[8px]' : 'px-2 py-1.5 text-[6.5px]'
                  } font-pixel flex items-center gap-1 ${
                    isCockpit
                      ? 'border-emerald-400 text-emerald-300 bg-[#0d281f]'
                      : 'text-slate-200'
                  }`}
                  title="Toggle First-Person Cockpit [C]"
                  aria-label={isCockpit ? 'Switch to Chase Camera' : 'Switch to First-Person Cockpit'}
                  data-testid="hud-camera-btn"
                >
                  <Eye className={isMobile ? 'w-4 h-4' : 'w-3 h-3'} />
                  {isMobile ? (
                    <span>{isCockpit ? '1ST' : 'CAM'}</span>
                  ) : (
                    <span className="hidden lg:inline">
                      {isCockpit ? '1ST [C]' : 'CHASE [C]'}
                    </span>
                  )}
                </button>

                {hud.isHost && !isMobile && (
                  <button
                    type="button"
                    onClick={onCycleWeather}
                    className="pixel-btn px-2 py-1.5 font-pixel text-[6.5px] text-cyan-200 hidden md:flex items-center gap-1"
                    title="Cycle Weather [V]"
                  >
                    <CloudRain className="w-3 h-3" />
                    {weatherMeta.shortLabel}
                  </button>
                )}

                {hud.isHost && !isMobile && !isCockpit && (
                  <button
                    type="button"
                    onClick={onCycleDensity}
                    className="pixel-btn px-2 py-1.5 font-pixel text-[6.5px] text-amber-200 hidden xl:flex items-center gap-1"
                    title="Cycle Traffic Density [T]"
                  >
                    {DENSITY_LABELS[hud.density]}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`pixel-btn ${
                    isMobile ? 'w-[44px] h-[44px] flex items-center justify-center' : 'px-2 py-1.5'
                  } text-slate-200`}
                  title="Mute All Audio [M]"
                  aria-label="Toggle Mute"
                >
                  {muted ? (
                    <VolumeX className={`${isMobile ? 'w-4 h-4' : 'w-3.5 h-3.5'} text-rose-400`} />
                  ) : (
                    <Volume2 className={isMobile ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onTogglePause}
              className={`pixel-btn ${
                isMobile ? 'h-[44px] min-w-[44px] px-3 justify-center' : 'px-2.5 py-1.5'
              } text-slate-200 flex items-center gap-1`}
              title="Pause / Menu [P]"
              aria-label="Pause"
              data-testid="hud-pause-btn"
            >
              <Pause className={isMobile ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
              {isMpMatch && !isMobile && <span className="font-pixel text-[6.5px]">MENU [P]</span>}
            </button>
          </div>

          <div className="flex flex-col items-end gap-0.5 [text-shadow:0_2px_0_#05070d,0_0_6px_rgba(5,7,13,0.9)]">
            {/* Hearts Modifier Strip (Normal Runs Only!) */}
            {hud.heartsActive && (hud.maxHearts ?? 0) > 0 && (
              <div
                className="flex items-center gap-1 bg-[#140911]/85 border border-rose-500/70 px-2 py-0.5 mb-0.5"
                data-testid="hearts-hud"
                aria-label={`Hearts remaining: ${hud.heartsRemaining ?? 0} of ${hud.maxHearts ?? 3}`}
              >
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: Math.min(10, hud.maxHearts ?? 3) }).map((_, i) => {
                    const filled = i < (hud.heartsRemaining ?? 0);
                    return (
                      <Heart
                        key={i}
                        className={`w-3 h-3 ${
                          filled
                            ? (hud.heartsRemaining ?? 0) <= 1
                              ? 'text-rose-400 fill-rose-500 animate-pulse'
                              : 'text-rose-400 fill-rose-500'
                            : 'text-slate-600'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="font-pixel text-[6px] text-rose-200 tabular-nums ml-0.5">
                  {hud.heartsRemaining ?? 0}/{hud.maxHearts ?? 3}
                </span>
              </div>
            )}

            {!minimalHud && !isCruiseMode && !isMobile && (
              <div className="flex items-center gap-2.5">
                <span className="font-pixel text-[9px] text-white tabular-nums">
                  {hud.score.toLocaleString()}
                </span>
                <span className="font-pixel text-[7px] text-[#fde047] tabular-nums hidden sm:inline">
                  BEST {hud.bestScore.toLocaleString()}
                </span>
              </div>
            )}

            {/* In First-Person Cockpit mode, tuck compact Combo/Timer/Prox telemetry cleanly under top-right score so Rearview Mirror is 100% clear */}
            {isCockpit && !isMobile && showTelemetryStrip && (
              <div
                className="flex items-center gap-2 bg-[#060a14]/80 border border-white/15 px-2 py-0.5 mt-0.5"
                data-testid="hud-cockpit-telemetry"
              >
                {isTimedMode && (
                  <span
                    className={`font-pixel text-[8px] tabular-nums ${
                      hud.remainingSec <= 20 ? 'text-rose-400' : 'text-[#fde047]'
                    }`}
                    data-testid="mode-timer"
                  >
                    {formatClock(hud.remainingSec)}
                  </span>
                )}
                {!isCruiseMode && hud.combo > 1.0 && (
                  <span className="font-pixel text-[8px] tabular-nums" style={{ color: comboColor }}>
                    x{hud.combo.toFixed(1)}
                  </span>
                )}
                {!isCruiseMode && hud.proximityMult > 1.0 && (
                  <span className="font-pixel text-[7px] text-cyan-300 tabular-nums">
                    PROX x{hud.proximityMult.toFixed(1)}
                  </span>
                )}
                {!isCruiseMode && hud.flowTier > 0 && (
                  <span className="font-pixel text-[6.5px] text-amber-300">
                    {FLOW_TIER_LABELS[hud.flowTier]}
                  </span>
                )}
              </div>
            )}

            {!minimalHud && !isMobile && (
              <div className="font-pixel text-[6.5px] text-slate-300 flex items-center gap-1.5">
                <span className="text-amber-200/90 hidden sm:inline">{mapMeta.shortLabel}</span>
                <span className="text-slate-500 hidden sm:inline">·</span>
                <span className={hud.roadIsNarrowing ? 'text-amber-300' : 'text-cyan-300'}>
                  {hud.roadFeatureLabel || hud.roadZoneLabel}
                </span>
                <span className="text-slate-500">·</span>
                <span>{hud.roadLaneCount}L</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* BOTTOM BAR: Mobile Touch Racing Controls OR Desktop Minimap + Controls + Tachometer */}
      {isMobile ? (
        <MobileControls
          isPortrait={isPortrait}
          isCompactLandscape={isCompactLandscape}
          nos={hud.nos}
          maxNos={hud.maxNos}
          isBoosting={hud.isBoosting}
          nosOverheated={hud.nosOverheated}
          highBeamsOn={hud.highBeamsOn}
          role={hud.role}
          isCopsRobbers={isCopsRobbers}
          empCd={empCd}
          pitCd={pitCd}
          jammerCd={jammerCd}
          smokeCd={smokeCd}
          onTouchKey={onTouchInput}
          onSteerAxis={onSteerAxis ?? (() => {})}
          onTriggerEmp={onTriggerEmp}
          onTriggerPitRam={onTriggerPitRam}
          onTriggerJammer={onTriggerJammer}
          onTriggerSmoke={onTriggerSmoke}
        />
      ) : (
        <div className="flex items-end justify-between gap-2">
          {/* BOTTOM-LEFT: Highway Minimap in 3rd-Person only (1st-Person uses 3D in-car left-dash radar + windshield HUD!) */}
          <div className="flex items-end gap-2">
            {!minimalHud && hud.cameraMode !== 'cockpit' && <MinimapCanvas dataRef={minimapRef} />}

            {/* Compact Active Controls & Powerups Bar (hidden in Minimal HUD unless C&R abilities active) */}
            {(!minimalHud || isCopsRobbers) && (
            <div
              className="hidden md:flex items-center gap-1 flex-wrap max-w-[520px] pointer-events-auto bg-[#070b15]/72 border border-[#22304c]/80 px-1.5 py-1"
              data-testid="hud-controls-bar"
            >
            {!minimalHud && (
            <>
            {/* [F] High-Beam Flash (NPC Yield) */}
            <span
              className={`px-1.5 py-1 font-pixel text-[5.5px] border flex items-center gap-1 ${
                hud.highBeamsOn
                  ? 'border-sky-300 bg-sky-950/90 text-white'
                  : 'border-[#24324d] text-sky-200'
              }`}
              title="Hold [F] to flash high-beams and make traffic yield"
            >
              <Zap className="w-2.5 h-2.5 text-sky-300" />
              [F] BEAMS
            </span>

            {/* [C] Camera Toggle */}
            <button
              type="button"
              onClick={onToggleCamera}
              className={`px-1.5 py-1 font-pixel text-[5.5px] border flex items-center gap-1 ${
                hud.cameraMode === 'cockpit'
                  ? 'border-emerald-400 bg-emerald-950/80 text-emerald-200'
                  : 'border-[#24324d] text-slate-300 hover:text-white'
              }`}
            >
              <Eye className="w-2.5 h-2.5" />
              [C] {hud.cameraMode === 'cockpit' ? '1ST' : 'CAM'}
            </button>

            {/* [B] Passive Ghost — SOLO ONLY (Disabled & hidden in Multiplayer!) */}
            {!isMpMatch && hud.settings.passiveModeAllowed && (
              <button
                type="button"
                onClick={onTogglePassive}
                className={`px-1.5 py-1 font-pixel text-[5.5px] border flex items-center gap-1 ${
                  hud.passiveMode
                    ? 'border-emerald-400 bg-emerald-950/80 text-emerald-300'
                    : 'border-[#24324d] text-slate-400 hover:text-white'
                }`}
              >
                <Ghost className="w-2.5 h-2.5" />
                [B] GHOST
              </button>
            )}

            {/* [G] Car Switch & [X] Drivetrain — SOLO ONLY (Disabled & hidden in Multiplayer!) */}
            {!isMpMatch && hud.settings.allowCarSwitch && (
              <button
                type="button"
                onClick={onCycleCar}
                className="px-1.5 py-1 font-pixel text-[5.5px] border border-[#24324d] text-cyan-200 hover:border-cyan-400 flex items-center gap-1"
              >
                <Car className="w-2.5 h-2.5" />
                [G] CAR
              </button>
            )}

            {!isMpMatch && (
              <button
                type="button"
                onClick={onToggleDrivetrain}
                className="px-1.5 py-1 font-pixel text-[5.5px] border border-purple-500/60 text-purple-200"
              >
                [X] {hud.drivetrain}
              </button>
            )}
            </>
            )}

            {/* COP POWERUPS: [K] Siren, [E] Siren EMP, [R] Pit Ram Burst */}
            {hud.role === 'cop' && (
              <>
                <button
                  type="button"
                  onClick={onToggleSiren}
                  className={`px-1.5 py-1 font-pixel text-[5.5px] border flex items-center gap-1 ${
                    hud.sirenOn
                      ? 'border-rose-400 bg-sky-950 text-sky-200 animate-pulse'
                      : 'border-[#24324d] text-slate-300'
                  }`}
                >
                  <Siren className="w-2.5 h-2.5 text-rose-400" />
                  [K] SIREN
                </button>

                <button
                  type="button"
                  onClick={() => onTriggerEmp?.()}
                  disabled={empCd > 0}
                  data-testid="cop-emp-btn"
                  className={`px-1.5 py-1 font-pixel text-[5.5px] border flex items-center gap-1 ${
                    empCd > 0
                      ? 'border-slate-700 bg-[#0a101e] text-slate-500'
                      : 'border-cyan-400 bg-[#0b2740] text-cyan-200 hover:bg-[#123c61]'
                  }`}
                >
                  <Radio className="w-2.5 h-2.5 text-cyan-300" />
                  [E] EMP {empCd > 0 ? `${empCd}S` : 'RDY'}
                </button>

                <button
                  type="button"
                  onClick={() => onTriggerPitRam?.()}
                  disabled={pitCd > 0 && !hud.pitRamActive}
                  data-testid="cop-pitram-btn"
                  className={`px-1.5 py-1 font-pixel text-[5.5px] border flex items-center gap-1 ${
                    hud.pitRamActive
                      ? 'border-amber-300 bg-amber-900/90 text-white animate-pulse'
                      : pitCd > 0
                        ? 'border-slate-700 bg-[#0a101e] text-slate-500'
                        : 'border-rose-400 bg-[#36101a] text-rose-200 hover:bg-[#4c1624]'
                  }`}
                >
                  <Flame className="w-2.5 h-2.5 text-amber-300" />
                  [R] RAM {hud.pitRamActive ? 'ON!' : pitCd > 0 ? `${pitCd}S` : 'RDY'}
                </button>
              </>
            )}

            {/* ROBBER COUNTER-ABILITIES: [1] Radar Jammer, [2] Smoke Screen */}
            {isCopsRobbers && hud.role === 'robber' && !hud.copsRobbers.isSpectating && (
              <>
                <button
                  type="button"
                  onClick={() => onTriggerJammer?.()}
                  disabled={jammerCd > 0 && !hud.jammerActive}
                  data-testid="robber-jammer-btn"
                  title="Radar Jammer [1]: Breaks chopper spotlight lock, hides you from cop radar, and jams AI EMP briefly."
                  className={`px-1.5 py-1 font-pixel text-[5.5px] border flex items-center gap-1 ${
                    hud.jammerActive
                      ? 'border-cyan-300 bg-cyan-900/90 text-white animate-pulse'
                      : jammerCd > 0
                        ? 'border-slate-700 bg-[#0a101e] text-slate-500'
                        : 'border-cyan-400 bg-[#0b2740] text-cyan-200 hover:bg-[#123c61]'
                  }`}
                >
                  <WifiOff className="w-2.5 h-2.5 text-cyan-300" />
                  [1/J] JAMMER {hud.jammerActive ? 'ON!' : jammerCd > 0 ? `${jammerCd}S` : 'RDY'}
                </button>

                <button
                  type="button"
                  onClick={() => onTriggerSmoke?.()}
                  disabled={smokeCd > 0 && !hud.smokeActive}
                  data-testid="robber-smoke-btn"
                  title="Smoke Screen [2]: Drops blinding pixel smoke clouds behind your car to slow pursuing police units."
                  className={`px-1.5 py-1 font-pixel text-[5.5px] border flex items-center gap-1 ${
                    hud.smokeActive
                      ? 'border-slate-200 bg-slate-700/90 text-white animate-pulse'
                      : smokeCd > 0
                        ? 'border-slate-700 bg-[#0a101e] text-slate-500'
                        : 'border-amber-400 bg-[#2d1e0c] text-amber-200 hover:bg-[#422c12]'
                  }`}
                >
                  <CloudFog className="w-2.5 h-2.5 text-amber-300" />
                  [2] SMOKE {hud.smokeActive ? 'ON!' : smokeCd > 0 ? `${smokeCd}S` : 'RDY'}
                </button>
              </>
            )}
          </div>
          )}
        </div>

        {/* BOTTOM-RIGHT: Telemetry Status Pills + Retro Tachometer & NOS */}
        <div className="flex items-end gap-2.5">
          <div className="flex flex-col items-end gap-1.5">
            {/* Compact Dynamic Telemetry Badges */}
            <div className="flex items-center gap-1 flex-wrap justify-end">
              {(hud.empDisabledTimer ?? 0) > 0.05 && (
                <span
                  className="px-1.5 py-0.5 bg-sky-950/95 border border-sky-400 font-pixel text-[6px] text-sky-200 animate-pulse"
                  data-testid="emp-jammed-badge"
                >
                  EMP JAMMED {(hud.empDisabledTimer ?? 0).toFixed(1)}S
                </span>
              )}
              {(hud.punctureTimer ?? 0) > 0.05 && (
                <span
                  className="px-1.5 py-0.5 bg-rose-950/95 border border-rose-400 font-pixel text-[6px] text-rose-200 animate-pulse"
                  data-testid="tire-puncture-badge"
                >
                  FLAT TIRE {(hud.punctureTimer ?? 0).toFixed(1)}S · NOS LOCKED
                </span>
              )}
              {(hud.smokeBlindTimer ?? 0) > 0.05 && (
                <span
                  className="px-1.5 py-0.5 bg-slate-900/95 border border-slate-300 font-pixel text-[6px] text-slate-200 animate-pulse"
                  data-testid="smoke-blind-badge"
                >
                  SMOKE BLIND {(hud.smokeBlindTimer ?? 0).toFixed(1)}S
                </span>
              )}
              {hud.jammerActive && (
                <span
                  className="px-1.5 py-0.5 bg-cyan-950/95 border border-cyan-400 font-pixel text-[6px] text-cyan-200"
                  data-testid="jammer-active-badge"
                >
                  RADAR JAMMED
                </span>
              )}
              {hud.nosOverheated && (
                <span
                  className="px-1.5 py-0.5 bg-rose-950/95 border border-rose-400 font-pixel text-[6px] text-rose-200 animate-pulse"
                  data-testid="nos-overheat-badge"
                >
                  OVERHEAT · NOS LOCKED
                </span>
              )}
              {!minimalHud && hud.rearGripLoss > 0.48 ? (
                <span
                  className="px-1.5 py-0.5 bg-rose-950/95 border border-rose-400 font-pixel text-[6px] text-rose-200 animate-pulse"
                  data-testid="grip-lost-badge"
                >
                  GRIP LOST! {Math.round((1 - hud.rearGripLoss) * 100)}%
                </span>
              ) : !minimalHud && hud.isHandbraking ? (
                <span
                  className="px-1.5 py-0.5 bg-amber-950/90 border border-amber-400 font-pixel text-[6px] text-amber-200"
                  data-testid="handbrake-badge"
                >
                  E-BRAKE DRIFT
                </span>
              ) : !minimalHud && hud.tireSlip > 0.25 ? (
                <span className="px-1.5 py-0.5 bg-rose-950/90 border border-rose-400 font-pixel text-[6px] text-rose-200">
                  TIRE SLIP
                </span>
              ) : null}
              {!minimalHud && hud.isOncomingLane && (
                <span
                  className="px-1.5 py-0.5 bg-rose-950/95 border border-rose-400 font-pixel text-[6.5px] text-rose-200"
                  data-testid="oncoming-badge"
                >
                  ONCOMING 2.2X!
                </span>
              )}
              {!minimalHud && hud.isOnMedian && (
                <span className="px-1.5 py-0.5 bg-amber-950/95 border border-amber-400 font-pixel text-[6px] text-amber-200">
                  DIVIDER STRIP
                </span>
              )}
              {!minimalHud && hud.passiveMode && (
                <span className="px-1.5 py-0.5 bg-emerald-950/90 border border-emerald-400 font-pixel text-[6px] text-emerald-300">
                  PASSIVE GHOST
                </span>
              )}
              {!minimalHud && hud.isDrafting && (
                <span
                  className="px-1.5 py-0.5 bg-sky-950/90 border border-sky-400 font-pixel text-[6px] text-sky-200"
                  data-testid="slipstream-badge"
                >
                  SLIPSTREAM +{Math.round((hud.slipstreamCharge ?? 0.5) * 100)}% NOS
                </span>
              )}
              {!minimalHud && hud.catchUpActive && (hud.catchUpBonusKmh ?? 0) > 0 && (
                <span
                  className="px-1.5 py-0.5 bg-emerald-950/90 border border-emerald-400 font-pixel text-[6px] text-emerald-200"
                  data-testid="catchup-badge"
                >
                  CATCH-UP +{(hud.catchUpBonusKmh ?? 0).toFixed(0)} KM/H ({hud.catchUpGapMeters ?? 0}M BACK)
                </span>
              )}
              {!minimalHud && hud.highBeamsOn && (
                <span className="px-1.5 py-0.5 bg-blue-950/90 border border-blue-300 font-pixel text-[6px] text-white">
                  HI-BEAM
                </span>
              )}
            </div>

            {hud.cameraMode !== 'cockpit' && (
              <div className="pointer-events-auto" data-testid="hud-speedometer-cluster">
                <PixelTachometer
                  speedKmh={hud.speedKmh}
                  rpm={hud.rpm}
                  gear={hud.gear}
                  nos={hud.nos}
                  maxNos={hud.maxNos}
                  flowTier={hud.flowTier}
                  isBoosting={hud.isBoosting}
                  engineTemp={hud.engineTemp}
                  nosOverheated={hud.nosOverheated}
                  turboBoostPsi={hud.turboBoostPsi}
                  empDisabledTimer={hud.empDisabledTimer}
                />
              </div>
            )}
          </div>
        </div>
        </div>
      )}
    </div>
  );
});
