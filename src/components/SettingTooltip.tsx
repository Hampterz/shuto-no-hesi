import React, { useEffect, useRef, useState } from 'react';

interface SettingTooltipProps {
  text: string;
  delayMs?: number;
  className?: string;
  children: React.ReactNode;
}

/**
 * Displays a crisp, non-clipping floating description card after hovering/focusing
 * a setting control for 1 full second (1000ms by default).
 */
export const SettingTooltip: React.FC<SettingTooltipProps> = ({
  text,
  delayMs = 1000,
  className = '',
  children,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState<{ left: number; top: number; below: boolean }>({
    left: 0,
    top: 0,
    below: false,
  });

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimer();
  }, []);

  const scheduleShow = () => {
    if (!text) return;
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      const el = hostRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const below = rect.top < 110;
      const centerX = rect.left + rect.width * 0.5;
      const clampedX = Math.max(150, Math.min(window.innerWidth - 150, centerX));
      setCoords({
        left: clampedX,
        top: below ? rect.bottom + 8 : rect.top - 8,
        below,
      });
      setVisible(true);
    }, delayMs);
  };

  const hideNow = () => {
    clearTimer();
    setVisible(false);
  };

  return (
    <div
      ref={hostRef}
      className={className}
      onMouseEnter={scheduleShow}
      onMouseLeave={hideNow}
      onFocus={scheduleShow}
      onBlur={hideNow}
      onPointerDown={hideNow}
    >
      {children}
      {visible && text && (
        <div
          role="tooltip"
          data-testid="setting-hover-tooltip"
          className="fixed z-[90] pointer-events-none w-[264px] px-2.5 py-2 bg-[#060b16]/96 border-2 border-[#38bdf8] shadow-[0_6px_20px_rgba(0,0,0,0.75)]"
          style={{
            left: `${coords.left}px`,
            top: `${coords.top}px`,
            transform: coords.below ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
          }}
        >
          <p className="font-retro text-[13.5px] leading-snug text-cyan-100">{text}</p>
        </div>
      )}
    </div>
  );
};
