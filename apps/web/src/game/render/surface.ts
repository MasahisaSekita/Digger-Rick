import {
  CANVAS_WIDTH,
  DEPTH_BAR_WIDTH,
  PLAYFIELD_WIDTH,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
} from '../constants';
import type { RenderState } from '../types';
import { getVerticalGradientStrip, getViewHeight, type GradientStop } from './canvasUtils';

const SKY_STOPS: ReadonlyArray<GradientStop> = [
  [0, '#070b14'],
  [1, '#141d2e'],
];
const SURFACE_BEAM_GRAD_CACHE = new WeakMap<CanvasRenderingContext2D, CanvasGradient>();

function getSurfaceBeamGrad(ctx: CanvasRenderingContext2D): CanvasGradient {
  let grad = SURFACE_BEAM_GRAD_CACHE.get(ctx);
  if (!grad) {
    grad = ctx.createLinearGradient(0, 0, 122, 42);
    grad.addColorStop(0, 'rgba(250, 204, 21, 0.34)');
    grad.addColorStop(1, 'rgba(250, 204, 21, 0.04)');
    SURFACE_BEAM_GRAD_CACHE.set(ctx, grad);
  }
  return grad;
}

export function drawGraveyardSurface(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const { cameraX, cameraY, time } = state;
  const surfaceY = SURFACE_GROUND_ROW * TILE_SIZE - cameraY;
  if (surfaceY <= 0) return;

  const skyStrip = getVerticalGradientStrip('graveyard_sky', 128, SKY_STOPS);
  if (skyStrip) {
    ctx.drawImage(skyStrip, 0, 0, CANVAS_WIDTH, surfaceY);
  } else {
    ctx.fillStyle = '#0d1421';
    ctx.fillRect(0, 0, CANVAS_WIDTH, surfaceY);
  }

  // Full moon (gentle parallax)
  const moonX = CANVAS_WIDTH - 95 - (cameraX - 240) * 0.08;
  const moonY = 52 - cameraY * 0.4;
  ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 24, 0, Math.PI * 2);
  ctx.fill();

  const centerWorldX = PLAYFIELD_WIDTH / 2;

  // Tombstone silhouettes spread across the wide graveyard lawn (clear of center mobster zone)
  ctx.fillStyle = '#0f172a';
  const stoneOffsets = [-685, -575, -465, -355, -245, 225, 335, 445, 555, 665];
  for (const offset of stoneOffsets) {
    const worldSx = centerWorldX + offset;
    if (worldSx < 44 || worldSx > PLAYFIELD_WIDTH - 72) continue;
    const sx = worldSx - cameraX;
    if (sx < -36 || sx > CANVAS_WIDTH + 36) continue;
    ctx.beginPath();
    ctx.roundRect(sx, surfaceY - 38, 28, 38, [12, 12, 0, 0]);
    ctx.fill();
  }

  // Mossy cemetery grass strip along the surface
  ctx.fillStyle = '#1d3522';
  ctx.fillRect(0, surfaceY - 4, CANVAS_WIDTH, 5);

  const leftMobX = centerWorldX - 140 - cameraX;
  const rightMobX = centerWorldX + 136 - cameraX;
  const graveScreenX = centerWorldX - cameraX;

  // Casual flashlight beam from left mobster onto Rick's grave spot before alert
  if (!state.mobAlerted) {
    const beamStartX = leftMobX + 18;
    const beamStartY = surfaceY - 34;
    ctx.save();
    ctx.translate(beamStartX, beamStartY);
    ctx.fillStyle = getSurfaceBeamGrad(ctx);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(graveScreenX - beamStartX + 44, surfaceY + 2 - beamStartY);
    ctx.lineTo(graveScreenX - beamStartX - 36, surfaceY + 4 - beamStartY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Two Mobsters standing on the graveyard surface watching Rick
  const shootingSurface =
    !state.mobAlerted &&
    state.phase === 'dying' &&
    state.deathSequence?.cause === 'tommy_gun';
  const surfaceAlert = state.mobAlerted || (!state.mobAlerted && state.suspicion > 0);
  drawSurfaceMobster(ctx, leftMobX, surfaceY, 1, 'flashlight', time, surfaceAlert);
  drawSurfaceMobster(ctx, rightMobX, surfaceY, -1, 'tommy', time, surfaceAlert || shootingSurface);

  // Surface bark while watching Rick at the top before chase begins
  if (state.phase === 'playing' && !state.mobAlerted) {
    let bark: string;
    let barkColor: string;
    if (state.suspicion >= 55) {
      bark = '"LAST CHANCE! START DIGGIN\'!"';
      barkColor = '#ef4444';
    } else if (state.suspicion > 0) {
      bark = '"Quit hoppin\' around and DIG!"';
      barkColor = '#fb923c';
    } else if (state.depthMeters < 3) {
      bark = '"Keep diggin\', old-timer..."';
      barkColor = '#fbbf24';
    } else {
      bark = '"Hey... he\'s goin\' too deep!"';
      barkColor = '#f87171';
    }
    ctx.font = 'bold 11.5px "Segoe UI", system-ui, sans-serif';
    const boxW = Math.max(
      184,
      Math.min(CANVAS_WIDTH - DEPTH_BAR_WIDTH - 16, ctx.measureText(bark).width + 24)
    );
    const halfW = boxW / 2;
    const bx = Math.max(
      DEPTH_BAR_WIDTH + halfW + 8,
      Math.min(CANVAS_WIDTH - halfW - 8, leftMobX + 7)
    );
    ctx.fillStyle = 'rgba(7, 10, 18, 0.95)';
    ctx.beginPath();
    ctx.roundRect(bx - halfW, surfaceY - 86, boxW, 25, 7);
    ctx.fill();
    ctx.strokeStyle = barkColor;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    ctx.textAlign = 'center';
    ctx.fillText(bark, bx, surfaceY - 69);
  }

  // Light noir rain streaks
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    const rx = (i * 53 + time * 90) % CANVAS_WIDTH;
    const ry = (i * 37 + time * 320) % Math.max(20, surfaceY);
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 4, ry + 12);
    ctx.stroke();
  }
}

export function drawSurfaceMobster(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  facing: 1 | -1,
  prop: 'flashlight' | 'tommy',
  time: number,
  alerted: boolean
): void {
  const sway = alerted ? Math.sin(time * 10) * 1.5 : Math.sin(time * 2 + x) * 0.6;
  ctx.save();
  ctx.translate(x + sway, groundY);

  // Trenchcoat & legs
  ctx.fillStyle = '#090d16';
  ctx.beginPath();
  ctx.roundRect(-12, -36, 24, 36, [6, 6, 1, 1]);
  ctx.fill();

  // Coat collar
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-7, -36, 14, 5);

  // Head
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.arc(0, -44, 7.5, 0, Math.PI * 2);
  ctx.fill();

  // Fedora hat
  ctx.fillStyle = '#090d16';
  ctx.fillRect(-13, -50, 26, 3);
  ctx.fillRect(-8, -57, 16, 8);

  if (prop === 'flashlight') {
    // Arm holding flashlight + glowing cigarette ember
    ctx.fillStyle = '#475569';
    ctx.fillRect(facing > 0 ? 8 : -16, -30, 10, 4);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(facing > 0 ? 17 : -19, -30, 3, 4);

    const ember = 0.55 + Math.sin(time * 6) * 0.45;
    ctx.fillStyle = `rgba(249, 115, 22, ${ember})`;
    ctx.beginPath();
    ctx.arc(facing * 6, -42, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Tommy-gun silhouette held across chest
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-14, -26, 28, 4);
    ctx.beginPath();
    ctx.arc(facing * -2, -21, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function drawWorldBoundaryWalls(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
  wallColor: string
): void {
  const vh = state.viewHeight || getViewHeight(ctx);
  const wallTopY = Math.max(0, SURFACE_GROUND_ROW * TILE_SIZE - state.cameraY);
  if (wallTopY >= vh) return;

  const leftEdgeScreenX = -state.cameraX;
  if (leftEdgeScreenX > 0) {
    ctx.fillStyle = wallColor;
    ctx.fillRect(0, wallTopY, leftEdgeScreenX, vh - wallTopY);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(leftEdgeScreenX - 3, wallTopY, 3, vh - wallTopY);
  }

  const rightEdgeScreenX = PLAYFIELD_WIDTH - state.cameraX;
  if (rightEdgeScreenX < CANVAS_WIDTH) {
    ctx.fillStyle = wallColor;
    ctx.fillRect(rightEdgeScreenX, wallTopY, CANVAS_WIDTH - rightEdgeScreenX, vh - wallTopY);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(rightEdgeScreenX, wallTopY, 3, vh - wallTopY);
  }
}
