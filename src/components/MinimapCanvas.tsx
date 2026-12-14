import React, { useEffect, useRef } from 'react';
import { getRoadBoundsAtZ, getRoadHazardAtZ } from '../game/roadLayout';
import {
  HIGHWAY_CONFIG,
  MapId,
  NpcVehicle,
  PlayerPhysicsState,
  PlayerRole,
  RemoteRacerState,
  laneToX,
  roadCurveOffset,
} from '../game/types';

export interface MinimapDataRef {
  player: PlayerPhysicsState;
  npcs: NpcVehicle[];
  remoteRacers: RemoteRacerState[];
  selfId: string;
  viewerRole?: PlayerRole;
  mapId?: MapId;
  oncomingTraffic?: boolean;
  roadSplitsEnabled?: boolean;
  constructionZonesEnabled?: boolean;
}

interface MinimapCanvasProps {
  dataRef: React.RefObject<MinimapDataRef>;
}

/**
 * Semi-transparent Tactical Highway Radar mini-map (lower-left corner).
 * Lets the live 3D Shuto highway stay visible behind the radar while clearly showing
 * lane counts, JCT forks, construction closures, jackknifed trucks, roadblocks, rivals & cops.
 */
export const MinimapCanvas: React.FC<MinimapCanvasProps> = ({ dataRef }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    let lastDraw = 0;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;

    const drawChevronUp = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      w: number,
      h: number,
      fill: string,
      outline: string = 'rgba(5, 8, 17, 0.85)'
    ) => {
      const halfW = Math.max(2, Math.floor(w * 0.5));
      const halfH = Math.max(2, Math.floor(h * 0.5));
      ctx.fillStyle = outline;
      ctx.fillRect(cx - halfW - 1, cy - halfH, halfW * 2 + 2, h + 1);
      ctx.fillRect(cx - 1, cy - halfH - 2, 2, 2);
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

      const data = dataRef.current;
      if (!canvas || !ctx || !data) return;

      const W = canvas.width;
      const H = canvas.height;
      const topBarH = 11;
      ctx.imageSmoothingEnabled = false;

      // Clear & draw translucent tactical radar tint so highway shows cleanly behind it
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(6, 11, 22, 0.34)';
      ctx.fillRect(0, 0, W, H);

      // Subtle translucent tactical grid
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      for (let gx = 16; gx < W; gx += 16) {
        ctx.fillRect(gx, topBarH, 1, H - topBarH);
      }
      for (let gy = topBarH + 16; gy < H; gy += 16) {
        ctx.fillRect(0, gy, W, 1);
      }

      const player = data.player;
      const playerZ = player.z;
      const activeMap: MapId = data.mapId ?? 'shuto_c1';
      const oncomingOn = Boolean(data.oncomingTraffic);
      const hazardOpts = {
        roadSplitsEnabled: data.roadSplitsEnabled,
        constructionZonesEnabled: data.constructionZonesEnabled,
      };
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
      const blinkPhase = Math.floor(now / 150) % 2 === 0;

      // Subtle concentric radar arcs
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px, py, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py, 46, 0, Math.PI * 2);
      ctx.stroke();

      // Dynamic 3-to-5 lane curved highway ribbon + JCT Fork gore + Construction lane closures
      let currentLaneCount = 4;
      for (let y = topBarH; y < H; y += 2) {
        const worldZ = playerZ + (playerScreenY - y) * metersPerPx;
        const bounds = getRoadBoundsAtZ(worldZ, activeMap, hazardOpts);
        const hazard = getRoadHazardAtZ(worldZ, activeMap, hazardOpts);
        if (Math.abs(y - py) <= 1) currentLaneCount = bounds.laneCount;
        const leftX = toMapX(bounds.leftEdgeX, worldZ);
        const rightX = toMapX(bounds.rightEdgeX, worldZ);
        const curWidth = Math.max(10, rightX - leftX);

        if (oncomingOn) {
          const oncOuterX = toMapX(-18.0, worldZ);
          const oncInnerX = toMapX(-10.8, worldZ);
          ctx.fillStyle = 'rgba(244, 63, 94, 0.65)';
          ctx.fillRect(oncOuterX - 1, y, Math.max(4, oncInnerX - oncOuterX) + 1, 2);
          ctx.fillStyle = 'rgba(37, 19, 36, 0.52)';
          ctx.fillRect(oncOuterX, y, Math.max(4, oncInnerX - oncOuterX), 2);
          ctx.fillStyle = 'rgba(245, 158, 11, 0.72)';
          ctx.fillRect(oncInnerX, y, Math.max(2, leftX - oncInnerX), 2);
        }

        ctx.fillStyle = bounds.isNarrowing
          ? 'rgba(245, 158, 11, 0.78)'
          : 'rgba(56, 189, 248, 0.68)';
        ctx.fillRect(leftX - (oncomingOn ? 0 : 1), y, curWidth + (oncomingOn ? 1 : 2), 2);

        ctx.fillStyle = 'rgba(20, 32, 54, 0.54)';
        ctx.fillRect(leftX, y, curWidth, 2);

        // Draw JCT Fork concrete center gore split
        if (hazard.fork?.active && hazard.fork.dividerRightX > 0.35) {
          const goreL = toMapX(hazard.fork.dividerLeftX, worldZ);
          const goreR = toMapX(hazard.fork.dividerRightX, worldZ);
          ctx.fillStyle = 'rgba(245, 158, 11, 0.85)';
          ctx.fillRect(goreL, y, Math.max(2, goreR - goreL), 2);
        }

        // Draw Dynamic Construction closed lane strip
        if (hazard.construction?.active) {
          const cL = toMapX(hazard.construction.blockedMinX, worldZ);
          const cR = toMapX(hazard.construction.blockedMaxX, worldZ);
          const stripe = ((y + (blinkPhase ? 2 : 0)) >> 2) % 2 === 0;
          ctx.fillStyle = stripe ? 'rgba(249, 115, 22, 0.82)' : 'rgba(24, 18, 14, 0.65)';
          ctx.fillRect(cL, y, Math.max(3, cR - cL), 2);
        }

        const dashPhase = Math.floor(((worldZ % 16) + 16) % 16);
        if (dashPhase < 8) {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.46)';
          for (let l = 1; l <= 4; l++) {
            const dividerWorldX = laneToX(l) - HIGHWAY_CONFIG.LANE_WIDTH * 0.5;
            if (dividerWorldX > bounds.leftEdgeX + 0.6 && dividerWorldX < bounds.rightEdgeX - 0.6) {
              const lx = toMapX(dividerWorldX, worldZ);
              ctx.fillRect(lx, y, 1, 2);
            }
          }
          if (oncomingOn) {
            ctx.fillStyle = 'rgba(253, 164, 175, 0.6)';
            ctx.fillRect(toMapX(-14.4, worldZ), y, 1, 2);
          }
        }
      }

      // Draw NPC vehicles (with special markers for jackknifed tunnel trucks & police roadblocks!)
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
        if (npc.tunnelJackknife) {
          // Jackknifed tunnel truck blocking lanes: wide amber/red hazard bar
          ctx.fillStyle = '#050811';
          ctx.fillRect(mx - 8, my - 3, 16, 6);
          ctx.fillStyle = blinkPhase ? '#fbbf24' : '#ef4444';
          ctx.fillRect(mx - 7, my - 2, 14, 4);
        } else if (npc.isRoadblock) {
          // Rolling police roadblock cruiser
          ctx.fillStyle = '#050811';
          ctx.fillRect(mx - 6, my - 3, 12, 6);
          ctx.fillStyle = blinkPhase ? '#38bdf8' : '#ef4444';
          ctx.fillRect(mx - 5, my - 2, 5, 4);
          ctx.fillStyle = blinkPhase ? '#ef4444' : '#38bdf8';
          ctx.fillRect(mx, my - 2, 5, 4);
        } else if (npc.isOncoming) {
          drawChevronDown(ctx, mx, my, 4, h, '#f8fafc', '#f43f5e');
        } else if (isCrashing) {
          ctx.fillStyle = '#050811';
          ctx.fillRect(mx - 4, my - 4, 8, 8);
          ctx.fillStyle = blinkPhase ? '#fbbf24' : '#f97316';
          ctx.fillRect(mx - 3, my - 2, 6, 4);
          ctx.fillRect(mx - 2, my - 3, 4, 6);
        } else {
          const fill = npc.isBraking ? '#ff5252' : '#e11d48';
          drawChevronUp(ctx, mx, my, 4, h, fill, 'rgba(5, 8, 17, 0.85)');
        }
      }

      // Check Cop proximity & draw rival racers + strobing Police interceptors
      let copNearAhead = false;
      let copNearBehind = false;

      for (let i = 0; i < data.remoteRacers.length; i++) {
        const r = data.remoteRacers[i];
        if (r.id === data.selfId || r.bustedOut) continue;
        // Radar Jammer hides active robber from Cop players' radar
        if (data.viewerRole === 'cop' && r.role !== 'cop' && r.jammerActive) continue;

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
          const pulseR = 6 + ((now / 70) % 7);
          ctx.strokeStyle = blinkPhase ? 'rgba(56, 189, 248, 0.85)' : 'rgba(239, 68, 68, 0.85)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(mx, my, pulseR, 0, Math.PI * 2);
          ctx.stroke();

          drawChevronUp(ctx, mx, my, 6, 7, '#f8fafc', '#0b162a');
          ctx.fillStyle = blinkPhase ? '#ef4444' : '#38bdf8';
          ctx.fillRect(mx - 2, my - 1, 2, 2);
          ctx.fillStyle = blinkPhase ? '#38bdf8' : '#ef4444';
          ctx.fillRect(mx, my - 1, 2, 2);
        } else {
          if (r.hasCrown) {
            const crownR = 5 + ((now / 120) % 4);
            ctx.strokeStyle = blinkPhase ? '#fde047' : '#f59e0b';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(mx, my, crownR, 0, Math.PI * 2);
            ctx.stroke();
          }
          drawChevronUp(ctx, mx, my, 5, 7, r.hasCrown ? '#fde047' : r.tagColor || '#facc15', '#05070d');
        }
      }

      // Draw Player Chevron Arrow
      ctx.fillStyle = 'rgba(5, 7, 13, 0.9)';
      ctx.fillRect(px - 4, py - 5, 8, 10);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(px - 3, py - 2, 6, 6);
      ctx.fillRect(px - 2, py - 4, 4, 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(px - 1, py - 5, 2, 5);

      // Translucent Tactical Header Strip + Cop Proximity Alert Bar
      const copAlert = copNearAhead || copNearBehind;
      ctx.fillStyle = copAlert
        ? blinkPhase
          ? 'rgba(69, 10, 26, 0.72)'
          : 'rgba(11, 28, 58, 0.72)'
        : 'rgba(8, 18, 36, 0.56)';
      ctx.fillRect(0, 0, W, topBarH);
      ctx.fillStyle = copAlert
        ? blinkPhase
          ? '#ef4444'
          : '#38bdf8'
        : 'rgba(56, 189, 248, 0.45)';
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
      ctx.fillStyle = copAlert ? '#fde047' : '#cbd5e1';
      ctx.fillText(`${currentLaneCount}L`, W - 3, 8);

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
      className="p-0.5 select-none bg-[#060b16]/32 border border-cyan-400/35"
      aria-label="Tactical Highway Radar Mini-map"
      data-testid="highway-minimap"
    >
      <canvas
        ref={canvasRef}
        width={84}
        height={114}
        className="pixel-canvas block w-[124px] h-[168px] sm:w-[140px] sm:h-[188px]"
      />
    </div>
  );
};
