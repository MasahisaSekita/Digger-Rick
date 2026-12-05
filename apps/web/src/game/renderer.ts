import {
  canRenderEmptyDecor,
  drawObsidianTile,
  drawSolidEarthDecor,
  drawTileDecor,
  hashTileDecor,
} from './tileDecor';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CHECKPOINT_INTERVAL_ROWS,
  DEPTH_BAR_WIDTH,
  GRID_COLS,
  HANGOVER_DURATION,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  SHOCK_RADIUS_PX,
  STRATA_CONFIG,
  SUB_FULL_MASK,
  SUB_RES,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
  getEnlightenedChainTier,
  getStratumForDepth,
} from './constants';
import {
  castSpotlightRayY,
  findTopDugOpeningSpan,
  getSteamJetReachPx,
  getSteamPipeActiveDirections,
  isBuriedCollectible,
  isBuriedInStratum,
  isEarthTileType,
  isMergeableEarth,
  isSolidTile,
  isSubCellSolid,
} from './generator';
import type {
  AimTarget,
  DeathSequence,
  EarthTileType,
  MobBark,
  PlayerState,
  RenderState,
  StratumId,
  Tile,
  ZoneSegment,
} from './types';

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
  return isSubCellSolid(rows, subRow, subCol, true);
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

const scratchNeighborMask: NeighborMask = {
  top: false,
  bottom: false,
  left: false,
  right: false,
  topType: undefined,
  bottomType: undefined,
  leftType: undefined,
  rightType: undefined,
};

function getNeighborMask(rows: Tile[][], r: number, c: number): NeighborMask {
  const topTile = rows[r - 1]?.[c];
  const botTile = rows[r + 1]?.[c];
  const leftTile = c > 0 ? rows[r]?.[c - 1] : undefined;
  const rightTile = c < GRID_COLS - 1 ? rows[r]?.[c + 1] : undefined;

  scratchNeighborMask.top = hasEdgeFillForCell(rows, r - 1, c, 0xf000);
  scratchNeighborMask.bottom = hasEdgeFillForCell(rows, r + 1, c, 0x000f);
  scratchNeighborMask.left = c === 0 ? true : hasEdgeFillForCell(rows, r, c - 1, 0x8888);
  scratchNeighborMask.right = c === GRID_COLS - 1 ? true : hasEdgeFillForCell(rows, r, c + 1, 0x1111);
  scratchNeighborMask.topType = topTile?.type;
  scratchNeighborMask.bottomType = botTile?.type;
  scratchNeighborMask.leftType = leftTile?.type;
  scratchNeighborMask.rightType = rightTile?.type;
  return scratchNeighborMask;
}

const TERRAIN_CHUNK_ROWS = 2;
const TERRAIN_CHUNK_COLS = 8;
const TERRAIN_CHUNK_PAD = 6;
const MAX_TERRAIN_CHUNKS = 64;

const TILE_TYPE_CODE: Record<Tile['type'], number> = {
  empty: 1,
  dirt: 2,
  clay: 3,
  rock: 4,
  ruin_stone: 5,
  moss_earth: 6,
  hellstone: 7,
  boulder: 8,
  root: 9,
  coffin: 10,
  gravel: 11,
  dynamite: 12,
  crypt_brick: 13,
  pipe: 14,
  steam_pipe: 15,
  escape_hatch: 16,
  loot: 17,
  sharp_edge: 18,
  lantern_flare: 19,
  bore_bomb: 20,
  moonshine: 21,
  mushroom: 22,
  bounce_cap: 23,
  tar_oil: 24,
  shock_relic: 25,
};

interface TerrainChunkEntry {
  chunkKey: number;
  rowsSpan: number;
  colsSpan: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  h1: number;
  h2: number;
  lastUsedFrame: number;
}

const TERRAIN_CHUNK_CACHE = new Map<number, TerrainChunkEntry>();
let cachedTerrainRowsRef: Tile[][] | null = null;
let terrainChunkFrame = 0;

function isStaticTerrainTile(tile: Tile): boolean {
  switch (tile.type) {
    case 'empty':
    case 'dirt':
    case 'clay':
    case 'rock':
    case 'ruin_stone':
    case 'moss_earth':
    case 'hellstone':
    case 'boulder':
    case 'root':
    case 'coffin':
    case 'crypt_brick':
    case 'pipe':
    case 'escape_hatch':
      return true;
    case 'gravel':
    case 'dynamite':
      return tile.fuseTimer === undefined;
    default:
      return false;
  }
}

let terrainHashOut1 = 0;
let terrainHashOut2 = 0;

function computeTerrainRegionHash(
  rows: Tile[][],
  rFrom: number,
  rTo: number,
  cFrom: number,
  cTo: number
): void {
  let h1 = 2166136261;
  let h2 = 0x811c9dc5;
  for (let r = rFrom; r <= rTo; r++) {
    const row = r >= 0 && r < rows.length ? rows[r] : undefined;
    if (!row) {
      h1 = Math.imul(h1 ^ (0x9e3779b9 + r), 16777619);
      h2 = Math.imul(h2 ^ 0x85ebca6b, 2246822519);
      continue;
    }
    for (let c = cFrom; c <= cTo; c++) {
      const t = row[c];
      if (!t) continue;
      const code = TILE_TYPE_CODE[t.type] ?? 0;
      const mask = t.subMask ?? SUB_FULL_MASK;
      const flags =
        (t.playerDug ? 1 : 0) |
        (t.fuseTimer !== undefined ? 2 : 0) |
        (t.hp < t.maxHp ? 4 : 0);
      const decorCode = hashTileDecor(t.decor, t.decorFlip);
      const val1 = (code << 20) | ((t.variant & 0xf) << 16) | (mask & 0xffff);
      const val2 =
        (decorCode << 22) | (flags << 18) | (code << 10) | (mask ^ ((t.variant & 0xff) * 131));
      h1 = Math.imul(h1 ^ val1, 16777619);
      h2 = Math.imul(h2 ^ val2, 2246822519);
    }
  }
  terrainHashOut1 = h1 | 0;
  terrainHashOut2 = h2 | 0;
}

function getOrBakeTerrainChunk(
  rows: Tile[][],
  chunkRow: number,
  chunkCol: number
): TerrainChunkEntry | null {
  if (typeof document === 'undefined') return null;
  if (cachedTerrainRowsRef !== rows) {
    TERRAIN_CHUNK_CACHE.clear();
    cachedTerrainRowsRef = rows;
  }

  const rStart = chunkRow * TERRAIN_CHUNK_ROWS;
  if (rStart < 0 || rStart >= rows.length) return null;
  const rEnd = Math.min(rows.length - 1, rStart + TERRAIN_CHUNK_ROWS - 1);
  const cStart = chunkCol * TERRAIN_CHUNK_COLS;
  if (cStart < 0 || cStart >= GRID_COLS) return null;
  const cEnd = Math.min(GRID_COLS - 1, cStart + TERRAIN_CHUNK_COLS - 1);

  const rowsSpan = rEnd - rStart + 1;
  const colsSpan = cEnd - cStart + 1;
  const neededWidth = colsSpan * TILE_SIZE + TERRAIN_CHUNK_PAD * 2;
  const neededHeight = rowsSpan * TILE_SIZE + TERRAIN_CHUNK_PAD * 2;
  const chunkKey = chunkRow * 8 + chunkCol;

  computeTerrainRegionHash(
    rows,
    rStart - 1,
    rEnd + 1,
    Math.max(0, cStart - 1),
    Math.min(GRID_COLS - 1, cEnd + 1)
  );
  const h1 = terrainHashOut1;
  const h2 = terrainHashOut2;

  let entry = TERRAIN_CHUNK_CACHE.get(chunkKey);
  let dirty =
    !entry ||
    entry.rowsSpan !== rowsSpan ||
    entry.colsSpan !== colsSpan ||
    entry.canvas.width !== neededWidth ||
    entry.canvas.height !== neededHeight ||
    entry.h1 !== h1 ||
    entry.h2 !== h2;

  if (!entry) {
    if (TERRAIN_CHUNK_CACHE.size >= MAX_TERRAIN_CHUNKS) {
      let oldestKey = -1;
      let oldestFrame = Infinity;
      for (const [k, v] of TERRAIN_CHUNK_CACHE) {
        if (v.lastUsedFrame < oldestFrame) {
          oldestFrame = v.lastUsedFrame;
          oldestKey = k;
        }
      }
      if (oldestKey !== -1) {
        TERRAIN_CHUNK_CACHE.delete(oldestKey);
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = neededWidth;
    canvas.height = neededHeight;
    const cctx = canvas.getContext('2d');
    if (!cctx) return null;
    entry = {
      chunkKey,
      rowsSpan,
      colsSpan,
      canvas,
      ctx: cctx,
      h1,
      h2,
      lastUsedFrame: terrainChunkFrame,
    };
    TERRAIN_CHUNK_CACHE.set(chunkKey, entry);
    dirty = true;
  } else {
    if (entry.canvas.width !== neededWidth) {
      entry.canvas.width = neededWidth;
      dirty = true;
    }
    if (entry.canvas.height !== neededHeight) {
      entry.canvas.height = neededHeight;
      dirty = true;
    }
  }

  entry.lastUsedFrame = terrainChunkFrame;
  if (!dirty) return entry;

  entry.rowsSpan = rowsSpan;
  entry.colsSpan = colsSpan;
  entry.h1 = h1;
  entry.h2 = h2;

  const cctx = entry.ctx;
  cctx.setTransform(1, 0, 0, 1, 0, 0);
  cctx.globalAlpha = 1;
  cctx.clearRect(0, 0, neededWidth, neededHeight);

  for (let r = rStart; r <= rEnd; r++) {
    const row = rows[r];
    if (!row) continue;
    const localY = TERRAIN_CHUNK_PAD + (r - rStart) * TILE_SIZE;
    for (let c = cStart; c <= cEnd; c++) {
      const tile = row[c];
      if (!tile || !isStaticTerrainTile(tile)) continue;
      const localX = TERRAIN_CHUNK_PAD + (c - cStart) * TILE_SIZE;
      const neighbors = getNeighborMask(rows, r, c);
      drawTile(cctx, rows, r, c, tile, localX, localY, 0, neighbors, 0);
    }
  }

  return entry;
}

let cachedNauseaBuffer: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;

function getViewHeight(ctx: CanvasRenderingContext2D): number {
  return ctx.canvas?.height || CANVAS_HEIGHT;
}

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

    let zoom = 1;
    let sx = 1;
    let sy = 1;
    let tilt = 0;
    let skewX = 0;
    let skewY = 0;
    let panX = 0;
    let panY = 0;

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
    const cx = CANVAS_WIDTH / 2;
    const cy = viewHeight / 2;
    ctx.save();
    ctx.fillStyle = `rgba(132, 204, 22, ${(0.14 * pukeIntensity).toFixed(3)})`;
    ctx.fillRect(0, 0, CANVAS_WIDTH, viewHeight);
    const vig = ctx.createRadialGradient(cx, cy, CANVAS_WIDTH * 0.22, cx, cy, viewHeight * 0.68);
    vig.addColorStop(0, 'rgba(101, 163, 13, 0)');
    vig.addColorStop(1, `rgba(101, 163, 13, ${(0.26 * pukeIntensity).toFixed(3)})`);
    ctx.fillStyle = vig;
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

  terrainChunkFrame++;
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
        goldRushIntensity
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
    ctx.roundRect(px - 86, py - 18, 172, 26, 6);
    ctx.fill();
    ctx.fillStyle = '#06281e';
    ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PRESS [E] TO ESCAPE!', px, py - 1);
    ctx.restore();
  }
}

function drawGraveyardSurface(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const { cameraX, cameraY, time } = state;
  const surfaceY = SURFACE_GROUND_ROW * TILE_SIZE - cameraY;
  if (surfaceY <= 0) return;

  const skyGrad = ctx.createLinearGradient(0, 0, 0, surfaceY);
  skyGrad.addColorStop(0, '#070b14');
  skyGrad.addColorStop(1, '#141d2e');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, surfaceY);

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
    const beamGrad = ctx.createLinearGradient(beamStartX, surfaceY - 34, graveScreenX, surfaceY + 8);
    beamGrad.addColorStop(0, 'rgba(250, 204, 21, 0.34)');
    beamGrad.addColorStop(1, 'rgba(250, 204, 21, 0.04)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(beamStartX, surfaceY - 34);
    ctx.lineTo(graveScreenX + 44, surfaceY + 2);
    ctx.lineTo(graveScreenX - 36, surfaceY + 4);
    ctx.closePath();
    ctx.fill();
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
    const bx = Math.max(DEPTH_BAR_WIDTH + 96, Math.min(CANVAS_WIDTH - 96, leftMobX + 7));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.beginPath();
    ctx.roundRect(bx - 92, surfaceY - 82, 184, 22, 6);
    ctx.fill();
    ctx.fillStyle = barkColor;
    ctx.font = 'bold 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(bark, bx, surfaceY - 67);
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

function drawWorldBoundaryWalls(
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

let activeVistaStratum: StratumId | null = null;
let prevVistaStratum: StratumId | null = null;
let vistaTransitionStart = -1;
let activeVistaViewHeight = CANVAS_HEIGHT;
const VISTA_CROSSFADE_SEC = 0.75;

function drawLayerVista(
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
  ctx.beginPath();
  ctx.rect(0, vistaTopY, CANVAS_WIDTH, vh - vistaTopY);
  ctx.clip();

  if (prevVistaStratum !== null && blend < 1) {
    drawSingleLayerVista(ctx, prevVistaStratum, state.cameraX, state.cameraY, state.time, 1 - blend);
  }
  drawSingleLayerVista(ctx, activeVistaStratum, state.cameraX, state.cameraY, state.time, blend);

  // Soft transition shadow right beneath surface grass so dirt vista emerges naturally
  if (vistaTopY > 0 && vistaTopY < vh) {
    const fadeGrad = ctx.createLinearGradient(0, vistaTopY, 0, vistaTopY + 30);
    fadeGrad.addColorStop(0, 'rgba(8, 6, 6, 0.78)');
    fadeGrad.addColorStop(1, 'rgba(8, 6, 6, 0)');
    ctx.fillStyle = fadeGrad;
    ctx.fillRect(0, vistaTopY, CANVAS_WIDTH, 30);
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

const DEPTH_GAUGE_THEMES: Record<
  'surface' | StratumId,
  {
    bgLeft: string;
    bgRight: string;
    accent: string;
    accentSoft: string;
    headerBg: string;
    headerText: string;
    majorTick: string;
    majorText: string;
    minorTick: string;
    seamColor: string;
  }
> = {
  surface: {
    bgLeft: 'rgba(9, 13, 24, 0.94)',
    bgRight: 'rgba(15, 22, 38, 0.86)',
    accent: '#475569',
    accentSoft: 'rgba(148, 163, 184, 0.25)',
    headerBg: 'rgba(15, 23, 42, 0.96)',
    headerText: '#cbd5e1',
    majorTick: '#64748b',
    majorText: '#94a3b8',
    minorTick: 'rgba(100, 116, 139, 0.45)',
    seamColor: '#64748b',
  },
  topsoil: {
    bgLeft: 'rgba(30, 19, 12, 0.95)',
    bgRight: 'rgba(50, 31, 19, 0.88)',
    accent: '#9a5b32',
    accentSoft: 'rgba(154, 91, 50, 0.34)',
    headerBg: 'rgba(36, 22, 13, 0.97)',
    headerText: '#e6b88a',
    majorTick: '#a16236',
    majorText: '#d6b08c',
    minorTick: 'rgba(180, 132, 92, 0.42)',
    seamColor: '#b46936',
  },
  clay_mains: {
    bgLeft: 'rgba(46, 18, 10, 0.95)',
    bgRight: 'rgba(74, 29, 16, 0.88)',
    accent: '#c85a32',
    accentSoft: 'rgba(200, 90, 50, 0.34)',
    headerBg: 'rgba(52, 20, 11, 0.97)',
    headerText: '#f4a987',
    majorTick: '#c25934',
    majorText: '#ebb093',
    minorTick: 'rgba(217, 132, 96, 0.42)',
    seamColor: '#ea7c4e',
  },
  crypts: {
    bgLeft: 'rgba(14, 21, 33, 0.95)',
    bgRight: 'rgba(25, 36, 54, 0.89)',
    accent: '#64748b',
    accentSoft: 'rgba(148, 163, 184, 0.32)',
    headerBg: 'rgba(17, 25, 39, 0.97)',
    headerText: '#bfdbfe',
    majorTick: '#64748b',
    majorText: '#b6c9e0',
    minorTick: 'rgba(148, 163, 184, 0.4)',
    seamColor: '#94a3b8',
  },
  bedrock: {
    bgLeft: 'rgba(14, 10, 24, 0.96)',
    bgRight: 'rgba(28, 19, 46, 0.9)',
    accent: '#7c3aed',
    accentSoft: 'rgba(139, 92, 246, 0.35)',
    headerBg: 'rgba(18, 12, 31, 0.97)',
    headerText: '#d8b4fe',
    majorTick: '#7c3aed',
    majorText: '#c4b5fd',
    minorTick: 'rgba(167, 139, 250, 0.42)',
    seamColor: '#a855f7',
  },
  ancient_ruins: {
    bgLeft: 'rgba(28, 20, 8, 0.96)',
    bgRight: 'rgba(54, 38, 14, 0.9)',
    accent: '#ca8a04',
    accentSoft: 'rgba(234, 179, 8, 0.36)',
    headerBg: 'rgba(34, 24, 9, 0.97)',
    headerText: '#fde047',
    majorTick: '#eab308',
    majorText: '#fde68a',
    minorTick: 'rgba(250, 204, 21, 0.42)',
    seamColor: '#facc15',
  },
  hollow_earth: {
    bgLeft: 'rgba(6, 26, 28, 0.95)',
    bgRight: 'rgba(12, 48, 50, 0.89)',
    accent: '#14b8a6',
    accentSoft: 'rgba(45, 212, 191, 0.36)',
    headerBg: 'rgba(7, 32, 34, 0.97)',
    headerText: '#5eead4',
    majorTick: '#2dd4bf',
    majorText: '#99f6e4',
    minorTick: 'rgba(94, 234, 212, 0.42)',
    seamColor: '#2dd4bf',
  },
  infernal_core: {
    bgLeft: 'rgba(28, 7, 7, 0.96)',
    bgRight: 'rgba(56, 13, 12, 0.9)',
    accent: '#dc2626',
    accentSoft: 'rgba(248, 113, 113, 0.38)',
    headerBg: 'rgba(36, 9, 9, 0.97)',
    headerText: '#fca5a5',
    majorTick: '#ef4444',
    majorText: '#fecaca',
    minorTick: 'rgba(248, 113, 113, 0.42)',
    seamColor: '#f97316',
  },
};

const FALLBACK_DEPTH_SEGMENTS: readonly ZoneSegment[] = [
  { id: 'topsoil', minDepth: 0, maxDepth: 60 },
  { id: 'clay_mains', minDepth: 60, maxDepth: 160 },
  { id: 'crypts', minDepth: 160, maxDepth: 300 },
  { id: 'bedrock', minDepth: 300, maxDepth: 460 },
  { id: 'ancient_ruins', minDepth: 460, maxDepth: 660 },
  { id: 'hollow_earth', minDepth: 660, maxDepth: 880 },
  { id: 'infernal_core', minDepth: 880, maxDepth: 100000 },
];

const DEPTH_GAUGE_GRAD_CACHE = new WeakMap<
  CanvasRenderingContext2D,
  Map<string, CanvasGradient>
>();

function getDepthGaugeGradient(
  ctx: CanvasRenderingContext2D,
  id: keyof typeof DEPTH_GAUGE_THEMES,
  w: number
): CanvasGradient {
  let map = DEPTH_GAUGE_GRAD_CACHE.get(ctx);
  if (!map) {
    map = new Map();
    DEPTH_GAUGE_GRAD_CACHE.set(ctx, map);
  }
  const key = `${id}|${w}`;
  let grad = map.get(key);
  if (!grad) {
    const theme = DEPTH_GAUGE_THEMES[id];
    grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, theme.bgLeft);
    grad.addColorStop(1, theme.bgRight);
    map.set(key, grad);
  }
  return grad;
}

function drawDepthGaugeFixture(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const vh = state.viewHeight || getViewHeight(ctx);
  const w = DEPTH_BAR_WIDTH;
  const zeroOffset = SURFACE_GROUND_ROW - 1;
  const currentStratum = getStratumForDepth(state.depthMeters, state.zoneSegments);
  const activeTheme = DEPTH_GAUGE_THEMES[currentStratum];

  ctx.save();

  // Base fallback rail fill
  ctx.fillStyle = activeTheme.bgLeft;
  ctx.fillRect(0, 0, w, vh);

  // Clip scrolling geological stratum bands & ticks strictly below the header
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 25, w, vh - 25);
  ctx.clip();

  // Draw themed stratum bands aligned to dynamic seeded zoneSegments (including deep cycles)
  const depthToY = (m: number) => (m + zeroOffset) * TILE_SIZE - state.cameraY;
  const worldSegments =
    state.zoneSegments && state.zoneSegments.length > 0 ? state.zoneSegments : FALLBACK_DEPTH_SEGMENTS;
  const bands: Array<{
    id: keyof typeof DEPTH_GAUGE_THEMES;
    minM: number;
    maxM: number;
  }> = [{ id: 'surface', minM: -20, maxM: 0 }];
  for (let i = 0; i < worldSegments.length; i++) {
    const seg = worldSegments[i];
    bands.push({
      id: seg.id,
      minM: seg.minDepth,
      maxM: i === worldSegments.length - 1 ? Math.max(seg.maxDepth, 100000) : seg.maxDepth,
    });
  }

  for (const band of bands) {
    const rawTop = depthToY(band.minM);
    const rawBot = depthToY(band.maxM);
    const topY = Math.max(25, rawTop);
    const botY = Math.min(vh, rawBot);
    if (botY <= topY) continue;

    const theme = DEPTH_GAUGE_THEMES[band.id];
    ctx.fillStyle = getDepthGaugeGradient(ctx, band.id, w);
    ctx.fillRect(0, topY, w - 1, botY - topY);

    // Themed left edge accent stripe
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, topY, 3, botY - topY);

    // Subtle thematic texture detail along the left accent strip
    const patternStartM = Math.max(band.minM, Math.floor((state.cameraY / TILE_SIZE - zeroOffset) / 2) * 2);
    const patternEndM = Math.min(band.maxM, Math.ceil(((state.cameraY + vh) / TILE_SIZE - zeroOffset) / 2) * 2);
    if (band.id === 'topsoil') {
      ctx.fillStyle = 'rgba(20, 11, 6, 0.45)';
      for (let m = patternStartM; m <= patternEndM; m += 2) {
        const py = depthToY(m) + 12;
        if (py < topY || py > botY) continue;
        ctx.fillRect(5 + ((m * 7) % 10), py, 3, 2);
      }
    } else if (band.id === 'clay_mains') {
      ctx.fillStyle = '#fbbf24';
      for (let m = patternStartM; m <= patternEndM; m += 4) {
        const py = depthToY(m) + 6;
        if (py < topY || py > botY) continue;
        ctx.fillRect(0.5, py, 2, 2);
      }
    } else if (band.id === 'crypts') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      for (let m = patternStartM; m <= patternEndM; m += 2) {
        const py = depthToY(m);
        if (py < topY || py > botY) continue;
        ctx.fillRect(0, py, 4, 1.2);
      }
    } else if (band.id === 'bedrock') {
      ctx.fillStyle = 'rgba(196, 181, 253, 0.35)';
      for (let m = patternStartM; m <= patternEndM; m += 3) {
        const py = depthToY(m) + 8;
        if (py < topY || py > botY) continue;
        ctx.fillRect(0, py, 3, 1.5);
        ctx.fillRect(3, py + 2, 3, 1);
      }
    } else if (band.id === 'ancient_ruins') {
      // Gold rune notches along the left temple accent bar
      ctx.fillStyle = 'rgba(250, 204, 21, 0.68)';
      for (let m = patternStartM; m <= patternEndM; m += 3) {
        const py = depthToY(m) + 6;
        if (py < topY || py > botY) continue;
        ctx.fillRect(0.5, py, 3, 2);
        ctx.fillRect(4, py + 3, 2, 2);
      }
    } else if (band.id === 'hollow_earth') {
      // Glowing bioluminescent cyan spore dots along the gauge edge
      ctx.fillStyle = 'rgba(94, 234, 212, 0.75)';
      for (let m = patternStartM; m <= patternEndM; m += 3) {
        const py = depthToY(m) + 10;
        if (py < topY || py > botY) continue;
        ctx.fillRect(4 + ((m * 5) % 9), py, 2, 2);
      }
    } else if (band.id === 'infernal_core') {
      // Glowing ember dashes along the scorched rail edge
      ctx.fillStyle = 'rgba(251, 146, 60, 0.78)';
      for (let m = patternStartM; m <= patternEndM; m += 2) {
        const py = depthToY(m) + 7;
        if (py < topY || py > botY) continue;
        ctx.fillRect(0.5, py, 3.5, 1.6);
      }
    }

    // Crisp stratum transition divider line
    if (band.minM >= 0 && rawTop >= 25 && rawTop <= vh) {
      ctx.fillStyle = theme.seamColor;
      ctx.fillRect(0, rawTop - 1, w - 1, 2);
    }
  }

  // Subtle right hairline border + inner ruler spine tinted to active stratum
  ctx.fillStyle = activeTheme.accentSoft;
  ctx.fillRect(w - 6, 25, 1, vh - 25);

  const firstTick = Math.max(0, Math.floor((state.cameraY / TILE_SIZE - zeroOffset) / 5) * 5);
  const lastTick = Math.ceil(((state.cameraY + vh) / TILE_SIZE - zeroOffset) / 5) * 5;

  ctx.font = 'bold 9.5px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'right';

  for (let m = firstTick; m <= lastTick; m += 5) {
    const y = depthToY(m);
    if (y < 24 || y > vh + 10) continue;

    const tickTheme = DEPTH_GAUGE_THEMES[getStratumForDepth(m, state.zoneSegments)];
    const isCheckpoint = m > 0 && m % CHECKPOINT_INTERVAL_ROWS === 0;
    const isStratum = m > 0 && worldSegments.some((seg) => seg.minDepth === m);
    const isMajor = m % 10 === 0;

    if (isCheckpoint) {
      ctx.fillStyle = '#34d399';
      ctx.fillRect(w - 11, y - 1, 10, 2.5);
      ctx.fillText(`${m}m`, w - 13, y + 3.5);
    } else if (isMajor) {
      ctx.fillStyle = isStratum ? '#fbbf24' : tickTheme.majorTick;
      ctx.fillRect(w - 9, y - 0.5, 8, 1.5);
      ctx.fillStyle = isStratum ? '#fbbf24' : tickTheme.majorText;
      ctx.fillText(`${m}m`, w - 11, y + 3.5);
    } else {
      ctx.fillStyle = tickTheme.minorTick;
      ctx.fillRect(w - 6, y, 5, 1);
    }
  }

  // Personal Best record tick on the left depth rail
  if (state.bestDepthMeters >= 20) {
    const pbY = depthToY(state.bestDepthMeters);
    if (pbY >= 24 && pbY <= vh + 10) {
      ctx.fillStyle = state.passedBestDepth ? '#34d399' : '#facc15';
      ctx.fillRect(2, pbY - 1, w - 3, 2);
      ctx.font = 'bold 8px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText('PB', w - 5, pbY - 3);
    }
  }

  // Mob hit-squad pursuit line marker on the depth gauge once alerted
  if (state.mobAlerted) {
    const cy = Math.max(29, Math.min(vh - 8, state.collapseY - state.cameraY));
    ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
    ctx.fillRect(0, 25, w - 1, Math.max(0, cy - 25));
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(0, cy - 1.5, w - 1, 2.5);
  }

  // Live amber/gold pointer needle tracking Rick's exact depth on screen
  const playerScreenY = Math.max(
    30,
    Math.min(vh - 12, state.player.y + PLAYER_HEIGHT / 2 - state.cameraY)
  );
  ctx.fillStyle = state.goldRushTimer > 0 ? '#fde047' : '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(w - 1, playerScreenY);
  ctx.lineTo(w - 9, playerScreenY - 5);
  ctx.lineTo(w - 9, playerScreenY + 5);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // Right outer rail edge border
  ctx.fillStyle = activeTheme.accentSoft;
  ctx.fillRect(w - 1, 0, 1, vh);

  // Top gauge header cap ("DEPTH") tinted to Rick's current stratum
  ctx.fillStyle = activeTheme.headerBg;
  ctx.fillRect(0, 0, w - 1, 24);
  ctx.fillStyle = activeTheme.accent;
  ctx.fillRect(0, 0, 3, 24);
  ctx.fillStyle = activeTheme.accentSoft;
  ctx.fillRect(0, 24, w - 1, 1);
  ctx.fillStyle = activeTheme.headerText;
  ctx.font = '800 8px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DEPTH', (w + 1) / 2, 15);

  ctx.restore();
}

const EARTH_STYLE: Record<
  EarthTileType,
  {
    tones: readonly [string, string, string, string];
    rim: string;
    ring: string;
    speck: string;
    priority: number;
  }
> = {
  dirt: {
    tones: ['#573722', '#4e311d', '#5d3b24', '#4a2e1b'],
    rim: '#26160c',
    ring: '#4e311d',
    speck: '#754c30',
    priority: 6,
  },
  moss_earth: {
    tones: ['#134e4a', '#115e59', '#0f4c42', '#165b52'],
    rim: '#042f2e',
    ring: '#115e59',
    speck: '#2dd4bf',
    priority: 5,
  },
  clay: {
    tones: ['#9c4426', '#8f3c20', '#a34a2b', '#86371d'],
    rim: '#471a0b',
    ring: '#8f3c20',
    speck: '#b85b38',
    priority: 4,
  },
  ruin_stone: {
    tones: ['#785e32', '#6b532b', '#856939', '#5c4623'],
    rim: '#2e220f',
    ring: '#6b532b',
    speck: '#eab308',
    priority: 3,
  },
  rock: {
    tones: ['#4b5565', '#434d5c', '#505b6d', '#3e4856'],
    rim: '#1e2430',
    ring: '#434d5c',
    speck: '#6b788c',
    priority: 2,
  },
  hellstone: {
    tones: ['#4f1414', '#431010', '#5c1815', '#360c0c'],
    rim: '#1c0505',
    ring: '#431010',
    speck: '#f97316',
    priority: 1,
  },
};

function earthToneFor(kind: EarthTileType, r: number, c: number, variant: number): string {
  const hash = tileVisualHash(r, c, variant);
  const tones = EARTH_STYLE[kind].tones;
  return tones[hash % tones.length];
}

function stratumEarthKind(r: number, rows: Tile[][], c: number): EarthTileType {
  const top = rows[r - 1]?.[c]?.type;
  if (top && isEarthTileType(top)) return top;
  const bot = rows[r + 1]?.[c]?.type;
  if (bot && isEarthTileType(bot)) return bot;
  const left = rows[r]?.[c - 1]?.type;
  if (left && isEarthTileType(left)) return left;
  const right = rows[r]?.[c + 1]?.type;
  if (right && isEarthTileType(right)) return right;
  const depthMeters = Math.max(0, r - (SURFACE_GROUND_ROW - 1));
  const stratum = getStratumForDepth(depthMeters);
  if (stratum === 'topsoil') return 'dirt';
  if (stratum === 'clay_mains') return 'clay';
  if (stratum === 'ancient_ruins') return 'ruin_stone';
  if (stratum === 'hollow_earth') return 'moss_earth';
  if (stratum === 'infernal_core') return 'hellstone';
  return 'rock';
}

function effectiveEarthKind(rows: Tile[][], r: number, c: number): EarthTileType | null {
  const tile = rows[r]?.[c];
  if (!tile) return null;
  if (isEarthTileType(tile.type)) {
    return tile.type;
  }
  if (tile.type === 'root') {
    return stratumEarthKind(r, rows, c);
  }
  if (
    tile.type === 'boulder' ||
    tile.type === 'gravel' ||
    tile.type === 'dynamite' ||
    ((tile.type === 'coffin' || tile.type === 'pipe' || tile.type === 'steam_pipe') &&
      isBuriedInStratum(rows, r, c)) ||
    isBuriedCollectible(rows, r, c, tile)
  ) {
    return stratumEarthKind(r, rows, c);
  }
  return null;
}

function traceOrganicEarthBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  n: NeighborMask,
  hash: number
): {
  tl: number;
  tr: number;
  br: number;
  bl: number;
} {
  const tl = !n.top && !n.left ? 14 : 0;
  const tr = !n.top && !n.right ? 14 : 0;
  const br = !n.bottom && !n.right ? 14 : 0;
  const bl = !n.bottom && !n.left ? 14 : 0;

  const waveAmp = (bitShift: number) => (((hash >>> bitShift) % 5) - 2) * 1.15; // -2.3 .. +2.3px
  const t1 = waveAmp(2);
  const t2 = waveAmp(5);
  const r1 = waveAmp(8);
  const r2 = waveAmp(11);
  const b1 = waveAmp(14);
  const b2 = waveAmp(17);
  const l1 = waveAmp(20);
  const l2 = waveAmp(23);

  const bTop = n.top ? -0.4 : 0;
  const bRight = n.right ? 0.4 : 0;
  const bBot = n.bottom ? 0.4 : 0;
  const bLeft = n.left ? -0.4 : 0;

  ctx.beginPath();
  ctx.moveTo(x + tl, y + bTop);

  // Top edge fill path
  {
    const endX = x + s - tr;
    const baseY = y + bTop;
    if (n.top) {
      ctx.lineTo(endX, baseY);
    } else {
      const startX = x + tl;
      const span = Math.max(8, endX - startX);
      ctx.quadraticCurveTo(startX + span * 0.25, baseY - 2 + t1, startX + span * 0.5, baseY + t2 * 0.45);
      ctx.quadraticCurveTo(startX + span * 0.75, baseY + 2 + t2, endX, baseY);
    }
  }
  if (tr) ctx.quadraticCurveTo(x + s, y, x + s, y + tr);

  // Right edge fill path
  {
    const endY = y + s - br;
    const baseX = x + s + bRight;
    if (n.right) {
      ctx.lineTo(baseX, endY);
    } else {
      const startY = y + tr;
      const span = Math.max(8, endY - startY);
      ctx.quadraticCurveTo(baseX + 2 + r1, startY + span * 0.25, baseX + r2 * 0.45, startY + span * 0.5);
      ctx.quadraticCurveTo(baseX - 2 + r2, startY + span * 0.75, baseX, endY);
    }
  }
  if (br) ctx.quadraticCurveTo(x + s, y + s, x + s - br, y + s);

  // Bottom edge fill path
  {
    const endX = x + bl;
    const baseY = y + s + bBot;
    if (n.bottom) {
      ctx.lineTo(endX, baseY);
    } else {
      const startX = x + s - br;
      const span = Math.max(8, startX - endX);
      ctx.quadraticCurveTo(startX - span * 0.25, baseY + 2 + b1, startX - span * 0.5, baseY + b2 * 0.45);
      ctx.quadraticCurveTo(startX - span * 0.75, baseY - 2 + b2, endX, baseY);
    }
  }
  if (bl) ctx.quadraticCurveTo(x, y + s, x, y + s - bl);

  // Left edge fill path
  {
    const endY = y + tl;
    const baseX = x + bLeft;
    if (n.left) {
      ctx.lineTo(baseX, endY);
    } else {
      const startY = y + s - bl;
      const span = Math.max(8, startY - endY);
      ctx.quadraticCurveTo(baseX - 2 + l1, startY - span * 0.25, baseX + l2 * 0.45, startY - span * 0.5);
      ctx.quadraticCurveTo(baseX + 2 + l2, startY - span * 0.75, baseX, endY);
    }
  }
  if (tl) ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();

  return { tl, tr, br, bl };
}

function strokeOrganicEarthRim(
  ctx: CanvasRenderingContext2D,
  rows: Tile[][],
  r: number,
  c: number,
  x: number,
  y: number,
  s: number,
  n: NeighborMask,
  hash: number,
  tl: number,
  tr: number,
  br: number,
  bl: number
): void {
  const fillet = 13;
  const waveAmp = (bitShift: number) => (((hash >>> bitShift) % 5) - 2) * 1.15;

  const tlSolid = isSolidEarthCell(rows, r - 1, c - 1);
  const trSolid = isSolidEarthCell(rows, r - 1, c + 1);
  const blSolid = isSolidEarthCell(rows, r + 1, c - 1);
  const brSolid = isSolidEarthCell(rows, r + 1, c + 1);

  const topLeftInset = tl ? tl : tlSolid ? fillet : 0;
  const topRightInset = tr ? tr : trSolid ? fillet : 0;
  const botLeftInset = bl ? bl : blSolid ? fillet : 0;
  const botRightInset = br ? br : brSolid ? fillet : 0;
  const leftTopInset = tl ? tl : tlSolid ? fillet : 0;
  const leftBotInset = bl ? bl : blSolid ? fillet : 0;
  const rightTopInset = tr ? tr : trSolid ? fillet : 0;
  const rightBotInset = br ? br : brSolid ? fillet : 0;

  ctx.beginPath();

  if (!n.top) {
    const startX = x + topLeftInset;
    const endX = x + s - topRightInset;
    const baseY = y + 1;
    const span = Math.max(8, endX - startX);
    const t1 = waveAmp(2);
    const t2 = waveAmp(5);
    ctx.moveTo(startX, baseY);
    ctx.quadraticCurveTo(startX + span * 0.25, baseY - 2 + t1, startX + span * 0.5, baseY + t2 * 0.45);
    ctx.quadraticCurveTo(startX + span * 0.75, baseY + 2 + t2, endX, baseY);
  }
  if (tr) {
    ctx.moveTo(x + s - tr, y + 1);
    ctx.quadraticCurveTo(x + s - 1, y + 1, x + s - 1, y + tr);
  }

  if (!n.right) {
    const startY = y + rightTopInset;
    const endY = y + s - rightBotInset;
    const baseX = x + s - 1;
    const span = Math.max(8, endY - startY);
    const r1 = waveAmp(8);
    const r2 = waveAmp(11);
    ctx.moveTo(baseX, startY);
    ctx.quadraticCurveTo(baseX + 2 + r1, startY + span * 0.25, baseX + r2 * 0.45, startY + span * 0.5);
    ctx.quadraticCurveTo(baseX - 2 + r2, startY + span * 0.75, baseX, endY);
  }
  if (br) {
    ctx.moveTo(x + s - 1, y + s - br);
    ctx.quadraticCurveTo(x + s - 1, y + s - 1, x + s - br, y + s - 1);
  }

  if (!n.bottom) {
    const startX = x + s - botRightInset;
    const endX = x + botLeftInset;
    const baseY = y + s - 1;
    const span = Math.max(8, startX - endX);
    const b1 = waveAmp(14);
    const b2 = waveAmp(17);
    ctx.moveTo(startX, baseY);
    ctx.quadraticCurveTo(startX - span * 0.25, baseY + 2 + b1, startX - span * 0.5, baseY + b2 * 0.45);
    ctx.quadraticCurveTo(startX - span * 0.75, baseY - 2 + b2, endX, baseY);
  }
  if (bl) {
    ctx.moveTo(x + bl, y + s - 1);
    ctx.quadraticCurveTo(x + 1, y + s - 1, x + 1, y + s - bl);
  }

  if (!n.left) {
    const startY = y + s - leftBotInset;
    const endY = y + leftTopInset;
    const baseX = x + 1;
    const span = Math.max(8, startY - endY);
    const l1 = waveAmp(20);
    const l2 = waveAmp(23);
    ctx.moveTo(baseX, startY);
    ctx.quadraticCurveTo(baseX - 2 + l1, startY - span * 0.25, baseX + l2 * 0.45, startY - span * 0.5);
    ctx.quadraticCurveTo(baseX + 2 + l2, startY - span * 0.75, baseX, endY);
  }
  if (tl) {
    ctx.moveTo(x + 1, y + tl);
    ctx.quadraticCurveTo(x + 1, y + 1, x + tl, y + 1);
  }

  ctx.stroke();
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
  forceKind?: EarthTileType
): EarthTileType {
  const kind = forceKind ?? stratumEarthKind(r, rows, c);
  const hash = tileVisualHash(r, c, variant);
  const baseColor = earthToneFor(kind, r, c, variant);

  if (n.top && n.bottom && n.left && n.right) {
    // Fast path for flush interior blocks: zero clip() or curve work needed
    ctx.fillStyle = baseColor;
    ctx.fillRect(x - 0.4, y - 0.4, s + 0.8, s + 0.8);
    drawEarthSurfacePattern(ctx, kind, variant, r, c, x, y, s, false);
    drawMaterialBlendSeam(ctx, rows, r, c, { type: kind, hp: 1, maxHp: 1, variant }, x, y, s);
    return kind;
  }

  const tlCorner = !n.top && !n.left;
  const trCorner = !n.top && !n.right;
  const brCorner = !n.bottom && !n.right;
  const blCorner = !n.bottom && !n.left;

  if (tlCorner || trCorner || brCorner || blCorner) drawCavernBackdrop(ctx, x, y, s);

  const rimColor = EARTH_STYLE[kind].rim;

  ctx.save();
  const { tl, tr, br, bl } = traceOrganicEarthBlock(ctx, x, y, s, n, hash);
  ctx.fillStyle = baseColor;
  ctx.fill();
  ctx.clip();

  if (kind === 'dirt' && !n.top) {
    drawDirtTopCrust(ctx, rows, r, c, x, y, s, tl, tr);
  }
  drawEarthSurfacePattern(ctx, kind, variant, r, c, x, y, s, false);
  ctx.restore();

  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  strokeOrganicEarthRim(ctx, rows, r, c, x, y, s, n, hash, tl, tr, br, bl);

  drawMaterialBlendSeam(ctx, rows, r, c, { type: kind, hp: 1, maxHp: 1, variant }, x, y, s);
  return kind;
}

function isSolidEarthCell(rows: Tile[][], r: number, c: number): boolean {
  if (r < 0) return false;
  if (c < 0 || c >= GRID_COLS) return true;
  const tile = rows[r]?.[c];
  if (!tile) return false;
  if (isBuriedCollectible(rows, r, c, tile)) return true;
  if (!isMergeableEarth(tile.type)) return false;
  return (tile.subMask ?? SUB_FULL_MASK) !== 0;
}

function drawDirtTopCrust(
  ctx: CanvasRenderingContext2D,
  rows: Tile[][],
  r: number,
  c: number,
  x: number,
  y: number,
  s: number,
  tl: number,
  tr: number
): void {
  const leftConcave = isSolidEarthCell(rows, r - 1, c - 1);
  const rightConcave = isSolidEarthCell(rows, r - 1, c + 1);
  const leftInset = leftConcave ? 10 : tl ? 2 : 0;
  const rightInset = rightConcave ? 10 : tr ? 2 : 0;
  const width = s - leftInset - rightInset;
  if (width <= 4) return;

  ctx.fillStyle = 'rgba(124, 81, 52, 0.52)';
  ctx.beginPath();
  ctx.roundRect(x + leftInset, y + 1.5, width, 5.5, [
    tl ? 10 : leftConcave ? 4 : 0,
    tr ? 10 : rightConcave ? 4 : 0,
    3,
    3,
  ]);
  ctx.fill();
}

function earthColorForTile(
  rows: Tile[][],
  row: number,
  col: number
): string {
  const kind = effectiveEarthKind(rows, row, col);
  const tile = rows[row]?.[col];
  if (kind) {
    return earthToneFor(kind, row, col, tile?.variant ?? 0);
  }
  if (row >= 160) return '#434d5c';
  if (row >= 60) return '#8f3c20';
  return '#4e311d';
}

function rimColorForTile(rows: Tile[][], row: number, col: number): string {
  const kind = effectiveEarthKind(rows, row, col);
  if (kind) return EARTH_STYLE[kind].rim;
  if (row >= 160) return '#1e2430';
  if (row >= 60) return '#471a0b';
  return '#26160c';
}

function drawTunnelCornerFillets(
  ctx: CanvasRenderingContext2D,
  rows: Tile[][],
  r: number,
  c: number,
  x: number,
  y: number,
  s: number,
  n: NeighborMask
): void {
  const rad = 13;
  const drawWedge = (
    cx: number,
    cy: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    fillColor: string,
    rimColor: string
  ) => {
    // 0.6px outward bleed avoids subpixel dark seams against adjacent earth tiles
    const ox = cx === x ? -0.6 : 0.6;
    const oy = cy === y ? -0.6 : 0.6;
    ctx.fillStyle = fillColor;
    ctx.beginPath();
    ctx.moveTo(cx + ox, cy + oy);
    ctx.lineTo(ax, ay + oy);
    ctx.lineTo(ax, ay);
    ctx.quadraticCurveTo(cx, cy, bx, by);
    ctx.lineTo(bx + ox, by);
    ctx.closePath();
    ctx.fill();

    // Smooth curved rim that joins seamlessly with adjacent exposed rims
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(cx, cy, bx, by);
    ctx.stroke();
  };

  const baseSr = r * SUB_RES;
  const baseSc = c * SUB_RES;

  if (
    n.top &&
    n.left &&
    effectiveEarthKind(rows, r - 1, c) !== null &&
    isVisualSubSolid(rows, baseSr - 1, baseSc) &&
    isVisualSubSolid(rows, baseSr, baseSc - 1) &&
    isVisualSubSolid(rows, baseSr - 1, baseSc - 1)
  ) {
    drawWedge(
      x,
      y,
      x + rad,
      y,
      x,
      y + rad,
      earthColorForTile(rows, r - 1, c),
      rimColorForTile(rows, r - 1, c)
    );
  }
  if (
    n.top &&
    n.right &&
    effectiveEarthKind(rows, r - 1, c) !== null &&
    isVisualSubSolid(rows, baseSr - 1, baseSc + SUB_RES - 1) &&
    isVisualSubSolid(rows, baseSr, baseSc + SUB_RES) &&
    isVisualSubSolid(rows, baseSr - 1, baseSc + SUB_RES)
  ) {
    drawWedge(
      x + s,
      y,
      x + s - rad,
      y,
      x + s,
      y + rad,
      earthColorForTile(rows, r - 1, c),
      rimColorForTile(rows, r - 1, c)
    );
  }
  if (
    n.bottom &&
    n.left &&
    effectiveEarthKind(rows, r + 1, c) !== null &&
    isVisualSubSolid(rows, baseSr + SUB_RES, baseSc) &&
    isVisualSubSolid(rows, baseSr + SUB_RES - 1, baseSc - 1) &&
    isVisualSubSolid(rows, baseSr + SUB_RES, baseSc - 1)
  ) {
    drawWedge(
      x,
      y + s,
      x + rad,
      y + s,
      x,
      y + s - rad,
      earthColorForTile(rows, r + 1, c),
      rimColorForTile(rows, r + 1, c)
    );
  }
  if (
    n.bottom &&
    n.right &&
    effectiveEarthKind(rows, r + 1, c) !== null &&
    isVisualSubSolid(rows, baseSr + SUB_RES, baseSc + SUB_RES - 1) &&
    isVisualSubSolid(rows, baseSr + SUB_RES - 1, baseSc + SUB_RES) &&
    isVisualSubSolid(rows, baseSr + SUB_RES, baseSc + SUB_RES)
  ) {
    drawWedge(
      x + s,
      y + s,
      x + s - rad,
      y + s,
      x + s,
      y + s - rad,
      earthColorForTile(rows, r + 1, c),
      rimColorForTile(rows, r + 1, c)
    );
  }
}

function drawAimTarget(
  ctx: CanvasRenderingContext2D,
  target: AimTarget,
  cameraX: number,
  cameraY: number,
  buffActive: boolean,
  time: number
): void {
  const bx = target.brushX - cameraX;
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

function tileVisualHash(r: number, c: number, variant: number): number {
  let h = (r * 374761393 + c * 668265263 + variant * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function drawBuriedResume(ctx: CanvasRenderingContext2D, borderColor: string): void {
  ctx.fillStyle = '#c8bca2';
  ctx.beginPath();
  ctx.roundRect(-5.5, -6, 11, 13, 1.4);
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1;
  ctx.strokeRect(-5.5, -6, 11, 13);
  ctx.fillStyle = 'rgba(51, 65, 85, 0.72)';
  ctx.fillRect(-3.5, -3.5, 7, 1.3);
  ctx.fillStyle = 'rgba(100, 116, 139, 0.65)';
  ctx.fillRect(-3.5, -0.5, 6, 1);
  ctx.fillRect(-3.5, 1.8, 4.8, 1);
  ctx.fillStyle = 'rgba(185, 48, 48, 0.75)';
  ctx.fillRect(-3.5, 4, 6, 1.6);
}

function drawTerrainInclusion(
  ctx: CanvasRenderingContext2D,
  type: EarthTileType,
  r: number,
  hash: number,
  x: number,
  y: number,
  s: number
): void {
  const roll = (hash >>> 5) % 100;
  const threshold =
    type === 'rock' || type === 'ruin_stone' || type === 'moss_earth' || type === 'hellstone'
      ? 26
      : type === 'clay'
      ? 22
      : 23;
  if (roll >= threshold) return;

  const ox = x + 15 + ((hash >>> 12) % 21);
  const oy = y + 16 + ((hash >>> 17) % 20);
  const tilt = ((((hash >>> 22) % 9) - 4) * 0.24);
  const flip = ((hash >>> 26) & 1) === 1 ? -1 : 1;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.rotate(tilt);
  ctx.scale(flip, 1);
  ctx.globalAlpha = 0.78;

  if (type === 'dirt') {
    const kind = (hash >>> 8) % 9;
    if (kind === 0) {
      // Discarded glass bottle buried in cemetery dirt
      ctx.fillStyle = '#2d6a4f';
      ctx.beginPath();
      ctx.roundRect(-7, -3.5, 9, 7, 2);
      ctx.fill();
      ctx.fillRect(2, -1.8, 5, 3.6);
      ctx.strokeStyle = '#1b4332';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(-7, -3.5, 9, 7);
      ctx.fillStyle = 'rgba(183, 228, 199, 0.45)';
      ctx.fillRect(-5, -2.2, 5, 1.4);
    } else if (kind === 1) {
      // Crushed rusty tin can
      ctx.fillStyle = '#7c7f85';
      ctx.beginPath();
      ctx.roundRect(-6, -4, 12, 8, 1.5);
      ctx.fill();
      ctx.fillStyle = '#9a4c25';
      ctx.fillRect(-3, -3.5, 5, 3);
      ctx.strokeStyle = '#3f3f46';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-2, -4);
      ctx.lineTo(-2, 4);
      ctx.moveTo(2, -4);
      ctx.lineTo(2, 4);
      ctx.stroke();
    } else if (kind === 2) {
      // Weathered cemetery femur bone
      ctx.fillStyle = '#c8bfa8';
      ctx.strokeStyle = '#5c5243';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-7, -1.8, 14, 3.6, 1.2);
      ctx.fill();
      ctx.stroke();
      for (const [bx, by] of [[-7, -2], [-7, 2], [7, -2], [7, 2]]) {
        ctx.beginPath();
        ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 3) {
      // Partial weathered skull poking from loam
      ctx.fillStyle = '#bfb69f';
      ctx.beginPath();
      ctx.arc(0, -1, 6, Math.PI * 0.9, Math.PI * 2.1);
      ctx.lineTo(4.5, 4.5);
      ctx.lineTo(-4.5, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#4a4033';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#33261d';
      ctx.beginPath();
      ctx.arc(-2.2, 0.2, 1.4, 0, Math.PI * 2);
      ctx.arc(2.2, 0.2, 1.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 4) {
      // Bent rusted coffin nail / boot-scrap trash
      ctx.strokeStyle = '#9a4923';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-7, 2);
      ctx.lineTo(0, -1);
      ctx.lineTo(7, 1.5);
      ctx.stroke();
      ctx.fillStyle = '#6e3216';
      ctx.fillRect(-8.5, -0.5, 2.5, 5);
    } else if (kind === 5) {
      // Crumpled dirty résumé scrap
      drawBuriedResume(ctx, '#6b5e4c');
    } else if (kind === 6) {
      // Unlucky rival digger skull wearing a flat cap + snapped shovel handle
      ctx.fillStyle = '#bfb69f';
      ctx.beginPath();
      ctx.arc(-1, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5c3a21';
      ctx.beginPath();
      ctx.ellipse(-1, -4.5, 6.2, 2.4, 0.15, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6e3b1c';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(4, 5);
      ctx.lineTo(8, -4);
      ctx.stroke();
    } else if (kind === 7) {
      // Weathered 90s floppy disk
      ctx.fillStyle = '#3b4a62';
      ctx.fillRect(-5.5, -5.5, 11, 11);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-3, -5.5, 6, 4);
    } else {
      // Lost garden gnome pointy cap shard in dirt
      ctx.fillStyle = '#8f3a36';
      ctx.beginPath();
      ctx.moveTo(-5.5, 4);
      ctx.lineTo(0, -6.5);
      ctx.lineTo(5.5, 4);
      ctx.closePath();
      ctx.fill();
    }
  } else if (type === 'clay') {
    const kind = (hash >>> 8) % 7;
    if (kind === 0) {
      // Broken terracotta urn / pottery shard
      ctx.fillStyle = '#c96f4b';
      ctx.beginPath();
      ctx.moveTo(-7, -3);
      ctx.lineTo(6, -5);
      ctx.lineTo(4, 5);
      ctx.lineTo(-5, 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#5c2411';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.strokeStyle = '#e7b59a';
      ctx.beginPath();
      ctx.moveTo(-4, -1);
      ctx.lineTo(0, 1);
      ctx.lineTo(3, -1.5);
      ctx.stroke();
    } else if (kind === 1) {
      // Corroded iron wrench / hardware scrap
      ctx.strokeStyle = '#8b4122';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(5, 0);
      ctx.stroke();
      ctx.fillStyle = '#573022';
      ctx.beginPath();
      ctx.arc(6.5, 0, 3.2, 0.5, Math.PI * 1.75);
      ctx.fill();
    } else if (kind === 2) {
      // Fossilized ammonite whorl in clay
      ctx.strokeStyle = '#d6bfa9';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.8, 0.4, 2.6, 0.3, Math.PI * 1.9);
      ctx.stroke();
    } else if (kind === 3) {
      // Small clay-stained rib bone fragment
      ctx.strokeStyle = '#d4c3ad';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-6, 3);
      ctx.quadraticCurveTo(0, -5, 7, 2);
      ctx.stroke();
    } else if (kind === 4) {
      drawBuriedResume(ctx, '#6b4226');
    } else if (kind === 5) {
      // Bent faded yellow utility tag
      ctx.fillStyle = '#a88732';
      ctx.fillRect(-7, -3.5, 14, 7);
      ctx.fillStyle = '#3f2e10';
      ctx.fillRect(-4.5, -1, 9, 2);
    } else {
      // Digger skull tucked beside tiny tipped moonshine bottle
      ctx.fillStyle = '#c4b8a4';
      ctx.beginPath();
      ctx.arc(-3, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2d6a4f';
      ctx.fillRect(3, -3, 5, 7);
    }
  } else if (type === 'ruin_stone') {
    const kind = (hash >>> 8) % 7;
    if (kind === 0) {
      // Etched golden sun/eye glyph inlay
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.moveTo(-7, 0);
      ctx.lineTo(7, 0);
      ctx.stroke();
      ctx.fillStyle = '#2dd4bf';
      ctx.beginPath();
      ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 1) {
      // Cracked gilded terracotta temple jar shard
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.moveTo(-6, -3);
      ctx.lineTo(4, -5);
      ctx.lineTo(6, 4);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else if (kind === 2) {
      // Step-carved turquoise/gold idol silhouette
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(-4, -6, 8, 12);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-2, -4, 4, 2);
      ctx.fillRect(-1, 1, 2, 3);
    } else if (kind === 3) {
      // Deadpan grumpy temple stone face carving
      ctx.fillStyle = '#5a4a36';
      ctx.fillRect(-5, -6, 10, 12);
      ctx.fillStyle = '#292017';
      ctx.fillRect(-4, -3, 3, 1.5);
      ctx.fillRect(1, -3, 3, 1.5);
      ctx.fillRect(-3, 2, 6, 1.5);
    } else if (kind === 4) {
      // Faint Vesuvius ash-cast miniature figure carved into stone
      ctx.fillStyle = '#8b847a';
      ctx.beginPath();
      ctx.arc(-5, -3.5, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8b847a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-4, -1);
      ctx.lineTo(1, 3);
      ctx.lineTo(5, 0);
      ctx.lineTo(8, 4);
      ctx.stroke();
    } else if (kind === 5) {
      // Carved priest bowing toward glowing cyan shroom dot
      ctx.strokeStyle = '#a18046';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(-4, -2, 1.8, 0, Math.PI * 2);
      ctx.moveTo(-4, 0);
      ctx.lineTo(-4, 5);
      ctx.moveTo(-4, 1);
      ctx.lineTo(1, -2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(45, 212, 191, 0.72)';
      ctx.beginPath();
      ctx.arc(4, -2, 3, Math.PI, 0);
      ctx.fill();
    } else {
      // Skull tightly ringed by tiny missed darts etched into wall
      ctx.fillStyle = '#8c7d65';
      ctx.beginPath();
      ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#473c2d';
      ctx.lineWidth = 1.2;
      for (const [dx, dy] of [[-7, -4], [7, -4], [-7, 4], [7, 4]] as const) {
        ctx.beginPath();
        ctx.moveTo(dx - 2, dy);
        ctx.lineTo(dx + 2, dy);
        ctx.stroke();
      }
    }
  } else if (type === 'moss_earth') {
    const kind = (hash >>> 8) % 6;
    if (kind === 0) {
      // Bioluminescent cyan-emerald crystal cluster
      ctx.fillStyle = '#2dd4bf';
      ctx.strokeStyle = '#042f2e';
      ctx.lineWidth = 1;
      for (const [dx, h, w] of [[-3.5, 8, 3.5], [0, 11, 4.2], [3.5, 7, 3.2]]) {
        ctx.beginPath();
        ctx.moveTo(dx - w / 2, 4);
        ctx.lineTo(dx, 4 - h);
        ctx.lineTo(dx + w / 2, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (kind === 1) {
      // Coiled prehistoric glowing fern fossil
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 1.75);
      ctx.stroke();
      ctx.fillStyle = '#a3e635';
      ctx.beginPath();
      ctx.arc(2.5, -2.5, 1.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 2) {
      // Bioluminescent moss nodule
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 3) {
      // Tiny prehistoric frog trapped in amber pocket
      ctx.fillStyle = '#b46209';
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 4) {
      // Tiny mossy Moai statue head with shades
      ctx.fillStyle = '#475569';
      ctx.fillRect(-4, -6, 8, 12);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-4, -3, 3.5, 2.2);
      ctx.fillRect(0.5, -3, 3.5, 2.2);
    } else {
      // Tiny dinosaur skull wearing wire specs
      ctx.fillStyle = '#a8a29e';
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(-2, -5);
      ctx.lineTo(7, -2);
      ctx.lineTo(5, 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(-1, -1, 2.2, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (type === 'hellstone') {
    const kind = (hash >>> 8) % 7;
    if (kind === 0) {
      // Glowing molten ember fissure pocket
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, -4);
      ctx.lineTo(0, 1);
      ctx.lineTo(6, -3);
      ctx.moveTo(0, 1);
      ctx.lineTo(2, 6);
      ctx.stroke();
    } else if (kind === 1) {
      // Charred infernal obsidian shard
      ctx.fillStyle = '#1f0808';
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.lineTo(5, 3);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (kind === 2) {
      // Scorched brimstone sulfur nodule
      ctx.fillStyle = '#eab308';
      ctx.beginPath();
      ctx.arc(-2, 0, 2.4, 0, Math.PI * 2);
      ctx.arc(3, 1.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 3 || kind === 4) {
      // Subtle glowing chalk/brimstone pentagram etched discreetly into hellstone
      ctx.strokeStyle = 'rgba(220, 75, 65, 0.62)';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      for (let i = 0; i <= 5; i++) {
        const ang = -Math.PI / 2 + (((i * 2) % 5) * Math.PI * 2) / 5;
        const px = Math.cos(ang) * 5.2;
        const py = Math.sin(ang) * 5.2;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else if (kind === 5) {
      // Faint chalk Hell-torment sketch: tiny imp with pitchfork beside pot
      ctx.fillStyle = 'rgba(220, 68, 55, 0.65)';
      ctx.beginPath();
      ctx.arc(-4, -2, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.lineTo(-1, -4);
      ctx.stroke();
      ctx.fillStyle = '#1f0808';
      ctx.beginPath();
      ctx.arc(4, 1, 3.8, 0, Math.PI);
      ctx.fill();
    } else {
      // Tiny scorched pitchfork prongs / broken horn
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(5, 0);
      ctx.moveTo(2, -3);
      ctx.lineTo(6, -3);
      ctx.moveTo(2, 3);
      ctx.lineTo(6, 3);
      ctx.stroke();
    }
  } else {
    // Rock & deeper ancient strata relics / fossils
    const deepZone = r >= 150;
    const kind = (hash >>> 8) % (deepZone ? 10 : 8);
    if (kind === 0) {
      // Skull fossil pressed into stone
      ctx.fillStyle = '#9aa5b5';
      ctx.beginPath();
      ctx.arc(0, -1, 6.2, Math.PI * 0.85, Math.PI * 2.15);
      ctx.lineTo(4.2, 5);
      ctx.lineTo(-4.2, 5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#27303f';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#27303f';
      ctx.beginPath();
      ctx.arc(-2.2, 0, 1.5, 0, Math.PI * 2);
      ctx.arc(2.2, 0, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-2.5, 3, 1, 2);
      ctx.fillRect(0, 3, 1, 2);
      ctx.fillRect(2, 3, 1, 2);
    } else if (kind === 1) {
      // Ribcage / trilobite fossil imprint
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 6);
      for (const ry of [-4, -1, 2, 5]) {
        ctx.moveTo(-5.5, ry + 1.2);
        ctx.quadraticCurveTo(0, ry - 1.5, 5.5, ry + 1.2);
      }
      ctx.stroke();
    } else if (kind === 2) {
      // Ancient ammonite fossil spiral
      ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.6, 0.4, 2.5, 0.4, Math.PI * 1.9);
      ctx.stroke();
    } else if (kind === 3) {
      // Rusty iron piton / crypt wall spike
      ctx.fillStyle = '#8b4524';
      ctx.beginPath();
      ctx.moveTo(-7, -2);
      ctx.lineTo(7, 0);
      ctx.lineTo(-7, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#472110';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(-6, 0.2, 2.6, 0, Math.PI * 2);
      ctx.stroke();
    } else if (kind === 4) {
      // Tarnished ancient bronze/verdigris relic (broken skeleton key or idol tablet)
      ctx.strokeStyle = '#6f8776';
      ctx.fillStyle = '#6b5f47';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(-4.5, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-1.3, 0);
      ctx.lineTo(7, 0);
      ctx.moveTo(4, 0);
      ctx.lineTo(4, 3);
      ctx.moveTo(6.5, 0);
      ctx.lineTo(6.5, 2.5);
      ctx.stroke();
    } else if (kind === 5) {
      // Muted deep-cavern mineral crystal shards (cool slate-teal so distinct from gold/flares)
      ctx.fillStyle = '#5b8a99';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      for (const [dx, h, w] of [[-3.5, 7, 3.5], [0, 9.5, 4], [3.5, 6, 3.2]]) {
        ctx.beginPath();
        ctx.moveTo(dx - w / 2, 4);
        ctx.lineTo(dx, 4 - h);
        ctx.lineTo(dx + w / 2, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (kind === 6) {
      drawBuriedResume(ctx, '#475569');
    } else if (kind === 7) {
      // Tiny crowned rat fossil relief in crypt stone
      ctx.fillStyle = '#737d8c';
      ctx.beginPath();
      ctx.ellipse(-1, 1, 5, 3.2, 0, 0, Math.PI * 2);
      ctx.arc(3.5, -0.5, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a17f28';
      ctx.fillRect(2, -4.5, 3, 2);
    } else if (kind === 8) {
      // Indestructible retro Nokia brick phone wedged in deep rock
      ctx.fillStyle = '#364152';
      ctx.fillRect(-4, -7, 8, 14);
      ctx.fillStyle = '#658c38';
      ctx.fillRect(-2.5, -5, 5, 4);
    } else {
      // Fallen chess king & pawn silhouette fossilized in stone
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-5, -2, 3, 5);
      ctx.fillRect(1, 0, 5, 3);
    }
  }

  ctx.restore();
  void s;
}

function drawEarthSurfacePattern(
  ctx: CanvasRenderingContext2D,
  type: EarthTileType,
  variant: number,
  r: number,
  c: number,
  x: number,
  y: number,
  s: number,
  includeRelics = true
): void {
  const hash = tileVisualHash(r, c, variant);
  const style = hash % 4;

  if (type === 'dirt') {
    if (style === 0) {
      ctx.fillStyle = '#3a2213';
      for (let i = 0; i < 4; i++) {
        const cx = x + 11 + (((hash >>> (i * 4)) + i * 13) % (s - 22));
        const cy = y + 12 + (((hash >>> (i * 4 + 2)) + i * 17) % (s - 22));
        ctx.beginPath();
        ctx.ellipse(cx, cy, 4.2, 2.8, 0.35 * i, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (style === 1) {
      // Diagonal loam strata streaks & pebble pair
      ctx.fillStyle = 'rgba(46, 26, 14, 0.72)';
      ctx.fillRect(x + 8, y + 15, 20, 3);
      ctx.fillRect(x + 22, y + 33, 21, 3);
      ctx.fillStyle = '#6c472d';
      ctx.beginPath();
      ctx.arc(x + 15, y + 36, 2.4, 0, Math.PI * 2);
      ctx.arc(x + 37, y + 14, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 2) {
      // Fine gritty humus speckles & clod pocket
      ctx.fillStyle = '#341d10';
      ctx.beginPath();
      ctx.ellipse(x + 26, y + 26, 6.5, 4, (hash % 3) * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6b462c';
      for (let i = 0; i < 5; i++) {
        const sx = x + 10 + (((hash >>> (i * 3)) + i * 11) % (s - 20));
        const sy = y + 10 + (((hash >>> (i * 3 + 5)) + i * 9) % (s - 20));
        ctx.fillRect(sx, sy, 2.5, 2);
      }
    } else {
      // Soil grit + tiny hair rootlet curl
      ctx.fillStyle = '#3a2213';
      ctx.beginPath();
      ctx.ellipse(x + 16, y + 17, 4, 2.6, 0.5, 0, Math.PI * 2);
      ctx.ellipse(x + 35, y + 36, 4.5, 2.8, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6b4022';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + 12, y + 34);
      ctx.quadraticCurveTo(x + 22, y + 29, x + 28, y + 38);
      ctx.stroke();
    }

    if (includeRelics) {
      drawTerrainInclusion(ctx, 'dirt', r, hash, x, y, s);
    }
    return;
  }

  if (type === 'clay') {
    if (style === 0) {
      ctx.fillStyle = '#b85b38';
      ctx.fillRect(x, y + 12, s, 5);
      ctx.fillStyle = '#702b14';
      ctx.fillRect(x, y + 31, s, 6);
    } else if (style === 1) {
      // Tilted iron-ochre clay veins
      ctx.fillStyle = '#b85b38';
      ctx.beginPath();
      ctx.moveTo(x, y + 10);
      ctx.lineTo(x + s, y + 18);
      ctx.lineTo(x + s, y + 23);
      ctx.lineTo(x, y + 15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#6a2812';
      ctx.beginPath();
      ctx.moveTo(x, y + 34);
      ctx.lineTo(x + s, y + 28);
      ctx.lineTo(x + s, y + 33);
      ctx.lineTo(x, y + 39);
      ctx.closePath();
      ctx.fill();
    } else if (style === 2) {
      // Thin terraced silt bands + ochre nodules
      ctx.fillStyle = '#752e16';
      ctx.fillRect(x, y + 18, s, 4);
      ctx.fillRect(x, y + 40, s, 4);
      ctx.fillStyle = '#c46c44';
      ctx.beginPath();
      ctx.ellipse(x + 16, y + 11, 5, 2.4, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 36, y + 30, 6, 2.5, 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Mottled terracotta pockets
      ctx.fillStyle = '#ab4d2b';
      ctx.fillRect(x, y + 24, s, 6);
      ctx.fillStyle = '#682712';
      ctx.beginPath();
      ctx.ellipse(x + 20, y + 13, 8, 3, -0.15, 0, Math.PI * 2);
      ctx.ellipse(x + 33, y + 40, 9, 3, 0.15, 0, Math.PI * 2);
      ctx.fill();
    }

    if (includeRelics) {
      drawTerrainInclusion(ctx, 'clay', r, hash, x, y, s);
    }
    return;
  }

  if (type === 'ruin_stone') {
    // Temple ashlar joints, sandstone strata & faint gilt inlay lines
    ctx.strokeStyle = '#3b2b11';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 4, y + 18 + (style % 2) * 4);
    ctx.lineTo(x + s - 4, y + 18 + (style % 2) * 4);
    ctx.moveTo(x + 26 + ((hash >>> 3) % 10) - 5, y + 4);
    ctx.lineTo(x + 26 + ((hash >>> 3) % 10) - 5, y + 18 + (style % 2) * 4);
    ctx.stroke();

    ctx.fillStyle = 'rgba(234, 179, 8, 0.24)';
    if (style % 2 === 0) {
      ctx.fillRect(x + 10, y + 29, 14, 3);
      ctx.fillRect(x + 30, y + 10, 10, 2.5);
    } else {
      ctx.fillRect(x + 14, y + 34, 20, 2.5);
    }
    if (includeRelics) {
      drawTerrainInclusion(ctx, 'ruin_stone', r, hash, x, y, s);
    }
    return;
  }

  if (type === 'moss_earth') {
    // Lush subterranean moss clumps & bioluminescent cyan flecks
    ctx.fillStyle = 'rgba(13, 148, 136, 0.48)';
    ctx.beginPath();
    ctx.ellipse(x + 18, y + 16, 8, 3.5, 0.2 * style, 0, Math.PI * 2);
    ctx.ellipse(x + 35, y + 36, 7.5, 3, -0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(94, 234, 212, 0.45)';
    for (let i = 0; i < 4; i++) {
      const fx = x + 10 + (((hash >>> (i * 4)) + i * 11) % (s - 20));
      const fy = y + 10 + (((hash >>> (i * 4 + 3)) + i * 13) % (s - 20));
      ctx.fillRect(fx, fy, 2.5, 2.5);
    }
    if (includeRelics) {
      drawTerrainInclusion(ctx, 'moss_earth', r, hash, x, y, s);
    }
    return;
  }

  if (type === 'hellstone') {
    // Charred crimson netherrack cracks & faint magma veins
    ctx.fillStyle = '#290707';
    ctx.fillRect(x + 6, y + 13 + style * 3, s - 14, 5);
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 9, y + 32);
    ctx.lineTo(x + 24, y + 27);
    ctx.lineTo(x + 41, y + 36);
    ctx.stroke();
    ctx.fillStyle = 'rgba(251, 146, 60, 0.45)';
    ctx.fillRect(x + 14 + (hash % 16), y + 18, 3, 2);
    if (includeRelics) {
      drawTerrainInclusion(ctx, 'hellstone', r, hash, x, y, s);
    }
    return;
  }

  // Rock variations: varied slate facets, granite planes & fractures
  if (style === 0) {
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
  } else if (style === 1) {
    // Diagonal split granite ledge + Y-fracture
    ctx.fillStyle = '#5e6b7f';
    ctx.beginPath();
    ctx.moveTo(x + s - 6, y + 6);
    ctx.lineTo(x + s - 4, y + 28);
    ctx.lineTo(x + 20, y + 24);
    ctx.lineTo(x + 14, y + 9);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#232935';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(x + 10, y + 14);
    ctx.lineTo(x + 24, y + 28);
    ctx.lineTo(x + 20, y + s - 8);
    ctx.moveTo(x + 24, y + 28);
    ctx.lineTo(x + 41, y + 38);
    ctx.stroke();
  } else if (style === 2) {
    // Stratified horizontal slate ledges + mica flecks
    ctx.fillStyle = '#647287';
    ctx.fillRect(x + 6, y + 9, s - 14, 9);
    ctx.fillStyle = '#333b48';
    ctx.fillRect(x + 10, y + 31, s - 16, 8);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x + 14, y + 22, 3, 2);
    ctx.fillRect(x + 36, y + 15, 2.5, 2);
  } else {
    // Angular lower quarry facet & stepped crack
    ctx.fillStyle = '#5c687a';
    ctx.beginPath();
    ctx.moveTo(x + 10, y + s - 7);
    ctx.lineTo(x + 18, y + 25);
    ctx.lineTo(x + 40, y + 30);
    ctx.lineTo(x + 42, y + s - 6);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#272e3a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x + 14, y + 12);
    ctx.lineTo(x + 28, y + 16);
    ctx.lineTo(x + 33, y + 26);
    ctx.stroke();
  }

  if (includeRelics) {
    drawTerrainInclusion(ctx, 'rock', r, hash, x, y, s);
  }
}

interface SubCellScratch {
  sr: number;
  sc: number;
  sx: number;
  sy: number;
  topS: boolean;
  botS: boolean;
  leftS: boolean;
  rightS: boolean;
  stl: number;
  str: number;
  sbr: number;
  sbl: number;
}

interface FilletScratch {
  cx: number;
  cy: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

const SUB_CELL_POOL: SubCellScratch[] = Array.from({ length: SUB_RES * SUB_RES }, () => ({
  sr: 0,
  sc: 0,
  sx: 0,
  sy: 0,
  topS: false,
  botS: false,
  leftS: false,
  rightS: false,
  stl: 0,
  str: 0,
  sbr: 0,
  sbl: 0,
}));

const FILLET_POOL: FilletScratch[] = Array.from({ length: SUB_RES * SUB_RES * 2 }, () => ({
  cx: 0,
  cy: 0,
  ax: 0,
  ay: 0,
  bx: 0,
  by: 0,
}));

const ROUND_RADII_SCRATCH: [number, number, number, number] = [0, 0, 0, 0];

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
  const earthType: EarthTileType = isEarthTileType(tile.type) ? tile.type : 'dirt';
  const baseColor = tile.decor === 'obsidian' ? '#150a22' : earthToneFor(earthType, r, c, tile.variant);
  const rimColor = tile.decor === 'obsidian' ? '#581c87' : EARTH_STYLE[earthType].rim;
  const subHash = tileVisualHash(r, c, tile.variant);

  const sz = SUB_SIZE + 0.7;
  let subCellCount = 0;
  let filletCount = 0;
  let allSolidAndFlush = mask === SUB_FULL_MASK;

  const pushFillet = (
    cx: number,
    cy: number,
    ax: number,
    ay: number,
    bx: number,
    by: number
  ) => {
    if (filletCount >= FILLET_POOL.length) return;
    const f = FILLET_POOL[filletCount++];
    f.cx = cx;
    f.cy = cy;
    f.ax = ax;
    f.ay = ay;
    f.bx = bx;
    f.by = by;
  };

  for (let sr = 0; sr < SUB_RES; sr++) {
    for (let sc = 0; sc < SUB_RES; sc++) {
      const globalSr = r * SUB_RES + sr;
      const globalSc = c * SUB_RES + sc;
      const topS = isVisualSubSolid(rows, globalSr - 1, globalSc);
      const botS = isVisualSubSolid(rows, globalSr + 1, globalSc);
      const leftS = isVisualSubSolid(rows, globalSr, globalSc - 1);
      const rightS = isVisualSubSolid(rows, globalSr, globalSc + 1);
      const sx = x + sc * SUB_SIZE;
      const sy = y + sr * SUB_SIZE;

      if (((mask >> (sr * SUB_RES + sc)) & 1) === 0) {
        allSolidAndFlush = false;
        const f = 5.5;
        if (topS && leftS && isVisualSubSolid(rows, globalSr - 1, globalSc - 1)) {
          pushFillet(sx, sy, sx + f, sy, sx, sy + f);
        }
        if (topS && rightS && isVisualSubSolid(rows, globalSr - 1, globalSc + 1)) {
          pushFillet(sx + SUB_SIZE, sy, sx + SUB_SIZE - f, sy, sx + SUB_SIZE, sy + f);
        }
        if (botS && leftS && isVisualSubSolid(rows, globalSr + 1, globalSc - 1)) {
          pushFillet(sx, sy + SUB_SIZE, sx + f, sy + SUB_SIZE, sx, sy + SUB_SIZE - f);
        }
        if (botS && rightS && isVisualSubSolid(rows, globalSr + 1, globalSc + 1)) {
          pushFillet(
            sx + SUB_SIZE,
            sy + SUB_SIZE,
            sx + SUB_SIZE - f,
            sy + SUB_SIZE,
            sx + SUB_SIZE,
            sy + SUB_SIZE - f
          );
        }
        continue;
      }

      if (!topS || !botS || !leftS || !rightS) {
        allSolidAndFlush = false;
      }

      const cell = SUB_CELL_POOL[subCellCount++];
      cell.sr = sr;
      cell.sc = sc;
      cell.sx = sx;
      cell.sy = sy;
      cell.topS = topS;
      cell.botS = botS;
      cell.leftS = leftS;
      cell.rightS = rightS;
      cell.stl = !topS && !leftS ? 6.5 : 0;
      cell.str = !topS && !rightS ? 6.5 : 0;
      cell.sbr = !botS && !rightS ? 6.5 : 0;
      cell.sbl = !botS && !leftS ? 6.5 : 0;
    }
  }

  // Draw batched concave corner fillets (one fill path + one stroke path)
  if (filletCount > 0) {
    ctx.fillStyle = baseColor;
    ctx.beginPath();
    for (let i = 0; i < filletCount; i++) {
      const wf = FILLET_POOL[i];
      const ox = wf.cx <= x + SUB_SIZE * 2 ? -0.4 : 0.4;
      const oy = wf.cy <= y + SUB_SIZE * 2 ? -0.4 : 0.4;
      ctx.moveTo(wf.cx + ox, wf.cy + oy);
      ctx.lineTo(wf.ax, wf.ay + oy);
      ctx.lineTo(wf.ax, wf.ay);
      ctx.quadraticCurveTo(wf.cx, wf.cy, wf.bx, wf.by);
      ctx.lineTo(wf.bx + ox, wf.by);
      ctx.closePath();
    }
    ctx.fill();

    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    for (let i = 0; i < filletCount; i++) {
      const wf = FILLET_POOL[i];
      ctx.moveTo(wf.ax, wf.ay);
      ctx.quadraticCurveTo(wf.cx, wf.cy, wf.bx, wf.by);
    }
    ctx.stroke();
  }

  if (subCellCount > 0) {
    if (allSolidAndFlush) {
      // Fast path when all 16 sub-cells are solid and touching solid neighbors
      ctx.fillStyle = baseColor;
      ctx.fillRect(x - 0.4, y - 0.4, TILE_SIZE + 0.8, TILE_SIZE + 0.8);
      if (tile.decor === 'obsidian') {
        drawObsidianTile(ctx, x, y, TILE_SIZE, subHash);
      } else {
        drawEarthSurfacePattern(ctx, earthType, tile.variant, r, c, x, y, TILE_SIZE);
        if (tile.decor) {
          drawSolidEarthDecor(ctx, tile.decor, x, y, TILE_SIZE, tile.decorFlip);
        }
      }
      drawMaterialBlendSeam(ctx, rows, r, c, tile, x, y, TILE_SIZE);
      return;
    }

    const edgeOut = (sr: number, sc: number, dirBit: number) =>
      1.6 + (((subHash >>> ((sr * 4 + sc + dirBit) % 16)) & 3) * 0.75);

    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < subCellCount; i++) {
      const cell = SUB_CELL_POOL[i];
      if (cell.stl === 0 && cell.str === 0 && cell.sbr === 0 && cell.sbl === 0) {
        ctx.rect(cell.sx, cell.sy, sz, sz);
      } else {
        ROUND_RADII_SCRATCH[0] = cell.stl;
        ROUND_RADII_SCRATCH[1] = cell.str;
        ROUND_RADII_SCRATCH[2] = cell.sbr;
        ROUND_RADII_SCRATCH[3] = cell.sbl;
        ctx.roundRect(cell.sx, cell.sy, sz, sz, ROUND_RADII_SCRATCH);
      }
      if (!cell.topS) {
        const b = edgeOut(cell.sr, cell.sc, 0);
        const lx = cell.sx + (cell.stl ? 4 : 0);
        const rx = cell.sx + SUB_SIZE - (cell.str ? 4 : 0);
        ctx.moveTo(lx, cell.sy + 0.5);
        ctx.quadraticCurveTo((lx + rx) * 0.5, cell.sy - b, rx, cell.sy + 0.5);
      }
      if (!cell.botS) {
        const b = edgeOut(cell.sr, cell.sc, 1);
        const lx = cell.sx + (cell.sbl ? 4 : 0);
        const rx = cell.sx + SUB_SIZE - (cell.sbr ? 4 : 0);
        ctx.moveTo(lx, cell.sy + SUB_SIZE - 0.5);
        ctx.quadraticCurveTo((lx + rx) * 0.5, cell.sy + SUB_SIZE + b, rx, cell.sy + SUB_SIZE - 0.5);
      }
      if (!cell.leftS) {
        const b = edgeOut(cell.sr, cell.sc, 2);
        const ty = cell.sy + (cell.stl ? 4 : 0);
        const by = cell.sy + SUB_SIZE - (cell.sbl ? 4 : 0);
        ctx.moveTo(cell.sx + 0.5, ty);
        ctx.quadraticCurveTo(cell.sx - b, (ty + by) * 0.5, cell.sx + 0.5, by);
      }
      if (!cell.rightS) {
        const b = edgeOut(cell.sr, cell.sc, 3);
        const ty = cell.sy + (cell.str ? 4 : 0);
        const by = cell.sy + SUB_SIZE - (cell.sbr ? 4 : 0);
        ctx.moveTo(cell.sx + SUB_SIZE - 0.5, ty);
        ctx.quadraticCurveTo(cell.sx + SUB_SIZE + b, (ty + by) * 0.5, cell.sx + SUB_SIZE - 0.5, by);
      }
    }
    ctx.fillStyle = baseColor;
    ctx.fill();
    ctx.clip();

    if (earthType === 'dirt') {
      ctx.fillStyle = 'rgba(124, 81, 52, 0.52)';
      ctx.beginPath();
      for (let i = 0; i < subCellCount; i++) {
        const cell = SUB_CELL_POOL[i];
        if (!cell.topS) {
          ROUND_RADII_SCRATCH[0] = cell.stl;
          ROUND_RADII_SCRATCH[1] = cell.str;
          ROUND_RADII_SCRATCH[2] = 2;
          ROUND_RADII_SCRATCH[3] = 2;
          ctx.roundRect(cell.sx, cell.sy + 0.5, sz, 5.5, ROUND_RADII_SCRATCH);
        }
      }
      ctx.fill();
    }

    if (tile.decor === 'obsidian') {
      drawObsidianTile(ctx, x, y, TILE_SIZE, subHash);
    } else {
      drawEarthSurfacePattern(ctx, earthType, tile.variant, r, c, x, y, TILE_SIZE);
      if (tile.decor) {
        drawSolidEarthDecor(ctx, tile.decor, x, y, TILE_SIZE, tile.decorFlip);
      }
    }
    ctx.restore();

    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < subCellCount; i++) {
      const cell = SUB_CELL_POOL[i];
      if (!cell.topS) {
        const b = edgeOut(cell.sr, cell.sc, 0);
        const lx = cell.sx + (cell.stl ? 4 : 0);
        const rx = cell.sx + SUB_SIZE - (cell.str ? 4 : 0);
        ctx.moveTo(lx, cell.sy + 0.5);
        ctx.quadraticCurveTo((lx + rx) * 0.5, cell.sy - b, rx, cell.sy + 0.5);
      }
      if (!cell.botS) {
        const b = edgeOut(cell.sr, cell.sc, 1);
        const lx = cell.sx + (cell.sbl ? 4 : 0);
        const rx = cell.sx + SUB_SIZE - (cell.sbr ? 4 : 0);
        ctx.moveTo(lx, cell.sy + SUB_SIZE - 0.5);
        ctx.quadraticCurveTo((lx + rx) * 0.5, cell.sy + SUB_SIZE + b, rx, cell.sy + SUB_SIZE - 0.5);
      }
      if (!cell.leftS) {
        const b = edgeOut(cell.sr, cell.sc, 2);
        const ty = cell.sy + (cell.stl ? 4 : 0);
        const by = cell.sy + SUB_SIZE - (cell.sbl ? 4 : 0);
        ctx.moveTo(cell.sx + 0.5, ty);
        ctx.quadraticCurveTo(cell.sx - b, (ty + by) * 0.5, cell.sx + 0.5, by);
      }
      if (!cell.rightS) {
        const b = edgeOut(cell.sr, cell.sc, 3);
        const ty = cell.sy + (cell.str ? 4 : 0);
        const by = cell.sy + SUB_SIZE - (cell.sbr ? 4 : 0);
        ctx.moveTo(cell.sx + SUB_SIZE - 0.5, ty);
        ctx.quadraticCurveTo(cell.sx + SUB_SIZE + b, (ty + by) * 0.5, cell.sx + SUB_SIZE - 0.5, by);
      }
      if (cell.stl) {
        ctx.moveTo(cell.sx + 0.5, cell.sy + 4);
        ctx.quadraticCurveTo(cell.sx + 0.5, cell.sy + 0.5, cell.sx + 4, cell.sy + 0.5);
      }
      if (cell.str) {
        ctx.moveTo(cell.sx + SUB_SIZE - 4, cell.sy + 0.5);
        ctx.quadraticCurveTo(cell.sx + SUB_SIZE - 0.5, cell.sy + 0.5, cell.sx + SUB_SIZE - 0.5, cell.sy + 4);
      }
      if (cell.sbr) {
        ctx.moveTo(cell.sx + SUB_SIZE - 0.5, cell.sy + SUB_SIZE - 4);
        ctx.quadraticCurveTo(cell.sx + SUB_SIZE - 0.5, cell.sy + SUB_SIZE - 0.5, cell.sx + SUB_SIZE - 4, cell.sy + SUB_SIZE - 0.5);
      }
      if (cell.sbl) {
        ctx.moveTo(cell.sx + 4, cell.sy + SUB_SIZE - 0.5);
        ctx.quadraticCurveTo(cell.sx + 0.5, cell.sy + SUB_SIZE - 0.5, cell.sx + 0.5, cell.sy + SUB_SIZE - 4);
      }
    }
    ctx.stroke();
  }

  drawMaterialBlendSeam(ctx, rows, r, c, tile, x, y, TILE_SIZE);
}

function earthBlendPriority(type: EarthTileType | null): number {
  return type ? EARTH_STYLE[type].priority : 0;
}

function earthBlendPalette(
  type: EarthTileType,
  r: number,
  c: number,
  variant: number
): { main: string; speck: string } {
  return { main: earthToneFor(type, r, c, variant), speck: EARTH_STYLE[type].speck };
}

/**
 * Terraria-style organic scalloped border blending where two different earth
 * materials (dirt, clay, rock — including embedded props/boulders/roots) meet.
 */
const BLEND_DIRS = [
  { dr: -1, dc: 0, edge: 'top' as const },
  { dr: 1, dc: 0, edge: 'bottom' as const },
  { dr: 0, dc: -1, edge: 'left' as const },
  { dr: 0, dc: 1, edge: 'right' as const },
] as const;

const TONE_RANK = [2, 1, 3, 0] as const;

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
  const myKind = isEarthTileType(tile.type) ? tile.type : effectiveEarthKind(rows, r, c);
  const myPriority = earthBlendPriority(myKind);
  if (myPriority === 0) return;

  for (const { dr, dc, edge } of BLEND_DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    const neighbor = rows[nr]?.[nc];
    const nbKind = effectiveEarthKind(rows, nr, nc);
    if (!neighbor || !nbKind) continue;

    if (nbKind !== myKind) {
      const neighborPriority = earthBlendPriority(nbKind);
      if (neighborPriority <= myPriority) continue;
    } else {
      // Also blend adjacent same-material blocks that have different color tones (e.g. lighter vs darker dirt)
      const myTone = earthToneFor(myKind, r, c, tile.variant);
      const nbTone = earthToneFor(nbKind, nr, nc, neighbor.variant);
      if (myTone === nbTone) continue;
      const myIdx = tileVisualHash(r, c, tile.variant) % 4;
      const nbIdx = tileVisualHash(nr, nc, neighbor.variant) % 4;
      if (TONE_RANK[nbIdx] <= TONE_RANK[myIdx]) continue;
    }

    const pal = earthBlendPalette(nbKind, nr, nc, neighbor.variant);
    const seed = (r * 31 + c * 17 + tile.variant) & 7;

    // Batch all curved earth lobes & transition specks for this edge into 2 path fills total
    ctx.fillStyle = pal.main;
    ctx.beginPath();
    let hasLobe = false;
    let hasSpeck = false;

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

      hasLobe = true;
      const depth = 5.5 + ((seg + seed) % 3) * 1.9;
      const offset = seg * SUB_SIZE;

      if (edge === 'top') {
        ctx.moveTo(x + offset - 0.5, y - 0.5);
        ctx.quadraticCurveTo(
          x + offset + SUB_SIZE * 0.5,
          y + depth * 1.65,
          x + offset + SUB_SIZE + 0.5,
          y - 0.5
        );
      } else if (edge === 'bottom') {
        ctx.moveTo(x + offset - 0.5, y + s + 0.5);
        ctx.quadraticCurveTo(
          x + offset + SUB_SIZE * 0.5,
          y + s - depth * 1.65,
          x + offset + SUB_SIZE + 0.5,
          y + s + 0.5
        );
      } else if (edge === 'left') {
        ctx.moveTo(x - 0.5, y + offset - 0.5);
        ctx.quadraticCurveTo(
          x + depth * 1.65,
          y + offset + SUB_SIZE * 0.5,
          x - 0.5,
          y + offset + SUB_SIZE + 0.5
        );
      } else {
        ctx.moveTo(x + s + 0.5, y + offset - 0.5);
        ctx.quadraticCurveTo(
          x + s - depth * 1.65,
          y + offset + SUB_SIZE * 0.5,
          x + s + 0.5,
          y + offset + SUB_SIZE + 0.5
        );
      }

      if ((seg + seed) % 2 === 0) hasSpeck = true;
    }
    if (hasLobe) ctx.fill();

    if (hasSpeck) {
      ctx.fillStyle = pal.speck;
      ctx.beginPath();
      for (let seg = 0; seg < SUB_RES; seg++) {
        if ((seg + seed) % 2 !== 0) continue;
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

        const depth = 5.5 + ((seg + seed) % 3) * 1.9;
        const offset = seg * SUB_SIZE;
        let sxPos = 0;
        let syPos = 0;
        if (edge === 'top') {
          sxPos = x + offset + 6;
          syPos = y + depth + 2.8;
        } else if (edge === 'bottom') {
          sxPos = x + offset + 6;
          syPos = y + s - depth - 2.8;
        } else if (edge === 'left') {
          sxPos = x + depth + 2.8;
          syPos = y + offset + 6;
        } else {
          sxPos = x + s - depth - 2.8;
          syPos = y + offset + 6;
        }
        ctx.moveTo(sxPos + 2.2, syPos);
        ctx.arc(sxPos, syPos, 2.2, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }
}

function drawCavernBackdrop(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = 'rgba(10, 8, 8, 0.42)';
  ctx.fillRect(x, y, s, s);
}

const GOLD_GLOW_CACHE = new Map<number, HTMLCanvasElement>();

function getGoldGlowSprite(radius: number, innerAlpha: number, midAlpha: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = (radius << 16) | (Math.round(innerAlpha * 100) << 8) | Math.round(midAlpha * 100);
  const existing = GOLD_GLOW_CACHE.get(key);
  if (existing) return existing;

  const size = Math.ceil(radius * 2 + 2);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const gctx = canvas.getContext('2d');
  if (!gctx) return null;

  const center = size / 2;
  const grad = gctx.createRadialGradient(center, center, 1, center, center, radius);
  grad.addColorStop(0, `rgba(254, 240, 138, ${innerAlpha})`);
  grad.addColorStop(0.55, `rgba(250, 204, 21, ${midAlpha})`);
  grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, size, size);

  if (GOLD_GLOW_CACHE.size < 16) {
    GOLD_GLOW_CACHE.set(key, canvas);
  }
  return canvas;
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
  const sprite = getGoldGlowSprite(22, 0.55, 0.28);
  if (sprite) {
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * pulse;
    ctx.drawImage(sprite, cx - sprite.width / 2, cy - sprite.height / 2);
    ctx.globalAlpha = prevAlpha;
    return;
  }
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
  alpha: number,
  color = '#fef9c3'
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - size);
  ctx.quadraticCurveTo(cx + size * 0.18, cy - size * 0.18, cx + size, cy);
  ctx.quadraticCurveTo(cx + size * 0.18, cy + size * 0.18, cx, cy + size);
  ctx.quadraticCurveTo(cx - size * 0.18, cy + size * 0.18, cx - size, cy);
  ctx.quadraticCurveTo(cx - size * 0.18, cy - size * 0.18, cx, cy - size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const POSITIVE_GLOW_CACHE = new Map<string, HTMLCanvasElement>();

function getPositiveGlowSprite(auraRgb: string, radius: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = `${auraRgb}|${radius}`;
  const existing = POSITIVE_GLOW_CACHE.get(key);
  if (existing) return existing;

  const size = Math.ceil(radius * 2 + 2);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const gctx = canvas.getContext('2d');
  if (!gctx) return null;

  const center = size / 2;
  const grad = gctx.createRadialGradient(center, center, 2, center, center, radius);
  grad.addColorStop(0, `rgba(${auraRgb}, 0.24)`);
  grad.addColorStop(0.65, `rgba(${auraRgb}, 0.1)`);
  grad.addColorStop(1, `rgba(${auraRgb}, 0)`);
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, size, size);

  if (POSITIVE_GLOW_CACHE.size < 32) {
    POSITIVE_GLOW_CACHE.set(key, canvas);
  }
  return canvas;
}

function drawPositiveItemGlint(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  time: number,
  phase: number,
  auraRgb: string,
  sparkleColor: string,
  radius = 19
): void {
  const pulse = 0.55 + 0.45 * Math.sin(time * 4.5 + phase * 0.05);
  const glowSprite = getPositiveGlowSprite(auraRgb, radius);
  if (glowSprite) {
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * pulse;
    ctx.drawImage(glowSprite, cx - glowSprite.width / 2, cy - glowSprite.height / 2);
    ctx.globalAlpha = prevAlpha;
  } else {
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, radius);
    grad.addColorStop(0, `rgba(${auraRgb}, ${(0.24 * pulse).toFixed(3)})`);
    grad.addColorStop(0.65, `rgba(${auraRgb}, ${(0.1 * pulse).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${auraRgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Periodic traveling 4-point star glint marking positive collectibles
  const cycle = ((time * 0.95 + Math.abs(phase) * 0.017) % 1 + 1) % 1;
  if (cycle < 0.52) {
    const p = cycle / 0.52;
    const alpha = Math.sin(p * Math.PI) * 0.92;
    const gx = cx - 8 + p * 16;
    const gy = cy - 9 + Math.sin(p * Math.PI) * -2;
    drawGoldSparkle(ctx, gx, gy, 4.2 + Math.sin(p * Math.PI) * 2.2, alpha, sparkleColor);
  }
}

const BOULDER_POLYGONS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  // 0: Broad craggy slab-stone
  [
    [-17, -14],
    [-4, -20],
    [11, -18],
    [21, -7],
    [22, 8],
    [15, 19],
    [-3, 21],
    [-19, 17],
    [-23, 3],
  ],
  // 1: Jagged faceted monolith
  [
    [-11, -21],
    [5, -22],
    [19, -11],
    [21, 5],
    [11, 20],
    [-6, 22],
    [-19, 12],
    [-21, -6],
  ],
  // 2: Tilted cleft boulder with notched flank
  [
    [-19, -16],
    [-2, -21],
    [16, -15],
    [22, -2],
    [14, 5],
    [20, 14],
    [4, 21],
    [-16, 18],
    [-22, 4],
  ],
  // 3: Heavy asymmetric cave outcrop
  [
    [-21, -10],
    [-10, -20],
    [7, -17],
    [16, -21],
    [22, -5],
    [18, 13],
    [6, 21],
    [-12, 19],
    [-22, 9],
  ],
  // 4: Stepped basalt quarry chunk
  [
    [-18, -19],
    [2, -20],
    [9, -14],
    [21, -13],
    [22, 7],
    [13, 20],
    [-9, 21],
    [-21, 12],
    [-21, -4],
  ],
];

const BOULDER_BANDS: ReadonlyArray<{ y: number; h: number; color: string; jag: number }> = [
  { y: -24, h: 6, color: '#586478', jag: 2.2 },
  { y: -18, h: 5.5, color: '#07080c', jag: 2.6 },
  { y: -12.5, h: 5, color: '#94a3b8', jag: 2.0 },
  { y: -7.5, h: 6, color: '#1b202b', jag: 2.8 },
  { y: -1.5, h: 5.5, color: '#64748b', jag: 2.4 },
  { y: 4, h: 6.5, color: '#06070a', jag: 2.6 },
  { y: 10.5, h: 5, color: '#7c8ba1', jag: 2.0 },
  { y: 15.5, h: 8, color: '#141821', jag: 2.2 },
];

const BOULDER_SPRITE_PAD = 4;
const BOULDER_SPRITE_SIZE = TILE_SIZE + BOULDER_SPRITE_PAD * 2;
const BOULDER_SPRITE_CACHE = new Map<number, HTMLCanvasElement>();

function getBoulderSprite(hash: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const shapeKind = hash % 5;
  const mirrorBit = (hash >>> 3) & 1;
  const tiltIdx = (hash >>> 6) % 5;
  const hasCrystal = (hash >>> 9) % 4 === 0 ? 1 : 0;
  const jitterSeed = hash & 0xf;
  const cacheKey =
    shapeKind | (mirrorBit << 3) | (tiltIdx << 4) | (hasCrystal << 7) | (jitterSeed << 8);

  const cached = BOULDER_SPRITE_CACHE.get(cacheKey);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = BOULDER_SPRITE_SIZE;
  canvas.height = BOULDER_SPRITE_SIZE;
  const bctx = canvas.getContext('2d');
  if (!bctx) return null;

  const s = TILE_SIZE;
  const cx = BOULDER_SPRITE_PAD + s / 2;
  const cy = BOULDER_SPRITE_PAD + s / 2;
  const basePts = BOULDER_POLYGONS[shapeKind];
  const mirrorX = mirrorBit === 1 ? -1 : 1;

  const tracePath = (ox: number, oy: number, scale: number) => {
    bctx.beginPath();
    for (let i = 0; i < basePts.length; i++) {
      const [px, py] = basePts[i];
      const jx = (((jitterSeed >>> (i % 4)) & 3) - 1.5) * 1.4;
      const jy = (((jitterSeed >>> ((i + 2) % 4)) & 3) - 1.5) * 1.4;
      const vx = ox + (px * mirrorX + jx) * scale;
      const vy = oy + (py + jy) * scale;
      if (i === 0) bctx.moveTo(vx, vy);
      else bctx.lineTo(vx, vy);
    }
    bctx.closePath();
  };

  // Shadow
  bctx.fillStyle = 'rgba(8, 7, 7, 0.62)';
  tracePath(cx + 1, cy + 2.5, 1.04);
  bctx.fill();

  bctx.save();
  tracePath(cx, cy, 1);
  bctx.clip();

  bctx.fillStyle = '#14171f';
  bctx.fillRect(BOULDER_SPRITE_PAD, BOULDER_SPRITE_PAD, s, s);

  bctx.save();
  bctx.translate(cx, cy);
  bctx.rotate((tiltIdx - 2) * 0.14);

  const radius = s * 0.48;
  for (let b = 0; b < BOULDER_BANDS.length; b++) {
    const band = BOULDER_BANDS[b];
    bctx.fillStyle = band.color;
    bctx.beginPath();
    bctx.moveTo(-radius - 4, band.y);
    for (let sx = -radius - 4; sx <= radius + 4; sx += 7) {
      const j = (((jitterSeed + b * 19 + Math.round(sx) * 7) % 5) - 2) * (band.jag * 0.45);
      bctx.lineTo(sx, band.y + j);
    }
    for (let sx = radius + 4; sx >= -radius - 4; sx -= 7) {
      const j = (((jitterSeed + b * 29 + Math.round(sx) * 11) % 5) - 2) * (band.jag * 0.45);
      bctx.lineTo(sx, band.y + band.h + j);
    }
    bctx.closePath();
    bctx.fill();
  }

  bctx.strokeStyle = '#050609';
  bctx.lineWidth = 1.9;
  bctx.beginPath();
  bctx.moveTo(-14, -9);
  bctx.lineTo(-3, -2);
  bctx.lineTo(6, -5);
  bctx.lineTo(15, 3);
  bctx.moveTo(-11, 9);
  bctx.lineTo(1, 5);
  bctx.lineTo(12, 11);
  bctx.stroke();

  bctx.strokeStyle = 'rgba(226, 232, 240, 0.38)';
  bctx.lineWidth = 1.3;
  bctx.beginPath();
  bctx.moveTo(-13, -11);
  bctx.lineTo(-2, -10.5);
  bctx.moveTo(-8, 0);
  bctx.lineTo(6, -0.5);
  bctx.stroke();
  bctx.restore();

  const rockGrad = bctx.createLinearGradient(
    BOULDER_SPRITE_PAD + 4,
    BOULDER_SPRITE_PAD + 4,
    BOULDER_SPRITE_PAD + s - 4,
    BOULDER_SPRITE_PAD + s - 4
  );
  rockGrad.addColorStop(0, 'rgba(241, 245, 249, 0.2)');
  rockGrad.addColorStop(0.45, 'rgba(15, 23, 42, 0)');
  rockGrad.addColorStop(1, 'rgba(2, 4, 8, 0.62)');
  bctx.fillStyle = rockGrad;
  bctx.fillRect(BOULDER_SPRITE_PAD, BOULDER_SPRITE_PAD, s, s);

  if (hasCrystal) {
    bctx.fillStyle = '#94a3b8';
    bctx.beginPath();
    bctx.moveTo(cx + 6, cy - 6);
    bctx.lineTo(cx + 10, cy - 9);
    bctx.lineTo(cx + 11, cy - 3);
    bctx.closePath();
    bctx.fill();
  }
  bctx.restore();

  bctx.strokeStyle = '#050609';
  bctx.lineWidth = 2.4;
  bctx.lineJoin = 'round';
  tracePath(cx, cy, 1);
  bctx.stroke();

  if (BOULDER_SPRITE_CACHE.size < 160) {
    BOULDER_SPRITE_CACHE.set(cacheKey, canvas);
  }
  return canvas;
}

const PIPE_PALETTES = [
  // 0: Brushed industrial steel
  {
    stop0: '#334155',
    stop1: '#94a3b8',
    stop2: '#475569',
    stop3: '#1e293b',
    flange: '#64748b',
    endCap: '#475569',
    outline: '#0f172a',
  },
  // 1: Heavily rusted iron
  {
    stop0: '#4a2a1d',
    stop1: '#945232',
    stop2: '#5c2e1b',
    stop3: '#29150d',
    flange: '#7c3d21',
    endCap: '#5c2b16',
    outline: '#1c0f0a',
  },
  // 2: Burnished copper
  {
    stop0: '#7c2d12',
    stop1: '#ea8c55',
    stop2: '#b4532a',
    stop3: '#4a1d0b',
    flange: '#c26538',
    endCap: '#9a3412',
    outline: '#2b1006',
  },
  // 3: Oxidized verdigris brass
  {
    stop0: '#2f4a43',
    stop1: '#689485',
    stop2: '#3e6358',
    stop3: '#1d2e29',
    flange: '#8c6b32',
    endCap: '#6b5125',
    outline: '#0f1d19',
  },
] as const;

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
    isEarthTileType(tile.type) &&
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
      drawTunnelCornerFillets(ctx, rows, r, c, x, y, s, n);
      if (tile.decor) {
        const below = rows[r + 1]?.[c];
        const floorReady = canRenderEmptyDecor(
          tile.decor,
          below,
          isSolidTile(below?.type ?? 'empty')
        );
        if (floorReady) {
          drawTileDecor(
            ctx,
            tile.decor,
            x,
            y,
            s,
            time,
            tile.hp < tile.maxHp,
            tile.decorFlip
          );
        }
      }
      return;
    }

    case 'dirt':
    case 'clay':
    case 'rock':
    case 'ruin_stone':
    case 'moss_earth':
    case 'hellstone': {
      const kind = tile.type;
      const hash = tileVisualHash(r, c, tile.variant);
      const baseColor = tile.decor === 'obsidian' ? '#150a22' : earthToneFor(kind, r, c, tile.variant);

      if (n.top && n.bottom && n.left && n.right) {
        // Fast path for flush interior blocks: zero clip() or rim curve work
        ctx.fillStyle = baseColor;
        ctx.fillRect(x - 0.4, y - 0.4, s + 0.8, s + 0.8);
        if (tile.decor === 'obsidian') {
          drawObsidianTile(ctx, x, y, s, hash);
        } else {
          drawEarthSurfacePattern(ctx, kind, tile.variant, r, c, x, y, s);
          if (tile.decor) {
            drawSolidEarthDecor(ctx, tile.decor, x, y, s, tile.decorFlip);
          }
        }
        drawMaterialBlendSeam(ctx, rows, r, c, tile, x, y, s);
        break;
      }

      if (tl || tr || br || bl) drawCavernBackdrop(ctx, x, y, s);
      const rimColor = tile.decor === 'obsidian' ? '#581c87' : EARTH_STYLE[kind].rim;

      ctx.save();
      traceOrganicEarthBlock(ctx, x, y, s, n, hash);
      ctx.fillStyle = baseColor;
      ctx.fill();
      ctx.clip();

      if (tile.decor === 'obsidian') {
        drawObsidianTile(ctx, x, y, s, hash);
      } else {
        if (kind === 'dirt' && !n.top) {
          drawDirtTopCrust(ctx, rows, r, c, x, y, s, tl, tr);
        }
        drawEarthSurfacePattern(ctx, kind, tile.variant, r, c, x, y, s);
        if (tile.decor) {
          drawSolidEarthDecor(ctx, tile.decor, x, y, s, tile.decorFlip);
        }
      }
      ctx.restore();

      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      strokeOrganicEarthRim(ctx, rows, r, c, x, y, s, n, hash, tl, tr, br, bl);

      drawMaterialBlendSeam(ctx, rows, r, c, tile, x, y, s);
      break;
    }

    case 'boulder': {
      // Unbreakable bedrock boulder with pre-baked jagged silhouette sprites
      drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      const hash = tileVisualHash(r, c, tile.variant);
      const sprite = getBoulderSprite(hash);
      if (sprite) {
        ctx.drawImage(sprite, x - BOULDER_SPRITE_PAD, y - BOULDER_SPRITE_PAD);
        break;
      }

      // Fallback for non-DOM environments
      const cx = x + s / 2;
      const cy = y + s / 2;
      const basePts = BOULDER_POLYGONS[hash % 5];
      const mirrorX = ((hash >>> 3) & 1) === 1 ? -1 : 1;
      ctx.fillStyle = '#14171f';
      ctx.beginPath();
      for (let i = 0; i < basePts.length; i++) {
        const vx = cx + basePts[i][0] * mirrorX;
        const vy = cy + basePts[i][1];
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'root': {
      // Varied underground roots (bioluminescent teal-bark in Hollow Earth, rich wood bark elsewhere)
      const rootSoilKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      const isHollowRoot = rootSoilKind === 'moss_earth';

      const rootHash = tileVisualHash(r, c, tile.variant);
      const rootStyle = rootHash % 4;
      const rootWoodTones = isHollowRoot
        ? ['#0f766e', '#115e59', '#14847a', '#0d544f']
        : ['#995923', '#84481b', '#a8652c', '#763e15'];
      const rootMidTones = isHollowRoot
        ? ['#2dd4bf', '#14b8a6', '#5eead4', '#0f766e']
        : ['#8d5120', '#774018', '#995b27', '#6a3712'];
      const rootWood = rootWoodTones[(rootHash >>> 2) % rootWoodTones.length];
      const rootBranchWood = rootMidTones[(rootHash >>> 2) % rootMidTones.length];

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, s, s, [tl, tr, br, bl]);
      ctx.clip();

      // Mirror horizontally based on hash/variant so adjacent roots stay varied
      if ((rootHash & 1) === 1) {
        ctx.translate(x + s, y);
        ctx.scale(-1, 1);
        ctx.translate(-x, -y);
      }

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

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

        ctx.strokeStyle = rootBranchWood;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx1, cy1, x1, y1);
        ctx.stroke();
      };

      if (rootStyle === 1) {
        // 1: Sweeping horizontal crawling rhizome with feeder tendrils
        ctx.strokeStyle = '#6b3b16';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 12, y + 21);
        ctx.quadraticCurveTo(x + 9, y + 10, x + 5, y + 6);
        ctx.moveTo(x + 34, y + 25);
        ctx.quadraticCurveTo(x + 41, y + 14, x + 46, y + 9);
        ctx.moveTo(x + 25, y + 29);
        ctx.quadraticCurveTo(x + 29, y + 40, x + 36, y + s - 4);
        ctx.stroke();

        drawRootBranch(x + 18, y + 24, x + 13, y + 36, x + 7, y + s - 4, 3.8);
        drawRootBranch(x + 33, y + 25, x + 38, y + 34, x + 45, y + 44, 3.2);

        // Thick gnarled horizontal root snake across the block
        ctx.strokeStyle = '#3f200a';
        ctx.lineWidth = 10.5;
        ctx.beginPath();
        ctx.moveTo(x - 2, y + 22);
        ctx.bezierCurveTo(x + 16, y + 31, x + 32, y + 15, x + s + 2, y + 26);
        ctx.stroke();

        ctx.strokeStyle = rootWood;
        ctx.lineWidth = 6.8;
        ctx.beginPath();
        ctx.moveTo(x - 2, y + 22);
        ctx.bezierCurveTo(x + 16, y + 31, x + 32, y + 15, x + s + 2, y + 26);
        ctx.stroke();

        ctx.strokeStyle = '#c47d3d';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + 21);
        ctx.bezierCurveTo(x + 16, y + 29, x + 32, y + 14, x + s - 3, y + 24);
        ctx.stroke();
      } else if (rootStyle === 2) {
        // 2: Tangled knotty root nest radiating from center knot
        ctx.strokeStyle = '#6b3b16';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x + 16, y + 22);
        ctx.quadraticCurveTo(x + 7, y + 17, x + 4, y + 11);
        ctx.moveTo(x + 37, y + 24);
        ctx.quadraticCurveTo(x + 44, y + 18, x + 48, y + 12);
        ctx.moveTo(x + 14, y + 35);
        ctx.quadraticCurveTo(x + 7, y + 42, x + 4, y + s - 3);
        ctx.stroke();

        drawRootBranch(x + 6, y + 14, x + 21, y + 20, x + 45, y + 40, 4.4);
        drawRootBranch(x + 45, y + 12, x + 28, y + 24, x + 9, y + 44, 4.6);
        drawRootBranch(x + 26, y + 26, x + 33, y + 37, x + 30, y + s - 2, 3.6);

        // Central woody root knot highlight
        ctx.fillStyle = '#3f200a';
        ctx.beginPath();
        ctx.ellipse(x + 26, y + 25, 7.5, 6, 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rootWood;
        ctx.beginPath();
        ctx.ellipse(x + 26, y + 25, 5.2, 4, 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#c47d3d';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(x + 25, y + 24, 3, Math.PI * 0.9, Math.PI * 1.9);
        ctx.stroke();
      } else if (rootStyle === 3) {
        // 3: Heavy diagonal creeping tree-root & twin forks
        ctx.strokeStyle = '#6b3b16';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 19, y + 20);
        ctx.quadraticCurveTo(x + 9, y + 24, x + 5, y + 33);
        ctx.moveTo(x + 34, y + 24);
        ctx.quadraticCurveTo(x + 44, y + 20, x + 48, y + 14);
        ctx.stroke();

        drawRootBranch(x + 26, y + 26, x + 15, y + 33, x + 8, y + s - 3, 3.8);
        drawRootBranch(x + 28, y + 25, x + 35, y + 35, x + 42, y + s - 2, 4.2);

        // Heavy diagonal main root plunging from upper-left
        ctx.strokeStyle = '#3f200a';
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(x + 7, y - 2);
        ctx.bezierCurveTo(x + 15, y + 14, x + 23, y + 19, x + 32, y + 31);
        ctx.stroke();

        ctx.strokeStyle = rootWood;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(x + 7, y - 2);
        ctx.bezierCurveTo(x + 15, y + 14, x + 23, y + 19, x + 32, y + 31);
        ctx.stroke();

        ctx.strokeStyle = '#c47d3d';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(x + 6, y + 1);
        ctx.bezierCurveTo(x + 14, y + 14, x + 21, y + 18, x + 29, y + 29);
        ctx.stroke();
      } else {
        // 0: Classic branching vertical taproot & gnarled rootlets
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

        ctx.strokeStyle = rootWood;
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
      }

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
      // Varied wood & stone coffins (basic & ornate) buried vertically, horizontally, or at an angle
      const buried = isBuriedInStratum(rows, r, c);
      let bgKind: EarthTileType = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      } else {
        drawCavernBackdrop(ctx, x, y, s);
      }

      const cx = x + s / 2;
      const midY = y + s / 2;
      const cHash = tileVisualHash(r, c, tile.variant);
      // Skew slightly toward stone/ornate coffins in deeper crypts & bedrock
      const pool: ReadonlyArray<number> =
        r >= 150 ? [0, 2, 3, 3, 4, 4] : r >= 60 ? [0, 1, 2, 3, 4] : [0, 0, 1, 1, 2, 3];
      const coffinStyle = pool[cHash % pool.length];

      // Burial orientation: tilted/angled when encased inside dirt walls, flat/grounded when resting in open air
      const orientIdx = (cHash >>> 4) % 6;
      const diagSign = ((cHash >>> 7) & 1) === 1 ? 1 : -1;
      const angle = buried
        ? orientIdx <= 1
          ? 0
          : orientIdx === 2
          ? -0.34
          : orientIdx === 3
          ? 0.34
          : orientIdx === 4
          ? (Math.PI / 2) * diagSign
          : 0.78 * diagSign
        : (Math.PI / 2) * diagSign;
      const fitScale = buried
        ? orientIdx <= 1
          ? 1
          : orientIdx === 4
          ? 0.91
          : 0.94
        : 0.92;
      const groundShiftY = buried ? 0 : 9;

      const traceCoffinBody = (pad = 0) => {
        ctx.beginPath();
        ctx.moveTo(cx - (10 + pad), y + 5 - pad);
        ctx.lineTo(cx + (10 + pad), y + 5 - pad);
        ctx.lineTo(cx + (17 + pad), y + 18);
        ctx.lineTo(cx + (12 + pad), y + s - 5 + pad);
        ctx.lineTo(cx - (12 + pad), y + s - 5 + pad);
        ctx.lineTo(cx - (17 + pad), y + 18);
        ctx.closePath();
      };

      if (!buried) {
        // Grounded floor shadow directly beneath exposed coffins resting on tunnel/cavern floors
        ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
        ctx.beginPath();
        ctx.ellipse(cx, y + s - 2.5, 20, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(cx, midY + groundShiftY);
      ctx.rotate(angle);
      ctx.scale(fitScale, fitScale);
      ctx.translate(-cx, -midY);

      // Recessed grave pocket shadow
      ctx.fillStyle = 'rgba(10, 7, 6, 0.6)';
      traceCoffinBody(2.2);
      ctx.fill();

      if (coffinStyle === 0) {
        // 0: Basic pine/oak wooden coffin with brass cross
        ctx.fillStyle = '#73411f';
        traceCoffinBody(0);
        ctx.fill();
        ctx.strokeStyle = '#381e0c';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Subtle vertical wood plank seams
        ctx.strokeStyle = 'rgba(42, 20, 8, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - 4.5, y + 6);
        ctx.lineTo(cx - 5.5, y + s - 6);
        ctx.moveTo(cx + 4.5, y + 6);
        ctx.lineTo(cx + 5.5, y + s - 6);
        ctx.stroke();

        ctx.fillStyle = '#eab308';
        ctx.fillRect(cx - 2, y + 11, 4, s - 22);
        ctx.fillRect(cx - 7, y + 17, 14, 3.5);
      } else if (coffinStyle === 1) {
        // 1: Weathered dark walnut coffin with riveted iron straps
        ctx.fillStyle = '#54301b';
        traceCoffinBody(0);
        ctx.fill();
        ctx.strokeStyle = '#29150a';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Iron horizontal binding bands & corner nails
        ctx.fillStyle = '#475569';
        ctx.fillRect(cx - 12.5, y + 14, 25, 3.5);
        ctx.fillRect(cx - 12, y + s - 16, 24, 3.5);
        ctx.fillStyle = '#94a3b8';
        for (const rx of [cx - 9, cx, cx + 9]) {
          ctx.fillRect(rx - 0.8, y + 15, 1.6, 1.6);
          ctx.fillRect(rx - 0.8, y + s - 15, 1.6, 1.6);
        }

        // Small tarnished bronze cross
        ctx.fillStyle = '#a16207';
        ctx.fillRect(cx - 1.5, y + 20, 3, 12);
        ctx.fillRect(cx - 4.5, y + 23, 9, 2.6);
      } else if (coffinStyle === 2) {
        // 2: Ornate mahogany & velvet inlaid gilded coffin
        ctx.fillStyle = '#6b261b';
        traceCoffinBody(0);
        ctx.fill();
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 2.1;
        ctx.stroke();

        // Crimson velvet inner lid panel
        ctx.fillStyle = '#451218';
        traceCoffinBody(-3.5);
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Ornate flared gold cross & medallion rivets
        ctx.fillStyle = '#facc15';
        ctx.fillRect(cx - 1.8, y + 12, 3.6, s - 24);
        ctx.fillRect(cx - 6.5, y + 17.5, 13, 3.2);
        ctx.beginPath();
        ctx.arc(cx, y + 19, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(cx - 6, y + 7.5, 2, 2);
        ctx.fillRect(cx + 4, y + 7.5, 2, 2);
      } else if (coffinStyle === 3) {
        // 3: Carved rough-hewn limestone casket (basic stone coffin)
        ctx.fillStyle = '#64748b';
        traceCoffinBody(0);
        ctx.fill();
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Recessed stone lid slab + weathered crack
        ctx.fillStyle = '#7c8ba1';
        traceCoffinBody(-3.2);
        ctx.fill();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.fillRect(cx - 2, y + 12, 4, s - 24);
        ctx.fillRect(cx - 6.5, y + 18, 13, 3.5);

        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(cx - 10, y + 32);
        ctx.lineTo(cx - 2, y + 35);
        ctx.lineTo(cx + 5, y + 41);
        ctx.stroke();
      } else {
        // 4: Elaborate ancient crypt sarcophagus (dark carved granite + gold trim)
        ctx.fillStyle = '#3b4658';
        traceCoffinBody(0);
        ctx.fill();
        ctx.strokeStyle = '#ca8a04';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Stepped inner marble lid panel
        ctx.fillStyle = '#526075';
        traceCoffinBody(-3.5);
        ctx.fill();
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Gilded emblem crest & corner studs
        ctx.fillStyle = '#eab308';
        ctx.beginPath();
        ctx.arc(cx, y + 18, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(cx - 1.6, y + 22, 3.2, 16);
        ctx.fillRect(cx - 7, y + 26, 14, 2.8);
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(cx, y + 18, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (buried) {
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
        ctx.beginPath();
        ctx.ellipse(cx - 7, y + s - 7, 6.5, 2.8, 0.2, 0, Math.PI * 2);
        ctx.ellipse(cx + 8, y + s - 6, 6, 2.6, -0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'gravel': {
      // Loose pebble/rubble pocket embedded in surrounding earth (4 geological styles)
      drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      ctx.fillStyle = 'rgba(14, 11, 10, 0.56)';
      ctx.beginPath();
      ctx.roundRect(x + 4, y + 4, s - 8, s - 8, 10);
      ctx.fill();

      const shakeX = tile.fuseTimer !== undefined ? Math.sin(time * 48) * 2.5 : 0;
      const gHash = tileVisualHash(r, c, tile.variant);
      const gStyle = gHash % 4;
      const flipG = ((gHash >>> 2) & 1) === 1;

      if (gStyle === 1) {
        // Jagged angular crushed slate scree
        const shards = [
          { px: 16, py: 15, rx: 8, ry: 6, rot: 0.3, c: '#64748b' },
          { px: 34, py: 14, rx: 9, ry: 5.5, rot: -0.4, c: '#94a3b8' },
          { px: 25, py: 25, rx: 8.5, ry: 6.5, rot: 0.7, c: '#475569' },
          { px: 14, py: 32, rx: 7.5, ry: 6, rot: -0.2, c: '#cbd5e1' },
          { px: 38, py: 31, rx: 7.5, ry: 6.5, rot: 0.5, c: '#64748b' },
          { px: 24, py: 39, rx: 9, ry: 5.5, rot: -0.15, c: '#78716c' },
        ];
        shards.forEach((sh, idx) => {
          const sx = x + (flipG ? s - sh.px : sh.px) + shakeX;
          const sy = y + sh.py;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(sh.rot + ((gHash >>> (idx * 2)) & 1) * 0.25);
          ctx.fillStyle = sh.c;
          ctx.beginPath();
          ctx.moveTo(-sh.rx, -sh.ry * 0.4);
          ctx.lineTo(-sh.rx * 0.2, -sh.ry);
          ctx.lineTo(sh.rx, -sh.ry * 0.3);
          ctx.lineTo(sh.rx * 0.65, sh.ry);
          ctx.lineTo(-sh.rx * 0.6, sh.ry * 0.8);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.restore();
        });
      } else if (gStyle === 2) {
        // Fine sandstone & clay-stained pea gravel cluster
        const peaPebbles = [
          { px: 13, py: 13, r: 5.5, c: '#c29b7a' },
          { px: 25, py: 12, r: 6.2, c: '#a8a29e' },
          { px: 37, py: 15, r: 5.5, c: '#d6bfa9' },
          { px: 18, py: 23, r: 6, c: '#8c7a6b' },
          { px: 31, py: 24, r: 6.4, c: '#c29b7a' },
          { px: 40, py: 27, r: 5, c: '#a8a29e' },
          { px: 12, py: 34, r: 6, c: '#d6d3d1' },
          { px: 24, py: 35, r: 6.5, c: '#9e8977' },
          { px: 36, py: 38, r: 5.8, c: '#a8a29e' },
        ];
        peaPebbles.forEach((p, idx) => {
          const gx = flipG ? s - p.px : p.px;
          const jx = (((gHash >>> (idx % 10)) & 3) - 1.5) * 0.9;
          const jy = (((gHash >>> ((idx + 3) % 10)) & 3) - 1.5) * 0.9;
          ctx.fillStyle = p.c;
          ctx.beginPath();
          ctx.arc(x + gx + jx + shakeX, y + p.py + jy, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#382c24';
          ctx.lineWidth = 1.3;
          ctx.stroke();
        });
      } else {
        // Coarse river pebbles (0) or cobble + pale flint mix (3)
        const pebbles =
          gStyle === 3
            ? [
                { px: 16, py: 16, r: 9, c: '#78716c' },
                { px: 34, py: 15, r: 8.5, c: '#a8a29e' },
                { px: 26, py: 28, r: 9.5, c: '#57534e' },
                { px: 14, py: 36, r: 7.5, c: '#d6d3d1' },
                { px: 37, py: 36, r: 8, c: '#8c857e' },
              ]
            : [
                { px: 15, py: 15, r: 7.5, c: '#a8a29e' },
                { px: 31, py: 14, r: 8.5, c: '#78716c' },
                { px: 39, py: 24, r: 6.5, c: '#d6d3d1' },
                { px: 13, py: 32, r: 8, c: '#78716c' },
                { px: 26, py: 27, r: 9, c: '#a8a29e' },
                { px: 20, py: 40, r: 7, c: '#d6d3d1' },
                { px: 35, py: 38, r: 7.5, c: '#8c857e' },
              ];
        for (let idx = 0; idx < pebbles.length; idx++) {
          const p = pebbles[idx];
          const gx = flipG ? s - p.px : p.px;
          const jx = (((gHash >>> (idx * 2)) & 3) - 1.5) * 1.1;
          const jy = (((gHash >>> (idx * 2 + 1)) & 3) - 1.5) * 1.1;
          ctx.fillStyle = p.c;
          ctx.beginPath();
          ctx.arc(x + gx + jx + shakeX, y + p.py + jy, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#292524';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
      break;
    }

    case 'crypt_brick': {
      ctx.fillStyle = '#202736';
      ctx.fillRect(x, y, s, s);
      const bHash = tileVisualHash(r, c, tile.variant);
      ctx.fillStyle = bHash % 2 === 0 ? '#2b3447' : '#263042';
      ctx.fillRect(x + 2, y + 2, s - 4, s / 2 - 3);
      ctx.fillRect(x + 2, y + s / 2 + 1, s / 2 - 3, s / 2 - 3);
      ctx.fillRect(x + s / 2 + 1, y + s / 2 + 1, s / 2 - 3, s / 2 - 3);
      if ((bHash >>> 3) % 3 === 0) {
        // Weathered crypt stone crack
        ctx.strokeStyle = '#141924';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x + 12, y + 6);
        ctx.lineTo(x + 19, y + 16);
        ctx.lineTo(x + 15, y + 22);
        ctx.stroke();
      } else if ((bHash >>> 3) % 4 === 1) {
        // Subtle damp crypt moss along mortar line
        ctx.fillStyle = 'rgba(52, 92, 68, 0.55)';
        ctx.fillRect(x + 6, y + s / 2 - 2, 13, 3);
      }
      break;
    }

    case 'pipe':
    case 'steam_pipe': {
      const buried = isBuriedInStratum(rows, r, c);
      if (buried) {
        drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      } else {
        drawCavernBackdrop(ctx, x, y, s);
      }

      const isPipeLike = (t: Tile['type'] | undefined) => t === 'pipe' || t === 'steam_pipe';
      const leftType = c > 0 ? rows[r]?.[c - 1]?.type : undefined;
      const rightType = c < GRID_COLS - 1 ? rows[r]?.[c + 1]?.type : undefined;
      const wallLeft = c === 0 || leftType === 'crypt_brick';
      const wallRight = c === GRID_COLS - 1 || rightType === 'crypt_brick';
      const connectsLeft = wallLeft || isPipeLike(leftType);
      const connectsRight = wallRight || isPipeLike(rightType);

      // Share one cohesive material across the whole connected pipe run (iron, rusty, copper, verdigris brass)
      let runStartCol = c;
      while (runStartCol > 0 && isPipeLike(rows[r]?.[runStartCol - 1]?.type)) {
        runStartCol--;
      }
      const pipeRunHash = tileVisualHash(r, runStartCol, 7);
      const pipeLocalHash = tileVisualHash(r, c, tile.variant);
      const pipeMatIdx = pipeRunHash % 4;
      const pPal = PIPE_PALETTES[pipeMatIdx];

      const midY = y + s / 2;
      const midX = x + s / 2;
      const pipeHalfH = 7; // Sleek 14px cylindrical pipe embedded cleanly in the soil
      // Anchor flush into outer borders & crypt walls so wall pipes never look disconnected
      const pipeLeft = wallLeft ? x - 4 : connectsLeft ? x : x + 4;
      const pipeRight = wallRight ? x + s + 4 : connectsRight ? x + s : x + s - 4;
      const pipeW = pipeRight - pipeLeft;

      // Grounded shadow strip tucked beneath the cylindrical pipe
      ctx.fillStyle = 'rgba(6, 8, 12, 0.5)';
      ctx.fillRect(pipeLeft, midY + pipeHalfH - 1, pipeW, 3.5);

      // Banded cylindrical shading (zero per-tile createLinearGradient allocation)
      ctx.fillStyle = pPal.stop2;
      ctx.fillRect(pipeLeft, midY - pipeHalfH, pipeW, pipeHalfH * 2);
      ctx.fillStyle = pPal.stop0;
      ctx.fillRect(pipeLeft, midY - pipeHalfH, pipeW, 3);
      ctx.fillStyle = pPal.stop1;
      ctx.fillRect(pipeLeft, midY - pipeHalfH + 2.5, pipeW, 3.5);
      ctx.fillStyle = pPal.stop3;
      ctx.fillRect(pipeLeft, midY + pipeHalfH - 3.2, pipeW, 3.2);

      // Material-specific surface wear (rust crusts on rusty iron, verdigris patina on copper/brass)
      if (pipeMatIdx === 1) {
        ctx.fillStyle = '#9a3412';
        ctx.fillRect(pipeLeft + 6 + (pipeLocalHash % 10), midY - 4, 9, 4);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(pipeLeft + 18 + ((pipeLocalHash >>> 3) % 8), midY + 1, 7, 3.5);
      } else if (pipeMatIdx === 2 && (pipeLocalHash % 3 === 0)) {
        // Subtle green patina drip on copper joint
        ctx.fillStyle = 'rgba(74, 155, 132, 0.72)';
        ctx.fillRect(pipeLeft + 4, midY - 6, 4, 7);
      } else if (pipeMatIdx === 3) {
        ctx.fillStyle = 'rgba(180, 140, 72, 0.45)';
        ctx.fillRect(pipeLeft + 10 + (pipeLocalHash % 12), midY - 3, 10, 3);
      }

      // Subtle dark outline along top & bottom edges of the horizontal pipe
      ctx.strokeStyle = pPal.outline;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(pipeLeft, midY - pipeHalfH);
      ctx.lineTo(pipeRight, midY - pipeHalfH);
      ctx.moveTo(pipeLeft, midY + pipeHalfH);
      ctx.lineTo(pipeRight, midY + pipeHalfH);
      ctx.stroke();

      // Compact bolted flange collars at pipe joints, wall mounts, or capped ends
      const drawVerticalFlange = (fx: number, color: string = pPal.flange, width = 4, extraH = 2.5) => {
        ctx.fillStyle = color;
        ctx.fillRect(fx, midY - pipeHalfH - extraH, width, pipeHalfH * 2 + extraH * 2);
        ctx.strokeStyle = pPal.outline;
        ctx.lineWidth = 1;
        ctx.strokeRect(fx, midY - pipeHalfH - extraH, width, pipeHalfH * 2 + extraH * 2);
      };

      if (wallLeft) {
        drawVerticalFlange(x - 1, pPal.endCap, 5, 4);
      } else if (connectsLeft) {
        drawVerticalFlange(x + 0.5);
      } else if (tile.type === 'pipe') {
        drawVerticalFlange(pipeLeft - 1.5, pPal.endCap);
      }

      if (wallRight) {
        drawVerticalFlange(x + s - 4, pPal.endCap, 5, 4);
      } else if (connectsRight) {
        drawVerticalFlange(x + s - 4.5);
      } else if (tile.type === 'pipe') {
        drawVerticalFlange(pipeRight - 2.5, pPal.endCap);
      }

      if (tile.type === 'steam_pipe') {
        const cycle = (time + (tile.steamPhase ?? 0)) % 3.4;
        const warning = cycle >= 1.8 && cycle < 2.4;
        const erupting = cycle >= 2.4;
        const ventDir = tile.steamDir ?? 'up';

        const nozzleColor = erupting ? '#ef4444' : warning ? '#f59e0b' : '#b45309';
        const nozzleHi = erupting ? '#fca5a5' : warning ? '#fde68a' : '#f59e0b';
        const branchHalfW = 5.5; // 11px T-branch stem

        const drawVerticalBranch = (toTop: boolean) => {
          const by = toTop ? y + 4 : midY;
          const bh = toTop ? midY - (y + 4) : y + s - 4 - midY;
          const bx = midX - branchHalfW;
          ctx.fillStyle = pPal.stop2;
          ctx.fillRect(bx, by, branchHalfW * 2, bh);
          ctx.fillStyle = pPal.stop0;
          ctx.fillRect(bx, by, 2.4, bh);
          ctx.fillStyle = pPal.stop1;
          ctx.fillRect(bx + 2.2, by, 2.8, bh);
          ctx.fillStyle = pPal.stop3;
          ctx.fillRect(bx + branchHalfW * 2 - 2.6, by, 2.6, bh);
          ctx.strokeStyle = pPal.outline;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bx, by, branchHalfW * 2, bh);

          // Flared brass/heat-tinted vent flange at the tip of the T-stem
          const mouthY = toTop ? y + 2 : y + s - 6;
          ctx.fillStyle = nozzleColor;
          ctx.fillRect(midX - branchHalfW - 2.5, mouthY, branchHalfW * 2 + 5, 4);
          ctx.fillStyle = nozzleHi;
          ctx.fillRect(midX - branchHalfW - 1, mouthY + 0.8, 3.5, 2.4);
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1;
          ctx.strokeRect(midX - branchHalfW - 2.5, mouthY, branchHalfW * 2 + 5, 4);
        };

        // Draw T-branch ONLY in this steam_pipe's randomized vent direction
        if (ventDir === 'up') {
          drawVerticalBranch(true);
        } else if (ventDir === 'down') {
          drawVerticalBranch(false);
        }

        // Unconnected horizontal ends: heated flared vent mouth if venting horizontally, else closed end-cap
        if (!connectsLeft) {
          if (ventDir === 'left') {
            drawVerticalFlange(pipeLeft - 2, nozzleColor, 4.5, 3);
            ctx.fillStyle = nozzleHi;
            ctx.fillRect(pipeLeft - 1, midY - pipeHalfH - 1.5, 2.5, 3.5);
          } else {
            drawVerticalFlange(pipeLeft - 1.5, pPal.endCap);
          }
        }
        if (!connectsRight) {
          if (ventDir === 'right') {
            drawVerticalFlange(pipeRight - 2.5, nozzleColor, 4.5, 3);
            ctx.fillStyle = nozzleHi;
            ctx.fillRect(pipeRight - 1.5, midY - pipeHalfH - 1.5, 2.5, 3.5);
          } else {
            drawVerticalFlange(pipeRight - 2.5, pPal.endCap);
          }
        }

        // Central T-junction collar & color-changing pressure valve wheel (grey -> amber warning -> red erupting)
        ctx.fillStyle = pPal.stop0;
        ctx.beginPath();
        ctx.roundRect(midX - 8, midY - 8, 16, 16, 3);
        ctx.fill();
        ctx.strokeStyle = pPal.outline;
        ctx.lineWidth = 1.3;
        ctx.stroke();

        ctx.fillStyle = erupting ? '#ef4444' : warning ? '#f59e0b' : '#cbd5e1';
        ctx.beginPath();
        ctx.arc(midX, midY, 5.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Cross spokes on the pressure valve wheel
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(midX - 4, midY);
        ctx.lineTo(midX + 4, midY);
        ctx.moveTo(midX, midY - 4);
        ctx.lineTo(midX, midY + 4);
        ctx.stroke();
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
      ctx.fillStyle = EARTH_STYLE[bgKind].ring;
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

    case 'tar_oil': {
      // Crude tar pocket contained inside surrounding rock / hellstone / earth casing
      const bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      const cx = x + s / 2;
      const cy = y + s / 2;

      // Craggy hollowed-out pocket in the stone holding viscous black tar
      const tracePocket = (expand: number) => {
        const p = tile.variant % 2 === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(x + 9 - expand, y + 13 - expand);
        ctx.quadraticCurveTo(cx, y + 6 - expand + p * 1.5, x + s - 9 + expand, y + 12 - expand);
        ctx.quadraticCurveTo(x + s - 5 + expand, cy + p * 2, x + s - 8 + expand, y + s - 10 + expand);
        ctx.quadraticCurveTo(cx - p * 2, y + s - 6 + expand, x + 9 - expand, y + s - 11 + expand);
        ctx.quadraticCurveTo(x + 5 - expand, cy - p * 2, x + 9 - expand, y + 13 - expand);
        ctx.closePath();
      };

      // Shadowed stone cavity lip
      ctx.fillStyle = EARTH_STYLE[bgKind].rim;
      tracePocket(2.2);
      ctx.fill();

      // Glossy pitch-black crude tar filling the rocky cavity
      ctx.fillStyle = '#09090b';
      tracePocket(0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(124, 45, 18, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Wet oily amber & slate specular sheen inside the pool
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.4)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x + 13, y + 17 + (tile.variant % 2) * 2);
      ctx.quadraticCurveTo(cx, y + 12, x + s - 13, y + 19);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(254, 215, 170, 0.18)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + 14, y + s - 15);
      ctx.quadraticCurveTo(cx + 2, y + s - 11, x + s - 14, y + s - 14);
      ctx.stroke();

      // Slow popping tar bubbles inside the pocket
      for (let i = 0; i < 3; i++) {
        const phase = (time * 0.9 + tile.variant * 0.25 + i * 0.33) % 1;
        const bx = x + 16 + i * 10;
        const by = y + s - 14 - phase * 18;
        const br = 1.7 + Math.sin(phase * Math.PI) * 2.1;
        ctx.fillStyle = '#27272a';
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.5)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }

      // Small viscous tar seep drips hugging the lower stone rim
      ctx.fillStyle = '#09090b';
      ctx.fillRect(x + 15, y + s - 11, 3.5, 5);
      ctx.fillRect(x + s - 19, y + s - 11, 3, 4.5);

      if (tile.hp < tile.maxHp) {
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 11, y + 11);
        ctx.lineTo(cx, cy);
        ctx.lineTo(x + 20, y + s - 10);
        ctx.stroke();
      }
      break;
    }

    case 'shock_relic': {
      // Ancient Ruins sandstone & clockwork brass-gear capacitor trap
      const armed = tile.fuseTimer !== undefined;
      const spent = Boolean(tile.triggered) && !armed;
      ctx.fillStyle = '#5c4623';
      ctx.fillRect(x, y, s, s);
      ctx.strokeStyle = '#2e220f';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x + 0.8, y + 0.8, s - 1.6, s - 1.6);

      // Recessed dark gear cavity with bronze rim
      ctx.fillStyle = '#231809';
      ctx.beginPath();
      ctx.roundRect(x + 5, y + 5, s - 10, s - 10, 4);
      ctx.fill();
      ctx.strokeStyle = spent ? '#78716c' : '#d97706';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const cx = x + s / 2;
      const cy = y + s / 2;
      const spin = armed ? time * 9.5 : spent ? 0 : time * 0.55 + tile.variant;
      const pulse = armed ? 0.5 + 0.5 * Math.sin(time * 24) : 0.35;

      // 4 interlocking brass/copper clockwork gears
      drawRelicGear(ctx, cx - 9.5, cy - 8.5, 9.5, 6.8, 7, spin, '#d97706', '#78350f');
      drawRelicGear(ctx, cx + 10, cy + 9, 9.5, 6.8, 7, -spin + 0.45, '#b45309', '#451a03');
      drawRelicGear(ctx, cx + 9.5, cy - 9.5, 7.0, 4.9, 6, -spin * 1.2, '#f59e0b', '#78350f');
      drawRelicGear(ctx, cx - 9.5, cy + 9.5, 6.8, 4.7, 6, spin * 1.2 + 0.3, '#ca8a04', '#713f12');

      if (armed) {
        const ringR = 26 + ((time * 90) % Math.max(24, SHOCK_RADIUS_PX - 26));
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 22);
        glow.addColorStop(0, `rgba(103, 232, 249, ${(0.85 * pulse).toFixed(2)})`);
        glow.addColorStop(1, 'rgba(6, 182, 212, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, 22, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = spent
        ? '#334155'
        : armed
        ? pulse > 0.5
          ? '#fde047'
          : '#22d3ee'
        : '#155e75';
      ctx.beginPath();
      ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = spent ? '#64748b' : '#fbbf24';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      break;
    }

    case 'loot': {
      const buried = isBuriedInStratum(rows, r, c);
      let bgKind: EarthTileType = 'dirt';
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
      } else {
        drawPositiveItemGlint(ctx, cx, cy, time, x + y, '250, 204, 21', '#fef9c3', 18);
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

      // Twinkling star sparkle on the top coin
      if (Math.sin(time * 6 + x) > 0.35) {
        drawGoldSparkle(ctx, cx + 1, cy - 6, 4, 0.95, '#fef9c3');
      }
      ctx.restore();

      if (buried) {
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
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
      let bgKind: EarthTileType = 'dirt';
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
      } else {
        drawPositiveItemGlint(
          ctx,
          x + s / 2,
          y + s / 2 + bob,
          time,
          x * 0.7 + y,
          '249, 115, 22',
          '#fed7aa',
          20
        );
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
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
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
      let bgKind: EarthTileType = 'dirt';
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
      } else {
        drawPositiveItemGlint(
          ctx,
          x + s / 2,
          y + s / 2 + bob,
          time,
          x + y * 0.7,
          '251, 146, 60',
          '#fef9c3',
          20
        );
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
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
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
      let bgKind: EarthTileType = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
        ctx.fillStyle = isGolden ? 'rgba(42, 28, 6, 0.62)' : 'rgba(14, 11, 8, 0.58)';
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
        drawPositiveItemGlint(ctx, cx, cy, time, x * 0.9 + y * 0.5, '56, 189, 248', '#e0f2fe', 20);
      }

      // Simple vintage wooden plunger detonator box (gilded gold in Gold Rush)
      drawBoreChargeSprite(ctx, cx, cy, isGolden, time, y);

      if (isGolden && Math.sin(time * 8 + x * 0.9 + y) > 0.2) {
        drawGoldSparkle(ctx, cx + 9, cy - 10, 4.5, 0.95 * glowScale);
      }
      ctx.restore();
      if (buried) {
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
        ctx.beginPath();
        ctx.ellipse(cx, y + s / 2 + 13, 12, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'moonshine': {
      const buried = isBuriedInStratum(rows, r, c);
      const isGolden = goldRushIntensity > 0 || Boolean(tile.goldRushBonus);
      const glowScale = goldRushIntensity > 0 ? goldRushIntensity : 1;
      let bgKind: EarthTileType = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
        ctx.fillStyle = isGolden ? 'rgba(42, 28, 6, 0.62)' : 'rgba(8, 28, 21, 0.56)';
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2 + 1, 16, 0, Math.PI * 2);
        ctx.fill();
      }
      const bob = buried ? 0 : Math.sin(time * 4.8 + x + y) * 2.4;
      const cx = x + s / 2;
      const cy = y + s / 2 + bob;

      ctx.save();
      if (tile.goldRushBonus && goldRushIntensity > 0) {
        ctx.globalAlpha = 0.52 + 0.48 * goldRushIntensity;
      }
      if (isGolden) {
        drawGoldVisionGlow(ctx, cx, cy, time, x * 0.7 + y * 0.6, glowScale);
      } else {
        drawPositiveItemGlint(ctx, cx, cy, time, x * 0.7 + y * 0.6, '52, 211, 153', '#d1fae5', 20);
      }
      drawMoonshineSprite(ctx, cx, cy, isGolden, time, x + y);
      if (isGolden && Math.sin(time * 8 + x + y) > 0.2) {
        drawGoldSparkle(ctx, cx + 9, cy - 10, 4.5, 0.95 * glowScale);
      }
      ctx.restore();
      if (buried) {
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
        ctx.beginPath();
        ctx.ellipse(cx, y + s / 2 + 13, 12, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'mushroom': {
      const buried = isBuriedInStratum(rows, r, c);
      let bgKind: EarthTileType = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
        ctx.fillStyle = 'rgba(28, 12, 34, 0.52)';
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2 + 2, 15, 0, Math.PI * 2);
        ctx.fill();
      }
      const cx = x + s / 2;
      const cy = y + s / 2;
      drawMushroomSprite(ctx, cx, cy, tile.variant, time, x + y);
      if (buried) {
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
        ctx.beginPath();
        ctx.ellipse(cx, y + s / 2 + 13, 12, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'bounce_cap': {
      const cx = x + s / 2;
      const baseBottom = y + s - 2;
      const squish =
        tile.fuseTimer !== undefined && tile.fuseTimer > 0
          ? Math.sin(Math.min(1, tile.fuseTimer / 0.26) * Math.PI)
          : 0;
      const pulse = 0.72 + 0.28 * Math.sin(time * 4.5 + cx * 0.05);

      // Anchored moss-earth dirt chunk + hanging roots so the mushroom never looks mid-air floating
      ctx.save();
      ctx.translate(cx, baseBottom);

      // Dangling subterranean root tendrils underneath the turf clump
      ctx.strokeStyle = '#3f2818';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-10, 1);
      ctx.quadraticCurveTo(-12, 6, -9, 10);
      ctx.moveTo(-1, 2);
      ctx.quadraticCurveTo(2, 7, 0, 11);
      ctx.moveTo(9, 1);
      ctx.quadraticCurveTo(11, 5, 8, 9);
      ctx.stroke();

      // Rugged moss-earth soil mound under the mushroom stalk
      ctx.fillStyle = '#0f4c42';
      ctx.beginPath();
      ctx.moveTo(-19, -2);
      ctx.quadraticCurveTo(-16, -8, 0, -8);
      ctx.quadraticCurveTo(16, -8, 19, -2);
      ctx.lineTo(15, 3);
      ctx.lineTo(6, 5);
      ctx.lineTo(-4, 4);
      ctx.lineTo(-14, 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#042f2e';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Mossy teal-green turf highlight along the top edge of the dirt mound
      ctx.fillStyle = '#14b8a6';
      ctx.beginPath();
      ctx.ellipse(0, -6.5, 17, 3, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2dd4bf';
      ctx.fillRect(-13, -7.5, 5, 2);
      ctx.fillRect(7, -7.5, 6, 2);

      // Springy mushroom body growing out of the dirt clump
      ctx.translate(0, -5);
      ctx.scale(1 + squish * 0.24, 1 - squish * 0.34);

      // Soft electric cobalt-blue bounce aura (distinct from green moss, purple shrooms, red & gold)
      const glow = ctx.createRadialGradient(0, -18, 3, 0, -18, 26);
      glow.addColorStop(0, `rgba(96, 165, 250, ${(0.34 * pulse).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(59, 130, 246, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -18, 26, 0, Math.PI * 2);
      ctx.fill();

      // Sturdy pale-cream mushroom stalk anchored into the dirt clump
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.roundRect(-7, -18, 14, 19, 4);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(1, -18, 6, 19);

      // Wide springy dome cap (vivid royal/sky blue so it pops immediately in fast-paced runs)
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.ellipse(0, -18, 21, 13, 0, Math.PI, Math.PI * 2);
      ctx.lineTo(21, -14);
      ctx.quadraticCurveTo(0, -11, -21, -14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 1.7;
      ctx.stroke();

      // Bright electric-blue top highlight & crisp ice-white spots
      ctx.fillStyle = '#60a5fa';
      ctx.beginPath();
      ctx.ellipse(0, -22, 16, 7, 0, Math.PI, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#eff6ff';
      ctx.beginPath();
      ctx.arc(-9, -21, 2.6, 0, Math.PI * 2);
      ctx.arc(2, -25, 3.1, 0, Math.PI * 2);
      ctx.arc(11, -20, 2.3, 0, Math.PI * 2);
      ctx.fill();

      // Subtle upward bounce chevron
      ctx.strokeStyle = `rgba(191, 219, 254, ${(0.78 * pulse).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, -34);
      ctx.lineTo(0, -38);
      ctx.lineTo(4, -34);
      ctx.stroke();

      ctx.restore();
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
  cameraX: number,
  cameraY: number,
  buffActive: boolean,
  goldRushIntensity: number,
  moonshineIntensity: number,
  moonshineGrace: boolean,
  graceInvulnTimer: number,
  nauseaIntensity: number,
  storedFlares: number,
  enlightenedChain: number,
  hangoverTimer: number,
  pukeTimer: number,
  shockTimer: number,
  time: number,
  death: DeathSequence | null
): void {
  const px = player.x - cameraX;
  const py = player.y - cameraY;
  const cx = px + PLAYER_WIDTH / 2;
  const cy = py + PLAYER_HEIGHT / 2;

  ctx.save();
  ctx.translate(cx, cy);

  if (graceInvulnTimer > 0 && !death) {
    const graceAlpha = Math.min(1, graceInvulnTimer);
    const pulse = 0.55 + 0.45 * Math.sin(time * 36);
    ctx.strokeStyle = `rgba(148, 163, 184, ${(0.72 * graceAlpha * pulse).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(0, -1, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = Math.sin(time * 36) < 0 ? 0.52 : 1;
  }

  const hangoverActive = hangoverTimer > 0 && !death;
  const shockedActive = shockTimer > 0 && !death;
  let drawHat = true;
  let drawShovel = true;
  let handsUp = false;
  let headTint = shockedActive
    ? Math.sin(time * 48) > 0
      ? '#cffafe'
      : '#22d3ee'
    : pukeTimer > 0
    ? '#84cc16'
    : hangoverActive
    ? '#9ec95b'
    : '#e2b89b';
  let coatTint = shockedActive ? '#0e7490' : hangoverActive ? '#3f4a3c' : '#334155';

  if (death) {
    const t = death.timer;
    if (death.cause === 'dynamite') {
      // Spin tumbling through the air + soot blackened
      ctx.rotate(t * 14 * player.facing);
      headTint = '#57534e';
      coatTint = '#1c1917';
      drawHat = false;
      drawShovel = false;
    } else if (death.cause === 'tar_fire') {
      ctx.translate(Math.sin(t * 48) * 2.5, Math.abs(Math.sin(t * 18)) * -4);
      headTint = '#7c2d12';
      coatTint = '#1c1917';
      drawShovel = false;
    } else if (death.cause === 'falling_rubble') {
      // Squashed flat beneath falling gravel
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
    } else if (death.cause === 'tommy_gun' || death.cause === 'cave_in') {
      // Shot down by mobster Tommy guns: shocked flail, hat knocked off
      ctx.rotate(-0.35 * Math.min(1, t / 0.25));
      handsUp = true;
      drawHat = false;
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
    const pukeFrac = pukeTimer > 0 ? Math.min(1, pukeTimer / 0.7) : 0;
    const pukeLean = pukeFrac > 0 ? Math.sin(pukeFrac * Math.PI) * 0.24 * player.facing : 0;
    const hangoverSway = hangoverActive ? Math.sin(time * 2.4) * 0.06 : 0;
    const shockJitter = shockedActive ? Math.sin(time * 62) * 2.4 : 0;
    const digDip = player.digSwingTimer > 0 ? Math.sin(digProgress * Math.PI) * 2.5 : 0;
    ctx.translate(shockJitter, bob + digDip + (pukeFrac > 0 ? 2 : hangoverActive ? 1.2 : 0));
    ctx.rotate(digLean + pukeLean + hangoverSway);
  }

  if (hangoverActive && goldRushIntensity <= 0) {
    const sickPulse = 0.55 + 0.45 * Math.sin(time * 3.1);
    const sickGrad = ctx.createRadialGradient(0, -6, 5, 0, -4, 27);
    sickGrad.addColorStop(0, `rgba(163, 230, 53, ${(0.22 * sickPulse).toFixed(3)})`);
    sickGrad.addColorStop(0.65, `rgba(101, 163, 13, ${(0.14 * sickPulse).toFixed(3)})`);
    sickGrad.addColorStop(1, 'rgba(101, 163, 13, 0)');
    ctx.fillStyle = sickGrad;
    ctx.beginPath();
    ctx.arc(0, -4, 27, 0, Math.PI * 2);
    ctx.fill();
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

  if (moonshineIntensity > 0 && !death) {
    const isEnlightenedGlow = nauseaIntensity > 0 || enlightenedChain > 0;
    const shinePulse = (0.62 + 0.38 * Math.sin(time * 10)) * moonshineIntensity;
    if (isEnlightenedGlow || moonshineGrace) {
      const shieldGrad = ctx.createRadialGradient(0, -4, 6, 0, -4, 30);
      shieldGrad.addColorStop(0, `rgba(167, 243, 208, ${(0.34 * shinePulse).toFixed(3)})`);
      shieldGrad.addColorStop(0.6, `rgba(52, 211, 153, ${(0.22 * shinePulse).toFixed(3)})`);
      shieldGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = shieldGrad;
      ctx.beginPath();
      ctx.arc(0, -4, 30, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(110, 231, 183, ${(0.72 * shinePulse).toFixed(3)})`;
      ctx.lineWidth = isEnlightenedGlow ? 2.2 : 1.7;
      if (!isEnlightenedGlow) {
        ctx.setLineDash([6, 4]);
      }
      ctx.beginPath();
      ctx.arc(0, -2, 25 + Math.sin(time * 9) * 1.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Floating moonshine fizz bubbles around Rick
    for (let i = 0; i < 4; i++) {
      const a = time * 4 + i * (Math.PI / 2);
      const bx = Math.cos(a) * 20;
      const by = -4 + Math.sin(a * 1.3) * 18;
      ctx.fillStyle = `rgba(209, 250, 229, ${(0.78 * moonshineIntensity).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (buffActive && !death) {
    const ringRgb = goldRushIntensity > 0 ? '250, 204, 21' : '249, 115, 22';
    ctx.strokeStyle = `rgba(${ringRgb}, ${0.45 + Math.sin(time * 18) * 0.25})`;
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

  // Leather utility belt + brass buckle around waist
  ctx.fillStyle = '#451a03';
  ctx.fillRect(-11, 5.5, 22, 2.8);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(-2, 5.3, 4, 3.2);

  // Up to 2 stored flare canisters hanging off Rick's belt hips
  const beltFlares = Math.min(2, storedFlares);
  if (beltFlares > 0 && death?.cause !== 'escaped') {
    const walkSwing =
      player.grounded && Math.abs(player.vx) > 20 ? Math.sin(player.walkPhase * 14) * 0.1 : 0;
    const slots = [-player.facing, player.facing];
    for (let i = 0; i < beltFlares; i++) {
      const hipDir = slots[i];
      ctx.save();
      ctx.translate(hipDir * 8.6, 7.6);
      ctx.rotate(hipDir * 0.16 + walkSwing * (i === 0 ? 1 : -1));

      // Belt holster strap loop
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-1.4, -1.5, 2.8, 2.5);

      // Mini orange flare canister + brass collar + lit yellow tip
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.roundRect(-2.3, 0.5, 4.6, 8.2, 1.4);
      ctx.fill();
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-1.8, 0.2, 3.6, 1.8);

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, 4.4, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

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

  // Sickly droopy eyes, forehead sweat drop & rising queasy green fumes during Hangover
  if (hangoverActive && goldRushIntensity <= 0) {
    const eyeCenterX = player.facing * 2.2;
    const eyeY = -12.2;
    const leftEyeX = eyeCenterX - 2.6;
    const rightEyeX = eyeCenterX + 2.6;

    // Tired dark-olive eyelids & heavy bags
    ctx.strokeStyle = '#365314';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 1.6, eyeY - 0.5);
    ctx.quadraticCurveTo(leftEyeX, eyeY + 1.1, leftEyeX + 1.6, eyeY - 0.2);
    ctx.moveTo(rightEyeX - 1.6, eyeY - 0.2);
    ctx.quadraticCurveTo(rightEyeX, eyeY + 1.1, rightEyeX + 1.6, eyeY - 0.5);
    ctx.stroke();

    // Queasy pale-lime cheek & cold sweat drop
    ctx.fillStyle = 'rgba(132, 204, 22, 0.55)';
    ctx.beginPath();
    ctx.arc(eyeCenterX - 3.6, -9.8, 1.5, 0, Math.PI * 2);
    ctx.arc(eyeCenterX + 3.6, -9.8, 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#d9f99d';
    ctx.beginPath();
    ctx.arc(-player.facing * 4.5, -14.5 + Math.sin(time * 5) * 0.4, 1.1, 0, Math.PI * 2);
    ctx.fill();

    // Rising queasy green stink bubbles drifting above Rick's cap
    for (let i = 0; i < 3; i++) {
      const cycle = (time * 0.85 + i * 0.34) % 1;
      const fx = Math.sin(time * 2.6 + i * 2.1) * 7 + (i - 1) * 4;
      const fy = -20 - cycle * 15;
      const fade = (1 - cycle) * 0.72;
      ctx.fillStyle = `rgba(163, 230, 53, ${fade.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.4 + (1 - cycle) * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Grizzled mustache
  ctx.fillStyle = hangoverActive ? '#94a3b8' : '#cbd5e1';
  ctx.fillRect(-5 + player.facing * 2, -9, 10, 3);

  // Hangover puke stream when picking up mushroom/moonshine while sobering up
  if (pukeTimer > 0 && !death) {
    const dir = player.facing;
    const pukeFrac = Math.min(1, pukeTimer / 0.7);
    const alpha = Math.min(1, pukeTimer * 3.5);
    const mouthX = dir * 5.5;
    const mouthY = -5.5;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Wide gagging mouth
    ctx.fillStyle = '#365314';
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY, 3.2, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Main arcing vomit jet
    ctx.strokeStyle = '#65a30d';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mouthX, mouthY);
    ctx.quadraticCurveTo(mouthX + dir * 13, mouthY + 3, mouthX + dir * (19 + pukeFrac * 4), mouthY + 20);
    ctx.stroke();

    ctx.strokeStyle = '#a3e635';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(mouthX, mouthY);
    ctx.quadraticCurveTo(mouthX + dir * 12, mouthY + 2.5, mouthX + dir * (17 + pukeFrac * 3), mouthY + 18);
    ctx.stroke();

    // Flowing chunky globs
    for (let i = 0; i < 4; i++) {
      const flow = ((time * 4.5 + i * 0.25) % 1);
      const gx = mouthX + dir * (6 + flow * 15);
      const gy = mouthY + flow * flow * 22 + Math.sin(time * 24 + i) * 1.4;
      ctx.fillStyle = i % 2 === 0 ? '#84cc16' : '#bef264';
      ctx.beginPath();
      ctx.arc(gx, gy, 2.1 - flow * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // Flat cap (on head unless blown off)
  if (drawHat) {
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(0, -17, 11, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(player.facing > 0 ? 0 : -11, -17, 11, 3);
  }

  // Orbiting dizzy stars when mushroom Nausea is active
  if (nauseaIntensity > 0 && !death) {
    for (let i = 0; i < 3; i++) {
      const angle = time * 5.2 + i * ((Math.PI * 2) / 3);
      const sx = Math.cos(angle) * 14;
      const sy = -24 + Math.sin(angle) * 4.5;
      ctx.fillStyle =
        i % 2 === 0
          ? `rgba(190, 242, 100, ${(0.92 * nauseaIntensity).toFixed(3)})`
          : `rgba(216, 180, 254, ${(0.92 * nauseaIntensity).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Enlightened Chain Multiplier badge above Rick's head
  if (moonshineIntensity > 0 && nauseaIntensity > 0 && enlightenedChain >= 2 && !death) {
    const tier = getEnlightenedChainTier(enlightenedChain);
    const bobY = -38 + Math.sin(time * 8.5) * 1.6;
    const badgeScale =
      enlightenedChain >= 5 ? 1.06 + Math.sin(time * 14) * 0.05 : 1;
    const text = `x${enlightenedChain}`;

    ctx.save();
    ctx.translate(0, bobY);
    ctx.scale(badgeScale, badgeScale);
    ctx.font = '900 11px ui-monospace, SFMono-Regular, monospace';
    const tw = ctx.measureText(text).width;
    const pw = tw + 12;
    const ph = 16;

    ctx.fillStyle = tier.bg;
    ctx.beginPath();
    ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 999);
    ctx.fill();
    ctx.strokeStyle = tier.border;
    ctx.lineWidth = enlightenedChain >= 5 ? 2 : 1.5;
    ctx.stroke();

    ctx.fillStyle = tier.color;
    ctx.textAlign = 'center';
    ctx.fillText(text, 0, 3.8);
    ctx.restore();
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

  if (shockedActive) {
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-16, -18);
    ctx.lineTo(-10, -7);
    ctx.lineTo(-17, 4);
    ctx.moveTo(16, -15);
    ctx.lineTo(10, -4);
    ctx.lineTo(17, 8);
    ctx.stroke();
  }

  ctx.restore();

  // Flying flat cap during dynamite, tommy_gun, or cornered hit-squad death
  if (
    death &&
    (death.cause === 'dynamite' || death.cause === 'tommy_gun' || death.cause === 'cave_in')
  ) {
    ctx.save();
    ctx.translate(
      death.originX + PLAYER_WIDTH / 2 + death.hatVx * death.timer - cameraX,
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
  cameraX: number,
  cameraY: number
): void {
  const t = death.timer;
  const px = player.x + PLAYER_WIDTH / 2 - cameraX;
  const py = player.y - cameraY + PLAYER_HEIGHT / 2;

  if (death.cause === 'dynamite') {
    const ex = (death.impactX ?? death.originX + PLAYER_WIDTH / 2) - cameraX;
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
  } else if (death.cause === 'falling_rubble') {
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
  } else if (death.cause === 'cave_in') {
    // Point-blank tracers & muzzle flashes from the rappelling hit squad overhead
    const originY = Math.max(12, (death.impactY ?? death.originY - 26) - cameraY);
    if (t < 0.85 && Math.sin(t * 44) > -0.25) {
      const muzzles = [px - 32, px + 32];
      for (const mx of muzzles) {
        ctx.fillStyle = 'rgba(253, 224, 71, 0.92)';
        ctx.beginPath();
        ctx.arc(mx, originY, 6 + Math.sin(t * 58) * 2.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(254, 240, 138, 0.9)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(mx, originY);
        ctx.lineTo(px + Math.sin(t * 33 + mx) * 6, py - 2);
        ctx.stroke();
      }
    }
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
  } else if (death.cause === 'tar_fire') {
    for (let i = 0; i < 5; i++) {
      const fx = px - 14 + i * 7;
      const fh = 18 + Math.sin(t * 24 + i * 2) * 8;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(239, 68, 68, 0.85)' : 'rgba(251, 146, 60, 0.88)';
      ctx.beginPath();
      ctx.moveTo(fx - 5, py + 14);
      ctx.lineTo(fx, py + 14 - fh);
      ctx.lineTo(fx + 5, py + 14);
      ctx.closePath();
      ctx.fill();
    }
  } else if (death.cause === 'tommy_gun') {
    // Muzzle flash & tracers straight from the surface Tommy-gunner
    const gx = (death.impactX ?? PLAYFIELD_WIDTH / 2 + 122) - cameraX;
    const gy = (death.impactY ?? SURFACE_GROUND_ROW * TILE_SIZE - 26) - cameraY;
    if (t < 0.8 && Math.sin(t * 42) > -0.2) {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.92)';
      ctx.beginPath();
      ctx.arc(gx, gy, 7 + Math.sin(t * 60) * 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(254, 240, 138, 0.92)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(px + Math.sin(t * 31) * 5, py - 4);
      ctx.moveTo(gx, gy + 2);
      ctx.lineTo(px - 6, py + 5);
      ctx.stroke();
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

function drawBoreChargeSprite(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  isGolden: boolean,
  time: number,
  phase: number
): void {
  // Subtle primed bob on the simple wooden T-handle plunger
  const plungerLift = Math.sin(time * 4.8 + phase) * 0.9;

  // Box geometry: tall upright plain wooden blasting box (ye olde style)
  const boxW = 18;
  const boxH = 19;
  const boxX = cx - boxW / 2;
  const boxY = cy - 3.5;

  // 1. Plain matte-black iron plunger rod rising from the top center-left
  const rodX = cx - 1;
  const rodTopY = cy - 14 + plungerLift;
  ctx.fillStyle = isGolden ? '#713f12' : '#18181b';
  ctx.fillRect(rodX - 1.5, rodTopY + 2, 3, boxY - rodTopY - 1);

  // Small flat black washer collar where the rod enters the lid
  ctx.fillStyle = isGolden ? '#854d0e' : '#18181b';
  ctx.beginPath();
  ctx.ellipse(rodX, boxY - 0.5, 3.6, 1.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Plain round wooden T-handle crossbar
  const handleGrad = ctx.createLinearGradient(0, rodTopY - 1.8, 0, rodTopY + 2.6);
  if (isGolden) {
    handleGrad.addColorStop(0, '#fef08a');
    handleGrad.addColorStop(1, '#ca8a04');
  } else {
    handleGrad.addColorStop(0, '#c2ab8a');
    handleGrad.addColorStop(1, '#7c674d');
  }
  ctx.fillStyle = handleGrad;
  ctx.beginPath();
  ctx.roundRect(rodX - 8, rodTopY - 1.6, 16, 4, 2);
  ctx.fill();
  ctx.strokeStyle = isGolden ? '#713f12' : '#261c12';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // 3. Two tiny black wing-nut terminal posts on the right side of the top lid
  const drawWingNut = (nx: number, ny: number) => {
    ctx.strokeStyle = isGolden ? '#713f12' : '#18181b';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.lineTo(nx, ny - 2.6);
    ctx.moveTo(nx - 1.8, ny - 3.2);
    ctx.lineTo(nx, ny - 2.1);
    ctx.lineTo(nx + 1.8, ny - 3.2);
    ctx.stroke();
  };
  drawWingNut(boxX + boxW - 5.8, boxY - 0.8);
  drawWingNut(boxX + boxW - 2.2, boxY - 0.8);

  // 4. Plain upright weathered-wood box body
  const boxGrad = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY);
  if (isGolden) {
    boxGrad.addColorStop(0, '#fde047');
    boxGrad.addColorStop(0.6, '#eab308');
    boxGrad.addColorStop(1, '#a16207');
  } else {
    boxGrad.addColorStop(0, '#a89274');
    boxGrad.addColorStop(0.55, '#8a7459');
    boxGrad.addColorStop(1, '#63513c');
  }

  ctx.fillStyle = boxGrad;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 1.5);
  ctx.fill();

  // Subtle vertical wood grain lines
  ctx.strokeStyle = isGolden ? 'rgba(113, 63, 18, 0.25)' : 'rgba(38, 28, 18, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(boxX + 5, boxY + 3.5);
  ctx.lineTo(boxX + 5, boxY + boxH - 1.5);
  ctx.moveTo(boxX + 11.5, boxY + 3.5);
  ctx.lineTo(boxX + 11.5, boxY + boxH - 1.5);
  ctx.stroke();

  // Thin wooden top lid cap overhang (matches classic plank-box construction)
  ctx.fillStyle = isGolden ? '#fef08a' : '#baa485';
  ctx.fillRect(boxX - 1, boxY - 1, boxW + 2, 3.2);
  ctx.strokeStyle = isGolden ? '#713f12' : '#261c12';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(boxX - 1, boxY - 1, boxW + 2, 3.2);

  // Crisp dark box outline
  ctx.strokeStyle = isGolden ? '#713f12' : '#261c12';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 1.5);
  ctx.stroke();

  // Tiny corner wood screws
  ctx.fillStyle = isGolden ? '#713f12' : '#261c12';
  ctx.fillRect(boxX + 2, boxY + 4, 1.4, 1.4);
  ctx.fillRect(boxX + boxW - 3.4, boxY + 4, 1.4, 1.4);
  ctx.fillRect(boxX + 2, boxY + boxH - 3.4, 1.4, 1.4);
  ctx.fillRect(boxX + boxW - 3.4, boxY + boxH - 3.4, 1.4, 1.4);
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

  // Pneumatic housing (safety-orange normally to distinguish from gold, gleaming 24k gold during Gold Rush)
  ctx.fillStyle = golden ? '#fde047' : '#f97316';
  ctx.beginPath();
  ctx.roundRect(-5, -5, 10, 15, 2.5);
  ctx.fill();
  ctx.strokeStyle = golden ? '#ca8a04' : '#9a3412';
  ctx.lineWidth = golden ? 1.6 : 1.4;
  ctx.stroke();

  if (golden) {
    ctx.fillStyle = 'rgba(254, 249, 195, 0.72)';
    ctx.fillRect(-3.5, -4, 2.2, 13);
  } else {
    ctx.fillStyle = 'rgba(254, 215, 170, 0.55)';
    ctx.fillRect(-3.5, -4, 2, 13);
  }

  // Vents on casing
  ctx.fillStyle = golden ? '#a16207' : '#7c2d12';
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

function drawSteamPipeJets(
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
        const tipX = mouthX + dx * jetLen;
        const tipY = mouthY + dy * jetLen;
        const grad = ctx.createLinearGradient(mouthX, mouthY, tipX, tipY);
        grad.addColorStop(0, 'rgba(248, 250, 252, 0.92)');
        grad.addColorStop(0.55, 'rgba(241, 245, 249, 0.62)');
        grad.addColorStop(1, 'rgba(226, 232, 240, 0.06)');

        // Outer pressurized cone
        const px = -dy;
        const py = dx;
        const baseHalf = 6.5;
        const tipHalf = 14 + Math.sin(state.time * 28 + r * 3 + c) * 2;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(mouthX - px * baseHalf, mouthY - py * baseHalf);
        ctx.lineTo(mouthX + px * baseHalf, mouthY + py * baseHalf);
        ctx.lineTo(tipX + px * tipHalf, tipY + py * tipHalf);
        ctx.lineTo(tipX - px * tipHalf, tipY - py * tipHalf);
        ctx.closePath();
        ctx.fill();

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

function drawRelicGear(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  teeth: number,
  angle: number,
  fill: string,
  stroke: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.22;
    const a2 = a0 + step * 0.48;
    const a3 = a0 + step * 0.72;
    if (i === 0) ctx.moveTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
    else ctx.lineTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
    ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
    ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    ctx.lineTo(Math.cos(a3) * innerR, Math.sin(a3) * innerR);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#231809';
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2, innerR * 0.36), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSurfaceFires(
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

function drawTarBlindOverlay(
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

function drawDiscardedTools(ctx: CanvasRenderingContext2D, state: RenderState): void {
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
const MAX_DARKNESS_SPRITES = 24;

function getLanternDarknessSprite(
  radius: number,
  innerRadius: number,
  outerAlpha: number,
  midAlpha: number,
  goldRushIntensity: number
): DarknessSpriteEntry | null {
  if (typeof document === 'undefined') return null;

  const rQ = Math.max(40, Math.round(radius / 4) * 4);
  const inQ = Math.max(4, Math.min(rQ - 4, Math.round(innerRadius / 4) * 4));
  const outAQ = Math.round(outerAlpha * 50) / 50;
  const midAQ = Math.round(midAlpha * 50) / 50;
  const goldQ = Math.round(goldRushIntensity * 20) / 20;
  const key = `${rQ}|${inQ}|${outAQ}|${midAQ}|${goldQ}`;

  const cached = DARKNESS_SPRITE_CACHE.get(key);
  if (cached) return cached;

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

function drawLanternAndDarkness(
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

function drawGoldVisionBeacons(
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
        tile.type !== 'loot'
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

function drawFallingPickups(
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

    const isGolden = goldRushIntensity > 0 || Boolean(p.goldRushBonus);
    const glowScale = goldRushIntensity > 0 ? goldRushIntensity : 1;

    ctx.save();
    ctx.translate(sx, sy);
    if (p.goldRushBonus && goldRushIntensity > 0) {
      ctx.globalAlpha = 0.52 + 0.48 * goldRushIntensity;
    }

    if (isGolden) {
      drawGoldVisionGlow(ctx, 0, 0, time, p.x + p.y, glowScale);
    } else if (p.type !== 'mushroom') {
      const auraRgb =
        p.type === 'moonshine'
          ? '52, 211, 153'
          : p.type === 'bore_bomb'
          ? '56, 189, 248'
          : p.type === 'lantern_flare' || p.type === 'sharp_edge'
          ? '249, 115, 22'
          : '250, 204, 21';
      const sparkleColor =
        p.type === 'moonshine'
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
    }

    ctx.restore();
  }
}

function drawCritters(ctx: CanvasRenderingContext2D, state: RenderState): void {
  if (state.critters.length === 0) return;
  const vh = state.viewHeight || getViewHeight(ctx);
  const minY = state.cameraY - 90;
  const maxY = state.cameraY + vh + 90;
  const minX = state.cameraX - 90;
  const maxX = state.cameraX + CANVAS_WIDTH + 90;
  const t = state.time;

  for (const cr of state.critters) {
    if (cr.y < minY || cr.y > maxY || cr.x < minX || cr.x > maxX) continue;
    const sx = cr.x - state.cameraX;
    const sy = cr.y - state.cameraY;

    ctx.save();
    ctx.translate(sx, sy);

    if (cr.squishedTimer !== undefined) {
      // Comic flattened bug splat on the tunnel floor
      const fade = Math.min(1, cr.squishedTimer / 0.22);
      ctx.globalAlpha = fade;
      ctx.fillStyle = cr.squishColor;
      ctx.beginPath();
      ctx.ellipse(0, -2.2, 13.5, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.beginPath();
      ctx.ellipse(-6, -2.5, 2.2, 1.1, 0, 0, Math.PI * 2);
      ctx.ellipse(7, -1.8, 2.6, 1.2, 0, 0, Math.PI * 2);
      ctx.fill();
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

      case 'glow_grub': {
        // Bioluminescent Hollow Earth grub / spore slug with glowing spots
        const halo = ctx.createRadialGradient(0, -6, 2, 0, -6, 16);
        halo.addColorStop(0, 'rgba(45, 212, 191, 0.35)');
        halo.addColorStop(1, 'rgba(45, 212, 191, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, -6, 16, 0, Math.PI * 2);
        ctx.fill();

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
    }

    ctx.restore();
  }
}

function drawMoonshineSprite(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  isGolden: boolean,
  time: number,
  seed: number
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Curved glass handle on the right shoulder
  ctx.strokeStyle = isGolden ? '#facc15' : '#2d6a4f';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(7, -4, 4.5, -Math.PI * 0.55, Math.PI * 0.55);
  ctx.stroke();

  // Jug body (distinct bottle-green glass matching buried bottle artifacts)
  ctx.fillStyle = isGolden ? '#eab308' : '#2d6a4f';
  ctx.beginPath();
  ctx.roundRect(-9, -3, 18, 16, 5);
  ctx.fill();
  ctx.strokeStyle = isGolden ? '#854d0e' : '#1b4332';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Upper glass shoulder (solid bottle-green base + subtle mint glass sheen)
  ctx.fillStyle = isGolden ? '#fef08a' : '#2d6a4f';
  ctx.beginPath();
  ctx.roundRect(-8.5, -6, 17, 7, [6, 6, 2, 2]);
  ctx.fill();
  if (!isGolden) {
    ctx.fillStyle = 'rgba(183, 228, 199, 0.22)';
    ctx.fill();
  }

  // Bottle neck + cork stopper
  ctx.fillStyle = isGolden ? '#facc15' : '#2d6a4f';
  ctx.fillRect(-3.5, -11, 7, 5);
  ctx.fillStyle = '#d6a36c';
  ctx.fillRect(-3, -14, 6, 4);

  // White paper label wrapped across the green glass bottle (non-golden)
  if (!isGolden) {
    ctx.fillStyle = '#f5f5f4';
    ctx.beginPath();
    ctx.roundRect(-7.5, 1.8, 15, 9.2, 1.5);
    ctx.fill();
    ctx.strokeStyle = '#1b4332';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // "XXX" prohibition mark
  ctx.fillStyle = isGolden ? '#713f12' : '#065f46';
  ctx.font = 'bold 7px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('XXX', 0, 6.5);

  // Highlight glint on bottle shoulder
  const gl = 0.55 + 0.4 * Math.sin(time * 6 + seed);
  ctx.fillStyle = isGolden
    ? `rgba(255, 255, 255, ${gl.toFixed(2)})`
    : `rgba(183, 228, 199, ${gl.toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(-4.5, -2.2, 1.3, 2.6, 0.25, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

let cachedSporeGlowSprite: HTMLCanvasElement | null = null;
function getMushroomSporeGlowSprite(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedSporeGlowSprite) return cachedSporeGlowSprite;
  const c = document.createElement('canvas');
  c.width = 36;
  c.height = 36;
  const gctx = c.getContext('2d');
  if (!gctx) return null;
  const grad = gctx.createRadialGradient(18, 18, 2, 18, 18, 16);
  grad.addColorStop(0, 'rgba(163, 230, 53, 0.24)');
  grad.addColorStop(0.65, 'rgba(168, 85, 247, 0.18)');
  grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, 36, 36);
  cachedSporeGlowSprite = c;
  return c;
}

function drawMushroomSprite(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  variant: number,
  time: number,
  seed: number
): void {
  ctx.save();
  ctx.translate(cx, cy + 2);

  // Faint toxic spore halo (pre-baked radial glow sprite; avoids per-frame gradient allocation)
  const pulse = 0.65 + 0.35 * Math.sin(time * 4.5 + seed);
  const halo = getMushroomSporeGlowSprite();
  if (halo) {
    ctx.globalAlpha = pulse;
    ctx.drawImage(halo, -18, -21);
    ctx.globalAlpha = 1;
  }

  // Stalk
  ctx.fillStyle = '#d9f99d';
  ctx.beginPath();
  ctx.roundRect(-3.8, -2, 7.6, 12, 3);
  ctx.fill();
  ctx.strokeStyle = '#365314';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Secondary tiny side cap for cluster look on some variants
  if (variant % 2 === 1) {
    ctx.fillStyle = '#bef264';
    ctx.fillRect(-9.5, 3, 4, 6);
    ctx.fillStyle = '#9333ea';
    ctx.beginPath();
    ctx.arc(-7.5, 3, 5.2, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#d9f99d';
    ctx.beginPath();
    ctx.arc(-8.5, 1, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Main bulbous purple cap
  ctx.fillStyle = variant % 2 === 0 ? '#9333ea' : '#7e22ce';
  ctx.beginPath();
  ctx.ellipse(0, -3.5, 11.5, 8, 0, Math.PI, 0);
  ctx.lineTo(11.5, -1.5);
  ctx.quadraticCurveTo(0, 1, -11.5, -1.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#3b0764';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Neon chartreuse toxic spots
  const spots = [
    { ox: -5.5, oy: -5.5, r: 2.1 },
    { ox: 1.5, oy: -8, r: 2.3 },
    { ox: 6.2, oy: -4.2, r: 1.8 },
    { ox: -0.5, oy: -3.2, r: 1.5 },
  ];
  ctx.fillStyle = '#bef264';
  for (const spot of spots) {
    ctx.beginPath();
    ctx.arc(spot.ox, spot.oy, spot.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rising tiny spore speck
  const sporeY = -12 - ((time * 12 + seed * 3) % 8);
  ctx.fillStyle = `rgba(190, 242, 100, ${(0.55 * pulse).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(Math.sin(time * 3 + seed) * 4, sporeY, 1.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawNauseaOverlay(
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

function drawHangoverOverlay(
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

function drawTipsyLightingOverlay(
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

function drawSuperTripOverlay(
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

function drawSpotlightAndGangsters(ctx: CanvasRenderingContext2D, state: RenderState): void {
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
    drawMobSpeechBubble(ctx, state.mobBark, beamX, originScreenY);
  } else if (blinded) {
    const gy = Math.max(18, originScreenY + 12);
    const gx1 = Math.max(DEPTH_BAR_WIDTH + 32, Math.min(CANVAS_WIDTH - 32, beamX));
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
  const boxW = Math.min(CANVAS_WIDTH - DEPTH_BAR_WIDTH - 16, textWidth + 22);
  const boxH = 26;
  const halfW = boxW / 2;

  const bubbleX = Math.max(
    DEPTH_BAR_WIDTH + halfW + 8,
    Math.min(CANVAS_WIDTH - halfW - 8, beamX)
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

function drawBoreBlasts(ctx: CanvasRenderingContext2D, state: RenderState): void {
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

function drawTntBlasts(ctx: CanvasRenderingContext2D, state: RenderState): void {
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

function drawShockArcs(ctx: CanvasRenderingContext2D, state: RenderState): void {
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

function drawRicochetBullets(ctx: CanvasRenderingContext2D, state: RenderState): void {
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

function drawBestDepthBanner(ctx: CanvasRenderingContext2D, state: RenderState): void {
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

function drawMobPursuitLine(ctx: CanvasRenderingContext2D, state: RenderState): void {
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

    const bob = Math.sin(state.time * 2.8 + i * 2.1) * 4;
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
