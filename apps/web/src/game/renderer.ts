import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  GRID_COLS,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  STRATA_CONFIG,
  SUB_FULL_MASK,
  SUB_RES,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
  WALL_WIDTH,
  getStratumForDepth,
} from './constants';
import { castSpotlightRayY, findTopDugOpeningSpan, isSubCellSolid } from './generator';
import type { AimTarget, DeathSequence, MobBark, PlayerState, RenderState, Tile } from './types';

interface NeighborMask {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
  topType?: Tile['type'];
  leftType?: Tile['type'];
  rightType?: Tile['type'];
  bottomType?: Tile['type'];
}

function isMergeableEarth(type: Tile['type']): boolean {
  return (
    type === 'dirt' ||
    type === 'clay' ||
    type === 'rock' ||
    type === 'boulder' ||
    type === 'root' ||
    type === 'coffin' ||
    type === 'gravel' ||
    type === 'dynamite' ||
    type === 'pipe' ||
    type === 'steam_pipe'
  );
}

function isOpenCavernTile(type: Tile['type'] | undefined): boolean {
  return type === 'empty' || type === 'escape_hatch' || type === 'crypt_brick';
}

function isBuriedInStratum(rows: Tile[][], r: number, c: number): boolean {
  let openNeighbors = 0;
  if (isOpenCavernTile(rows[r - 1]?.[c]?.type)) openNeighbors++;
  if (isOpenCavernTile(rows[r + 1]?.[c]?.type)) openNeighbors++;
  if (c > 0 && isOpenCavernTile(rows[r]?.[c - 1]?.type)) openNeighbors++;
  if (c < GRID_COLS - 1 && isOpenCavernTile(rows[r]?.[c + 1]?.type)) openNeighbors++;
  return openNeighbors < 3;
}

function isBuriedCollectible(rows: Tile[][], r: number, c: number, tile: Tile | undefined): boolean {
  if (!tile) return false;
  if (
    tile.type !== 'loot' &&
    tile.type !== 'sharp_edge' &&
    tile.type !== 'lantern_flare' &&
    tile.type !== 'bore_bomb'
  ) {
    return false;
  }
  return isBuriedInStratum(rows, r, c);
}

function hasEdgeFillForCell(
  rows: Tile[][],
  r: number,
  c: number,
  edgeMask: number
): boolean {
  const tile = rows[r]?.[c];
  if (!tile) return false;
  if (isBuriedCollectible(rows, r, c, tile)) return true;
  if (!isMergeableEarth(tile.type)) return false;
  const mask = tile.subMask ?? SUB_FULL_MASK;
  return (mask & edgeMask) !== 0;
}

function isVisualSubSolid(rows: Tile[][], subRow: number, subCol: number): boolean {
  if (isSubCellSolid(rows, subRow, subCol)) return true;
  if (subRow < 0 || subCol < 0 || subCol >= GRID_COLS * SUB_RES) return false;
  const macroRow = Math.floor(subRow / SUB_RES);
  const macroCol = Math.floor(subCol / SUB_RES);
  return isBuriedCollectible(rows, macroRow, macroCol, rows[macroRow]?.[macroCol]);
}

function isPartiallyCarvedTile(tile: Tile | undefined): boolean {
  return Boolean(tile && tile.subMask !== undefined && tile.subMask < SUB_FULL_MASK);
}

function hasPartialNeighbor(rows: Tile[][], r: number, c: number): boolean {
  return (
    isPartiallyCarvedTile(rows[r - 1]?.[c]) ||
    isPartiallyCarvedTile(rows[r + 1]?.[c]) ||
    (c > 0 && isPartiallyCarvedTile(rows[r]?.[c - 1])) ||
    (c < GRID_COLS - 1 && isPartiallyCarvedTile(rows[r]?.[c + 1]))
  );
}

function getNeighborMask(rows: Tile[][], r: number, c: number): NeighborMask {
  const topTile = rows[r - 1]?.[c];
  const botTile = rows[r + 1]?.[c];
  const leftTile = c > 0 ? rows[r]?.[c - 1] : undefined;
  const rightTile = c < GRID_COLS - 1 ? rows[r]?.[c + 1] : undefined;

  return {
    top: hasEdgeFillForCell(rows, r - 1, c, 0xf000),
    bottom: hasEdgeFillForCell(rows, r + 1, c, 0x000f),
    left: c === 0 ? true : hasEdgeFillForCell(rows, r, c - 1, 0x8888),
    right: c === GRID_COLS - 1 ? true : hasEdgeFillForCell(rows, r, c + 1, 0x1111),
    topType: topTile?.type,
    bottomType: botTile?.type,
    leftType: leftTile?.type,
    rightType: rightTile?.type,
  };
}

export function renderGame(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const stratumId = getStratumForDepth(state.depthMeters);
  const stratum = STRATA_CONFIG[stratumId];

  ctx.save();

  // Camera shake
  if (state.shakeAmount > 0.2) {
    const sx = (Math.random() - 0.5) * state.shakeAmount * 2;
    const sy = (Math.random() - 0.5) * state.shakeAmount * 2;
    ctx.translate(sx, sy);
  }

  // 1. Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
  bgGrad.addColorStop(0, stratum.bgTop);
  bgGrad.addColorStop(1, stratum.bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // 2. Graveyard night sky & surface mobsters near top
  if (state.cameraY < 260) {
    drawGraveyardSurface(ctx, state);
  }

  // 3. Side earth walls & depth ruler ticks
  drawSideWalls(ctx, state.cameraY, stratum.wallColor);

  // 4. Visible tile grid (with top-neighbor awareness for organic silhouettes)
  const firstRow = Math.max(0, Math.floor(state.cameraY / TILE_SIZE) - 1);
  const lastRow = Math.min(
    state.rows.length - 1,
    Math.ceil((state.cameraY + CANVAS_HEIGHT) / TILE_SIZE) + 1
  );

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

  for (let r = firstRow; r <= lastRow; r++) {
    const row = state.rows[r];
    if (!row) continue;
    const screenY = r * TILE_SIZE - state.cameraY;

    for (let c = 0; c < GRID_COLS; c++) {
      const tile = row[c];
      const screenX = WALL_WIDTH + c * TILE_SIZE;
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
        goldRushIntensity
      );
    }
  }

  // 4b. Aim target reticle when pointing/holding to dig
  if (state.phase === 'playing' && state.aimTarget) {
    drawAimTarget(ctx, state.aimTarget, state.cameraY, state.sharpEdgeTimer > 0, state.time);
  }

  // 5. Falling gravel rubble hazards (jagged stone chunks)
  for (const rubble of state.fallingRubble) {
    const rx = WALL_WIDTH + rubble.x;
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

  // 6. Player (Digger Rick) + Death-specific character animation + Discarded tools
  drawPlayer(
    ctx,
    state.player,
    state.cameraY,
    state.sharpEdgeTimer > 0,
    goldRushIntensity,
    state.time,
    state.phase === 'dying' ? state.deathSequence : null
  );
  drawDiscardedTools(ctx, state);

  // 7. Particles
  for (const p of state.particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.fillRect(WALL_WIDTH + p.x - p.size / 2, p.y - state.cameraY - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  // 8. Death shockwaves / muzzle flashes / crush debris overlays
  if (state.phase === 'dying' && state.deathSequence) {
    drawDeathOverlayEffects(ctx, state.deathSequence, state.player, state.cameraY);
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
      state.cameraY,
      state.time,
      goldRushIntensity
    );
  }

  // 10. Gangster spotlight cone & descending cave-in ceiling (only once alerted!)
  if (
    state.mobAlerted &&
    (state.phase === 'playing' || state.phase === 'paused' || state.phase === 'dying')
  ) {
    drawCollapseCeiling(ctx, state.collapseY - state.cameraY, state.time);
    drawSpotlightAndGangsters(ctx, state);
  }

  // 10b. Flying flare projectiles, blinding flashbang burst, bore/TNT blasts & golden ricochets
  drawFlareEffects(ctx, state);
  drawBoreBlasts(ctx, state);
  drawTntBlasts(ctx, state);
  drawRicochetBullets(ctx, state);

  // 11. Floating combat/score popups & escape prompt
  ctx.textAlign = 'center';
  for (const ft of state.floatingTexts) {
    const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
    ctx.globalAlpha = alpha;
    ctx.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#000000';
    ctx.fillText(ft.text, WALL_WIDTH + ft.x + 1, ft.y - state.cameraY + 1);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, WALL_WIDTH + ft.x, ft.y - state.cameraY);
  }
  ctx.globalAlpha = 1;

  if (state.nearEscapeHatch && state.phase === 'playing') {
    const pulse = 0.78 + Math.sin(state.time * 7) * 0.22;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = 'rgba(16, 185, 129, 0.92)';
    const px = WALL_WIDTH + state.player.x + PLAYER_WIDTH / 2;
    const py = state.player.y - state.cameraY - 22;
    ctx.beginPath();
    ctx.roundRect(px - 86, py - 18, 172, 26, 6);
    ctx.fill();
    ctx.fillStyle = '#06281e';
    ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PRESS [E] TO ESCAPE!', px, py - 1);
    ctx.restore();
  }

  // 12. Gold Rush shimmer border & Suspicion edge danger pulse
  if (goldRushIntensity > 0) {
    const shimmer = 0.6 + 0.3 * Math.sin(state.time * 10);
    ctx.strokeStyle = `rgba(250, 204, 21, ${(0.42 * shimmer * goldRushIntensity).toFixed(3)})`;
    ctx.lineWidth = 6 + 4 * goldRushIntensity;
    ctx.strokeRect(5, 5, CANVAS_WIDTH - 10, CANVAS_HEIGHT - 10);
  }

  if (state.suspicion > 35 && state.phase === 'playing') {
    const intensity = Math.min(0.45, ((state.suspicion - 35) / 65) * 0.45);
    const pulse = 0.7 + 0.3 * Math.sin(state.time * 12);
    ctx.strokeStyle = `rgba(239, 68, 68, ${intensity * pulse})`;
    ctx.lineWidth = 18;
    ctx.strokeRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  ctx.restore();
}

function drawGraveyardSurface(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const { cameraY, time } = state;
  const surfaceY = SURFACE_GROUND_ROW * TILE_SIZE - cameraY;
  if (surfaceY <= 0) return;

  const skyGrad = ctx.createLinearGradient(0, 0, 0, surfaceY);
  skyGrad.addColorStop(0, '#070b14');
  skyGrad.addColorStop(1, '#141d2e');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, surfaceY);

  // Full moon
  const moonY = 52 - cameraY * 0.4;
  ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.beginPath();
  ctx.arc(CANVAS_WIDTH - 95, moonY, 24, 0, Math.PI * 2);
  ctx.fill();

  // Tombstone silhouettes on the surface
  ctx.fillStyle = '#0f172a';
  const stones = [36, 98, 434, 496];
  for (const sx of stones) {
    ctx.beginPath();
    ctx.roundRect(sx, surfaceY - 38, 28, 38, [12, 12, 0, 0]);
    ctx.fill();
  }

  // Mossy cemetery grass strip along the surface
  ctx.fillStyle = '#1d3522';
  ctx.fillRect(0, surfaceY - 4, CANVAS_WIDTH, 5);

  // Casual flashlight beam from left mobster onto Rick's grave spot before alert
  if (!state.mobAlerted) {
    const beamGrad = ctx.createLinearGradient(154, surfaceY - 34, CANVAS_WIDTH / 2, surfaceY + 8);
    beamGrad.addColorStop(0, 'rgba(250, 204, 21, 0.34)');
    beamGrad.addColorStop(1, 'rgba(250, 204, 21, 0.04)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(154, surfaceY - 34);
    ctx.lineTo(CANVAS_WIDTH / 2 + 44, surfaceY + 2);
    ctx.lineTo(CANVAS_WIDTH / 2 - 36, surfaceY + 4);
    ctx.closePath();
    ctx.fill();
  }

  // Two Mobsters standing on the graveyard surface watching Rick
  drawSurfaceMobster(ctx, 136, surfaceY, 1, 'flashlight', time, state.mobAlerted);
  drawSurfaceMobster(ctx, 412, surfaceY, -1, 'tommy', time, state.mobAlerted);

  // Subtle noir bark while watching on surface before alert
  if (state.phase === 'playing' && !state.mobAlerted) {
    const bark =
      state.depthMeters < 3 ? '"Keep diggin\', old-timer..."' : '"Hey... he\'s goin\' too deep!"';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.roundRect(58, surfaceY - 82, 170, 22, 6);
    ctx.fill();
    ctx.fillStyle = state.depthMeters < 3 ? '#fbbf24' : '#f87171';
    ctx.font = 'bold 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(bark, 143, surfaceY - 67);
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

function drawSurfaceMobster(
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

function drawSideWalls(ctx: CanvasRenderingContext2D, cameraY: number, wallColor: string): void {
  const wallTopY = Math.max(0, SURFACE_GROUND_ROW * TILE_SIZE - cameraY);
  if (wallTopY < CANVAS_HEIGHT) {
    ctx.fillStyle = wallColor;
    ctx.fillRect(0, wallTopY, WALL_WIDTH, CANVAS_HEIGHT - wallTopY);
    ctx.fillRect(CANVAS_WIDTH - WALL_WIDTH, wallTopY, WALL_WIDTH, CANVAS_HEIGHT - wallTopY);
  }

  const zeroOffset = SURFACE_GROUND_ROW - 1;
  const firstMeter = Math.max(10, Math.floor((cameraY / TILE_SIZE - zeroOffset) / 10) * 10);
  const lastMeter = Math.ceil(((cameraY + CANVAS_HEIGHT) / TILE_SIZE - zeroOffset) / 10) * 10;

  ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'right';

  for (let m = firstMeter; m <= lastMeter; m += 10) {
    const y = (m + zeroOffset) * TILE_SIZE - cameraY;
    if (y < wallTopY) continue;
    ctx.fillStyle = '#334155';
    ctx.fillRect(WALL_WIDTH - 10, y, 10, 2);
    ctx.fillRect(CANVAS_WIDTH - WALL_WIDTH, y, 10, 2);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`${m}m`, WALL_WIDTH - 13, y + 4);
  }
}

function stratumEarthKind(r: number, rows: Tile[][], c: number): 'dirt' | 'clay' | 'rock' {
  const neighbors = [
    rows[r - 1]?.[c]?.type,
    rows[r + 1]?.[c]?.type,
    rows[r]?.[c - 1]?.type,
    rows[r]?.[c + 1]?.type,
  ];
  if (neighbors.includes('dirt')) return 'dirt';
  if (neighbors.includes('clay')) return 'clay';
  if (neighbors.includes('rock')) return 'rock';
  if (r < 60) return 'dirt';
  if (r < 150) return 'clay';
  return 'rock';
}

function drawEmbeddedStratumBg(
  ctx: CanvasRenderingContext2D,
  rows: Tile[][],
  r: number,
  c: number,
  variant: number,
  x: number,
  y: number,
  s: number,
  n: NeighborMask,
  forceKind?: 'dirt' | 'clay' | 'rock'
): 'dirt' | 'clay' | 'rock' {
  const kind = forceKind ?? stratumEarthKind(r, rows, c);
  const tl = !n.top && !n.left ? 14 : 0;
  const tr = !n.top && !n.right ? 14 : 0;
  const br = !n.bottom && !n.right ? 14 : 0;
  const bl = !n.bottom && !n.left ? 14 : 0;

  if (tl || tr || br || bl) drawCavernBackdrop(ctx, x, y, s);

  if (kind === 'clay') {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, s, s, [tl, tr, br, bl]);
    ctx.clip();
    ctx.fillStyle = variant % 2 === 0 ? '#9c4426' : '#8f3c20';
    ctx.fillRect(x, y, s, s);
    ctx.fillStyle = '#b85b38';
    ctx.fillRect(x, y + 12, s, 5);
    ctx.fillStyle = '#702b14';
    ctx.fillRect(x, y + 31, s, 6);
    ctx.restore();
    drawExposedEarthRim(ctx, x, y, s, n, '#471a0b');
    drawMaterialBlendSeam(ctx, rows, r, c, { type: 'clay', hp: 2, maxHp: 2, variant }, x, y, s);
    return 'clay';
  }

  if (kind === 'rock') {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, s, s, [tl, tr, br, bl]);
    ctx.clip();
    ctx.fillStyle = variant % 2 === 0 ? '#4b5565' : '#434d5c';
    ctx.fillRect(x, y, s, s);
    ctx.fillStyle = '#6b788c';
    ctx.beginPath();
    ctx.moveTo(x + 6, y + 4);
    ctx.lineTo(x + s - 8, y + 5);
    ctx.lineTo(x + s * 0.62, y + s * 0.36);
    ctx.lineTo(x + s * 0.25, y + s * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#272e3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 12, y + 26);
    ctx.lineTo(x + 27, y + 31);
    ctx.lineTo(x + 39, y + 22);
    ctx.stroke();
    ctx.restore();
    drawExposedEarthRim(ctx, x, y, s, n, '#1e2430');
    drawMaterialBlendSeam(ctx, rows, r, c, { type: 'rock', hp: 3, maxHp: 3, variant }, x, y, s);
    return 'rock';
  }

  // Dirt
  ctx.fillStyle = variant % 2 === 0 ? '#573722' : '#4e311d';
  ctx.beginPath();
  ctx.roundRect(x, y, s, s, [tl, tr, br, bl]);
  ctx.fill();

  if (!n.top) {
    ctx.fillStyle = '#7c5134';
    ctx.beginPath();
    ctx.roundRect(x + (tl ? 2 : 0), y + 1, s - (tl ? 2 : 0) - (tr ? 2 : 0), 7, [
      tl ? 10 : 0,
      tr ? 10 : 0,
      3,
      3,
    ]);
    ctx.fill();
  }
  drawExposedEarthRim(ctx, x, y, s, n, '#26160c');

  ctx.fillStyle = '#3a2213';
  for (let i = 0; i < 4; i++) {
    const cx = x + 12 + ((i * 15 + variant * 13) % (s - 24));
    const cy = y + 14 + ((i * 17 + variant * 9) % (s - 24));
    ctx.beginPath();
    ctx.ellipse(cx, cy, 4.5, 3, 0.3 * i, 0, Math.PI * 2);
    ctx.fill();
  }
  drawMaterialBlendSeam(ctx, rows, r, c, { type: 'dirt', hp: 1, maxHp: 1, variant }, x, y, s);
  return 'dirt';
}

function earthColorForType(type: Tile['type'] | undefined, row: number): string {
  if (type === 'clay') return '#8f3c20';
  if (type === 'rock') return '#434d5c';
  if (type === 'dirt') return '#4e311d';
  if (row >= 150) return '#434d5c';
  if (row >= 60) return '#8f3c20';
  return '#4e311d';
}

function drawTunnelCornerFillets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  n: NeighborMask,
  row: number
): void {
  const rad = 11;
  const drawWedge = (cx: number, cy: number, ax: number, ay: number, bx: number, by: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ax, ay);
    ctx.quadraticCurveTo(cx, cy, bx, by);
    ctx.closePath();
    ctx.fill();
  };

  if (n.top && n.left && isMergeableEarth(n.topType ?? 'empty')) {
    drawWedge(x, y, x + rad, y, x, y + rad, earthColorForType(n.topType, row));
  }
  if (n.top && n.right && isMergeableEarth(n.topType ?? 'empty')) {
    drawWedge(x + s, y, x + s - rad, y, x + s, y + rad, earthColorForType(n.topType, row));
  }
  if (n.bottom && n.left && isMergeableEarth(n.bottomType ?? 'empty')) {
    drawWedge(x, y + s, x + rad, y + s, x, y + s - rad, earthColorForType(n.bottomType, row));
  }
  if (n.bottom && n.right && isMergeableEarth(n.bottomType ?? 'empty')) {
    drawWedge(x + s, y + s, x + s - rad, y + s, x + s, y + s - rad, earthColorForType(n.bottomType, row));
  }
}

function drawExposedEarthRim(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  n: NeighborMask,
  rimColor: string
): void {
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  if (!n.top) {
    ctx.moveTo(x + (!n.left ? 12 : 0), y + 1);
    ctx.lineTo(x + s - (!n.right ? 12 : 0), y + 1);
  }
  if (!n.bottom) {
    ctx.moveTo(x + (!n.left ? 12 : 0), y + s - 1);
    ctx.lineTo(x + s - (!n.right ? 12 : 0), y + s - 1);
  }
  if (!n.left) {
    ctx.moveTo(x + 1, y + (!n.top ? 12 : 0));
    ctx.lineTo(x + 1, y + s - (!n.bottom ? 12 : 0));
  }
  if (!n.right) {
    ctx.moveTo(x + s - 1, y + (!n.top ? 12 : 0));
    ctx.lineTo(x + s - 1, y + s - (!n.bottom ? 12 : 0));
  }
  ctx.stroke();
}

function drawAimTarget(
  ctx: CanvasRenderingContext2D,
  target: AimTarget,
  cameraY: number,
  buffActive: boolean,
  time: number
): void {
  const bx = WALL_WIDTH + target.brushX;
  const by = target.brushY - cameraY;

  if (!target.inRange) {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(bx, by, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(bx - 4, by - 4);
    ctx.lineTo(bx + 4, by + 4);
    ctx.moveTo(bx + 4, by - 4);
    ctx.lineTo(bx - 4, by + 4);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const pulse = target.isDigging ? Math.sin(time * 30) * 2 : 0;
  const r = Math.max(10, target.radius + pulse);
  const color = buffActive
    ? 'rgba(56, 189, 248, 0.95)'
    : target.isDigging
    ? 'rgba(251, 191, 36, 0.95)'
    : 'rgba(251, 191, 36, 0.55)';

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = target.isDigging ? 2.8 : 1.8;
  if (!target.isDigging) {
    ctx.setLineDash([5, 4]);
  }
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.stroke();

  if (target.isDigging) {
    ctx.fillStyle = buffActive ? 'rgba(56, 189, 248, 0.16)' : 'rgba(251, 191, 36, 0.15)';
    ctx.fill();
  }

  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(bx, by, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSubCellEarth(
  ctx: CanvasRenderingContext2D,
  rows: Tile[][],
  r: number,
  c: number,
  tile: Tile,
  x: number,
  y: number
): void {
  const mask = tile.subMask ?? SUB_FULL_MASK;
  if (mask < SUB_FULL_MASK) {
    drawCavernBackdrop(ctx, x, y, TILE_SIZE);
  }
  const baseColor =
    tile.type === 'clay'
      ? tile.variant % 2 === 0
        ? '#9c4426'
        : '#8f3c20'
      : tile.type === 'rock'
      ? tile.variant % 2 === 0
        ? '#4b5565'
        : '#434d5c'
      : tile.variant % 2 === 0
      ? '#573722'
      : '#4e311d';

  const rimColor =
    tile.type === 'clay' ? '#471a0b' : tile.type === 'rock' ? '#1e2430' : '#26160c';

  for (let sr = 0; sr < SUB_RES; sr++) {
    for (let sc = 0; sc < SUB_RES; sc++) {
      if (((mask >> (sr * SUB_RES + sc)) & 1) === 0) continue;

      const globalSr = r * SUB_RES + sr;
      const globalSc = c * SUB_RES + sc;
      const topS = isVisualSubSolid(rows, globalSr - 1, globalSc);
      const botS = isVisualSubSolid(rows, globalSr + 1, globalSc);
      const leftS = isVisualSubSolid(rows, globalSr, globalSc - 1);
      const rightS = isVisualSubSolid(rows, globalSr, globalSc + 1);

      const stl = !topS && !leftS ? 6 : 0;
      const str = !topS && !rightS ? 6 : 0;
      const sbr = !botS && !rightS ? 6 : 0;
      const sbl = !botS && !leftS ? 6 : 0;

      const sx = x + sc * SUB_SIZE;
      const sy = y + sr * SUB_SIZE;
      const sz = SUB_SIZE + 0.6;

      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.roundRect(sx, sy, sz, sz, [stl, str, sbr, sbl]);
      ctx.fill();

      // Subtle clay band or rock facet inside intact sub-cells
      if (tile.type === 'clay' && sr % 2 === 1) {
        ctx.fillStyle = '#b85b38';
        ctx.fillRect(sx, sy + 3, sz, 4);
      } else if (tile.type === 'rock' && sr === 0) {
        ctx.fillStyle = '#6b788c';
        ctx.fillRect(sx, sy + 2, sz, 4);
      } else if (tile.type === 'dirt' && !topS) {
        ctx.fillStyle = '#7c5134';
        ctx.beginPath();
        ctx.roundRect(sx, sy, sz, 4.5, [stl, str, 2, 2]);
        ctx.fill();
      }

      // Organic carved tunnel rim along exposed sub-cell edges
      if (!topS || !botS || !leftS || !rightS) {
        ctx.strokeStyle = rimColor;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        if (!topS) {
          ctx.moveTo(sx + (stl ? 4 : 0), sy + 0.5);
          ctx.lineTo(sx + SUB_SIZE - (str ? 4 : 0), sy + 0.5);
        }
        if (!botS) {
          ctx.moveTo(sx + (sbl ? 4 : 0), sy + SUB_SIZE - 0.5);
          ctx.lineTo(sx + SUB_SIZE - (sbr ? 4 : 0), sy + SUB_SIZE - 0.5);
        }
        if (!leftS) {
          ctx.moveTo(sx + 0.5, sy + (stl ? 4 : 0));
          ctx.lineTo(sx + 0.5, sy + SUB_SIZE - (sbl ? 4 : 0));
        }
        if (!rightS) {
          ctx.moveTo(sx + SUB_SIZE - 0.5, sy + (str ? 4 : 0));
          ctx.lineTo(sx + SUB_SIZE - 0.5, sy + SUB_SIZE - (sbr ? 4 : 0));
        }
        ctx.stroke();
      }
    }
  }

  drawMaterialBlendSeam(ctx, rows, r, c, tile, x, y, TILE_SIZE);
}

function earthBlendPriority(type: Tile['type'] | undefined): number {
  if (type === 'dirt') return 3;
  if (type === 'clay') return 2;
  if (type === 'rock') return 1;
  return 0;
}

function earthBlendPalette(type: Tile['type']): { main: string; speck: string } {
  if (type === 'clay') return { main: '#954023', speck: '#b85b38' };
  if (type === 'rock') return { main: '#475161', speck: '#6b788c' };
  return { main: '#533420', speck: '#754c30' };
}

/**
 * Terraria-style organic scalloped border blending where two different earth
 * materials (dirt, clay, rock) meet across solid sub-cells.
 */
function drawMaterialBlendSeam(
  ctx: CanvasRenderingContext2D,
  rows: Tile[][],
  r: number,
  c: number,
  tile: Tile,
  x: number,
  y: number,
  s: number
): void {
  const myPriority = earthBlendPriority(tile.type);
  if (myPriority === 0) return;

  const dirs: Array<{
    dr: number;
    dc: number;
    edge: 'top' | 'bottom' | 'left' | 'right';
  }> = [
    { dr: -1, dc: 0, edge: 'top' },
    { dr: 1, dc: 0, edge: 'bottom' },
    { dr: 0, dc: -1, edge: 'left' },
    { dr: 0, dc: 1, edge: 'right' },
  ];

  for (const { dr, dc, edge } of dirs) {
    const neighbor = rows[r + dr]?.[c + dc];
    if (!neighbor || neighbor.type === tile.type) continue;
    const neighborPriority = earthBlendPriority(neighbor.type);
    if (neighborPriority <= myPriority) continue;

    const pal = earthBlendPalette(neighbor.type);
    const seed = (r * 31 + c * 17 + tile.variant) & 7;

    for (let seg = 0; seg < SUB_RES; seg++) {
      // Confirm both touching sub-cells on this segment are solid before blending
      let mySolid = false;
      let nbSolid = false;
      if (edge === 'top') {
        mySolid = isVisualSubSolid(rows, r * SUB_RES, c * SUB_RES + seg);
        nbSolid = isVisualSubSolid(rows, r * SUB_RES - 1, c * SUB_RES + seg);
      } else if (edge === 'bottom') {
        mySolid = isVisualSubSolid(rows, r * SUB_RES + SUB_RES - 1, c * SUB_RES + seg);
        nbSolid = isVisualSubSolid(rows, r * SUB_RES + SUB_RES, c * SUB_RES + seg);
      } else if (edge === 'left') {
        mySolid = isVisualSubSolid(rows, r * SUB_RES + seg, c * SUB_RES);
        nbSolid = isVisualSubSolid(rows, r * SUB_RES + seg, c * SUB_RES - 1);
      } else {
        mySolid = isVisualSubSolid(rows, r * SUB_RES + seg, c * SUB_RES + SUB_RES - 1);
        nbSolid = isVisualSubSolid(rows, r * SUB_RES + seg, c * SUB_RES + SUB_RES);
      }
      if (!mySolid || !nbSolid) continue;

      const depth = 4.5 + ((seg + seed) % 3) * 1.6;
      const offset = seg * SUB_SIZE;

      ctx.fillStyle = pal.main;
      ctx.beginPath();
      if (edge === 'top') {
        ctx.moveTo(x + offset - 0.5, y);
        ctx.quadraticCurveTo(x + offset + SUB_SIZE * 0.5, y + depth * 1.6, x + offset + SUB_SIZE + 0.5, y);
      } else if (edge === 'bottom') {
        ctx.moveTo(x + offset - 0.5, y + s);
        ctx.quadraticCurveTo(x + offset + SUB_SIZE * 0.5, y + s - depth * 1.6, x + offset + SUB_SIZE + 0.5, y + s);
      } else if (edge === 'left') {
        ctx.moveTo(x, y + offset - 0.5);
        ctx.quadraticCurveTo(x + depth * 1.6, y + offset + SUB_SIZE * 0.5, x, y + offset + SUB_SIZE + 0.5);
      } else {
        ctx.moveTo(x + s, y + offset - 0.5);
        ctx.quadraticCurveTo(x + s - depth * 1.6, y + offset + SUB_SIZE * 0.5, x + s, y + offset + SUB_SIZE + 0.5);
      }
      ctx.closePath();
      ctx.fill();

      // Occasional small transition pebble/clod just past the lobe
      if ((seg + seed) % 2 === 0) {
        ctx.fillStyle = pal.speck;
        ctx.beginPath();
        if (edge === 'top') {
          ctx.arc(x + offset + 6, y + depth + 2.5, 2, 0, Math.PI * 2);
        } else if (edge === 'bottom') {
          ctx.arc(x + offset + 6, y + s - depth - 2.5, 2, 0, Math.PI * 2);
        } else if (edge === 'left') {
          ctx.arc(x + depth + 2.5, y + offset + 6, 2, 0, Math.PI * 2);
        } else {
          ctx.arc(x + s - depth - 2.5, y + offset + 6, 2, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    }
  }
}

function drawCavernBackdrop(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = 'rgba(10, 8, 8, 0.42)';
  ctx.fillRect(x, y, s, s);
}

function drawGoldVisionGlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  time: number,
  phase: number,
  intensity = 1
): void {
  const pulse = (0.65 + 0.35 * Math.sin(time * 9 + phase)) * intensity;
  const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 22);
  grad.addColorStop(0, `rgba(254, 240, 138, ${(0.55 * pulse).toFixed(3)})`);
  grad.addColorStop(0.55, `rgba(250, 204, 21, ${(0.28 * pulse).toFixed(3)})`);
  grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();
}

function drawGoldSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  alpha: number
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#fef9c3';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy - size);
  ctx.lineTo(cx, cy + size);
  ctx.moveTo(cx - size, cy);
  ctx.lineTo(cx + size, cy);
  ctx.stroke();
  ctx.restore();
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  rows: Tile[][],
  r: number,
  c: number,
  tile: Tile,
  x: number,
  y: number,
  time: number,
  n: NeighborMask,
  goldRushIntensity = 0
): void {
  const s = TILE_SIZE;
  const tl = !n.top && !n.left ? 14 : 0;
  const tr = !n.top && !n.right ? 14 : 0;
  const br = !n.bottom && !n.right ? 14 : 0;
  const bl = !n.bottom && !n.left ? 14 : 0;

  // Approach 2: Brush-carved earth tiles (plus intact neighbors touching them)
  if (
    (tile.type === 'dirt' || tile.type === 'clay' || tile.type === 'rock') &&
    ((tile.subMask !== undefined && tile.subMask < SUB_FULL_MASK) || hasPartialNeighbor(rows, r, c))
  ) {
    drawSubCellEarth(ctx, rows, r, c, tile, x, y);
    return;
  }

  switch (tile.type) {
    case 'empty': {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.fillRect(x, y, s, s);
      // Concave organic earth fillets at tunnel corners
      drawTunnelCornerFillets(ctx, x, y, s, n, r);
      return;
    }

    case 'dirt': {
      if (tl || tr || br || bl) drawCavernBackdrop(ctx, x, y, s);
      ctx.fillStyle = tile.variant % 2 === 0 ? '#573722' : '#4e311d';
      ctx.beginPath();
      ctx.roundRect(x, y, s, s, [tl, tr, br, bl]);
      ctx.fill();

      // Organic cross-section top lip where exposed to air above
      if (!n.top) {
        ctx.fillStyle = '#7c5134';
        ctx.beginPath();
        ctx.roundRect(x + (tl ? 2 : 0), y + 1, s - (tl ? 2 : 0) - (tr ? 2 : 0), 7, [
          tl ? 10 : 0,
          tr ? 10 : 0,
          3,
          3,
        ]);
        ctx.fill();
      }
      drawExposedEarthRim(ctx, x, y, s, n, '#26160c');

      ctx.fillStyle = '#3a2213';
      for (let i = 0; i < 4; i++) {
        const cx = x + 12 + ((i * 15 + tile.variant * 13) % (s - 24));
        const cy = y + 14 + ((i * 17 + tile.variant * 9) % (s - 24));
        ctx.beginPath();
        ctx.ellipse(cx, cy, 4.5, 3, 0.3 * i, 0, Math.PI * 2);
        ctx.fill();
      }
      drawMaterialBlendSeam(ctx, rows, r, c, tile, x, y, s);
      break;
    }

    case 'clay': {
      if (tl || tr || br || bl) drawCavernBackdrop(ctx, x, y, s);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, s, s, [tl, tr, br, bl]);
      ctx.clip();

      ctx.fillStyle = tile.variant % 2 === 0 ? '#9c4426' : '#8f3c20';
      ctx.fillRect(x, y, s, s);
      ctx.fillStyle = '#b85b38';
      ctx.fillRect(x, y + 12, s, 5);
      ctx.fillStyle = '#702b14';
      ctx.fillRect(x, y + 31, s, 6);
      ctx.restore();

      drawExposedEarthRim(ctx, x, y, s, n, '#471a0b');
      drawMaterialBlendSeam(ctx, rows, r, c, tile, x, y, s);
      break;
    }

    case 'rock': {
      if (tl || tr || br || bl) drawCavernBackdrop(ctx, x, y, s);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, s, s, [tl, tr, br, bl]);
      ctx.clip();

      ctx.fillStyle = tile.variant % 2 === 0 ? '#4b5565' : '#434d5c';
      ctx.fillRect(x, y, s, s);

      // Chiseled slate facet & cracks
      ctx.fillStyle = '#6b788c';
      ctx.beginPath();
      ctx.moveTo(x + 6, y + 4);
      ctx.lineTo(x + s - 8, y + 5);
      ctx.lineTo(x + s * 0.62, y + s * 0.36);
      ctx.lineTo(x + s * 0.25, y + s * 0.32);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#272e3a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 12, y + 26);
      ctx.lineTo(x + 27, y + 31);
      ctx.lineTo(x + 39, y + 22);
      ctx.stroke();
      ctx.restore();

      drawExposedEarthRim(ctx, x, y, s, n, '#1e2430');
      drawMaterialBlendSeam(ctx, rows, r, c, tile, x, y, s);
      break;
    }

    case 'boulder': {
      // Heavy round granite stone lodged directly inside the surrounding dirt/stone
      const bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      const cx = x + s / 2;
      const cy = y + s / 2;
      const radius = s * 0.4;

      // Dark earthen socket shadow around the boulder
      ctx.fillStyle = 'rgba(10, 8, 8, 0.55)';
      ctx.beginPath();
      ctx.arc(cx, cy + 1.5, radius + 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Main circular granite body
      const bGrad = ctx.createRadialGradient(cx - 7, cy - 8, 4, cx, cy, radius);
      bGrad.addColorStop(0, '#94a3b8');
      bGrad.addColorStop(0.55, '#64748b');
      bGrad.addColorStop(1, '#334155');
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Specular rim & granite fracture seam
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 4, Math.PI * 1.1, Math.PI * 1.65);
      ctx.stroke();

      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy + 2);
      ctx.lineTo(cx + 1, cy + 5);
      ctx.lineTo(cx + 7, cy - 2);
      ctx.stroke();

      // Dirt/stone crumbs overlapping the bottom rim so it feels seated in the earth
      ctx.fillStyle = bgKind === 'clay' ? '#8f3c20' : bgKind === 'rock' ? '#434d5c' : '#4e311d';
      ctx.beginPath();
      ctx.ellipse(cx - 10, cy + radius - 2, 7, 3.5, 0.2, 0, Math.PI * 2);
      ctx.ellipse(cx + 9, cy + radius - 1, 6, 3.2, -0.25, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'root': {
      // Branching underground taproot & gnarled rootlets woven through the dirt/clay
      const rootSoilKind = r >= 60 && r < 150 ? 'clay' : 'dirt';
      drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n, rootSoilKind);

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, s, s, [tl, tr, br, bl]);
      ctx.clip();

      // Mirror horizontally on odd variants so neighboring root tiles feel organic
      if (tile.variant % 2 === 1) {
        ctx.translate(x + s, y);
        ctx.scale(-1, 1);
        ctx.translate(-x, -y);
      }

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Fine curling hair-rootlets spreading out into the soil
      ctx.strokeStyle = '#6b3b16';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + 17, y + 18);
      ctx.quadraticCurveTo(x + 8, y + 21, x + 5, y + 29);
      ctx.moveTo(x + 31, y + 23);
      ctx.quadraticCurveTo(x + 41, y + 26, x + 46, y + 34);
      ctx.moveTo(x + 22, y + 36);
      ctx.quadraticCurveTo(x + 15, y + 43, x + 11, y + s - 3);
      ctx.moveTo(x + 32, y + 39);
      ctx.quadraticCurveTo(x + 39, y + 45, x + 44, y + s - 4);
      ctx.stroke();

      // Secondary branching roots (dark bark outline -> warm root wood)
      const drawRootBranch = (
        x0: number,
        y0: number,
        cx1: number,
        cy1: number,
        x1: number,
        y1: number,
        w: number
      ) => {
        ctx.strokeStyle = '#3f200a';
        ctx.lineWidth = w + 3;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx1, cy1, x1, y1);
        ctx.stroke();

        ctx.strokeStyle = '#8d5120';
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx1, cy1, x1, y1);
        ctx.stroke();
      };

      drawRootBranch(x + 25, y + 15, x + 13, y + 24, x + 6, y + 42, 4.2);
      drawRootBranch(x + 28, y + 20, x + 39, y + 28, x + 47, y + 45, 3.6);
      drawRootBranch(x + 24, y + 29, x + 28, y + 40, x + 23, y + s - 2, 3.2);

      // Main crooked taproot descending from the top edge
      ctx.strokeStyle = '#3f200a';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(x + 23, y - 1);
      ctx.bezierCurveTo(x + 30, y + 11, x + 19, y + 20, x + 27, y + 33);
      ctx.stroke();

      ctx.strokeStyle = '#995923';
      ctx.lineWidth = 7.2;
      ctx.beginPath();
      ctx.moveTo(x + 23, y - 1);
      ctx.bezierCurveTo(x + 30, y + 11, x + 19, y + 20, x + 27, y + 33);
      ctx.stroke();

      // Bark ridge highlight along the main taproot
      ctx.strokeStyle = '#c47d3d';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x + 21, y + 2);
      ctx.bezierCurveTo(x + 27, y + 12, x + 17, y + 20, x + 24, y + 30);
      ctx.stroke();

      // Soil clods overlapping root bends so it weaves naturally through dirt
      ctx.fillStyle = rootSoilKind === 'clay' ? '#8f3c20' : '#4e311d';
      ctx.beginPath();
      ctx.ellipse(x + 20, y + 19, 4.5, 2.8, 0.25, 0, Math.PI * 2);
      ctx.ellipse(x + 34, y + 34, 4.2, 2.6, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'coffin': {
      // Classic tapered hexagonal coffin buried in earth (or free-standing in crypts)
      const buried = isBuriedInStratum(rows, r, c);
      if (buried) {
        drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      } else {
        drawCavernBackdrop(ctx, x, y, s);
      }

      const cx = x + s / 2;
      // Recessed grave pocket shadow
      ctx.fillStyle = 'rgba(10, 7, 6, 0.58)';
      ctx.beginPath();
      ctx.moveTo(cx - 12, y + 3);
      ctx.lineTo(cx + 12, y + 3);
      ctx.lineTo(cx + 19.5, y + 18);
      ctx.lineTo(cx + 14.5, y + s - 3);
      ctx.lineTo(cx - 14.5, y + s - 3);
      ctx.lineTo(cx - 19.5, y + 18);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#73411f';
      ctx.beginPath();
      ctx.moveTo(cx - 10, y + 5);
      ctx.lineTo(cx + 10, y + 5);
      ctx.lineTo(cx + 17, y + 18);
      ctx.lineTo(cx + 12, y + s - 5);
      ctx.lineTo(cx - 12, y + s - 5);
      ctx.lineTo(cx - 17, y + 18);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#381e0c';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Brass cross trim
      ctx.fillStyle = '#eab308';
      ctx.fillRect(cx - 2, y + 11, 4, s - 22);
      ctx.fillRect(cx - 7, y + 17, 14, 3.5);
      break;
    }

    case 'gravel': {
      // Loose rounded pebble pocket embedded in surrounding earth
      drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      ctx.fillStyle = 'rgba(14, 11, 10, 0.55)';
      ctx.beginPath();
      ctx.roundRect(x + 4, y + 4, s - 8, s - 8, 10);
      ctx.fill();

      const shakeX = tile.fuseTimer !== undefined ? Math.sin(time * 48) * 2.5 : 0;
      const pebbles = [
        { px: 15, py: 15, r: 7.5, c: '#a8a29e' },
        { px: 31, py: 14, r: 8.5, c: '#78716c' },
        { px: 39, py: 24, r: 6.5, c: '#d6d3d1' },
        { px: 13, py: 32, r: 8, c: '#78716c' },
        { px: 26, py: 27, r: 9, c: '#a8a29e' },
        { px: 20, py: 40, r: 7, c: '#d6d3d1' },
        { px: 35, py: 38, r: 7.5, c: '#8c857e' },
      ];
      for (const p of pebbles) {
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(x + p.px + shakeX, y + p.py, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#292524';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      break;
    }

    case 'crypt_brick': {
      ctx.fillStyle = '#202736';
      ctx.fillRect(x, y, s, s);
      ctx.fillStyle = '#2b3447';
      ctx.fillRect(x + 2, y + 2, s - 4, s / 2 - 3);
      ctx.fillRect(x + 2, y + s / 2 + 1, s / 2 - 3, s / 2 - 3);
      ctx.fillRect(x + s / 2 + 1, y + s / 2 + 1, s / 2 - 3, s / 2 - 3);
      break;
    }

    case 'pipe':
    case 'steam_pipe': {
      if (isBuriedInStratum(rows, r, c)) {
        drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      } else {
        drawCavernBackdrop(ctx, x, y, s);
      }
      // Cylindrical brushed iron pipe
      const pipeGrad = ctx.createLinearGradient(x, y + 11, x, y + s - 11);
      pipeGrad.addColorStop(0, '#334155');
      pipeGrad.addColorStop(0.32, '#94a3b8');
      pipeGrad.addColorStop(0.7, '#475569');
      pipeGrad.addColorStop(1, '#1e293b');
      ctx.fillStyle = pipeGrad;
      ctx.fillRect(x, y + 12, s, s - 24);

      // End flange collars
      ctx.fillStyle = '#64748b';
      ctx.fillRect(x + 1, y + 9, 6, s - 18);
      ctx.fillRect(x + s - 7, y + 9, 6, s - 18);

      if (tile.type === 'steam_pipe') {
        const cycle = (time + (tile.steamPhase ?? 0)) % 3.4;
        const warning = cycle >= 1.8 && cycle < 2.4;
        const erupting = cycle >= 2.4;

        // Brass nozzle protruding upward
        ctx.fillStyle = '#b45309';
        ctx.fillRect(x + s / 2 - 6, y + 4, 12, 10);

        // Valve wheel
        ctx.fillStyle = erupting ? '#ef4444' : warning ? '#f59e0b' : '#cbd5e1';
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.stroke();

        if (warning) {
          ctx.fillStyle = 'rgba(248, 250, 252, 0.45)';
          ctx.beginPath();
          ctx.arc(x + s / 2, y - 4, 6 + Math.sin(time * 24) * 2.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (erupting) {
          const grad = ctx.createLinearGradient(x, y + 8, x, y - s * 1.1);
          grad.addColorStop(0, 'rgba(248, 250, 252, 0.92)');
          grad.addColorStop(1, 'rgba(226, 232, 240, 0.05)');
          ctx.fillStyle = grad;
          ctx.fillRect(x + 11, y - s * 0.95, s - 22, s * 1.02);
        }
      }
      break;
    }

    case 'dynamite': {
      // Bundle of TNT sticks buried inside a small earthen niche
      const bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      ctx.fillStyle = 'rgba(10, 8, 8, 0.62)';
      ctx.beginPath();
      ctx.roundRect(x + 7, y + 8, s - 14, s - 12, 8);
      ctx.fill();

      const stickXs = [x + 11, x + 21, x + 31];
      for (const sx of stickXs) {
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.roundRect(sx, y + 12, 9, s - 18, 4);
        ctx.fill();
        ctx.fillStyle = '#f87171';
        ctx.fillRect(sx + 2, y + 14, 2, s - 22);
      }
      // Black binding straps & white TNT band
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x + 10, y + 17, 31, 4);
      ctx.fillRect(x + 10, y + s - 13, 31, 4);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 12, y + 23, 27, 11);
      ctx.fillStyle = '#991b1b';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TNT', x + s / 2, y + 32);

      // Soil clods partially burying the bottom of the TNT bundle
      ctx.fillStyle = bgKind === 'clay' ? '#8f3c20' : bgKind === 'rock' ? '#434d5c' : '#4e311d';
      ctx.beginPath();
      ctx.ellipse(x + 17, y + s - 6, 8, 3.8, 0.1, 0, Math.PI * 2);
      ctx.ellipse(x + 34, y + s - 6, 8, 3.8, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Fuse cord
      ctx.strokeStyle = '#d6d3d1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + s / 2, y + 12);
      ctx.quadraticCurveTo(x + s / 2 + 5, y + 6, x + s / 2 + 10, y + 6);
      ctx.stroke();

      if (tile.fuseTimer !== undefined) {
        const flash = Math.sin(time * 32) > 0;
        ctx.fillStyle = flash ? '#fde047' : '#f97316';
        ctx.beginPath();
        ctx.arc(x + s / 2 + 10, y + 6, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'escape_hatch': {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
      ctx.fillRect(x, y, s, s);
      ctx.fillStyle = '#065f46';
      ctx.beginPath();
      ctx.roundRect(x + 6, y + 4, s - 12, s - 4, [14, 14, 0, 0]);
      ctx.fill();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#ecfdf5';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('EXIT', x + s / 2, y + 24);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(x + s - 14, y + s / 2 + 4, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'loot': {
      const buried = isBuriedInStratum(rows, r, c);
      let bgKind: 'dirt' | 'clay' | 'rock' = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
        ctx.fillStyle = 'rgba(10, 7, 6, 0.58)';
        ctx.beginPath();
        ctx.ellipse(x + s / 2, y + s / 2 + 4, 16, 11, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      const bob = buried ? 0 : Math.sin(time * 5 + x) * 3;
      const cx = x + s / 2;
      const cy = y + s / 2 + bob + 2;
      const isGoldRush = goldRushIntensity > 0;

      ctx.save();
      if (tile.goldRushBonus && isGoldRush) {
        ctx.globalAlpha = 0.52 + 0.48 * goldRushIntensity;
      }
      if (isGoldRush || tile.goldRushBonus) {
        drawGoldVisionGlow(ctx, cx, cy, time, x + y, isGoldRush ? goldRushIntensity : 1);
      }

      // Pile of stacked gold coins
      const coins = [
        { ox: -8, oy: 6 },
        { ox: 0, oy: 7 },
        { ox: 8, oy: 6 },
        { ox: -4, oy: 1 },
        { ox: 5, oy: 1 },
        { ox: 0, oy: -4 },
      ];
      for (const coin of coins) {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.ellipse(cx + coin.ox, cy + coin.oy, 5.8, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.3;
        ctx.stroke();

        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.ellipse(cx + coin.ox - 1.2, cy + coin.oy - 0.8, 2.2, 1, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Twinkling sparkle on the top coin
      if (Math.sin(time * 6 + x) > 0.55) {
        ctx.strokeStyle = '#fef9c3';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 10);
        ctx.lineTo(cx, cy - 4);
        ctx.moveTo(cx - 3, cy - 7);
        ctx.lineTo(cx + 3, cy - 7);
        ctx.stroke();
      }
      ctx.restore();

      if (buried) {
        ctx.fillStyle = bgKind === 'clay' ? '#8f3c20' : bgKind === 'rock' ? '#434d5c' : '#4e311d';
        ctx.beginPath();
        ctx.ellipse(x + s / 2, y + s / 2 + 12, 14, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'sharp_edge': {
      const buried = isBuriedInStratum(rows, r, c);
      const isGolden = goldRushIntensity > 0 || Boolean(tile.goldRushBonus);
      const glowScale = goldRushIntensity > 0 ? goldRushIntensity : 1;
      let bgKind: 'dirt' | 'clay' | 'rock' = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
        ctx.fillStyle = isGolden ? 'rgba(42, 28, 6, 0.62)' : 'rgba(10, 7, 6, 0.58)';
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2 + 1, 15, 0, Math.PI * 2);
        ctx.fill();
      }
      const bob = buried ? 0 : Math.sin(time * 5 + y) * 3;
      ctx.save();
      if (tile.goldRushBonus && goldRushIntensity > 0) {
        ctx.globalAlpha = 0.52 + 0.48 * goldRushIntensity;
      }
      if (isGolden) {
        drawGoldVisionGlow(ctx, x + s / 2, y + s / 2 + bob, time, x * 0.7 + y, glowScale);
      }
      ctx.save();
      ctx.translate(x + s / 2, y + s / 2 + bob - 5);
      ctx.rotate(-0.22);
      drawJackhammerSprite(ctx, false, isGolden);
      ctx.restore();
      if (isGolden && Math.sin(time * 8 + x + y) > 0.2) {
        drawGoldSparkle(ctx, x + s / 2 + 9, y + s / 2 - 9 + bob, 4.5, 0.95 * glowScale);
      }
      ctx.restore();
      if (buried) {
        ctx.fillStyle = bgKind === 'clay' ? '#8f3c20' : bgKind === 'rock' ? '#434d5c' : '#4e311d';
        ctx.beginPath();
        ctx.ellipse(x + s / 2, y + s / 2 + 12, 13, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'lantern_flare': {
      const buried = isBuriedInStratum(rows, r, c);
      const isGolden = goldRushIntensity > 0 || Boolean(tile.goldRushBonus);
      const glowScale = goldRushIntensity > 0 ? goldRushIntensity : 1;
      let bgKind: 'dirt' | 'clay' | 'rock' = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
        ctx.fillStyle = isGolden ? 'rgba(42, 28, 6, 0.62)' : 'rgba(10, 7, 6, 0.58)';
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2 + 1, 14, 0, Math.PI * 2);
        ctx.fill();
      }
      const bob = buried ? 0 : Math.sin(time * 5 + x) * 3;
      ctx.save();
      if (tile.goldRushBonus && goldRushIntensity > 0) {
        ctx.globalAlpha = 0.52 + 0.48 * goldRushIntensity;
      }
      if (isGolden) {
        drawGoldVisionGlow(ctx, x + s / 2, y + s / 2 + bob, time, x + y * 0.7, glowScale);
      }
      // Solid 24k gold canister during Gold Rush, brass & orange flare normally
      ctx.fillStyle = isGolden ? '#facc15' : '#ea580c';
      ctx.beginPath();
      ctx.roundRect(x + s / 2 - 7, y + s / 2 - 11 + bob, 14, 21, 4);
      ctx.fill();
      ctx.strokeStyle = isGolden ? '#a16207' : '#7c2d12';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      if (isGolden) {
        // Metallic gold highlight stripe
        ctx.fillStyle = 'rgba(254, 249, 195, 0.65)';
        ctx.fillRect(x + s / 2 - 4.5, y + s / 2 - 9 + bob, 2.5, 16);
      }
      // Top cap & glowing flame window
      ctx.fillStyle = isGolden ? '#fef08a' : '#fbbf24';
      ctx.fillRect(x + s / 2 - 5, y + s / 2 - 13 + bob, 10, 3);
      ctx.fillStyle = isGolden ? '#ffffff' : '#fef08a';
      ctx.beginPath();
      ctx.arc(x + s / 2, y + s / 2 + bob, isGolden ? 5 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      if (isGolden && Math.sin(time * 8 + x * 1.3) > 0.2) {
        drawGoldSparkle(ctx, x + s / 2 - 8, y + s / 2 - 10 + bob, 4.5, 0.95 * glowScale);
      }
      ctx.restore();
      if (buried) {
        ctx.fillStyle = bgKind === 'clay' ? '#8f3c20' : bgKind === 'rock' ? '#434d5c' : '#4e311d';
        ctx.beginPath();
        ctx.ellipse(x + s / 2, y + s / 2 + 10, 11, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'bore_bomb': {
      const buried = isBuriedInStratum(rows, r, c);
      const isGolden = goldRushIntensity > 0 || Boolean(tile.goldRushBonus);
      const glowScale = goldRushIntensity > 0 ? goldRushIntensity : 1;
      let bgKind: 'dirt' | 'clay' | 'rock' = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
        ctx.fillStyle = isGolden ? 'rgba(42, 28, 6, 0.62)' : 'rgba(8, 22, 34, 0.62)';
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2 + 1, 16, 0, Math.PI * 2);
        ctx.fill();
      }
      const bob = buried ? 0 : Math.sin(time * 5.2 + x + y) * 2.5;
      const cx = x + s / 2;
      const cy = y + s / 2 + bob;

      ctx.save();
      if (tile.goldRushBonus && goldRushIntensity > 0) {
        ctx.globalAlpha = 0.52 + 0.48 * goldRushIntensity;
      }
      if (isGolden) {
        drawGoldVisionGlow(ctx, cx, cy, time, x * 0.9 + y * 0.5, glowScale);
      } else {
        // Cool cyan safe-charge glow on the downward face
        const pulse = 0.65 + 0.35 * Math.sin(time * 7 + y);
        const glow = ctx.createRadialGradient(cx, cy + 7, 1, cx, cy + 6, 17);
        glow.addColorStop(0, `rgba(103, 232, 249, ${(0.55 * pulse).toFixed(3)})`);
        glow.addColorStop(1, 'rgba(14, 165, 233, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy + 6, 17, 0, Math.PI * 2);
        ctx.fill();
      }

      // Top safety plunger & brass cap
      ctx.fillStyle = isGolden ? '#fef08a' : '#38bdf8';
      ctx.fillRect(cx - 4, cy - 15, 8, 3);
      ctx.fillStyle = isGolden ? '#ca8a04' : '#b45309';
      ctx.beginPath();
      ctx.roundRect(cx - 8, cy - 12, 16, 5, 2.5);
      ctx.fill();

      // Downward-pointing conical shaped-charge body
      ctx.fillStyle = isGolden ? '#facc15' : '#0284c7';
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy - 7);
      ctx.lineTo(cx + 10, cy - 7);
      ctx.lineTo(cx + 7, cy + 8);
      ctx.lineTo(cx, cy + 13);
      ctx.lineTo(cx - 7, cy + 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = isGolden ? '#a16207' : '#0c4a6e';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Brass/gold collar band
      ctx.fillStyle = isGolden ? '#fef9c3' : '#f59e0b';
      ctx.fillRect(cx - 9, cy - 6, 18, 2.5);

      // Glowing downward chevron (▼) signaling downward-only blast
      ctx.fillStyle = isGolden ? '#ffffff' : '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy - 1);
      ctx.lineTo(cx + 5, cy - 1);
      ctx.lineTo(cx, cy + 6);
      ctx.closePath();
      ctx.fill();

      // Glowing directional blast lens at bottom tip
      ctx.fillStyle = '#67e8f9';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 11.5, 4.5, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();

      if (isGolden && Math.sin(time * 8 + x * 0.9 + y) > 0.2) {
        drawGoldSparkle(ctx, cx + 9, cy - 10, 4.5, 0.95 * glowScale);
      }
      ctx.restore();
      if (buried) {
        ctx.fillStyle = bgKind === 'clay' ? '#8f3c20' : bgKind === 'rock' ? '#434d5c' : '#4e311d';
        ctx.beginPath();
        ctx.ellipse(cx, y + s / 2 + 13, 12, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }

  // Damage cracks on partially damaged blocks
  if (Number.isFinite(tile.maxHp) && tile.hp > 0 && tile.hp < tile.maxHp) {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x + 11, y + 11);
    ctx.lineTo(x + s * 0.48, y + s * 0.46);
    ctx.lineTo(x + s * 0.34, y + s * 0.78);
    if (tile.maxHp - tile.hp >= 2) {
      ctx.moveTo(x + s - 11, y + 14);
      ctx.lineTo(x + s * 0.52, y + s * 0.5);
      ctx.lineTo(x + s * 0.72, y + s * 0.84);
    }
    ctx.stroke();
  }
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  cameraY: number,
  buffActive: boolean,
  goldRushIntensity: number,
  time: number,
  death: DeathSequence | null
): void {
  const px = WALL_WIDTH + player.x;
  const py = player.y - cameraY;
  const cx = px + PLAYER_WIDTH / 2;
  const cy = py + PLAYER_HEIGHT / 2;

  ctx.save();
  ctx.translate(cx, cy);

  let drawHat = true;
  let drawShovel = true;
  let handsUp = false;
  let headTint = '#e2b89b';
  let coatTint = '#334155';

  if (death) {
    const t = death.timer;
    if (death.cause === 'dynamite') {
      // Spin tumbling through the air + soot blackened
      ctx.rotate(t * 14 * player.facing);
      headTint = '#57534e';
      coatTint = '#1c1917';
      drawHat = false;
      drawShovel = false;
    } else if (death.cause === 'cave_in' || death.cause === 'falling_rubble') {
      // Squashed flat beneath rock/gravel
      const crush = Math.min(1, t / 0.16);
      ctx.translate(0, crush * 12);
      ctx.scale(1 + crush * 0.48, 1 - crush * 0.65);
      drawShovel = false;
    } else if (death.cause === 'steam_pipe') {
      // Flushed red and shivering from scalding steam
      ctx.translate(Math.sin(t * 55) * 3.5, Math.abs(Math.sin(t * 18)) * -4);
      headTint = '#f87171';
    } else if (death.cause === 'spotlight') {
      // Surrender with arms raised
      handsUp = true;
      drawShovel = false;
    } else if (death.cause === 'escaped') {
      // Shrinking cleanly into the exit hatch
      const shrink = Math.max(0.15, 1 - t / death.duration);
      ctx.scale(shrink, shrink);
      ctx.globalAlpha = shrink;
    }
  } else {
    const bob =
      player.grounded && Math.abs(player.vx) > 20 ? Math.sin(player.walkPhase * 14) * 2 : 0;
    const digProgress = player.digSwingTimer > 0 ? 1 - Math.min(1, player.digSwingTimer / 0.17) : 0;
    const digLean =
      player.digSwingTimer > 0 ? Math.sin(digProgress * Math.PI) * 0.16 * player.facing : 0;
    const digDip = player.digSwingTimer > 0 ? Math.sin(digProgress * Math.PI) * 2.5 : 0;
    ctx.translate(0, bob + digDip);
    ctx.rotate(digLean);
  }

  if (goldRushIntensity > 0 && !death) {
    const rushPulse = (0.6 + 0.4 * Math.sin(time * 12)) * goldRushIntensity;
    const auraGrad = ctx.createRadialGradient(0, -6, 6, 0, -4, 30);
    auraGrad.addColorStop(0, `rgba(254, 240, 138, ${(0.32 * rushPulse).toFixed(3)})`);
    auraGrad.addColorStop(0.6, `rgba(250, 204, 21, ${(0.18 * rushPulse).toFixed(3)})`);
    auraGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(0, -4, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  if (buffActive && !death) {
    ctx.strokeStyle = `rgba(250, 204, 21, ${0.45 + Math.sin(time * 18) * 0.25})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Body (coat & overalls)
  ctx.fillStyle = coatTint;
  ctx.beginPath();
  ctx.roundRect(-11, -5, 22, 22, 5);
  ctx.fill();

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-7, 2, 14, 15);

  if (handsUp) {
    ctx.strokeStyle = coatTint;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, -2);
    ctx.lineTo(-16, -16);
    ctx.moveTo(10, -2);
    ctx.lineTo(16, -16);
    ctx.stroke();
  }

  // Head
  ctx.fillStyle = headTint;
  ctx.beginPath();
  ctx.arc(0, -11, 9, 0, Math.PI * 2);
  ctx.fill();

  // Flashing Gold Vision eyes during Gold Rush (smoothly dims when nearing expiry)
  if (goldRushIntensity > 0 && !death) {
    const flash = (0.55 + 0.45 * Math.sin(time * 18)) * goldRushIntensity;
    const eyeCenterX = player.facing * 2.2;
    const eyeY = -12.6;
    const leftEyeX = eyeCenterX - 2.6;
    const rightEyeX = eyeCenterX + 2.6;

    // Warm glowing gold halo around Rick's eyes
    for (const ex of [leftEyeX, rightEyeX]) {
      const eyeGlow = ctx.createRadialGradient(ex, eyeY, 0.5, ex, eyeY, 7);
      eyeGlow.addColorStop(0, `rgba(254, 249, 195, ${(0.95 * flash).toFixed(3)})`);
      eyeGlow.addColorStop(0.45, `rgba(250, 204, 21, ${(0.65 * flash).toFixed(3)})`);
      eyeGlow.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = eyeGlow;
      ctx.beginPath();
      ctx.arc(ex, eyeY, 7, 0, Math.PI * 2);
      ctx.fill();

      // Solid flashing gold iris + bright white-gold pupil glint
      ctx.save();
      ctx.globalAlpha = 0.45 + 0.55 * goldRushIntensity;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(ex, eyeY, 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(ex, eyeY, 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Horizontal gold-vision flare streak on peak flash
    if (flash > 0.65) {
      const flareAlpha = Math.min(1, (flash - 0.65) / 0.35);
      ctx.save();
      ctx.globalAlpha = flareAlpha * 0.9 * goldRushIntensity;
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(eyeCenterX - 11, eyeY);
      ctx.lineTo(eyeCenterX + 11, eyeY);
      ctx.moveTo(leftEyeX, eyeY - 4.5);
      ctx.lineTo(leftEyeX, eyeY + 4.5);
      ctx.moveTo(rightEyeX, eyeY - 4.5);
      ctx.lineTo(rightEyeX, eyeY + 4.5);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Grizzled mustache
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-5 + player.facing * 2, -9, 10, 3);

  // Flat cap (on head unless blown off)
  if (drawHat) {
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(0, -17, 11, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(player.facing > 0 ? 0 : -11, -17, 11, 3);
  }

  // Tool: Jackhammer when upgrade is active, otherwise Rick's trusty shovel
  if (drawShovel && buffActive) {
    const isHammering = player.digSwingTimer > 0;
    const jitter = isHammering ? Math.sin(time * 95) * 2.4 : Math.sin(time * 28) * 0.7;
    const thrust = isHammering ? 5 + Math.abs(Math.sin(time * 80)) * 4 : 2;
    const toolRot = player.aimAngle - Math.PI / 2;
    const pivotX = Math.cos(player.aimAngle) * (6 + thrust + jitter);
    const pivotY = Math.sin(player.aimAngle) * (6 + thrust + jitter) + 2;

    if (!handsUp) {
      ctx.strokeStyle = coatTint;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(player.facing * 5, 1);
      ctx.lineTo(pivotX - Math.cos(player.aimAngle) * 3, pivotY - Math.sin(player.aimAngle) * 3);
      ctx.stroke();

      ctx.fillStyle = headTint;
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(toolRot);
    drawJackhammerSprite(ctx, isHammering, goldRushIntensity > 0);
    ctx.restore();
  } else if (drawShovel) {
    const isSwinging = player.digSwingTimer > 0;
    const p = isSwinging ? 1 - Math.min(1, player.digSwingTimer / 0.17) : 0;
    const dir = player.facing;

    let scoopOffset = 0;
    let thrust = 0;
    let hasDirtOnBlade = false;

    if (isSwinging) {
      if (p < 0.32) {
        // 1. Plunge shovel forward into the dirt
        const t = p / 0.32;
        thrust = t * 10;
        scoopOffset = -0.45 * dir * t;
      } else if (p < 0.78) {
        // 2. Scoop & lift through an arc
        const t = (p - 0.32) / 0.46;
        thrust = 10 - t * 4;
        scoopOffset = (-0.45 + t * 1.2) * dir;
        hasDirtOnBlade = t < 0.85;
      } else {
        // 3. Fling dirt and recover
        const t = (p - 0.78) / 0.22;
        thrust = 6 * (1 - t);
        scoopOffset = 0.75 * (1 - t) * dir;
      }
    }

    const activeAimAngle = player.aimAngle + scoopOffset;
    const shovelRot = activeAimAngle - Math.PI / 2;
    const pivotX = Math.cos(activeAimAngle) * (5 + thrust);
    const pivotY = Math.sin(activeAimAngle) * (5 + thrust) + 2;

    // Arm & hand gripping the shovel handle
    if (!handsUp) {
      ctx.strokeStyle = coatTint;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(dir * 5, 1);
      ctx.lineTo(pivotX - Math.cos(activeAimAngle) * 2, pivotY - Math.sin(activeAimAngle) * 2);
      ctx.stroke();

      ctx.fillStyle = headTint;
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(shovelRot);

    // Handle
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(0, 14);
    ctx.stroke();

    // Blade
    ctx.fillStyle = buffActive ? '#38bdf8' : '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(-6, 13);
    ctx.lineTo(6, 13);
    ctx.lineTo(0, 23);
    ctx.closePath();
    ctx.fill();

    // Dirt clump being scooped on blade
    if (hasDirtOnBlade) {
      ctx.fillStyle = '#784829';
      ctx.beginPath();
      ctx.arc(0, 17, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 180-degree motion swoosh arc during the scoop sweep
    if (isSwinging && p >= 0.25 && p <= 0.85) {
      ctx.strokeStyle = buffActive
        ? 'rgba(56, 189, 248, 0.5)'
        : 'rgba(251, 191, 36, 0.42)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 2, 26, player.aimAngle - Math.PI * 0.48, player.aimAngle + Math.PI * 0.48);
      ctx.stroke();
    }
  }

  ctx.restore();

  // Flying flat cap during dynamite blast
  if (death && death.cause === 'dynamite') {
    ctx.save();
    ctx.translate(
      WALL_WIDTH + death.originX + PLAYER_WIDTH / 2 + death.hatVx * death.timer,
      death.originY - cameraY + death.hatOffsetY
    );
    ctx.rotate(death.hatRot);
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawDeathOverlayEffects(
  ctx: CanvasRenderingContext2D,
  death: DeathSequence,
  player: PlayerState,
  cameraY: number
): void {
  const t = death.timer;
  const px = WALL_WIDTH + player.x + PLAYER_WIDTH / 2;
  const py = player.y - cameraY + PLAYER_HEIGHT / 2;

  if (death.cause === 'dynamite') {
    const ex = WALL_WIDTH + (death.impactX ?? death.originX + PLAYER_WIDTH / 2);
    const ey = (death.impactY ?? death.originY + PLAYER_HEIGHT / 2) - cameraY;
    if (t < 0.45) {
      const p = t / 0.45;
      ctx.strokeStyle = `rgba(251, 146, 60, ${1 - p})`;
      ctx.lineWidth = 6 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(ex, ey, 14 + p * 95, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = `rgba(254, 240, 138, ${(1 - p) * 0.7})`;
      ctx.beginPath();
      ctx.arc(ex, ey, 28 * (1 - p), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (death.cause === 'falling_rubble' || death.cause === 'cave_in') {
    // Pile of heavy rock/rubble slabs resting directly on Rick
    const crush = Math.min(1, t / 0.16);
    const dropY = py - 24 * (1 - crush);
    ctx.save();
    ctx.translate(px, dropY);
    const rocks = [
      { ox: -12, oy: 2, r: 12, c: '#64748b' },
      { ox: 10, oy: 3, r: 11, c: '#475569' },
      { ox: 0, oy: -4, r: 14, c: '#78716c' },
    ];
    for (const r of rocks) {
      ctx.fillStyle = r.c;
      ctx.beginPath();
      ctx.arc(r.ox, r.oy, r.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  } else if (death.cause === 'steam_pipe') {
    // Comic billowing steam puffs around Rick
    for (let i = 0; i < 4; i++) {
      const angle = i * 1.57 + t * 5;
      const dist = 14 + t * 24;
      ctx.fillStyle = `rgba(241, 245, 249, ${Math.max(0, 0.7 - t * 0.55)})`;
      ctx.beginPath();
      ctx.arc(px + Math.cos(angle) * dist, py + Math.sin(angle) * dist, 13, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (death.cause === 'spotlight') {
    // Muzzle flash streaks from above
    if (Math.sin(t * 28) > 0.25) {
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(px - 18, 12);
      ctx.lineTo(px - 10, py - 20);
      ctx.moveTo(px + 14, 12);
      ctx.lineTo(px + 8, py - 18);
      ctx.stroke();
    }
  }
}

function drawJackhammerSprite(
  ctx: CanvasRenderingContext2D,
  activeSpark: boolean,
  golden = false
): void {
  // T-handle grips
  ctx.fillStyle = golden ? '#b45309' : '#0f172a';
  ctx.fillRect(-9, -11, 18, 3.5);
  ctx.fillStyle = golden ? '#f59e0b' : '#334155';
  ctx.fillRect(-2, -9, 4, 4);

  // Pneumatic housing (gleaming 24k gold during Gold Rush)
  ctx.fillStyle = golden ? '#fde047' : '#facc15';
  ctx.beginPath();
  ctx.roundRect(-5, -5, 10, 15, 2.5);
  ctx.fill();
  ctx.strokeStyle = golden ? '#ca8a04' : '#a16207';
  ctx.lineWidth = golden ? 1.6 : 1.4;
  ctx.stroke();

  if (golden) {
    ctx.fillStyle = 'rgba(254, 249, 195, 0.72)';
    ctx.fillRect(-3.5, -4, 2.2, 13);
  }

  // Vents on casing
  ctx.fillStyle = golden ? '#a16207' : '#713f12';
  ctx.fillRect(-3, -1, 6, 2);
  ctx.fillRect(-3, 3, 6, 2);

  // Chuck & chisel bit (solid gold-plated during Gold Rush)
  ctx.fillStyle = golden ? '#eab308' : '#64748b';
  ctx.fillRect(-2.5, 10, 5, 3);
  ctx.fillStyle = golden ? '#fef08a' : '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(-2, 13);
  ctx.lineTo(2, 13);
  ctx.lineTo(0, 19);
  ctx.closePath();
  ctx.fill();

  if (activeSpark) {
    ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
    ctx.beginPath();
    ctx.arc(0, 19, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawDiscardedTools(ctx: CanvasRenderingContext2D, state: RenderState): void {
  for (const tool of state.discardedTools) {
    const alpha = Math.max(0, Math.min(1, tool.life / tool.maxLife));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(WALL_WIDTH + tool.x, tool.y - state.cameraY);
    ctx.rotate(tool.rot);
    drawJackhammerSprite(ctx, false);
    ctx.restore();
  }
}

function drawLanternAndDarkness(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  cameraY: number,
  darkness: number,
  flareActive: boolean,
  closingPressure: number,
  goldRushIntensity = 0
): void {
  const cx = WALL_WIDTH + player.x + PLAYER_WIDTH / 2;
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
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
}

function drawGoldVisionBeacons(
  ctx: CanvasRenderingContext2D,
  rows: Tile[][],
  fallingPickups: RenderState['fallingPickups'],
  firstRow: number,
  lastRow: number,
  cameraY: number,
  time: number,
  goldRushIntensity = 1
): void {
  for (let r = firstRow; r <= lastRow; r++) {
    const row = rows[r];
    if (!row) continue;
    const cy = r * TILE_SIZE - cameraY + TILE_SIZE / 2;

    for (let c = 0; c < GRID_COLS; c++) {
      const tile = row[c];
      if (!tile) continue;
      if (
        tile.type !== 'sharp_edge' &&
        tile.type !== 'lantern_flare' &&
        tile.type !== 'bore_bomb' &&
        tile.type !== 'loot'
      ) {
        continue;
      }
      const cx = WALL_WIDTH + c * TILE_SIZE + TILE_SIZE / 2;
      const pulse = (0.5 + 0.5 * Math.sin(time * 9 + r * 0.8 + c * 1.1)) * goldRushIntensity;
      const radius = tile.type === 'loot' ? 14 : 18;
      const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, radius);
      grad.addColorStop(0, `rgba(254, 249, 195, ${(0.34 * pulse).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(250, 204, 21, ${(0.18 * pulse).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const p of fallingPickups) {
    const cx = WALL_WIDTH + p.x;
    const cy = p.y - cameraY;
    if (cy < -30 || cy > CANVAS_HEIGHT + 30) continue;
    const pulse = (0.5 + 0.5 * Math.sin(time * 9 + p.x * 0.1)) * goldRushIntensity;
    const radius = p.type === 'loot' ? 14 : 18;
    const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, radius);
    grad.addColorStop(0, `rgba(254, 249, 195, ${(0.34 * pulse).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(250, 204, 21, ${(0.18 * pulse).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFallingPickups(
  ctx: CanvasRenderingContext2D,
  state: RenderState,
  goldRushIntensity: number
): void {
  const time = state.time;

  for (const p of state.fallingPickups) {
    const sx = WALL_WIDTH + p.x;
    const sy = p.y - state.cameraY;
    if (sy < -40 || sy > CANVAS_HEIGHT + 40) continue;

    const isGolden = goldRushIntensity > 0 || Boolean(p.goldRushBonus);
    const glowScale = goldRushIntensity > 0 ? goldRushIntensity : 1;

    ctx.save();
    ctx.translate(sx, sy);
    if (p.goldRushBonus && goldRushIntensity > 0) {
      ctx.globalAlpha = 0.52 + 0.48 * goldRushIntensity;
    }

    if (isGolden) {
      drawGoldVisionGlow(ctx, 0, 0, time, p.x + p.y, glowScale);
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
      ctx.fillStyle = isGolden ? '#fef08a' : '#38bdf8';
      ctx.fillRect(-4, -15, 8, 3);
      ctx.fillStyle = isGolden ? '#ca8a04' : '#b45309';
      ctx.beginPath();
      ctx.roundRect(-8, -12, 16, 5, 2.5);
      ctx.fill();
      ctx.fillStyle = isGolden ? '#facc15' : '#0284c7';
      ctx.beginPath();
      ctx.moveTo(-10, -7);
      ctx.lineTo(10, -7);
      ctx.lineTo(7, 8);
      ctx.lineTo(0, 13);
      ctx.lineTo(-7, 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = isGolden ? '#a16207' : '#0c4a6e';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = isGolden ? '#fef9c3' : '#f59e0b';
      ctx.fillRect(-9, -6, 18, 2.5);
      ctx.fillStyle = isGolden ? '#ffffff' : '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(-5, -1);
      ctx.lineTo(5, -1);
      ctx.lineTo(0, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#67e8f9';
      ctx.beginPath();
      ctx.ellipse(0, 11.5, 4.5, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

function drawSpotlightAndGangsters(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const rawOriginWorldY = Math.max(
    SURFACE_GROUND_ROW * TILE_SIZE,
    Math.max(state.cameraY, state.collapseY + 2)
  );
  const span = findTopDugOpeningSpan(state.rows, rawOriginWorldY, state.spotlightX);
  const originWorldY = span.openingY;
  const originScreenY = originWorldY - state.cameraY;

  const maxWobble = Math.max(0, Math.min(10, span.halfWidth - 8));
  const wobble = Math.sin(state.time * 3.4) * maxWobble;
  const clampedCenterX = Math.max(
    span.centerX - Math.max(0, span.halfWidth - 8),
    Math.min(span.centerX + Math.max(0, span.halfWidth - 8), state.spotlightX)
  );
  const beamWorldX = clampedCenterX + wobble;
  const beamX = WALL_WIDTH + beamWorldX;
  const blinded = state.flareBlindTimer > 0;
  const caught = state.phase === 'dying' && state.deathSequence?.cause === 'spotlight';

  if (!blinded) {
    const maxBeamDist = 340;
    const flicker = 0.82 + 0.18 * Math.sin(state.time * 27) * Math.cos(state.time * 11);
    const alertRatio = caught ? 1 : state.suspicion / 100;
    const r = Math.round(250 - alertRatio * 10);
    const g = Math.round(204 - alertRatio * 130);
    const b = Math.round(21 + alertRatio * 40);
    const peakAlpha = (caught ? 0.56 : 0.36) * flicker;

    const rayCount = 24;
    const topHalf = Math.min(16, Math.max(5, span.halfWidth - 2));
    const botHalf = 78;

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

      const xTop0 = WALL_WIDTH + rawTopX[i] - 0.5;
      const xTop1 = WALL_WIDTH + rawTopX[i + 1] + 0.5;
      const xBot0 = WALL_WIDTH + rawBotX[i] - 0.5;
      const xBot1 = WALL_WIDTH + rawBotX[i + 1] + 0.5;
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
      const poolX = WALL_WIDTH + rawBotX[midIdx];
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
    drawMobSpeechBubble(ctx, state.mobBark, beamX, originScreenY);
  } else if (blinded) {
    const gy = Math.max(18, originScreenY + 12);
    const gx1 = Math.max(WALL_WIDTH + 32, Math.min(CANVAS_WIDTH - WALL_WIDTH - 32, beamX));
    ctx.fillStyle = '#fb923c';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BLINDED!', gx1, gy);
  }
}

function drawMobSpeechBubble(
  ctx: CanvasRenderingContext2D,
  bark: MobBark,
  beamX: number,
  originScreenY: number
): void {
  const alpha = Math.min(1, bark.timer * 2.5, (bark.maxTimer - bark.timer) * 6 + 0.25);
  if (alpha <= 0.02) return;

  const accent =
    bark.tone === 'blinded' ? '#fb923c' : bark.tone === 'alert' ? '#ef4444' : '#fbbf24';

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = 'bold 11px "Segoe UI", system-ui, sans-serif';
  const textWidth = ctx.measureText(bark.text).width;
  const boxW = Math.min(CANVAS_WIDTH - WALL_WIDTH * 2 - 12, textWidth + 22);
  const boxH = 26;
  const halfW = boxW / 2;

  const bubbleX = Math.max(
    WALL_WIDTH + halfW + 6,
    Math.min(CANVAS_WIDTH - WALL_WIDTH - halfW - 6, beamX)
  );
  const bubbleY = Math.max(46, Math.min(180, originScreenY + 26));
  const tailTipX = Math.max(bubbleX - halfW + 14, Math.min(bubbleX + halfW - 14, beamX));

  // Speech bubble box
  ctx.fillStyle = 'rgba(11, 15, 24, 0.92)';
  ctx.beginPath();
  ctx.roundRect(bubbleX - halfW, bubbleY, boxW, boxH, 7);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Comic pointer tail toward the light above
  ctx.fillStyle = 'rgba(11, 15, 24, 0.92)';
  ctx.beginPath();
  ctx.moveTo(tailTipX - 6, bubbleY + 1);
  ctx.lineTo(tailTipX, bubbleY - 8);
  ctx.lineTo(tailTipX + 6, bubbleY + 1);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.beginPath();
  ctx.moveTo(tailTipX - 6, bubbleY);
  ctx.lineTo(tailTipX, bubbleY - 8);
  ctx.lineTo(tailTipX + 6, bubbleY);
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.fillText(bark.text, bubbleX, bubbleY + 17);
  ctx.restore();
}

function drawFlareEffects(ctx: CanvasRenderingContext2D, state: RenderState): void {
  // 1. Blazing flare projectiles rocketing upward toward the light
  for (const flare of state.activeFlares) {
    const fx = WALL_WIDTH + flare.x;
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
    const bx = WALL_WIDTH + burst.x;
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

function drawBoreBlasts(ctx: CanvasRenderingContext2D, state: RenderState): void {
  for (const blast of state.boreBlasts) {
    const p = Math.min(1, blast.timer / blast.duration);
    const alpha = Math.max(0, 1 - p);
    const sx = WALL_WIDTH + blast.x;
    const sy = blast.y - state.cameraY + 6;
    const depth = 32 + p * TILE_SIZE * 4.55;
    const spread = 32 + p * TILE_SIZE * 2.35;

    ctx.save();

    // Downward V-shaped shockwave cone (never above the bomb!)
    const grad = ctx.createLinearGradient(sx, sy, sx, sy + depth);
    if (blast.golden) {
      grad.addColorStop(0, `rgba(254, 249, 195, ${(0.88 * alpha).toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(250, 204, 21, ${(0.52 * alpha).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    } else {
      grad.addColorStop(0, `rgba(224, 242, 254, ${(0.9 * alpha).toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(56, 189, 248, ${(0.55 * alpha).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sx - 16, sy);
    ctx.lineTo(sx + 16, sy);
    ctx.lineTo(sx + spread, sy + depth);
    ctx.lineTo(sx, sy + depth + 22);
    ctx.lineTo(sx - spread, sy + depth);
    ctx.closePath();
    ctx.fill();

    // Expanding downward seismic wave arcs
    ctx.strokeStyle = blast.golden
      ? `rgba(254, 240, 138, ${(0.92 * alpha).toFixed(3)})`
      : `rgba(103, 232, 249, ${(0.92 * alpha).toFixed(3)})`;
    ctx.lineWidth = 3.2 * (1 - p * 0.5);
    for (let ring = 0; ring < 3; ring++) {
      const rp = Math.max(0, p - ring * 0.12);
      if (rp <= 0) continue;
      const rRadius = 18 + rp * TILE_SIZE * 3.5;
      ctx.beginPath();
      ctx.arc(sx, sy, rRadius, Math.PI * 0.14, Math.PI * 0.86);
      ctx.stroke();
    }

    ctx.restore();
  }
}

function drawTntBlasts(ctx: CanvasRenderingContext2D, state: RenderState): void {
  for (const blast of state.tntBlasts) {
    const p = Math.min(1, blast.timer / blast.duration);
    const alpha = Math.max(0, 1 - p);
    const sx = WALL_WIDTH + blast.x;
    const sy = blast.y - state.cameraY;
    const maxR = TILE_SIZE * 2.25;
    const r = 16 + p * (maxR - 16);

    ctx.save();
    const grad = ctx.createRadialGradient(sx, sy, 4, sx, sy, r);
    grad.addColorStop(0, `rgba(254, 249, 195, ${(0.75 * alpha).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(249, 115, 22, ${(0.45 * alpha).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(251, 146, 60, ${(0.92 * alpha).toFixed(3)})`;
    ctx.lineWidth = 4.5 * (1 - p * 0.65);
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawRicochetBullets(ctx: CanvasRenderingContext2D, state: RenderState): void {
  for (const b of state.ricochetBullets) {
    const p = Math.min(1, b.timer / b.duration);
    const sx = WALL_WIDTH + b.startX;
    const sy = b.startY - state.cameraY;
    const hx = WALL_WIDTH + b.hitX;
    const hy = b.hitY - state.cameraY;
    const ex = WALL_WIDTH + b.endX;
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

function drawCollapseCeiling(ctx: CanvasRenderingContext2D, screenCollapseY: number, time: number): void {
  if (screenCollapseY < -10) {
    ctx.fillStyle = 'rgba(220, 38, 38, 0.25)';
    ctx.fillRect(WALL_WIDTH, 0, GRID_COLS * TILE_SIZE, 6);
    return;
  }

  const h = Math.max(0, screenCollapseY);
  ctx.fillStyle = '#1c1512';
  ctx.fillRect(WALL_WIDTH, 0, GRID_COLS * TILE_SIZE, h);

  ctx.fillStyle = '#36271e';
  ctx.beginPath();
  ctx.moveTo(WALL_WIDTH, h - 10);
  for (let i = 0; i <= 12; i++) {
    const px = WALL_WIDTH + (i / 12) * (GRID_COLS * TILE_SIZE);
    const py = h + Math.sin(i * 2.1 + time * 10) * 6;
    ctx.lineTo(px, py);
  }
  ctx.lineTo(CANVAS_WIDTH - WALL_WIDTH, 0);
  ctx.lineTo(WALL_WIDTH, 0);
  ctx.closePath();
  ctx.fill();
}
