import * as THREE from 'three';

function makePixelCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

function finalizePixelTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * 5-lane rain-slicked Shuto Expressway asphalt with Bayer-dithered wet neon reflections
 * matching the iconic wet checkerboard road shimmer in all 3 reference screenshots.
 */
export function createWetHighwayRoadTexture(
  roadTint: string,
  reflA: string,
  reflB: string
): THREE.CanvasTexture {
  const W = 256;
  const H = 256;
  const [canvas, ctx] = makePixelCanvas(W, H);

  // Base dark wet asphalt
  ctx.fillStyle = roadTint;
  ctx.fillRect(0, 0, W, H);

  // Subtle pixel grain & wheel rut bands per lane (5 lanes across 256px)
  const laneW = W / 5;
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const hash = ((x * 73856093) ^ (y * 19349663)) & 255;
      if (hash < 34) {
        ctx.fillStyle = 'rgba(255,255,255,0.045)';
        ctx.fillRect(x, y, 2, 2);
      } else if (hash > 224) {
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  // Dark tire tracks down each lane center + glossy wet puddle strips with Bayer dithering
  for (let lane = 0; lane < 5; lane++) {
    const cx = Math.floor((lane + 0.5) * laneW);
    ctx.fillStyle = 'rgba(5, 8, 14, 0.30)';
    ctx.fillRect(cx - 13, 0, 7, H);
    ctx.fillRect(cx + 6, 0, 7, H);

    // Subtle longitudinal tire-rut & asphalt motion streaks so road speed reads immediately
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.fillRect(cx - 10, (lane * 47) % H, 2, 28);
    ctx.fillRect(cx + 8, (lane * 83 + 120) % H, 2, 32);

    // Dithered wet puddle specular reflection bands (elongated along road for clear speed flow!)
    const tint = lane % 2 === 0 ? reflA : reflB;
    ctx.fillStyle = tint;
    for (let py = 0; py < H; py += 6) {
      const wave = Math.sin(py * 0.05 + lane * 1.9);
      if (wave > -0.15) {
        for (let px = -14; px <= 14; px += 4) {
          const checker = ((px >> 2) + (py / 6 | 0)) & 1;
          if (checker === 0 && Math.abs(px) < 10 + wave * 5) {
            ctx.globalAlpha = lane === 2 ? 0.16 : 0.22;
            ctx.fillRect(cx + px, py, 2, 5);
          }
        }
      }
    }
    ctx.globalAlpha = 1.0;
  }

  // Outer solid white shoulder lines
  ctx.fillStyle = '#d9e2ec';
  ctx.fillRect(4, 0, 4, H);
  ctx.fillRect(W - 8, 0, 4, H);

  // 4 crisp Shuto Expressway dashed lane dividers (1 long 2.5m stripe per 5.5m tile -> unmistakable speed rush!)
  ctx.fillStyle = '#e8eff7';
  for (let i = 1; i <= 4; i++) {
    const lx = Math.round(i * laneW) - 2;
    ctx.fillRect(lx, 26, 4, 118);
  }

  // Subtle center-lane dithered wet sheen streaks
  ctx.fillStyle = 'rgba(255, 255, 255, 0.065)';
  for (let y = 0; y < H; y += 8) {
    for (let x = 8; x < W - 8; x += 8) {
      if (((x / 8 + y / 8) & 1) === 0) {
        ctx.fillRect(x, y, 3, 5);
      }
    }
  }

  const tex = finalizePixelTexture(canvas, 1, 4, true);
  return tex;
}

/**
 * Shuto Expressway ribbed concrete Jersey barrier + dark acoustic fence panels.
 */
export function createGuardrailWallTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makePixelCanvas(128, 64);

  // Upper acoustic mesh fence panel (grey-slate grid)
  ctx.fillStyle = '#2d3748';
  ctx.fillRect(0, 0, 128, 36);
  ctx.fillStyle = '#1e2533';
  for (let y = 2; y < 34; y += 4) {
    ctx.fillRect(0, y, 128, 2);
  }
  for (let x = 0; x < 128; x += 16) {
    ctx.fillStyle = '#475569';
    ctx.fillRect(x, 0, 3, 36);
  }

  // W-beam galvanized steel rail
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 36, 128, 10);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 37, 128, 2);
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 41, 128, 2);
  // Amber chevron reflector tabs
  ctx.fillStyle = '#fb923c';
  ctx.fillRect(28, 39, 5, 3);
  ctx.fillRect(92, 39, 5, 3);

  // Lower wet concrete Jersey barrier
  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 46, 128, 18);
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 56, 128, 8);
  for (let x = 0; x < 128; x += 32) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(x, 46, 2, 18);
  }

  return finalizePixelTexture(canvas, 38, 1, true);
}

/**
 * Overhead highway LED matrix gantry board texture.
 */
export function createGantrySignTexture(
  leftText: string,
  rightText: string,
  leftAccent = '#4ade80',
  rightAccent = '#f472b6'
): THREE.CanvasTexture {
  const [canvas, ctx] = makePixelCanvas(320, 44);

  ctx.fillStyle = '#090e1a';
  ctx.fillRect(0, 0, 320, 44);

  // Left sign box (bright green expressway LED board)
  ctx.fillStyle = '#071f16';
  ctx.fillRect(6, 4, 148, 36);
  ctx.strokeStyle = leftAccent;
  ctx.lineWidth = 3;
  ctx.strokeRect(7, 5, 146, 34);

  // Right sign box (magenta/amber multiplayer LED board)
  ctx.fillStyle = '#180c26';
  ctx.fillRect(166, 4, 148, 36);
  ctx.strokeStyle = rightAccent;
  ctx.lineWidth = 3;
  ctx.strokeRect(167, 5, 146, 34);

  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = leftAccent;
  ctx.fillText(leftText, 80, 22);

  ctx.fillStyle = rightAccent;
  ctx.fillText(rightText, 240, 22);

  return finalizePixelTexture(canvas, 1, 1, true);
}

/**
 * Tokyo concrete skyscraper window-grid texture (pixelated lit/unlit windows).
 */
export function createBuildingFacadeTexture(
  variant: number,
  windowWarmHex: string,
  windowCoolHex: string
): THREE.CanvasTexture {
  const [canvas, ctx] = makePixelCanvas(64, 128);
  const bases = ['#1a2234', '#21293b', '#17202e', '#262b38'];
  ctx.fillStyle = bases[variant % bases.length];
  ctx.fillRect(0, 0, 64, 128);

  // Structural concrete pilasters
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let x = 0; x < 64; x += 16) {
    ctx.fillRect(x, 0, 2, 128);
  }

  let seed = (variant + 1) * 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 6; y < 122; y += 8) {
    for (let x = 4; x < 60; x += 8) {
      const r = rand();
      if (r < 0.32) {
        ctx.fillStyle = r < 0.17 ? windowWarmHex : windowCoolHex;
        ctx.fillRect(x, y, 5, 4);
      } else if (r < 0.5) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.fillRect(x, y, 5, 4);
      } else {
        ctx.fillStyle = '#0c111d';
        ctx.fillRect(x, y, 5, 4);
      }
    }
  }

  return finalizePixelTexture(canvas, 1, 1, true);
}

/**
 * Glowing retro Japanese / cyber neon billboard textures.
 */
export function createNeonSignTexture(
  text: string,
  bgHex: string,
  fgHex: string,
  borderHex: string,
  vertical = false
): THREE.CanvasTexture {
  const [canvas, ctx] = makePixelCanvas(vertical ? 32 : 96, vertical ? 96 : 36);

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

  ctx.fillStyle = fgHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (vertical) {
    ctx.font = 'bold 14px monospace';
    const chars = Array.from(text);
    const step = (canvas.height - 16) / Math.max(1, chars.length);
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, canvas.width / 2, 12 + idx * step + step * 0.35);
    });
  } else {
    ctx.font = 'bold 15px monospace';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);
  }

  // Pixel dither bars
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < canvas.height; y += 3) {
    ctx.fillRect(0, y, canvas.width, 1);
  }

  return finalizePixelTexture(canvas, 1, 1, true);
}

/**
 * Soft contact shadow beneath every vehicle (optionally with subtle rear taillight wet reflection for NPCs).
 */
export function createCarGroundGlowTexture(glowColor = '#000000'): THREE.CanvasTexture {
  const [canvas, ctx] = makePixelCanvas(64, 96);
  ctx.clearRect(0, 0, 64, 96);

  // Clean dark contact shadow centered under the full wheelbase
  const shadowGrad = ctx.createRadialGradient(32, 46, 5, 32, 46, 30);
  shadowGrad.addColorStop(0, 'rgba(2, 4, 10, 0.90)');
  shadowGrad.addColorStop(0.65, 'rgba(2, 4, 10, 0.56)');
  shadowGrad.addColorStop(1, 'rgba(2, 4, 10, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.save();
  ctx.scale(1, 1.38);
  ctx.fillRect(0, 0, 64, 70);
  ctx.restore();

  // Optional very subtle soft rear taillight reflection (strictly smooth, never checkered!)
  if (glowColor && glowColor !== '#000000' && glowColor !== 'none') {
    const tailGrad = ctx.createRadialGradient(32, 78, 2, 32, 78, 18);
    tailGrad.addColorStop(0, glowColor);
    tailGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = tailGrad;
    ctx.fillRect(8, 60, 48, 34);
    ctx.globalAlpha = 1.0;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Weathered Tokyo Shuto concrete Jersey barrier texture with expansion seams & yellow/black chevron band.
 */
export function createConcreteJerseyDividerTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makePixelCanvas(128, 64);

  // Weathered poured concrete base
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, 128, 64);

  // Top highlight & lower road-spray grime gradient
  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 0, 128, 14);
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 44, 128, 20);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 56, 128, 8);

  // Concrete panel vertical expansion joints
  for (let x = 0; x < 128; x += 32) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x, 0, 2, 64);
    ctx.fillStyle = 'rgba(203, 213, 225, 0.16)';
    ctx.fillRect(x + 2, 0, 1, 64);
  }

  // Subtle weathered concrete grain
  for (let y = 4; y < 58; y += 4) {
    for (let x = 3; x < 126; x += 6) {
      ctx.fillStyle = (x + y) % 12 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.12)';
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Sleek reflective yellow/black diagonal safety strip along mid-band (not a solid orange slab!)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 22, 128, 10);
  ctx.clip();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 22, 128, 10);
  ctx.fillStyle = '#facc15';
  for (let x = -16; x < 144; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 32);
    ctx.lineTo(x + 7, 32);
    ctx.lineTo(x + 13, 22);
    ctx.lineTo(x + 6, 22);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  return finalizePixelTexture(canvas, 5, 1, true);
}

/**
 * Painted white diagonal chevron gore-island asphalt marking texture for JCT Fork splits.
 */
export function createGoreHatchTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makePixelCanvas(64, 128);
  ctx.fillStyle = '#1a2333';
  ctx.fillRect(0, 0, 64, 128);

  // Solid crisp white border lines on both sides of the gore island
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(2, 0, 4, 128);
  ctx.fillRect(58, 0, 4, 128);

  // Diagonal reflective white chevrons pointing traffic cleanly left & right
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  for (let y = -16; y < 144; y += 22) {
    ctx.beginPath();
    ctx.moveTo(32, y);
    ctx.lineTo(54, y + 14);
    ctx.lineTo(54, y + 21);
    ctx.lineTo(32, y + 7);
    ctx.lineTo(10, y + 21);
    ctx.lineTo(10, y + 14);
    ctx.closePath();
    ctx.fill();
  }

  return finalizePixelTexture(canvas, 1, 3, true);
}

/**
 * Authentic white/orange diagonal striped Type-III highway roadwork barricade texture.
 */
export function createBarricadeStripeTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makePixelCanvas(64, 32);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 64, 32);

  ctx.fillStyle = '#f97316';
  for (let x = -32; x < 96; x += 22) {
    ctx.beginPath();
    ctx.moveTo(x, 32);
    ctx.lineTo(x + 11, 32);
    ctx.lineTo(x + 21, 0);
    ctx.lineTo(x + 10, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Dark metal border frame
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, 61, 29);

  return finalizePixelTexture(canvas, 1, 1, true);
}

/**
 * Ultra-smooth 360° full-chassis neon underglow map with feathered elliptical Gaussian falloff
 * and radial outer vignette mask — zero sharp rectangles or hard quad-edge clipping!
 */
export function createFullCarUnderglowTexture(glowColor = '#38bdf8'): THREE.CanvasTexture {
  const W = 256;
  const H = 384;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, W, H);

  // Helper: converts hex to rgba string for silky multi-stop Gaussian transparency curves
  const c = new THREE.Color(glowColor);
  const r = Math.round(c.r * 255);
  const g = Math.round(c.g * 255);
  const b = Math.round(c.b * 255);
  const rgba = (a: number) => `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;

  const drawSoftEllipse = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    peakAlpha: number,
    whiteCore = false
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    if (whiteCore) {
      grad.addColorStop(0.0, `rgba(255, 255, 255, ${peakAlpha.toFixed(3)})`);
      grad.addColorStop(0.32, rgba(peakAlpha * 0.85));
      grad.addColorStop(0.65, rgba(peakAlpha * 0.28));
      grad.addColorStop(1.0, rgba(0));
    } else {
      grad.addColorStop(0.0, rgba(peakAlpha));
      grad.addColorStop(0.35, rgba(peakAlpha * 0.68));
      grad.addColorStop(0.68, rgba(peakAlpha * 0.22));
      grad.addColorStop(0.90, rgba(peakAlpha * 0.04));
      grad.addColorStop(1.0, rgba(0));
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // 1. Wide soft outer ambient asphalt halo (fully contained inside canvas!)
  drawSoftEllipse(W * 0.5, H * 0.5, W * 0.44, H * 0.43, 0.52);

  // 2. Smooth overlapping perimeter neon pools along left skirt, right skirt, front lip & rear diffuser
  ctx.globalCompositeOperation = 'lighter';
  // Left & right side-skirt soft glow bands
  drawSoftEllipse(W * 0.30, H * 0.50, W * 0.16, H * 0.31, 0.58);
  drawSoftEllipse(W * 0.70, H * 0.50, W * 0.16, H * 0.31, 0.58);
  // Front & rear bumper soft glow bands
  drawSoftEllipse(W * 0.50, H * 0.24, W * 0.25, H * 0.13, 0.54);
  drawSoftEllipse(W * 0.50, H * 0.76, W * 0.25, H * 0.13, 0.54);
  // Subtle bright inner rim along the sills (very soft, zero rectangular lines!)
  drawSoftEllipse(W * 0.32, H * 0.50, W * 0.065, H * 0.23, 0.36, true);
  drawSoftEllipse(W * 0.68, H * 0.50, W * 0.065, H * 0.23, 0.36, true);
  drawSoftEllipse(W * 0.50, H * 0.26, W * 0.16, H * 0.055, 0.30, true);
  drawSoftEllipse(W * 0.50, H * 0.74, W * 0.16, H * 0.055, 0.30, true);

  // 3. Soft center chassis dark cut-out so glow reads as radiating OUT from underneath the car
  ctx.globalCompositeOperation = 'destination-out';
  ctx.save();
  ctx.translate(W * 0.5, H * 0.5);
  ctx.scale(1, (H * 0.21) / (W * 0.17));
  const innerMask = ctx.createRadialGradient(0, 0, 0, 0, 0, W * 0.17);
  innerMask.addColorStop(0.0, 'rgba(0,0,0,0.68)');
  innerMask.addColorStop(0.65, 'rgba(0,0,0,0.32)');
  innerMask.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = innerMask;
  ctx.beginPath();
  ctx.arc(0, 0, W * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 4. Guaranteed smooth elliptical outer feather mask (0% alpha well before quad border!)
  ctx.globalCompositeOperation = 'destination-in';
  ctx.save();
  ctx.translate(W * 0.5, H * 0.5);
  ctx.scale(1, (H * 0.48) / (W * 0.48));
  const outerMask = ctx.createRadialGradient(0, 0, W * 0.28, 0, 0, W * 0.48);
  outerMask.addColorStop(0.0, 'rgba(255,255,255,1)');
  outerMask.addColorStop(0.62, 'rgba(255,255,255,0.88)');
  outerMask.addColorStop(0.86, 'rgba(255,255,255,0.22)');
  outerMask.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = outerMask;
  ctx.beginPath();
  ctx.arc(0, 0, W * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Sky gradient backdrop texture with subtle retro pixel banding & storm clouds.
 */
export function createSkyBackdropTexture(
  topHex: string,
  midHex: string,
  horizonHex: string
): THREE.CanvasTexture {
  const [canvas, ctx] = makePixelCanvas(128, 96);

  const grad = ctx.createLinearGradient(0, 0, 0, 96);
  grad.addColorStop(0.0, topHex);
  grad.addColorStop(0.54, midHex);
  grad.addColorStop(1.0, horizonHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 96);

  // Retro Bayer dithered cloud streaks in upper-middle sky
  for (let y = 8; y < 68; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const n = Math.sin(x * 0.09 + y * 0.14) * Math.cos(x * 0.05 - y * 0.08);
      if (n > 0.35 && (((x >> 1) + (y >> 1)) & 1) === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(x, y, 2, 2);
      } else if (n < -0.4 && (((x >> 1) + (y >> 1)) & 1) === 1) {
        ctx.fillStyle = 'rgba(0,0,0,0.14)';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  return finalizePixelTexture(canvas, 1, 1, true);
}
