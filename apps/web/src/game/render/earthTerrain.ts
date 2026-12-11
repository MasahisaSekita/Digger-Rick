import {
  GRID_COLS,
  SUB_FULL_MASK,
  SUB_RES,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
  getStratumForDepth,
} from '../constants';
import {
  isBuriedCollectible,
  isBuriedInStratum,
  isEarthTileType,
  isMergeableEarth,
  isSubCellSolid,
} from '../generator';
import { drawObsidianTile, drawSolidEarthDecor } from '../tileDecor';
import type { AimTarget, EarthTileType, Tile } from '../types';
import { drawCavernBackdrop } from './sprites';
import { drawEarthSurfacePattern, tileVisualHash } from './terrainInclusions';

export interface NeighborMask {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
  topType?: Tile['type'];
  leftType?: Tile['type'];
  rightType?: Tile['type'];
  bottomType?: Tile['type'];
}

function isConditionalEarthTile(type: Tile['type']): boolean {
  return type === 'coffin' || type === 'pipe' || type === 'steam_pipe';
}

function isEmbeddedEarthTile(rows: Tile[][], r: number, c: number, tile: Tile): boolean {
  if (isBuriedCollectible(rows, r, c, tile)) return true;
  if (!isMergeableEarth(tile.type)) return false;
  if (isConditionalEarthTile(tile.type)) {
    return isBuriedInStratum(rows, r, c);
  }
  return true;
}

function hasEdgeFillForCell(
  rows: Tile[][],
  r: number,
  c: number,
  edgeMask: number
): boolean {
  const tile = rows[r]?.[c];
  if (!tile || !isEmbeddedEarthTile(rows, r, c, tile)) return false;
  const mask = tile.subMask ?? SUB_FULL_MASK;
  return (mask & edgeMask) !== 0;
}

export function isVisualSubSolid(rows: Tile[][], subRow: number, subCol: number): boolean {
  if (!isSubCellSolid(rows, subRow, subCol, true)) return false;
  if (subRow < 0 || subCol < 0 || subCol >= GRID_COLS * SUB_RES) return true;
  const macroRow = Math.floor(subRow / SUB_RES);
  const macroCol = Math.floor(subCol / SUB_RES);
  const tile = rows[macroRow]?.[macroCol];
  if (tile && isConditionalEarthTile(tile.type) && !isBuriedInStratum(rows, macroRow, macroCol)) {
    return false;
  }
  return true;
}

function isPartiallyCarvedTile(tile: Tile | undefined): boolean {
  return Boolean(tile && tile.subMask !== undefined && tile.subMask < SUB_FULL_MASK);
}

export function hasPartialNeighbor(rows: Tile[][], r: number, c: number): boolean {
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

export function getNeighborMask(rows: Tile[][], r: number, c: number): NeighborMask {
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

export const EARTH_STYLE: Record<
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
  flesh_mass: {
    tones: ['#6b2030', '#5e1a29', '#772536', '#521523'],
    rim: '#2b0711',
    ring: '#5e1a29',
    speck: '#c97685',
    priority: 3,
  },
  station_alloy: {
    tones: ['#4d6175', '#556a80', '#46596c', '#5b7187'],
    rim: '#182430',
    ring: '#4d6175',
    speck: '#7dd3fc',
    priority: 2,
  },
};

export function earthToneFor(kind: EarthTileType, r: number, c: number, variant: number): string {
  const hash = tileVisualHash(r, c, variant);
  const tones = EARTH_STYLE[kind].tones;
  return tones[hash % tones.length];
}

export function stratumEarthKind(r: number, rows: Tile[][], c: number): EarthTileType {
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
  if (stratum === 'flesh_abyss') return 'flesh_mass';
  if (stratum === 'alien_station') return 'station_alloy';
  return 'rock';
}

export function effectiveEarthKind(rows: Tile[][], r: number, c: number): EarthTileType | null {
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
    (isConditionalEarthTile(tile.type) && isBuriedInStratum(rows, r, c)) ||
    isBuriedCollectible(rows, r, c, tile)
  ) {
    return stratumEarthKind(r, rows, c);
  }
  return null;
}

export function traceOrganicEarthBlock(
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

export function strokeOrganicEarthRim(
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

export function drawEmbeddedStratumBg(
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

export function isSolidEarthCell(rows: Tile[][], r: number, c: number): boolean {
  if (r < 0) return false;
  if (c < 0 || c >= GRID_COLS) return true;
  const tile = rows[r]?.[c];
  if (!tile || !isEmbeddedEarthTile(rows, r, c, tile)) return false;
  return (tile.subMask ?? SUB_FULL_MASK) !== 0;
}

export function drawDirtTopCrust(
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

export function earthColorForTile(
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

export function rimColorForTile(rows: Tile[][], row: number, col: number): string {
  const kind = effectiveEarthKind(rows, row, col);
  if (kind) return EARTH_STYLE[kind].rim;
  if (row >= 160) return '#1e2430';
  if (row >= 60) return '#471a0b';
  return '#26160c';
}

export function drawTunnelCornerFillets(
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

export function drawAimTarget(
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

export function drawSubCellEarth(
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

export function drawMaterialBlendSeam(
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
      let mySolid: boolean;
      let nbSolid: boolean;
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
        let mySolid: boolean;
        let nbSolid: boolean;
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
        let sxPos: number;
        let syPos: number;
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

