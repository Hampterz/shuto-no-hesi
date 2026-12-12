import React, { useEffect, useRef } from 'react';
import { getRoadBoundsAtZ } from '../game/roadLayout';
import {
  HIGHWAY_CONFIG,
  MapId,
  NpcVehicle,
  PlayerPhysicsState,
  RemoteRacerState,
  laneToX,
  roadCurveOffset,
} from '../game/types';

export interface MinimapDataRef {
  player: PlayerPhysicsState;
  npcs: NpcVehicle[];
  remoteRacers: RemoteRacerState[];
  selfId: string;
  mapId?: MapId;
  oncomingTraffic?: boolean;
}

interface MinimapCanvasProps {
  dataRef: React.RefObject<MinimapDataRef>;
}

/**
 * Tactical Highway Radar mini-map (lower-left corner).
 * Drawn onto a crisp 84x114 low-res pixel buffer scaled cleanly with nearest-neighbor filtering,
 * featuring concentric range arcs, directional chevrons, oncoming arrows, and red/blue cop alerts.
 */
export const MinimapCanvas: React.FC<MinimapCanvasProps> = ({ dataRef }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    let lastDraw = 0;

    const drawChevronUp = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      w: number,
      h: number,
      fill: string,
      outline: string = '#050811'
    ) => {
      const halfW = Math.max(2, Math.floor(w * 0.5));
      const halfH = Math.max(2, Math.floor(h * 0.5));
      // Outline
      ctx.fillStyle = outline;
      ctx.fillRect(cx - halfW - 1, cy - halfH, halfW * 2 + 2, h + 1);
      ctx.fillRect(cx - 1, cy - halfH - 2, 2, 2);
      // Body + pointed nose
      ctx.fillStyle = fill;
      ctx.fillRect(cx - halfW, cy - halfH + 2, halfW * 2, Math.max(2, h - 2));
      ctx.fillRect(cx - Math.max(1, halfW - 1), cy - halfH, Math.max(2, (halfW - 1) * 2), 2);
      ctx.fillRect(cx - 1, cy - halfH - 1, 2, 2);
    };

    const drawChevronDown = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      w: number,
      h: number,
      fill: string,
      outline: string = '#f43f5e'
    ) => {
      const halfW = Math.max(2, Math.floor(w * 0.5));
      const halfH = Math.max(2, Math.floor(h * 0.5));
      ctx.fillStyle = outline;
      ctx.fillRect(cx - halfW - 1, cy - halfH - 1, halfW * 2 + 2, h + 1);
      ctx.fillRect(cx - 1, cy + halfH, 2, 2);
      ctx.fillStyle = fill;
      ctx.fillRect(cx - halfW, cy - halfH, halfW * 2, Math.max(2, h - 2));
      ctx.fillRect(cx - Math.max(1, halfW - 1), cy + halfH - 2, Math.max(2, (halfW - 1) * 2), 2);
      ctx.fillRect(cx - 1, cy + halfH - 1, 2, 2);
    };

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      if (now - lastDraw < 65) return; // ~15Hz smooth retro radar update
      lastDraw = now;

      const canvas = canvasRef.current;
      const data = dataRef.current;
      if (!canvas || !data) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = canvas.width;
      const H = canvas.height;
      const topBarH = 11;
      ctx.imageSmoothingEnabled = false;

      // Deep tactical radar backdrop
      ctx.fillStyle = '#060b16';
      ctx.fillRect(0, 0, W, H);

      // Subtle tactical grid
      ctx.fillStyle = '#0c162b';
      for (let gx = 14; gx < W; gx += 14) {
        ctx.fillRect(gx, topBarH, 1, H - topBarH);
      }
      for (let gy = topBarH + 14; gy < H; gy += 14) {
        ctx.fillRect(0, gy, W, 1);
      }

      const player = data.player;
      const playerZ = player.z;
      const activeMap: MapId = data.mapId ?? 'shuto_c1';
      const oncomingOn = Boolean(data.oncomingTraffic);
      const baseCurve = roadCurveOffset(playerZ, activeMap);
      const roadWpx = oncomingOn ? 42 : 52;
      const centerShiftX = oncomingOn ? 10 : 0;
      const playerScreenY = Math.round(H * 0.70);
      const metersPerPx = 1.75;

      const toMapX = (roadX: number, worldZ: number) => {
        const curveDelta = (roadCurveOffset(worldZ, activeMap) - baseCurve) * 0.52;
        const normX = roadX / HIGHWAY_CONFIG.ROAD_HALF_WIDTH;
        return Math.round(W * 0.5 + centerShiftX + curveDelta + normX * (roadWpx * 0.48));
      };
      const toMapY = (worldZ: number) => {
        const dz = worldZ - playerZ;
        return Math.round(playerScreenY - dz / metersPerPx);
      };

      const px = toMapX(player.x, playerZ);
      const py = playerScreenY;

      // Concentric tactical radar rings centered on player
      ctx.strokeStyle = '#142645';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px, py, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py, 48, 0, Math.PI * 2);
      ctx.stroke();

      // Dynamic 3-to-5 lane curved highway ribbon (+ optional 2-lane oncoming side)
      let currentLaneCount = 4;
      for (let y = topBarH; y < H; y += 2) {
        const worldZ = playerZ + (playerScreenY - y) * metersPerPx;
        const bounds = getRoadBoundsAtZ(worldZ, activeMap);
        if (Math.abs(y - py) <= 1) currentLaneCount = bounds.laneCount;
        const leftX = toMapX(bounds.leftEdgeX, worldZ);
        const rightX = toMapX(bounds.rightEdgeX, worldZ);
        const curWidth = Math.max(10, rightX - leftX);

        if (oncomingOn) {
          const oncOuterX = toMapX(-18.0, worldZ);
          const oncInnerX = toMapX(-10.8, worldZ);
          ctx.fillStyle = '#f43f5e';
          ctx.fillRect(oncOuterX - 2, y, Math.max(4, oncInnerX - oncOuterX) + 2, 2);
          ctx.fillStyle = '#251324';
          ctx.fillRect(oncOuterX, y, Math.max(4, oncInnerX - oncOuterX), 2);
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(oncInnerX, y, Math.max(2, leftX - oncInnerX), 2);
        }

        ctx.fillStyle = bounds.isNarrowing ? '#f59e0b' : '#38bdf8';
        ctx.fillRect(leftX - (oncomingOn ? 0 : 1), y, curWidth + (oncomingOn ? 1 : 2), 2);

        ctx.fillStyle = '#1b263b';
        ctx.fillRect(leftX, y, curWidth, 2);

        const dashPhase = Math.floor(((worldZ % 16) + 16) % 16);
        if (dashPhase < 8) {
          ctx.fillStyle = '#526582';
          for (let l = 1; l <= 4; l++) {
            const dividerWorldX = laneToX(l) - HIGHWAY_CONFIG.LANE_WIDTH * 0.5;
            if (dividerWorldX > bounds.leftEdgeX + 0.6 && dividerWorldX < bounds.rightEdgeX - 0.6) {
              const lx = toMapX(dividerWorldX, worldZ);
              ctx.fillRect(lx, y, 1, 2);
            }
          }
          if (oncomingOn) {
            ctx.fillStyle = '#fda4af';
            ctx.fillRect(toMapX(-14.4, worldZ), y, 1, 2);
          }
        }
      }

      const blinkPhase = Math.floor(now / 150) % 2 === 0;

      // Draw NPC vehicles with directional chevrons & crash/oncoming markers
      for (let i = 0; i < data.npcs.length; i++) {
        const npc = data.npcs[i];
        const my = toMapY(npc.z);
        if (my < topBarH - 4 || my > H + 6) continue;
        const mx = toMapX(npc.x, npc.z);
        const h =
          npc.type === 'semi_truck'
            ? 10
            : npc.type === 'bus'
              ? 8
              : npc.type === 'box_truck' || npc.type === 'flatbed_truck'
                ? 7
                : 5;

        const isCrashing = (npc.crashSpinTimer ?? 0) > 0.05;
        if (npc.isOncoming) {
          drawChevronDown(ctx, mx, my, 4, h, '#f8fafc', '#f43f5e');
        } else if (isCrashing) {
          // Spinning / wrecked vehicle flashes amber diamond
          ctx.fillStyle = '#050811';
          ctx.fillRect(mx - 4, my - 4, 8, 8);
          ctx.fillStyle = blinkPhase ? '#fbbf24' : '#f97316';
          ctx.fillRect(mx - 3, my - 2, 6, 4);
          ctx.fillRect(mx - 2, my - 3, 4, 6);
        } else {
          const fill = npc.isBraking ? '#ff5252' : '#e11d48';
          drawChevronUp(ctx, mx, my, 4, h, fill, '#050811');
        }
      }

      // Check Cop proximity & draw rival racers + strobing Police interceptors
      let copNearAhead = false;
      let copNearBehind = false;

      for (let i = 0; i < data.remoteRacers.length; i++) {
        const r = data.remoteRacers[i];
        if (r.id === data.selfId) continue;

        const isCop = r.role === 'cop';
        const dz = r.z - playerZ;
        if (isCop && Math.abs(dz) <= 95) {
          if (dz >= 0) copNearAhead = true;
          else copNearBehind = true;
        }

        const my = toMapY(r.z);
        if (my < topBarH - 4 || my > H + 6) continue;
        const mx = toMapX(r.x, r.z);

        if (isCop) {
          // Expanding radar alert ring around police interceptor
          const pulseR = 6 + ((now / 70) % 7);
          ctx.strokeStyle = blinkPhase ? 'rgba(56, 189, 248, 0.85)' : 'rgba(239, 68, 68, 0.85)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(mx, my, pulseR, 0, Math.PI * 2);
          ctx.stroke();

          // White/navy cruiser body + alternating Red & Blue strobe roof pips
          drawChevronUp(ctx, mx, my, 6, 7, '#f8fafc', '#0b162a');
          ctx.fillStyle = blinkPhase ? '#ef4444' : '#38bdf8';
          ctx.fillRect(mx - 2, my - 1, 2, 2);
          ctx.fillStyle = blinkPhase ? '#38bdf8' : '#ef4444';
          ctx.fillRect(mx, my - 1, 2, 2);
        } else {
          drawChevronUp(ctx, mx, my, 5, 7, r.tagColor || '#facc15', '#05070d');
        }
      }

      // Draw Player Chevron Arrow (bright cyan/blue with white spine)
      ctx.fillStyle = '#05070d';
      ctx.fillRect(px - 4, py - 5, 8, 10);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(px - 3, py - 2, 6, 6);
      ctx.fillRect(px - 2, py - 4, 4, 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(px - 1, py - 5, 2, 5);

      // Tactical Header Strip + Cop Proximity Alert Bar
      const copAlert = copNearAhead || copNearBehind;
      ctx.fillStyle = copAlert ? (blinkPhase ? '#2b0b16' : '#0b1c3a') : '#081224';
      ctx.fillRect(0, 0, W, topBarH);
      ctx.fillStyle = copAlert ? (blinkPhase ? '#ef4444' : '#38bdf8') : '#1e3a5f';
      ctx.fillRect(0, topBarH - 1, W, 1);

      ctx.font = 'bold 7px monospace';
      ctx.textAlign = 'left';
      if (copAlert) {
        ctx.fillStyle = blinkPhase ? '#fca5a5' : '#bae6fd';
        ctx.fillText(copNearBehind && !copNearAhead ? 'COP REAR!' : 'COP NEAR!', 3, 8);
      } else {
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('RADAR', 3, 8);
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = copAlert ? '#fde047' : '#94a3b8';
      ctx.fillText(`${currentLaneCount}L`, W - 3, 8);

      // Edge strobe strips when a Cop is closing in ahead or behind
      if (copNearAhead) {
        ctx.fillStyle = blinkPhase ? '#ef4444' : '#38bdf8';
        ctx.fillRect(0, topBarH, W, 2);
      }
      if (copNearBehind) {
        ctx.fillStyle = blinkPhase ? '#38bdf8' : '#ef4444';
        ctx.fillRect(0, H - 2, W, 2);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [dataRef]);

  return (
    <div
      className="pixel-panel p-1 select-none"
      aria-label="Tactical Highway Radar Mini-map"
      data-testid="highway-minimap"
    >
      <canvas
        ref={canvasRef}
        width={84}
        height={114}
        className="pixel-canvas block w-[132px] h-[178px] sm:w-[152px] sm:h-[204px]"
      />
    </div>
  );
};
