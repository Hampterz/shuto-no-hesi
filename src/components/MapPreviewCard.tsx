import React from 'react';
import { MAP_PRESETS, MapId } from '../game/types';

interface MapPreviewCardProps {
  mapId: MapId;
}

const ROUTE_SVGS: Record<MapId, React.ReactNode> = {
  shuto_c1: (
    <svg viewBox="0 0 180 78" className="w-full h-full">
      {/* Neon cityscape silhouette */}
      <rect x="0" y="50" width="180" height="28" fill="#070c18" opacity="0.7" />
      <rect x="8" y="28" width="12" height="24" fill="#16233d" />
      <rect x="24" y="18" width="14" height="34" fill="#1b2b4a" />
      <rect x="44" y="30" width="11" height="22" fill="#152138" />
      <rect x="128" y="22" width="14" height="30" fill="#1b2b4a" />
      <rect x="148" y="14" width="18" height="38" fill="#152138" />
      {/* Underpass cross road */}
      <line x1="25" y1="62" x2="155" y2="48" stroke="#f97316" strokeWidth="2.5" strokeDasharray="4 3" opacity="0.65" />
      {/* Winding Shuto C1 Loop */}
      <path
        d="M 12 66 C 48 64, 52 34, 88 36 C 122 38, 118 16, 168 18"
        fill="none"
        stroke="#0ea5e9"
        strokeWidth="7"
        strokeLinecap="round"
        opacity="0.3"
      />
      <path
        d="M 12 66 C 48 64, 52 34, 88 36 C 122 38, 118 16, 168 18"
        fill="none"
        stroke="#38bdf8"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* Tunnel & Pinch Markers */}
      <rect x="74" y="29" width="26" height="12" rx="2" fill="#0f172a" stroke="#facc15" strokeWidth="1.2" />
      <text x="87" y="38" textAnchor="middle" fill="#facc15" fontSize="6" fontFamily="monospace">
        C1
      </text>
    </svg>
  ),
  wangan_bayshore: (
    <svg viewBox="0 0 180 78" className="w-full h-full">
      {/* Tokyo Bay waterfront & Rainbow Bridge pylons */}
      <rect x="0" y="54" width="180" height="24" fill="#0a192f" opacity="0.85" />
      <line x1="0" y1="54" x2="180" y2="54" stroke="#38bdf8" strokeWidth="1" opacity="0.5" />
      {/* Suspension towers */}
      <rect x="58" y="14" width="5" height="44" fill="#e2e8f0" />
      <rect x="118" y="14" width="5" height="44" fill="#e2e8f0" />
      <path d="M 16 52 Q 60 12 90 42 Q 120 12 166 52" fill="none" stroke="#f472b6" strokeWidth="1.4" opacity="0.85" />
      {/* Wide high-speed 5-lane straight */}
      <path d="M 10 52 L 170 46" fill="none" stroke="#f97316" strokeWidth="8" opacity="0.28" />
      <path d="M 10 52 L 170 46" fill="none" stroke="#fb923c" strokeWidth="3.5" />
      <line x1="18" y1="51.5" x2="162" y2="46.5" stroke="#fff" strokeWidth="1" strokeDasharray="5 4" opacity="0.8" />
    </svg>
  ),
  rainbow_flyover: (
    <svg viewBox="0 0 180 78" className="w-full h-full">
      {/* Lower expressway deck running UNDERNEATH */}
      <path d="M 12 62 L 168 58" fill="none" stroke="#475569" strokeWidth="6" />
      <path d="M 18 62 L 162 58" fill="none" stroke="#fde047" strokeWidth="1.2" strokeDasharray="4 4" />
      {/* Elevated soaring flyover crest OVER lower road */}
      <path
        d="M 10 58 C 46 58, 56 16, 92 16 C 128 16, 134 46, 170 24"
        fill="none"
        stroke="#a855f7"
        strokeWidth="8"
        strokeLinecap="round"
        opacity="0.32"
      />
      <path
        d="M 10 58 C 46 58, 56 16, 92 16 C 128 16, 134 46, 170 24"
        fill="none"
        stroke="#c084fc"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      {/* Support pillars */}
      <line x1="66" y1="24" x2="66" y2="62" stroke="#94a3b8" strokeWidth="2" />
      <line x1="114" y1="24" x2="114" y2="60" stroke="#94a3b8" strokeWidth="2" />
    </svg>
  ),
  yokohane_tunnels: (
    <svg viewBox="0 0 180 78" className="w-full h-full">
      {/* Glowing underground neon tube arches */}
      <rect x="28" y="14" width="124" height="46" rx="10" fill="#071a1c" stroke="#10b981" strokeWidth="1.5" />
      <line x1="48" y1="16" x2="48" y2="58" stroke="#38bdf8" strokeWidth="1.4" opacity="0.55" />
      <line x1="90" y1="16" x2="90" y2="58" stroke="#f59e0b" strokeWidth="1.4" opacity="0.55" />
      <line x1="132" y1="16" x2="132" y2="58" stroke="#38bdf8" strokeWidth="1.4" opacity="0.55" />
      {/* Tight technical S-curve through tunnel */}
      <path
        d="M 10 56 C 48 56, 62 24, 92 38 C 122 52, 136 22, 170 28"
        fill="none"
        stroke="#4ade80"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      {/* ETC Toll gate arch */}
      <rect x="136" y="20" width="10" height="16" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.2" />
    </svg>
  ),
  all_in_one: (
    <svg viewBox="0 0 180 78" className="w-full h-full">
      {/* Multi-district grand tour loop connecting all 4 sectors */}
      <circle cx="32" cy="48" r="14" fill="#38bdf8" opacity="0.14" />
      <circle cx="74" cy="24" r="14" fill="#f97316" opacity="0.14" />
      <circle cx="116" cy="50" r="14" fill="#a855f7" opacity="0.14" />
      <circle cx="150" cy="26" r="14" fill="#4ade80" opacity="0.14" />
      <path
        d="M 14 54 C 36 58, 50 22, 74 24 C 98 26, 94 54, 118 50 C 138 46, 140 22, 168 24"
        fill="none"
        stroke="#fde047"
        strokeWidth="7"
        strokeLinecap="round"
        opacity="0.25"
      />
      <path
        d="M 14 54 C 36 58, 50 22, 74 24 C 98 26, 94 54, 118 50 C 138 46, 140 22, 168 24"
        fill="none"
        stroke="#fde047"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="32" cy="48" r="3" fill="#38bdf8" />
      <circle cx="74" cy="24" r="3" fill="#f97316" />
      <circle cx="116" cy="50" r="3" fill="#a855f7" />
      <circle cx="150" cy="26" r="3" fill="#4ade80" />
    </svg>
  ),
};

export const MapPreviewCard: React.FC<MapPreviewCardProps> = ({ mapId }) => {
  const meta = MAP_PRESETS[mapId] ?? MAP_PRESETS.shuto_c1;

  return (
    <div
      className="border-2 border-[#2a3b5c] bg-[#080d18] p-2.5 flex flex-col sm:flex-row gap-2.5 items-center"
      data-testid="map-preview-card"
    >
      {/* Stylized Route & District Visual Preview */}
      <div
        className="w-full sm:w-[172px] h-[76px] shrink-0 border border-[#2a3b5c] relative overflow-hidden"
        style={{
          background: `linear-gradient(180deg, ${meta.skyTop} 0%, ${meta.skyBottom} 100%)`,
        }}
      >
        {ROUTE_SVGS[mapId]}
        <span
          className="absolute top-1 left-1 px-1.5 py-0.5 font-pixel text-[5.5px] bg-[#060912]/90 border"
          style={{ borderColor: meta.accent, color: meta.accent }}
        >
          {meta.shortLabel}
        </span>
      </div>

      {/* District Intel & Highlights */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="font-pixel text-[8px] text-white truncate">{meta.label}</span>
        </div>
        <p className="font-retro text-[13.5px] text-slate-300 leading-tight mt-0.5">
          {meta.description}
        </p>
        <div className="flex flex-wrap gap-1 mt-1.5">
          {meta.highlights.map((tag) => (
            <span
              key={tag}
              className="px-1.5 py-0.5 bg-[#0e1628] border border-[#273859] font-pixel text-[5.5px] text-cyan-200"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};
