import { CANVAS_HEIGHT } from '../constants';

export type GradientStop = readonly [number, string];

const RADIAL_GLOW_CACHE = new Map<string, HTMLCanvasElement>();
const LINEAR_STRIP_CACHE = new Map<string, HTMLCanvasElement>();
const MAX_GLOW_SPRITES = 96;

function setLruBounded<T>(cache: Map<string, T>, key: string, value: T, limit: number): void {
  if (cache.size >= limit) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

export function getViewHeight(ctx: CanvasRenderingContext2D): number {
  return ctx.canvas?.height || CANVAS_HEIGHT;
}

/** Returns a cached offscreen radial gradient sprite so callers avoid per-frame gradient allocation. */
export function getRadialGlowSprite(
  key: string,
  radius: number,
  stops: ReadonlyArray<GradientStop>,
  innerRadius = 1
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cached = RADIAL_GLOW_CACHE.get(key);
  if (cached) {
    RADIAL_GLOW_CACHE.delete(key);
    RADIAL_GLOW_CACHE.set(key, cached);
    return cached;
  }

  const size = Math.max(4, Math.ceil(radius * 2 + 2));
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const gctx = canvas.getContext('2d');
  if (!gctx) return null;

  const c = size / 2;
  const grad = gctx.createRadialGradient(c, c, Math.min(innerRadius, radius * 0.5), c, c, radius);
  for (let i = 0; i < stops.length; i++) {
    grad.addColorStop(stops[i][0], stops[i][1]);
  }
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, size, size);
  setLruBounded(RADIAL_GLOW_CACHE, key, canvas, MAX_GLOW_SPRITES);
  return canvas;
}

/** Draws a cached radial glow sprite centered at (cx, cy), scaled to targetRadius with optional alpha. */
export function drawRadialGlowSprite(
  ctx: CanvasRenderingContext2D,
  key: string,
  cx: number,
  cy: number,
  spriteRadius: number,
  stops: ReadonlyArray<GradientStop>,
  alpha = 1,
  targetRadius = spriteRadius,
  innerRadius = 1
): boolean {
  const sprite = getRadialGlowSprite(key, spriteRadius, stops, innerRadius);
  if (!sprite) return false;
  if (alpha <= 0.004) return true;
  const scale = targetRadius / spriteRadius;
  const drawW = sprite.width * scale;
  const drawH = sprite.height * scale;
  const prevAlpha = ctx.globalAlpha;
  ctx.globalAlpha = prevAlpha * Math.min(1, alpha);
  ctx.drawImage(sprite, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  ctx.globalAlpha = prevAlpha;
  return true;
}

/** Returns a cached vertical linear gradient strip (2px wide) for scaling without per-frame gradients. */
export function getVerticalGradientStrip(
  key: string,
  height: number,
  stops: ReadonlyArray<GradientStop>
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cached = LINEAR_STRIP_CACHE.get(key);
  if (cached) {
    LINEAR_STRIP_CACHE.delete(key);
    LINEAR_STRIP_CACHE.set(key, cached);
    return cached;
  }

  const h = Math.max(8, Math.round(height));
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = h;
  const sctx = canvas.getContext('2d');
  if (!sctx) return null;

  const grad = sctx.createLinearGradient(0, 0, 0, h);
  for (let i = 0; i < stops.length; i++) {
    grad.addColorStop(stops[i][0], stops[i][1]);
  }
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 2, h);
  setLruBounded(LINEAR_STRIP_CACHE, key, canvas, MAX_GLOW_SPRITES);
  return canvas;
}
