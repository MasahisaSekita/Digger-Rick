import { CANVAS_HEIGHT, CANVAS_WIDTH, SURFACE_GROUND_ROW, TILE_SIZE } from '../constants';
import type { RenderState, StratumId } from '../types';
import { getViewHeight } from './canvasUtils';

let activeVistaStratum: StratumId | null = null;
let prevVistaStratum: StratumId | null = null;
let vistaTransitionStart = -1;
let activeVistaViewHeight = CANVAS_HEIGHT;

const VISTA_CROSSFADE_SEC = 0.75;
const SURFACE_FADE_GRAD_CACHE = new WeakMap<CanvasRenderingContext2D, CanvasGradient>();

function getSurfaceFadeGrad(ctx: CanvasRenderingContext2D): CanvasGradient {
  let grad = SURFACE_FADE_GRAD_CACHE.get(ctx);
  if (!grad) {
    grad = ctx.createLinearGradient(0, 0, 0, 30);
    grad.addColorStop(0, 'rgba(8, 6, 6, 0.78)');
    grad.addColorStop(1, 'rgba(8, 6, 6, 0)');
    SURFACE_FADE_GRAD_CACHE.set(ctx, grad);
  }
  return grad;
}

export function drawLayerVista(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
  stratumId: StratumId
): void {
  const vh = state.viewHeight || getViewHeight(ctx);
  activeVistaViewHeight = vh;
  const vistaTopY = Math.max(0, SURFACE_GROUND_ROW * TILE_SIZE - state.cameraY);
  if (vistaTopY >= vh) return;

  if (state.time < 0.25 || activeVistaStratum === null) {
    activeVistaStratum = stratumId;
    prevVistaStratum = null;
    vistaTransitionStart = -1;
  } else if (stratumId !== activeVistaStratum) {
    prevVistaStratum = activeVistaStratum;
    activeVistaStratum = stratumId;
    vistaTransitionStart = state.time;
  }

  let blend = 1;
  if (prevVistaStratum !== null && vistaTransitionStart >= 0) {
    blend = Math.min(1, Math.max(0, (state.time - vistaTransitionStart) / VISTA_CROSSFADE_SEC));
    if (blend >= 1) {
      prevVistaStratum = null;
      vistaTransitionStart = -1;
    }
  }

  ctx.save();
  if (vistaTopY > 0) {
    ctx.beginPath();
    ctx.rect(0, vistaTopY, CANVAS_WIDTH, vh - vistaTopY);
    ctx.clip();
  }

  if (prevVistaStratum !== null && blend < 1) {
    drawSingleLayerVista(ctx, prevVistaStratum, state.cameraX, state.cameraY, state.time, 1 - blend);
  }
  drawSingleLayerVista(ctx, activeVistaStratum, state.cameraX, state.cameraY, state.time, blend);

  // Soft transition shadow right beneath surface grass so dirt vista emerges naturally
  if (vistaTopY > 0 && vistaTopY < vh) {
    ctx.translate(0, vistaTopY);
    ctx.fillStyle = getSurfaceFadeGrad(ctx);
    ctx.fillRect(0, 0, CANVAS_WIDTH, 30);
  }

  ctx.restore();
}

function iterateParallaxBands(
  cameraX: number,
  cameraY: number,
  parallaxX: number,
  parallaxY: number,
  periodX: number,
  periodY: number,
  phaseStepX: number,
  drawCell: (x: number, y: number) => void
): void {
  const scrollY = cameraY * parallaxY;
  const firstBand = Math.floor(scrollY / periodY) - 1;
  const lastBand = Math.floor((scrollY + activeVistaViewHeight) / periodY) + 1;

  for (let band = firstBand; band <= lastBand; band++) {
    const y = band * periodY - scrollY;
    const phaseX = (((band * phaseStepX) % periodX) + periodX) % periodX;
    const scrollX = cameraX * parallaxX + phaseX;
    const firstCol = Math.floor(scrollX / periodX) - 1;
    const lastCol = Math.floor((scrollX + CANVAS_WIDTH) / periodX) + 1;

    for (let col = firstCol; col <= lastCol; col++) {
      const x = col * periodX - scrollX;
      drawCell(x, y);
    }
  }
}

function drawSingleLayerVista(
  ctx: CanvasRenderingContext2D,
  stratumId: StratumId,
  cameraX: number,
  cameraY: number,
  time: number,
  alpha: number
): void {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;

  switch (stratumId) {
    case 'topsoil':
      drawTopsoilVista(ctx, cameraX, cameraY);
      break;
    case 'clay_mains':
      drawClayMainsVista(ctx, cameraX, cameraY);
      break;
    case 'crypts':
      drawCryptsVista(ctx, cameraX, cameraY, time);
      break;
    case 'bedrock':
      drawBedrockVista(ctx, cameraX, cameraY);
      break;
    case 'ancient_ruins':
      drawAncientRuinsVista(ctx, cameraX, cameraY, time);
      break;
    case 'hollow_earth':
      drawHollowEarthVista(ctx, cameraX, cameraY, time);
      break;
    case 'infernal_core':
      drawInfernalCoreVista(ctx, cameraX, cameraY, time);
      break;
    case 'flesh_abyss':
      drawFleshAbyssVista(ctx, cameraX, cameraY, time);
      break;
    case 'alien_station':
      drawAlienStationVista(ctx, cameraX, cameraY, time);
      break;
  }

  ctx.restore();
}

const VISTA_TILE_CACHE = new Map<string, HTMLCanvasElement>();

function getOrBakeVistaTile(
  key: string,
  width: number,
  height: number,
  paint: (vctx: CanvasRenderingContext2D) => void
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cached = VISTA_TILE_CACHE.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const vctx = canvas.getContext('2d');
  if (!vctx) return null;
  paint(vctx);
  VISTA_TILE_CACHE.set(key, canvas);
  return canvas;
}

function drawTopsoilVista(
  ctx: CanvasRenderingContext2D,
  cameraX: number,
  cameraY: number
): void {
  // Far: rolling subterranean earth strata & dim root hollows
  const farTile = getOrBakeVistaTile('topsoil_far', 320, 380, (vctx) => {
    vctx.fillStyle = 'rgba(64, 41, 24, 0.28)';
    vctx.beginPath();
    vctx.moveTo(0, 380);
    vctx.lineTo(0, 230);
    vctx.quadraticCurveTo(85, 195, 165, 225);
    vctx.quadraticCurveTo(245, 252, 320, 230);
    vctx.lineTo(320, 380);
    vctx.closePath();
    vctx.fill();

    // Faint subterranean tomb niches
    vctx.fillStyle = 'rgba(20, 12, 7, 0.42)';
    vctx.fillRect(70, 140, 26, 42);
    vctx.fillRect(215, 158, 22, 36);
  });
  iterateParallaxBands(cameraX, cameraY, 0.14, 0.12, 320, 380, 137, (x, y) => {
    if (farTile) {
      ctx.drawImage(farTile, x, y);
    }
  });

  // Mid: gnarled buried root tendrils & earthen overhangs
  const midTile = getOrBakeVistaTile('topsoil_mid', 280, 340, (vctx) => {
    vctx.strokeStyle = 'rgba(46, 28, 16, 0.46)';
    vctx.lineWidth = 4;
    vctx.beginPath();
    vctx.moveTo(42, 0);
    vctx.quadraticCurveTo(56, 72, 34, 138);
    vctx.moveTo(195, 0);
    vctx.quadraticCurveTo(178, 60, 206, 118);
    vctx.stroke();

    vctx.lineWidth = 2;
    vctx.beginPath();
    vctx.moveTo(48, 54);
    vctx.quadraticCurveTo(74, 86, 66, 124);
    vctx.stroke();
  });
  iterateParallaxBands(cameraX, cameraY, 0.28, 0.24, 280, 340, 97, (x, y) => {
    if (midTile) {
      ctx.drawImage(midTile, x, y);
    }
  });
}

function drawClayMainsVista(
  ctx: CanvasRenderingContext2D,
  cameraX: number,
  cameraY: number
): void {
  // Far: dim arched brick sewer conduits & cistern shadows
  const farTile = getOrBakeVistaTile('clay_far', 300, 360, (vctx) => {
    vctx.fillStyle = 'rgba(72, 48, 38, 0.26)';
    vctx.fillRect(28, 90, 92, 180);
    vctx.fillRect(176, 115, 84, 155);

    vctx.fillStyle = 'rgba(18, 14, 16, 0.46)';
    vctx.beginPath();
    vctx.arc(74, 155, 28, Math.PI, 0);
    vctx.lineTo(102, 250);
    vctx.lineTo(46, 250);
    vctx.closePath();
    vctx.fill();

    vctx.fillStyle = 'rgba(56, 86, 102, 0.16)';
    vctx.fillRect(0, 266, 300, 14);
  });
  iterateParallaxBands(cameraX, cameraY, 0.15, 0.14, 300, 360, 149, (x, y) => {
    if (farTile) ctx.drawImage(farTile, x, y);
  });

  // Mid: iron drainage pipes & riveted structural girders
  const midTile = getOrBakeVistaTile('clay_mid', 260, 320, (vctx) => {
    vctx.fillStyle = 'rgba(34, 28, 32, 0.5)';
    vctx.fillRect(24, 0, 12, 320);
    vctx.fillRect(168, 40, 10, 280);
    vctx.fillRect(0, 118, 260, 10);

    vctx.fillStyle = 'rgba(66, 52, 48, 0.38)';
    vctx.fillRect(20, 114, 20, 18);
    vctx.fillRect(164, 190, 18, 10);
  });
  iterateParallaxBands(cameraX, cameraY, 0.3, 0.26, 260, 320, 113, (x, y) => {
    if (midTile) ctx.drawImage(midTile, x, y);
  });
}

function drawCryptsVista(
  ctx: CanvasRenderingContext2D,
  cameraX: number,
  cameraY: number,
  time: number
): void {
  // Far: pointed gothic catacomb arcades & spire silhouettes
  const farTile = getOrBakeVistaTile('crypts_far', 300, 380, (vctx) => {
    vctx.fillStyle = 'rgba(66, 58, 96, 0.24)';
    for (let i = 0; i < 2; i++) {
      const ax = i * 150 + 25;
      vctx.beginPath();
      vctx.moveTo(ax, 310);
      vctx.lineTo(ax, 150);
      vctx.quadraticCurveTo(ax + 50, 86, ax + 100, 150);
      vctx.lineTo(ax + 100, 310);
      vctx.closePath();
      vctx.fill();
    }
  });
  iterateParallaxBands(cameraX, cameraY, 0.15, 0.14, 300, 380, 163, (x, y) => {
    if (farTile) ctx.drawImage(farTile, x, y);
    // Dim cool spectral wisp
    const driftY = Math.sin(time * 1.1 + x * 0.02) * 8;
    ctx.fillStyle = 'rgba(139, 152, 214, 0.15)';
    ctx.beginPath();
    ctx.arc(x + 150, y + 185 + driftY, 5, 0, Math.PI * 2);
    ctx.fill();
  });

  // Mid: tall fluted stone columns & ossuary alcoves
  const midTile = getOrBakeVistaTile('crypts_mid', 240, 340, (vctx) => {
    vctx.fillStyle = 'rgba(30, 26, 46, 0.56)';
    vctx.fillRect(36, 0, 24, 340);
    vctx.fillRect(28, 20, 40, 12);
    vctx.fillRect(28, 290, 40, 14);
    vctx.fillRect(148, 60, 18, 280);
  });
  iterateParallaxBands(cameraX, cameraY, 0.3, 0.25, 240, 340, 89, (x, y) => {
    if (midTile) ctx.drawImage(midTile, x, y);
  });
}

function drawBedrockVista(
  ctx: CanvasRenderingContext2D,
  cameraX: number,
  cameraY: number
): void {
  // Far: abyssal stalactite fangs & jagged mountain teeth
  const farTile = getOrBakeVistaTile('bedrock_far', 320, 400, (vctx) => {
    vctx.fillStyle = 'rgba(54, 68, 94, 0.24)';
    vctx.beginPath();
    vctx.moveTo(0, 400);
    vctx.lineTo(48, 225);
    vctx.lineTo(95, 295);
    vctx.lineTo(168, 170);
    vctx.lineTo(238, 275);
    vctx.lineTo(285, 215);
    vctx.lineTo(320, 400);
    vctx.closePath();
    vctx.fill();

    vctx.fillStyle = 'rgba(34, 42, 62, 0.34)';
    vctx.beginPath();
    vctx.moveTo(60, 0);
    vctx.lineTo(76, 96);
    vctx.lineTo(92, 0);
    vctx.moveTo(210, 0);
    vctx.lineTo(230, 118);
    vctx.lineTo(250, 0);
    vctx.fill();
  });
  iterateParallaxBands(cameraX, cameraY, 0.16, 0.14, 320, 400, 173, (x, y) => {
    if (farTile) ctx.drawImage(farTile, x, y);
  });

  // Mid: abandoned deep-mine scaffolding towers & hoist cables
  const midTile = getOrBakeVistaTile('bedrock_mid', 280, 350, (vctx) => {
    vctx.fillStyle = 'rgba(22, 26, 38, 0.56)';
    vctx.fillRect(54, 20, 8, 330);
    vctx.fillRect(124, 20, 8, 330);
    vctx.fillRect(50, 110, 86, 7);
    vctx.fillRect(50, 230, 86, 7);

    vctx.strokeStyle = 'rgba(28, 34, 48, 0.48)';
    vctx.lineWidth = 3;
    vctx.beginPath();
    vctx.moveTo(58, 114);
    vctx.lineTo(128, 230);
    vctx.moveTo(128, 114);
    vctx.lineTo(58, 230);
    vctx.stroke();

    vctx.fillStyle = 'rgba(84, 98, 128, 0.22)';
    vctx.fillRect(225, 0, 2, 350);
  });
  iterateParallaxBands(cameraX, cameraY, 0.32, 0.26, 280, 350, 109, (x, y) => {
    if (midTile) ctx.drawImage(midTile, x, y);
  });
}

function drawAncientRuinsVista(
  ctx: CanvasRenderingContext2D,
  cameraX: number,
  cameraY: number,
  time: number
): void {
  // Far: sunken subterranean city — stepped ziggurat, obelisks, collapsed domes & viaduct arches
  const farTile = getOrBakeVistaTile('ruins_far', 360, 410, (vctx) => {
    vctx.fillStyle = 'rgba(88, 72, 52, 0.24)';
    vctx.fillRect(36, 215, 118, 195);
    vctx.fillRect(54, 178, 82, 37);
    vctx.fillRect(72, 148, 46, 30);

    vctx.beginPath();
    vctx.moveTo(195, 410);
    vctx.lineTo(201, 135);
    vctx.lineTo(212, 118);
    vctx.lineTo(223, 135);
    vctx.lineTo(229, 410);
    vctx.closePath();
    vctx.fill();

    vctx.fillRect(252, 192, 92, 218);

    vctx.fillStyle = 'rgba(18, 15, 13, 0.48)';
    vctx.beginPath();
    vctx.arc(298, 255, 22, Math.PI, 0);
    vctx.lineTo(320, 320);
    vctx.lineTo(276, 320);
    vctx.closePath();
    vctx.fill();
  });
  iterateParallaxBands(cameraX, cameraY, 0.16, 0.14, 360, 410, 191, (x, y) => {
    if (farTile) ctx.drawImage(farTile, x, y);
    // Subtle warm sanctuary torch flicker inside ziggurat doorway (muted so never confused with gold loot)
    const torchAlpha = 0.14 + Math.sin(time * 4.5 + x * 0.03) * 0.04;
    ctx.fillStyle = `rgba(217, 138, 66, ${torchAlpha.toFixed(3)})`;
    ctx.fillRect(x + 90, y + 192, 10, 16);
  });

  // Mid: shattered stone colonnades & broken temple lintels
  const midTile = getOrBakeVistaTile('ruins_mid', 280, 360, (vctx) => {
    vctx.fillStyle = 'rgba(42, 34, 26, 0.54)';
    vctx.fillRect(28, 85, 22, 275);
    vctx.fillRect(112, 125, 22, 235);
    vctx.fillRect(16, 72, 118, 14);
    vctx.fillRect(210, 210, 24, 150);
  });
  iterateParallaxBands(cameraX, cameraY, 0.32, 0.26, 280, 360, 127, (x, y) => {
    if (midTile) ctx.drawImage(midTile, x, y);
  });
}

function drawHollowEarthVista(
  ctx: CanvasRenderingContext2D,
  cameraX: number,
  cameraY: number,
  time: number
): void {
  // Far: vast underground canyon cliffs, bioluminescent waterfalls & primordial jungle canopy horizon
  const farTile = getOrBakeVistaTile('hollow_far', 340, 420, (vctx) => {
    vctx.fillStyle = 'rgba(26, 62, 54, 0.3)';
    vctx.beginPath();
    vctx.moveTo(0, 420);
    vctx.lineTo(0, 150);
    vctx.lineTo(92, 140);
    vctx.lineTo(128, 235);
    vctx.lineTo(225, 220);
    vctx.lineTo(275, 135);
    vctx.lineTo(340, 165);
    vctx.lineTo(340, 420);
    vctx.closePath();
    vctx.fill();

    const fallGrad = vctx.createLinearGradient(0, 140, 0, 365);
    fallGrad.addColorStop(0, 'rgba(64, 196, 180, 0.22)');
    fallGrad.addColorStop(1, 'rgba(45, 148, 142, 0.04)');
    vctx.fillStyle = fallGrad;
    vctx.fillRect(162, 145, 24, 220);

    vctx.fillStyle = 'rgba(72, 214, 194, 0.12)';
    vctx.beginPath();
    vctx.ellipse(174, 362, 42, 9, 0, 0, Math.PI * 2);
    vctx.fill();
  });
  iterateParallaxBands(cameraX, cameraY, 0.15, 0.14, 340, 420, 179, (x, y) => {
    if (farTile) ctx.drawImage(farTile, x, y);
  });

  // Mid: giant subterranean jungle trees, giant mushrooms, swaying hanging vines & fireflies
  const midTile = getOrBakeVistaTile('hollow_mid', 290, 360, (vctx) => {
    vctx.fillStyle = 'rgba(16, 40, 33, 0.54)';
    vctx.fillRect(48, 115, 24, 245);
    vctx.beginPath();
    vctx.ellipse(60, 112, 68, 28, 0, 0, Math.PI * 2);
    vctx.fill();

    vctx.fillRect(206, 195, 14, 165);
    vctx.beginPath();
    vctx.ellipse(213, 192, 44, 18, 0, Math.PI, Math.PI * 2);
    vctx.fill();
  });
  iterateParallaxBands(cameraX, cameraY, 0.3, 0.25, 290, 360, 131, (x, y) => {
    if (midTile) ctx.drawImage(midTile, x, y);

    const sway = Math.sin(time * 1.15 + x * 0.04) * 6;
    ctx.strokeStyle = 'rgba(24, 58, 44, 0.5)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x + 135, y);
    ctx.quadraticCurveTo(x + 135 + sway, y + 72, x + 130 + sway * 1.2, y + 142);
    ctx.moveTo(x + 260, y);
    ctx.quadraticCurveTo(x + 260 - sway, y + 58, x + 264 - sway, y + 115);
    ctx.stroke();

    const fx = x + 158 + Math.sin(time * 1.4 + y * 0.03) * 14;
    const fy = y + 225 + Math.cos(time * 1.7 + x * 0.02) * 10;
    ctx.fillStyle = 'rgba(94, 234, 212, 0.22)';
    ctx.beginPath();
    ctx.arc(fx, fy, 2.5, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawInfernalCoreVista(
  ctx: CanvasRenderingContext2D,
  cameraX: number,
  cameraY: number,
  time: number
): void {
  // Far: jagged obsidian spires, nether citadels & molten lava rivers / cascades
  const farTile = getOrBakeVistaTile('infernal_far', 340, 410, (vctx) => {
    const haze = vctx.createLinearGradient(0, 210, 0, 410);
    haze.addColorStop(0, 'rgba(120, 24, 14, 0)');
    haze.addColorStop(1, 'rgba(153, 36, 18, 0.22)');
    vctx.fillStyle = haze;
    vctx.fillRect(0, 210, 340, 200);

    vctx.fillStyle = 'rgba(34, 14, 18, 0.52)';
    vctx.beginPath();
    vctx.moveTo(0, 410);
    vctx.lineTo(34, 200);
    vctx.lineTo(76, 268);
    vctx.lineTo(122, 130);
    vctx.lineTo(162, 245);
    vctx.lineTo(215, 185);
    vctx.lineTo(260, 250);
    vctx.lineTo(305, 150);
    vctx.lineTo(340, 260);
    vctx.lineTo(340, 410);
    vctx.closePath();
    vctx.fill();

    vctx.fillStyle = 'rgba(205, 62, 18, 0.18)';
    vctx.fillRect(0, 362, 340, 12);
  });
  iterateParallaxBands(cameraX, cameraY, 0.16, 0.14, 340, 410, 167, (x, y) => {
    if (farTile) ctx.drawImage(farTile, x, y);

    const lavaPulse = 0.22 + Math.sin(time * 2.8 + x * 0.03) * 0.04;
    ctx.fillStyle = `rgba(220, 74, 24, ${lavaPulse.toFixed(3)})`;
    ctx.fillRect(x + 182, y + 195, 14, 175);
    ctx.fillRect(x + 280, y + 225, 9, 145);
  });

  // Mid: basalt archway pillars, hanging obsidian chains & rising ember specks
  const midTile = getOrBakeVistaTile('infernal_mid', 260, 340, (vctx) => {
    vctx.fillStyle = 'rgba(22, 10, 12, 0.6)';
    vctx.fillRect(38, 0, 22, 340);
    vctx.fillRect(184, 48, 16, 292);
  });
  iterateParallaxBands(cameraX, cameraY, 0.32, 0.26, 260, 340, 103, (x, y) => {
    if (midTile) ctx.drawImage(midTile, x, y);

    const rise = (time * 26 + x) % 140;
    ctx.fillStyle = 'rgba(249, 115, 22, 0.24)';
    ctx.fillRect(x + 112 + Math.sin(time * 2 + y) * 6, y + 290 - rise, 3, 3);
  });
}

function drawFleshAbyssVista(
  ctx: CanvasRenderingContext2D,
  cameraX: number,
  cameraY: number,
  time: number
): void {
  // Far: dim visceral membrane ridges, organ silhouettes & pulsing blood-vessel haze
  const farTile = getOrBakeVistaTile('flesh_far', 340, 410, (vctx) => {
    const haze = vctx.createLinearGradient(0, 180, 0, 410);
    haze.addColorStop(0, 'rgba(136, 19, 55, 0)');
    haze.addColorStop(1, 'rgba(136, 19, 55, 0.22)');
    vctx.fillStyle = haze;
    vctx.fillRect(0, 180, 340, 230);

    // Bulbous organic lobes & deep mucosal arches
    vctx.fillStyle = 'rgba(69, 10, 26, 0.56)';
    vctx.beginPath();
    vctx.moveTo(0, 410);
    vctx.lineTo(0, 235);
    vctx.quadraticCurveTo(65, 165, 132, 238);
    vctx.quadraticCurveTo(205, 145, 275, 232);
    vctx.quadraticCurveTo(312, 195, 340, 240);
    vctx.lineTo(340, 410);
    vctx.closePath();
    vctx.fill();

    // Distant hanging tendon cords
    vctx.strokeStyle = 'rgba(92, 21, 41, 0.45)';
    vctx.lineWidth = 4;
    vctx.beginPath();
    vctx.moveTo(78, 0);
    vctx.quadraticCurveTo(88, 95, 72, 195);
    vctx.moveTo(238, 0);
    vctx.quadraticCurveTo(222, 110, 244, 210);
    vctx.stroke();
  });
  iterateParallaxBands(cameraX, cameraY, 0.15, 0.14, 340, 410, 173, (x, y) => {
    if (farTile) ctx.drawImage(farTile, x, y);
  });

  // Mid: dark muscular pillars + uncanny disembodied eyes peering & darting in the gloom
  const midTile = getOrBakeVistaTile('flesh_mid', 280, 350, (vctx) => {
    vctx.fillStyle = 'rgba(38, 6, 16, 0.62)';
    vctx.beginPath();
    vctx.moveTo(24, 0);
    vctx.quadraticCurveTo(44, 175, 22, 350);
    vctx.lineTo(54, 350);
    vctx.quadraticCurveTo(38, 175, 56, 0);
    vctx.closePath();
    vctx.fill();

    vctx.beginPath();
    vctx.moveTo(192, 0);
    vctx.quadraticCurveTo(178, 175, 196, 350);
    vctx.lineTo(220, 350);
    vctx.quadraticCurveTo(206, 175, 218, 0);
    vctx.closePath();
    vctx.fill();
  });

  iterateParallaxBands(cameraX, cameraY, 0.3, 0.25, 280, 350, 113, (x, y) => {
    if (midTile) ctx.drawImage(midTile, x, y);

    // Draw 2 uncanny watching background eyes per cell that dart & blink asynchronously
    const eyeSpecs = [
      { ox: 120, oy: 118, rx: 12, ry: 7.5, phase: 0.7 },
      { ox: 248, oy: 245, rx: 9.5, ry: 6, phase: 2.9 },
    ];
    for (const es of eyeSpecs) {
      const ex = x + es.ox;
      const ey = y + es.oy;
      const blinkWave = (time * 0.22 + es.phase + (x + y) * 0.001) % 1;
      const blink = blinkWave > 0.9 ? Math.sin(((blinkWave - 0.9) / 0.1) * Math.PI) : 0;
      const openY = Math.max(0.06, 1 - blink * 0.94);

      ctx.save();
      ctx.translate(ex, ey);
      ctx.scale(1, openY);
      ctx.fillStyle = 'rgba(254, 240, 199, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 0, es.rx, es.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      const lookAngle =
        Math.floor(time * 0.85 + es.phase) % 3 === 0
          ? Math.sin(time * 3.1 + es.phase) * 0.8
          : Math.sin(time * 0.9 + es.phase) * 2.3;
      const px = Math.cos(lookAngle) * es.rx * 0.38;
      const py = Math.sin(lookAngle) * es.ry * 0.32;
      ctx.fillStyle = 'rgba(153, 27, 27, 0.45)';
      ctx.beginPath();
      ctx.arc(px, py, es.ry * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(10, 5, 8, 0.72)';
      ctx.beginPath();
      ctx.arc(px, py, es.ry * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });
}

function drawAlienStationVista(
  ctx: CanvasRenderingContext2D,
  cameraX: number,
  cameraY: number,
  time: number
): void {
  // Far: sterile clinical lab grid bulkheads, vertical elevator shafts & lit cyan observation windows
  const farTile = getOrBakeVistaTile('alien_far', 340, 400, (vctx) => {
    vctx.fillStyle = 'rgba(14, 38, 52, 0.36)';
    vctx.fillRect(24, 35, 118, 330);
    vctx.fillRect(190, 60, 122, 305);

    // Sterile horizontal bulkhead seams
    vctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    vctx.lineWidth = 1.4;
    for (let y = 50; y < 380; y += 55) {
      vctx.beginPath();
      vctx.moveTo(0, y);
      vctx.lineTo(340, y);
      vctx.stroke();
    }

    // Lit observation windows in far sector
    vctx.fillStyle = 'rgba(34, 211, 238, 0.13)';
    vctx.fillRect(46, 95, 74, 34);
    vctx.fillRect(212, 195, 78, 34);

    // Faint shadowy lizard-person silhouette standing in far window
    vctx.fillStyle = 'rgba(8, 22, 31, 0.55)';
    vctx.fillRect(76, 108, 10, 21);
    vctx.beginPath();
    vctx.arc(81, 105, 4.5, 0, Math.PI * 2);
    vctx.fill();
  });
  iterateParallaxBands(cameraX, cameraY, 0.14, 0.12, 340, 400, 167, (x, y) => {
    if (farTile) ctx.drawImage(farTile, x, y);

    // Subtle pulsing clinical cryo-beacon light
    const pulse = 0.12 + 0.08 * Math.sin(time * 2.5 + x * 0.03);
    ctx.fillStyle = `rgba(56, 189, 248, ${pulse.toFixed(3)})`;
    ctx.fillRect(x + 158, y + 145, 4, 4);
  });

  // Mid: sleek metallic support trusses & bundled vertical/horizontal conduit pipes
  const midTile = getOrBakeVistaTile('alien_mid', 280, 350, (vctx) => {
    vctx.fillStyle = 'rgba(15, 29, 41, 0.58)';
    vctx.fillRect(34, 0, 16, 350);
    vctx.fillRect(196, 0, 14, 350);
    vctx.fillRect(0, 128, 280, 10);
    vctx.fillRect(0, 258, 280, 8);

    // Bundled vertical conduit pipes
    vctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    vctx.fillRect(58, 0, 4, 350);
    vctx.fillRect(66, 0, 4, 350);
    vctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
    vctx.fillRect(216, 0, 5, 350);
  });
  iterateParallaxBands(cameraX, cameraY, 0.3, 0.25, 280, 350, 109, (x, y) => {
    if (midTile) ctx.drawImage(midTile, x, y);

    // Animated telemetry status pip on mid-truss
    const scan = ((time * 42 + x) % 180) + 70;
    ctx.fillStyle = 'rgba(34, 211, 238, 0.26)';
    ctx.fillRect(x + 59, y + scan, 2, 10);
  });
}

