import { CANVAS_WIDTH } from '../constants';
import { getViewHeight } from './canvasUtils';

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

  // Swirling green-violet nausea vignette (gentler for solo Nausea II; Nausea III stays intense)
  const grad = ctx.createRadialGradient(
    cx + Math.sin(time * 2.0) * 14,
    cy + Math.cos(time * 1.6) * 14,
    CANVAS_WIDTH * 0.28,
    cx,
    cy,
    vh * 0.68
  );
  grad.addColorStop(0, 'rgba(132, 204, 22, 0)');
  grad.addColorStop(0.55, `rgba(101, 163, 13, ${(0.125 * pulse * intensity).toFixed(3)})`);
  grad.addColorStop(0.85, `rgba(126, 34, 206, ${(0.2 * pulse * intensity).toFixed(3)})`);
  grad.addColorStop(1, `rgba(59, 7, 100, ${(0.3 * intensity).toFixed(3)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, vh);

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
  const cx = CANVAS_WIDTH / 2;
  const cy = vh / 2;
  const throb = 0.65 + 0.35 * Math.sin(time * 2.1);

  // Heavy morning-after slate-ash vignette with slow headache throb (softer than Nausea II)
  const grad = ctx.createRadialGradient(
    cx + Math.sin(time * 1.1) * 8,
    cy + Math.cos(time * 0.9) * 8,
    CANVAS_WIDTH * 0.24,
    cx,
    cy,
    vh * 0.68
  );
  grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
  grad.addColorStop(0.58, `rgba(51, 65, 85, ${(0.11 * throb * intensity).toFixed(3)})`);
  grad.addColorStop(0.86, `rgba(100, 116, 139, ${(0.16 * throb * intensity).toFixed(3)})`);
  grad.addColorStop(1, `rgba(15, 23, 42, ${(0.34 * intensity).toFixed(3)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, vh);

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
    const grad = ctx.createRadialGradient(
      CANVAS_WIDTH / 2,
      vh / 2,
      CANVAS_WIDTH * 0.18,
      CANVAS_WIDTH / 2,
      vh / 2,
      vh * 0.68
    );
    grad.addColorStop(0, `rgba(6, 10, 14, ${(0.12 * darkAmt).toFixed(3)})`);
    grad.addColorStop(1, `rgba(4, 7, 12, ${(0.42 * darkAmt).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, vh);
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
  const hueB = Math.round((hueA + 135) % 360);
  const hueC = Math.round((hueA + 250) % 360);

  // Single-pass source-over psychedelic wash + animated radial vignette (avoids slow screen/multiply readbacks)
  const washGrad = ctx.createLinearGradient(
    0,
    Math.sin(time * 1.9) * 140,
    CANVAS_WIDTH,
    vh + Math.cos(time * 1.7) * 140
  );
  washGrad.addColorStop(0, `hsla(${hueA}, 92%, 58%, ${(0.16 * intensity).toFixed(3)})`);
  washGrad.addColorStop(0.5, `hsla(${hueB}, 90%, 54%, ${(0.12 * intensity).toFixed(3)})`);
  washGrad.addColorStop(1, `hsla(${hueC}, 92%, 56%, ${(0.18 * intensity).toFixed(3)})`);
  ctx.fillStyle = washGrad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, vh);

  const vig = ctx.createRadialGradient(
    cx + Math.sin(time * 2.8) * 26,
    cy + Math.cos(time * 2.3) * 26,
    CANVAS_WIDTH * 0.2,
    cx,
    cy,
    vh * 0.66
  );
  vig.addColorStop(0, `hsla(${hueA}, 95%, 60%, 0)`);
  vig.addColorStop(0.55, `hsla(${hueB}, 90%, 52%, ${(0.2 * intensity).toFixed(3)})`);
  vig.addColorStop(1, `hsla(${hueC}, 85%, 28%, ${(0.44 * intensity).toFixed(3)})`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, CANVAS_WIDTH, vh);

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

