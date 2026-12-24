import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  GRID_COLS,
  LOOT_ROOM_BUFF_INFO,
  type LootRoomBuffType,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  SUB_FULL_MASK,
  SUB_RES,
  SUB_SIZE,
  TILE_SIZE,
} from '../constants';
import {
  getSteamJetReachPx,
  getSteamPipeActiveDirections,
  isSolidTile,
  isSubCellSolid,
} from '../generator';
import type { PlayerState, RenderState, Tile } from '../types';
import { drawLizardScientistSprite, drawLizardSecuritySprite } from '../tileDecor';
import { drawRadialGlowSprite, getViewHeight, type GradientStop } from './canvasUtils';

const CLOCKWORK_GLOW_STOPS: ReadonlyArray<GradientStop> = [
  [0, 'rgba(34, 211, 238, 0.45)'],
  [1, 'rgba(34, 211, 238, 0)'],
];
const GLOW_GRUB_STOPS: ReadonlyArray<GradientStop> = [
  [0, 'rgba(45, 212, 191, 0.35)'],
  [1, 'rgba(45, 212, 191, 0)'],
];
const DIGWORM_ALERT_STOPS: ReadonlyArray<GradientStop> = [
  [0, 'rgba(244, 63, 94, 0.36)'],
  [1, 'rgba(244, 63, 94, 0)'],
];
const DIGWORM_IDLE_STOPS: ReadonlyArray<GradientStop> = [
  [0, 'rgba(225, 29, 72, 0.2)'],
  [1, 'rgba(244, 63, 94, 0)'],
];
const SPIT_GLOW_STOPS: ReadonlyArray<GradientStop> = [
  [0, 'rgba(134, 239, 172, 0.85)'],
  [0.45, 'rgba(34, 197, 94, 0.45)'],
  [1, 'rgba(34, 197, 94, 0)'],
];
const SPIDER_HISS_STOPS: ReadonlyArray<GradientStop> = [
  [0, 'rgba(249, 115, 22, 0.65)'],
  [1, 'rgba(234, 179, 8, 0)'],
];
const SPIDER_BLIND_STOPS: ReadonlyArray<GradientStop> = [
  [0, 'rgba(251, 146, 60, 0.34)'],
  [1, 'rgba(234, 179, 8, 0)'],
];
const SPIDER_WIND_STOPS: ReadonlyArray<GradientStop> = [
  [0, 'rgba(250, 204, 21, 0.56)'],
  [1, 'rgba(234, 179, 8, 0)'],
];
const SPIDER_IDLE_STOPS: ReadonlyArray<GradientStop> = [
  [0, 'rgba(234, 179, 8, 0.34)'],
  [1, 'rgba(234, 179, 8, 0)'],
];
const GAS_CLOUD_STOPS: ReadonlyArray<GradientStop> = [
  [0, 'rgba(234, 179, 8, 0.34)'],
  [0.55, 'rgba(132, 204, 22, 0.22)'],
  [0.85, 'rgba(24, 24, 27, 0.2)'],
  [1, 'rgba(24, 24, 27, 0)'],
];
import {
  drawBoreChargeSprite,
  drawGoldVisionGlow,
  drawJackhammerSprite,
  drawLootBuffSprite,
  drawMoonshineSprite,
  drawMushroomSprite,
  drawPositiveItemGlint,
  getGoldGlowSprite,
} from './sprites';

const STEAM_GRAD_CACHE = new WeakMap<CanvasRenderingContext2D, Map<number, CanvasGradient>>();

function getSteamJetGradient(ctx: CanvasRenderingContext2D, jetLen: number): CanvasGradient {
  let map = STEAM_GRAD_CACHE.get(ctx);
  if (!map) {
    map = new Map();
    STEAM_GRAD_CACHE.set(ctx, map);
  }
  const key = Math.round(jetLen);
  let grad = map.get(key);
  if (!grad) {
    grad = ctx.createLinearGradient(0, 0, key, 0);
    grad.addColorStop(0, 'rgba(248, 250, 252, 0.92)');
    grad.addColorStop(0.55, 'rgba(241, 245, 249, 0.62)');
    grad.addColorStop(1, 'rgba(226, 232, 240, 0.06)');
    if (map.size >= 16) map.clear();
    map.set(key, grad);
  }
  return grad;
}

export function drawSteamPipeJets(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
  firstRow: number,
  lastRow: number,
  firstCol: number,
  lastCol: number
): void {
  const s = TILE_SIZE;
  const rStart = Math.max(0, firstRow - 1);
  const rEnd = Math.min(state.rows.length - 1, lastRow + 1);
  const cStart = Math.max(0, firstCol - 1);
  const cEnd = Math.min(GRID_COLS - 1, lastCol + 1);

  ctx.save();
  for (let r = rStart; r <= rEnd; r++) {
    const row = state.rows[r];
    if (!row) continue;

    for (let c = cStart; c <= cEnd; c++) {
      const tile = row[c];
      if (!tile || tile.type !== 'steam_pipe') continue;

      const cycle = (state.time + (tile.steamPhase ?? 0)) % 3.4;
      const warning = cycle >= 1.8 && cycle < 2.4;
      const erupting = cycle >= 2.4;
      if (!warning && !erupting) continue;

      const openDirs = getSteamPipeActiveDirections(state.rows, r, c);
      if (openDirs.length === 0) continue;

      const x = c * s - state.cameraX;
      const y = r * s - state.cameraY;
      const cx = x + s / 2;
      const cy = y + s / 2;

      for (const dir of openDirs) {
        const reach = getSteamJetReachPx(state.rows, r, c, dir);
        if (reach <= 0) continue;

        const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
        const dy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;
        const mouthX = cx + dx * (s / 2 - 4);
        const mouthY = cy + dy * (s / 2 - 4);

        if (warning) {
          const puffR = 4.5 + Math.sin(state.time * 24 + r + c) * 2;
          ctx.fillStyle = 'rgba(248, 250, 252, 0.5)';
          ctx.beginPath();
          ctx.arc(mouthX + dx * 6, mouthY + dy * 6, puffR, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        const jetLen = reach + 4;
        // Outer pressurized cone (translated + rotated so a single cached 0..jetLen gradient works in all 4 dirs)
        const baseHalf = 6.5;
        const tipHalf = 14 + Math.sin(state.time * 28 + r * 3 + c) * 2;
        ctx.save();
        ctx.translate(mouthX, mouthY);
        if (dx === -1) ctx.rotate(Math.PI);
        else if (dy === 1) ctx.rotate(Math.PI / 2);
        else if (dy === -1) ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = getSteamJetGradient(ctx, jetLen);
        ctx.beginPath();
        ctx.moveTo(0, -baseHalf);
        ctx.lineTo(0, baseHalf);
        ctx.lineTo(jetLen, tipHalf);
        ctx.lineTo(jetLen, -tipHalf);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Bright billowing core puffs streaming outward along the jet
        for (let i = 0; i < 3; i++) {
          const t = ((state.time * 4.2 + i * 0.33 + (r + c) * 0.17) % 1);
          const bx = mouthX + dx * (jetLen * t);
          const by = mouthY + dy * (jetLen * t);
          const br = 5 + t * 6;
          ctx.fillStyle = `rgba(255, 255, 255, ${(0.55 * (1 - t * 0.75)).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  ctx.restore();
}


export function drawSurfaceFires(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
  firstRow: number,
  lastRow: number,
  firstCol: number,
  lastCol: number
): void {
  const s = TILE_SIZE;
  const sub = SUB_SIZE;
  const rStart = Math.max(0, firstRow);
  const rEnd = Math.min(state.rows.length - 1, lastRow);
  const cStart = Math.max(0, firstCol);
  const cEnd = Math.min(GRID_COLS - 1, lastCol);

  const drawCurvedFlame = (
    bx: number,
    by: number,
    spanDx: number,
    spanDy: number,
    tipOffsetX: number,
    tipOffsetY: number,
    halfBase: number,
    fade: number,
    sway: number
  ) => {
    const tipX = bx + tipOffsetX + sway;
    const tipY = by + tipOffsetY;
    const midX = bx + tipOffsetX * 0.45 - sway * 0.35;
    const midY = by + tipOffsetY * 0.45;

    ctx.fillStyle = `rgba(220, 38, 38, ${(0.82 * fade).toFixed(2)})`;
    ctx.beginPath();
    ctx.moveTo(bx - spanDx * halfBase, by - spanDy * halfBase);
    ctx.quadraticCurveTo(midX - spanDx * halfBase * 0.6, midY - spanDy * halfBase * 0.6, tipX, tipY);
    ctx.quadraticCurveTo(
      midX + spanDx * halfBase * 0.6,
      midY + spanDy * halfBase * 0.6,
      bx + spanDx * halfBase,
      by + spanDy * halfBase
    );
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = `rgba(249, 115, 22, ${(0.9 * fade).toFixed(2)})`;
    ctx.beginPath();
    ctx.moveTo(bx - spanDx * halfBase * 0.66, by - spanDy * halfBase * 0.66);
    ctx.quadraticCurveTo(
      midX - spanDx * halfBase * 0.32,
      midY - spanDy * halfBase * 0.32,
      bx + tipOffsetX * 0.78 + sway * 0.7,
      by + tipOffsetY * 0.78
    );
    ctx.quadraticCurveTo(
      midX + spanDx * halfBase * 0.32,
      midY + spanDy * halfBase * 0.32,
      bx + spanDx * halfBase * 0.66,
      by + spanDy * halfBase * 0.66
    );
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = `rgba(253, 224, 71, ${(0.92 * fade).toFixed(2)})`;
    ctx.beginPath();
    ctx.moveTo(bx - spanDx * halfBase * 0.35, by - spanDy * halfBase * 0.35);
    ctx.lineTo(bx + tipOffsetX * 0.46 + sway * 0.4, by + tipOffsetY * 0.46);
    ctx.lineTo(bx + spanDx * halfBase * 0.35, by + spanDy * halfBase * 0.35);
    ctx.closePath();
    ctx.fill();
  };

  for (let r = rStart; r <= rEnd; r++) {
    const row = state.rows[r];
    if (!row) continue;
    for (let c = cStart; c <= cEnd; c++) {
      const tile = row[c];
      if (!tile || tile.fireTimer === undefined || tile.fireTimer <= 0 || !isSolidTile(tile.type)) {
        continue;
      }
      const mask = tile.subMask ?? SUB_FULL_MASK;
      if (mask === 0) continue;

      const fade = Math.min(1, tile.fireTimer / 0.8);
      const x = c * s - state.cameraX;
      const y = r * s - state.cameraY;

      for (let sr = 0; sr < SUB_RES; sr++) {
        for (let sc = 0; sc < SUB_RES; sc++) {
          if (((mask >> (sr * SUB_RES + sc)) & 1) === 0) continue;

          const sx = x + sc * sub;
          const sy = y + sr * sub;
          const gSr = r * SUB_RES + sr;
          const gSc = c * SUB_RES + sc;
          const seed = gSr * 19 + gSc * 31;

          const openTop = !isSubCellSolid(state.rows, gSr - 1, gSc);
          const openBot = !isSubCellSolid(state.rows, gSr + 1, gSc);
          const openLeft = !isSubCellSolid(state.rows, gSr, gSc - 1);
          const openRight = !isSubCellSolid(state.rows, gSr, gSc + 1);
          if (!openTop && !openBot && !openLeft && !openRight) continue;

          // Hot scorched ember rim glued directly onto exposed sub-cell edge
          ctx.fillStyle = `rgba(249, 115, 22, ${(0.36 * fade).toFixed(2)})`;
          if (openTop) ctx.fillRect(sx, sy - 1.5, sub, 3.5);
          if (openBot) ctx.fillRect(sx, sy + sub - 2, sub, 3.5);
          if (openLeft) ctx.fillRect(sx - 1.5, sy, 3.5, sub);
          if (openRight) ctx.fillRect(sx + sub - 2, sy, 3.5, sub);

          if (openTop) {
            const sway = Math.sin(state.time * 15 + seed) * 2.4;
            const h = (11.5 + Math.sin(state.time * 18 + seed * 1.3) * 3.5) * fade;
            if (h > 2) drawCurvedFlame(sx + sub * 0.5, sy + 1, 1, 0, 0, -h, 4.8, fade, sway);
          }
          if (openBot) {
            const sway = Math.sin(state.time * 13 + seed + 3) * 1.6;
            const h = (7.0 + Math.cos(state.time * 16 + seed) * 2.2) * fade;
            if (h > 2) drawCurvedFlame(sx + sub * 0.5, sy + sub - 1, 1, 0, 0, h, 3.8, fade * 0.85, sway);
          }
          if (openLeft) {
            const sway = Math.sin(state.time * 14 + seed + 7) * 1.5;
            const h = (9.5 + Math.sin(state.time * 17 + seed) * 2.8) * fade;
            if (h > 2) drawCurvedFlame(sx + 1, sy + sub * 0.55, 0, 1, -h * 0.78, -h * 0.52, 4.2, fade * 0.9, sway);
          }
          if (openRight) {
            const sway = Math.sin(state.time * 14 + seed + 11) * 1.5;
            const h = (9.5 + Math.cos(state.time * 17 + seed) * 2.8) * fade;
            if (h > 2) drawCurvedFlame(sx + sub - 1, sy + sub * 0.55, 0, 1, h * 0.78, -h * 0.52, 4.2, fade * 0.9, sway);
          }
        }
      }
    }
  }
}

let cachedTarSplatterCanvas: HTMLCanvasElement | null = null;

function getTarSplatterMask(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedTarSplatterCanvas) return cachedTarSplatterCanvas;

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const mctx = canvas.getContext('2d');
  if (!mctx) return null;

  // Murky crude-tar screen coat punched with clearer visibility peek-holes
  mctx.fillStyle = 'rgba(7, 6, 5, 0.58)';
  mctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  mctx.globalCompositeOperation = 'destination-out';
  mctx.fillStyle = 'rgba(0, 0, 0, 0.86)';
  for (const [hx, hy, rx, ry, rot] of [
    [280, 320, 128, 102, -0.18],
    [155, 455, 76, 58, 0.3],
    [405, 425, 72, 54, -0.32],
    [290, 195, 64, 48, 0.15],
  ] as const) {
    mctx.beginPath();
    mctx.ellipse(hx, hy, rx, ry, rot, 0, Math.PI * 2);
    mctx.fill();
  }

  mctx.globalCompositeOperation = 'source-over';
  mctx.fillStyle = 'rgba(9, 9, 11, 0.78)';
  for (const [bx, by, r] of [
    [76, 86, 62],
    [486, 98, 66],
    [94, 628, 72],
    [474, 622, 76],
    [392, 196, 34],
    [168, 232, 30],
    [336, 524, 38],
  ] as const) {
    mctx.beginPath();
    mctx.arc(bx, by, r, 0, Math.PI * 2);
    mctx.fill();
  }

  cachedTarSplatterCanvas = canvas;
  return canvas;
}

export function drawTarBlindOverlay(
  ctx: CanvasRenderingContext2D,
  time: number,
  intensity: number
): void {
  const vh = getViewHeight(ctx);
  const mask = getTarSplatterMask();
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, intensity)) * 0.82;
  if (mask) {
    ctx.drawImage(mask, 0, 0, CANVAS_WIDTH, vh);
  } else {
    ctx.fillStyle = 'rgba(7, 6, 5, 0.55)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, vh);
  }

  // Slow animated viscous oil drips sliding down from the top
  ctx.fillStyle = '#09090b';
  for (const [dx, baseLen, phase] of [
    [76, 86, 0.1],
    [162, 64, 1.4],
    [252, 92, 2.6],
    [356, 74, 0.8],
    [454, 102, 2.0],
    [524, 68, 3.1],
  ] as const) {
    const len = baseLen + Math.sin(time * 1.5 + phase) * 18;
    ctx.fillRect(dx, 0, 12, len);
    ctx.beginPath();
    ctx.arc(dx + 6, len, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawDiscardedTools(ctx: CanvasRenderingContext2D, state: RenderState): void {
  for (const tool of state.discardedTools) {
    const alpha = Math.max(0, Math.min(1, tool.life / tool.maxLife));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(tool.x - state.cameraX, tool.y - state.cameraY);
    ctx.rotate(tool.rot);
    drawJackhammerSprite(ctx, false);
    ctx.restore();
  }
}

interface DarknessSpriteEntry {
  canvas: HTMLCanvasElement;
  outerColor: string;
}

const DARKNESS_SPRITE_CACHE = new Map<string, DarknessSpriteEntry>();
const MAX_DARKNESS_SPRITES = 64;

function getLanternDarknessSprite(
  radius: number,
  innerRadius: number,
  outerAlpha: number,
  midAlpha: number,
  goldRushIntensity: number
): DarknessSpriteEntry | null {
  if (typeof document === 'undefined') return null;

  const rQ = Math.max(40, Math.round(radius / 8) * 8);
  const inQ = Math.max(4, Math.min(rQ - 8, Math.round(innerRadius / 8) * 8));
  const outAQ = Math.round(outerAlpha * 25) / 25;
  const midAQ = Math.round(midAlpha * 25) / 25;
  const goldQ = Math.round(goldRushIntensity * 10) / 10;
  const key = `${rQ}|${inQ}|${outAQ}|${midAQ}|${goldQ}`;

  const cached = DARKNESS_SPRITE_CACHE.get(key);
  if (cached) {
    // Refresh LRU order on hit so oscillating suspicion/Gold Rush states don't evict active sprites
    DARKNESS_SPRITE_CACHE.delete(key);
    DARKNESS_SPRITE_CACHE.set(key, cached);
    return cached;
  }

  const midR = Math.round(6 + 18 * goldQ);
  const midG = Math.round(5 + 11 * goldQ);
  const midB = Math.round(10 - 6 * goldQ);
  const outR = Math.round(6 + 8 * goldQ);
  const outG = Math.round(4 + 6 * goldQ);
  const outB = Math.round(8 - 4 * goldQ);
  const outerColor = `rgba(${outR}, ${outG}, ${outB}, ${outAQ.toFixed(3)})`;

  const size = rQ * 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const dctx = canvas.getContext('2d');
  if (!dctx) return null;

  const grad = dctx.createRadialGradient(rQ, rQ, inQ, rQ, rQ, rQ);
  grad.addColorStop(0, `rgba(250, 204, 21, ${(0.04 * goldQ).toFixed(3)})`);
  grad.addColorStop(0.62, `rgba(${midR}, ${midG}, ${midB}, ${midAQ.toFixed(3)})`);
  grad.addColorStop(1, outerColor);
  dctx.fillStyle = grad;
  dctx.fillRect(0, 0, size, size);

  if (DARKNESS_SPRITE_CACHE.size >= MAX_DARKNESS_SPRITES) {
    const oldestKey = DARKNESS_SPRITE_CACHE.keys().next().value;
    if (oldestKey !== undefined) {
      DARKNESS_SPRITE_CACHE.delete(oldestKey);
    }
  }

  const entry = { canvas, outerColor };
  DARKNESS_SPRITE_CACHE.set(key, entry);
  return entry;
}

export function drawLanternAndDarkness(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  cameraX: number,
  cameraY: number,
  darkness: number,
  flareActive: boolean,
  closingPressure: number,
  goldRushIntensity = 0
): void {
  const cx = player.x + PLAYER_WIDTH / 2 - cameraX;
  const cy = player.y - cameraY + PLAYER_HEIGHT / 2;

  const baseRadius = flareActive ? 340 : 225 + 50 * goldRushIntensity;
  const radius = flareActive ? 340 : baseRadius - closingPressure * 116; // squeezes down to ~109px
  const innerRadius = flareActive ? 48 : 42 + 12 * goldRushIntensity - closingPressure * 24;
  const outerAlpha = Math.min(
    0.96,
    darkness * (1 - 0.18 * goldRushIntensity) + 0.26 + closingPressure * 0.42
  );
  const midAlpha = Math.min(
    0.86,
    darkness * (0.6 - 0.12 * goldRushIntensity) + closingPressure * 0.36
  );

  const spriteEntry = getLanternDarknessSprite(
    radius,
    innerRadius,
    outerAlpha,
    midAlpha,
    goldRushIntensity
  );
  if (spriteEntry) {
    const size = spriteEntry.canvas.width;
    const half = size / 2;
    const x0 = Math.round(cx - half);
    const y0 = Math.round(cy - half);
    const x1 = x0 + size;
    const y1 = y0 + size;

    const vh = getViewHeight(ctx);
    ctx.drawImage(spriteEntry.canvas, x0, y0);
    ctx.fillStyle = spriteEntry.outerColor;
    if (y0 > 0) {
      ctx.fillRect(0, 0, CANVAS_WIDTH, Math.min(vh, y0));
    }
    if (y1 < vh) {
      const botTop = Math.max(0, y1);
      ctx.fillRect(0, botTop, CANVAS_WIDTH, vh - botTop);
    }
    const midTop = Math.max(0, y0);
    const midBot = Math.min(vh, y1);
    const midH = midBot - midTop;
    if (midH > 0) {
      if (x0 > 0) {
        ctx.fillRect(0, midTop, Math.min(CANVAS_WIDTH, x0), midH);
      }
      if (x1 < CANVAS_WIDTH) {
        const rightLeft = Math.max(0, x1);
        ctx.fillRect(rightLeft, midTop, CANVAS_WIDTH - rightLeft, midH);
      }
    }
    return;
  }

  const midR = Math.round(6 + 18 * goldRushIntensity);
  const midG = Math.round(5 + 11 * goldRushIntensity);
  const midB = Math.round(10 - 6 * goldRushIntensity);
  const outR = Math.round(6 + 8 * goldRushIntensity);
  const outG = Math.round(4 + 6 * goldRushIntensity);
  const outB = Math.round(8 - 4 * goldRushIntensity);

  const grad = ctx.createRadialGradient(cx, cy, innerRadius, cx, cy, radius);
  grad.addColorStop(0, `rgba(250, 204, 21, ${(0.04 * goldRushIntensity).toFixed(3)})`);
  grad.addColorStop(0.62, `rgba(${midR}, ${midG}, ${midB}, ${midAlpha.toFixed(3)})`);
  grad.addColorStop(1, `rgba(${outR}, ${outG}, ${outB}, ${outerAlpha.toFixed(3)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, getViewHeight(ctx));
}

export function drawGoldVisionBeacons(
  ctx: CanvasRenderingContext2D,
  rows: Tile[][],
  fallingPickups: RenderState['fallingPickups'],
  firstRow: number,
  lastRow: number,
  firstCol: number,
  lastCol: number,
  cameraX: number,
  cameraY: number,
  time: number,
  goldRushIntensity = 1
): void {
  const smallBeacon = getGoldGlowSprite(14, 0.34, 0.18);
  const largeBeacon = getGoldGlowSprite(18, 0.34, 0.18);

  const drawBeacon = (cx: number, cy: number, radius: number, pulse: number) => {
    const sprite = radius <= 14 ? smallBeacon : largeBeacon;
    if (sprite) {
      ctx.globalAlpha = pulse;
      ctx.drawImage(sprite, cx - sprite.width / 2, cy - sprite.height / 2);
      return;
    }
    const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, radius);
    grad.addColorStop(0, `rgba(254, 249, 195, ${(0.34 * pulse).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(250, 204, 21, ${(0.18 * pulse).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  };

  for (let r = firstRow; r <= lastRow; r++) {
    const row = rows[r];
    if (!row) continue;
    const cy = r * TILE_SIZE - cameraY + TILE_SIZE / 2;

    for (let c = firstCol; c <= lastCol; c++) {
      const tile = row[c];
      if (!tile) continue;
      if (
        tile.type !== 'sharp_edge' &&
        tile.type !== 'lantern_flare' &&
        tile.type !== 'bore_bomb' &&
        tile.type !== 'moonshine' &&
        tile.type !== 'loot' &&
        tile.type !== 'extra_life' &&
        tile.type !== 'turbo_drill' &&
        tile.type !== 'astral_flask' &&
        tile.type !== 'flare_pack'
      ) {
        continue;
      }
      const cx = c * TILE_SIZE + TILE_SIZE / 2 - cameraX;
      const pulse = (0.5 + 0.5 * Math.sin(time * 9 + r * 0.8 + c * 1.1)) * goldRushIntensity;
      drawBeacon(cx, cy, tile.type === 'loot' ? 14 : 18, pulse);
    }
  }

  const vh = getViewHeight(ctx);
  for (const p of fallingPickups) {
    if (p.type === 'mushroom') continue;
    const cx = p.x - cameraX;
    const cy = p.y - cameraY;
    if (cx < -30 || cx > CANVAS_WIDTH + 30 || cy < -30 || cy > vh + 30) continue;
    const pulse = (0.5 + 0.5 * Math.sin(time * 9 + p.x * 0.1)) * goldRushIntensity;
    drawBeacon(cx, cy, p.type === 'loot' ? 14 : 18, pulse);
  }
  ctx.globalAlpha = 1;
}

export function drawFallingPickups(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
  goldRushIntensity: number
): void {
  const vh = state.viewHeight || getViewHeight(ctx);
  const time = state.time;

  for (const p of state.fallingPickups) {
    const sx = p.x - state.cameraX;
    const sy = p.y - state.cameraY;
    if (sx < -40 || sx > CANVAS_WIDTH + 40 || sy < -40 || sy > vh + 40) continue;

    const isGolden = goldRushIntensity > 0;
    const glowScale = goldRushIntensity;

    ctx.save();
    ctx.translate(sx, sy);
    if (p.goldRushBonus && goldRushIntensity > 0) {
      ctx.globalAlpha = 0.52 + 0.48 * goldRushIntensity;
    }

    if (isGolden) {
      drawGoldVisionGlow(ctx, 0, 0, time, p.x + p.y, glowScale);
    } else if (p.type !== 'mushroom') {
      const buffMeta =
        p.type === 'extra_life' ||
        p.type === 'turbo_drill' ||
        p.type === 'astral_flask' ||
        p.type === 'flare_pack'
          ? LOOT_ROOM_BUFF_INFO[p.type]
          : null;
      const auraRgb = buffMeta
        ? buffMeta.auraRgb
        : p.type === 'moonshine'
        ? '52, 211, 153'
        : p.type === 'bore_bomb'
        ? '56, 189, 248'
        : p.type === 'lantern_flare' || p.type === 'sharp_edge'
        ? '249, 115, 22'
        : '250, 204, 21';
      const sparkleColor = buffMeta
        ? buffMeta.sparkle
        : p.type === 'moonshine'
        ? '#d1fae5'
        : p.type === 'bore_bomb'
        ? '#e0f2fe'
        : p.type === 'sharp_edge'
        ? '#fed7aa'
        : '#fef9c3';
      drawPositiveItemGlint(ctx, 0, 0, time, p.x + p.y, auraRgb, sparkleColor, 18);
    }

    ctx.rotate(p.rot);

    if (p.type === 'loot') {
      const coins = [
        { ox: -7, oy: 5 },
        { ox: 0, oy: 6 },
        { ox: 7, oy: 5 },
        { ox: -3, oy: 0 },
        { ox: 4, oy: 0 },
        { ox: 0, oy: -4 },
      ];
      for (const coin of coins) {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.ellipse(coin.ox, coin.oy, 5.5, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.ellipse(coin.ox - 1.1, coin.oy - 0.7, 2, 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (p.type === 'sharp_edge') {
      ctx.save();
      ctx.translate(0, -4);
      ctx.rotate(-0.22);
      drawJackhammerSprite(ctx, false, isGolden);
      ctx.restore();
    } else if (p.type === 'lantern_flare') {
      ctx.fillStyle = isGolden ? '#facc15' : '#ea580c';
      ctx.beginPath();
      ctx.roundRect(-7, -11, 14, 21, 4);
      ctx.fill();
      ctx.strokeStyle = isGolden ? '#a16207' : '#7c2d12';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = isGolden ? '#fef08a' : '#fbbf24';
      ctx.fillRect(-5, -13, 10, 3);
      ctx.fillStyle = isGolden ? '#ffffff' : '#fef08a';
      ctx.beginPath();
      ctx.arc(0, 0, isGolden ? 5 : 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'bore_bomb') {
      drawBoreChargeSprite(ctx, 0, 0, isGolden, time, p.y);
    } else if (p.type === 'moonshine') {
      drawMoonshineSprite(ctx, 0, 0, isGolden, time, p.y);
    } else if (p.type === 'mushroom') {
      drawMushroomSprite(ctx, 0, 0, 0, time, p.y);
    } else if (
      p.type === 'extra_life' ||
      p.type === 'turbo_drill' ||
      p.type === 'astral_flask' ||
      p.type === 'flare_pack'
    ) {
      drawLootBuffSprite(ctx, p.type as LootRoomBuffType, 0, 0, time, p.y);
    }

    ctx.restore();
  }
}

export function drawCritters(ctx: CanvasRenderingContext2D, state: RenderState): void {
  if (state.critters.length === 0) return;
  const vh = state.viewHeight || getViewHeight(ctx);
  const minY = state.cameraY - 90;
  const maxY = state.cameraY + vh + 90;
  const minX = state.cameraX - 90;
  const maxX = state.cameraX + CANVAS_WIDTH + 90;
  const t = state.time;

  for (const cr of state.critters) {
    if (cr.kind === 'bile_spider') continue;
    if (cr.y < minY || cr.y > maxY || cr.x < minX || cr.x > maxX) continue;
    const sx = cr.x - state.cameraX;
    const sy = cr.y - state.cameraY;

    ctx.save();
    ctx.translate(sx, sy);

    if (cr.squishedTimer !== undefined) {
      // Comic flattened bug / lizard splat on the tunnel floor
      const fade = Math.min(1, cr.squishedTimer / 0.22);
      const isHumanoid = cr.kind === 'lizard_scientist' || cr.kind === 'lizard_security';
      const isSpider = cr.kind === 'clockwork_spider';
      ctx.globalAlpha = fade;
      ctx.fillStyle = cr.squishColor;
      ctx.beginPath();
      ctx.ellipse(
        0,
        -2.2,
        isHumanoid ? 17 : isSpider ? 16 : 13.5,
        isHumanoid ? 3.8 : 3.2,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.beginPath();
      ctx.ellipse(-6, -2.5, 2.2, 1.1, 0, 0, Math.PI * 2);
      ctx.ellipse(7, -1.8, 2.6, 1.2, 0, 0, Math.PI * 2);
      ctx.fill();
      if (cr.kind === 'lizard_scientist') {
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(-7, -4.5, 9, 2.2);
      } else if (cr.kind === 'lizard_security') {
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(4, -4.5, 6, 2);
      } else if (isSpider) {
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.arc(0, -3, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }

    const hop = Math.abs(Math.sin(cr.phase * 2.2)) * 1.9;
    ctx.translate(0, -hop);
    ctx.scale(cr.dir, 1);

    switch (cr.kind) {
      case 'mole': {
        // Furry brown burrowing mole with pink star-snout & digging claws
        ctx.fillStyle = '#5c4033';
        ctx.strokeStyle = '#291a11';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, -6.5, 10.5, 7, 0, Math.PI, Math.PI * 2);
        ctx.lineTo(10.5, -1);
        ctx.lineTo(-10.5, -1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Pink digging nose & front shovel claws
        ctx.fillStyle = '#f9a8d4';
        ctx.beginPath();
        ctx.arc(10.5, -4.5, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(4, -2.2, 4.5, 2.2);
        ctx.fillRect(-5, -2.2, 3.5, 2.2);

        // Squinting mole eye & whisker twitch
        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(4.5, -7.2);
        ctx.lineTo(7.2, -6.6);
        ctx.stroke();
        break;
      }

      case 'sewer_rat': {
        // Scurrying clay-mains rat with whipping pink tail & ear
        const tailWag = Math.sin(cr.phase * 3.5) * 2.5;
        ctx.strokeStyle = '#fda4af';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-8, -4.5);
        ctx.quadraticCurveTo(-14, -7 + tailWag, -18, -3 - tailWag * 0.5);
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.ellipse(0, -5, 9.5, 5.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Pink ear, dark eye & pointed pink nose
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.arc(3.5, -9.2, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(9.8, -4.6, 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(6, -6.2, 1.2, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'scarab': {
        // Iridescent teal-emerald Crypt Scarab Beetle with scurrying legs
        const legShift = Math.sin(cr.phase * 4.5) * 1.4;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        for (const lx of [-5, 0, 5]) {
          ctx.beginPath();
          ctx.moveTo(lx, -3);
          ctx.lineTo(lx + legShift, 0);
          ctx.stroke();
        }
        ctx.fillStyle = '#0f766e';
        ctx.strokeStyle = '#042f2e';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, -6, 10, 5.6, 0, Math.PI, Math.PI * 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Metallic jade shell glint + glowing amber beetle eye
        ctx.fillStyle = '#2dd4bf';
        ctx.beginPath();
        ctx.ellipse(-1.5, -8.8, 5, 1.5, -0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(7.5, -5.2, 1.4, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'rock_crab': {
        // Bedrock Crag Crab with purple crystal flecks & snapping front pincer
        const pinch = Math.abs(Math.sin(cr.phase * 3.2)) * 0.45;
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.5;
        for (const lx of [-7, -3, 2, 6]) {
          ctx.beginPath();
          ctx.moveTo(lx, -3);
          ctx.lineTo(lx + (lx < 0 ? -1.5 : 1.5), 0);
          ctx.stroke();
        }
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-10, -3);
        ctx.lineTo(-7, -10);
        ctx.lineTo(1, -12);
        ctx.lineTo(9, -8);
        ctx.lineTo(10, -3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Crystal shard glint + raised snapping claw
        ctx.fillStyle = '#c084fc';
        ctx.beginPath();
        ctx.moveTo(-2, -10.5);
        ctx.lineTo(1, -14.5);
        ctx.lineTo(3.5, -9.5);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(10.5, -7.5, 3, -0.3 - pinch, Math.PI * 1.4 + pinch);
        ctx.lineTo(10.5, -7.5);
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'clockwork_bug': {
        // Ancient Ruins golden brass automaton scarab with spinning wind-up key
        ctx.fillStyle = '#b45309';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, -6, 10, 5.8, 0, Math.PI, Math.PI * 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(-6, -8.5, 9, 2.4);
        // Rotating wind-up key on top
        const keyW = Math.max(1.2, Math.abs(Math.cos(t * 6 + cr.x * 0.05)) * 4.5);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-2, -11.5);
        ctx.lineTo(-2, -16);
        ctx.stroke();
        ctx.strokeRect(-2 - keyW, -19, keyW * 2, 3.2);

        // Glowing turquoise optic lens
        ctx.fillStyle = '#2dd4bf';
        ctx.beginPath();
        ctx.arc(7.5, -5.5, 1.7, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'clockwork_spider': {
        // Dwemer-inspired brass Clockwork Spider with articulated legs, soul-gem eye & Tesla prongs
        const blinded = (cr.blindTimer ?? 0) > 0;
        const charging = !blinded && (cr.alertTimer ?? 0) > 0;
        if (charging) {
          ctx.translate(Math.sin(t * 58) * 1.1, 0);
        }

        // Subtle electric glow when charging a shock
        if (charging) {
          drawRadialGlowSprite(ctx, 'clockwork_glow', 0, -13, 24, CLOCKWORK_GLOW_STOPS, 1, 24, 3);
        }

        // 6 articulated bronze legs (3 per flank)
        const legPairs = [-9, -2, 6];
        for (let idx = 0; idx < legPairs.length; idx++) {
          const lx = legPairs[idx];
          const step = Math.sin(cr.phase * 4.4 + idx * 1.8) * (charging ? 0.6 : 2.6);
          ctx.strokeStyle = '#92400e';
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(lx, -8);
          ctx.lineTo(lx + (lx < 0 ? -7 : 7), -12 + step * 0.4);
          ctx.lineTo(lx + (lx < 0 ? -9 : 9) + step, 0);
          ctx.stroke();
          // Brass knee rivet
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.arc(lx + (lx < 0 ? -7 : 7), -12 + step * 0.4, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }

        // Twin dorsal Tesla coil prongs
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-4, -18);
        ctx.lineTo(-7, -25);
        ctx.moveTo(4, -18);
        ctx.lineTo(7, -25);
        ctx.stroke();
        ctx.fillStyle = charging ? '#ecfeff' : '#22d3ee';
        ctx.beginPath();
        ctx.arc(-7, -25, 1.9, 0, Math.PI * 2);
        ctx.arc(7, -25, 1.9, 0, Math.PI * 2);
        ctx.fill();

        if (charging) {
          // Crackling mini spark between Tesla prongs
          ctx.strokeStyle = Math.sin(t * 44) > 0 ? '#67e8f9' : '#fde047';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-7, -25);
          ctx.lineTo(0, -27 + Math.sin(t * 60) * 2.5);
          ctx.lineTo(7, -25);
          ctx.stroke();
        }

        // Domed Dwemer bronze carapace & brass plates
        ctx.fillStyle = '#b45309';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, -11, 13, 8.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.ellipse(-1, -13.5, 8.5, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();

        // Glowing cyan soul-gem core / eye on front
        ctx.fillStyle = charging ? '#ecfeff' : blinded ? '#fb923c' : '#22d3ee';
        ctx.strokeStyle = '#083344';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(9.5, -11, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (blinded) {
          ctx.save();
          ctx.scale(cr.dir, 1);
          for (let sIdx = 0; sIdx < 3; sIdx++) {
            const ang = t * 6.5 + (sIdx * Math.PI * 2) / 3;
            ctx.fillStyle = sIdx % 2 === 0 ? '#fde047' : '#fb923c';
            ctx.beginPath();
            ctx.arc(Math.cos(ang) * 10, -29 + Math.sin(ang) * 2.5, 2.1, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else if (charging) {
          ctx.save();
          ctx.scale(cr.dir, 1);
          ctx.fillStyle = '#67e8f9';
          ctx.strokeStyle = '#083344';
          ctx.lineWidth = 2.4;
          ctx.font = '900 12px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.strokeText('!', 0, -31);
          ctx.fillText('!', 0, -31);
          ctx.restore();
        }
        break;
      }

      case 'glow_grub': {
        // Bioluminescent Hollow Earth grub / spore slug with glowing spots
        drawRadialGlowSprite(ctx, 'glow_grub_halo', 0, -6, 16, GLOW_GRUB_STOPS, 1, 16, 2);

        const wiggle = Math.sin(cr.phase * 3) * 1.4;
        const segments = [
          { ox: -7, oy: -4 + wiggle * 0.5, rad: 3.8, col: '#0f766e' },
          { ox: -1.5, oy: -5.4 - wiggle * 0.4, rad: 4.5, col: '#14b8a6' },
          { ox: 4.5, oy: -4.8 + wiggle * 0.3, rad: 4.8, col: '#2dd4bf' },
        ];
        for (const seg of segments) {
          ctx.fillStyle = seg.col;
          ctx.strokeStyle = '#042f2e';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(seg.ox, seg.oy, seg.rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        // Glowing violet spots & antennae
        ctx.fillStyle = '#e879f9';
        ctx.beginPath();
        ctx.arc(-1.5, -7.2 - wiggle * 0.4, 1.3, 0, Math.PI * 2);
        ctx.arc(-6.8, -5.5 + wiggle * 0.5, 1.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#99f6e4';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(6.5, -8.5);
        ctx.lineTo(9.5, -12.5);
        ctx.stroke();
        break;
      }

      case 'magma_imp': {
        // Infernal Core brimstone ember-mite with twin horns & fiery eyes
        ctx.fillStyle = '#450a0a';
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, -6, 9.5, 6.2, 0, Math.PI, Math.PI * 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing crimson/amber horns
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.moveTo(1, -11.5);
        ctx.lineTo(-1.5, -16.5);
        ctx.lineTo(4, -12);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(5.5, -11);
        ctx.lineTo(8.5, -15.5);
        ctx.lineTo(8, -9.5);
        ctx.closePath();
        ctx.fill();

        // Blazing yellow eye + ember legs
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(6, -6, 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f97316';
        ctx.fillRect(-5, -2, 2.5, 2.2);
        ctx.fillRect(3, -2, 2.5, 2.2);
        break;
      }

      case 'flesh_maggot': {
        // Grotesque segmented Flesh Abyss maggot with tiny bloodshot eye dot
        const wiggle = Math.sin(cr.phase * 3.8) * 1.4;
        const segments = [
          { ox: -7.5, oy: -3.8 + wiggle * 0.4, rad: 3.4, col: '#9f1239' },
          { ox: -2.2, oy: -5.2 - wiggle * 0.4, rad: 4.3, col: '#e11d48' },
          { ox: 3.6, oy: -4.8 + wiggle * 0.3, rad: 4.8, col: '#fda4af' },
          { ox: 8.2, oy: -4.2, rad: 3.6, col: '#fecdd3' },
        ];
        for (const seg of segments) {
          ctx.fillStyle = seg.col;
          ctx.strokeStyle = '#4c0519';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(seg.ox, seg.oy, seg.rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        // Wet specular sheen & tiny eerie eye dot
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.beginPath();
        ctx.arc(3, -6.8 + wiggle * 0.3, 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#09090b';
        ctx.beginPath();
        ctx.arc(9.4, -4.8, 1.1, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'lizard_drone': {
        // Scurrying sleek mini-reptilian / gecko lab runner with cyan telemetry collar
        const tailSway = Math.sin(cr.phase * 4.2) * 2.2;
        ctx.strokeStyle = '#15803d';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-7, -4);
        ctx.quadraticCurveTo(-13, -7 + tailSway, -18, -3 - tailSway * 0.5);
        ctx.stroke();

        // Scurrying lizard legs
        const legStep = Math.sin(cr.phase * 5) * 1.8;
        ctx.strokeStyle = '#166534';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-4, -3);
        ctx.lineTo(-4 + legStep, 0);
        ctx.moveTo(4, -3);
        ctx.lineTo(4 - legStep, 0);
        ctx.stroke();

        // Sleek green body + cyan lab collar
        ctx.fillStyle = '#22c55e';
        ctx.strokeStyle = '#052e16';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(0, -4.8, 8.5, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(3.5, -7.8, 2.2, 6);

        // Snout & glowing amber eye
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.ellipse(8.5, -5.2, 4.2, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(8.8, -6, 1.3, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'lizard_scientist': {
        const panicking = (cr.panicTimer ?? 0) > 0;
        if (panicking) ctx.translate(Math.sin(t * 48 + cr.phase) * 0.85, 0);
        drawLizardScientistSprite(ctx, 0, 0, t, cr.phase, cr.phase);
        if (panicking) drawLizardPanicSweat(ctx, t, cr.phase);
        break;
      }

      case 'lizard_security': {
        const panicking = (cr.panicTimer ?? 0) > 0;
        const blinded = (cr.blindTimer ?? 0) > 0;
        const alerting = !blinded && (cr.alertTimer ?? 0) > 0;
        if (panicking) ctx.translate(Math.sin(t * 48 + cr.phase) * 0.85, 0);
        drawLizardSecuritySprite(ctx, 0, 0, t, cr.phase, cr.phase);
        if (panicking) drawLizardPanicSweat(ctx, t, cr.phase);
        if (blinded) {
          // Orbiting dizzy flare stars above visor while blinded
          ctx.save();
          ctx.scale(cr.dir, 1);
          for (let sIdx = 0; sIdx < 3; sIdx++) {
            const ang = t * 6.5 + (sIdx * Math.PI * 2) / 3;
            const starX = Math.cos(ang) * 9;
            const starY = -44 + Math.sin(ang) * 2.5;
            ctx.fillStyle = sIdx % 2 === 0 ? '#fde047' : '#fb923c';
            ctx.beginPath();
            ctx.arc(starX, starY, 2.1, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else if (alerting) {
          // Red alert visor glint & exclamation badge
          ctx.fillStyle = Math.sin(t * 28) > 0 ? '#f43f5e' : '#fbbf24';
          ctx.fillRect(1, -37.2, 7.5, 3);
          ctx.save();
          ctx.scale(cr.dir, 1); // Keep "!" unmirrored
          ctx.fillStyle = '#f43f5e';
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 2.5;
          ctx.font = '900 13px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          const bounce = Math.abs(Math.sin(t * 16)) * 2.5;
          ctx.strokeText('!', 0, -47 - bounce);
          ctx.fillText('!', 0, -47 - bounce);
          ctx.restore();
        }
        break;
      }
    }

    ctx.restore();

    // Draw telegraphed targeting laser sight in world-aligned space while Lizard Security is aiming
    if (
      cr.kind === 'lizard_security' &&
      cr.alertTimer !== undefined &&
      cr.alertTimer > 0 &&
      cr.aimAngle !== undefined
    ) {
      const gunWorldX = cr.x + cr.dir * 12;
      const gunWorldY = cr.y - 22;
      const maxRay = TILE_SIZE * 8;
      let endX = gunWorldX + Math.cos(cr.aimAngle) * maxRay;
      let endY = gunWorldY + Math.sin(cr.aimAngle) * maxRay;
      const raySteps = 44;
      for (let rs = 1; rs <= raySteps; rs++) {
        const dist = (rs / raySteps) * maxRay;
        const wx = gunWorldX + Math.cos(cr.aimAngle) * dist;
        const wy = gunWorldY + Math.sin(cr.aimAngle) * dist;
        const sr = Math.floor(wy / SUB_SIZE);
        const sc = Math.floor(wx / SUB_SIZE);
        if (isSubCellSolid(state.rows, sr, sc, true)) {
          endX = wx;
          endY = wy;
          break;
        }
      }

      const locked = cr.alertTimer <= 0.28;
      const pulse = locked ? 0.85 + 0.15 * Math.sin(t * 40) : 0.45 + 0.25 * Math.sin(t * 18);
      ctx.save();
      ctx.strokeStyle = locked
        ? `rgba(244, 63, 94, ${pulse.toFixed(2)})`
        : `rgba(74, 222, 128, ${pulse.toFixed(2)})`;
      ctx.lineWidth = locked ? 2.4 : 1.5;
      if (!locked) {
        ctx.setLineDash([6, 5]);
      }
      ctx.beginPath();
      ctx.moveTo(gunWorldX - state.cameraX, gunWorldY - state.cameraY);
      ctx.lineTo(endX - state.cameraX, endY - state.cameraY);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawLizardPanicSweat(ctx: CanvasRenderingContext2D, time: number, seed: number): void {
  // Animated comic sweat droplets spraying off the fleeing Lizard Person's brow
  for (let i = 0; i < 3; i++) {
    const cycle = (time * 3.1 + i * 0.34 + seed * 0.1) % 1;
    const dropX = -6 - i * 4 - cycle * 9;
    const dropY = -36 - (1 - cycle) * 7 + cycle * cycle * 11;
    const alpha = Math.max(0, 1 - cycle * 0.85);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#7dd3fc';
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(dropX, dropY - 2.6);
    ctx.quadraticCurveTo(dropX + 2.2, dropY + 0.8, dropX, dropY + 2.3);
    ctx.quadraticCurveTo(dropX - 2.2, dropY + 0.8, dropX, dropY - 2.6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 10px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('!', 2, -45 - Math.abs(Math.sin(time * 12)) * 2.5);
}

export function drawDigworms(ctx: CanvasRenderingContext2D, state: RenderState): void {
  if (state.digworms.length === 0) return;
  const vh = state.viewHeight || getViewHeight(ctx);
  const minY = state.cameraY - 140;
  const maxY = state.cameraY + vh + 140;
  const minX = state.cameraX - 140;
  const maxX = state.cameraX + CANVAS_WIDTH + 140;
  const t = state.time;

  for (const worm of state.digworms) {
    if (worm.y < minY || worm.y > maxY || worm.x < minX || worm.x > maxX) continue;

    // 1. Subtle high-visibility subterranean burrow glow & rumble ring around the head
    const hx = worm.x - state.cameraX;
    const hy = worm.y - state.cameraY;
    const glowRadius = worm.alerted ? 34 : 24;
    drawRadialGlowSprite(
      ctx,
      worm.alerted ? 'digworm_alert_halo' : 'digworm_idle_halo',
      hx,
      hy,
      glowRadius,
      worm.alerted ? DIGWORM_ALERT_STOPS : DIGWORM_IDLE_STOPS,
      1,
      glowRadius,
      4
    );

    // 2. Draw segmented Digworm body from tail up to head so plates overlap forward naturally
    const segCount = worm.segments.length;
    for (let i = segCount - 1; i >= 0; i--) {
      const seg = worm.segments[i];
      const nextPos = i === 0 ? worm : worm.segments[i - 1];
      const segAngle = Math.atan2(nextPos.y - seg.y, nextPos.x - seg.x);
      const sx = seg.x - state.cameraX;
      const sy = seg.y - state.cameraY;

      // Taper tail smoothly while keeping torso thick and easy to spot
      const taper = 1 - (i / segCount) * 0.48;
      const radius = 11.2 * taper;
      const wobble = Math.sin(worm.phase * 2.2 - i * 0.65) * 2.2 * taper;
      const px = sx - Math.sin(segAngle) * wobble;
      const py = sy + Math.cos(segAngle) * wobble;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(segAngle);

      // Spiky parapodia bristles along both flanks (signature Digworm silhouette)
      ctx.strokeStyle = i % 2 === 0 ? '#fda4af' : '#5eead4';
      ctx.lineWidth = 1.8 * taper;
      ctx.lineCap = 'round';
      const bristleLen = (6.5 + Math.sin(worm.phase * 3 + i) * 1.4) * taper;
      ctx.beginPath();
      ctx.moveTo(-2, -radius * 0.7);
      ctx.lineTo(-4.5, -radius - bristleLen);
      ctx.moveTo(2, -radius * 0.7);
      ctx.lineTo(0.5, -radius - bristleLen);
      ctx.moveTo(-2, radius * 0.7);
      ctx.lineTo(-4.5, radius + bristleLen);
      ctx.moveTo(2, radius * 0.7);
      ctx.lineTo(0.5, radius + bristleLen);
      ctx.stroke();

      // Iridescent chitin body ring
      const bodyColor =
        i % 3 === 0 ? '#9f1239' : i % 3 === 1 ? '#e11d48' : '#115e59';
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = '#1f0812';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 1.08, radius, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bright high-contrast dorsal band so it pops against dark strata
      ctx.fillStyle = i % 2 === 0 ? '#fb7185' : '#2dd4bf';
      ctx.beginPath();
      ctx.ellipse(1.5, -radius * 0.28, radius * 0.52, radius * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    // 3. Armored Digworm head, 5 sensory antennae, glowing eyes & snapping scissor-mandibles
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(worm.angle);

    // 5 spiky Digworm sensory antennae fanning from snout
    ctx.strokeStyle = '#fecdd3';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    const antAngles = [-0.85, -0.45, 0, 0.45, 0.85];
    for (let a = 0; a < antAngles.length; a++) {
      const ang = antAngles[a] + Math.sin(t * 8 + a) * 0.08;
      const len = a === 2 ? 17 : 14;
      ctx.beginPath();
      ctx.moveTo(6, Math.sin(ang) * 4);
      ctx.lineTo(6 + Math.cos(ang) * len, Math.sin(ang) * (4 + len));
      ctx.stroke();
    }

    // Giant curved ivory-gold scissor mandibles snapping rapidly when alerted
    const snapCycle =
      worm.jawSnapTimer > 0
        ? Math.abs(Math.sin(t * 28)) * 0.65
        : worm.alerted
        ? 0.25 + Math.abs(Math.sin(t * 14)) * 0.42
        : 0.16 + Math.sin(t * 3.5 + worm.phase) * 0.08;

    for (const side of [-1, 1] as const) {
      ctx.save();
      ctx.translate(9, side * 5.2);
      ctx.rotate(side * snapCycle);
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -side * 2.2);
      ctx.quadraticCurveTo(13, side * 2, 17, -side * 4.2);
      ctx.quadraticCurveTo(9, -side * 4.5, 0, side * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Armored head capsule
    ctx.fillStyle = '#4c0519';
    ctx.strokeStyle = '#fda4af';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 13.5, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glowing predator eyes (or dizzy X-eyes while flare-blinded)
    if (worm.blindTimer > 0) {
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 1.8;
      for (const ey of [-5.2, 5.2]) {
        ctx.beginPath();
        ctx.moveTo(3.2, ey - 2.2);
        ctx.lineTo(7, ey + 2.2);
        ctx.moveTo(7, ey - 2.2);
        ctx.lineTo(3.2, ey + 2.2);
        ctx.stroke();
      }
    } else {
      const eyeColor = worm.alerted ? '#fde047' : '#fb7185';
      ctx.fillStyle = eyeColor;
      ctx.beginPath();
      ctx.arc(5, -5.2, 2.7, 0, Math.PI * 2);
      ctx.arc(5, 5.2, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(5.8, -5.2, 1.1, 0, Math.PI * 2);
      ctx.arc(5.8, 5.2, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    if (worm.blindTimer > 0) {
      for (let sIdx = 0; sIdx < 3; sIdx++) {
        const ang = t * 6.5 + (sIdx * Math.PI * 2) / 3;
        const starX = hx + Math.cos(ang) * 14;
        const starY = hy - 18 + Math.sin(ang) * 4;
        ctx.fillStyle = sIdx % 2 === 0 ? '#fde047' : '#fb923c';
        ctx.beginPath();
        ctx.arc(starX, starY, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (worm.alertFlashTimer > 0) {
      ctx.save();
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#4c0519';
      ctx.lineWidth = 3;
      ctx.font = '900 14px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText('!!', hx, hy - 22);
      ctx.fillText('!!', hx, hy - 22);
      ctx.restore();
    }
  }
}

export function drawLizardProjectiles(ctx: CanvasRenderingContext2D, state: RenderState): void {
  if (state.lizardProjectiles.length === 0) return;

  for (const proj of state.lizardProjectiles) {
    const sx = proj.x - state.cameraX;
    const sy = proj.y - state.cameraY;
    const angle = Math.atan2(proj.vy, proj.vx);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(angle);

    // Outer emerald plasma glow
    drawRadialGlowSprite(ctx, 'spit_bolt_glow', 0, 0, 14, SPIT_GLOW_STOPS, 1, 14, 1);

    // Crisp bright laser-plasma bolt
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.roundRect(-10, -3.2, 18, 6.4, 3);
    ctx.fill();
    ctx.fillStyle = '#ecfccb';
    ctx.beginPath();
    ctx.roundRect(-6, -1.5, 13, 3, 1.5);
    ctx.fill();

    ctx.restore();
  }
}

export function drawCreatureGibs(ctx: CanvasRenderingContext2D, state: RenderState): void {
  if (state.creatureGibs.length === 0) return;

  for (const g of state.creatureGibs) {
    const sx = g.x - state.cameraX;
    const sy = g.y - state.cameraY;
    const lifeFrac = Math.max(0, g.life / g.maxLife);
    const alpha = lifeFrac < 0.35 ? lifeFrac / 0.35 : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sx, sy);
    ctx.rotate(g.rot);

    if (g.kind === 'bile_sac') {
      // Ruptured pulsing yellow pus sac chunk with trailing crimson membrane
      ctx.fillStyle = '#eab308';
      ctx.strokeStyle = '#713f12';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, g.radius, g.radius * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.ellipse(-2, -2.5, g.radius * 0.45, g.radius * 0.28, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#9f1239';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(2, 2);
      ctx.lineTo(g.radius + 3, 4);
      ctx.stroke();
    } else if (g.kind === 'bile_eye') {
      // Bulging detached MeatCanyon eyeball with trailing nerve stem
      ctx.strokeStyle = '#be123c';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-g.radius, 0);
      ctx.lineTo(-g.radius - 6, 2);
      ctx.stroke();
      ctx.fillStyle = '#fef9c3';
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, g.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ca8a04';
      ctx.beginPath();
      ctx.arc(1.4, 0, g.radius * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.arc(1.8, 0, g.radius * 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (g.kind === 'bile_leg') {
      // Jointed crimson-black spider leg segment with ivory claw tip
      ctx.strokeStyle = g.colorIndex % 2 === 0 ? '#881337' : '#450a0a';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-g.radius * 0.8, 2);
      ctx.lineTo(0, -4);
      ctx.lineTo(g.radius * 0.9, 1);
      ctx.stroke();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(g.radius * 0.7, 0);
      ctx.lineTo(g.radius + 2.5, 2.5);
      ctx.stroke();
    } else if (g.kind === 'head') {
      ctx.fillStyle = '#4c0519';
      ctx.strokeStyle = '#fda4af';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, g.radius, g.radius * 0.88, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Fading stunned eye + broken antenna
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(3.5, -4, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fecdd3';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(6, -3);
      ctx.lineTo(13, -7);
      ctx.stroke();
    } else if (g.kind === 'jaw') {
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-6, 3);
      ctx.quadraticCurveTo(4, -7, 9, -1);
      ctx.quadraticCurveTo(2, 4, -6, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Severed segmented chitin ring + lateral bristles
      const r = g.radius;
      ctx.strokeStyle = g.colorIndex % 2 === 0 ? '#fda4af' : '#5eead4';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.7);
      ctx.lineTo(-2, -r - 4.5);
      ctx.moveTo(0, r * 0.7);
      ctx.lineTo(-2, r + 4.5);
      ctx.stroke();

      ctx.fillStyle =
        g.colorIndex % 3 === 0 ? '#9f1239' : g.colorIndex % 3 === 1 ? '#e11d48' : '#115e59';
      ctx.strokeStyle = '#1f0812';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.05, r * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = g.colorIndex % 2 === 0 ? '#fb7185' : '#2dd4bf';
      ctx.beginPath();
      ctx.ellipse(1, -r * 0.25, r * 0.48, r * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

export function drawBileSpiders(ctx: CanvasRenderingContext2D, state: RenderState): void {
  if (state.critters.length === 0) return;
  const vh = state.viewHeight || getViewHeight(ctx);
  const minY = state.cameraY - 90;
  const maxY = state.cameraY + vh + 90;
  const minX = state.cameraX - 90;
  const maxX = state.cameraX + CANVAS_WIDTH + 90;
  const t = state.time;
  const pCx = state.player.x + PLAYER_WIDTH / 2;
  const pCy = state.player.y + PLAYER_HEIGHT / 2;

  for (const sp of state.critters) {
    if (sp.kind !== 'bile_spider' || sp.squishedTimer !== undefined) continue;
    if (sp.y < minY || sp.y > maxY || sp.x < minX || sp.x > maxX) continue;

    const sx = sp.x - state.cameraX;
    const sy = sp.y - state.cameraY;
    const blinded = (sp.blindTimer ?? 0) > 0;
    const hissing = sp.fuseTimer !== undefined;
    const windingUp = (sp.lungeWindupTimer ?? 0) > 0;
    const lunging = (sp.lungeTimer ?? 0) > 0;
    const angle = sp.aimAngle ?? (sp.dir >= 0 ? 0 : Math.PI);

    ctx.save();
    ctx.translate(sx, sy);
    if (hissing) {
      ctx.translate(Math.sin(t * 72) * 2.1, Math.cos(t * 64) * 2.1);
    } else if (windingUp) {
      ctx.translate(Math.sin(t * 62) * 1.4, Math.cos(t * 54) * 1.4);
    }

    // Eerie toxic yellow-green glow so the bulbous sac & clustered eyes read through abyss darkness
    const glowR = hissing ? 40 : windingUp ? 34 : lunging ? 30 : sp.wallAlerted ? 26 : 20;
    const auraKey = hissing ? 'spider_hiss' : blinded ? 'spider_blind' : windingUp ? 'spider_wind' : 'spider_idle';
    const auraStops = hissing
      ? SPIDER_HISS_STOPS
      : blinded
      ? SPIDER_BLIND_STOPS
      : windingUp
      ? SPIDER_WIND_STOPS
      : SPIDER_IDLE_STOPS;
    drawRadialGlowSprite(ctx, auraKey, -1, 0, 32, auraStops, 1, glowR, 3);

    ctx.save();
    ctx.rotate(angle);

    // 8 twitching jointed legs radiating out from beneath the tumorous core
    const legSpecs: ReadonlyArray<readonly [number, number, number, number]> = [
      [7, -1, 0.45, -1],
      [2, 1, 0.85, -1],
      [-4, 1, 1.75, -1],
      [-9, 0, 2.45, -1],
      [8, 1, -0.5, 1],
      [1, -1, -0.95, 1],
      [-5, 0, -1.8, 1],
      [-10, 1, -2.5, 1],
    ];
    for (let i = 0; i < legSpecs.length; i++) {
      const [ox, oy, baseA, side] = legSpecs[i];
      const step = lunging
        ? -0.22 * side
        : Math.sin(sp.phase * 2.4 + i * 1.45) * (windingUp ? 0.08 : 0.24);
      const a1 = baseA + step;
      const a2 = baseA + step * 1.6 + side * 0.12;
      const kneeX = ox + Math.cos(a1) * 14.5;
      const kneeY = oy - Math.sin(a1) * 14.5;
      const footX = ox + Math.cos(a2) * 23;
      const footY = oy - Math.sin(a2) * 23;

      ctx.strokeStyle = '#3b0714';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(kneeX, kneeY);
      ctx.lineTo(footX, footY);
      ctx.stroke();

      ctx.strokeStyle = '#9f1239';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(kneeX, kneeY);
      ctx.stroke();

      // Pale bone claw gripping flesh wall
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(footX, footY, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gnarled, asymmetrical MeatCanyon fleshy tumor core (no neat head/abdomen segments)
    const tumorLobes: ReadonlyArray<readonly [number, number, number, number, number, string]> = [
      [-1, 0, 13.5, 10.5, 0.15, '#7f1d3a'],
      [5.5, -1.5, 8.8, 7.6, -0.2, '#9f1239'],
      [-5.5, 2.5, 8.4, 7.2, 0.4, '#881337'],
      [1.5, 4.5, 7.5, 6.0, -0.3, '#be123c'],
      [0.5, -4.5, 8.0, 5.8, 0.25, '#be123c'],
    ];
    for (const [lx, ly, rx, ry, rot, color] of tumorLobes) {
      ctx.fillStyle = color;
      ctx.strokeStyle = '#2e0210';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(lx, ly, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Multiple independently pulsating bulbous yellow pus sacs erupting around the tumor
    const sacCluster: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
      [-9.5, -5.5, 7.6, 6.2, -0.38, 0.0],
      [-8.5, 6.2, 6.8, 5.8, 0.48, 1.4],
      [-13.2, 0.4, 5.5, 6.5, 0.08, 2.7],
      [1.8, -8.2, 5.2, 4.3, 0.28, 3.9],
      [4.2, 7.6, 4.5, 3.8, -0.22, 5.1],
    ];
    const sacSpeed = hissing ? 36 : windingUp ? 28 : sp.wallAlerted ? 11 : 5;
    const sacAmp = hissing ? 0.28 : windingUp ? 0.22 : 0.12;
    const fuseFlash = hissing && Math.sin(t * 36) > 0;
    for (const [bx, by, rx, ry, rot, pOff] of sacCluster) {
      const sacPulse = 1 + Math.sin(t * sacSpeed + pOff) * sacAmp;
      const prx = rx * sacPulse;
      const pry = ry * sacPulse;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(rot);

      const sacGrad = ctx.createRadialGradient(-prx * 0.2, -pry * 0.2, 1, 0, 0, Math.max(prx, pry) + 1);
      sacGrad.addColorStop(0, fuseFlash ? '#ffffff' : '#fef9c3');
      sacGrad.addColorStop(0.55, fuseFlash ? '#fb923c' : '#eab308');
      sacGrad.addColorStop(1, fuseFlash ? '#dc2626' : '#854d0e');
      ctx.fillStyle = sacGrad;
      ctx.strokeStyle = '#422006';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, prx, pry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Thin capillary veins + glossy pus shine
      ctx.strokeStyle = 'rgba(159, 18, 57, 0.65)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-prx * 0.7, -pry * 0.2);
      ctx.quadraticCurveTo(0, -pry * 0.55, prx * 0.75, 0);
      ctx.moveTo(-prx * 0.5, pry * 0.35);
      ctx.quadraticCurveTo(0, 0, prx * 0.6, pry * 0.45);
      ctx.stroke();

      ctx.fillStyle = 'rgba(254, 249, 195, 0.85)';
      ctx.beginPath();
      ctx.ellipse(-prx * 0.25, -pry * 0.32, prx * 0.36, pry * 0.22, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Tumor mass of asymmetrical bloodshot Flesh-Abyss eyes that blink, glance around & track Rick
    const eyeSpecs: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [7.4, -2.0, 3.8, 2.9, -0.15],
      [2.2, 1.8, 3.4, 2.6, 0.2],
      [-2.2, -3.5, 2.8, 2.2, -0.3],
      [10.4, 3.2, 2.5, 2.0, 0.25],
      [-1.4, 5.2, 2.4, 1.9, -0.1],
      [5.4, -6.2, 2.1, 1.7, 0.35],
      [11.6, -3.4, 2.0, 1.6, -0.25],
      [-6.0, 0.2, 2.4, 1.9, 0.15],
      [6.2, 2.8, 1.9, 1.5, -0.2],
    ];
    const lookDx = pCx - sp.x;
    const lookDy = pCy - sp.y;
    const lookDist = Math.hypot(lookDx, lookDy);
    const localLookAngle = Math.atan2(lookDy, lookDx) - angle;

    for (let ei = 0; ei < eyeSpecs.length; ei++) {
      const [ex, ey, rx, ry, eRot] = eyeSpecs[ei];
      const seed = Math.round(sp.phase * 7) + ei * 37;
      const blinkCycle = (t * 0.28 + seed * 0.19) % 1;
      const blinkAmt =
        blinkCycle > 0.92 ? Math.sin(((blinkCycle - 0.92) / 0.08) * Math.PI) : 0;
      const openScaleY = blinded ? 0.22 : Math.max(0.1, 1 - blinkAmt * 0.92);

      const gazePhase = (t * 0.78 + ei * 0.83) % 4;
      let targetAngle = localLookAngle - eRot;
      if (windingUp) {
        // Locked dead onto Rick during wind-up swell
        targetAngle = localLookAngle - eRot;
      } else if (gazePhase > 2.45 && gazePhase < 3.25) {
        // Abrupt uncanny darting glance sideways
        targetAngle += (ei % 2 === 0 ? 1 : -1) * 1.45 + Math.floor(t * 3.5 + ei) * 0.45;
      } else if (gazePhase >= 3.25 || !sp.wallAlerted) {
        // Slow nervous wandering sweep across the tunnel
        targetAngle = Math.sin(t * 1.9 + ei * 1.7) * 2.3;
      }

      const twitchX = Math.sin(t * 19 + ei * 3.1) * 0.22;
      const twitchY = Math.cos(t * 15 + ei * 2.3) * 0.18;
      const pull = windingUp ? 0.95 : gazePhase <= 2.45 && sp.wallAlerted ? Math.min(1, lookDist / 90) : 0.8;
      const pxRel = Math.cos(targetAngle) * (rx * 0.36) * pull + twitchX;
      const pyRel = Math.sin(targetAngle) * (ry * 0.34) * pull + twitchY;

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(eRot);

      // Dark wrinkled fleshy eyelid socket
      ctx.fillStyle = '#3b0714';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx + 1.1, ry + 1.0, 0, 0, Math.PI * 2);
      ctx.fill();

      // Unclipped blinking eyeball aperture (clamped pupil + inner rim stroke avoids 9 clip() passes/spider)
      const effRy = ry * openScaleY;
      ctx.fillStyle = blinded ? '#fdba74' : '#fef3c7';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, effRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(153, 27, 27, 0.42)';
      ctx.lineWidth = Math.max(0.6, Math.min(1.3, effRy * 0.65));
      ctx.stroke();

      // Tiny bloodshot capillary veins
      ctx.strokeStyle = 'rgba(185, 28, 28, 0.72)';
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.moveTo(-rx * 0.92, -0.3 * openScaleY);
      ctx.lineTo(-rx * 0.5, -0.15 * openScaleY);
      ctx.moveTo(rx * 0.92, 0.35 * openScaleY);
      ctx.lineTo(rx * 0.48, 0.15 * openScaleY);
      ctx.stroke();

      // Blood-crimson or jaundiced-amber iris + tight dilating pupil + wet glint (clamped inside lid)
      const irisR = Math.max(0.65, Math.min(ry * 0.56, effRy * 0.85));
      const maxPy = Math.max(0, effRy - irisR * 0.85);
      const clampedPx = Math.max(-rx * 0.55, Math.min(rx * 0.55, pxRel));
      const clampedPy = Math.max(-maxPy, Math.min(maxPy, pyRel * openScaleY));

      ctx.fillStyle = ei % 3 === 0 ? '#a16207' : '#991b1b';
      ctx.beginPath();
      ctx.arc(clampedPx, clampedPy, irisR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#450a0a';
      ctx.lineWidth = 0.45;
      ctx.stroke();

      const dilate = Math.max(0.4, irisR * (0.42 + Math.sin(t * 4.5 + ei) * 0.1));
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(clampedPx, clampedPy, dilate, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(
        clampedPx - irisR * 0.35,
        clampedPy - irisR * 0.35,
        Math.max(0.3, irisR * 0.24),
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Thick fleshy eyelid rim
      ctx.strokeStyle = '#881337';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, effRy, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore();

    if (hissing) {
      const fuseLeft = Math.max(0, sp.fuseTimer ?? 0);
      ctx.fillStyle = Math.sin(t * 34) > 0 ? '#fef08a' : '#f97316';
      ctx.strokeStyle = '#450a0a';
      ctx.lineWidth = 2.6;
      ctx.font = 'bold 12px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      const label = `HISS ${fuseLeft.toFixed(1)}s`;
      ctx.strokeText(label, 0, -23);
      ctx.fillText(label, 0, -23);
    } else if (blinded) {
      for (let sIdx = 0; sIdx < 3; sIdx++) {
        const ang = t * 6.8 + (sIdx * Math.PI * 2) / 3;
        ctx.fillStyle = sIdx % 2 === 0 ? '#fde047' : '#fb923c';
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * 12, -20 + Math.sin(ang) * 3, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (sp.wallAlerted && !lunging) {
      ctx.fillStyle = windingUp ? '#fde047' : '#fbbf24';
      ctx.strokeStyle = '#422006';
      ctx.lineWidth = 2.4;
      ctx.font = 'bold 12px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      const bob = Math.abs(Math.sin(t * 14)) * 2.5;
      ctx.strokeText(windingUp ? '!!' : '!', 0, -21 - bob);
      ctx.fillText(windingUp ? '!!' : '!', 0, -21 - bob);
    }

    ctx.restore();
  }
}

export function drawGasClouds(ctx: CanvasRenderingContext2D, state: RenderState): void {
  if (state.gasClouds.length === 0) return;
  const t = state.time;

  for (const cloud of state.gasClouds) {
    const sx = cloud.x - state.cameraX;
    const sy = cloud.y - state.cameraY;
    const lifeFrac = Math.max(0, cloud.timer / cloud.duration);
    const fadeIn = Math.min(1, (cloud.duration - cloud.timer) / 0.14);
    const alpha = Math.min(1, lifeFrac / 0.5) * fadeIn;
    const expand = 0.88 + (1 - lifeFrac) * 0.22;
    const r = cloud.radius * expand;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sx, sy);

    drawRadialGlowSprite(ctx, 'gas_cloud_fog', 0, 0, 48, GAS_CLOUD_STOPS, 1, r, 7);

    // Churning yellow-acid & tar-soot toxic cloud lobes
    for (let i = 0; i < 6; i++) {
      const ang = t * (i % 2 === 0 ? 0.9 : -0.75) + (i * Math.PI) / 3;
      const dist = r * (0.34 + (i % 3) * 0.13);
      const px = Math.cos(ang) * dist;
      const py = Math.sin(ang) * dist * 0.82;
      const puffR = r * (0.28 + Math.sin(t * 4 + i) * 0.04);
      ctx.fillStyle =
        i % 3 === 0
          ? 'rgba(250, 204, 21, 0.22)'
          : i % 3 === 1
          ? 'rgba(132, 204, 22, 0.2)'
          : 'rgba(24, 24, 27, 0.24)';
      ctx.beginPath();
      ctx.arc(px, py, puffR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

