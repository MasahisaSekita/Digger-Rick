import {
  CANVAS_WIDTH,
  GRID_COLS,
  HANGOVER_DURATION,
  LOOT_ROOM_BUFF_INFO,
  type LootRoomBuffType,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  STRATA_CONFIG,
  TILE_SIZE,
  getStratumForDepth,
} from './constants';
import type { RenderState, StratumId } from './types';
import { getViewHeight } from './render/canvasUtils';
import {
  drawBestDepthBanner,
  drawBoreBlasts,
  drawFlareEffects,
  drawMobPursuitLine,
  drawRicochetBullets,
  drawShockArcs,
  drawSpotlightAndGangsters,
  drawTntBlasts,
} from './render/combatFx';
import { drawDepthGaugeFixture } from './render/depthGauge';
import { drawAimTarget, getNeighborMask } from './render/earthTerrain';
import {
  drawBileSpiders,
  drawCreatureGibs,
  drawCritters,
  drawDigworms,
  drawDiscardedTools,
  drawFallingPickups,
  drawGasClouds,
  drawGoldVisionBeacons,
  drawLanternAndDarkness,
  drawLizardProjectiles,
  drawSteamPipeJets,
  drawSurfaceFires,
  drawTarBlindOverlay,
} from './render/hazardsFx';
import {
  drawHangoverOverlay,
  drawNauseaOverlay,
  drawSuperTripOverlay,
  drawTipsyLightingOverlay,
} from './render/overlays';
import { drawDeathOverlayEffects, drawPlayer } from './render/player';
import { drawGraveyardSurface, drawWorldBoundaryWalls } from './render/surface';
import {
  TERRAIN_CHUNK_COLS,
  TERRAIN_CHUNK_PAD,
  TERRAIN_CHUNK_ROWS,
  advanceTerrainChunkFrame,
  getOrBakeTerrainChunk,
  isStaticTerrainTile,
} from './render/terrainCache';
import { drawTile } from './render/tiles';
import { drawLayerVista } from './render/vistas';

let cachedNauseaBuffer: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;

function getNauseaWorldBuffer(viewHeight: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  if (!cachedNauseaBuffer) {
    const canvas = document.createElement('canvas');
    canvas.width = CANVAS_WIDTH;
    canvas.height = viewHeight;
    const bufferCtx = canvas.getContext('2d', { alpha: false });
    if (!bufferCtx) return null;
    cachedNauseaBuffer = { canvas, ctx: bufferCtx };
  } else if (cachedNauseaBuffer.canvas.height !== viewHeight) {
    cachedNauseaBuffer.canvas.height = viewHeight;
  }
  return cachedNauseaBuffer;
}

const BG_GRAD_CACHE = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasGradient>>();
const PUKE_VIG_CACHE = new WeakMap<CanvasRenderingContext2D, Map<number, CanvasGradient>>();

function getCachedPukeVignette(ctx: CanvasRenderingContext2D, viewHeight: number): CanvasGradient {
  let map = PUKE_VIG_CACHE.get(ctx);
  if (!map) {
    map = new Map();
    PUKE_VIG_CACHE.set(ctx, map);
  }
  let vig = map.get(viewHeight);
  if (!vig) {
    const cx = CANVAS_WIDTH / 2;
    const cy = viewHeight / 2;
    vig = ctx.createRadialGradient(cx, cy, CANVAS_WIDTH * 0.22, cx, cy, viewHeight * 0.68);
    vig.addColorStop(0, 'rgba(101, 163, 13, 0)');
    vig.addColorStop(1, 'rgba(101, 163, 13, 0.26)');
    map.set(viewHeight, vig);
  }
  return vig;
}

function getCachedBgGradient(
  ctx: CanvasRenderingContext2D,
  topColor: string,
  bottomColor: string,
  viewHeight: number
): CanvasGradient {
  let map = BG_GRAD_CACHE.get(ctx);
  if (!map) {
    map = new Map();
    BG_GRAD_CACHE.set(ctx, map);
  }
  const key = `${topColor}|${bottomColor}|${viewHeight}`;
  let grad = map.get(key);
  if (!grad) {
    grad = ctx.createLinearGradient(0, 0, 0, viewHeight);
    grad.addColorStop(0, topColor);
    grad.addColorStop(1, bottomColor);
    map.set(key, grad);
  }
  return grad;
}

export function renderGame(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const stratumId = getStratumForDepth(state.depthMeters, state.zoneSegments);
  const stratum = STRATA_CONFIG[stratumId];

  const goldRushActive = state.goldRushTimer > 0 && state.phase === 'playing';
  let goldRushIntensity = goldRushActive ? 1 : 0;

  if (goldRushActive && state.goldRushTimer <= 3.5) {
    const urgency = 1 - state.goldRushTimer / 3.5; // 0 -> 1 as timer nears 0
    const freq = 9 + urgency * 20;
    const pulse = 0.5 + 0.5 * Math.sin(state.time * freq + urgency * 10);
    // Never fully disappears: smoothly dims down and pulses back up faster as it ends
    const minDim = 0.36 - urgency * 0.12;
    const maxBright = 1 - urgency * 0.12;
    goldRushIntensity = minDim + pulse * (maxBright - minDim);
  }

  const heldByGoldRush =
    state.phase === 'playing' && state.enlightenedActive && state.goldRushTimer > 0;
  const goldHoldIntensity = heldByGoldRush ? Math.min(1, state.goldRushTimer / 1.5) : 0;
  const moonshineIntensity =
    state.phase === 'playing'
      ? Math.max(
          state.moonshineTimer > 0 ? Math.min(1, state.moonshineTimer / 1.5) : 0,
          goldHoldIntensity
        )
      : 0;
  const nauseaIntensity =
    state.phase === 'playing'
      ? Math.max(
          state.nauseaTimer > 0 ? Math.min(1, state.nauseaTimer / 1.5) : 0,
          goldHoldIntensity
        )
      : 0;
  const isSuperTrip =
    state.phase === 'playing' &&
    state.enlightenedActive &&
    ((moonshineIntensity > 0 && nauseaIntensity > 0) || heldByGoldRush);
  const tipsyOnlyIntensity = nauseaIntensity === 0 ? moonshineIntensity : 0;
  const hangoverElapsed = HANGOVER_DURATION - state.hangoverTimer;
  const hangoverIntensity =
    state.phase === 'playing' && state.hangoverTimer > 0 && !state.enlightenedActive
      ? Math.min(1, Math.min(state.hangoverTimer / 1.5, (hangoverElapsed + 0.08) / 0.55))
      : 0;
  const warpActive = moonshineIntensity > 0 || nauseaIntensity > 0 || hangoverIntensity > 0;

  ctx.save();

  // Camera shake
  if (state.shakeAmount > 0.2) {
    const sx = (Math.random() - 0.5) * state.shakeAmount * 2;
    const sy = (Math.random() - 0.5) * state.shakeAmount * 2;
    ctx.translate(sx, sy);
  }

  const viewHeight = state.viewHeight || getViewHeight(ctx);
  const nauseaBuffer = warpActive ? getNauseaWorldBuffer(viewHeight) : null;
  if (warpActive && nauseaBuffer) {
    // Render the entire tile world untransformed into an offscreen buffer so all fillRects
    // and clips stay on the fast axis-aligned path, then warp it in a single GPU drawImage call.
    ctx.fillStyle = getCachedBgGradient(ctx, stratum.bgTop, stratum.bgBottom, viewHeight);
    ctx.fillRect(0, 0, CANVAS_WIDTH, viewHeight);

    nauseaBuffer.ctx.setTransform(1, 0, 0, 1, 0, 0);
    nauseaBuffer.ctx.globalAlpha = 1;
    renderWorldScene(
      nauseaBuffer.ctx,
      state,
      stratumId,
      stratum,
      goldRushIntensity,
      moonshineIntensity,
      nauseaIntensity
    );

    ctx.save();
    const cx = CANVAS_WIDTH / 2;
    const cy = viewHeight / 2;
    const t = state.time;

    let zoom: number;
    let sx: number;
    let sy: number;
    let tilt: number;
    let skewX: number;
    let skewY: number;
    let panX: number;
    let panY: number;

    if (isSuperTrip) {
      // Nausea III (Moonshine + Shrooms): stronger rolling sway & pulse
      const k = Math.max(nauseaIntensity, moonshineIntensity);
      zoom = 1.11 + k * (0.055 * Math.sin(t * 3.1));
      sx = zoom + k * 0.042 * Math.sin(t * 3.9);
      sy = zoom + k * 0.042 * Math.cos(t * 3.3);
      tilt = Math.sin(t * 2.2) * 0.085 * k;
      skewX = Math.cos(t * 1.75) * 0.068 * k;
      skewY = Math.sin(t * 2.55) * 0.058 * k;
      panX = Math.sin(t * 2.8) * 10 * k;
      panY = Math.cos(t * 2.2) * 9 * k;
    } else if (nauseaIntensity > 0) {
      // Nausea II (Shrooms only): clearly stronger than Nausea I (~2x), softer than Nausea III
      const k = nauseaIntensity;
      zoom = 1.052 + k * (0.032 * Math.sin(t * 2.5));
      sx = zoom + k * 0.022 * Math.sin(t * 3.2);
      sy = zoom + k * 0.022 * Math.cos(t * 2.8);
      tilt = Math.sin(t * 1.75) * 0.038 * k;
      skewX = Math.cos(t * 1.4) * 0.028 * k;
      skewY = Math.sin(t * 2.05) * 0.025 * k;
      panX = Math.sin(t * 2.2) * 5.2 * k;
      panY = Math.cos(t * 1.8) * 4.4 * k;
    } else if (tipsyOnlyIntensity > 0) {
      // Nausea I (Moonshine only): gentle tipsy sway
      const k = tipsyOnlyIntensity;
      zoom = 1.026 + k * (0.014 * Math.sin(t * 1.85));
      sx = zoom + k * 0.01 * Math.sin(t * 2.1);
      sy = zoom + k * 0.01 * Math.cos(t * 1.7);
      tilt = Math.sin(t * 1.35) * 0.02 * k;
      skewX = Math.cos(t * 1.05) * 0.012 * k;
      skewY = Math.sin(t * 1.4) * 0.01 * k;
      panX = Math.sin(t * 1.6) * 3 * k;
      panY = Math.cos(t * 1.2) * 2.5 * k;
    } else {
      // Hangover: slower, softer groggy sway (milder than Nausea II)
      const k = hangoverIntensity;
      zoom = 1.02 + k * (0.012 * Math.sin(t * 1.15));
      sx = zoom + k * 0.009 * Math.sin(t * 1.45);
      sy = zoom + k * 0.009 * Math.cos(t * 1.2);
      tilt = Math.sin(t * 0.95) * 0.016 * k;
      skewX = Math.cos(t * 0.85) * 0.01 * k;
      skewY = Math.sin(t * 1.05) * 0.008 * k;
      panX = Math.sin(t * 1.1) * 2.5 * k;
      panY = Math.cos(t * 0.9) * 2.2 * k;
    }

    ctx.translate(cx + panX, cy + panY);
    ctx.rotate(tilt);
    ctx.transform(1, skewY, skewX, 1, 0, 0);
    ctx.scale(sx, sy);
    ctx.translate(-cx, -cy);
    ctx.drawImage(nauseaBuffer.canvas, 0, 0);
    ctx.restore();
  } else {
    renderWorldScene(
      ctx,
      state,
      stratumId,
      stratum,
      goldRushIntensity,
      moonshineIntensity,
      nauseaIntensity
    );
  }

  if (state.tarBlindTimer > 0 && state.phase === 'playing') {
    drawTarBlindOverlay(ctx, state.time, Math.min(1, state.tarBlindTimer / 1.0));
  }

  // 11b. Left Depth Gauge UI Fixture (always crisp above darkness/terrain/tar splatter)
  drawDepthGaugeFixture(ctx, state);

  // 12. Gold Rush shimmer border, Moonshine/Nausea overlays & Suspicion edge danger pulse
  if (isSuperTrip) {
    drawSuperTripOverlay(ctx, state.time, Math.max(nauseaIntensity, moonshineIntensity));
  } else if (nauseaIntensity > 0) {
    drawNauseaOverlay(ctx, state.time, nauseaIntensity);
  } else if (tipsyOnlyIntensity > 0) {
    drawTipsyLightingOverlay(ctx, state.time, tipsyOnlyIntensity);
  }

  if (hangoverIntensity > 0 && !isSuperTrip) {
    drawHangoverOverlay(ctx, state.time, hangoverIntensity * (nauseaIntensity > 0 ? 0.5 : 1));
  }

  if (state.pukeTimer > 0 && state.phase === 'playing') {
    const pukeIntensity = Math.min(1, state.pukeTimer / 0.55);
    ctx.save();
    ctx.globalAlpha = pukeIntensity;
    ctx.fillStyle = 'rgba(132, 204, 22, 0.14)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, viewHeight);
    ctx.fillStyle = getCachedPukeVignette(ctx, viewHeight);
    ctx.fillRect(0, 0, CANVAS_WIDTH, viewHeight);
    ctx.restore();
  }

  if (goldRushIntensity > 0) {
    const shimmer = 0.6 + 0.3 * Math.sin(state.time * 10);
    ctx.strokeStyle = `rgba(250, 204, 21, ${(0.42 * shimmer * goldRushIntensity).toFixed(3)})`;
    ctx.lineWidth = 6 + 4 * goldRushIntensity;
    ctx.strokeRect(5, 5, CANVAS_WIDTH - 10, viewHeight - 10);
  }

  if (state.suspicion > 35 && state.phase === 'playing') {
    const intensity = Math.min(0.45, ((state.suspicion - 35) / 65) * 0.45);
    const pulse = 0.7 + 0.3 * Math.sin(state.time * 12);
    ctx.strokeStyle = `rgba(239, 68, 68, ${intensity * pulse})`;
    ctx.lineWidth = 18;
    ctx.strokeRect(0, 0, CANVAS_WIDTH, viewHeight);
  }

  if (state.touchStick.active && state.phase === 'playing') {
    drawTouchJoystickOverlay(ctx, state.touchStick);
  }

  ctx.restore();
}

function drawTouchJoystickOverlay(
  ctx: CanvasRenderingContext2D,
  stick: RenderState['touchStick']
): void {
  const maxR = 52;
  const dx = stick.currentX - stick.anchorX;
  const dy = stick.currentY - stick.anchorY;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(maxR, dist);
  const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
  const kx = stick.anchorX + Math.cos(angle) * clamped;
  const ky = stick.anchorY + Math.sin(angle) * clamped;
  const active = dist >= 10;

  ctx.save();
  // Outer translucent thumb ring anchored at initial touch point
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.strokeStyle = active ? 'rgba(251, 191, 36, 0.72)' : 'rgba(148, 163, 184, 0.48)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(stick.anchorX, stick.anchorY, maxR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Subtle upward hop threshold arc at top of ring
  ctx.strokeStyle =
    active && dy < -26 && Math.abs(dy) > Math.abs(dx) * 0.72
      ? 'rgba(52, 211, 153, 0.92)'
      : 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(stick.anchorX, stick.anchorY, maxR - 5, -Math.PI * 0.72, -Math.PI * 0.28);
  ctx.stroke();

  // Inner direction line + thumb knob
  if (active) {
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.52)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(stick.anchorX, stick.anchorY);
    ctx.lineTo(kx, ky);
    ctx.stroke();
  }

  ctx.fillStyle = active ? 'rgba(251, 191, 36, 0.86)' : 'rgba(226, 232, 240, 0.7)';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(kx, ky, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function renderWorldScene(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
  stratumId: StratumId,
  stratum: (typeof STRATA_CONFIG)[keyof typeof STRATA_CONFIG],
  goldRushIntensity: number,
  moonshineIntensity: number,
  nauseaIntensity: number
): void {
  const viewHeight = state.viewHeight || getViewHeight(ctx);
  // 1. Background gradient
  ctx.fillStyle = getCachedBgGradient(ctx, stratum.bgTop, stratum.bgBottom, viewHeight);
  ctx.fillRect(0, 0, CANVAS_WIDTH, viewHeight);

  // 1b. Non-interactive scenic parallax vista per underground layer
  drawLayerVista(ctx, state, stratumId);

  // 2. Graveyard night sky & surface mobsters near top
  if (state.cameraY < 260) {
    drawGraveyardSurface(ctx, state);
  }

  // 3. Outer bedrock boundary walls at the far left & right edges of the wider cavern
  drawWorldBoundaryWalls(ctx, state, stratum.wallColor);

  // 4. Visible tile grid (static terrain baked in 4-row offscreen chunks; dynamic tiles drawn live)
  const firstRow = Math.max(0, Math.floor(state.cameraY / TILE_SIZE) - 1);
  const lastRow = Math.min(
    state.rows.length - 1,
    Math.ceil((state.cameraY + viewHeight) / TILE_SIZE) + 1
  );
  const firstCol = Math.max(0, Math.floor(state.cameraX / TILE_SIZE) - 1);
  const lastCol = Math.min(
    GRID_COLS - 1,
    Math.ceil((state.cameraX + CANVAS_WIDTH) / TILE_SIZE) + 1
  );

  advanceTerrainChunkFrame();
  let usedTerrainCache = false;
  if (typeof document !== 'undefined') {
    usedTerrainCache = true;
    const firstChunkRow = Math.floor(firstRow / TERRAIN_CHUNK_ROWS);
    const lastChunkRow = Math.floor(lastRow / TERRAIN_CHUNK_ROWS);
    const firstChunkCol = Math.max(0, Math.floor(firstCol / TERRAIN_CHUNK_COLS));
    const lastChunkCol = Math.min(
      Math.floor((GRID_COLS - 1) / TERRAIN_CHUNK_COLS),
      Math.floor(lastCol / TERRAIN_CHUNK_COLS)
    );
    for (let kr = firstChunkRow; kr <= lastChunkRow && usedTerrainCache; kr++) {
      const chunkTopY = kr * TERRAIN_CHUNK_ROWS * TILE_SIZE - TERRAIN_CHUNK_PAD;
      for (let kc = firstChunkCol; kc <= lastChunkCol; kc++) {
        const chunk = getOrBakeTerrainChunk(state.rows, kr, kc);
        if (!chunk) {
          usedTerrainCache = false;
          break;
        }
        const chunkLeftX = kc * TERRAIN_CHUNK_COLS * TILE_SIZE - TERRAIN_CHUNK_PAD;
        ctx.drawImage(chunk.canvas, chunkLeftX - state.cameraX, chunkTopY - state.cameraY);
      }
    }
  }

  const lookTarget = {
    x: state.player.x + PLAYER_WIDTH / 2 - state.cameraX,
    y: state.player.y + PLAYER_HEIGHT / 2 - state.cameraY,
  };

  for (let r = firstRow; r <= lastRow; r++) {
    const row = state.rows[r];
    if (!row) continue;
    const screenY = r * TILE_SIZE - state.cameraY;

    for (let c = firstCol; c <= lastCol; c++) {
      const tile = row[c];
      if (usedTerrainCache && isStaticTerrainTile(tile)) continue;
      const screenX = c * TILE_SIZE - state.cameraX;
      const neighbors = getNeighborMask(state.rows, r, c);
      drawTile(
        ctx,
        state.rows,
        r,
        c,
        tile,
        screenX,
        screenY,
        state.time,
        neighbors,
        goldRushIntensity,
        lookTarget
      );
    }
  }

  // 4b. Aim target reticle when pointing/holding to dig
  if (state.phase === 'playing' && state.aimTarget) {
    drawAimTarget(
      ctx,
      state.aimTarget,
      state.cameraX,
      state.cameraY,
      state.sharpEdgeTimer > 0,
      state.time
    );
  }

  // 5. Falling gravel rubble hazards (jagged stone chunks)
  for (const rubble of state.fallingRubble) {
    const rx = rubble.x - state.cameraX;
    const ry = rubble.y - state.cameraY;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.fillStyle = '#9ca3af';
    ctx.beginPath();
    ctx.moveTo(-11, -4);
    ctx.lineTo(-3, -12);
    ctx.lineTo(10, -7);
    ctx.lineTo(12, 5);
    ctx.lineTo(2, 11);
    ctx.lineTo(-10, 7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // 5b. Freed pickups tumbling/falling to the bottom of blast craters
  drawFallingPickups(ctx, state, goldRushIntensity);

  // 5b2. Scuttling & squished biome wildlife critters
  drawCritters(ctx, state);

  // 5c. In-world Personal Best Depth banner line
  drawBestDepthBanner(ctx, state);

  // 6. Player (Digger Rick) + Death-specific character animation + Discarded tools
  drawPlayer(
    ctx,
    state.player,
    state.cameraX,
    state.cameraY,
    state.sharpEdgeTimer > 0,
    goldRushIntensity,
    moonshineIntensity,
    state.moonshineGrace,
    state.graceInvulnTimer,
    nauseaIntensity,
    state.storedFlares,
    state.enlightenedChain,
    state.hangoverTimer > 0 && !state.enlightenedActive ? state.hangoverTimer : 0,
    state.pukeTimer,
    state.shockTimer,
    state.time,
    state.phase === 'dying' ? state.deathSequence : null
  );
  drawDiscardedTools(ctx, state);

  // 6b. Directional steam pipe jets & Minecraft-style burning tar fire surfaces
  drawSteamPipeJets(ctx, state, firstRow, lastRow, firstCol, lastCol);
  drawSurfaceFires(ctx, state, firstRow, lastRow, firstCol, lastCol);

  // 7. Particles
  for (const p of state.particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - state.cameraX - p.size / 2, p.y - state.cameraY - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  // 8. Death shockwaves / muzzle flashes / crush debris overlays
  if (state.phase === 'dying' && state.deathSequence) {
    drawDeathOverlayEffects(ctx, state.deathSequence, state.player, state.cameraX, state.cameraY);
  }

  // 9. Darkness vignette + Rick's warm lantern glow (darkens & squeezes as danger closes in)
  const surfaceAmbient =
    !state.mobAlerted && state.cameraY < 140
      ? stratum.ambientDarkness * 0.4
      : stratum.ambientDarkness;
  const suspicionPressure = state.mobAlerted ? state.suspicion / 100 : 0;
  const caveInDistTiles = state.mobAlerted ? (state.player.y - state.collapseY) / TILE_SIZE : 10;
  const caveInPressure =
    state.mobAlerted && caveInDistTiles < 3.5 ? Math.max(0, (3.5 - caveInDistTiles) / 3.5) * 0.35 : 0;
  const closingPressure = Math.min(1, Math.max(suspicionPressure, suspicionPressure * 0.8 + caveInPressure));

  drawLanternAndDarkness(
    ctx,
    state.player,
    state.cameraX,
    state.cameraY,
    surfaceAmbient,
    state.flareBlindTimer > 0,
    closingPressure,
    goldRushIntensity
  );

  // 9b. Gold Vision x-ray glints shining through the dark on pickups during Gold Rush
  if (goldRushIntensity > 0) {
    drawGoldVisionBeacons(
      ctx,
      state.rows,
      state.fallingPickups,
      firstRow,
      lastRow,
      firstCol,
      lastCol,
      state.cameraX,
      state.cameraY,
      state.time,
      goldRushIntensity
    );
  }

  // 9c. High-visibility Digworms, wall-crawling Bile Spiders, toxic gas clouds & scattered gibs
  drawDigworms(ctx, state);
  drawBileSpiders(ctx, state);
  drawGasClouds(ctx, state);
  drawCreatureGibs(ctx, state);

  // 10. Gangster spotlight cone & rappelling hit-squad pursuit line (only once alerted!)
  if (
    state.mobAlerted &&
    (state.phase === 'playing' || state.phase === 'paused' || state.phase === 'dying')
  ) {
    drawMobPursuitLine(ctx, state);
    drawSpotlightAndGangsters(ctx, state);
  }

  // 10b. Flying flare projectiles, blinding flashbang burst, bore/TNT blasts, shock arcs & golden ricochets
  drawFlareEffects(ctx, state);
  drawBoreBlasts(ctx, state);
  drawTntBlasts(ctx, state);
  drawShockArcs(ctx, state);
  drawRicochetBullets(ctx, state);
  drawLizardProjectiles(ctx, state);
  drawCheckpointRoomSignage(ctx, state, firstRow, lastRow, firstCol, lastCol);

  // 11. Floating combat/score popups & escape prompt
  ctx.textAlign = 'center';
  ctx.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
  for (const ft of state.floatingTexts) {
    const fx = ft.x - state.cameraX;
    const fy = ft.y - state.cameraY;
    if (fx < -120 || fx > CANVAS_WIDTH + 120 || fy < -40 || fy > viewHeight + 40) continue;
    const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#000000';
    ctx.fillText(ft.text, fx + 1, fy + 1);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, fx, fy);
  }
  ctx.globalAlpha = 1;

  if (state.nearEscapeHatch && state.phase === 'playing') {
    const pulse = 0.78 + Math.sin(state.time * 7) * 0.22;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = 'rgba(16, 185, 129, 0.92)';
    const px = state.player.x + PLAYER_WIDTH / 2 - state.cameraX;
    const py = state.player.y - state.cameraY - 22;
    ctx.beginPath();
    ctx.roundRect(px - 118, py - 18, 236, 26, 6);
    ctx.fill();
    ctx.fillStyle = '#06281e';
    ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PRESS [E] TO ESCAPE (1.25x SCORE!)', px, py - 1);
    ctx.restore();
  }

  if (state.lifeBreakFx) {
    drawLifeBreakOverlay(ctx, state, viewHeight);
  }
}

function drawHeartHalf(
  ctx: CanvasRenderingContext2D,
  side: -1 | 1,
  scale: number
): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.beginPath();
  if (side < 0) {
    ctx.moveTo(0, 12);
    ctx.bezierCurveTo(-15, 3, -17, -11, -7.5, -13);
    ctx.bezierCurveTo(-2.5, -14, -0.4, -10.5, 0, -7.5);
    ctx.lineTo(-1.8, -1.5);
    ctx.lineTo(1.6, 4.5);
    ctx.lineTo(0, 12);
  } else {
    ctx.moveTo(0, 12);
    ctx.lineTo(1.6, 4.5);
    ctx.lineTo(-1.8, -1.5);
    ctx.lineTo(0, -7.5);
    ctx.bezierCurveTo(0.4, -10.5, 2.5, -14, 7.5, -13);
    ctx.bezierCurveTo(17, -11, 15, 3, 0, 12);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawLifeBreakOverlay(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
  viewHeight: number
): void {
  const fx = state.lifeBreakFx;
  if (!fx) return;
  const p = Math.min(1, Math.max(0, fx.timer / Math.max(0.01, fx.duration)));

  ctx.save();
  // Brief hit-stop vignette + crimson shock flash
  const veilAlpha = (1 - p * 0.65) * 0.42;
  ctx.fillStyle = `rgba(18, 6, 10, ${veilAlpha.toFixed(3)})`;
  ctx.fillRect(0, 0, CANVAS_WIDTH, viewHeight);

  const hx = Math.max(76, Math.min(CANVAS_WIDTH - 76, fx.originX - state.cameraX));
  const hy = Math.max(78, Math.min(viewHeight - 54, fx.originY - state.cameraY - 28));

  const flashAlpha = Math.max(0, 0.36 * (1 - p * 1.4));
  if (flashAlpha > 0.01) {
    const grad = ctx.createRadialGradient(hx, hy, 6, hx, hy, 110);
    grad.addColorStop(0, `rgba(244, 63, 94, ${flashAlpha.toFixed(3)})`);
    grad.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(hx, hy, 110, 0, Math.PI * 2);
    ctx.fill();
  }

  const splitStart = 0.34;
  if (p < splitStart) {
    const crackP = p / splitStart;
    const shakeX = Math.sin(p * 95) * (2.6 + crackP * 1.5);
    const scale = 1.45 + Math.sin(crackP * Math.PI) * 0.22;

    ctx.save();
    ctx.translate(hx + shakeX, hy);
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#fecdd3';
    ctx.lineWidth = 1.4;
    drawHeartHalf(ctx, -1, scale);
    drawHeartHalf(ctx, 1, scale);

    // Jagged lightning crack racing down the center seam
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -10.5 * scale);
    ctx.lineTo(-2.4 * scale, -2.5 * scale);
    if (crackP > 0.35) {
      ctx.lineTo(2.4 * scale, 5.5 * scale);
    }
    if (crackP > 0.7) {
      ctx.lineTo(0, 14 * scale);
    }
    ctx.stroke();
    ctx.restore();
  } else {
    const split = (p - splitStart) / (1 - splitStart);
    const alpha = Math.max(0, 1 - split * 0.85);
    const driftX = split * 20;
    const driftY = split * split * 16;
    const scale = 1.45 * (1 - split * 0.14);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#fecdd3';
    ctx.lineWidth = 1.4;

    ctx.save();
    ctx.translate(hx - driftX, hy + driftY);
    ctx.rotate(-split * 0.48);
    drawHeartHalf(ctx, -1, scale);
    ctx.restore();

    ctx.save();
    ctx.translate(hx + driftX, hy + driftY);
    ctx.rotate(split * 0.48);
    drawHeartHalf(ctx, 1, scale);
    ctx.restore();

    // Shattered crimson/white shards flying outward
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.35;
      const dist = 10 + split * (32 + (i % 3) * 10);
      const sx = hx + Math.cos(a) * dist;
      const sy = hy + Math.sin(a) * dist + split * 8;
      ctx.fillStyle = i % 2 === 0 ? '#fda4af' : '#fef08a';
      ctx.fillRect(sx - 2, sy - 2, 4, 4);
    }
    ctx.restore();
  }

  // Crisp callout banner above the breaking heart
  const textAlpha = Math.min(1, (1 - p) * 2.4);
  ctx.globalAlpha = textAlpha;
  ctx.textAlign = 'center';
  ctx.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#000000';
  ctx.fillText('1-UP SAVED YOU!', hx + 1, hy - 34);
  ctx.fillStyle = '#fde047';
  ctx.fillText('1-UP SAVED YOU!', hx, hy - 35);

  const subText =
    fx.remainingLives === 0
      ? 'LAST CHANCE — NO SPARE LIVES LEFT'
      : `${fx.remainingLives} SPARE LIFE REMAINING`;
  ctx.font = 'bold 10.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#000000';
  ctx.fillText(subText, hx + 1, hy - 20);
  ctx.fillStyle = fx.remainingLives === 0 ? '#fca5a5' : '#6ee7b7';
  ctx.fillText(subText, hx, hy - 21);
  ctx.restore();
}

function drawCheckpointRoomSignage(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
  firstRow: number,
  lastRow: number,
  firstCol: number,
  lastCol: number
): void {
  const rStart = Math.max(0, firstRow);
  const rEnd = Math.min(state.rows.length - 1, lastRow);
  const cStart = Math.max(0, firstCol - 1);
  const cEnd = Math.min(GRID_COLS - 1, lastCol + 1);

  for (let r = rStart; r <= rEnd; r++) {
    const row = state.rows[r];
    if (!row) continue;
    for (let c = cStart; c <= cEnd; c++) {
      const tile = row[c];
      if (!tile || tile.checkpointRoom === undefined) continue;

      const cx = c * TILE_SIZE + TILE_SIZE / 2 - state.cameraX;
      const topY = r * TILE_SIZE - state.cameraY;

      if (tile.type === 'escape_hatch') {
        const sealed = Boolean(tile.triggered);
        const boxW = sealed ? 82 : 94;
        const boxH = 29;
        const bx = cx - boxW / 2;
        const by = topY - boxH - 6;

        ctx.save();
        ctx.fillStyle = sealed ? 'rgba(15, 23, 42, 0.92)' : 'rgba(6, 78, 59, 0.9)';
        ctx.strokeStyle = sealed ? 'rgba(248, 113, 113, 0.65)' : 'rgba(52, 211, 153, 0.78)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.roundRect(bx, by, boxW, boxH, 6);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = sealed ? '#fca5a5' : '#ecfdf5';
        ctx.font = 'bold 10px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(sealed ? 'EXIT SEALED' : 'ESCAPE', cx, by + 12);
        ctx.fillStyle = sealed ? '#94a3b8' : 'rgba(253, 224, 71, 0.72)';
        ctx.font = '600 8.5px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(sealed ? 'Item claimed' : '1.25x score', cx, by + 23);
        ctx.restore();
        continue;
      }

      if (tile.type in LOOT_ROOM_BUFF_INFO) {
        const info = LOOT_ROOM_BUFF_INFO[tile.type as LootRoomBuffType];
        const boxW = 184;
        const boxH = 30;
        const bx = cx - boxW / 2;
        const by = topY - boxH - 10;

        ctx.save();
        ctx.fillStyle = 'rgba(11, 15, 24, 0.94)';
        ctx.strokeStyle = info.accent;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(bx, by, boxW, boxH, 7);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = info.accent;
        ctx.font = 'bold 10.5px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(info.title, cx, by + 12.5);

        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 9.5px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(info.summary, cx, by + 24);
        ctx.restore();
      }
    }
  }
}
