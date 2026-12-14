import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CloudFog,
  Flame,
  Radio,
  Shield,
  Sun,
  Zap,
} from 'lucide-react';
import { PlayerRole } from '../game/types';

export type MobileTouchKey =
  | 'throttle'
  | 'brake'
  | 'left'
  | 'right'
  | 'boost'
  | 'handbrake'
  | 'highBeams';

interface MobileControlsProps {
  isPortrait: boolean;
  isCompactLandscape: boolean;
  nos: number;
  maxNos: number;
  isBoosting: boolean;
  nosOverheated: boolean;
  highBeamsOn: boolean;
  role: PlayerRole;
  isCopsRobbers: boolean;
  empCd: number;
  pitCd: number;
  jammerCd: number;
  smokeCd: number;
  onTouchKey: (key: MobileTouchKey, pressed: boolean) => void;
  onSteerAxis: (axis: number) => void;
  onTriggerEmp?: () => void;
  onTriggerPitRam?: () => void;
  onTriggerJammer?: () => void;
  onTriggerSmoke?: () => void;
}

/**
 * Ergonomic, zero-glitch multi-touch racing controller for phones & tablets.
 * - Left thumb: Wide continuous analog slide-across steering pad (tap left/right OR slide smoothly
 *   left<->right without ever dropping touch, with deadzone + crisp feedback bar).
 * - Right thumb: Tall GAS pedal (hold to accelerate), BRK pedal, NOS trigger with live fill bar,
 *   DRIFT handbrake button, and BEAMS flash button.
 * - Independent pointerId tracking + pointercancel / lostpointercapture / blur cleanup so controls
 *   never get stuck.
 */
export const MobileControls: React.FC<MobileControlsProps> = React.memo(
  ({
    isPortrait,
    isCompactLandscape,
    nos,
    maxNos,
    isBoosting,
    nosOverheated,
    highBeamsOn,
    role,
    isCopsRobbers,
    empCd,
    pitCd,
    jammerCd,
    smokeCd,
    onTouchKey,
    onSteerAxis,
    onTriggerEmp,
    onTriggerPitRam,
    onTriggerJammer,
    onTriggerSmoke,
  }) => {
    const steerPadRef = useRef<HTMLDivElement | null>(null);
    const steerPointerIdRef = useRef<number | null>(null);
    const [steerUi, setSteerUi] = useState(0);
    const [activeKeys, setActiveKeys] = useState<Record<MobileTouchKey, boolean>>({
      throttle: false,
      brake: false,
      left: false,
      right: false,
      boost: false,
      handbrake: false,
      highBeams: false,
    });

    const buttonPointersRef = useRef<Map<number, MobileTouchKey>>(new Map());

    const setKeyActive = useCallback(
      (key: MobileTouchKey, pressed: boolean) => {
        onTouchKey(key, pressed);
        setActiveKeys((prev) => (prev[key] === pressed ? prev : { ...prev, [key]: pressed }));
      },
      [onTouchKey]
    );

    const releaseAllControls = useCallback(() => {
      steerPointerIdRef.current = null;
      onSteerAxis(0);
      setSteerUi(0);
      buttonPointersRef.current.clear();
      const keys: MobileTouchKey[] = [
        'throttle',
        'brake',
        'left',
        'right',
        'boost',
        'handbrake',
        'highBeams',
      ];
      for (const k of keys) onTouchKey(k, false);
      setActiveKeys({
        throttle: false,
        brake: false,
        left: false,
        right: false,
        boost: false,
        handbrake: false,
        highBeams: false,
      });
    }, [onSteerAxis, onTouchKey]);

    useEffect(() => {
      window.addEventListener('blur', releaseAllControls);
      document.addEventListener('visibilitychange', releaseAllControls);
      return () => {
        window.removeEventListener('blur', releaseAllControls);
        document.removeEventListener('visibilitychange', releaseAllControls);
        releaseAllControls();
      };
    }, [releaseAllControls]);

    const computeSteerFromClientX = useCallback((clientX: number): number => {
      const el = steerPadRef.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      const norm = ((clientX - rect.left) / rect.width) * 2 - 1; // -1..+1
      const clamped = Math.max(-1, Math.min(1, norm));
      // Subtle center deadzone (6%) + responsive curve so quick taps near edges hit full lock smoothly
      if (Math.abs(clamped) < 0.06) return 0;
      const adjusted = ((Math.abs(clamped) - 0.06) / 0.94) * Math.sign(clamped);
      // Slight curve boosts responsiveness for crisp traffic weaving while preserving fine center control
      return Math.sign(adjusted) * Math.min(1, Math.pow(Math.abs(adjusted), 0.78) * 1.06);
    }, []);

    const handleSteerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      steerPointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if synthetic pointer event cannot be captured
      }
      const axis = computeSteerFromClientX(e.clientX);
      onSteerAxis(axis);
      setSteerUi(axis);
    };

    const handleSteerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (steerPointerIdRef.current !== e.pointerId) return;
      e.preventDefault();
      const axis = computeSteerFromClientX(e.clientX);
      onSteerAxis(axis);
      setSteerUi(axis);
    };

    const handleSteerPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
      if (steerPointerIdRef.current !== e.pointerId) return;
      e.preventDefault();
      steerPointerIdRef.current = null;
      onSteerAxis(0);
      setSteerUi(0);
    };

    const bindHoldButton = (key: MobileTouchKey) => ({
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        buttonPointersRef.current.set(e.pointerId, key);
        setKeyActive(key, true);
      },
      onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        buttonPointersRef.current.delete(e.pointerId);
        setKeyActive(key, false);
      },
      onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
        buttonPointersRef.current.delete(e.pointerId);
        setKeyActive(key, false);
      },
      onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
        if (buttonPointersRef.current.has(e.pointerId)) {
          buttonPointersRef.current.delete(e.pointerId);
          setKeyActive(key, false);
        }
      },
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    });

    const nosPct = Math.max(0, Math.min(100, (nos / Math.max(1, maxNos)) * 100));
    const padWidth = isPortrait ? 'w-[172px]' : isCompactLandscape ? 'w-[196px]' : 'w-[216px]';
    const padHeight = isPortrait ? 'h-[82px]' : isCompactLandscape ? 'h-[78px]' : 'h-[86px]';
    const gasHeight = isPortrait ? 'h-[96px]' : isCompactLandscape ? 'h-[86px]' : 'h-[98px]';
    const brkHeight = isPortrait ? 'h-[76px]' : isCompactLandscape ? 'h-[68px]' : 'h-[78px]';

    return (
      <div
        className="fixed inset-x-0 bottom-0 z-30 pointer-events-none select-none px-3 pb-3 sm:px-5 sm:pb-4"
        style={{
          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        }}
        data-testid="mobile-controls"
      >
        <div className="flex items-end justify-between gap-2 w-full">
          {/* LEFT THUMB CLUSTER: Quick Beams / Role Abilities + Wide Analog Slide Steering Pad */}
          <div className="flex flex-col items-start gap-2 pointer-events-auto">
            {/* Compact Utility / Role Ability Row above Steering */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="High Beams"
                data-testid="mobile-beams-btn"
                {...bindHoldButton('highBeams')}
                className={`h-[44px] px-3 border-2 font-pixel text-[8px] flex items-center gap-1.5 touch-none transition-colors ${
                  activeKeys.highBeams || highBeamsOn
                    ? 'bg-sky-600/90 border-sky-200 text-white'
                    : 'bg-[#091120]/85 border-[#334970] text-sky-200'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                BEAMS
              </button>

              {isCopsRobbers && role === 'cop' && onTriggerEmp && (
                <button
                  type="button"
                  aria-label="Siren EMP"
                  data-testid="mobile-emp-btn"
                  disabled={empCd > 0}
                  onClick={onTriggerEmp}
                  className={`h-[44px] px-2.5 border-2 font-pixel text-[7.5px] flex items-center gap-1 touch-none ${
                    empCd > 0
                      ? 'bg-[#0a101d]/80 border-slate-700 text-slate-400'
                      : 'bg-sky-900/90 border-sky-300 text-sky-100'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  {empCd > 0 ? `${empCd}S` : 'EMP'}
                </button>
              )}

              {isCopsRobbers && role === 'cop' && onTriggerPitRam && (
                <button
                  type="button"
                  aria-label="Pit Ram"
                  data-testid="mobile-ram-btn"
                  disabled={pitCd > 0}
                  onClick={onTriggerPitRam}
                  className={`h-[44px] px-2.5 border-2 font-pixel text-[7.5px] flex items-center gap-1 touch-none ${
                    pitCd > 0
                      ? 'bg-[#0a101d]/80 border-slate-700 text-slate-400'
                      : 'bg-rose-900/90 border-rose-300 text-rose-100'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  {pitCd > 0 ? `${pitCd}S` : 'RAM'}
                </button>
              )}

              {isCopsRobbers && role === 'robber' && onTriggerJammer && (
                <button
                  type="button"
                  aria-label="Radar Jammer"
                  data-testid="mobile-jammer-btn"
                  disabled={jammerCd > 0}
                  onClick={onTriggerJammer}
                  className={`h-[44px] px-2.5 border-2 font-pixel text-[7.5px] flex items-center gap-1 touch-none ${
                    jammerCd > 0
                      ? 'bg-[#0a101d]/80 border-slate-700 text-slate-400'
                      : 'bg-purple-900/90 border-purple-300 text-purple-100'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  {jammerCd > 0 ? `${jammerCd}S` : 'JAM'}
                </button>
              )}

              {isCopsRobbers && role === 'robber' && onTriggerSmoke && (
                <button
                  type="button"
                  aria-label="Smoke Screen"
                  data-testid="mobile-smoke-btn"
                  disabled={smokeCd > 0}
                  onClick={onTriggerSmoke}
                  className={`h-[44px] px-2.5 border-2 font-pixel text-[7.5px] flex items-center gap-1 touch-none ${
                    smokeCd > 0
                      ? 'bg-[#0a101d]/80 border-slate-700 text-slate-400'
                      : 'bg-slate-800/90 border-slate-300 text-slate-100'
                  }`}
                >
                  <CloudFog className="w-3.5 h-3.5" />
                  {smokeCd > 0 ? `${smokeCd}S` : 'SMOKE'}
                </button>
              )}
            </div>

            {/* Wide Analog Slide-Across Steering Pad (Tap left/right OR slide smoothly) */}
            <div
              ref={steerPadRef}
              role="slider"
              aria-label="Steering Pad"
              aria-valuemin={-100}
              aria-valuemax={100}
              aria-valuenow={Math.round(steerUi * 100)}
              data-testid="mobile-steer-pad"
              onPointerDown={handleSteerPointerDown}
              onPointerMove={handleSteerPointerMove}
              onPointerUp={handleSteerPointerEnd}
              onPointerCancel={handleSteerPointerEnd}
              onLostPointerCapture={handleSteerPointerEnd}
              onContextMenu={(e) => e.preventDefault()}
              className={`relative ${padWidth} ${padHeight} bg-[#08101e]/86 border-2 ${
                Math.abs(steerUi) > 0.05 ? 'border-cyan-400' : 'border-[#334970]'
              } touch-none flex items-center justify-between px-3 overflow-hidden`}
              style={{ boxShadow: '0 4px 16px rgba(0,0,0,0.45)' }}
            >
              {/* Active left/right fill highlight */}
              {steerUi < -0.05 && (
                <div
                  className="absolute inset-y-0 right-1/2 bg-cyan-500/25 pointer-events-none"
                  style={{ width: `${Math.min(50, Math.abs(steerUi) * 50)}%` }}
                />
              )}
              {steerUi > 0.05 && (
                <div
                  className="absolute inset-y-0 left-1/2 bg-cyan-500/25 pointer-events-none"
                  style={{ width: `${Math.min(50, Math.abs(steerUi) * 50)}%` }}
                />
              )}

              {/* Center reference line */}
              <div className="absolute inset-y-2 left-1/2 -translate-x-1/2 w-[2px] bg-[#2a3f66] pointer-events-none" />

              {/* Left arrow */}
              <div
                className={`relative z-10 flex items-center gap-0.5 pointer-events-none ${
                  steerUi < -0.08 ? 'text-cyan-200 scale-110' : 'text-slate-300'
                }`}
              >
                <ChevronLeft className="w-7 h-7 stroke-[2.5]" />
              </div>

              {/* Center label */}
              <span className="relative z-10 font-pixel text-[7px] tracking-widest text-slate-400 pointer-events-none">
                STEER
              </span>

              {/* Right arrow */}
              <div
                className={`relative z-10 flex items-center gap-0.5 pointer-events-none ${
                  steerUi > 0.08 ? 'text-cyan-200 scale-110' : 'text-slate-300'
                }`}
              >
                <ChevronRight className="w-7 h-7 stroke-[2.5]" />
              </div>

              {/* Live sliding thumb indicator */}
              <div
                className="absolute bottom-1.5 h-2 w-8 -ml-4 bg-cyan-300 pointer-events-none transition-transform duration-75"
                style={{
                  left: `${50 + steerUi * 40}%`,
                  opacity: Math.abs(steerUi) > 0.04 ? 1 : 0.45,
                }}
              />
            </div>
          </div>

          {/* RIGHT THUMB CLUSTER: NOS + DRIFT row above BRK + Primary Tall GAS Pedal */}
          <div className="flex flex-col items-end gap-2 pointer-events-auto">
            {/* Upper Secondary Row: DRIFT + NOS */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Handbrake Drift"
                data-testid="mobile-drift-btn"
                {...bindHoldButton('handbrake')}
                className={`h-[48px] px-3.5 border-2 font-pixel text-[8px] tracking-wider touch-none transition-colors ${
                  activeKeys.handbrake
                    ? 'bg-rose-600/95 border-rose-200 text-white'
                    : 'bg-[#1c0c16]/88 border-rose-500/80 text-rose-200'
                }`}
              >
                DRIFT
              </button>

              <button
                type="button"
                aria-label="Nitrous Boost"
                data-testid="mobile-nos-btn"
                {...bindHoldButton('boost')}
                className={`relative h-[48px] min-w-[82px] px-3 border-2 font-pixel text-[8.5px] tracking-wider overflow-hidden touch-none flex items-center justify-center gap-1 transition-colors ${
                  nosOverheated
                    ? 'bg-rose-950/90 border-rose-500 text-rose-300'
                    : activeKeys.boost || isBoosting
                      ? 'bg-sky-500 border-white text-white'
                      : 'bg-[#091c33]/90 border-sky-400 text-sky-200'
                }`}
              >
                {/* Live NOS fill gauge inside button */}
                <span
                  className="absolute inset-y-0 left-0 bg-sky-400/28 pointer-events-none"
                  style={{ width: `${nosPct}%` }}
                />
                <Flame className="w-3.5 h-3.5 relative z-10 text-amber-300" />
                <span className="relative z-10">{nosOverheated ? 'HOT' : 'NOS'}</span>
              </button>
            </div>

            {/* Lower Primary Pedals: BRK beside Tall GAS Pedal */}
            <div className="flex items-end gap-2">
              <button
                type="button"
                aria-label="Brake Pedal"
                data-testid="mobile-brake-btn"
                {...bindHoldButton('brake')}
                className={`w-[68px] ${brkHeight} border-2 font-pixel text-[9px] tracking-wider touch-none flex flex-col items-center justify-center gap-1 transition-colors ${
                  activeKeys.brake
                    ? 'bg-rose-600 border-rose-200 text-white'
                    : 'bg-[#1d0b12]/88 border-rose-500/85 text-rose-200'
                }`}
                style={{ boxShadow: '0 4px 16px rgba(0,0,0,0.45)' }}
              >
                <span>BRK</span>
                <span className="w-7 h-1.5 bg-rose-400/70" />
              </button>

              <button
                type="button"
                aria-label="Gas Pedal"
                data-testid="mobile-gas-btn"
                {...bindHoldButton('throttle')}
                className={`w-[86px] ${gasHeight} border-2 font-pixel text-[11px] tracking-wider touch-none flex flex-col items-center justify-center gap-1.5 transition-colors ${
                  activeKeys.throttle
                    ? 'bg-emerald-500 border-white text-[#04140d]'
                    : 'bg-[#082419]/90 border-emerald-400 text-emerald-200'
                }`}
                style={{ boxShadow: '0 4px 18px rgba(0,0,0,0.5)' }}
              >
                <span>GAS</span>
                <span className="flex flex-col gap-1 w-9">
                  <span className="h-1 bg-current opacity-65" />
                  <span className="h-1 bg-current opacity-65" />
                  <span className="h-1 bg-current opacity-65" />
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
);
