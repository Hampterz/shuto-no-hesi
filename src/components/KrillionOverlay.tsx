import React, { useEffect, useRef, useState } from 'react';
import { Heart, Send, Sparkles, Timer, Zap } from 'lucide-react';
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
  onSubmitAnswer: (answer: string) => void;
}

export const KrillionOverlay: React.FC<KrillionOverlayProps> = ({
  krillionState,
  selfId,
  feedback,
  onSubmitAnswer,
}) => {
  const [inputVal, setInputVal] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selfScore = krillionState.scores.find((s) => s.id === selfId) ?? {
    id: selfId,
    name: 'YOU',
    score: 0,
    heartsLeft: KRILLION_ROUND_HEARTS,
    answerCount: 0,
  };
  const puffedOut = selfScore.heartsLeft <= 0;
  const fusePct = Math.max(
    0,
    Math.min(100, (krillionState.remainingSec / Math.max(1, krillionState.totalSec)) * 100)
  );
  const urgent = krillionState.remainingSec <= 5;

  useEffect(() => {
    if (krillionState.active) {
      setInputVal('');
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [krillionState.active, krillionState.roundNumber]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (puffedOut) return;
    const trimmed = inputVal.trim();
    if (!trimmed) return;
    onSubmitAnswer(trimmed);
    setInputVal('');
    inputRef.current?.focus();
  };

  const sortedScores = [...krillionState.scores].sort(
    (a, b) => b.score - a.score || b.heartsLeft - a.heartsLeft
  );

  return (
    <div
      className="fixed inset-x-0 top-14 sm:top-16 z-35 flex justify-center px-3 pointer-events-none"
      data-testid="krillion-overlay"
    >
      <div className="w-full max-w-[560px] pixel-panel bg-[#090e1c]/95 border-2 border-[#38bdf8] p-3.5 sm:p-4 pointer-events-auto shadow-[0_0_32px_rgba(56,189,248,0.28)] space-y-2.5">
        {/* Top Bar: Puffer Party Header + Auto-Cruise + Fuse Timer */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 bg-[#152847] border border-[#38bdf8] font-pixel text-[7px] text-[#38bdf8] flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#fde047]" />
              PUFFER PARTY #{krillionState.roundNumber}
            </span>
            <span className="px-1.5 py-0.5 bg-emerald-950/90 border border-emerald-500/70 font-pixel text-[6px] text-emerald-300">
              AUTO-CRUISE ON
            </span>
          </div>

          <div
            className={`flex items-center gap-1 font-pixel text-[9px] tabular-nums ${
              urgent ? 'text-rose-400 animate-pulse' : 'text-[#fde047]'
            }`}
          >
            <Timer className="w-3.5 h-3.5" />
            {krillionState.remainingSec.toFixed(1)}S
          </div>
        </div>

        {/* Fuse Progress Bar */}
        <div className="w-full h-2 bg-[#050811] border border-[#243554] overflow-hidden">
          <div
            className={`h-full transition-all duration-100 ${
              urgent ? 'bg-rose-500' : 'bg-gradient-to-r from-[#38bdf8] via-[#a855f7] to-[#fde047]'
            }`}
            style={{ width: `${fusePct}%` }}
          />
        </div>

        {/* Question Prompt */}
        <div className="bg-[#070b15] border border-[#26385a] px-3 py-2.5 text-center space-y-1">
          <div className="flex items-center justify-center gap-2">
            <h3 className="font-pixel text-[10px] sm:text-[12px] text-white tracking-wide leading-snug">
              {krillionState.prompt}
            </h3>
            {krillionState.source === 'lexical' && (
              <span className="px-1.5 py-0.5 bg-amber-950 border border-amber-400 font-pixel text-[5.5px] text-amber-200 shrink-0">
                EXACT SPELLING
              </span>
            )}
          </div>
          <p className="font-retro text-[13px] text-cyan-200/80 leading-none">
            Rarer ocean-depth answers earn bigger points · Top score wins Overdrive + NOS!
          </p>
        </div>

        {/* Hearts + Round Score */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5">
            <span className="font-pixel text-[6.5px] text-slate-400 mr-1">HEARTS</span>
            {Array.from({ length: KRILLION_ROUND_HEARTS }).map((_, idx) => {
              const alive = idx < selfScore.heartsLeft;
              return (
                <Heart
                  key={idx}
                  className={`w-4 h-4 ${
                    alive ? 'text-rose-400 fill-rose-500' : 'text-slate-700'
                  }`}
                />
              );
            })}
            {puffedOut && (
              <span className="ml-1 font-pixel text-[6.5px] text-rose-400">PUFFED OUT!</span>
            )}
          </div>

          <div className="flex items-center gap-1.5 font-pixel text-[8.5px] text-[#fde047]">
            <Zap className="w-3.5 h-3.5 text-amber-300" />
            <span>{selfScore.score} PTS</span>
          </div>
        </div>

        {/* Answer Input */}
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            ref={inputRef}
            type="text"
            disabled={puffedOut}
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            onKeyUp={(e) => e.stopPropagation()}
            placeholder={
              puffedOut ? 'OUT OF HEARTS — WAIT FOR ROUND END' : 'TYPE A RARE ANSWER & PRESS ENTER...'
            }
            className="flex-1 bg-[#050812] border-2 border-[#2d4166] focus:border-[#38bdf8] px-3 py-2 font-pixel text-[9px] text-white outline-none disabled:opacity-50"
            data-testid="krillion-answer-input"
          />
          <button
            type="submit"
            disabled={puffedOut || !inputVal.trim()}
            className="pixel-btn pixel-btn-primary px-3.5 py-2 font-pixel text-[8px] text-white flex items-center gap-1.5 disabled:opacity-40"
            data-testid="krillion-submit-btn"
          >
            <Send className="w-3.5 h-3.5" />
            SEND
          </button>
        </form>

        {/* Feedback Toast */}
        {feedback && (
          <div
            className={`px-2.5 py-1.5 border font-retro text-[14px] leading-tight flex items-center justify-between gap-2 ${
              feedback.ok
                ? 'bg-emerald-950/70 border-emerald-400/70 text-emerald-200'
                : 'bg-rose-950/70 border-rose-400/70 text-rose-200'
            }`}
            data-testid="krillion-feedback"
          >
            <span>{feedback.message}</span>
            {feedback.ok && feedback.tier && (
              <span
                className="font-pixel text-[6.5px] shrink-0 px-1.5 py-0.5 bg-[#070b15] border"
                style={{
                  color: KRILLION_TIER_META[feedback.tier].color,
                  borderColor: KRILLION_TIER_META[feedback.tier].color,
                }}
              >
                {KRILLION_TIER_META[feedback.tier].label} +{feedback.points}
              </span>
            )}
          </div>
        )}

        {/* Live Round Standings */}
        {sortedScores.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 border-t border-[#1e2c48]">
            {sortedScores.slice(0, 4).map((sc, idx) => (
              <div
                key={sc.id}
                className={`px-2 py-1 border font-pixel text-[6px] flex items-center gap-1.5 ${
                  sc.id === selfId
                    ? 'border-[#38bdf8] bg-[#102442] text-white'
                    : 'border-[#223250] bg-[#070b15] text-slate-300'
                }`}
              >
                <span className="text-amber-300">#{idx + 1}</span>
                <span className="truncate max-w-[78px]">{sc.name}</span>
                <span className="text-cyan-300">{sc.score}</span>
                <span className="text-rose-400">{sc.heartsLeft}♥</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
