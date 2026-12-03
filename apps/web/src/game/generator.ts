import {
  CHECKPOINT_INTERVAL_ROWS,
  CYCLING_DEEP_STRATA,
  GRID_COLS,
  MUSHROOM_SPAWN_RATES,
  SUB_FULL_MASK,
  SUB_RES,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  getStratumForDepth,
} from './constants';
import type {
  EarthTileType,
  StratumId,
  Tile,
  TileDecorKind,
  TileType,
  ZoneSegment,
} from './types';

export type RngFn = () => number;

export function isEarthTileType(type: TileType): type is EarthTileType {
  return (
    type === 'dirt' ||
    type === 'clay' ||
    type === 'rock' ||
    type === 'ruin_stone' ||
    type === 'moss_earth' ||
    type === 'hellstone'
  );
}

export function isSolidTile(type: TileType): boolean {
  return (
    type !== 'empty' &&
    type !== 'escape_hatch' &&
    type !== 'loot' &&
    type !== 'sharp_edge' &&
    type !== 'lantern_flare' &&
    type !== 'bore_bomb' &&
    type !== 'moonshine' &&
    type !== 'mushroom' &&
    type !== 'bounce_cap'
  );
}

export function isDestructibleTile(type: TileType): boolean {
  return (
    isEarthTileType(type) ||
    type === 'root' ||
    type === 'coffin' ||
    type === 'gravel' ||
    type === 'dynamite' ||
    type === 'tar_oil'
  );
}

export function isPassableOrBreakable(type: TileType): boolean {
  return !isSolidTile(type) || isDestructibleTile(type);
}

export function isSafeEscapeTile(type: TileType): boolean {
  return isPassableOrBreakable(type) && type !== 'dynamite';
}

export function isBrushCarvableTile(type: TileType): boolean {
  return isEarthTileType(type);
}

export function isSubCellSolid(rows: Tile[][], subRow: number, subCol: number): boolean {
  if (subRow < 0) return false;
  if (subCol < 0 || subCol >= GRID_COLS * SUB_RES) return true;

  const macroRow = Math.floor(subRow / SUB_RES);
  const macroCol = Math.floor(subCol / SUB_RES);
  const tile = rows[macroRow]?.[macroCol];
  if (!tile || !isSolidTile(tile.type)) return false;
  if (tile.subMask === undefined) return true;

  const sr = subRow - macroRow * SUB_RES;
  const sc = subCol - macroCol * SUB_RES;
  const bit = sr * SUB_RES + sc;
  return Boolean((tile.subMask >> bit) & 1);
}

export function countSubMaskBits(mask: number): number {
  let count = 0;
  let m = mask & 0xffff;
  while (m !== 0) {
    m &= m - 1;
    count++;
  }
  return count;
}

export function carveSubMaskCircle(
  tile: Tile,
  tileRow: number,
  tileCol: number,
  brushX: number,
  brushY: number,
  radius: number
): number {
  if (tile.subMask === undefined) return 0;

  let carved = 0;
  let mask = tile.subMask;
  const baseX = tileCol * SUB_RES * SUB_SIZE;
  const baseY = tileRow * SUB_RES * SUB_SIZE;
  const radiusSq = radius * radius;

  for (let sr = 0; sr < SUB_RES; sr++) {
    const cy = baseY + (sr + 0.5) * SUB_SIZE;
    const dy = cy - brushY;
    for (let sc = 0; sc < SUB_RES; sc++) {
      const bit = sr * SUB_RES + sc;
      if (((mask >> bit) & 1) === 0) continue;
      const cx = baseX + (sc + 0.5) * SUB_SIZE;
      const dx = cx - brushX;
      if (dx * dx + dy * dy <= radiusSq) {
        mask &= ~(1 << bit);
        carved++;
      }
    }
  }

  // Auto-crumble 1-2 leftover stray micro sub-cells so slivers never block movement
  if (carved > 0 && mask !== 0 && countSubMaskBits(mask) <= 2) {
    carved += countSubMaskBits(mask);
    mask = 0;
  }

  tile.subMask = mask;
  return carved;
}

export function isPointInShovelSweep(
  cx: number,
  cy: number,
  brushX: number,
  brushY: number,
  brushRadius: number,
  originX: number,
  originY: number,
  aimCos: number,
  aimSin: number,
  sweepRadius: number
): boolean {
  const dbx = cx - brushX;
  const dby = cy - brushY;
  if (dbx * dbx + dby * dby <= brushRadius * brushRadius) {
    return true;
  }

  const vx = cx - originX;
  const vy = cy - originY;
  const distSq = vx * vx + vy * vy;
  if (distSq <= sweepRadius * sweepRadius) {
    // 180-degree forward hemisphere along aim direction (with 4px shoulder clearance)
    return vx * aimCos + vy * aimSin >= -4;
  }

  return false;
}

export function carveSubMaskSweep(
  tile: Tile,
  tileRow: number,
  tileCol: number,
  brushX: number,
  brushY: number,
  brushRadius: number,
  originX: number,
  originY: number,
  aimAngle: number,
  sweepRadius: number
): number {
  if (tile.subMask === undefined) return 0;

  let carved = 0;
  let mask = tile.subMask;
  const baseX = tileCol * SUB_RES * SUB_SIZE;
  const baseY = tileRow * SUB_RES * SUB_SIZE;
  const aimCos = Math.cos(aimAngle);
  const aimSin = Math.sin(aimAngle);

  for (let sr = 0; sr < SUB_RES; sr++) {
    const cy = baseY + (sr + 0.5) * SUB_SIZE;
    for (let sc = 0; sc < SUB_RES; sc++) {
      const bit = sr * SUB_RES + sc;
      if (((mask >> bit) & 1) === 0) continue;
      const cx = baseX + (sc + 0.5) * SUB_SIZE;
      if (
        isPointInShovelSweep(
          cx,
          cy,
          brushX,
          brushY,
          brushRadius,
          originX,
          originY,
          aimCos,
          aimSin,
          sweepRadius
        )
      ) {
        mask &= ~(1 << bit);
        carved++;
      }
    }
  }

  if (carved > 0 && mask !== 0 && countSubMaskBits(mask) <= 2) {
    carved += countSubMaskBits(mask);
    mask = 0;
  }

  tile.subMask = mask;
  return carved;
}

export interface DugOpeningSpan {
  centerX: number;
  halfWidth: number;
  openingY: number;
}

function isSubCellPlayerDug(rows: Tile[][], subRow: number, subCol: number): boolean {
  if (subRow < 0 || subCol < 0 || subCol >= GRID_COLS * SUB_RES) return false;
  const macroRow = Math.floor(subRow / SUB_RES);
  const macroCol = Math.floor(subCol / SUB_RES);
  const tile = rows[macroRow]?.[macroCol];
  if (!tile || !tile.playerDug) return false;
  return !isSubCellSolid(rows, subRow, subCol);
}

export function findTopDugOpeningSpan(
  rows: Tile[][],
  startWorldY: number,
  targetWorldX: number
): DugOpeningSpan {
  const startSubRow = Math.max(SURFACE_GROUND_ROW * SUB_RES, Math.floor(startWorldY / SUB_SIZE));
  const totalSubCols = GRID_COLS * SUB_RES;

  for (let srOffset = 0; srOffset < SUB_RES * 3; srOffset++) {
    const sr = startSubRow + srOffset;
    let bestSpan: DugOpeningSpan | null = null;
    let bestDist = Number.POSITIVE_INFINITY;

    let sc = 0;
    while (sc < totalSubCols) {
      if (!isSubCellPlayerDug(rows, sr, sc)) {
        sc++;
        continue;
      }
      const spanStart = sc;
      while (sc < totalSubCols && isSubCellPlayerDug(rows, sr, sc)) {
        sc++;
      }
      const spanEnd = sc - 1;
      const centerX = ((spanStart + spanEnd + 1) * 0.5) * SUB_SIZE;
      const halfWidth = Math.max(8, (spanEnd - spanStart + 1) * 0.5 * SUB_SIZE);
      const dist = Math.abs(centerX - targetWorldX);
      if (dist < bestDist) {
        bestDist = dist;
        bestSpan = {
          centerX,
          halfWidth,
          openingY: Math.max(startWorldY, sr * SUB_SIZE),
        };
      }
    }

    if (bestSpan !== null) {
      return bestSpan;
    }
  }

  return {
    centerX: targetWorldX,
    halfWidth: 16,
    openingY: startWorldY,
  };
}

export function findTopDugOpeningX(
  rows: Tile[][],
  startWorldY: number,
  targetWorldX: number
): number {
  return findTopDugOpeningSpan(rows, startWorldY, targetWorldX).centerX;
}

export type SteamDirection = 'up' | 'down' | 'left' | 'right';

/**
 * Returns every cardinal direction around a steam_pipe at (r, c) that has open space
 * (either an empty/pickup tile or carved sub-cells directly adjacent to the pipe face).
 */
export function getSteamPipeOpenDirections(
  rows: Tile[][],
  r: number,
  c: number
): SteamDirection[] {
  const dirs: SteamDirection[] = [];
  const baseSr = r * SUB_RES;
  const baseSc = c * SUB_RES;

  if (
    r > 0 &&
    (!isSubCellSolid(rows, baseSr - 1, baseSc + 1) || !isSubCellSolid(rows, baseSr - 1, baseSc + 2))
  ) {
    dirs.push('up');
  }
  if (
    r + 1 < rows.length &&
    (!isSubCellSolid(rows, baseSr + SUB_RES, baseSc + 1) ||
      !isSubCellSolid(rows, baseSr + SUB_RES, baseSc + 2))
  ) {
    dirs.push('down');
  }
  if (
    c > 0 &&
    (!isSubCellSolid(rows, baseSr + 1, baseSc - 1) || !isSubCellSolid(rows, baseSr + 2, baseSc - 1))
  ) {
    dirs.push('left');
  }
  if (
    c + 1 < GRID_COLS &&
    (!isSubCellSolid(rows, baseSr + 1, baseSc + SUB_RES) ||
      !isSubCellSolid(rows, baseSr + 2, baseSc + SUB_RES))
  ) {
    dirs.push('right');
  }

  return dirs;
}

export function getSteamPipeActiveDirections(
  rows: Tile[][],
  r: number,
  c: number
): SteamDirection[] {
  const tile = rows[r]?.[c];
  if (!tile || tile.type !== 'steam_pipe') return [];
  const openDirs = getSteamPipeOpenDirections(rows, r, c);
  if (tile.steamDir) {
    return openDirs.includes(tile.steamDir) ? [tile.steamDir] : [];
  }
  return openDirs.length > 0 ? [openDirs[0]] : [];
}

/**
 * Measures how far a steam jet from (r, c) can travel in `dir` before hitting solid earth,
 * up to 4 sub-cells (~1 full tile = 52px).
 */
export function getSteamJetReachPx(
  rows: Tile[][],
  r: number,
  c: number,
  dir: SteamDirection
): number {
  const maxSubSteps = SUB_RES; // up to 1 tile (52px)
  const baseSr = r * SUB_RES;
  const baseSc = c * SUB_RES;
  let openSteps = 0;

  for (let step = 1; step <= maxSubSteps; step++) {
    let blocked = false;
    if (dir === 'up') {
      const sr = baseSr - step;
      blocked = isSubCellSolid(rows, sr, baseSc + 1) && isSubCellSolid(rows, sr, baseSc + 2);
    } else if (dir === 'down') {
      const sr = baseSr + SUB_RES - 1 + step;
      blocked = isSubCellSolid(rows, sr, baseSc + 1) && isSubCellSolid(rows, sr, baseSc + 2);
    } else if (dir === 'left') {
      const sc = baseSc - step;
      blocked = isSubCellSolid(rows, baseSr + 1, sc) && isSubCellSolid(rows, baseSr + 2, sc);
    } else {
      const sc = baseSc + SUB_RES - 1 + step;
      blocked = isSubCellSolid(rows, baseSr + 1, sc) && isSubCellSolid(rows, baseSr + 2, sc);
    }
    if (blocked) break;
    openSteps = step;
  }

  return openSteps * SUB_SIZE;
}

export function castSpotlightRayY(
  rows: Tile[][],
  startWorldX: number,
  endWorldX: number,
  startWorldY: number,
  maxDist: number
): number {
  const stepSize = SUB_SIZE * 0.5;
  const steps = Math.max(1, Math.ceil(maxDist / stepSize));

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const wx = startWorldX + (endWorldX - startWorldX) * t;
    const wy = startWorldY + maxDist * t;
    const sr = Math.floor(wy / SUB_SIZE);
    const sc = Math.max(0, Math.min(GRID_COLS * SUB_RES - 1, Math.floor(wx / SUB_SIZE)));

    if (isSubCellSolid(rows, sr, sc)) {
      return wy;
    }
  }

  return startWorldY + maxDist;
}

export function createTile(type: TileType, rng: RngFn = Math.random): Tile {
  const variant = Math.floor(rng() * 4);
  switch (type) {
    case 'empty':
    case 'escape_hatch':
    case 'loot':
    case 'sharp_edge':
    case 'lantern_flare':
    case 'bore_bomb':
    case 'moonshine':
    case 'mushroom':
    case 'bounce_cap':
      return { type, hp: 0, maxHp: 0, variant };
    case 'dirt':
      return { type, hp: 1, maxHp: 1, variant, subMask: SUB_FULL_MASK };
    case 'gravel':
    case 'dynamite':
      return { type, hp: 1, maxHp: 1, variant };
    case 'clay':
    case 'moss_earth':
      return { type, hp: 2, maxHp: 2, variant, subMask: SUB_FULL_MASK };
    case 'root':
    case 'coffin':
    case 'tar_oil':
      return { type, hp: 2, maxHp: 2, variant };
    case 'rock':
      return { type, hp: 3, maxHp: 3, variant, subMask: SUB_FULL_MASK };
    case 'ruin_stone':
      return { type, hp: 4, maxHp: 4, variant, subMask: SUB_FULL_MASK };
    case 'hellstone':
      return { type, hp: 3, maxHp: 3, variant, subMask: SUB_FULL_MASK };
    case 'steam_pipe': {
      const allDirs: SteamDirection[] = ['up', 'down', 'left', 'right'];
      return {
        type,
        hp: Number.POSITIVE_INFINITY,
        maxHp: Number.POSITIVE_INFINITY,
        variant,
        steamPhase: rng() * 3.4,
        steamDir: allDirs[Math.floor(rng() * allDirs.length)],
        steamActive: false,
      };
    }
    case 'pipe':
    case 'boulder':
    case 'crypt_brick':
    case 'shock_relic':
    default:
      return {
        type,
        hp: Number.POSITIVE_INFINITY,
        maxHp: Number.POSITIVE_INFINITY,
        variant,
      };
  }
}

export function revertGoldRushBonusTiles(
  rows: Tile[][],
  rng: RngFn = Math.random,
  options?: {
    zoneSegments?: readonly ZoneSegment[];
    isOverlappingPlayer?: (row: number, col: number) => boolean;
    onTileReverted?: (row: number, col: number) => void;
  }
): number {
  let revertedCount = 0;

  for (let r = SURFACE_GROUND_ROW; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;

    for (let c = 0; c < GRID_COLS; c++) {
      const tile = row[c];
      if (!tile || !tile.goldRushBonus) continue;

      let openNeighbors = 0;
      if (rows[r - 1]?.[c]?.type === 'empty') openNeighbors++;
      if (rows[r + 1]?.[c]?.type === 'empty') openNeighbors++;
      if (c > 0 && row[c - 1]?.type === 'empty') openNeighbors++;
      if (c < GRID_COLS - 1 && row[c + 1]?.type === 'empty') openNeighbors++;

      const overlapsPlayer = options?.isOverlappingPlayer?.(r, c) ?? false;
      if (overlapsPlayer || tile.playerDug || openNeighbors >= 3) {
        row[c] = createTile('empty', rng);
        if (tile.playerDug) row[c].playerDug = true;
      } else {
        const depthMeters = Math.max(0, r - (SURFACE_GROUND_ROW - 1));
        const stratum = getStratumForDepth(depthMeters, options?.zoneSegments);
        const fallback: EarthTileType =
          stratum === 'topsoil'
            ? 'dirt'
            : stratum === 'bedrock'
            ? 'rock'
            : stratum === 'ancient_ruins'
            ? 'ruin_stone'
            : stratum === 'hollow_earth'
            ? 'moss_earth'
            : stratum === 'infernal_core'
            ? 'hellstone'
            : 'clay';
        row[c] = createTile(tile.goldRushOriginalType ?? fallback, rng);
      }

      options?.onTileReverted?.(r, c);
      revertedCount++;
    }
  }

  return revertedCount;
}

export interface PickupLane {
  minCol: number;
  maxCol: number;
}

interface LanePickupState {
  rowsSinceSharp: number;
  rowsSinceFlare: number;
  rowsSinceBore: number;
  rowsSinceMoon: number;
  rowsSinceAny: number;
}

export function buildPickupLanes(gridCols = GRID_COLS): PickupLane[] {
  const usableCols = Math.max(1, gridCols - 2);
  const laneCount = Math.max(1, Math.round(usableCols / 6.5));
  const lanes: PickupLane[] = [];
  for (let i = 0; i < laneCount; i++) {
    const start = 1 + Math.round((i * usableCols) / laneCount);
    const end = 1 + Math.round(((i + 1) * usableCols) / laneCount) - 1;
    lanes.push({ minCol: start, maxCol: Math.max(start, end) });
  }
  return lanes;
}

export const PICKUP_LANES: readonly PickupLane[] = buildPickupLanes(GRID_COLS);

export class WorldGenerator {
  private rng: RngFn;
  private pathCol = Math.floor(GRID_COLS / 2);
  private laneStates: LanePickupState[];
  private rushLaneCursor = 0;
  private rowsSinceRushSharp = 1;
  private rowsSinceRushFlare = 1;
  private rowsSinceRushBore = 1;
  private rowsSinceRushMoon = 1;
  private prevRow: Tile[] | null = null;
  private queuedRows: Tile[][] = [];
  private rowsSinceStructure = 6;
  private lastStructureTag = '';
  private zoneSegments: ZoneSegment[] = [
    { minDepth: 0, maxDepth: 60, id: 'topsoil' },
    { minDepth: 60, maxDepth: 160, id: 'clay_mains' },
    { minDepth: 160, maxDepth: 300, id: 'crypts' },
    { minDepth: 300, maxDepth: 460, id: 'bedrock' },
  ];
  private deepCycleBag: StratumId[] = [];

  constructor(rng: RngFn = Math.random) {
    this.rng = rng;
    // Stagger initial counters across horizontal lanes so Left / Center / Right
    // don't all trigger on the same depth row (center starts slightly primed since Rick starts mid-cavern)
    const initialOffsets: Array<[number, number, number, number]> = [
      [10, 4, 7, 10],
      [15, 9, 12, 18],
      [7, 13, 5, 4],
    ];
    this.laneStates = PICKUP_LANES.map((_, idx) => {
      const [sharp, flare, bore, moon] = initialOffsets[idx % initialOffsets.length];
      return {
        rowsSinceSharp: sharp,
        rowsSinceFlare: flare,
        rowsSinceBore: bore,
        rowsSinceMoon: moon,
        rowsSinceAny: 4,
      };
    });
  }

  getZoneSegments(): readonly ZoneSegment[] {
    return this.zoneSegments;
  }

  getStratumForDepth(depthMeters: number): StratumId {
    this.ensureZoneSegmentsUpTo(depthMeters);
    return getStratumForDepth(depthMeters, this.zoneSegments);
  }

  private ensureZoneSegmentsUpTo(depthMeters: number): void {
    while (this.zoneSegments[this.zoneSegments.length - 1].maxDepth <= depthMeters) {
      const last = this.zoneSegments[this.zoneSegments.length - 1];
      if (this.deepCycleBag.length === 0) {
        const bag: StratumId[] = [...CYCLING_DEEP_STRATA];
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(this.rng() * (i + 1));
          const tmp = bag[i];
          bag[i] = bag[j];
          bag[j] = tmp;
        }
        // Prevent repeating the exact same deep biome across a cycle boundary
        if (bag[0] === last.id && bag.length > 1) {
          const swapIdx = 1 + Math.floor(this.rng() * (bag.length - 1));
          const tmp = bag[0];
          bag[0] = bag[swapIdx];
          bag[swapIdx] = tmp;
        }
        this.deepCycleBag = bag;
      }
      const nextId = this.deepCycleBag.shift()!;
      const span = 180 + Math.floor(this.rng() * 4) * 20; // 180m..240m per periodic biome
      this.zoneSegments.push({
        minDepth: last.maxDepth,
        maxDepth: last.maxDepth + span,
        id: nextId,
      });
    }
  }

  /**
   * Generates a deterministic chunk of rows starting at `startRow` up to `endRow` (exclusive).
   */
  generateRows(startRow: number, endRow: number, goldRushActive = false): Tile[][] {
    const rows: Tile[][] = [];
    let r = startRow;

    // Drain any remaining rows from a multi-row chamber/crypt started at the end of a previous chunk
    while (this.queuedRows.length > 0 && r < endRow) {
      const nextQueued = this.queuedRows.shift()!;
      rows.push(this.finalizeRow(nextQueued, r));
      r++;
    }

    while (r < endRow) {
      const depthRow = r - (SURFACE_GROUND_ROW - 1);
      // Checkpoint chamber every CHECKPOINT_INTERVAL_ROWS (150m, 300m, ...)
      if (depthRow >= CHECKPOINT_INTERVAL_ROWS && depthRow % CHECKPOINT_INTERVAL_ROWS === 0) {
        const chamber = this.buildCheckpointChamber(depthRow);
        for (let i = 0; i < chamber.length; i++) {
          if (r < endRow) {
            rows.push(this.finalizeRow(chamber[i], r));
            r++;
          } else {
            this.queuedRows.push(chamber[i]);
          }
        }
        continue;
      }

      // Occasional forgotten crypt / temple vault open tunnel in deep zones (175m+)
      if (
        depthRow > 175 &&
        depthRow % 29 === 0 &&
        depthRow % CHECKPOINT_INTERVAL_ROWS < CHECKPOINT_INTERVAL_ROWS - 6
      ) {
        const roomStratum = this.getStratumForDepth(depthRow);
        const crypt = this.buildCryptRoom(roomStratum);
        for (let i = 0; i < crypt.length; i++) {
          if (r < endRow) {
            rows.push(this.finalizeRow(crypt[i], r));
            r++;
          } else {
            this.queuedRows.push(crypt[i]);
          }
        }
        continue;
      }

      // Sealed Treasure Vault Chambers in Crypts & Ancient Ruins
      const vaultStratum = this.getStratumForDepth(depthRow);
      const nearCheckpoint =
        depthRow % CHECKPOINT_INTERVAL_ROWS <= 8 ||
        depthRow % CHECKPOINT_INTERVAL_ROWS >= CHECKPOINT_INTERVAL_ROWS - 8;
      const nearCrypt =
        depthRow % 29 === 0 || (depthRow + 1) % 29 === 0 || (depthRow + 2) % 29 === 0;
      if (
        depthRow >= 185 &&
        (vaultStratum === 'crypts' || vaultStratum === 'ancient_ruins') &&
        depthRow % 53 === 14 &&
        !nearCheckpoint &&
        !nearCrypt
      ) {
        const vault = this.buildVaultChamber(vaultStratum, r);
        for (let i = 0; i < vault.length; i++) {
          if (r < endRow) {
            rows.push(this.finalizeRow(vault[i], r));
            r++;
          } else {
            this.queuedRows.push(vault[i]);
          }
        }
        continue;
      }

      // Authentic rare buried structures (Saddam spider-hole, Nether Portal frame, sunken Ancient Ruins niches)
      const nearVault =
        depthRow >= 180 && (vaultStratum === 'crypts' || vaultStratum === 'ancient_ruins') &&
        Math.abs((depthRow % 53) - 14) <= 4;
      const supportsStructure =
        vaultStratum === 'clay_mains' ||
        vaultStratum === 'bedrock' ||
        vaultStratum === 'ancient_ruins' ||
        vaultStratum === 'infernal_core';
      if (
        supportsStructure &&
        depthRow >= 24 &&
        !nearCheckpoint &&
        !nearCrypt &&
        !nearVault &&
        this.rowsSinceStructure >= 24 &&
        (this.rowsSinceStructure >= 34 || this.rng() < 0.22)
      ) {
        this.rowsSinceStructure = 0;
        const structRows = this.buildGagStructure(vaultStratum, r, goldRushActive);
        for (let i = 0; i < structRows.length; i++) {
          if (r < endRow) {
            rows.push(this.finalizeRow(structRows[i], r));
            r++;
          } else {
            this.queuedRows.push(structRows[i]);
          }
        }
        continue;
      }

      this.rowsSinceStructure++;
      rows.push(this.finalizeRow(this.generateSingleRow(r, goldRushActive), r));
      r++;
    }

    return rows;
  }

  private finalizeRow(row: Tile[], rowIndex: number): Tile[] {
    if (this.prevRow && rowIndex > SURFACE_GROUND_ROW) {
      const depthMeters = Math.max(0, rowIndex - (SURFACE_GROUND_ROW - 1));
      const stratum = this.getStratumForDepth(depthMeters);
      for (let col = 0; col < GRID_COLS; col++) {
        if (row[col].type === 'boulder' && !isPassableOrBreakable(this.prevRow[col].type)) {
          row[col] = createTile(this.baseFillForStratum(stratum), this.rng);
        }
      }
      this.enforceNoPocketTraps(this.prevRow, row, stratum);
    }
    this.prevRow = row;
    return row;
  }

  private wouldSealPrevRow(candidateRow: Tile[]): boolean {
    const prev = this.prevRow;
    if (!prev) return false;

    const sealsForPredicate = (predicate: (t: TileType) => boolean): boolean => {
      let col = 0;
      while (col < GRID_COLS) {
        if (!predicate(prev[col].type)) {
          col++;
          continue;
        }
        const start = col;
        while (col < GRID_COLS && predicate(prev[col].type)) {
          col++;
        }
        const end = col - 1;

        let hasExit = false;
        for (let c = start; c <= end; c++) {
          if (isSafeEscapeTile(candidateRow[c].type)) {
            hasExit = true;
            break;
          }
        }
        if (!hasExit) {
          return true;
        }
      }
      return false;
    };

    // Reject if it seals any TNT-free safe pocket OR any breakable pocket (e.g. after a TNT blast)
    return sealsForPredicate(isSafeEscapeTile) || sealsForPredicate(isPassableOrBreakable);
  }

  private enforceNoPocketTraps(
    prevRow: Tile[],
    row: Tile[],
    stratum: ReturnType<typeof getStratumForDepth>
  ): void {
    const openTrappedSegments = (predicate: (t: TileType) => boolean) => {
      let col = 0;
      while (col < GRID_COLS) {
        if (!predicate(prevRow[col].type)) {
          col++;
          continue;
        }
        const start = col;
        while (col < GRID_COLS && predicate(prevRow[col].type)) {
          col++;
        }
        const end = col - 1;

        let hasSafeExit = false;
        for (let c = start; c <= end; c++) {
          if (isSafeEscapeTile(row[c].type)) {
            hasSafeExit = true;
            break;
          }
        }

        if (!hasSafeExit) {
          // Open a safe downward exit inside [start..end], preferring dynamite/boulders near pathCol
          let bestCol = start;
          let bestScore = Number.POSITIVE_INFINITY;
          for (let c = start; c <= end; c++) {
            const t = row[c].type;
            const typePenalty = t === 'dynamite' ? 0 : t === 'boulder' ? 10 : 20;
            const distPenalty = Math.abs(c - this.pathCol);
            const score = typePenalty + distPenalty;
            if (score < bestScore) {
              bestScore = score;
              bestCol = c;
            }
          }
          row[bestCol] = createTile(this.baseFillForStratum(stratum), this.rng);
        }
      }
    };

    openTrappedSegments(isSafeEscapeTile);
    openTrappedSegments(isPassableOrBreakable);
  }

  private generateSingleRow(rowIndex: number, goldRushActive = false): Tile[] {
    // Rows above SURFACE_GROUND_ROW are open graveyard surface sky/lawn
    if (rowIndex < SURFACE_GROUND_ROW) {
      return Array.from({ length: GRID_COLS }, () => createTile('empty', this.rng));
    }

    // Surface topsoil row where Rick stands and starts digging
    if (rowIndex === SURFACE_GROUND_ROW) {
      return Array.from({ length: GRID_COLS }, () => createTile('dirt', this.rng));
    }

    const depthMeters = Math.max(0, rowIndex - (SURFACE_GROUND_ROW - 1));
    const stratum = this.getStratumForDepth(depthMeters);
    const row: Tile[] = [];

    // Shift guaranteed diggable path column slightly left or right
    const step = this.rng();
    if (step < 0.32 && this.pathCol > 1) {
      this.pathCol--;
    } else if (step > 0.68 && this.pathCol < GRID_COLS - 2) {
      this.pathCol++;
    }

    for (let col = 0; col < GRID_COLS; col++) {
      row.push(this.pickTileForStratum(stratum, rowIndex, col));
    }

    // Never stack boulders or shock relics directly underneath another indestructible tile (prevents unjumpable 2-high pillars)
    if (this.prevRow) {
      for (let col = 0; col < GRID_COLS; col++) {
        if (!isPassableOrBreakable(row[col].type) && !isPassableOrBreakable(this.prevRow[col].type)) {
          row[col] = createTile(this.baseFillForStratum(stratum), this.rng);
        }
      }
    }

    // Guarantee a 2-column navigable corridor BEFORE placing pipe runs so pipes are never split in half
    const neighborCol = this.pathCol < GRID_COLS - 1 ? this.pathCol + 1 : this.pathCol - 1;
    const isCorridorCol = (c: number) => c === this.pathCol || c === neighborCol;
    if (!isPassableOrBreakable(row[this.pathCol].type)) {
      row[this.pathCol] = createTile(this.baseFillForStratum(stratum), this.rng);
    }
    if (!isPassableOrBreakable(row[neighborCol].type)) {
      row[neighborCol] = createTile(this.baseFillForStratum(stratum), this.rng);
    }

    // 1. Border-connected horizontal utility/magma pipes in clay_mains / bedrock / ancient_ruins / infernal_core
    const isWallPipeRow =
      (stratum === 'clay_mains' ||
        stratum === 'bedrock' ||
        stratum === 'ancient_ruins' ||
        stratum === 'infernal_core') &&
      rowIndex % 11 === 0;
    let placedPipeOnRow = false;
    if (isWallPipeRow) {
      const firstFromLeft = this.rng() < 0.5;
      const pipeLen = 3 + Math.floor(this.rng() * 3); // 3..5 tiles running across from the wall
      const trySides = [firstFromLeft, !firstFromLeft];

      for (const fromLeft of trySides) {
        let blocked = false;
        const candidate = row.slice();
        for (let i = 0; i < pipeLen; i++) {
          const c = fromLeft ? i : GRID_COLS - 1 - i;
          // Never cross the guaranteed corridor or stack under an indestructible tile on prevRow
          if (
            isCorridorCol(c) ||
            (this.prevRow && !isPassableOrBreakable(this.prevRow[c].type))
          ) {
            blocked = true;
            break;
          }
          const isTip = i === pipeLen - 1;
          if (isTip && this.rng() < 0.72) {
            const steamTile = createTile('steam_pipe', this.rng);
            const tipDirs: SteamDirection[] = fromLeft
              ? ['up', 'down', 'right']
              : ['up', 'down', 'left'];
            steamTile.steamDir = tipDirs[Math.floor(this.rng() * tipDirs.length)];
            candidate[c] = steamTile;
          } else {
            candidate[c] = createTile('pipe', this.rng);
          }
        }

        // Guarantee a clean, safe diggable tile immediately past the pipe's inner tip
        const tipClearCol = fromLeft ? pipeLen : GRID_COLS - 1 - pipeLen;
        if (!blocked && tipClearCol >= 0 && tipClearCol < GRID_COLS) {
          if (!isSafeEscapeTile(candidate[tipClearCol].type)) {
            candidate[tipClearCol] = createTile(this.baseFillForStratum(stratum), this.rng);
          }
        }

        if (!blocked && !this.wouldSealPrevRow(candidate)) {
          for (let c = 0; c < GRID_COLS; c++) {
            row[c] = candidate[c];
          }
          placedPipeOnRow = true;
          break;
        }
      }
    }

    // 2. Mid-cavern thin non-venting utility pipes running slightly across the ground
    const isMidPipeRow =
      !placedPipeOnRow &&
      (((stratum === 'clay_mains' || stratum === 'bedrock' || stratum === 'infernal_core') &&
        rowIndex % 13 === 5) ||
        ((stratum === 'crypts' || stratum === 'ancient_ruins') && rowIndex % 17 === 7));
    if (isMidPipeRow) {
      const pipeLen = 2 + Math.floor(this.rng() * 3); // 2..4 tiles across the middle ground
      for (let attempt = 0; attempt < 5; attempt++) {
        const startCol = 4 + Math.floor(this.rng() * Math.max(1, GRID_COLS - 8 - pipeLen));
        let blocked = false;
        const candidate = row.slice();
        for (let i = 0; i < pipeLen; i++) {
          const c = startCol + i;
          if (
            isCorridorCol(c) ||
            (this.prevRow && !isPassableOrBreakable(this.prevRow[c].type))
          ) {
            blocked = true;
            break;
          }
          candidate[c] = createTile('pipe', this.rng);
        }

        // Guarantee safe diggable clearance on BOTH left and right ends of every mid-cavern pipe
        if (!blocked) {
          const leftClear = startCol - 1;
          const rightClear = startCol + pipeLen;
          if (leftClear >= 1 && !isSafeEscapeTile(candidate[leftClear].type)) {
            candidate[leftClear] = createTile(this.baseFillForStratum(stratum), this.rng);
          }
          if (rightClear <= GRID_COLS - 2 && !isSafeEscapeTile(candidate[rightClear].type)) {
            candidate[rightClear] = createTile(this.baseFillForStratum(stratum), this.rng);
          }
        }

        if (!blocked && !this.wouldSealPrevRow(candidate)) {
          for (let c = 0; c < GRID_COLS; c++) {
            row[c] = candidate[c];
          }
          break;
        }
      }
    }

    // Width-aware, per-lane pacing for permanent Jackhammer, Lantern Flare & Bore Charge pickups.
    this.applyLanePickupsToRow(row, depthMeters, stratum, goldRushActive);

    return row;
  }

  private applyLanePickupsToRow(
    row: Tile[],
    depthMeters: number,
    stratum: StratumId,
    goldRushActive: boolean,
    protectedMinCol = -1,
    protectedMaxCol = -1
  ): void {
    if (depthMeters < 10) return;

    const sharpMin = 20;
    const sharpMax = 30;
    const flareMin = 22;
    const flareMax = 32;
    const boreMin = 23;
    const boreMax = 34;
    const moonMin = stratum === 'hollow_earth' ? 18 : 30;
    const moonMax = stratum === 'hollow_earth' ? 28 : 44;
    const minGapBetweenLanePickups = 4;

    const normalPickupCols: number[] = [];

    const pickLaneCol = (lane: PickupLane, avoidCols: number[]): number => {
      const candidates: number[] = [];
      for (let c = lane.minCol; c <= lane.maxCol; c++) {
        if (c >= protectedMinCol && c <= protectedMaxCol) continue;
        const t = row[c].type;
        if (t === 'pipe' || t === 'steam_pipe' || t === 'crypt_brick' || t === 'escape_hatch') {
          continue;
        }
        if (avoidCols.some((ac) => Math.abs(ac - c) < 3)) continue;
        candidates.push(c);
      }
      if (candidates.length === 0) {
        for (let c = lane.minCol; c <= lane.maxCol; c++) {
          if (c >= protectedMinCol && c <= protectedMaxCol) continue;
          const t = row[c].type;
          if (t === 'pipe' || t === 'steam_pipe' || t === 'crypt_brick' || t === 'escape_hatch') {
            continue;
          }
          if (!avoidCols.includes(c)) candidates.push(c);
        }
      }
      if (candidates.length === 0) return -1;
      return candidates[Math.floor(this.rng() * candidates.length)];
    };

    for (let laneIdx = 0; laneIdx < PICKUP_LANES.length; laneIdx++) {
      const lane = PICKUP_LANES[laneIdx];
      const state = this.laneStates[laneIdx];

      state.rowsSinceSharp++;
      state.rowsSinceFlare++;
      if (depthMeters >= 14) {
        state.rowsSinceBore++;
      }
      if (depthMeters >= 18) {
        state.rowsSinceMoon++;
      }
      state.rowsSinceAny++;

      let spawnedInLane = false;

      if (
        state.rowsSinceSharp >= sharpMin &&
        (state.rowsSinceAny >= minGapBetweenLanePickups || state.rowsSinceSharp >= sharpMax)
      ) {
        const chance =
          state.rowsSinceSharp >= sharpMax
            ? 1
            : (state.rowsSinceSharp - (sharpMin - 1)) * 0.11;
        if (this.rng() < chance) {
          const col = pickLaneCol(lane, normalPickupCols);
          if (col !== -1) {
            row[col] = createTile('sharp_edge', this.rng);
            state.rowsSinceSharp = 0;
            state.rowsSinceAny = 0;
            normalPickupCols.push(col);
            spawnedInLane = true;
          }
        }
      }

      if (
        !spawnedInLane &&
        state.rowsSinceFlare >= flareMin &&
        (state.rowsSinceAny >= minGapBetweenLanePickups || state.rowsSinceFlare >= flareMax)
      ) {
        const chance =
          state.rowsSinceFlare >= flareMax
            ? 1
            : (state.rowsSinceFlare - (flareMin - 1)) * 0.11;
        if (this.rng() < chance) {
          const col = pickLaneCol(lane, normalPickupCols);
          if (col !== -1) {
            row[col] = createTile('lantern_flare', this.rng);
            state.rowsSinceFlare = 0;
            state.rowsSinceAny = 0;
            normalPickupCols.push(col);
            spawnedInLane = true;
          }
        }
      }

      if (
        !spawnedInLane &&
        depthMeters >= 14 &&
        state.rowsSinceBore >= boreMin &&
        (state.rowsSinceAny >= minGapBetweenLanePickups || state.rowsSinceBore >= boreMax)
      ) {
        const chance =
          state.rowsSinceBore >= boreMax
            ? 1
            : (state.rowsSinceBore - (boreMin - 1)) * 0.1;
        if (this.rng() < chance) {
          const col = pickLaneCol(lane, normalPickupCols);
          if (col !== -1) {
            row[col] = createTile('bore_bomb', this.rng);
            state.rowsSinceBore = 0;
            state.rowsSinceAny = 0;
            normalPickupCols.push(col);
            spawnedInLane = true;
          }
        }
      }

      if (
        !spawnedInLane &&
        depthMeters >= 18 &&
        state.rowsSinceMoon >= moonMin &&
        (state.rowsSinceAny >= minGapBetweenLanePickups || state.rowsSinceMoon >= moonMax)
      ) {
        const chance =
          state.rowsSinceMoon >= moonMax
            ? 1
            : (state.rowsSinceMoon - (moonMin - 1)) * 0.09;
        if (this.rng() < chance) {
          const col = pickLaneCol(lane, normalPickupCols);
          if (col !== -1) {
            row[col] = createTile('moonshine', this.rng);
            state.rowsSinceMoon = 0;
            state.rowsSinceAny = 0;
            normalPickupCols.push(col);
          }
        }
      }
    }

    // Temporary Gold Rush bonus spawns (distributed across horizontal lanes; vanish when Gold Rush ends)
    if (goldRushActive) {
      this.rowsSinceRushSharp++;
      this.rowsSinceRushFlare++;
      this.rowsSinceRushBore++;
      this.rowsSinceRushMoon++;

      const toEarthType = (t: TileType): EarthTileType => {
        if (isEarthTileType(t)) return t;
        const fill = this.baseFillForStratum(stratum);
        return isEarthTileType(fill) ? fill : 'dirt';
      };

      const usedRushCols = [...normalPickupCols];
      const pickNextRushLaneCol = (preferredLaneIdx?: number): { col: number; laneIdx: number } => {
        const startLane =
          preferredLaneIdx !== undefined
            ? preferredLaneIdx % PICKUP_LANES.length
            : this.rushLaneCursor++ % PICKUP_LANES.length;
        for (let attempt = 0; attempt < PICKUP_LANES.length; attempt++) {
          const laneIdx = (startLane + attempt) % PICKUP_LANES.length;
          const col = pickLaneCol(PICKUP_LANES[laneIdx], usedRushCols);
          if (col !== -1) {
            usedRushCols.push(col);
            return { col, laneIdx };
          }
        }
        return { col: -1, laneIdx: startLane };
      };

      let firstRushBoreLane = -1;
      if (this.rowsSinceRushBore >= 1) {
        const { col, laneIdx } = pickNextRushLaneCol();
        if (col !== -1) {
          const origType = toEarthType(row[col].type);
          row[col] = {
            ...createTile('bore_bomb', this.rng),
            goldRushBonus: true,
            goldRushOriginalType: origType,
          };
          this.rowsSinceRushBore = 0;
          firstRushBoreLane = laneIdx;
        }
      }

      if (firstRushBoreLane !== -1) {
        const laneStep = 1 + Math.floor(this.rng() * Math.max(1, PICKUP_LANES.length - 1));
        const secondLane = (firstRushBoreLane + laneStep) % PICKUP_LANES.length;
        if (this.rng() < 0.92) {
          const { col: col2 } = pickNextRushLaneCol(secondLane);
          if (col2 !== -1) {
            const origType = toEarthType(row[col2].type);
            row[col2] = {
              ...createTile('bore_bomb', this.rng),
              goldRushBonus: true,
              goldRushOriginalType: origType,
            };
          }
        }

        if (PICKUP_LANES.length >= 3 && this.rng() < 0.25) {
          const thirdLane = (firstRushBoreLane + (laneStep === 1 ? 2 : 1)) % PICKUP_LANES.length;
          const { col: col3 } = pickNextRushLaneCol(thirdLane);
          if (col3 !== -1) {
            const origType = toEarthType(row[col3].type);
            row[col3] = {
              ...createTile('bore_bomb', this.rng),
              goldRushBonus: true,
              goldRushOriginalType: origType,
            };
          }
        }
      }

      if (this.rowsSinceRushSharp >= 2) {
        const chance = this.rowsSinceRushSharp >= 3 ? 1 : 0.55;
        if (this.rng() < chance) {
          const { col } = pickNextRushLaneCol();
          if (col !== -1) {
            const origType = toEarthType(row[col].type);
            row[col] = {
              ...createTile('sharp_edge', this.rng),
              goldRushBonus: true,
              goldRushOriginalType: origType,
            };
            this.rowsSinceRushSharp = 0;
          }
        }
      }

      if (this.rowsSinceRushFlare >= 2) {
        const chance = this.rowsSinceRushFlare >= 3 ? 1 : 0.55;
        if (this.rng() < chance) {
          const { col } = pickNextRushLaneCol();
          if (col !== -1) {
            const origType = toEarthType(row[col].type);
            row[col] = {
              ...createTile('lantern_flare', this.rng),
              goldRushBonus: true,
              goldRushOriginalType: origType,
            };
            this.rowsSinceRushFlare = 0;
          }
        }
      }

      const placeRushLoot = (preferredLane?: number): number => {
        const { col, laneIdx } = pickNextRushLaneCol(preferredLane);
        if (
          col !== -1 &&
          isPassableOrBreakable(row[col].type) &&
          row[col].type !== 'coffin' &&
          row[col].type !== 'loot'
        ) {
          const origType = toEarthType(row[col].type);
          row[col] = {
            ...createTile('loot', this.rng),
            goldRushBonus: true,
            goldRushOriginalType: origType,
          };
          return laneIdx;
        }
        return -1;
      };

      if (this.rng() < 0.75) {
        const firstLootLane = placeRushLoot();
        if (firstLootLane !== -1 && this.rng() < 0.45) {
          const offset = 1 + Math.floor(this.rng() * Math.max(1, PICKUP_LANES.length - 1));
          placeRushLoot((firstLootLane + offset) % PICKUP_LANES.length);
        }
      }

      if (this.rowsSinceRushMoon >= 5) {
        const chance = this.rowsSinceRushMoon >= 7 ? 1 : 0.45;
        if (this.rng() < chance) {
          const { col } = pickNextRushLaneCol();
          if (col !== -1) {
            const origType = toEarthType(row[col].type);
            row[col] = {
              ...createTile('moonshine', this.rng),
              goldRushBonus: true,
              goldRushOriginalType: origType,
            };
            this.rowsSinceRushMoon = 0;
          }
        }
      }
    } else {
      this.rowsSinceRushSharp = 1;
      this.rowsSinceRushFlare = 1;
      this.rowsSinceRushBore = 1;
      this.rowsSinceRushMoon = 1;
    }
  }

  private baseFillForStratum(stratum: StratumId): TileType {
    switch (stratum) {
      case 'topsoil':
        return 'dirt';
      case 'clay_mains':
        return 'clay';
      case 'crypts':
        return this.rng() < 0.5 ? 'clay' : 'rock';
      case 'bedrock':
        return 'rock';
      case 'ancient_ruins':
        return 'ruin_stone';
      case 'hollow_earth':
        return 'moss_earth';
      case 'infernal_core':
        return 'hellstone';
    }
  }

  private pickTileForStratum(
    stratum: StratumId,
    rowIndex: number,
    col: number
  ): Tile {
    const roll = this.rng();
    const depthMeters = Math.max(0, rowIndex - (SURFACE_GROUND_ROW - 1));
    const mushroomThreshold = 1 - MUSHROOM_SPAWN_RATES[stratum];

    if (stratum === 'topsoil') {
      if (roll < 0.06) return createTile('empty', this.rng);
      if (roll < 0.14) return createTile('root', this.rng);
      if (roll < 0.21) return createTile('coffin', this.rng);
      if (roll < 0.27 && rowIndex > 12) return createTile('boulder', this.rng);
      if (roll < 0.31 && rowIndex > 18) return createTile('gravel', this.rng);
      if (roll < 0.345) return createTile('loot', this.rng);
      if (depthMeters >= 18 && roll >= mushroomThreshold) return createTile('mushroom', this.rng);
      // Natural clay bleed near 54m-59m boundary
      if (depthMeters >= 54 && this.rng() < 0.35) return createTile('clay', this.rng);
      return createTile('dirt', this.rng);
    }

    if (stratum === 'clay_mains') {
      if (roll < 0.07) return createTile('empty', this.rng);
      if (roll < 0.15) return createTile('gravel', this.rng);
      if (roll < 0.22) return createTile('root', this.rng);
      if (roll < 0.29) return createTile('coffin', this.rng);
      if (roll < 0.36) return createTile('boulder', this.rng);
      if (roll < 0.392) return createTile('dynamite', this.rng);
      if (roll < 0.427) return createTile('loot', this.rng);
      if (roll >= mushroomThreshold) return createTile('mushroom', this.rng);
      if (depthMeters >= 152 && this.rng() < 0.32) return createTile('rock', this.rng);
      if (roll < 0.62) return createTile('dirt', this.rng);
      return createTile('clay', this.rng);
    }

    if (stratum === 'crypts') {
      if (col === 0 || col === GRID_COLS - 1) {
        return this.rng() < 0.35 ? createTile('crypt_brick', this.rng) : createTile('rock', this.rng);
      }
      if (roll < 0.14) return createTile('empty', this.rng);
      if (roll < 0.23) return createTile('coffin', this.rng);
      if (roll < 0.3) return createTile('gravel', this.rng);
      if (roll < 0.37) return createTile('boulder', this.rng);
      if (roll < 0.405) return createTile('dynamite', this.rng);
      if (roll < 0.45) return createTile('loot', this.rng);
      if (roll >= mushroomThreshold) return createTile('mushroom', this.rng);
      if (roll < 0.72) return createTile('clay', this.rng);
      return createTile('rock', this.rng);
    }

    if (stratum === 'ancient_ruins') {
      if (col === 0 || col === GRID_COLS - 1) {
        return this.rng() < 0.42 ? createTile('crypt_brick', this.rng) : createTile('ruin_stone', this.rng);
      }
      if (roll < 0.12) return createTile('empty', this.rng);
      if (roll < 0.22) return createTile('coffin', this.rng);
      if (roll < 0.29) return createTile('gravel', this.rng);
      if (roll < 0.345) return createTile('boulder', this.rng);
      if (roll < 0.37) return createTile('shock_relic', this.rng);
      if (roll < 0.41) return createTile('dynamite', this.rng);
      if (roll < 0.48) return createTile('loot', this.rng);
      if (roll >= mushroomThreshold) return createTile('mushroom', this.rng);
      if (roll < 0.66) return createTile('clay', this.rng);
      return createTile('ruin_stone', this.rng);
    }

    if (stratum === 'hollow_earth') {
      if (roll < 0.032) return createTile('bounce_cap', this.rng);
      if (roll < 0.18) return createTile('empty', this.rng);
      if (roll < 0.30) return createTile('root', this.rng);
      if (roll < 0.36) return createTile('gravel', this.rng);
      if (roll < 0.42) return createTile('boulder', this.rng);
      if (roll < 0.45) return createTile('dynamite', this.rng);
      if (roll < 0.505) return createTile('loot', this.rng);
      if (roll >= mushroomThreshold) return createTile('mushroom', this.rng);
      if (roll < 0.65) return createTile('dirt', this.rng);
      return createTile('moss_earth', this.rng);
    }

    if (stratum === 'infernal_core') {
      if (col === 0 || col === GRID_COLS - 1) {
        return this.rng() < 0.42 ? createTile('boulder', this.rng) : createTile('hellstone', this.rng);
      }
      if (roll < 0.10) return createTile('empty', this.rng);
      if (roll < 0.18) return createTile('gravel', this.rng);
      if (roll < 0.28) return createTile('boulder', this.rng);
      if (roll < 0.33) return createTile('coffin', this.rng);
      if (roll < 0.41) return createTile('dynamite', this.rng);
      if (roll < 0.465) return createTile('loot', this.rng);
      if (roll >= mushroomThreshold) return createTile('mushroom', this.rng);
      if (roll < 0.51) return createTile('tar_oil', this.rng);
      if (roll < 0.65) return createTile('rock', this.rng);
      return createTile('hellstone', this.rng);
    }

    // bedrock (300m..459m before deep biome cycling begins)
    if (roll < 0.11) return createTile('empty', this.rng);
    if (roll < 0.19) return createTile('gravel', this.rng);
    if (roll < 0.27) return createTile('boulder', this.rng);
    if (roll < 0.34) return createTile('coffin', this.rng);
    if (roll < 0.382) return createTile('dynamite', this.rng);
    if (roll < 0.427) return createTile('loot', this.rng);
    if (roll >= mushroomThreshold) return createTile('mushroom', this.rng);
    if (roll < 0.62) return createTile('clay', this.rng);
    return createTile('rock', this.rng);
  }

  private buildCheckpointChamber(_depthRow: number): Tile[][] {
    const mid = Math.floor(GRID_COLS / 2);
    const leftHatchCol = Math.max(2, Math.floor(GRID_COLS * 0.22));
    const rightHatchCol = Math.min(GRID_COLS - 3, GRID_COLS - 1 - leftHatchCol);
    for (const state of this.laneStates) {
      state.rowsSinceFlare = 0;
    }

    const r0 = Array.from({ length: GRID_COLS }, (_, col) => {
      if (col === 0 || col === GRID_COLS - 1) return createTile('crypt_brick', this.rng);
      return createTile('empty', this.rng);
    });

    const r1 = Array.from({ length: GRID_COLS }, (_, col) => {
      if (col === 0 || col === GRID_COLS - 1) return createTile('crypt_brick', this.rng);
      if (col === leftHatchCol || col === rightHatchCol) return createTile('escape_hatch', this.rng);
      if (col === mid - 3 || col === mid + 3) return createTile('lantern_flare', this.rng);
      if (col === mid) return createTile('loot', this.rng);
      return createTile('empty', this.rng);
    });

    const r2 = Array.from({ length: GRID_COLS }, (_, col) => {
      const inLeftDrop = col >= leftHatchCol - 1 && col <= leftHatchCol + 1;
      const inMidDrop = col >= mid - 1 && col <= mid + 1;
      const inRightDrop = col >= rightHatchCol - 1 && col <= rightHatchCol + 1;
      if (inLeftDrop || inMidDrop || inRightDrop) return createTile('dirt', this.rng);
      return createTile('crypt_brick', this.rng);
    });

    this.pathCol = mid;
    return [r0, r1, r2];
  }

  private buildCryptRoom(stratum: StratumId): Tile[][] {
    const mid = Math.floor(GRID_COLS / 2);
    const r0 = Array.from({ length: GRID_COLS }, (_, col) =>
      col === 0 || col === GRID_COLS - 1 ? createTile('crypt_brick', this.rng) : createTile('empty', this.rng)
    );
    const r1 = Array.from({ length: GRID_COLS }, (_, col) => {
      if (col === 0 || col === GRID_COLS - 1) return createTile('crypt_brick', this.rng);
      if (col === 3 || col === mid - 3 || col === mid + 3 || col === GRID_COLS - 4) {
        return createTile('coffin', this.rng);
      }
      if (col === mid || col === 6 || col === GRID_COLS - 7) return createTile('loot', this.rng);
      return createTile('empty', this.rng);
    });
    const floorEarth = this.baseFillForStratum(stratum);
    const r2 = Array.from({ length: GRID_COLS }, (_, col) => {
      if (col === 0 || col === GRID_COLS - 1) return createTile('crypt_brick', this.rng);
      if (col === 1 || col === GRID_COLS - 2) return createTile('pipe', this.rng);
      if (col === 2 || col === GRID_COLS - 3) {
        const steam = createTile('steam_pipe', this.rng);
        const inwardDir: SteamDirection = col === 2 ? 'right' : 'left';
        steam.steamDir = this.rng() < 0.65 ? 'up' : inwardDir;
        return steam;
      }
      if (Math.abs(col - mid) <= 2) return createTile('gravel', this.rng);
      return createTile(floorEarth, this.rng);
    });
    this.pathCol = mid;
    return [r0, r1, r2];
  }

  private buildVaultChamber(stratum: StratumId, startRowIndex: number): Tile[][] {
    const mid = Math.floor(GRID_COLS / 2);
    const vaultLeft = this.pathCol > mid;
    const vaultOffset = Math.max(4, Math.floor(GRID_COLS * 0.22));
    const vc = vaultLeft ? vaultOffset : GRID_COLS - 1 - vaultOffset;
    const wallEarth = this.baseFillForStratum(stratum);
    const guardCol = vaultLeft ? vc + 3 : vc - 3;

    const makeFillRow = (rowIdx: number): Tile[] =>
      Array.from({ length: GRID_COLS }, (_, col) => {
        if (col === 0 || col === GRID_COLS - 1) return createTile('crypt_brick', this.rng);
        return this.pickTileForStratum(stratum, rowIdx, col);
      });

    const r0 = makeFillRow(startRowIndex);
    const r1 = makeFillRow(startRowIndex + 1);
    const r2 = makeFillRow(startRowIndex + 2);

    // Roof: brick corners, stone ceiling, weaker dirt breach keystone in the middle
    r0[vc - 2] = createTile('crypt_brick', this.rng);
    r0[vc - 1] = createTile(wallEarth, this.rng);
    r0[vc] = createTile('dirt', this.rng);
    r0[vc + 1] = createTile(wallEarth, this.rng);
    r0[vc + 2] = createTile('crypt_brick', this.rng);

    // Vault chamber interior: brick walls sealing a Moonshine + Gold Loot + Flare stash
    r1[vc - 2] = createTile('crypt_brick', this.rng);
    r1[vc - 1] = createTile('moonshine', this.rng);
    r1[vc] = createTile('loot', this.rng);
    r1[vc + 1] = createTile('lantern_flare', this.rng);
    r1[vc + 2] = createTile('crypt_brick', this.rng);
    if (guardCol > 1 && guardCol < GRID_COLS - 2 && Math.abs(guardCol - this.pathCol) > 1) {
      r1[guardCol] = createTile('dynamite', this.rng);
    }

    // Breakable floor so Rick can drop cleanly out the bottom after raiding the vault
    r2[vc - 2] = createTile('crypt_brick', this.rng);
    r2[vc - 1] = createTile(wallEarth, this.rng);
    r2[vc] = createTile(wallEarth, this.rng);
    r2[vc + 1] = createTile(wallEarth, this.rng);
    r2[vc + 2] = createTile('crypt_brick', this.rng);

    // Keep the main guaranteed 2-column corridor clear on the opposite side
    const neighborCol = this.pathCol < GRID_COLS - 1 ? this.pathCol + 1 : this.pathCol - 1;
    for (const row of [r0, r1, r2]) {
      if (!isSafeEscapeTile(row[this.pathCol].type)) {
        row[this.pathCol] = createTile(wallEarth, this.rng);
      }
      if (!isSafeEscapeTile(row[neighborCol].type)) {
        row[neighborCol] = createTile(wallEarth, this.rng);
      }
    }

    return [r0, r1, r2];
  }

  private buildGagStructure(
    stratum: StratumId,
    startRowIndex: number,
    goldRushActive = false
  ): Tile[][] {
    const mid = Math.floor(GRID_COLS / 2);
    const placeLeft = this.pathCol > mid;
    // Choose a 4-col wide footprint [sc .. sc+3] comfortably clear of outer walls and the corridor
    const minLeft = 2;
    const maxRight = GRID_COLS - 6;
    const rawSc = placeLeft
      ? minLeft + Math.floor(this.rng() * 5)
      : maxRight - Math.floor(this.rng() * 5);
    const sc = Math.max(minLeft, Math.min(maxRight, rawSc));

    const wallEarth = this.baseFillForStratum(stratum);
    const makeFillRow = (rowIdx: number): Tile[] =>
      Array.from({ length: GRID_COLS }, (_, col) => {
        if (col === 0 || col === GRID_COLS - 1) return createTile('crypt_brick', this.rng);
        return this.pickTileForStratum(stratum, rowIdx, col);
      });

    const withDecor = (type: TileType, decor?: TileDecorKind): Tile => {
      const t = createTile(type, this.rng);
      if (decor) t.decor = decor;
      return t;
    };

    const pickTag = (candidates: readonly string[]): string => {
      const filtered = candidates.filter((c) => c !== this.lastStructureTag);
      const pool = filtered.length > 0 ? filtered : candidates;
      const chosen = pool[Math.floor(this.rng() * pool.length)];
      this.lastStructureTag = chosen;
      return chosen;
    };

    const finalizeStructureRows = (gridRows: Tile[][]): Tile[][] => {
      const neighborCol = this.pathCol < GRID_COLS - 1 ? this.pathCol + 1 : this.pathCol - 1;
      for (let i = 0; i < gridRows.length; i++) {
        const row = gridRows[i];
        const rowIdx = startRowIndex + i;
        const depthMeters = Math.max(0, rowIdx - (SURFACE_GROUND_ROW - 1));
        this.applyLanePickupsToRow(row, depthMeters, stratum, goldRushActive, sc, sc + 3);
        if (!isSafeEscapeTile(row[this.pathCol].type)) {
          row[this.pathCol] = createTile(wallEarth, this.rng);
        }
        if (!isSafeEscapeTile(row[neighborCol].type)) {
          row[neighborCol] = createTile(wallEarth, this.rng);
        }
      }
      return gridRows;
    };

    const tag = (() => {
      switch (stratum) {
        case 'clay_mains':
        case 'bedrock':
          return 'saddam';
        case 'infernal_core':
          return 'nether_portal';
        case 'ancient_ruins':
        default:
          return pickTag(['vesuvius', 'ruins_mural', 'ruins_free_gold']);
      }
    })();

    // 1. Saddam Hussein hiding-spot pocket: plain 2-block-deep shaft into a horizontal chamber
    if (tag === 'saddam') {
      const r0 = makeFillRow(startRowIndex);
      const r1 = makeFillRow(startRowIndex + 1);
      const r2 = makeFillRow(startRowIndex + 2);
      const r3 = makeFillRow(startRowIndex + 3);

      for (let dc = 0; dc < 4; dc++) {
        r0[sc + dc] = createTile(wallEarth, this.rng);
        r1[sc + dc] = createTile(wallEarth, this.rng);
        r2[sc + dc] = createTile(wallEarth, this.rng);
        r3[sc + dc] = createTile(wallEarth, this.rng);
      }

      // Rows 0-1: 2-block deep empty vertical shaft (no pipe/ladder/hatch),
      // Row 2: horizontal chamber resting on Row 3 floor with diggable red-stone lying figure
      r0[sc + 1] = createTile('empty', this.rng);
      r1[sc + 1] = createTile('empty', this.rng);
      r2[sc + 1] = { ...withDecor('empty', 'saddam_head'), hp: 3, maxHp: 3 };
      r2[sc + 2] = { ...withDecor('empty', 'saddam_legs'), hp: 3, maxHp: 3 };

      return finalizeStructureRows([r0, r1, r2, r3]);
    }

    // 2. Obsidian Nether Portal Frame in Infernal Core (4x3 obsidian frame with unlit hollow middle)
    if (tag === 'nether_portal') {
      const r0 = makeFillRow(startRowIndex);
      const r1 = makeFillRow(startRowIndex + 1);
      const r2 = makeFillRow(startRowIndex + 2);
      const grid = [r0, r1, r2];
      const ruined = this.rng() < 0.55;

      for (let dr = 0; dr < 3; dr++) {
        for (let dc = 0; dc < 4; dc++) {
          const isBorder = dr === 0 || dr === 2 || dc === 0 || dc === 3;
          if (isBorder) {
            if (ruined && dr === 0 && dc === 3) {
              grid[dr][sc + dc] = createTile('empty', this.rng);
            } else {
              grid[dr][sc + dc] = withDecor('hellstone', 'obsidian');
            }
          } else {
            grid[dr][sc + dc] = createTile('empty', this.rng);
          }
        }
      }
      return finalizeStructureRows(grid);
    }

    // 3. Compact 3-row x 4-col embedded biome chambers / structures
    const r0 = makeFillRow(startRowIndex);
    const r1 = makeFillRow(startRowIndex + 1);
    const r2 = makeFillRow(startRowIndex + 2);

    for (let dc = 0; dc < 4; dc++) {
      r0[sc + dc] = createTile(wallEarth, this.rng);
      r1[sc + dc] = createTile(wallEarth, this.rng);
      r2[sc + dc] = createTile(wallEarth, this.rng);
    }

    switch (tag) {
      case 'vesuvius':
        r1[sc + 1] = { ...withDecor('empty', 'vesuvius_l'), hp: 3, maxHp: 3 };
        r1[sc + 2] = { ...withDecor('empty', 'vesuvius_r'), hp: 3, maxHp: 3 };
        break;
      case 'ruins_mural':
        r1[sc + 1] = withDecor('ruin_stone', 'ruins_mural_l');
        r1[sc + 2] = withDecor('ruin_stone', 'ruins_mural_r');
        break;
      case 'ruins_free_gold':
      default:
        r1[sc + 1] = createTile('boulder', this.rng);
        r1[sc + 2] = { ...withDecor('empty', 'ruins_free_gold_hand'), hp: 2, maxHp: 2 };
        break;
    }

    return finalizeStructureRows([r0, r1, r2]);
  }
}
