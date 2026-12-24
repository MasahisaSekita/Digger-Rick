import { CANVAS_WIDTH } from '../constants';
import { getViewHeight } from './canvasUtils';

const OVERLAY_SPRITE_CACHE = new Map<string, HTMLCanvasElement>();
const MAX_OVERLAY_SPRITES = 16;

function getOrBuildOverlayVignette(
  key: string,
  width: number,
  height: number,
  build: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const fullKey = `${key}|${width}x${height}`;
  const existing = OVERLAY_SPRITE_CACHE.get(fullKey);
  if (existing) {
    OVERLAY_SPRITE_CACHE.delete(fullKey);
    OVERLAY_SPRITE_CACHE.set(fullKey, existing);
    return existing;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const octx = canvas.getContext('2d');
  if (!octx) return null;
  build(octx, width, height);
  if (OVERLAY_SPRITE_CACHE.size >= MAX_OVERLAY_SPRITES) {
    const oldest = OVERLAY_SPRITE_CACHE.keys().next().value;
    if (oldest !== undefined) OVERLAY_SPRITE_CACHE.delete(oldest);
  }
  OVERLAY_SPRITE_CACHE.set(fullKey, canvas);
  return canvas;
}

let superTripCanvas: HTMLCanvasElement | null = null;
let superTripCtx: CanvasRenderingContext2D | null = null;
let superTripLastHueBucket = -1;
let superTripLastIntensityBucket = -1;
let superTripLastVh = 0;

export function drawNauseaOverlay(
  ctx: CanvasRenderingContext2D,
  time: number,
  intensity: number
): void {
  const vh = getViewHeight(ctx);
  ctx.save();
  const cx = CANVAS_WIDTH / 2;
  const cy = vh / 2;
  const pulse = 0.74 + 0.26 * Math.sin(time * 3.8);

  // Swirling green-violet nausea vignette drawn from cached offscreen texture
  const pad = 32;
  const vigSprite = getOrBuildOverlayVignette('nausea_vig', CANVAS_WIDTH + pad * 2, vh + pad * 2, (vctx, w, h) => {
    const vcx = w / 2;
    const vcy = h / 2;
    const grad = vctx.createRadialGradient(vcx, vcy, CANVAS_WIDTH * 0.28, vcx, vcy, vh * 0.68);
    grad.addColorStop(0, 'rgba(132, 204, 22, 0)');
    grad.addColorStop(0.55, 'rgba(101, 163, 13, 0.14)');
    grad.addColorStop(0.85, 'rgba(126, 34, 206, 0.22)');
    grad.addColorStop(1, 'rgba(59, 7, 100, 0.34)');
    vctx.fillStyle = grad;
    vctx.fillRect(0, 0, w, h);
  });
  if (vigSprite) {
    ctx.globalAlpha = Math.min(1, pulse * intensity);
    ctx.drawImage(vigSprite, -pad + Math.sin(time * 2.0) * 14, -pad + Math.cos(time * 1.6) * 14);
    ctx.globalAlpha = 1;
  }

  // Drifting hallucinatory spore motes around viewport
  for (let i = 0; i < 9; i++) {
    const angle = time * (0.62 + (i % 3) * 0.22) + i * 1.05;
    const rad = 120 + ((i * 37) % 145);
    const sx = cx + Math.cos(angle) * rad;
    const sy = cy + Math.sin(angle * 1.2) * (rad * 1.15);
    ctx.fillStyle =
      i % 2 === 0
        ? `rgba(190, 242, 100, ${(0.25 * intensity).toFixed(3)})`
        : `rgba(216, 180, 254, ${(0.22 * intensity).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 1.9 + (i % 2), 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft lime-purple screen edge ring
  ctx.strokeStyle = `rgba(163, 230, 53, ${(0.24 * pulse * intensity).toFixed(3)})`;
  ctx.lineWidth = 8;
  ctx.strokeRect(0, 0, CANVAS_WIDTH, vh);
  ctx.restore();
}

export function drawHangoverOverlay(
  ctx: CanvasRenderingContext2D,
  time: number,
  intensity: number
): void {
  const vh = getViewHeight(ctx);
  ctx.save();
  const throb = 0.65 + 0.35 * Math.sin(time * 2.1);

  const pad = 20;
  const vigSprite = getOrBuildOverlayVignette('hangover_vig', CANVAS_WIDTH + pad * 2, vh + pad * 2, (vctx, w, h) => {
    const vcx = w / 2;
    const vcy = h / 2;
    const grad = vctx.createRadialGradient(vcx, vcy, CANVAS_WIDTH * 0.24, vcx, vcy, vh * 0.68);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
    grad.addColorStop(0.58, 'rgba(51, 65, 85, 0.13)');
    grad.addColorStop(0.86, 'rgba(100, 116, 139, 0.18)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.36)');
    vctx.fillStyle = grad;
    vctx.fillRect(0, 0, w, h);
  });
  if (vigSprite) {
    ctx.globalAlpha = Math.min(1, throb * intensity);
    ctx.drawImage(vigSprite, -pad + Math.sin(time * 1.1) * 8, -pad + Math.cos(time * 0.9) * 8);
    ctx.globalAlpha = 1;
  }

  // Subtle dull grey-amber edge throb ring
  ctx.strokeStyle = `rgba(148, 163, 184, ${(0.18 * throb * intensity).toFixed(3)})`;
  ctx.lineWidth = 7;
  ctx.strokeRect(0, 0, CANVAS_WIDTH, vh);
  ctx.restore();
}

export function drawTipsyLightingOverlay(
  ctx: CanvasRenderingContext2D,
  time: number,
  intensity: number
): void {
  const vh = getViewHeight(ctx);
  ctx.save();
  // Smooth dark-to-light breathing pulse with minimal color shift
  const wave = Math.sin(time * 2.2);
  if (wave >= 0) {
    const lightAlpha = (0.14 * wave * intensity).toFixed(3);
    ctx.fillStyle = `rgba(255, 248, 225, ${lightAlpha})`;
    ctx.fillRect(0, 0, CANVAS_WIDTH, vh);
  } else {
    const darkAmt = -wave * intensity;
    const vigSprite = getOrBuildOverlayVignette('tipsy_dark_vig', CANVAS_WIDTH, vh, (vctx, w, h) => {
      const grad = vctx.createRadialGradient(
        w / 2,
        h / 2,
        CANVAS_WIDTH * 0.18,
        w / 2,
        h / 2,
        h * 0.68
      );
      grad.addColorStop(0, 'rgba(6, 10, 14, 0.12)');
      grad.addColorStop(1, 'rgba(4, 7, 12, 0.42)');
      vctx.fillStyle = grad;
      vctx.fillRect(0, 0, w, h);
    });
    if (vigSprite) {
      ctx.globalAlpha = Math.min(1, darkAmt);
      ctx.drawImage(vigSprite, 0, 0);
    }
  }
  ctx.restore();
}

export function drawSuperTripOverlay(
  ctx: CanvasRenderingContext2D,
  time: number,
  intensity: number
): void {
  const vh = getViewHeight(ctx);
  ctx.save();
  const cx = CANVAS_WIDTH / 2;
  const cy = vh / 2;
  const hueA = Math.round((time * 110) % 360);
  const hueBucket = Math.floor(hueA / 12);
  const intensityBucket = Math.round(intensity * 10);

  if (typeof document !== 'undefined') {
    if (!superTripCanvas) {
      superTripCanvas = document.createElement('canvas');
      superTripCanvas.width = 160;
      superTripCanvas.height = 224;
      superTripCtx = superTripCanvas.getContext('2d');
    }
    if (
      superTripCtx &&
      (superTripLastHueBucket !== hueBucket ||
        superTripLastIntensityBucket !== intensityBucket ||
        superTripLastVh !== vh)
    ) {
      superTripLastHueBucket = hueBucket;
      superTripLastIntensityBucket = intensityBucket;
      superTripLastVh = vh;
      const sw = superTripCanvas.width;
      const sh = superTripCanvas.height;
      const qHueA = hueBucket * 12;
      const qHueB = (qHueA + 135) % 360;
      const qHueC = (qHueA + 250) % 360;
      const qInt = intensityBucket / 10;

      superTripCtx.clearRect(0, 0, sw, sh);
      const washGrad = superTripCtx.createLinearGradient(0, 0, sw, sh);
      washGrad.addColorStop(0, `hsla(${qHueA}, 92%, 58%, ${(0.16 * qInt).toFixed(3)})`);
      washGrad.addColorStop(0.5, `hsla(${qHueB}, 90%, 54%, ${(0.12 * qInt).toFixed(3)})`);
      washGrad.addColorStop(1, `hsla(${qHueC}, 92%, 56%, ${(0.18 * qInt).toFixed(3)})`);
      superTripCtx.fillStyle = washGrad;
      superTripCtx.fillRect(0, 0, sw, sh);

      const vig = superTripCtx.createRadialGradient(
        sw / 2,
        sh / 2,
        sw * 0.2,
        sw / 2,
        sh / 2,
        sh * 0.66
      );
      vig.addColorStop(0, `hsla(${qHueA}, 95%, 60%, 0)`);
      vig.addColorStop(0.55, `hsla(${qHueB}, 90%, 52%, ${(0.2 * qInt).toFixed(3)})`);
      vig.addColorStop(1, `hsla(${qHueC}, 85%, 28%, ${(0.44 * qInt).toFixed(3)})`);
      superTripCtx.fillStyle = vig;
      superTripCtx.fillRect(0, 0, sw, sh);
    }
    if (superTripCanvas) {
      ctx.drawImage(superTripCanvas, 0, 0, CANVAS_WIDTH, vh);
    }
  }

  // Swirling rainbow trip motes
  for (let i = 0; i < 12; i++) {
    const angle = time * (0.9 + (i % 4) * 0.25) + i * 0.72;
    const rad = 95 + ((i * 41) % 175);
    const sx = cx + Math.cos(angle) * rad;
    const sy = cy + Math.sin(angle * 1.3) * (rad * 1.12);
    const moteHue = (hueA + i * 32) % 360;
    ctx.fillStyle = `hsla(${moteHue}, 95%, 68%, ${(0.45 * intensity).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 2.2 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = `hsla(${hueA}, 95%, 62%, ${(0.44 * intensity).toFixed(3)})`;
  ctx.lineWidth = 10;
  ctx.strokeRect(0, 0, CANVAS_WIDTH, vh);
  ctx.restore();
}

