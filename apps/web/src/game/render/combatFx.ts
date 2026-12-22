import {
  CANVAS_WIDTH,
  DEPTH_BAR_WIDTH,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  SHOCK_RADIUS_PX,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
} from '../constants';
import { findTopDugOpeningSpan, castSpotlightRayY } from '../generator';
import type { MobBark, RenderState } from '../types';
import { getViewHeight } from './canvasUtils';

export function drawSpotlightAndGangsters(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const rawOriginWorldY = Math.max(
    SURFACE_GROUND_ROW * TILE_SIZE,
    Math.max(state.cameraY, state.collapseY + 2)
  );
  const span = findTopDugOpeningSpan(state.rows, rawOriginWorldY, state.spotlightX);
  const originWorldY = span.openingY;
  const originScreenY = originWorldY - state.cameraY;

  const maxWobble = Math.max(0, Math.min(10, span.halfWidth - 8));
  const wobble = Math.sin(state.time * 3.5) * maxWobble;
  const clampedCenterX = Math.max(
    span.centerX - Math.max(0, span.halfWidth - 8),
    Math.min(span.centerX + Math.max(0, span.halfWidth - 8), state.spotlightX)
  );
  const beamWorldX = clampedCenterX + wobble;
  const beamX = beamWorldX - state.cameraX;
  const blinded = state.flareBlindTimer > 0;
  const caught = state.phase === 'dying' && state.deathSequence?.cause === 'spotlight';

  if (!blinded) {
    const maxBeamDist = 365;
    const flicker = 0.82 + 0.18 * Math.sin(state.time * 27) * Math.cos(state.time * 11);
    const alertRatio = caught ? 1 : state.suspicion / 100;
    const r = Math.round(250 - alertRatio * 10);
    const g = Math.round(204 - alertRatio * 130);
    const b = Math.round(21 + alertRatio * 40);
    const peakAlpha = (caught ? 0.56 : 0.36) * flicker;

    const rayCount = 24;
    const topHalf = Math.min(18, Math.max(6, span.halfWidth - 2));
    const botHalf = 84;

    const rawTopX: number[] = [];
    const rawBotX: number[] = [];
    const rawHitY: number[] = [];

    for (let i = 0; i <= rayCount; i++) {
      const offsetNorm = (i / rayCount) * 2 - 1;
      const sx = beamWorldX + offsetNorm * topHalf;
      const ex = beamWorldX + offsetNorm * botHalf;
      const hitY = castSpotlightRayY(state.rows, sx, ex, originWorldY, maxBeamDist);
      const frac = Math.max(0, (hitY - originWorldY) / maxBeamDist);
      rawTopX.push(sx);
      rawBotX.push(sx + (ex - sx) * frac);
      rawHitY.push(hitY);
    }

    // Smooth neighboring hit depths so 13px sub-cell steps look soft and organic
    const smoothHitY = rawHitY.map((val, i) => {
      const prev = rawHitY[Math.max(0, i - 1)];
      const next = rawHitY[Math.min(rayCount, i + 1)];
      return (prev + val * 2 + next) * 0.25;
    });

    for (let i = 0; i < rayCount; i++) {
      const h0 = smoothHitY[i];
      const h1 = smoothHitY[i + 1];
      const maxH = Math.max(h0, h1);
      if (maxH <= originWorldY + 6) continue;

      const midFrac = (i + 0.5) / rayCount;
      const edgeFade = Math.pow(Math.sin(midFrac * Math.PI), 1.45);
      const sliceAlpha = peakAlpha * edgeFade;
      if (sliceAlpha < 0.01) continue;

      const xTop0 = rawTopX[i] - state.cameraX - 0.5;
      const xTop1 = rawTopX[i + 1] - state.cameraX + 0.5;
      const xBot0 = rawBotX[i] - state.cameraX - 0.5;
      const xBot1 = rawBotX[i + 1] - state.cameraX + 0.5;
      const yBot0 = h0 - state.cameraY;
      const yBot1 = h1 - state.cameraY;
      const gradBottomY = Math.max(originScreenY + 12, Math.max(yBot0, yBot1));

      const sliceGrad = ctx.createLinearGradient(0, originScreenY, 0, gradBottomY);
      sliceGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(sliceAlpha * 0.55).toFixed(3)})`);
      sliceGrad.addColorStop(0.2, `rgba(${r}, ${g}, ${b}, ${sliceAlpha.toFixed(3)})`);
      sliceGrad.addColorStop(0.72, `rgba(${r}, ${g}, ${b}, ${(sliceAlpha * 0.38).toFixed(3)})`);
      sliceGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

      ctx.fillStyle = sliceGrad;
      ctx.beginPath();
      ctx.moveTo(xTop0, originScreenY);
      ctx.lineTo(xTop1, originScreenY);
      ctx.lineTo(xBot1, yBot1);
      ctx.lineTo(xBot0, yBot0);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle soft glow pool where the center of the beam lands on earth
    const midIdx = Math.floor(rayCount / 2);
    const centerHitY = smoothHitY[midIdx];
    if (centerHitY > originWorldY + 18 && centerHitY < originWorldY + maxBeamDist - 12) {
      const poolX = rawBotX[midIdx] - state.cameraX;
      const poolY = centerHitY - state.cameraY;
      const poolGrad = ctx.createRadialGradient(poolX, poolY, 2, poolX, poolY, 28);
      poolGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(peakAlpha * 0.45).toFixed(3)})`);
      poolGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = poolGrad;
      ctx.beginPath();
      ctx.arc(poolX, poolY, 28, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (state.mobBark && state.phase === 'playing') {
    const hasComboCard =
      state.enlightenedActive || (state.moonshineTimer > 0 && state.nauseaTimer > 0);
    drawMobSpeechBubble(ctx, state.mobBark, beamX, originScreenY, hasComboCard);
  } else if (blinded) {
    const gy = Math.max(16, originScreenY + 12);
    const gx1 = Math.max(DEPTH_BAR_WIDTH + 32, Math.min(CANVAS_WIDTH - 32, beamX));
    ctx.fillStyle = '#fb923c';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BLINDED!', gx1, gy);
  }
}

export function drawMobSpeechBubble(
  ctx: CanvasRenderingContext2D,
  bark: MobBark,
  beamX: number,
  originScreenY: number,
  hasComboCard = false
): void {
  const alpha = Math.min(1, bark.timer * 2.5, (bark.maxTimer - bark.timer) * 6 + 0.25);
  if (alpha <= 0.02) return;

  const accent =
    bark.tone === 'blinded' ? '#fb923c' : bark.tone === 'alert' ? '#ef4444' : '#fbbf24';
  const textColor =
    bark.tone === 'blinded' ? '#ffedd5' : bark.tone === 'alert' ? '#fee2e2' : '#fef3c7';

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
  const textWidth = ctx.measureText(bark.text).width;
  const boxW = Math.min(CANVAS_WIDTH - DEPTH_BAR_WIDTH - 16, textWidth + 26);
  const boxH = 28;
  const halfW = boxW / 2;

  const bubbleX = Math.max(
    DEPTH_BAR_WIDTH + halfW + 8,
    Math.min(CANVAS_WIDTH - halfW - 8, beamX)
  );
  // Keep speech pinned cleanly in the unobstructed top strip above the lowered combo bar
  // when gangsters are above the viewport, and dodge the combo card if rappelling nearby.
  let bubbleY = originScreenY <= 18 ? 10 : Math.min(180, originScreenY + 24);
  if (hasComboCard && bubbleY > 20 && bubbleY < 114) {
    bubbleY = originScreenY < 62 ? 10 : 114;
  }
  const tailTipX = Math.max(bubbleX - halfW + 14, Math.min(bubbleX + halfW - 14, beamX));

  // Speech bubble box with crisp drop shadow so it stands out over sky & spotlight
  ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = 'rgba(7, 10, 18, 0.96)';
  ctx.beginPath();
  ctx.roundRect(bubbleX - halfW, bubbleY, boxW, boxH, 8);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Comic pointer tail toward the gangsters above
  ctx.fillStyle = 'rgba(7, 10, 18, 0.96)';
  ctx.beginPath();
  ctx.moveTo(tailTipX - 6, bubbleY + 1);
  ctx.lineTo(tailTipX, bubbleY - 8);
  ctx.lineTo(tailTipX + 6, bubbleY + 1);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(tailTipX - 6, bubbleY);
  ctx.lineTo(tailTipX, bubbleY - 8);
  ctx.lineTo(tailTipX + 6, bubbleY);
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.fillText(bark.text, bubbleX, bubbleY + 18);
  ctx.restore();
}

export function drawFlareEffects(ctx: CanvasRenderingContext2D, state: RenderState): void {
  // 1. Blazing flare projectiles rocketing upward toward the light
  for (const flare of state.activeFlares) {
    const fx = flare.x - state.cameraX;
    const fy = flare.y - state.cameraY;

    const glow = ctx.createRadialGradient(fx, fy, 2, fx, fy, 26);
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    glow.addColorStop(0.35, 'rgba(253, 224, 71, 0.75)');
    glow.addColorStop(0.7, 'rgba(249, 115, 22, 0.35)');
    glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(fx, fy, 26, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(fx, fy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Blinding flashbang burst right at the searchlight mouth
  for (const burst of state.flareBursts) {
    const p = Math.min(1, burst.timer / burst.duration);
    const bx = burst.x - state.cameraX;
    const by = burst.y - state.cameraY;
    const alpha = 1 - p;

    const flashRadius = 26 + p * 125;
    const flashGrad = ctx.createRadialGradient(bx, by, 4, bx, by, flashRadius);
    flashGrad.addColorStop(0, `rgba(255, 255, 255, ${(alpha * 0.95).toFixed(3)})`);
    flashGrad.addColorStop(0.4, `rgba(254, 240, 138, ${(alpha * 0.65).toFixed(3)})`);
    flashGrad.addColorStop(0.75, `rgba(251, 146, 60, ${(alpha * 0.28).toFixed(3)})`);
    flashGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');

    ctx.fillStyle = flashGrad;
    ctx.beginPath();
    ctx.arc(bx, by, flashRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(254, 249, 195, ${(alpha * 0.85).toFixed(3)})`;
    ctx.lineWidth = 3 * (1 - p) + 1;
    ctx.beginPath();
    ctx.arc(bx, by, 12 + p * 82, 0, Math.PI * 2);
    ctx.stroke();
  }
}

let cachedTntFireballSprite: HTMLCanvasElement | null = null;

function getTntFireballSprite(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedTntFireballSprite) return cachedTntFireballSprite;
  const size = 160;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const fctx = canvas.getContext('2d');
  if (!fctx) return null;
  const c = size / 2;
  const grad = fctx.createRadialGradient(c, c, 4, c, c, c - 2);
  grad.addColorStop(0, 'rgba(255, 237, 213, 0.82)');
  grad.addColorStop(0.42, 'rgba(249, 115, 22, 0.62)');
  grad.addColorStop(0.76, 'rgba(220, 38, 38, 0.42)');
  grad.addColorStop(1, 'rgba(153, 27, 27, 0)');
  fctx.fillStyle = grad;
  fctx.fillRect(0, 0, size, size);
  cachedTntFireballSprite = canvas;
  return canvas;
}

export function drawBoreBlasts(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const vh = state.viewHeight || getViewHeight(ctx);
  for (const blast of state.boreBlasts) {
    const sx = blast.x - state.cameraX;
    const sy = blast.y - state.cameraY;
    if (sx < -320 || sx > CANVAS_WIDTH + 320 || sy < -320 || sy > vh + 320) continue;

    const p = Math.min(1, blast.timer / blast.duration);
    const alpha = Math.max(0, 1 - p);
    const depth = 32 + p * TILE_SIZE * 4.65;
    const halfWidth = TILE_SIZE * 1.15 + p * TILE_SIZE * 0.4;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(blast.angle - Math.PI / 2);

    // 3-wide directional electric-cyan breaching beam (North / South / East / West)
    const grad = ctx.createLinearGradient(0, 6, 0, 6 + depth);
    grad.addColorStop(0, `rgba(224, 242, 254, ${(0.94 * alpha).toFixed(3)})`);
    grad.addColorStop(0.45, `rgba(34, 211, 238, ${(0.62 * alpha).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(2, 132, 199, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-halfWidth * 0.55, 6);
    ctx.lineTo(halfWidth * 0.55, 6);
    ctx.lineTo(halfWidth, 6 + depth * 0.85);
    ctx.lineTo(0, 6 + depth + 14);
    ctx.lineTo(-halfWidth, 6 + depth * 0.85);
    ctx.closePath();
    ctx.fill();

    // Directional seismic wave arcs spanning the 3-wide corridor
    ctx.lineWidth = 3 * (1 - p * 0.5);
    for (let ring = 0; ring < 3; ring++) {
      const rp = Math.max(0, p - ring * 0.12);
      if (rp <= 0) continue;
      const rRadius = 18 + rp * TILE_SIZE * 3.8;
      ctx.strokeStyle =
        blast.golden && ring === 0
          ? `rgba(254, 240, 138, ${(0.88 * alpha).toFixed(3)})`
          : `rgba(103, 232, 249, ${(0.95 * alpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 6, rRadius, Math.PI * 0.24, Math.PI * 0.76);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export function drawTntBlasts(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const vh = state.viewHeight || getViewHeight(ctx);
  const fireballSprite = getTntFireballSprite();
  for (const blast of state.tntBlasts) {
    const sx = blast.x - state.cameraX;
    const sy = blast.y - state.cameraY;
    const maxR = TILE_SIZE * 2.25;
    if (
      sx < -maxR - 20 ||
      sx > CANVAS_WIDTH + maxR + 20 ||
      sy < -maxR - 20 ||
      sy > vh + maxR + 20
    ) {
      continue;
    }

    const p = Math.min(1, blast.timer / blast.duration);
    const alpha = Math.max(0, 1 - p);
    const r = 16 + p * (maxR - 16);

    ctx.save();
    if (fireballSprite) {
      ctx.globalAlpha = alpha;
      ctx.drawImage(fireballSprite, sx - r, sy - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
    } else {
      const grad = ctx.createRadialGradient(sx, sy, 4, sx, sy, r);
      grad.addColorStop(0, `rgba(255, 237, 213, ${(0.82 * alpha).toFixed(3)})`);
      grad.addColorStop(0.42, `rgba(249, 115, 22, ${(0.62 * alpha).toFixed(3)})`);
      grad.addColorStop(0.76, `rgba(220, 38, 38, ${(0.42 * alpha).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(153, 27, 27, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bold crimson outer shockwave ring + orange inner ring
    ctx.strokeStyle = `rgba(239, 68, 68, ${(0.95 * alpha).toFixed(3)})`;
    ctx.lineWidth = 5 * (1 - p * 0.65);
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(251, 146, 60, ${(0.85 * alpha).toFixed(3)})`;
    ctx.lineWidth = 2.5 * (1 - p * 0.5);
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawShockArcs(ctx: CanvasRenderingContext2D, state: RenderState): void {
  for (const arc of state.shockArcs) {
    const p = Math.min(1, arc.timer / arc.duration);
    const alpha = Math.max(0, 1 - p);
    const sx = arc.x - state.cameraX;
    const sy = arc.y - state.cameraY;
    const tx = arc.targetX - state.cameraX;
    const ty = arc.targetY - state.cameraY;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sx, sy, 18 + p * (SHOCK_RADIUS_PX - 18), 0, Math.PI * 2);
    ctx.stroke();

    const mx = (sx + tx) * 0.5 + Math.sin(state.time * 48 + arc.x) * 12;
    const my = (sy + ty) * 0.5 + Math.cos(state.time * 42 + arc.y) * 12;
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(mx, my);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    ctx.strokeStyle = '#ecfeff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }
}

export function drawRicochetBullets(ctx: CanvasRenderingContext2D, state: RenderState): void {
  for (const b of state.ricochetBullets) {
    const p = Math.min(1, b.timer / b.duration);
    const sx = b.startX - state.cameraX;
    const sy = b.startY - state.cameraY;
    const hx = b.hitX - state.cameraX;
    const hy = b.hitY - state.cameraY;
    const ex = b.endX - state.cameraX;
    const ey = b.endY - state.cameraY;

    ctx.save();
    if (p < 0.42) {
      // Incoming mobster tracer streaking down toward Rick
      const t = p / 0.42;
      const tailT = Math.max(0, t - 0.35);
      const x1 = sx + (hx - sx) * tailT;
      const y1 = sy + (hy - sy) * tailT;
      const x2 = sx + (hx - sx) * t;
      const y2 = sy + (hy - sy) * t;
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.92)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    } else {
      // Impact golden flash + ricocheting bullet bouncing off Rick!
      const t = (p - 0.42) / 0.58;
      const alpha = Math.max(0, 1 - t);

      if (t < 0.45) {
        const sparkAlpha = 1 - t / 0.45;
        ctx.fillStyle = `rgba(254, 249, 195, ${sparkAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(hx, hy, 7 * sparkAlpha + 2, 0, Math.PI * 2);
        ctx.fill();
      }

      const tailT = Math.max(0, t - 0.45);
      const x1 = hx + (ex - hx) * tailT;
      const y1 = hy + (ey - hy) * tailT;
      const x2 = hx + (ex - hx) * t;
      const y2 = hy + (ey - hy) * t;
      ctx.strokeStyle = `rgba(250, 204, 21, ${(0.95 * alpha).toFixed(3)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawBestDepthBanner(ctx: CanvasRenderingContext2D, state: RenderState): void {
  if (state.bestDepthMeters < 20) return;

  const vh = state.viewHeight || getViewHeight(ctx);
  const worldY = (SURFACE_GROUND_ROW - 1 + state.bestDepthMeters) * TILE_SIZE;
  const screenY = worldY - state.cameraY;
  if (screenY < -30 || screenY > vh + 30) return;

  const leftX = Math.max(DEPTH_BAR_WIDTH, -state.cameraX);
  const rightX = Math.min(CANVAS_WIDTH, PLAYFIELD_WIDTH - state.cameraX);
  if (rightX <= leftX + 20) return;

  const color = state.passedBestDepth ? '#34d399' : '#facc15';
  const label = state.passedBestDepth
    ? `NEW BEST! (> ${state.bestDepthMeters}m)`
    : `BEST: ${state.bestDepthMeters}m`;

  ctx.save();
  ctx.strokeStyle = state.passedBestDepth
    ? 'rgba(52, 211, 153, 0.72)'
    : 'rgba(250, 204, 21, 0.58)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(leftX, screenY);
  ctx.lineTo(rightX, screenY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.font = '800 10px ui-monospace, SFMono-Regular, monospace';
  const textW = ctx.measureText(label).width;
  const pillW = textW + 14;
  const pillX = rightX - pillW - 10;
  const pillY = screenY - 19;

  ctx.fillStyle = 'rgba(9, 13, 22, 0.86)';
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, 17, 5);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.fillText(label, pillX + pillW / 2, pillY + 12);
  ctx.restore();
}

export function drawMobPursuitLine(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const screenLineY = state.collapseY - state.cameraY;
  const leftX = Math.max(0, -state.cameraX);
  const rightX = Math.min(CANVAS_WIDTH, PLAYFIELD_WIDTH - state.cameraX);
  const spanW = Math.max(0, rightX - leftX);
  if (spanW <= 0) return;

  const blinded = state.flareBlindTimer > 0;
  const centerX = Math.max(
    leftX + 54,
    Math.min(rightX - 54, state.spotlightX - state.cameraX)
  );
  const ropeOffsets = [-124, 0, 124];

  if (screenLineY < -10) {
    // Pulsing crimson overhead indicator while hit squad is rappelling down off-screen
    const pulse = blinded ? 0.18 : 0.26 + 0.12 * Math.sin(state.time * 5);
    ctx.fillStyle = `rgba(220, 38, 38, ${pulse.toFixed(3)})`;
    ctx.fillRect(leftX, 0, spanW, 5);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.5;
    for (const offset of ropeOffsets) {
      const rx = centerX + offset;
      if (rx < leftX + 20 || rx > rightX - 20) continue;
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx, 10);
      ctx.stroke();
    }
    return;
  }

  const vh = state.viewHeight || getViewHeight(ctx);
  const h = Math.min(vh, Math.max(0, screenLineY));

  // Dark mob-controlled overhead zone
  const shadowGrad = ctx.createLinearGradient(0, 0, 0, Math.max(20, h));
  shadowGrad.addColorStop(0, 'rgba(6, 7, 13, 0.90)');
  shadowGrad.addColorStop(1, blinded ? 'rgba(67, 24, 14, 0.68)' : 'rgba(36, 10, 16, 0.72)');
  ctx.fillStyle = shadowGrad;
  ctx.fillRect(leftX, 0, spanW, h);

  // Dashed point-blank firing boundary at exact collapseY
  ctx.save();
  ctx.strokeStyle = blinded ? 'rgba(251, 146, 60, 0.55)' : 'rgba(239, 68, 68, 0.78)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(leftX, screenLineY);
  ctx.lineTo(rightX, screenLineY);
  ctx.stroke();
  ctx.restore();

  const playerScreenX = state.player.x + PLAYER_WIDTH / 2 - state.cameraX;
  const playerScreenY = state.player.y + PLAYER_HEIGHT / 2 - state.cameraY;

  // Rappelling mobster hitmen on ropes along the pursuit line
  for (let i = 0; i < ropeOffsets.length; i++) {
    const gx = centerX + ropeOffsets[i];
    if (gx < leftX + 20 || gx > rightX - 20) continue;

    const bob = blinded ? 0 : Math.sin(state.time * 2.8 + i * 2.1) * 4;
    const recoil = blinded ? -9 : 0;
    const gy = screenLineY - 14 + bob + recoil;

    // Climbing rope anchored above
    if (gy > 0) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.68)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, gy);
      ctx.stroke();
    }

    if (gy < -24 || gy > vh + 16) continue;

    const aimAngle = Math.atan2(
      Math.max(40, playerScreenY - gy),
      Math.max(-140, Math.min(140, playerScreenX - gx))
    );

    ctx.save();
    ctx.translate(gx, gy);

    // Coat & fedora silhouette
    ctx.fillStyle = '#06080f';
    ctx.beginPath();
    ctx.roundRect(-9, -4, 18, 21, 4);
    ctx.fill();

    // Head & fedora hat
    ctx.beginPath();
    ctx.arc(0, -10, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-10, -15, 20, 2.5);
    ctx.fillRect(-6, -21, 12, 6.5);

    if (blinded) {
      // Flared orange rim as hitmen recoil from flare glare
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, -8, 12, Math.PI, Math.PI * 2);
      ctx.stroke();
    } else {
      // Aimed Tommy gun barrel & drum magazine
      ctx.save();
      ctx.rotate(aimAngle);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, -2, 19, 3.8);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(9, 4, 4, 0, Math.PI * 2);
      ctx.fill();

      // Subtle crimson targeting sightline downward
      const sightGrad = ctx.createLinearGradient(19, 0, 72, 0);
      sightGrad.addColorStop(0, 'rgba(248, 113, 113, 0.42)');
      sightGrad.addColorStop(1, 'rgba(248, 113, 113, 0)');
      ctx.strokeStyle = sightGrad;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(19, 0);
      ctx.lineTo(72, 0);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }
}
