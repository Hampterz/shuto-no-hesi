import React from 'react';
import { FlowTier, kmhToMph } from '../game/types';

interface PixelTachometerProps {
  speedKmh: number;
  rpm: number;
  gear: number;
  nos: number;
  maxNos: number;
  flowTier: FlowTier;
  isBoosting: boolean;
  engineTemp?: number;
  nosOverheated?: boolean;
  turboBoostPsi?: number;
  empDisabledTimer?: number;
}

/**
 * Chunky retro arcade pixel speedometer + analog tachometer dial + gear indicator
 * + NOS/Overcharge bar + compact Engine Temp & Turbo Boost PSI gauges.
 */
export const PixelTachometer: React.FC<PixelTachometerProps> = ({
  speedKmh,
  rpm,
  gear,
  nos,
  maxNos,
  flowTier,
  isBoosting,
  engineTemp = 82,
  nosOverheated = false,
  turboBoostPsi = 0,
  empDisabledTimer = 0,
}) => {
  const clampedRpm = Math.max(0, Math.min(9.5, rpm));
  const startDeg = 138;
  const sweepDeg = 252;
  const needleDeg = startDeg + (clampedRpm / 9.5) * sweepDeg;
  const rad = (needleDeg * Math.PI) / 180;
  const cx = 92;
  const cy = 92;
  const needleX = cx + Math.cos(rad) * 58;
  const needleY = cy + Math.sin(rad) * 58;

  const ticks = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const nosPct = Math.max(0, Math.min(100, Math.round(nos)));
  const overPct = Math.max(0, Math.min(50, Math.round(nos - 100)));
  const hasOverchargeCap = maxNos > 100;
  const isOvercharged = nos > 100.5;
  const isOverdrive = flowTier >= 3;
  const displayMph = kmhToMph(speedKmh);
  const roundedTemp = Math.round(engineTemp);
  const tempFrac = Math.max(0, Math.min(1, (engineTemp - 72) / 56));
  const tempColor =
    nosOverheated || engineTemp >= 112
      ? '#f43f5e'
      : engineTemp >= 100
        ? '#f59e0b'
        : '#34d399';
  const empLocked = empDisabledTimer > 0.05;

  return (
    <div
      className="flex flex-col items-end gap-1.5 select-none"
      data-testid="speedometer-cluster"
    >
      <div className="relative flex items-end gap-2">
        {/* Left side compact TURBO + TEMP + GEAR + NOS stack (Hazard button removed) */}
        <div className="flex flex-col items-end gap-1 pb-1">
          {/* Turbo Boost PSI + Engine Temp compact bar */}
          <div className="flex items-center gap-1.5 bg-[#070b14]/82 border border-slate-700/80 px-2 py-0.5">
            <span className="font-pixel text-[6.5px] text-cyan-300 tabular-nums">
              {turboBoostPsi >= 0 ? `+${turboBoostPsi.toFixed(1)}` : turboBoostPsi.toFixed(1)} PSI
            </span>
            <span className="text-slate-600">|</span>
            <span
              className={`font-pixel text-[6.5px] tabular-nums ${
                nosOverheated ? 'text-rose-400 animate-pulse' : 'text-slate-200'
              }`}
              data-testid="hud-engine-temp"
            >
              {roundedTemp}°C
            </span>
          </div>

          {/* Engine Temp slim thermal bar */}
          <div className="w-28 h-1.5 bg-[#070b14]/85 border border-slate-600/80 overflow-hidden">
            <div
              className="h-full transition-[width] duration-100"
              style={{
                width: `${Math.max(8, Math.round(tempFrac * 100))}%`,
                backgroundColor: tempColor,
              }}
            />
          </div>

          {/* GEAR readout */}
          <div className="flex items-baseline gap-1.5 pixel-text-shadow">
            <span className="font-pixel text-[11px] text-slate-300 tracking-wider">GEAR</span>
            <span
              className="font-pixel text-[26px] leading-none text-white tabular-nums"
              data-testid="hud-gear"
            >
              {gear}
            </span>
          </div>

          {/* NOS Boost Bar (+ Overcharge extension / Overheat or EMP lockout visual) */}
          <div className="flex items-center gap-1.5">
            <span
              className={`font-pixel text-[10px] tracking-wider pixel-text-shadow-sm ${
                empLocked
                  ? 'text-sky-300 animate-pulse'
                  : nosOverheated
                    ? 'text-rose-400 animate-pulse'
                    : isBoosting
                      ? isOverdrive
                        ? 'text-[#22d3ee]'
                        : 'text-[#fde047]'
                      : isOvercharged
                        ? 'text-[#c084fc]'
                        : 'text-[#38bdf8]'
              }`}
            >
              {empLocked ? 'EMP' : nosOverheated ? 'HOT' : isOvercharged ? 'NOS+' : 'NOS'}
            </span>
            <div
              className={`h-4 bg-[#070b14]/90 border-2 p-[2px] flex gap-[2px] ${
                empLocked
                  ? 'w-28 border-sky-400'
                  : nosOverheated
                    ? 'w-28 border-rose-500'
                    : hasOverchargeCap
                      ? 'w-28 border-cyan-300/85'
                      : 'w-24 border-slate-400/80'
              }`}
              aria-label={`Nitro ${Math.round(nos)} of ${maxNos}`}
            >
              <div className="relative w-full h-full flex">
                <div
                  className="h-full transition-[width] duration-75"
                  style={{
                    width: `${hasOverchargeCap ? (nosPct / maxNos) * 100 : nosPct}%`,
                    backgroundColor: empLocked
                      ? '#38bdf8'
                      : nosOverheated
                        ? '#f43f5e'
                        : isBoosting
                          ? isOverdrive
                            ? '#22d3ee'
                            : '#fde047'
                          : '#38bdf8',
                    opacity: empLocked || nosOverheated ? 0.55 : 1,
                    boxShadow: isBoosting && !nosOverheated && !empLocked ? '0 0 8px #38bdf8' : 'none',
                  }}
                />
                {hasOverchargeCap && overPct > 0 && !nosOverheated && !empLocked && (
                  <div
                    className="h-full transition-[width] duration-75"
                    style={{
                      width: `${(overPct / maxNos) * 100}%`,
                      backgroundColor: '#c084fc',
                      boxShadow: '0 0 8px #a855f7',
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Analog Pixel Tachometer SVG + Embedded Digital Speedometer */}
        <div className="relative w-[166px] h-[160px] sm:w-[184px] sm:h-[176px]">
          <svg
            viewBox="0 0 184 176"
            className="w-full h-full overflow-visible"
            aria-label={`Speed ${displayMph} miles per hour`}
          >
            <circle
              cx={cx}
              cy={cy}
              r={78}
              fill="rgba(7, 11, 20, 0.86)"
              stroke="#cbd5e1"
              strokeWidth="4"
            />
            <circle
              cx={cx}
              cy={cy}
              r={72}
              fill="none"
              stroke="#1e293b"
              strokeWidth="2"
            />

            {/* Redline arc (7 to 9.5) */}
            {Array.from({ length: 16 }).map((_, idx) => {
              const frac = idx / 15;
              const deg = startDeg + ((7.0 + frac * 2.5) / 9.5) * sweepDeg;
              const r = (deg * Math.PI) / 180;
              const x1 = cx + Math.cos(r) * 60;
              const y1 = cy + Math.sin(r) * 60;
              const x2 = cx + Math.cos(r) * 71;
              const y2 = cy + Math.sin(r) * 71;
              return (
                <line
                  key={`red-${idx}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#ef4444"
                  strokeWidth="3.5"
                />
              );
            })}

            {/* Major RPM ticks & numbers 0..9 */}
            {ticks.map((t) => {
              const deg = startDeg + (t / 9.5) * sweepDeg;
              const r = (deg * Math.PI) / 180;
              const isRed = t >= 7;
              const x1 = cx + Math.cos(r) * 61;
              const y1 = cy + Math.sin(r) * 61;
              const x2 = cx + Math.cos(r) * 73;
              const y2 = cy + Math.sin(r) * 73;
              const tx = cx + Math.cos(r) * 48;
              const ty = cy + Math.sin(r) * 48 + 4;
              return (
                <g key={t}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={isRed ? '#f87171' : '#f8fafc'}
                    strokeWidth="3"
                  />
                  <text
                    x={tx}
                    y={ty}
                    textAnchor="middle"
                    fill={isRed ? '#f87171' : '#f1f5f9'}
                    fontSize="12"
                    fontFamily="'Silkscreen', monospace"
                    fontWeight="700"
                  >
                    {t}
                  </text>
                </g>
              );
            })}

            <text
              x={cx}
              y={cy - 18}
              textAnchor="middle"
              fill="#94a3b8"
              fontSize="8"
              fontFamily="'Silkscreen', monospace"
            >
              x1000 RPM
            </text>

            {/* Sweeping bright red tachometer needle */}
            <line
              x1={cx}
              y1={cy}
              x2={needleX}
              y2={needleY}
              stroke="#05070d"
              strokeWidth="7"
              strokeLinecap="square"
            />
            <line
              x1={cx}
              y1={cy}
              x2={needleX}
              y2={needleY}
              stroke={isBoosting ? '#fde047' : '#ef4444'}
              strokeWidth="4"
              strokeLinecap="square"
            />
            <circle cx={cx} cy={cy} r={8} fill="#1e293b" stroke="#e2e8f0" strokeWidth="2.5" />

            {/* Embedded Digital Speedometer Plate */}
            <rect
              x={cx - 44}
              y={cy + 26}
              width={88}
              height={36}
              fill="#050811"
              stroke="#475569"
              strokeWidth="2"
            />
            <text
              x={cx}
              y={cy + 50}
              textAnchor="middle"
              fill={isBoosting ? '#fde047' : '#ffffff'}
              fontSize="22"
              fontFamily="'Silkscreen', monospace"
              fontWeight="700"
              data-testid="hud-speed"
            >
              {displayMph}
            </text>
            <text
              x={cx}
              y={cy + 75}
              textAnchor="middle"
              fill="#cbd5e1"
              fontSize="10"
              fontFamily="'Silkscreen', monospace"
              fontWeight="700"
            >
              MPH
            </text>
          </svg>
        </div>
      </div>
    </div>
  );
};
