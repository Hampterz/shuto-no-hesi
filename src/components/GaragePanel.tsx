import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownUp,
  Car,
  Dices,
  Eye,
  Flame,
  Gauge,
  Lock,
  Monitor,
  MoveHorizontal,
  Palette,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  GLB_MODEL_SPECS,
  GlbLoadStateSnapshot,
  GlbPrewarmProgress,
  getGlbModelLoadStatus,
  getGlbPrewarmProgress,
  preloadGlbCarModel,
  reloadAllCachedGlbModels,
  resolveGlbKeyForCar,
  subscribeGlbModelLoadStatus,
  subscribeGlbPrewarmProgress,
} from '../game/glbCarLoader';
import {
  AERO_OPTIONS,
  BRAKE_OPTIONS,
  ENGINE_OPTIONS,
  SUSPENSION_OPTIONS,
  TIRE_OPTIONS,
  TuningPartOption,
  WEIGHT_OPTIONS,
  computeCarPerformance,
  createDefaultTuning,
} from '../game/tuning';
import {
  CUSTOM_PAINT_SWATCHES,
  CarTuningConfig,
  CustomFlameOption,
  CustomHeadlightOption,
  CustomStanceOption,
  CustomWindowTintOption,
  DEFAULT_TUNING_SLIDERS,
  ForzaTuningSliders,
  GraphicsSettings,
  PLAYER_CAR_PRESETS,
  PlayerCarCustomization,
  PlayerCarModel,
  TuneMode,
  UNDERGLOW_SWATCHES,
  createDefaultCustomization,
} from '../game/types';
import { SettingTooltip } from './SettingTooltip';

interface GaragePanelProps {
  customization: PlayerCarCustomization;
  graphics: GraphicsSettings;
  lobbyTuneMode: TuneMode;
  autoSpin: boolean;
  inPartyLobby?: boolean;
  onChange: (next: PlayerCarCustomization) => void;
  onGraphicsChange: (patch: Partial<GraphicsSettings>) => void;
  onToggleAutoSpin: () => void;
  onResetCamera: () => void;
  onClose: () => void;
  onDriveNow: () => void;
}

type GarageTab = 'builder' | 'tuning' | 'graphics';
type BuilderSubMenu = 'chassis' | 'paint' | 'stance' | 'lights';
type TuningSubMenu = 'sliders' | 'parts';

const CAR_MODELS: PlayerCarModel[] = [
  'rx7_yellow',
  'ferrari_f40',
  'grotti_cheetah',
  'jdm_sport_99',
  'kiri_94_racemod',
  'low_poly_car',
  'nfr_90',
  'thunderbolt_96',
];

const BUILDER_SUBMENUS: Array<{
  id: BuilderSubMenu;
  label: string;
  tip: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'chassis', label: 'CAR', tip: 'Pick your 3D expressway car chassis, sound signature, and interior cockpit.', Icon: Car },
  { id: 'paint', label: 'PAINT', tip: 'Customize exterior body paint, accent trim color, and window glass tint.', Icon: Palette },
  { id: 'stance', label: 'STANCE', tip: 'Drop or raise ride height for clean midnight tuck and lower center of gravity.', Icon: ArrowDownUp },
  { id: 'lights', label: 'GLOW & FX', tip: 'Equip full 360° neon underglow around the entire car, headlight tints, and exhaust flame color.', Icon: Flame },
];

const HEADLIGHT_OPTIONS: Array<{ id: CustomHeadlightOption; label: string; hex: string; tip: string }> = [
  { id: 'white', label: 'XENON WHITE', hex: '#f8fafc', tip: 'Bright factory white HID headlights for clear high-speed visibility.' },
  { id: 'jdm_yellow', label: 'JDM YELLOW', hex: '#fde047', tip: 'Classic Touge / GT300 warm yellow beams that cut cleanly through rain.' },
  { id: 'ice_blue', label: 'ICE BLUE', hex: '#38bdf8', tip: 'Cool midnight xenon blue glow matching Shuto neon signage.' },
  { id: 'crimson', label: 'CRIMSON RED', hex: '#fb7185', tip: 'Aggressive outlaw crimson tint for intimidating rear-view presence.' },
];

const STANCE_OPTIONS: Array<{ id: CustomStanceOption; label: string; desc: string; tip: string }> = [
  { id: 'stock', label: 'STOCK', desc: 'Factory street clearance', tip: 'Factory ride height with balanced travel and clearance.' },
  { id: 'lowered', label: 'LOWERED', desc: 'Sport coilover drop', tip: 'Drops the chassis onto sport coilovers for a crisp street look.' },
  { id: 'slammed', label: 'SLAMMED', desc: 'Tucked midnight stance', tip: 'Ultra-low midnight Shuto stance bringing underglow right down to the wet asphalt.' },
];

const WINDOW_OPTIONS: Array<{ id: CustomWindowTintOption; label: string; tip: string }> = [
  { id: 'clear', label: 'CLEAR OEM', tip: 'Clean factory glass showing the interior silhouette.' },
  { id: 'dark', label: 'LIMO DARK', tip: 'Deep midnight black privacy tint.' },
  { id: 'mirror_cyan', label: 'MIRROR CYAN', tip: 'Reflective metallic cyan street-racer glass tint.' },
];

const FLAME_OPTIONS: Array<{ id: CustomFlameOption; label: string; hex: string; tip: string }> = [
  { id: 'orange', label: 'FIRE ORANGE', hex: '#fb923c', tip: 'Hot fuel-rich orange anti-lag flames on shifts and NOS.' },
  { id: 'cyan', label: 'NITRO CYAN', hex: '#38bdf8', tip: 'High-heat blue-cyan nitrous plasma jet flames.' },
  { id: 'purple', label: 'PLASMA PURPLE', hex: '#c084fc', tip: 'Oversized purple titanium-exhaust racing backfire flames.' },
  { id: 'emerald', label: 'VENOM GREEN', hex: '#4ade80', tip: 'Custom toxic emerald afterburner flames.' },
];

const FORZA_SLIDER_DEFS: Array<{
  key: keyof ForzaTuningSliders;
  label: string;
  leftLabel: string;
  rightLabel: string;
  effectHint: string;
}> = [
  {
    key: 'finalDrive',
    label: 'FINAL DRIVE GEARING',
    leftLabel: 'TOP SPEED (TALL)',
    rightLabel: 'ACCEL (SHORT)',
    effectHint: 'Left pushes higher Wangan top speed; Right accelerates harder out of slowdowns.',
  },
  {
    key: 'suspensionStiffness',
    label: 'SUSPENSION STIFFNESS',
    leftLabel: 'SOFT STREET',
    rightLabel: 'TRACK STIFF',
    effectHint: 'Stiffer springs give sharper lane-cut snap with slightly less wet forgiveness.',
  },
  {
    key: 'brakePressure',
    label: 'BRAKE PRESSURE',
    leftLabel: 'PROGRESSIVE',
    rightLabel: 'RACE BITE',
    effectHint: 'Higher pressure stops faster before traffic walls; extreme pressure increases lock-up slip.',
  },
  {
    key: 'downforce',
    label: 'AERO DOWNFORCE',
    leftLabel: 'LOW DRAG',
    rightLabel: 'HIGH GRIP',
    effectHint: 'Low drag gains +MPH on straights; High downforce glues tires during fast weaves.',
  },
  {
    key: 'diffLock',
    label: 'DIFFERENTIAL LOCK',
    leftLabel: 'OPEN STABLE',
    rightLabel: 'DRIFT LOCK',
    effectHint: 'Higher lock builds NOS faster & kicks the tail out wider during handbrake weaves.',
  },
  {
    key: 'rideHeight',
    label: 'RIDE HEIGHT (LIVE 3D)',
    leftLabel: 'SLAMMED LOW',
    rightLabel: 'RAISED STREET',
    effectHint: 'Visually drops or raises your 3D car & lowers center of gravity for crisp cornering.',
  },
];

function StatBar({
  label,
  value,
  displayText,
  delta,
  deltaUnit = '',
}: {
  label: string;
  value: number;
  displayText: string;
  delta: number;
  deltaUnit?: string;
}) {
  const deltaStr =
    delta > 0 ? `+${delta}${deltaUnit}` : delta < 0 ? `${delta}${deltaUnit}` : 'STOCK';
  const deltaColor =
    delta > 0 ? 'text-emerald-300' : delta < 0 ? 'text-rose-400' : 'text-slate-500';

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between leading-none">
        <span className="font-pixel text-[7px] text-slate-300">{label}</span>
        <div className="flex items-center gap-1.5">
          <span className="font-pixel text-[7.5px] text-white tabular-nums">{displayText}</span>
          <span className={`font-pixel text-[6.5px] tabular-nums ${deltaColor}`}>{deltaStr}</span>
        </div>
      </div>
      <div className="w-full h-2 bg-[#060912] border border-[#22304c] overflow-hidden">
        <div
          className="h-full transition-all duration-150"
          style={{
            width: `${Math.min(100, Math.max(8, value))}%`,
            backgroundColor: delta < -5 ? '#fb7185' : delta > 3 ? '#4ade80' : '#38bdf8',
          }}
        />
      </div>
    </div>
  );
}

export const GaragePanel: React.FC<GaragePanelProps> = ({
  customization,
  graphics,
  lobbyTuneMode,
  autoSpin,
  inPartyLobby = false,
  onChange,
  onGraphicsChange,
  onToggleAutoSpin,
  onResetCamera,
  onClose,
  onDriveNow,
}) => {
  const [tab, setTab] = useState<GarageTab>('builder');
  const [builderSub, setBuilderSub] = useState<BuilderSubMenu>('chassis');
  const [tuningSub, setTuningSub] = useState<TuningSubMenu>('sliders');
  const [modelProg, setModelProg] = useState<GlbPrewarmProgress>(() => getGlbPrewarmProgress());
  useEffect(() => subscribeGlbPrewarmProgress(setModelProg), []);
  const activeGlbKey = resolveGlbKeyForCar(customization.model, 'racer');
  const [glbLoadState, setGlbLoadState] = useState<GlbLoadStateSnapshot>(() =>
    activeGlbKey
      ? getGlbModelLoadStatus(activeGlbKey)
      : { key: 'ferrari_f40', status: 'ready', errorMessage: null }
  );

  useEffect(() => {
    if (!activeGlbKey) {
      setGlbLoadState({ key: 'ferrari_f40', status: 'ready', errorMessage: null });
      return;
    }
    preloadGlbCarModel(activeGlbKey);
    return subscribeGlbModelLoadStatus(activeGlbKey, setGlbLoadState);
  }, [activeGlbKey]);

  const activePreset = PLAYER_CAR_PRESETS[customization.model] ?? PLAYER_CAR_PRESETS.jdm_sport_99;
  const activeTuning = customization.tuning ?? createDefaultTuning();
  const activeSliders: ForzaTuningSliders = {
    ...DEFAULT_TUNING_SLIDERS,
    ...(activeTuning.sliders ?? {}),
  };
  const forceStock = lobbyTuneMode === 'stock';
  const perf = computeCarPerformance(
    customization.model,
    { ...activeTuning, sliders: activeSliders },
    customization.drivetrain,
    forceStock
  );

  const lastUnderglowHexRef = useRef<string>(
    customization.underglowHex && customization.underglowHex !== 'none'
      ? customization.underglowHex
      : '#38bdf8'
  );
  if (customization.underglowHex && customization.underglowHex !== 'none') {
    lastUnderglowHexRef.current = customization.underglowHex;
  }

  const patch = (partial: Partial<PlayerCarCustomization>) => {
    onChange({ ...customization, ...partial });
  };

  const patchTuning = <K extends keyof CarTuningConfig>(key: K, val: CarTuningConfig[K]) => {
    onChange({
      ...customization,
      tuning: {
        ...activeTuning,
        sliders: activeSliders,
        [key]: val,
      },
    });
  };

  const patchSlider = (key: keyof ForzaTuningSliders, value: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    onChange({
      ...customization,
      tuning: {
        ...activeTuning,
        sliders: {
          ...activeSliders,
          [key]: clamped,
        },
      },
    });
  };

  const resetSliders = () => {
    onChange({
      ...customization,
      tuning: {
        ...activeTuning,
        sliders: { ...DEFAULT_TUNING_SLIDERS },
      },
    });
  };

  const selectChassis = (model: PlayerCarModel) => {
    const preset = PLAYER_CAR_PRESETS[model];
    onChange({
      ...customization,
      model,
      paintHex: preset.bodyHex,
      accentHex: preset.accentHex,
      drivetrain: preset.style === 'gtr' || preset.style === 'evo' ? 'AWD' : 'RWD',
    });
  };

  const randomizeBuild = () => {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const model = pick(CAR_MODELS);
    const paint = pick(CUSTOM_PAINT_SWATCHES);
    const underglow = pick(UNDERGLOW_SWATCHES.slice(1));
    onChange({
      ...customization,
      model,
      paintHex: paint.hex,
      accentHex: paint.accent,
      headlightTint: pick(HEADLIGHT_OPTIONS).id,
      stance: pick(STANCE_OPTIONS).id,
      windowTint: pick(WINDOW_OPTIONS).id,
      underglowHex: underglow.hex,
      flameColor: pick(FLAME_OPTIONS).id,
      drivetrain: Math.random() > 0.45 ? 'AWD' : 'RWD',
      fogLightsOn: Math.random() > 0.2,
      interiorNeonOn: true,
      interiorNeonHex: underglow.hex,
    });
  };

  const renderTuningGroup = <K extends Exclude<keyof CarTuningConfig, 'sliders'>>(
    title: string,
    key: K,
    options: TuningPartOption<CarTuningConfig[K]>[]
  ) => {
    const currentVal = activeTuning[key];
    return (
      <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-pixel text-[8px] text-cyan-300 tracking-wider">{title}</span>
          <span className="font-retro text-[14px] text-amber-300">
            {options.find((o) => o.id === currentVal)?.label}
          </span>
        </div>
        <div className="space-y-1.5">
          {options.map((opt) => {
            const active = currentVal === opt.id;
            return (
              <SettingTooltip
                key={opt.id}
                text={`${opt.label}: Pros — ${opt.pros}. Trade-off — ${opt.cons}.`}
              >
                <button
                  type="button"
                  onClick={() => patchTuning(key, opt.id)}
                  className={`w-full text-left px-2.5 py-2 border-2 transition-colors ${
                    active
                      ? 'border-[#38bdf8] bg-[#142745] text-white'
                      : 'border-[#1d2940] bg-[#080d18] text-slate-300 hover:border-slate-500'
                  }`}
                  data-testid={`tune-${key}-${opt.id}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-pixel text-[7.5px]">{opt.label}</span>
                    {active && (
                      <span className="font-pixel text-[6.5px] text-[#fde047]">EQUIPPED</span>
                    )}
                  </div>
                  <div className="font-retro text-[14px] text-emerald-300 leading-tight mt-0.5">
                    + {opt.pros}
                  </div>
                  <div className="font-retro text-[13.5px] text-rose-300 leading-tight">
                    - {opt.cons}
                  </div>
                </button>
              </SettingTooltip>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Top-Right Showroom 360° Turntable Controls */}
      <div
        className="absolute top-3 right-3 sm:top-4 sm:right-4 z-40 flex items-center gap-1.5 pointer-events-auto"
        data-testid="showroom-orbit-bar"
      >
        <div className="pixel-panel px-2.5 py-1.5 bg-[#0a0f1c]/90 flex items-center gap-1.5">
          <MoveHorizontal className="w-3.5 h-3.5 text-[#38bdf8]" />
          <span className="font-pixel text-[7px] text-cyan-200 tracking-wider">
            DRAG CAR 360°
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleAutoSpin}
          className={`pixel-btn px-2.5 py-1.5 font-pixel text-[7px] ${
            autoSpin ? 'border-[#38bdf8] text-[#38bdf8]' : 'text-slate-300'
          }`}
        >
          SPIN: {autoSpin ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          onClick={onResetCamera}
          className="pixel-btn px-2.5 py-1.5 font-pixel text-[7px] text-slate-300 hover:text-white"
          title="Reset Showroom Camera"
        >
          RESET VIEW
        </button>
      </div>

      {/* Right-Side Live Car Specs & Dyno Panel */}
      {tab !== 'graphics' && (
        <aside
          className="hidden md:flex fixed right-3 sm:right-4 top-14 sm:top-16 z-40 w-[264px] lg:w-[286px] flex-col pointer-events-auto"
          data-testid="right-live-specs-panel"
        >
          <div className="pixel-panel bg-[#0a0f1c]/94 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between border-b border-[#203252] pb-2">
              <div className="flex items-center gap-1.5">
                <Gauge className="w-4 h-4 text-[#38bdf8]" />
                <span className="font-pixel text-[8px] text-[#fde047] tracking-wider">
                  LIVE DYNO SPECS
                </span>
              </div>
              <span className="px-1.5 py-0.5 bg-[#162847] border border-[#38bdf8]/60 font-pixel text-[6.5px] text-cyan-200">
                {customization.drivetrain}
              </span>
            </div>

            <div className="bg-[#070c18] border border-[#1d2c48] px-2.5 py-1.5 flex items-center justify-between">
              <div className="min-w-0">
                <div className="font-pixel text-[8px] text-white truncate">{activePreset.name}</div>
                <div className="font-retro text-[13px] text-slate-400 leading-none mt-0.5">
                  {activePreset.engineType.replace(/_/g, ' ').toUpperCase()}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-pixel text-[6.5px] text-slate-400">NOS TOP</div>
                <div className="font-pixel text-[9px] text-cyan-300 tabular-nums">
                  {Math.round(perf.boostTopSpeedMph)} MPH
                </div>
              </div>
            </div>

            {forceStock && (
              <div className="bg-amber-950/90 border border-amber-400 px-2 py-1.5 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="font-retro text-[12.5px] text-amber-100 leading-tight">
                  HOST LOCKED: STOCK ONLY
                </span>
              </div>
            )}

            <div className="space-y-2">
              <StatBar
                label="TOP SPEED"
                value={perf.ratings.topSpeed}
                displayText={`${Math.round(perf.effectiveTopSpeedMph)} MPH`}
                delta={perf.deltas.topSpeedMph}
                deltaUnit=" MPH"
              />
              <StatBar
                label="ACCELERATION"
                value={perf.ratings.accel}
                displayText={`${perf.ratings.accel}/100`}
                delta={perf.deltas.accel}
              />
              <StatBar
                label="WEAVE AGILITY"
                value={perf.ratings.handling}
                displayText={`${perf.ratings.handling}/100`}
                delta={perf.deltas.handling}
              />
              <StatBar
                label="WET GRIP"
                value={perf.ratings.grip}
                displayText={`${perf.ratings.grip}/100`}
                delta={perf.deltas.grip}
              />
              <StatBar
                label="BRAKING BITE"
                value={perf.ratings.braking}
                displayText={`${perf.ratings.braking}/100`}
                delta={perf.deltas.braking}
              />
              <StatBar
                label="RAM STABILITY"
                value={perf.ratings.ramMass}
                displayText={`${perf.ratings.ramMass}/100`}
                delta={perf.deltas.ramMass}
              />
            </div>

            <div className="pt-1.5 border-t border-[#1e2d48] font-retro text-[13px] text-slate-300 leading-snug">
              {customization.drivetrain === 'AWD' ? (
                <span>
                  <strong className="text-cyan-300">AWD ACTIVE:</strong> Harder acceleration, glued
                  wet-road grip &amp; steadier high-speed exits.
                </span>
              ) : (
                <span>
                  <strong className="text-purple-300">RWD ACTIVE:</strong> +3 MPH top speed, faster
                  NOS charge &amp; snappier drift weave angles.
                </span>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* Left-Docked Garage & Tuning Panel (bottom 64% sheet on mobile portrait so 3D car stays visible above) */}
      <div
        className="absolute inset-x-0 bottom-0 top-[30vh] sm:top-0 sm:inset-y-0 sm:left-0 sm:right-auto z-40 w-full sm:w-[390px] md:w-[442px] p-2 sm:p-3.5 flex flex-col pointer-events-auto"
        data-testid="garage-panel"
      >
        <div className="pixel-panel flex-1 flex flex-col overflow-hidden bg-[#0a0f1c]/95">
          {/* Header */}
          <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b-2 border-[#1f2c46] bg-[#0d1426] flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#38bdf8]" />
                <h2 className="font-pixel text-[10px] sm:text-[10.5px] text-white tracking-wider">
                  UNDERGROUND TUNER BAY
                </h2>
              </div>
              <p className="font-retro text-[13.5px] sm:text-[14.5px] text-cyan-300 mt-0.5 leading-none">
                {activePreset.name}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <SettingTooltip text="Randomizes your car chassis, paint, window tint, stance, 360° underglow, headlights, and exhaust flames.">
                <button
                  type="button"
                  onClick={randomizeBuild}
                  className="pixel-btn px-2 py-1.5 text-amber-300"
                  aria-label="Randomize Build"
                >
                  <Dices className="w-4 h-4" />
                </button>
              </SettingTooltip>
              <SettingTooltip text="Resets this car back to factory OEM paint, stance, and stock tuning.">
                <button
                  type="button"
                  onClick={() => onChange(createDefaultCustomization(customization.model))}
                  className="pixel-btn px-2 py-1.5 text-slate-300"
                  aria-label="Reset Stock"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </SettingTooltip>
              <button
                type="button"
                onClick={onClose}
                className="pixel-btn px-2 py-1.5 text-slate-300 hover:text-white"
                aria-label="Close Garage"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {activeGlbKey && glbLoadState.status !== 'ready' && (
            <div
              className={`px-4 py-1.5 border-b-2 flex items-center justify-between gap-2 ${
                glbLoadState.status === 'error'
                  ? 'border-rose-500/70 bg-rose-950/80 text-rose-200'
                  : 'border-cyan-500/50 bg-[#0d1d36] text-cyan-200'
              }`}
              data-testid="glb-load-status"
            >
              <span className="font-retro text-[13.5px] leading-none truncate">
                {glbLoadState.status === 'error'
                  ? `3D MODEL ERROR: ${glbLoadState.errorMessage || 'LOAD FAILED'}`
                  : `STREAMING 3D ${GLB_MODEL_SPECS[activeGlbKey].label}...`}
              </span>
              {glbLoadState.status === 'error' && (
                <button
                  type="button"
                  onClick={() => preloadGlbCarModel(activeGlbKey)}
                  className="px-2 py-0.5 border border-rose-300 font-pixel text-[7px] text-white hover:bg-rose-700/60 shrink-0"
                >
                  RETRY
                </button>
              )}
            </div>
          )}

          {/* 3 Main Tabs: BUILDER | TUNING | GRAPHICS */}
          <div className="grid grid-cols-3 border-b-2 border-[#1f2c46] bg-[#090e1a]">
            <button
              type="button"
              onClick={() => setTab('builder')}
              className={`py-2.5 font-pixel text-[8px] flex items-center justify-center gap-1.5 border-r border-[#1f2c46] ${
                tab === 'builder'
                  ? 'bg-[#142644] text-[#38bdf8] border-b-2 border-b-[#38bdf8]'
                  : 'text-slate-400 hover:text-white'
              }`}
              data-testid="garage-tab-builder"
            >
              <Palette className="w-3.5 h-3.5" />
              BUILDER
            </button>
            <button
              type="button"
              onClick={() => setTab('tuning')}
              className={`py-2.5 font-pixel text-[8px] flex items-center justify-center gap-1.5 border-r border-[#1f2c46] ${
                tab === 'tuning'
                  ? 'bg-[#2a1d0d] text-[#fde047] border-b-2 border-b-[#fde047]'
                  : 'text-slate-400 hover:text-white'
              }`}
              data-testid="garage-tab-tuning"
            >
              <Wrench className="w-3.5 h-3.5" />
              TUNING
            </button>
            <button
              type="button"
              onClick={() => setTab('graphics')}
              className={`py-2.5 font-pixel text-[8px] flex items-center justify-center gap-1.5 ${
                tab === 'graphics'
                  ? 'bg-[#1a1333] text-purple-300 border-b-2 border-b-purple-400'
                  : 'text-slate-400 hover:text-white'
              }`}
              data-testid="garage-tab-graphics"
            >
              <Monitor className="w-3.5 h-3.5" />
              GRAPHICS
            </button>
          </div>

          {/* Streamlined 4-Icon BUILDER Sub-Menu (100% Working GLB Customization Only) */}
          {tab === 'builder' && (
            <div
              className="grid grid-cols-4 gap-1.5 p-2 border-b border-[#1f2c46] bg-[#080d18]"
              data-testid="builder-icon-menu"
            >
              {BUILDER_SUBMENUS.map(({ id, label, tip, Icon }) => {
                const active = builderSub === id;
                return (
                  <SettingTooltip key={id} text={tip}>
                    <button
                      type="button"
                      onClick={() => setBuilderSub(id)}
                      className={`w-full py-2 px-1 border-2 flex flex-col items-center justify-center gap-1 transition-colors ${
                        active
                          ? 'border-[#38bdf8] bg-[#162b4d] text-white'
                          : 'border-[#1d2940] bg-[#0c1222] text-slate-400 hover:text-slate-100 hover:border-slate-500'
                      }`}
                      data-testid={`builder-sub-${id}`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'text-[#38bdf8]' : 'text-slate-400'}`} />
                      <span className="font-pixel text-[6px] tracking-wide">{label}</span>
                    </button>
                  </SettingTooltip>
                );
              })}
            </div>
          )}

          {/* Sub-Menu Navigation Bar for TUNING */}
          {tab === 'tuning' && (
            <div className="grid grid-cols-2 gap-1.5 p-2 border-b border-[#1f2c46] bg-[#080d18]">
              <SettingTooltip text="Fine-tune gearing, suspension stiffness, brake bite, aero drag, differential lock, and live 3D ride height.">
                <button
                  type="button"
                  onClick={() => setTuningSub('sliders')}
                  className={`w-full py-2 border-2 font-pixel text-[7.5px] flex items-center justify-center gap-1.5 ${
                    tuningSub === 'sliders'
                      ? 'border-[#fde047] bg-[#2a210c] text-[#fde047]'
                      : 'border-[#1d2940] bg-[#0c1222] text-slate-400 hover:text-white'
                  }`}
                  data-testid="tuning-sub-sliders"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  FORZA SLIDERS
                </button>
              </SettingTooltip>
              <SettingTooltip text="Swap engine turbo stages, coilovers, tire compounds, aero, brakes, and chassis weight.">
                <button
                  type="button"
                  onClick={() => setTuningSub('parts')}
                  className={`w-full py-2 border-2 font-pixel text-[7.5px] flex items-center justify-center gap-1.5 ${
                    tuningSub === 'parts'
                      ? 'border-[#38bdf8] bg-[#142745] text-white'
                      : 'border-[#1d2940] bg-[#0c1222] text-slate-400 hover:text-white'
                  }`}
                  data-testid="tuning-sub-parts"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  UPGRADE PARTS
                </button>
              </SettingTooltip>
            </div>
          )}

          {/* Scrollable Tab Body */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
            {/* BUILDER 1: CHASSIS */}
            {tab === 'builder' && builderSub === 'chassis' && (
              <div className="space-y-3">
                <div>
                  <h3 className="font-pixel text-[8.5px] text-[#38bdf8] tracking-wider">
                    SELECT 3D EXPRESSWAY CHASSIS
                  </h3>
                  <p className="font-retro text-[14px] text-slate-400 mt-0.5">
                    Every car features its own 3D model, unique interior cockpit &amp; engine audio.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {CAR_MODELS.map((m) => {
                    const p = PLAYER_CAR_PRESETS[m];
                    const active = customization.model === m;
                    return (
                      <SettingTooltip
                        key={m}
                        text={`${p.name} (${p.subtitle}) — Engine: ${p.engineType.replace(/_/g, ' ').toUpperCase()}. Custom cockpit & live gauges included.`}
                      >
                        <button
                          type="button"
                          onClick={() => selectChassis(m)}
                          className={`w-full p-3 border-2 text-left transition-colors ${
                            active
                              ? 'border-[#38bdf8] bg-[#162847] text-white'
                              : 'border-[#222f4a] bg-[#090e1a] text-slate-300 hover:border-slate-400'
                          }`}
                          data-testid={`chassis-btn-${m}`}
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3.5 h-3.5 border border-white/50 shrink-0"
                              style={{ backgroundColor: p.bodyHex }}
                            />
                            <span className="font-pixel text-[8px] truncate">{p.name}</span>
                          </div>
                          <div className="font-retro text-[14px] text-amber-300 mt-1 leading-tight">
                            {p.engineType.replace(/_/g, ' ').toUpperCase()}
                          </div>
                          <div className="font-retro text-[13px] text-slate-400 leading-tight">
                            {p.subtitle}
                          </div>
                        </button>
                      </SettingTooltip>
                    );
                  })}
                </div>
              </div>
            )}

            {/* BUILDER 2: PAINT & WINDOW TINT */}
            {tab === 'builder' && builderSub === 'paint' && (
              <div className="space-y-4">
                <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-pixel text-[8px] text-[#38bdf8]">
                      CUSTOM PAINT &amp; ACCENT
                    </span>
                    <span className="font-retro text-[13.5px] text-slate-400">ANY HEX COLOR</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <SettingTooltip text="Pick any custom exterior paint color for your car's main body panels.">
                      <label className="flex items-center justify-between bg-[#080d18] border-2 border-[#2a3b5c] px-3 py-2 cursor-pointer hover:border-[#38bdf8]">
                        <span className="font-pixel text-[7.5px] text-white">BODY COLOR</span>
                        <input
                          type="color"
                          value={customization.paintHex}
                          onChange={(e) => patch({ paintHex: e.target.value })}
                          className="w-7 h-5 bg-transparent border-0 cursor-pointer"
                          data-testid="custom-paint-picker"
                        />
                      </label>
                    </SettingTooltip>
                    <SettingTooltip text="Pick the secondary trim and accent highlight color used across your build.">
                      <label className="flex items-center justify-between bg-[#080d18] border-2 border-[#2a3b5c] px-3 py-2 cursor-pointer hover:border-[#38bdf8]">
                        <span className="font-pixel text-[7.5px] text-white">ACCENT</span>
                        <input
                          type="color"
                          value={customization.accentHex}
                          onChange={(e) => patch({ accentHex: e.target.value })}
                          className="w-7 h-5 bg-transparent border-0 cursor-pointer"
                          data-testid="custom-accent-picker"
                        />
                      </label>
                    </SettingTooltip>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 pt-1">
                    {CUSTOM_PAINT_SWATCHES.map((swatch) => {
                      const active =
                        customization.paintHex.toLowerCase() === swatch.hex.toLowerCase();
                      return (
                        <SettingTooltip key={swatch.name} text={`Preset Paint: ${swatch.name}`}>
                          <button
                            type="button"
                            onClick={() =>
                              patch({ paintHex: swatch.hex, accentHex: swatch.accent })
                            }
                            className={`w-full h-8 border-2 relative ${
                              active
                                ? 'border-white scale-[1.03]'
                                : 'border-[#25344f] hover:border-slate-300'
                            }`}
                            style={{ backgroundColor: swatch.hex }}
                            aria-label={swatch.name}
                          >
                            <span
                              className="absolute bottom-0 right-0 w-2.5 h-2.5"
                              style={{ backgroundColor: swatch.accent }}
                            />
                          </button>
                        </SettingTooltip>
                      );
                    })}
                  </div>
                </div>

                {/* Window Tint */}
                <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
                  <span className="block font-pixel text-[8px] text-cyan-300">WINDOW TINT</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {WINDOW_OPTIONS.map((opt) => (
                      <SettingTooltip key={opt.id} text={opt.tip}>
                        <button
                          type="button"
                          onClick={() => patch({ windowTint: opt.id })}
                          className={`w-full py-2.5 px-1.5 border-2 font-pixel text-[6.5px] ${
                            customization.windowTint === opt.id
                              ? 'border-cyan-400 bg-[#102638] text-cyan-200'
                              : 'border-[#222f4a] bg-[#090e1a] text-slate-300 hover:border-slate-500'
                          }`}
                          data-testid={`window-tint-${opt.id}`}
                        >
                          {opt.label}
                        </button>
                      </SettingTooltip>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* BUILDER 3: STANCE / RIDE HEIGHT */}
            {tab === 'builder' && builderSub === 'stance' && (
              <div className="space-y-4">
                <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2.5">
                  <span className="block font-pixel text-[8px] text-purple-300">
                    RIDE HEIGHT STANCE
                  </span>
                  <div className="space-y-2">
                    {STANCE_OPTIONS.map((opt) => (
                      <SettingTooltip key={opt.id} text={opt.tip}>
                        <button
                          type="button"
                          onClick={() => patch({ stance: opt.id })}
                          className={`w-full p-3 border-2 text-left transition-colors ${
                            customization.stance === opt.id
                              ? 'border-purple-400 bg-[#26143d] text-white'
                              : 'border-[#222f4a] bg-[#090e1a] text-slate-300 hover:border-slate-500'
                          }`}
                          data-testid={`stance-btn-${opt.id}`}
                        >
                          <div className="font-pixel text-[8px]">{opt.label}</div>
                          <div className="font-retro text-[14px] text-slate-400 mt-0.5 leading-tight">
                            {opt.desc}
                          </div>
                        </button>
                      </SettingTooltip>
                    ))}
                  </div>
                </div>

                {/* Quick Live Fine Ride Height Slider right here too */}
                <SettingTooltip text="Fine-tune your exact ride height in real time on the 3D showroom turntable.">
                  <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-pixel text-[7.5px] text-cyan-300">
                        FINE COILOVER HEIGHT
                      </span>
                      <span className="font-pixel text-[8px] text-[#fde047] tabular-nums">
                        {activeSliders.rideHeight}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={activeSliders.rideHeight}
                      onChange={(e) => patchSlider('rideHeight', Number(e.target.value))}
                      className="w-full accent-purple-400 cursor-pointer h-2 bg-[#060912]"
                    />
                    <div className="flex items-center justify-between font-pixel text-[6px] text-slate-400">
                      <span>SLAMMED LOW</span>
                      <span>RAISED STREET</span>
                    </div>
                  </div>
                </SettingTooltip>

                {/* Device 3D Model Cache Reset / Reload */}
                <SettingTooltip text="Deletes all locally saved 3D .glb car models on this device and re-downloads fresh copies.">
                  <div className="bg-[#0e1525] border border-[#24324d] p-2.5 space-y-1.5">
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
                        data-testid="reload-models-btn"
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
            )}

            {/* BUILDER 4: 360° UNDERGLOW, HEADLIGHTS & EXHAUST FLAMES */}
            {tab === 'builder' && builderSub === 'lights' && (
              <div className="space-y-4">
                <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-pixel text-[8px] text-[#38bdf8]">
                      360° FULL-CAR NEON UNDERGLOW
                    </span>
                    <SettingTooltip text="Turns full-car 360° neon underglow ON or OFF while keeping your chosen neon color saved.">
                      <button
                        type="button"
                        data-testid="garage-underglow-toggle"
                        onClick={() => {
                          const isOn = customization.underglowHex !== 'none';
                          if (isOn) {
                            patch({ underglowHex: 'none', interiorNeonOn: false });
                          } else {
                            const restored = lastUnderglowHexRef.current || '#38bdf8';
                            patch({
                              underglowHex: restored,
                              interiorNeonHex: restored,
                              interiorNeonOn: true,
                            });
                          }
                        }}
                        className={`px-2.5 py-1 border-2 font-pixel text-[6.5px] ${
                          customization.underglowHex !== 'none'
                            ? 'border-cyan-400 bg-[#102944] text-cyan-200'
                            : 'border-[#25344f] bg-[#090e1a] text-slate-400 hover:text-white'
                        }`}
                      >
                        UNDERGLOW: {customization.underglowHex !== 'none' ? 'ON' : 'OFF'}
                      </button>
                    </SettingTooltip>
                  </div>
                  <div className="grid grid-cols-7 gap-1.5" data-testid="underglow-swatches">
                    {UNDERGLOW_SWATCHES.map((u) => {
                      const active = customization.underglowHex === u.hex;
                      return (
                        <SettingTooltip
                          key={u.name}
                          text={
                            u.hex === 'none'
                              ? 'Turns off the neon underglow tubes under your car.'
                              : `Equips full-perimeter ${u.name} neon tubes & road glow under all four sides of your car.`
                          }
                        >
                          <button
                            type="button"
                            onClick={() =>
                              patch({
                                underglowHex: u.hex,
                                interiorNeonHex:
                                  u.hex === 'none' ? customization.interiorNeonHex : u.hex,
                                interiorNeonOn: u.hex !== 'none',
                              })
                            }
                            data-testid={`underglow-${u.name.toLowerCase().replace(/\s+/g, '-')}`}
                            className={`w-full h-9 border-2 flex items-center justify-center font-pixel text-[6.5px] ${
                              active ? 'border-white scale-105' : 'border-[#25344f]'
                            }`}
                            style={{
                              backgroundColor: u.hex === 'none' ? '#090e1a' : u.hex,
                              color: u.hex === 'none' ? '#94a3b8' : '#050811',
                            }}
                          >
                            {u.hex === 'none' ? 'OFF' : ''}
                          </button>
                        </SettingTooltip>
                      );
                    })}
                  </div>
                  <SettingTooltip text="Pick any custom hex neon color for your full-car 360° underglow kit.">
                    <label className="flex items-center justify-between bg-[#080d18] border-2 border-[#2a3b5c] px-3 py-2 cursor-pointer hover:border-[#38bdf8]">
                      <span className="font-pixel text-[7px] text-white">CUSTOM UNDERGLOW HEX</span>
                      <input
                        type="color"
                        value={
                          customization.underglowHex === 'none'
                            ? '#38bdf8'
                            : customization.underglowHex
                        }
                        onChange={(e) =>
                          patch({
                            underglowHex: e.target.value,
                            interiorNeonHex: e.target.value,
                            interiorNeonOn: true,
                          })
                        }
                        className="w-7 h-5 bg-transparent border-0 cursor-pointer"
                        data-testid="custom-underglow-picker"
                      />
                    </label>
                  </SettingTooltip>
                  <SettingTooltip text="Toggles front lower fog lamps on or off for your garage build.">
                    <button
                      type="button"
                      onClick={() => patch({ fogLightsOn: !customization.fogLightsOn })}
                      className={`w-full py-2 border-2 font-pixel text-[7px] ${
                        customization.fogLightsOn
                          ? 'border-amber-400 bg-[#2b200d] text-amber-200'
                          : 'border-[#222f4a] bg-[#090e1a] text-slate-400'
                      }`}
                    >
                      FRONT FOG LIGHTS: {customization.fogLightsOn ? 'ON' : 'OFF'}
                    </button>
                  </SettingTooltip>
                </div>

                <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
                  <span className="block font-pixel text-[8px] text-amber-300">HEADLIGHT TINT</span>
                  <div className="grid grid-cols-2 gap-2">
                    {HEADLIGHT_OPTIONS.map((opt) => (
                      <SettingTooltip key={opt.id} text={opt.tip}>
                        <button
                          type="button"
                          onClick={() => patch({ headlightTint: opt.id })}
                          className={`w-full py-2 px-2 border-2 font-pixel text-[7px] flex items-center justify-center gap-2 ${
                            customization.headlightTint === opt.id
                              ? 'border-white bg-[#172138] text-white'
                              : 'border-[#222f4a] bg-[#090e1a] text-slate-300'
                          }`}
                        >
                          <span className="w-3 h-3 shrink-0" style={{ backgroundColor: opt.hex }} />
                          {opt.label}
                        </button>
                      </SettingTooltip>
                    ))}
                  </div>
                </div>

                <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
                  <span className="block font-pixel text-[8px] text-[#f97316]">
                    EXHAUST &amp; NOS BACKFIRE FLAMES
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {FLAME_OPTIONS.map((opt) => (
                      <SettingTooltip key={opt.id} text={opt.tip}>
                        <button
                          type="button"
                          onClick={() => patch({ flameColor: opt.id })}
                          className={`w-full py-2 px-2 border-2 font-pixel text-[7px] flex items-center justify-center gap-2 ${
                            customization.flameColor === opt.id
                              ? 'border-white bg-[#172138] text-white'
                              : 'border-[#222f4a] bg-[#090e1a] text-slate-300'
                          }`}
                        >
                          <span className="w-2.5 h-2.5 shrink-0" style={{ backgroundColor: opt.hex }} />
                          {opt.label}
                        </button>
                      </SettingTooltip>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: TUNING */}
            {tab === 'tuning' && (
              <>
                {forceStock && (
                  <div className="bg-amber-950/90 border-2 border-amber-400 p-2.5 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="font-retro text-[14px] text-amber-100 leading-tight">
                      Lobby Host set <strong>STOCK ONLY</strong> — tunes are saved for tuned lobbies,
                      but this match runs equal OEM stock physics!
                    </span>
                  </div>
                )}

                <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-pixel text-[8px] text-purple-300">
                      DRIVETRAIN SWAP (AWD vs RWD)
                    </span>
                    <span className="font-retro text-[13px] text-slate-400">SET BEFORE RACE</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <SettingTooltip text="AWD sends power to all four wheels for harder launches, wet-road stability, and planted high-speed exits.">
                      <button
                        type="button"
                        onClick={() => patch({ drivetrain: 'AWD' })}
                        className={`w-full p-2.5 border-2 text-left ${
                          customization.drivetrain === 'AWD'
                            ? 'border-cyan-400 bg-[#102638] text-white'
                            : 'border-[#222f4a] bg-[#090e1a] text-slate-400 hover:text-white'
                        }`}
                      >
                        <div className="font-pixel text-[8px] text-cyan-300">AWD (ALL-WHEEL)</div>
                        <div className="font-retro text-[13.5px] leading-tight mt-1 text-slate-200">
                          +Launch Accel &amp; Wet Grip. Minimal wheelspin &amp; planted exits.
                        </div>
                      </button>
                    </SettingTooltip>
                    <SettingTooltip text="RWD reduces drivetrain loss for +3 MPH higher top speed, faster NOS build, and wider drift angles.">
                      <button
                        type="button"
                        onClick={() => patch({ drivetrain: 'RWD' })}
                        className={`w-full p-2.5 border-2 text-left ${
                          customization.drivetrain === 'RWD'
                            ? 'border-purple-400 bg-[#26143d] text-white'
                            : 'border-[#222f4a] bg-[#090e1a] text-slate-400 hover:text-white'
                        }`}
                      >
                        <div className="font-pixel text-[8px] text-purple-300">RWD (REAR-WHEEL)</div>
                        <div className="font-retro text-[13.5px] leading-tight mt-1 text-slate-200">
                          +3 MPH Top Speed &amp; faster NOS charge. Looser drift tail angles.
                        </div>
                      </button>
                    </SettingTooltip>
                  </div>
                </div>

                {tuningSub === 'sliders' && (
                  <div className="space-y-2.5" data-testid="forza-sliders-section">
                    <div className="flex items-center justify-between">
                      <span className="font-pixel text-[8px] text-[#fde047]">
                        FORZA-STYLE FINE TUNING
                      </span>
                      <button
                        type="button"
                        onClick={resetSliders}
                        className="pixel-btn px-2 py-1 font-pixel text-[6.5px] text-slate-300 hover:text-white"
                      >
                        RESET SLIDERS
                      </button>
                    </div>
                    {FORZA_SLIDER_DEFS.map((def) => {
                      const val = activeSliders[def.key];
                      return (
                        <SettingTooltip key={String(def.key)} text={def.effectHint}>
                          <div className="bg-[#0d1424] border border-[#22304c] p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="font-pixel text-[7.5px] text-white">{def.label}</span>
                              <span className="font-pixel text-[8px] text-[#38bdf8] tabular-nums">
                                {val}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={val}
                              onChange={(e) => patchSlider(def.key, Number(e.target.value))}
                              className="w-full accent-[#38bdf8] cursor-pointer h-2 bg-[#060912]"
                              data-testid={`slider-${String(def.key)}`}
                            />
                            <div className="flex items-center justify-between font-pixel text-[6px] text-slate-400">
                              <span>{def.leftLabel}</span>
                              <span>{def.rightLabel}</span>
                            </div>
                          </div>
                        </SettingTooltip>
                      );
                    })}
                  </div>
                )}

                {tuningSub === 'parts' && (
                  <div className="space-y-3">
                    {renderTuningGroup('ENGINE & TURBO', 'engine', ENGINE_OPTIONS)}
                    {renderTuningGroup('SUSPENSION & COILOVERS', 'suspension', SUSPENSION_OPTIONS)}
                    {renderTuningGroup('TIRE COMPOUND', 'tires', TIRE_OPTIONS)}
                    {renderTuningGroup('AERO PACKAGE', 'aero', AERO_OPTIONS)}
                    {renderTuningGroup('BRAKE SYSTEM', 'brakes', BRAKE_OPTIONS)}
                    {renderTuningGroup('CHASSIS WEIGHT', 'weight', WEIGHT_OPTIONS)}
                  </div>
                )}
              </>
            )}

            {/* TAB 3: GRAPHICS */}
            {tab === 'graphics' && (
              <div className="space-y-3.5" data-testid="garage-graphics-panel">
                <SettingTooltip text="Reduces eye strain instantly: forces crisp Native resolution (no pixelation), removes CRT scanlines, pushes fog further back, brightens distant taillights, and calms speed flash & FOV zoom.">
                  <div className="bg-[#09151d] border-2 border-[#233a44] p-3 flex items-center justify-between gap-3">
                    <div>
                      <span className="flex items-center gap-1.5 font-pixel text-[8px] text-emerald-300">
                        <Eye className="w-3.5 h-3.5" />
                        EYE STRAIN COMFORT MODE
                      </span>
                      <span className="font-retro text-[13.5px] text-slate-300 block mt-0.5">
                        Turns off pixelation &amp; CRT scanlines, boosts far traffic clarity &amp; calms FOV
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="garage-toggle-eye-comfort"
                      onClick={() => onGraphicsChange({ eyeComfortMode: !Boolean(graphics.eyeComfortMode) })}
                      className={`px-3.5 py-2 border-2 font-pixel text-[7px] shrink-0 ${
                        graphics.eyeComfortMode
                          ? 'border-emerald-400 bg-emerald-950/90 text-emerald-200'
                          : 'border-[#24324d] bg-[#090e1a] text-slate-300 hover:border-emerald-400/60 hover:text-white'
                      }`}
                    >
                      {graphics.eyeComfortMode ? 'COMFORT ON' : 'OFF'}
                    </button>
                  </div>
                </SettingTooltip>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <SettingTooltip text="Enables hardware WebGL Multi-Sample Anti-Aliasing (MSAA) to eliminate jagged edge shimmer on thin guardrails and far cars.">
                    <div className="bg-[#0d1424] border border-[#22304c] p-3 flex items-center justify-between gap-2">
                      <div>
                        <span className="block font-pixel text-[7px] text-cyan-300">
                          WEBGL ANTI-ALIASING
                        </span>
                        <span className="font-retro text-[13px] text-slate-400 block">
                          Hardware MSAA edge smoothing
                        </span>
                      </div>
                      <button
                        type="button"
                        data-testid="garage-toggle-antialiasing"
                        onClick={() => onGraphicsChange({ antialiasing: !Boolean(graphics.antialiasing) })}
                        className={`px-3 py-1.5 border-2 font-pixel text-[6.5px] shrink-0 ${
                          graphics.antialiasing
                            ? 'border-cyan-400 bg-[#102b44] text-cyan-200'
                            : 'border-[#24324d] bg-[#090e1a] text-slate-300 hover:text-white'
                        }`}
                      >
                        {graphics.antialiasing ? 'MSAA ON' : 'OFF'}
                      </button>
                    </div>
                  </SettingTooltip>
                  <SettingTooltip text="Hides leaderboard, score banners, and clutter pills during driving (toggle anytime with [H]).">
                    <div className="bg-[#0d1424] border border-[#22304c] p-3 flex items-center justify-between gap-2">
                      <div>
                        <span className="block font-pixel text-[7px] text-amber-300">
                          MINIMAL CLEAN HUD [H]
                        </span>
                        <span className="font-retro text-[13px] text-slate-400 block">
                          Clean night-highway view
                        </span>
                      </div>
                      <button
                        type="button"
                        data-testid="garage-toggle-minimal-hud"
                        onClick={() => onGraphicsChange({ minimalHud: !Boolean(graphics.minimalHud) })}
                        className={`px-3 py-1.5 border-2 font-pixel text-[6.5px] shrink-0 ${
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
                <SettingTooltip text="Controls the internal rendering sharpness. 16-Bit gives a retro look & highest FPS; 1080P FHD & Native match your display without pixelation.">
                  <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
                    <div>
                      <span className="block font-pixel text-[8px] text-cyan-300">
                        RENDER RESOLUTION
                      </span>
                      <span className="font-retro text-[13.5px] text-slate-400">
                        Choose retro pixel look, 1080P Full HD, or Native screen resolution
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {(
                        [
                          { id: '16bit', label: '16-BIT' },
                          { id: '32bit', label: '32-BIT' },
                          { id: 'crisp', label: '768P HD' },
                          { id: 'fhd', label: '1080P FHD' },
                          { id: 'native', label: 'NATIVE' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onGraphicsChange({ resolution: opt.id })}
                          className={`py-2.5 border-2 font-pixel text-[6px] ${
                            graphics.resolution === opt.id
                              ? 'border-[#38bdf8] bg-[#162847] text-white'
                              : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </SettingTooltip>

                <SettingTooltip text="Sets how far down the expressway skyline buildings, bridges, and oncoming cars remain visible.">
                  <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
                    <div>
                      <span className="block font-pixel text-[8px] text-amber-300">
                        HIGHWAY VIEW DISTANCE
                      </span>
                      <span className="font-retro text-[13.5px] text-slate-400">
                        Controls skyline horizon &amp; distant traffic draw range
                      </span>
                    </div>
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
                          className={`py-2.5 border-2 font-pixel text-[7px] ${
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

                <SettingTooltip text="Adjusts the intensity of speed lines and screen bloom when boosting with NOS.">
                  <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
                    <div>
                      <span className="block font-pixel text-[8px] text-purple-300">
                        NOS BOOST SCREEN VFX
                      </span>
                      <span className="font-retro text-[13.5px] text-slate-400">
                        Intensity of high-speed warp streaks &amp; chromatic flash
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'subtle', label: 'SUBTLE' },
                          { id: 'arcade', label: 'ARCADE' },
                          { id: 'overdrive', label: 'OVERDRIVE' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onGraphicsChange({ boostVfx: opt.id })}
                          className={`py-2.5 border-2 font-pixel text-[7px] ${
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

                <div className="grid grid-cols-2 gap-2">
                  <SettingTooltip text="Controls wet road specular shine and neon reflections on rainy highways.">
                    <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
                      <span className="block font-pixel text-[7px] text-emerald-300">
                        WET REFLECTIONS
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['low', 'high'] as const).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => onGraphicsChange({ reflections: r })}
                            className={`py-2 border-2 font-pixel text-[7px] uppercase ${
                              graphics.reflections === r
                                ? 'border-emerald-400 bg-[#102e24] text-emerald-200'
                                : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>
                  </SettingTooltip>
                  <SettingTooltip text="Sets rain spray, tire smoke, and scrape spark particle density.">
                    <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
                      <span className="block font-pixel text-[7px] text-cyan-300">
                        SPRAY &amp; SPARKS
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(['low', 'medium', 'high'] as const).map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => onGraphicsChange({ particles: p })}
                            className={`py-2 border-2 font-pixel text-[6.5px] uppercase ${
                              graphics.particles === p
                                ? 'border-cyan-400 bg-[#102638] text-cyan-200'
                                : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                            }`}
                          >
                            {p === 'medium' ? 'MED' : p}
                          </button>
                        ))}
                      </div>
                    </div>
                  </SettingTooltip>
                </div>

                <SettingTooltip text="Shows or hides the transparent first-person windshield blind-spot heads-up display.">
                  <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
                    <div>
                      <span className="block font-pixel text-[8px] text-emerald-300">
                        WINDSHIELD BLIND-SPOT HUD
                      </span>
                      <span className="font-retro text-[13.5px] text-slate-400">
                        First-person transparent windshield turn-safety display
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="garage-windshield-hud-on"
                        onClick={() => onGraphicsChange({ windshieldHud: true })}
                        className={`py-2 border-2 font-pixel text-[7px] ${
                          graphics.windshieldHud !== false
                            ? 'border-emerald-400 bg-[#102e24] text-emerald-200'
                            : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                        }`}
                      >
                        HUD ON
                      </button>
                      <button
                        type="button"
                        data-testid="garage-windshield-hud-off"
                        onClick={() => onGraphicsChange({ windshieldHud: false })}
                        className={`py-2 border-2 font-pixel text-[7px] ${
                          graphics.windshieldHud === false
                            ? 'border-slate-400 bg-[#1b2333] text-white'
                            : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                        }`}
                      >
                        HUD OFF
                      </button>
                    </div>
                  </div>
                </SettingTooltip>

                <SettingTooltip text="Turns exterior rain streaks and tire rain spray on or off for your screen only (works for every player in any party). Rain is always disabled in first person.">
                  <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
                    <div>
                      <span className="block font-pixel text-[8px] text-cyan-300">
                        RAIN EFFECTS (YOUR PC)
                      </span>
                      <span className="font-retro text-[13.5px] text-slate-400">
                        Toggle exterior rain on or off anytime · works for all party members
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="garage-rain-on"
                        onClick={() => onGraphicsChange({ rainEffects: true })}
                        className={`py-2 border-2 font-pixel text-[7px] ${
                          graphics.rainEffects !== false
                            ? 'border-cyan-400 bg-[#0e263b] text-cyan-100'
                            : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                        }`}
                      >
                        RAIN ON
                      </button>
                      <button
                        type="button"
                        data-testid="garage-rain-off"
                        onClick={() => onGraphicsChange({ rainEffects: false })}
                        className={`py-2 border-2 font-pixel text-[7px] ${
                          graphics.rainEffects === false
                            ? 'border-slate-400 bg-[#1b2333] text-white'
                            : 'border-[#24324d] bg-[#090e1a] text-slate-300'
                        }`}
                      >
                        RAIN OFF
                      </button>
                    </div>
                  </div>
                </SettingTooltip>

                <SettingTooltip text="Caps or unlocks your rendering frame rate from 30 up to 165 FPS without affecting driving speed.">
                  <div className="bg-[#0d1424] border border-[#22304c] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="block font-pixel text-[8px] text-emerald-300">
                          FRAME RATE LIMIT (MAX FPS)
                        </span>
                        <span className="font-retro text-[13.5px] text-slate-400">
                          Cap render rate or unlock up to 165 FPS · physics stays real-time
                        </span>
                      </div>
                      <span
                        className="px-2 py-1 border border-emerald-400/70 bg-[#0b261d] font-pixel text-[8px] text-emerald-200"
                        data-testid="garage-max-fps-value"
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
                      data-testid="garage-max-fps-slider"
                      onChange={(e) =>
                        onGraphicsChange({
                          maxFps: Math.max(30, Math.min(165, Number(e.target.value))),
                        })
                      }
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                    <div className="flex items-center justify-between font-pixel text-[5.5px] text-slate-400">
                      {[30, 60, 120, 144, 165].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => onGraphicsChange({ maxFps: preset })}
                          className={`px-1.5 py-0.5 border ${
                            (graphics.maxFps ?? 165) === preset
                              ? 'border-emerald-400 text-emerald-200 bg-[#0b261d]'
                              : 'border-[#22304c] text-slate-400 hover:text-white'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                </SettingTooltip>

                {/* Device 3D Model Cache Reset / Reload */}
                <SettingTooltip text="Deletes all locally saved 3D .glb car models on this device and re-downloads fresh copies.">
                  <div className="bg-[#0e1525] border border-[#24324d] p-2.5 space-y-1.5">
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
                        data-testid="reload-models-btn"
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
            )}
          </div>

          {/* Footer */}
          <div className="p-3 border-t-2 border-[#1f2c46] bg-[#0d1426] flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="pixel-btn px-4 py-2.5 font-pixel text-[8px] text-slate-200"
            >
              SAVE
            </button>
            <button
              type="button"
              onClick={onDriveNow}
              className="pixel-btn pixel-btn-primary flex-1 py-2.5 font-pixel text-[9px] text-white flex items-center justify-center gap-2"
              data-testid="garage-primary-action-btn"
            >
              {inPartyLobby ? (
                <>
                  <Users className="w-3.5 h-3.5" />
                  RETURN TO PARTY LOBBY
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  TEST DRIVE BUILD
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
