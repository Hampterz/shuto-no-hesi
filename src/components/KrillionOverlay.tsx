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
      active ? 'scale-110' : 'scale-100'
    } ${eliminated ? 'opacity-40 grayscale' : ''}`}
  >
    {active && (
      <div
        className="absolute -inset-3 rounded-full blur-md pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(251,113,133,0.48), transparent 70%)' }}
      />
    )}
    <svg
      width="108"
      height="92"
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

/**
 * High-detail 32x32 pixel-art pufferfish pointing DOWN (+Y = 90deg) toward the active shrimp.
 * Smoothly inflates from 0.78x -> 1.64x as turn timer runs down, wobbles under pressure,
 * and turns bright warning red right before popping!
 */
const PixelPufferfish: React.FC<{
  angleDeg: number;
  progress: number; // 0 = fresh turn, 1 = about to explode
  pulseScale: number;
  shakeX: number;
  shakeY: number;
}> = ({ angleDeg, progress, pulseScale, shakeX, shakeY }) => {
  const clamped = Math.max(0, Math.min(1, progress));
  // Continuous, dramatic growth every second: starts compact (0.72x) and swells huge (1.78x) before popping!
  const scale = (0.72 + clamped * 1.06) * pulseScale;
  // Red danger phase in final ~32% of the turn
  const redPhase = clamped > 0.68 ? (clamped - 0.68) / 0.32 : 0;
  const isDangerRed = redPhase > 0.12;

  // Dynamic pixel palette: golden-olive -> hot orange -> danger crimson before pop
  const bodyDark = redPhase > 0.55 ? '#991b1b' : isDangerRed ? '#c2410c' : '#a16207';
  const bodyMain = redPhase > 0.55 ? '#dc2626' : isDangerRed ? '#ea580c' : '#eab308';
  const bodyLight = redPhase > 0.55 ? '#f87171' : isDangerRed ? '#fb923c' : '#facc15';
  const bellyMain = redPhase > 0.55 ? '#fecaca' : isDangerRed ? '#fed7aa' : '#fef3c7';
  const bellyShadow = redPhase > 0.55 ? '#fca5a5' : isDangerRed ? '#fdba74' : '#fde68a';
  const spikeColor = redPhase > 0.4 ? '#ffedd5' : '#fef08a';
  const mouthColor = redPhase > 0.4 ? '#7f1d1d' : '#f43f5e';

  return (
    <div
      className="relative flex items-center justify-center pointer-events-none"
      style={{
        transform: `translate(${shakeX}px, ${shakeY}px) rotate(${angleDeg}deg) scale(${scale})`,
        transition: 'rotate 260ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {redPhase > 0.05 && (
        <div
          className="absolute -inset-4 rounded-full pointer-events-none"
          style={{
            background: `radial-gradient(circle, rgba(239,68,68,${(0.25 + redPhase * 0.55).toFixed(2)}) 0%, transparent 70%)`,
          }}
        />
      )}
      <svg
        width="136"
        height="154"
        viewBox="0 0 32 36"
        className="relative z-10"
        style={{
          imageRendering: 'pixelated',
          filter:
            redPhase > 0.2
              ? `drop-shadow(0 0 ${Math.round(10 + redPhase * 16)}px rgba(239,68,68,0.9))`
              : 'drop-shadow(0 0 10px rgba(250,204,21,0.38))',
        }}
      >
        {/* Tail fin (top, points away from active shrimp) */}
        <rect x="12" y="1" width="8" height="2" fill={bodyDark} />
        <rect x="11" y="3" width="10" height="2" fill={bodyMain} />
        <rect x="13" y="5" width="6" height="2" fill={bodyDark} />

        {/* Outer outline & plump round body */}
        <rect x="10" y="7" width="12" height="2" fill={bodyDark} />
        <rect x="8" y="9" width="16" height="2" fill={bodyDark} />
        <rect x="6" y="11" width="20" height="14" fill={bodyDark} />
        <rect x="8" y="25" width="16" height="3" fill={bodyDark} />
        <rect x="10" y="28" width="12" height="2" fill={bodyDark} />

        {/* Golden/Red dorsal body fill */}
        <rect x="10" y="8" width="12" height="20" fill={bodyMain} />
        <rect x="8" y="10" width="16" height="16" fill={bodyMain} />
        <rect x="7" y="12" width="18" height="12" fill={bodyMain} />
        {/* Highlight ridge */}
        <rect x="9" y="10" width="4" height="12" fill={bodyLight} />
        <rect x="8" y="13" width="2" height="8" fill={bodyLight} />

        {/* Cream / Puffed Belly on right-hand/lower side */}
        <rect x="16" y="9" width="6" height="18" fill={bellyMain} />
        <rect x="18" y="11" width="6" height="14" fill={bellyMain} />
        <rect x="17" y="25" width="5" height="2" fill={bellyShadow} />
        <rect x="15" y="10" width="2" height="15" fill={bellyShadow} />

        {/* Dorsal spots */}
        <rect x="10" y="12" width="3" height="2" fill={bodyDark} />
        <rect x="9" y="17" width="2" height="3" fill={bodyDark} />
        <rect x="12" y="20" width="2" height="2" fill={bodyDark} />

        {/* Side pectoral fins */}
        <rect x="4" y="15" width="2" height="4" fill={bodyLight} />
        <rect x="3" y="16" width="1" height="2" fill={bodyDark} />
        <rect x="26" y="15" width="2" height="4" fill={bellyShadow} />
        <rect x="28" y="16" width="1" height="2" fill={bodyDark} />

        {/* Sharp Puffer Spikes (extend further as it inflates) */}
        <rect x="4" y="10" width="2" height="2" fill={spikeColor} />
        <rect x="26" y="10" width="2" height="2" fill={spikeColor} />
        <rect x="3" y="20" width="3" height="2" fill={spikeColor} />
        <rect x="26" y="20" width="3" height="2" fill={spikeColor} />
        <rect x="6" y="25" width="2" height="2" fill={spikeColor} />
        <rect x="24" y="25" width="2" height="2" fill={spikeColor} />
        <rect x="7" y="7" width="2" height="2" fill={spikeColor} />
        <rect x="23" y="7" width="2" height="2" fill={spikeColor} />

        {/* Big expressive eyes + white glint (pointing at active player!) */}
        <rect x="9" y="22" width="4" height="4" fill="#ffffff" />
        <rect x="10" y="23" width="3" height="3" fill="#090d16" />
        <rect x="10" y="23" width="1" height="1" fill="#ffffff" />

        <rect x="19" y="22" width="4" height="4" fill="#ffffff" />
        <rect x="19" y="23" width="3" height="3" fill="#090d16" />
        <rect x="20" y="23" width="1" height="1" fill="#ffffff" />

        {/* Puffed O-mouth + Pointer beak */}
        <rect x="14" y="27" width="4" height="3" fill={mouthColor} />
        <rect x="15" y="28" width="2" height="1" fill="#090d16" />
        {/* Crisp direction pointer tip at bottom */}
        <rect x="15" y="31" width="2" height="2" fill="#fde047" />
        <rect x="14" y="30" width="4" height="1" fill="#facc15" />
      </svg>
    </div>
  );
};

export const KrillionOverlay: React.FC<KrillionOverlayProps> = ({
  krillionState,
  selfId,
  feedback,
  onTypingChange,
  onSubmitAnswer,
}) => {
  const [inputVal, setInputVal] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [tierBursts, setTierBursts] = useState<
    Record<string, { tier: KrillionTier; label: string; points: number; color: string; seq: number }>
  >({});
  const prevAnswersRef = useRef<Record<string, string>>({});
  const burstSeqRef = useRef(0);

  // Smooth 60fps local timer interpolation keyed ONLY on turn identity so inflation never stutters or resets
  const turnKey = `${krillionState.roundNumber}-${krillionState.turnIndex}-${krillionState.turnPlayerId}`;
  const turnSyncRef = useRef<{ key: string; startAt: number; totalSec: number }>({
    key: '',
    startAt: performance.now(),
    totalSec: Math.max(1, krillionState.turnTotalSec || 8),
  });
  const [liveClock, setLiveClock] = useState<{ remaining: number; now: number }>(() => ({
    remaining: krillionState.turnRemainingSec,
    now: performance.now(),
  }));

  useEffect(() => {
    const totalSec = Math.max(1, krillionState.turnTotalSec || 8);
    const alreadyElapsed = Math.max(0, totalSec - krillionState.turnRemainingSec);
    turnSyncRef.current = {
      key: turnKey,
      startAt: performance.now() - alreadyElapsed * 1000,
      totalSec,
    };
  }, [turnKey]);

  useEffect(() => {
    if (!krillionState.active) return;
    let raf = 0;
    const tick = (now: number) => {
      const elapsed = Math.max(0, (now - turnSyncRef.current.startAt) / 1000);
      const remaining = Math.max(0, turnSyncRef.current.totalSec - elapsed);
      setLiveClock({ remaining, now });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [krillionState.active]);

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

  // Clear pre-typed input only when a new round starts
  useEffect(() => {
    setInputVal('');
    prevAnswersRef.current = {};
    setTierBursts({});
  }, [krillionState.roundNumber]);

  // When it becomes your turn, focus input and immediately broadcast any privately pre-typed text
  useEffect(() => {
    if (krillionState.active && isMyTurn && !puffedOut) {
      if (inputVal.trim()) {
        onTypingChange?.(inputVal);
      }
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [krillionState.active, krillionState.turnIndex, isMyTurn, puffedOut]);

  // Trigger a 1.25s animated depth/tier badge above any shrimp that just landed an answer
  useEffect(() => {
    const timeouts: number[] = [];
    for (const sc of krillionState.scores) {
      const prev = prevAnswersRef.current[sc.id];
      if (sc.lastAnswer && sc.lastAnswer !== prev && sc.lastTier) {
        prevAnswersRef.current[sc.id] = sc.lastAnswer;
        const meta = KRILLION_TIER_META[sc.lastTier] ?? KRILLION_TIER_META.surface;
        const seq = ++burstSeqRef.current;
        setTierBursts((cur) => ({
          ...cur,
          [sc.id]: {
            tier: sc.lastTier!,
            label: meta.label,
            points: meta.points,
            color: meta.color,
            seq,
          },
        }));
        const timer = window.setTimeout(() => {
          setTierBursts((cur) => {
            if (cur[sc.id]?.seq !== seq) return cur;
            const copy = { ...cur };
            delete copy[sc.id];
            return copy;
          });
        }, 1250);
        timeouts.push(timer);
      } else if (!sc.lastAnswer) {
        delete prevAnswersRef.current[sc.id];
      }
    }
    return () => {
      for (const t of timeouts) window.clearTimeout(t);
    };
  }, [krillionState.scores]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMyTurn || puffedOut) return;
    const trimmed = inputVal.trim();
    if (!trimmed) return;
    onSubmitAnswer(trimmed);
    setInputVal('');
    inputRef.current?.focus();
  };

  const turnTotal = Math.max(1, krillionState.turnTotalSec || 8);
  const turnRemaining = liveClock.remaining;
  const turnPct = Math.max(0, Math.min(100, (turnRemaining / turnTotal) * 100));
  const inflationProgress = 1 - turnPct / 100;
  const urgent = inflationProgress >= 0.68;
  const pulseScale = 1 + Math.sin(liveClock.now * (urgent ? 0.018 : 0.008)) * (urgent ? 0.045 : 0.025);
  const shakeAmp = inflationProgress > 0.5 ? (inflationProgress - 0.5) * 16 : 0;
  const shakeX = shakeAmp > 0 ? Math.sin(liveClock.now * 0.06) * shakeAmp : 0;
  const shakeY = shakeAmp > 0 ? Math.cos(liveClock.now * 0.078) * (shakeAmp * 0.7) : 0;
  const ringCircumference = 2 * Math.PI * 34;
  const ringOffset = ringCircumference * (1 - turnPct / 100);

  return (
    <div
      className="fixed inset-0 z-35 flex items-center justify-center p-2 sm:p-4 pointer-events-none"
      data-testid="krillion-overlay"
    >
      {/* Large Underwater Pixel Puffer Party Arena */}
      <div
        className="w-[96vw] max-w-[1140px] h-[92vh] max-h-[860px] flex flex-col justify-between relative overflow-hidden border-2 border-[#3b608f] shadow-[0_0_50px_rgba(8,20,40,0.9)] pointer-events-auto"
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
        <div className="absolute top-3.5 right-4 z-20 flex items-center gap-2.5">
          <span className="px-3 py-1 bg-emerald-950/90 border border-emerald-400/70 font-pixel text-[10px] text-emerald-300">
            AUTO-CRUISE ON
          </span>
          <span className="px-3 py-1 bg-[#0a1324]/90 border border-[#2f4b75] font-pixel text-[10px] text-cyan-200 tabular-nums">
            ROUND {krillionState.remainingSec.toFixed(0)}S
          </span>
        </div>

        {/* Top Category Prompt Card */}
        <div className="relative z-10 px-5 pt-5 flex justify-center">
          <div className="w-full max-w-[840px] bg-[#0b1322]/94 border-2 border-[#2b4268] px-6 py-4 shadow-[0_6px_0_rgba(5,9,18,0.75)]">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="font-pixel text-[11px] sm:text-[12px] text-rose-400 tracking-widest">
                CATEGORY #{krillionState.questionNumber ?? 1}
              </span>
              {krillionState.questionRemainingSec !== undefined && (
                <span
                  className={`font-pixel text-[9px] sm:text-[10px] px-2 py-0.5 border tabular-nums ${
                    krillionState.questionRemainingSec <= 0
                      ? 'border-amber-400/80 bg-amber-950/70 text-amber-300 animate-pulse'
                      : 'border-[#2f4b75] bg-[#080f1e]/80 text-cyan-200'
                  }`}
                >
                  {krillionState.questionRemainingSec <= 0
                    ? 'NEW QUESTION NEXT TURN!'
                    : `QUESTION ${Math.ceil(krillionState.questionRemainingSec)}S`}
                </span>
              )}
            </div>
            <h3 className="font-pixel text-[22px] sm:text-[29px] text-white leading-snug tracking-wide">
              {krillionState.prompt}
            </h3>
            <div className="font-retro text-[19px] sm:text-[22px] text-slate-300 mt-1.5 flex items-center justify-between gap-3">
              <span>▼ any valid answer passes the puffer · no repeats ▼</span>
              <span className="text-amber-300 font-pixel text-[12px] sm:text-[14px]">
                YOU: {selfScore.score} PTS
              </span>
            </div>
          </div>
        </div>

        {/* Center Underwater Arena: Shrimp Pedestals + Live-Inflating Rotating Pufferfish */}
        <div className="relative flex-1 w-full my-1">
          {/* Center Rotating & Inflating Pufferfish */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10">
            <PixelPufferfish
              angleDeg={activeAngleDeg}
              progress={inflationProgress}
              pulseScale={pulseScale}
              shakeX={shakeX}
              shakeY={shakeY}
            />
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
                {/* Animated 1.25s depth/rarity pop-up above the answer bubble */}
                <div className="relative min-h-[38px] mb-2 flex items-center justify-center">
                  {tierBursts[p.id] && (
                    <div
                      key={tierBursts[p.id].seq}
                      className="absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap px-3 py-1 bg-[#050b16]/95 border-2 font-pixel text-[11px] sm:text-[13px] tracking-wider z-30 pointer-events-none animate-bounce"
                      style={{
                        borderColor: tierBursts[p.id].color,
                        color: tierBursts[p.id].color,
                        boxShadow: `0 0 18px ${tierBursts[p.id].color}88`,
                      }}
                      data-testid="krillion-tier-burst"
                    >
                      {tierBursts[p.id].label} +{tierBursts[p.id].points}
                    </div>
                  )}
                  {isTurn ? (
                    <div
                      className="px-4 py-1.5 bg-[#080f1e]/95 border-2 border-rose-400 font-pixel text-[14px] sm:text-[16px] text-white min-w-[150px] max-w-[280px] text-center truncate shadow-[0_2px_12px_rgba(244,63,94,0.45)]"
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
                      className="px-4 py-1.5 bg-[#091224]/92 border-2 font-pixel text-[13px] sm:text-[15px] truncate max-w-[260px]"
                      style={{ borderColor: tierColor, color: tierColor }}
                      data-testid="krillion-last-answer"
                    >
                      {p.lastAnswer}
                    </div>
                  ) : null}
                </div>

                <PixelShrimpPedestal active={isTurn} eliminated={eliminated} />

                {/* Name + Hearts + Score underneath pedestal */}
                <div className="mt-2 flex flex-col items-center">
                  <span
                    className={`font-pixel text-[13px] sm:text-[15px] tracking-wide ${
                      isTurn ? 'text-rose-300' : isSelf ? 'text-cyan-200' : 'text-slate-100'
                    }`}
                  >
                    {p.name}
                    {p.score > 0 ? ` · ${p.score}` : ''}
                  </span>
                  <div className="flex items-center gap-1.5 mt-1">
                    {Array.from({ length: krillionState.maxHearts ?? KRILLION_ROUND_HEARTS }).map((_, idx) => (
                      <Heart
                        key={idx}
                        className={`w-5 h-5 sm:w-6 sm:h-6 ${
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

        {/* Bottom Turn Indicator, Feedback, Fuse Gauge & Input Bar */}
        <div className="relative z-20 px-5 sm:px-7 pb-5 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="font-pixel text-[12px] sm:text-[14px] text-rose-300">
              {isMyTurn
                ? `▸ your puffer · ${turnRemaining.toFixed(1)}s`
                : `▸ ${activePlayer?.name ?? 'RIVAL'}'s puffer · ${turnRemaining.toFixed(1)}s`}
            </span>
            {feedback && (
              <span
                className={`font-retro text-[21px] sm:text-[24px] ${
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

          <form onSubmit={handleSubmit} className="flex items-center gap-3.5">
            {/* Circular Radial Fuse & Hearts Dial */}
            <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
              <svg width="80" height="80" className="-rotate-90">
                <circle
                  cx="40"
                  cy="40"
                  r="34"
                  fill="#080f1e"
                  stroke="#1f3152"
                  strokeWidth="5"
                />
                <circle
                  cx="40"
                  cy="40"
                  r="34"
                  fill="none"
                  stroke={urgent ? '#ef4444' : '#38bdf8'}
                  strokeWidth="5"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                <span className="font-pixel text-[13px] text-rose-400">
                  ♥{selfScore.heartsLeft}
                </span>
                <span className="font-pixel text-[10px] text-slate-200 mt-1 tabular-nums">
                  {turnRemaining.toFixed(1)}s
                </span>
              </div>
            </div>

            <input
              ref={inputRef}
              type="text"
              disabled={puffedOut}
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
                    : `pre-type your answer... (${activePlayer?.name ?? 'rival'}'s turn)`
              }
              className={`flex-1 bg-[#080f1e]/95 border-2 px-5 py-4 font-pixel text-[15px] sm:text-[17px] text-white outline-none transition-colors disabled:opacity-55 ${
                isMyTurn
                  ? 'border-[#38bdf8] focus:border-[#fde047]'
                  : 'border-[#253a5e]'
              }`}
              data-testid="krillion-answer-input"
            />

            <button
              type="submit"
              disabled={!isMyTurn || puffedOut || !inputVal.trim()}
              className="px-7 py-4 bg-[#7f2d45] hover:bg-[#9f3756] border-2 border-rose-400/70 font-pixel text-[13px] sm:text-[14px] text-white flex items-center gap-2 disabled:opacity-40"
              data-testid="krillion-submit-btn"
            >
              <Send className="w-5 h-5" />
              SEND
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
