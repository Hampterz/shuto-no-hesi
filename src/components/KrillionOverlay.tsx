import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Heart, Send } from 'lucide-react';
import { KRILLION_ROUND_HEARTS, KRILLION_TIER_META } from '../game/krillion';
import { KrillionSyncState, KrillionTier } from '../game/types';

export interface KrillionFeedbackToast {
  ok: boolean;
  message: string;
  tier?: KrillionTier;
  points?: number;
}

interface KrillionOverlayProps {
  krillionState: KrillionSyncState;
  selfId: string;
  feedback: KrillionFeedbackToast | null;
  onTypingChange?: (text: string) => void;
  onSubmitAnswer: (answer: string) => void;
}

/** Crisp pixel-art red shrimp sitting on a coral rock pedestal */
const PixelShrimpPedestal: React.FC<{
  active: boolean;
  eliminated: boolean;
}> = ({ active, eliminated }) => (
  <div
    className={`relative flex flex-col items-center select-none transition-transform duration-200 ${
      active ? 'scale-110' : 'scale-95'
    } ${eliminated ? 'opacity-40 grayscale' : ''}`}
  >
    {active && (
      <div
        className="absolute -inset-2 rounded-full blur-md pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(251,113,133,0.42), transparent 70%)' }}
      />
    )}
    <svg
      width="54"
      height="46"
      viewBox="0 0 18 16"
      className="relative z-10"
      style={{ imageRendering: 'pixelated' }}
    >
      {/* Shrimp antennae */}
      <rect x="4" y="1" width="1" height="2" fill="#fb7185" />
      <rect x="5" y="0" width="2" height="1" fill="#fda4af" />
      {/* Shrimp curved body */}
      <rect x="6" y="2" width="4" height="2" fill="#f43f5e" />
      <rect x="10" y="3" width="2" height="3" fill="#e11d48" />
      <rect x="9" y="6" width="3" height="2" fill="#fb7185" />
      <rect x="6" y="7" width="3" height="2" fill="#f43f5e" />
      {/* Eye */}
      <rect x="6" y="2" width="1" height="1" fill="#0f172a" />
      {/* Tail fan */}
      <rect x="4" y="8" width="2" height="2" fill="#fda4af" />
      {/* Stone pedestal */}
      <rect x="2" y="10" width="14" height="2" fill={active ? '#334155' : '#475569'} />
      <rect x="1" y="12" width="16" height="3" fill="#1e293b" />
      <rect x="3" y="10" width="12" height="1" fill={active ? '#22d3ee' : '#64748b'} />
    </svg>
  </div>
);

/** Crisp pixel-art rotating pufferfish pointing "down" (+Y / 180deg base) toward its angle */
const PixelPufferfish: React.FC<{
  angleDeg: number;
  urgent: boolean;
}> = ({ angleDeg, urgent }) => (
  <div
    className="relative flex items-center justify-center pointer-events-none"
    style={{
      transform: `rotate(${angleDeg}deg) scale(${urgent ? 1.15 : 1.0})`,
      transition: 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
    }}
  >
    <svg
      width="74"
      height="86"
      viewBox="0 0 16 20"
      style={{
        imageRendering: 'pixelated',
        filter: urgent
          ? 'drop-shadow(0 0 14px rgba(251,113,133,0.75))'
          : 'drop-shadow(0 0 10px rgba(250,204,21,0.35))',
      }}
    >
      {/* Tail fin (top, points away from target) */}
      <rect x="6" y="0" width="4" height="2" fill="#eab308" />
      <rect x="5" y="2" width="6" height="1" fill="#ca8a04" />
      {/* Spikes */}
      <rect x="2" y="5" width="1" height="2" fill="#fef08a" />
      <rect x="13" y="5" width="1" height="2" fill="#fef08a" />
      <rect x="1" y="9" width="1" height="2" fill="#fef08a" />
      <rect x="14" y="9" width="1" height="2" fill="#fef08a" />
      <rect x="2" y="13" width="1" height="2" fill="#fef08a" />
      <rect x="13" y="13" width="1" height="2" fill="#fef08a" />
      {/* Puffer body (golden back + cream belly) */}
      <rect x="4" y="3" width="8" height="13" fill="#eab308" />
      <rect x="3" y="5" width="10" height="9" fill="#eab308" />
      <rect x="8" y="4" width="4" height="11" fill="#fef3c7" />
      <rect x="9" y="6" width="4" height="7" fill="#fef3c7" />
      {/* Spots */}
      <rect x="5" y="6" width="2" height="2" fill="#a16207" />
      <rect x="4" y="10" width="2" height="2" fill="#a16207" />
      {/* Eyes + Nose/Mouth at bottom (pointing directly at active shrimp!) */}
      <rect x="4" y="14" width="2" height="2" fill="#090d16" />
      <rect x="10" y="14" width="2" height="2" fill="#090d16" />
      <rect x="7" y="16" width="2" height="2" fill={urgent ? '#fb7185' : '#f43f5e'} />
      {/* Pointer arrow tip */}
      <rect x="7" y="18" width="2" height="2" fill="#fde047" />
    </svg>
  </div>
);

export const KrillionOverlay: React.FC<KrillionOverlayProps> = ({
  krillionState,
  selfId,
  feedback,
  onTypingChange,
  onSubmitAnswer,
}) => {
  const [inputVal, setInputVal] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isMyTurn = krillionState.turnPlayerId === selfId;
  const activePlayer = krillionState.scores.find((s) => s.id === krillionState.turnPlayerId);
  const selfScore = krillionState.scores.find((s) => s.id === selfId) ?? {
    id: selfId,
    name: 'YOU',
    score: 0,
    heartsLeft: KRILLION_ROUND_HEARTS,
    answerCount: 0,
  };
  const puffedOut = selfScore.heartsLeft <= 0;

  // Arrange players around a ring with `selfId` always anchored at the bottom (angle = +90 deg)
  const positionedPlayers = useMemo(() => {
    const list = krillionState.scores;
    const n = Math.max(1, list.length);
    const selfIdx = Math.max(0, list.findIndex((s) => s.id === selfId));
    return list.map((p, idx) => {
      const relIdx = (idx - selfIdx + n) % n;
      const angleDeg = 90 + (relIdx * 360) / n;
      const rad = (angleDeg * Math.PI) / 180;
      // Ellipse percentages inside arena
      const rx = n === 2 ? 0 : 34;
      const ry = n === 2 ? 32 : 31;
      const leftPct = 50 + Math.cos(rad) * rx;
      const topPct = 50 + Math.sin(rad) * ry;
      // Pufferfish SVG points DOWN (+Y = 90deg) at angleDeg=0, so rotate by (angleDeg - 90)
      const pufferPointDeg = angleDeg - 90;
      return { player: p, leftPct, topPct, pufferPointDeg };
    });
  }, [krillionState.scores, selfId]);

  const activeAngleDeg =
    positionedPlayers.find((p) => p.player.id === krillionState.turnPlayerId)?.pufferPointDeg ?? 0;

  useEffect(() => {
    if (krillionState.active && isMyTurn && !puffedOut) {
      setInputVal('');
      window.setTimeout(() => inputRef.current?.focus(), 40);
    } else if (!isMyTurn) {
      setInputVal('');
    }
  }, [krillionState.active, krillionState.roundNumber, krillionState.turnIndex, isMyTurn, puffedOut]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMyTurn || puffedOut) return;
    const trimmed = inputVal.trim();
    if (!trimmed) return;
    onSubmitAnswer(trimmed);
    setInputVal('');
    inputRef.current?.focus();
  };

  const turnPct = Math.max(
    0,
    Math.min(100, (krillionState.turnRemainingSec / Math.max(1, krillionState.turnTotalSec)) * 100)
  );
  const urgent = krillionState.turnRemainingSec <= 3.0;
  const ringCircumference = 2 * Math.PI * 22;
  const ringOffset = ringCircumference * (1 - turnPct / 100);

  return (
    <div
      className="fixed inset-0 z-35 flex items-center justify-center p-2 sm:p-4 pointer-events-none"
      data-testid="krillion-overlay"
    >
      {/* Large Underwater Pixel Puffer Party Arena */}
      <div
        className="w-full max-w-[780px] h-[min(82vh,660px)] flex flex-col justify-between relative overflow-hidden border-2 border-[#3b608f] shadow-[0_0_50px_rgba(8,20,40,0.88)] pointer-events-auto"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(30,68,112,0.92) 0%, rgba(16,38,68,0.95) 55%, rgba(9,21,41,0.97) 100%)',
        }}
      >
        {/* Subtle underwater scanline & seabed ambience */}
        <div
          className="absolute inset-0 pointer-events-none opacity-25"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 4px)',
          }}
        />

        {/* Top-Right Auto-Cruise Status */}
        <div className="absolute top-2.5 right-3 z-20 flex items-center gap-2">
          <span className="px-2 py-0.5 bg-emerald-950/90 border border-emerald-400/70 font-pixel text-[6px] text-emerald-300">
            AUTO-CRUISE ON
          </span>
          <span className="px-2 py-0.5 bg-[#0a1324]/90 border border-[#2f4b75] font-pixel text-[6px] text-cyan-200 tabular-nums">
            ROUND {krillionState.remainingSec.toFixed(0)}S
          </span>
        </div>

        {/* Top Category Prompt Card (matching screenshot) */}
        <div className="relative z-10 px-4 pt-3.5 sm:pt-4 flex justify-center">
          <div className="w-full max-w-[600px] bg-[#0b1322]/94 border-2 border-[#2b4268] px-4 py-3 shadow-[0_6px_0_rgba(5,9,18,0.75)]">
            <div className="font-pixel text-[7px] text-rose-400 tracking-widest mb-1">
              CATEGORY #{krillionState.roundNumber}
            </div>
            <h3 className="font-pixel text-[13px] sm:text-[17px] text-white leading-snug tracking-wide">
              {krillionState.prompt}
            </h3>
            <div className="font-retro text-[13.5px] text-slate-400 mt-1 flex items-center justify-between gap-2">
              <span>▼ any valid answer passes the puffer · no repeats ▼</span>
              <span className="text-amber-300 font-pixel text-[7px]">
                YOU: {selfScore.score} PTS
              </span>
            </div>
          </div>
        </div>

        {/* Center Underwater Arena: Shrimp Pedestals + Rotating Pufferfish */}
        <div className="relative flex-1 w-full my-1">
          {/* Center Rotating Pufferfish */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10">
            <PixelPufferfish angleDeg={activeAngleDeg} urgent={urgent} />
          </div>

          {/* Player Shrimps around the Arena */}
          {positionedPlayers.map(({ player: p, leftPct, topPct }) => {
            const isTurn = p.id === krillionState.turnPlayerId;
            const isSelf = p.id === selfId;
            const eliminated = p.heartsLeft <= 0;
            const tierColor = p.lastTier ? KRILLION_TIER_META[p.lastTier]?.color : '#38bdf8';

            return (
              <div
                key={p.id}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center z-20"
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                data-testid={`krillion-shrimp-${isSelf ? 'self' : p.id}`}
              >
                {/* Live typing box (ONLY on active player's turn) OR submitted answer above shrimp */}
                <div className="min-h-[24px] mb-1 flex items-center justify-center">
                  {isTurn ? (
                    <div
                      className="px-2.5 py-1 bg-[#080f1e]/95 border border-rose-400 font-pixel text-[8px] text-white min-w-[96px] max-w-[200px] text-center truncate shadow-[0_2px_8px_rgba(244,63,94,0.35)]"
                      data-testid="krillion-active-typing-box"
                    >
                      {(isSelf ? inputVal : p.liveTyping) ? (
                        <>
                          <span>{isSelf ? inputVal : p.liveTyping}</span>
                          <span className="animate-pulse text-rose-400">_</span>
                        </>
                      ) : (
                        <span className="text-slate-400">typing...</span>
                      )}
                    </div>
                  ) : p.lastAnswer ? (
                    <div
                      className="px-2 py-0.5 bg-[#091224]/92 border font-pixel text-[7px] truncate max-w-[180px]"
                      style={{ borderColor: tierColor, color: tierColor }}
                      data-testid="krillion-last-answer"
                    >
                      {p.lastAnswer}
                    </div>
                  ) : null}
                </div>

                <PixelShrimpPedestal active={isTurn} eliminated={eliminated} />

                {/* Name + Hearts + Score underneath pedestal */}
                <div className="mt-1 flex flex-col items-center">
                  <span
                    className={`font-pixel text-[7.5px] tracking-wide ${
                      isTurn ? 'text-rose-300' : isSelf ? 'text-cyan-200' : 'text-slate-200'
                    }`}
                  >
                    {p.name}
                    {p.score > 0 ? ` · ${p.score}` : ''}
                  </span>
                  <div className="flex items-center gap-0.5 mt-0.5">
                    {Array.from({ length: KRILLION_ROUND_HEARTS }).map((_, idx) => (
                      <Heart
                        key={idx}
                        className={`w-3 h-3 ${
                          idx < p.heartsLeft ? 'text-rose-400 fill-rose-500' : 'text-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Turn Indicator, Feedback, Fuse Gauge & Input Bar (matching screenshot) */}
        <div className="relative z-20 px-3 sm:px-5 pb-3.5 space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <span className="font-pixel text-[7px] text-rose-300">
              {isMyTurn
                ? '▸ your puffer · type an answer'
                : `▸ ${activePlayer?.name ?? 'RIVAL'}'s puffer · ${krillionState.turnRemainingSec.toFixed(1)}s`}
            </span>
            {feedback && (
              <span
                className={`font-retro text-[14px] ${
                  feedback.ok ? 'text-emerald-300' : 'text-amber-300'
                }`}
                data-testid="krillion-feedback"
              >
                {feedback.message}
                {feedback.ok && feedback.tier
                  ? ` (${KRILLION_TIER_META[feedback.tier].label} +${feedback.points})`
                  : ''}
              </span>
            )}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2.5">
            {/* Circular Radial Fuse & Hearts Dial */}
            <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
              <svg width="48" height="48" className="-rotate-90">
                <circle
                  cx="24"
                  cy="24"
                  r="22"
                  fill="#080f1e"
                  stroke="#1f3152"
                  strokeWidth="3"
                />
                <circle
                  cx="24"
                  cy="24"
                  r="22"
                  fill="none"
                  stroke={urgent ? '#fb7185' : '#38bdf8'}
                  strokeWidth="3"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                <span className="font-pixel text-[8px] text-rose-400">
                  ♥{selfScore.heartsLeft}
                </span>
                <span className="font-pixel text-[6px] text-slate-300 mt-0.5 tabular-nums">
                  {krillionState.turnRemainingSec.toFixed(0)}s
                </span>
              </div>
            </div>

            <input
              ref={inputRef}
              type="text"
              disabled={!isMyTurn || puffedOut}
              value={inputVal}
              onChange={(e) => {
                const next = e.target.value;
                setInputVal(next);
                if (isMyTurn) {
                  onTypingChange?.(next);
                }
              }}
              onKeyDown={(e) => e.stopPropagation()}
              onKeyUp={(e) => e.stopPropagation()}
              placeholder={
                puffedOut
                  ? 'out of hearts — watching round...'
                  : isMyTurn
                    ? 'your puffer - type!'
                    : `waiting for ${activePlayer?.name ?? 'rival'}...`
              }
              className={`flex-1 bg-[#080f1e]/95 border-2 px-3.5 py-2.5 font-pixel text-[10px] text-white outline-none transition-colors disabled:opacity-55 ${
                isMyTurn
                  ? 'border-[#38bdf8] focus:border-[#fde047]'
                  : 'border-[#253a5e]'
              }`}
              data-testid="krillion-answer-input"
            />

            <button
              type="submit"
              disabled={!isMyTurn || puffedOut || !inputVal.trim()}
              className="px-4 py-2.5 bg-[#7f2d45] hover:bg-[#9f3756] border-2 border-rose-400/70 font-pixel text-[8.5px] text-white flex items-center gap-1.5 disabled:opacity-40"
              data-testid="krillion-submit-btn"
            >
              <Send className="w-3.5 h-3.5" />
              SEND
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
