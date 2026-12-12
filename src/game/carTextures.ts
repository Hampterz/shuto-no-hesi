import * as THREE from 'three';
import { LiveryStyle, WheelStyle } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function toPixelTex(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const textureCache = new Map<string, THREE.CanvasTexture>();

function cached(key: string, build: () => THREE.CanvasTexture): THREE.CanvasTexture {
  const existing = textureCache.get(key);
  if (existing) return existing;
  const created = build();
  textureCache.set(key, created);
  return created;
}

/**
 * Pixel-art wheel textures across 4 distinct styles (5-spoke alloy, steelie, JDM deep-dish gold, heavy truck).
 */
export function getWheelTexture(style: WheelStyle = 'alloy_5'): THREE.CanvasTexture {
  return cached(`wheel_${style}`, () => {
    const [c, ctx] = makeCanvas(32, 32);
    ctx.fillStyle = '#0f131b';
    ctx.fillRect(0, 0, 32, 32);

    // Outer tire sidewall
    ctx.fillStyle = '#171d28';
    ctx.beginPath();
    ctx.arc(16, 16, 15, 0, Math.PI * 2);
    ctx.fill();

    if (style === 'heavy_truck') {
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(16, 16, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(16, 16, 7.5, 0, Math.PI * 2);
      ctx.fill();
      // Lug bolt circle
      ctx.fillStyle = '#e2e8f0';
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        ctx.fillRect(Math.round(15 + Math.cos(a) * 5.2), Math.round(15 + Math.sin(a) * 5.2), 2, 2);
      }
      ctx.fillStyle = '#64748b';
      ctx.fillRect(14, 14, 4, 4);
      return toPixelTex(c);
    }

    if (style === 'steelie') {
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(16, 16, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI * 2) / 8;
        ctx.fillRect(Math.round(15 + Math.cos(a) * 7), Math.round(15 + Math.sin(a) * 7), 2, 2);
      }
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(16, 16, 4, 0, Math.PI * 2);
      ctx.fill();
      return toPixelTex(c);
    }

    if (style === 'aero_disc') {
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(16, 16, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(16, 16, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(16, 16, 4.5, 0, Math.PI * 2);
      ctx.fill();
      return toPixelTex(c);
    }

    const rimColor =
      style === 'bbs_mesh'
        ? '#facc15'
        : style === 'watanabe'
          ? '#64748b'
          : style === 'advan_3'
            ? '#ef4444'
            : style === 'deep_dish'
              ? '#e2e8f0'
              : '#d97706';
    const spokeColor =
      style === 'bbs_mesh'
        ? '#fef08a'
        : style === 'watanabe'
          ? '#475569'
          : style === 'advan_3'
            ? '#f87171'
            : style === 'deep_dish'
              ? '#f8fafc'
              : '#fbbf24';

    // Metallic rim lip
    ctx.fillStyle = rimColor;
    ctx.beginPath();
    ctx.arc(16, 16, 11, 0, Math.PI * 2);
    ctx.fill();

    // Dark brake rotor interior
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(16, 16, 8.8, 0, Math.PI * 2);
    ctx.fill();

    // Performance red brake caliper
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(19, 13, 4, 6);

    const spokeCount =
      style === 'advan_3'
        ? 3
        : style === 'watanabe'
          ? 8
          : style === 'bbs_mesh'
            ? 10
            : 6;
    ctx.strokeStyle = spokeColor;
    ctx.lineWidth = style === 'advan_3' ? 3.2 : style === 'bbs_mesh' ? 1.4 : 2.2;
    for (let i = 0; i < spokeCount; i++) {
      const a = (i * Math.PI * 2) / spokeCount;
      ctx.beginPath();
      ctx.moveTo(16, 16);
      ctx.lineTo(16 + Math.cos(a) * 9.4, 16 + Math.sin(a) * 9.4);
      ctx.stroke();
    }

    // Center hub cap
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(14, 14, 4, 4);
    return toPixelTex(c);
  });
}

export function getAlloyWheelTexture(): THREE.CanvasTexture {
  return getWheelTexture('alloy_5');
}

/**
 * Crisp Japanese license plate texture (white private or green commercial/taxi plate).
 */
export function getJapanesePlateTexture(
  code: string = '32-99',
  commercial: boolean = false
): THREE.CanvasTexture {
  return cached(`plate_${code}_${commercial ? 'c' : 'p'}`, () => {
    const [c, ctx] = makeCanvas(48, 24);
    ctx.fillStyle = commercial ? '#14532d' : '#f1f5f9';
    ctx.fillRect(0, 0, 48, 24);
    ctx.strokeStyle = commercial ? '#dcfce7' : '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 46, 22);

    ctx.fillStyle = commercial ? '#f8fafc' : '#166534';
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TOKYO 300', 24, 8);
    ctx.font = 'bold 11px monospace';
    ctx.fillText(code, 24, 19);
    return toPixelTex(c);
  });
}

/**
 * Pixel-art JDM / passenger side panel texture with doors, creases, handles,
 * two-tone lower cladding, racing stripes, taxi checkers, or Keishicho police livery!
 */
export function getJdmSidePanelTexture(
  bodyHex: string,
  accentHex: string,
  hasStripeOrLivery: boolean | LiveryStyle
): THREE.CanvasTexture {
  const livery: LiveryStyle =
    typeof hasStripeOrLivery === 'boolean'
      ? hasStripeOrLivery
        ? 'stripe'
        : 'clean'
      : hasStripeOrLivery;

  return cached(`car_side_${bodyHex}_${accentHex}_${livery}`, () => {
    const [c, ctx] = makeCanvas(128, 36);
    ctx.fillStyle = bodyHex;
    ctx.fillRect(0, 0, 128, 36);

    // Subtle metallic shoulder highlight
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(0, 2, 128, 3);

    if (livery === 'police') {
      // Classic Tokyo Keishicho black lower hull + white upper hull
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 18, 128, 18);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(46, 18, 38, 6);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(58, 11, 12, 4);
    } else if (livery === 'two_tone') {
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, 22, 128, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(0, 21, 128, 1);
    } else if (livery === 'taxi') {
      // Iconic checkered taxi belt stripe
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, 16, 128, 6);
      for (let x = 0; x < 128; x += 8) {
        ctx.fillStyle = (x / 8) % 2 === 0 ? '#111827' : '#f8fafc';
        ctx.fillRect(x, 17, 4, 4);
      }
    } else if (livery === 'stripe') {
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, 19, 128, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 18, 128, 1);
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, 27, 128, 9);
    }

    // Body character crease
    ctx.fillStyle = 'rgba(0,0,0,0.20)';
    ctx.fillRect(4, 14, 120, 2);

    // Door panel seams
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(42, 2, 2, 30);
    ctx.fillRect(86, 2, 2, 30);

    // Door handles
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(74, 9, 8, 3);
    ctx.fillRect(96, 9, 7, 3);

    // Front fender side marker
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(24, 17, 4, 2);

    return toPixelTex(c);
  });
}

/**
 * Corrugated freight box truck & shipping container side texture with Japanese logistics livery.
 */
export function getBoxTruckSideTexture(bodyHex: string, accentHex: string): THREE.CanvasTexture {
  return cached(`truck_side_${bodyHex}_${accentHex}`, () => {
    const [c, ctx] = makeCanvas(128, 64);
    ctx.fillStyle = bodyHex;
    ctx.fillRect(0, 0, 128, 64);

    // Vertical corrugated ribs
    for (let x = 4; x < 126; x += 6) {
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(x, 4, 2, 54);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x + 2, 4, 1, 54);
    }

    // Aluminum top/bottom rail trim
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 128, 5);
    ctx.fillRect(0, 57, 128, 7);

    // Bold logistics livery stripe & graphic block
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 34, 128, 7);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 33, 128, 1);
    ctx.fillRect(18, 14, 34, 14);
    ctx.fillStyle = accentHex;
    ctx.fillRect(21, 17, 28, 8);

    // Amber side marker lamps along bottom skirt
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(10, 59, 8, 3);
    ctx.fillRect(60, 59, 8, 3);
    ctx.fillRect(110, 59, 8, 3);

    return toPixelTex(c);
  });
}

export function getBoxTruckRearTexture(bodyHex: string, accentHex: string): THREE.CanvasTexture {
  return cached(`truck_rear_${bodyHex}_${accentHex}`, () => {
    const [c, ctx] = makeCanvas(64, 64);
    ctx.fillStyle = bodyHex;
    ctx.fillRect(0, 0, 64, 64);

    // Outer metallic frame
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 60, 60);

    // Horizontal roll-up cargo slats
    for (let y = 10; y < 54; y += 7) {
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.fillRect(5, y, 54, 1);
    }

    // Dual rear vertical locking rods & handles
    ctx.fillStyle = '#475569';
    ctx.fillRect(22, 5, 2, 52);
    ctx.fillRect(40, 5, 2, 52);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(20, 35, 6, 8);
    ctx.fillRect(38, 35, 6, 8);

    // Center split seam
    ctx.fillStyle = '#334155';
    ctx.fillRect(31, 4, 2, 54);

    // Red/white reflective DOT chevron safety strip
    for (let x = 6; x < 58; x += 8) {
      ctx.fillStyle = (x / 8) % 2 === 0 ? '#ef4444' : '#f8fafc';
      ctx.fillRect(x, 55, 6, 4);
    }

    return toPixelTex(c);
  });
}

/**
 * Detailed Tokyo commuter/express bus side texture with framed tinted windows & livery stripe.
 */
export function getBusSideTexture(bodyHex: string, accentHex: string): THREE.CanvasTexture {
  return cached(`bus_side_${bodyHex}_${accentHex}`, () => {
    const [c, ctx] = makeCanvas(160, 64);
    ctx.fillStyle = bodyHex;
    ctx.fillRect(0, 0, 160, 64);

    // Lower livery stripe
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 38, 160, 14);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 36, 160, 2);

    // Framed dark tinted passenger windows
    for (let x = 8; x < 146; x += 22) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x, 8, 18, 22);
      ctx.fillStyle = 'rgba(148, 197, 255, 0.24)';
      ctx.fillRect(x + 2, 10, 14, 4);
      ctx.fillStyle = '#334155';
      ctx.fillRect(x + 8, 8, 2, 22);
    }

    // Lower luggage bay hatch seams
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let x = 24; x < 140; x += 28) {
      ctx.fillRect(x, 52, 2, 10);
    }

    return toPixelTex(c);
  });
}

/**
 * Detailed delivery van side texture with sliding door seam, upper window band & accent stripe.
 */
export function getVanSideTexture(bodyHex: string, accentHex: string): THREE.CanvasTexture {
  return cached(`van_side_${bodyHex}_${accentHex}`, () => {
    const [c, ctx] = makeCanvas(128, 56);
    ctx.fillStyle = bodyHex;
    ctx.fillRect(0, 0, 128, 56);

    // Upper side glass windows
    ctx.fillStyle = '#0f1b2e';
    ctx.fillRect(8, 8, 28, 16);
    ctx.fillRect(42, 8, 36, 16);
    ctx.fillRect(84, 8, 34, 16);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.22)';
    ctx.fillRect(10, 10, 24, 3);
    ctx.fillRect(44, 10, 32, 3);
    ctx.fillRect(86, 10, 30, 3);

    // Sliding door rail & belt stripe
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 34, 128, 5);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(38, 6, 2, 46);
    ctx.fillRect(80, 6, 2, 46);

    // Door handles
    ctx.fillStyle = '#111827';
    ctx.fillRect(30, 28, 6, 3);
    ctx.fillRect(42, 28, 7, 3);

    return toPixelTex(c);
  });
}
