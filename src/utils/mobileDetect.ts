import { useEffect, useState } from 'react';

export interface MobileDetectEnv {
  userAgent: string;
  maxTouchPoints: number;
  coarsePointer: boolean;
  innerWidth: number;
  innerHeight: number;
  search?: string;
}

export interface MobileDeviceState {
  isMobile: boolean;
  isPortrait: boolean;
  isCompactLandscape: boolean;
}

const MOBILE_UA_REGEX =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Silk/i;

/**
 * Pure deterministic phone/mobile mode detector.
 * - Honors `?mobile=1` (force mobile) and `?mobile=0` (force desktop) query overrides.
 * - Detects mobile user-agents, coarse-pointer touch screens on phone/compact viewports,
 *   or narrow phone-sized screens (`<= 640px` width).
 */
export function evaluateMobileDevice(env: MobileDetectEnv): MobileDeviceState {
  const isPortrait = env.innerHeight > env.innerWidth;
  const search = env.search || '';
  const forcedOn = /(?:^|[?&])mobile=1(?:&|$)/i.test(search);
  const forcedOff = /(?:^|[?&])mobile=0(?:&|$)/i.test(search);

  let isMobile = false;
  if (forcedOn) {
    isMobile = true;
  } else if (forcedOff) {
    isMobile = false;
  } else {
    const uaMobile = MOBILE_UA_REGEX.test(env.userAgent);
    const hasTouch = env.maxTouchPoints > 0 || env.coarsePointer;
    const minDim = Math.min(env.innerWidth, env.innerHeight);
    const maxDim = Math.max(env.innerWidth, env.innerHeight);
    const phoneViewport = env.innerWidth <= 640 || (hasTouch && (minDim <= 540 || maxDim <= 960));
    isMobile = uaMobile || phoneViewport;
  }

  return {
    isMobile,
    isPortrait,
    isCompactLandscape: isMobile && !isPortrait && env.innerHeight <= 520,
  };
}

export function readCurrentMobileState(): MobileDeviceState {
  if (typeof window === 'undefined') {
    return { isMobile: false, isPortrait: false, isCompactLandscape: false };
  }
  const coarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches ||
        window.matchMedia('(hover: none)').matches
      : false;
  return evaluateMobileDevice({
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0,
    coarsePointer,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    search: window.location.search,
  });
}

export function useMobileDevice(): MobileDeviceState {
  const [state, setState] = useState<MobileDeviceState>(() => readCurrentMobileState());

  useEffect(() => {
    const update = () => {
      const next = readCurrentMobileState();
      setState((prev) =>
        prev.isMobile === next.isMobile &&
        prev.isPortrait === next.isPortrait &&
        prev.isCompactLandscape === next.isCompactLandscape
          ? prev
          : next
      );
    };

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    const mq =
      typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
    mq?.addEventListener?.('change', update);

    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      mq?.removeEventListener?.('change', update);
    };
  }, []);

  return state;
}
