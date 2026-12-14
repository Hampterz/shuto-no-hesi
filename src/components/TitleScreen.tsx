import React, { useEffect, useState } from 'react';
import { Check, Copy, Crown, Download, Globe, Play, Sliders, Users, Wifi, Wrench } from 'lucide-react';
import {
  GlbPrewarmProgress,
  getGlbPrewarmProgress,
  subscribeGlbPrewarmProgress,
} from '../game/glbCarLoader';
import {
  GAME_MODES,
  MAP_PRESETS,
  PLAYER_CAR_PRESETS,
  PlayerCarCustomization,
  RoomSettings,
} from '../game/types';

interface TitleScreenProps {
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  roomCode: string;
  customization: PlayerCarCustomization;
  settings: RoomSettings;
  bestScore: number;
  wsConnected: boolean;
  connectedCount: number;
  publicOrigin?: string;
  tunnelStarting?: boolean;
  isMobile?: boolean;
  isCompactLandscape?: boolean;
  onStartOnlineTunnel?: () => void;
  onOpenCreateLobby: () => void;
  onOpenJoinLobby: () => void;
  onOpenSoloSetup: () => void;
  onOpenGarage: () => void;
  onStartSolo: () => void;
  onTestKrillion?: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  playerName,
  onPlayerNameChange,
  roomCode,
  customization,
  settings,
  bestScore,
  wsConnected,
  connectedCount,
  isMobile = false,
  isCompactLandscape = false,
  onOpenCreateLobby,
  onOpenJoinLobby,
  onOpenSoloSetup,
  onOpenGarage,
  onStartSolo,
  onTestKrillion,
}) => {
  const [copiedTarget, setCopiedTarget] = useState<'local' | 'render' | null>(null);
  const [modelProg, setModelProg] = useState<GlbPrewarmProgress>(() => getGlbPrewarmProgress());
  useEffect(() => subscribeGlbPrewarmProgress(setModelProg), []);
  const preset = PLAYER_CAR_PRESETS[customization.model] ?? PLAYER_CAR_PRESETS.jdm_sport_99;
  const modeMeta = GAME_MODES[settings.gameMode] ?? GAME_MODES.endless;
  const mapMeta = MAP_PRESETS[settings.mapId] ?? MAP_PRESETS.shuto_c1;
  const inActiveLobby = Boolean(roomCode && roomCode.trim().length > 0);

  const isLocalHostOrigin =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(window.location.hostname));

  const copyPartyCode = (target: 'local' | 'render') => {
    if (!inActiveLobby) return;
    navigator.clipboard?.writeText(roomCode).catch(() => {});
    setCopiedTarget(target);
    window.setTimeout(() => setCopiedTarget((prev) => (prev === target ? null : prev)), 1600);
  };

  return (
    <div
      className={`absolute inset-0 z-30 flex ${
        isMobile
          ? 'items-start sm:items-center justify-center sm:justify-start overflow-y-auto p-3 sm:p-5 pointer-events-auto'
          : 'items-center justify-start p-4 sm:p-7 md:p-10 pointer-events-none'
      }`}
      data-mobile-mode={isMobile ? 'true' : 'false'}
    >
      {/* Subtle left-side scrim so live 3D Shuto highway & customized car shine on the right */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background: isMobile
            ? 'linear-gradient(180deg, rgba(6,10,20,0.82) 0%, rgba(6,10,20,0.58) 55%, rgba(6,10,20,0.86) 100%)'
            : 'linear-gradient(90deg, rgba(6,10,20,0.88) 0%, rgba(6,10,20,0.52) 42%, rgba(6,10,20,0.08) 76%, rgba(6,10,20,0.0) 100%)',
        }}
      />

      <div
        className={`relative z-10 w-full ${
          isMobile ? 'max-w-[440px] my-auto' : 'max-w-[420px]'
        } pointer-events-auto flex flex-col ${isCompactLandscape ? 'gap-2' : 'gap-3.5'}`}
      >
        {/* Arcade Title Lockup */}
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-[#0a0f1c]/90 border border-[#2c3b5c] mb-1.5">
            <Wifi
              className={`w-3.5 h-3.5 ${wsConnected ? 'text-emerald-400' : 'text-cyan-400'}`}
            />
            <span className="font-pixel text-[7.5px] tracking-widest text-cyan-300">
              {inActiveLobby && wsConnected
                ? `LOBBY ${roomCode} · ${connectedCount} CONNECTED`
                : isMobile
                  ? 'SHUTO EXPRESSWAY · MOBILE'
                  : 'SHUTO EXPRESSWAY // ONLINE & LAN EDITION'}
            </span>
          </div>

          <h1
            className={`font-pixel ${
              isCompactLandscape ? 'text-[20px]' : 'text-[26px] sm:text-[32px]'
            } leading-[1.12] tracking-wider text-white`}
            style={{
              textShadow: '0 4px 0 #1e3a8a, 0 0 24px rgba(56,189,248,0.45)',
            }}
          >
            SHUTO
            <span className={isCompactLandscape ? 'ml-2 text-[#38bdf8]' : 'block text-[#38bdf8]'}>
              NO HESI
            </span>
          </h1>
          {!isCompactLandscape && (
            <p className="font-retro text-[16px] sm:text-[17px] text-slate-300 mt-1 tracking-wide">
              MIDNIGHT TOKYO TRAFFIC WEAVING · JCT FORKS · ESCALATING POLICE HEAT
            </p>
          )}
        </div>

        {/* Driver Profile & Current Build Card */}
        <div className="pixel-panel p-3.5 space-y-3 bg-[#0a0f1c]/92">
          {/* Driver Tag */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="driver-name-input"
                className="font-pixel text-[7.5px] text-slate-400 tracking-widest"
              >
                DRIVER TAG
              </label>
              {bestScore > 0 && (
                <span className="font-pixel text-[7px] text-[#fde047]">
                  BEST {bestScore.toLocaleString()}
                </span>
              )}
            </div>
            <input
              id="driver-name-input"
              type="text"
              maxLength={14}
              value={playerName}
              onChange={(e) =>
                onPlayerNameChange(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
              }
              className="w-full bg-[#060912] border-2 border-[#2a3858] focus:border-[#38bdf8] px-2.5 py-2 font-pixel text-[10px] text-[#fde047] outline-none tracking-wider"
              placeholder="NIGHT_RUNNER"
            />
          </div>

          {/* Active Customized Build Preview Strip */}
          <div className="bg-[#070b15] border border-[#24324d] p-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-9 h-9 border-2 border-white/30 shrink-0 relative"
                style={{ backgroundColor: customization.paintHex }}
              >
                {customization.underglowHex !== 'none' && (
                  <span
                    className="absolute inset-x-0 bottom-0 h-1.5"
                    style={{ backgroundColor: customization.underglowHex }}
                  />
                )}
              </div>
              <div className="min-w-0">
                <div className="font-pixel text-[8.5px] text-white truncate">
                  {preset.name}
                </div>
                <div className="font-retro text-[13.5px] text-slate-400 truncate">
                  {customization.drivetrain} · {customization.stance.toUpperCase()} ·{' '}
                  {customization.underglowHex === 'none' ? 'NO GLOW' : 'UNDERGLOW ON'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenGarage}
              className="pixel-btn px-2.5 py-2 font-pixel text-[7.5px] text-cyan-200 hover:text-white flex items-center gap-1.5 shrink-0"
              data-testid="open-garage-btn"
            >
              <Wrench className="w-3.5 h-3.5 text-[#38bdf8]" />
              GARAGE
            </button>
          </div>

          {/* Multiplayer Primary Buttons: CREATE LOBBY & JOIN LOBBY */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenCreateLobby}
              className="pixel-btn py-3 px-2.5 bg-[#122645] border-[#38bdf8] hover:bg-[#183561] text-white flex flex-col items-center justify-center gap-1"
              data-testid="create-lobby-btn"
            >
              <div className="flex items-center gap-1.5">
                <Crown className="w-3.5 h-3.5 text-[#fde047]" />
                <span className="font-pixel text-[8.5px]">CREATE LOBBY</span>
              </div>
              <span className="font-retro text-[13px] text-cyan-200 leading-none">
                PARTY CODE &amp; ADMIN
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenJoinLobby}
              className="pixel-btn py-3 px-2.5 bg-[#191433] border-[#a855f7] hover:bg-[#261e4d] text-white flex flex-col items-center justify-center gap-1"
              data-testid="join-lobby-btn"
            >
              <div className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#c084fc]" />
                <span className="font-pixel text-[8.5px]">JOIN LOBBY</span>
              </div>
              <span className="font-retro text-[13px] text-purple-200 leading-none">
                RENDER OR LOCAL CODE
              </span>
            </button>
          </div>

          {/* Primary Solo Launch + Full Solo Setup Button */}
          <div className="grid grid-cols-12 gap-2">
            <button
              type="button"
              onClick={onStartSolo}
              data-start="true"
              className="col-span-8 pixel-btn pixel-btn-primary py-3.5 px-2.5 font-pixel text-[9.5px] tracking-wider text-white flex items-center justify-center gap-2"
            >
              <Play className="w-4 h-4 fill-current shrink-0" />
              <span className="truncate">PLAY SOLO · {modeMeta.shortLabel}</span>
            </button>
            <button
              type="button"
              onClick={onOpenSoloSetup}
              className="col-span-4 pixel-btn py-3.5 px-2 bg-[#112430] border-emerald-400/80 hover:bg-[#163344] text-emerald-200 flex flex-col items-center justify-center gap-0.5"
              data-testid="solo-setup-btn"
            >
              <Sliders className="w-3.5 h-3.5 text-emerald-300" />
              <span className="font-pixel text-[6.5px]">SOLO SETUP</span>
            </button>
          </div>

          {/* Active Party Codes (ONLY shown when user has explicitly created/joined a lobby!) */}
          {inActiveLobby && (
            <div className="grid grid-cols-2 gap-2" data-testid="home-party-codes">
              <div
                className={`bg-[#070d19] border p-2 space-y-1 ${
                  isLocalHostOrigin ? 'border-cyan-400/70' : 'border-[#243757]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-pixel text-[6px] text-cyan-300 flex items-center gap-1">
                    <Wifi className="w-3 h-3" />
                    LOCALHOST
                  </span>
                  {isLocalHostOrigin && (
                    <span className="px-1 py-0.5 bg-cyan-950 border border-cyan-500/60 font-pixel text-[5px] text-cyan-200">
                      ACTIVE
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className="font-pixel text-[10px] text-[#fde047] tracking-wider truncate"
                    data-testid="home-localhost-code"
                  >
                    {roomCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyPartyCode('local')}
                    className="pixel-btn px-1.5 py-0.5 border-cyan-400/70 bg-[#0d1e33] font-pixel text-[5.5px] text-cyan-200 shrink-0 flex items-center gap-1"
                    data-testid="home-copy-local-code"
                  >
                    {copiedTarget === 'local' ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                    {copiedTarget === 'local' ? 'OK' : 'COPY'}
                  </button>
                </div>
              </div>

              <div
                className={`bg-[#070d19] border p-2 space-y-1 ${
                  !isLocalHostOrigin ? 'border-emerald-400/70' : 'border-[#243757]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-pixel text-[6px] text-emerald-300 flex items-center gap-1">
                    <Globe className="w-3 h-3" />
                    RENDER
                  </span>
                  {!isLocalHostOrigin && (
                    <span className="px-1 py-0.5 bg-emerald-950 border border-emerald-500/60 font-pixel text-[5px] text-emerald-200">
                      LIVE
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className="font-pixel text-[10px] text-[#fde047] tracking-wider truncate"
                    data-testid="home-render-code"
                  >
                    {roomCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyPartyCode('render')}
                    className="pixel-btn px-1.5 py-0.5 border-emerald-400/70 bg-[#0d2b20] font-pixel text-[5.5px] text-emerald-200 shrink-0 flex items-center gap-1"
                    data-testid="home-copy-render-code"
                  >
                    {copiedTarget === 'render' ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                    {copiedTarget === 'render' ? 'OK' : 'COPY'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Compact Current Map / Lobby Status Summary */}
          <div className="flex items-center justify-between text-[13px] font-retro text-slate-400 pt-0.5">
            <span>
              MAP: <strong className="text-slate-200">{mapMeta.shortLabel}</strong>
            </span>
            <span>
              ONCOMING:{' '}
              <strong className={settings.oncomingTraffic ? 'text-amber-300' : 'text-slate-400'}>
                {settings.oncomingTraffic ? 'ON 2.2X' : 'OFF'}
              </strong>
            </span>
            <span data-testid="home-lobby-status">
              LOBBY:{' '}
              <strong className={inActiveLobby ? 'text-cyan-300' : 'text-slate-400'}>
                {inActiveLobby ? roomCode : 'NONE'}
              </strong>
            </span>
          </div>
        </div>

        {/* First-Time / Reloading 3D Model Cache Progress Bar */}
        {modelProg.active && modelProg.networkDownloads > 0 && (
          <div
            className="pixel-panel px-3 py-2 bg-[#0a1222]/92 border border-cyan-500/50 space-y-1.5"
            data-testid="glb-prewarm-progress"
          >
            <div className="flex items-center justify-between gap-2 font-pixel text-[6px]">
              <span className="text-cyan-300 flex items-center gap-1.5">
                <Download className="w-3 h-3 animate-bounce" />
                {modelProg.reloading
                  ? 'RELOADING 3D CAR MODELS...'
                  : 'LOADING 3D MODELS FOR FIRST TIME...'}
              </span>
              <span className="text-amber-300 tabular-nums">
                {modelProg.done}/{modelProg.total} ({modelProg.percent}%)
              </span>
            </div>
            <div className="w-full h-2 bg-[#060911] border border-[#233252] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-200"
                style={{ width: `${Math.max(4, modelProg.percent)}%` }}
              />
            </div>
            {modelProg.currentLabel && (
              <div className="font-retro text-[11px] text-slate-400 truncate">
                CACHING TO DEVICE: {modelProg.currentLabel}
              </div>
            )}
          </div>
        )}

        {/* Crisp Control Legend (adapts for Mobile Touch vs Desktop Keyboard!) */}
        {isMobile ? (
          <div className="pixel-panel px-3 py-2 bg-[#0a0f1c]/88 font-retro text-[14px] text-slate-200 flex flex-wrap gap-x-3 gap-y-0.5">
            <span>
              <strong className="text-cyan-300">LEFT PAD</strong> SLIDE TO STEER
            </span>
            <span>
              <strong className="text-emerald-300">GAS</strong> HOLD TO DRIVE
            </span>
            <span>
              <strong className="text-amber-300">NOS / DRIFT</strong> RIGHT THUMB
            </span>
          </div>
        ) : (
          <div className="pixel-panel px-3 py-2 bg-[#0a0f1c]/82 font-retro text-[13.5px] text-slate-300 flex flex-wrap gap-x-3 gap-y-0.5">
            <span>
              <strong className="text-cyan-300">HOLD W</strong> DRIVE
            </span>
            <span>
              <strong className="text-cyan-300">A / D</strong> STEER
            </span>
            <span>
              <strong className="text-rose-300">SPACE</strong> HANDBRAKE
            </span>
            <span>
              <strong className="text-amber-300">SHIFT</strong> NOS
            </span>
            <span>
              <strong className="text-emerald-300">C</strong> COCKPIT
            </span>
            <span>
              <strong className="text-sky-300">F</strong> BEAMS
            </span>
          </div>
        )}
      </div>

      {/* Hidden bottom-right hover button to test Krillion Puffer Party */}
      {onTestKrillion && (
        <button
          type="button"
          onClick={onTestKrillion}
          title="Test Krillion Puffer Party"
          className="fixed bottom-4 right-4 z-30 pointer-events-auto opacity-0 hover:opacity-100 focus:opacity-100 transition-opacity duration-200 px-3 py-2 bg-[#071422]/95 border-2 border-[#38bdf8] text-[#fde047] font-pixel text-[8px] tracking-wider shadow-[0_0_18px_rgba(56,189,248,0.45)] cursor-pointer"
        >
          🐡 TEST KRILLION
        </button>
      )}
    </div>
  );
};
