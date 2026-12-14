import {
  CHECKPOINT_INTERVAL_ROWS,
  CYCLING_DEEP_STRATA,
  GRID_COLS,
  LOOT_ROOM_BUFF_TYPES,
  MUSHROOM_SPAWN_RATES,
  SUB_FULL_MASK,
  SUB_RES,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  VAULT_BRICK_HP,
  VAULT_CHEST_HP,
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
    type === 'hellstone' ||
    type === 'flesh_mass' ||
    type === 'station_alloy'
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
    type !== 'bounce_cap' &&
    type !== 'extra_life' &&
    type !== 'turbo_drill' &&
    type !== 'astral_flask' &&
    type !== 'flare_pack'
  );
}

export function isDestructibleTile(type: TileType): boolean {
  return (
    isEarthTileType(type) ||
    type === 'root' ||
    type === 'coffin' ||
    type === 'gravel' ||
    type === 'dynamite' ||
    type === 'tar_oil' ||
    type === 'bile_acid' ||
    type === 'vault_brick' ||
    type === 'vault_chest'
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

export function isMergeableEarth(type: TileType): boolean {
  return (
    isEarthTileType(type) ||
    type === 'boulder' ||
    type === 'root' ||
    type === 'coffin' ||
    type === 'gravel' ||
    type === 'dynamite' ||
    type === 'pipe' ||
    type === 'steam_pipe'
  );
}

export function isOpenCavernTile(type: TileType | undefined): boolean {
  return (
    type === 'empty' ||
    type === 'escape_hatch' ||
    type === 'crypt_brick' ||
    type === 'bounce_cap'
  );
}

export function isBuriedInStratum(rows: Tile[][], r: number, c: number): boolean {
  if (rows[r]?.[c]?.playerDug) return false;
  let openNeighbors = 0;
  let solidNeighbors = 0;
  const neighbors = [
    rows[r - 1]?.[c]?.type,
    rows[r + 1]?.[c]?.type,
    c > 0 ? rows[r]?.[c - 1]?.type : undefined,
    c < GRID_COLS - 1 ? rows[r]?.[c + 1]?.type : undefined,
  ];
  for (const nbType of neighbors) {
    if (isOpenCavernTile(nbType)) openNeighbors++;
    if (nbType && isMergeableEarth(nbType)) solidNeighbors++;
  }
  return solidNeighbors >= 2 && openNeighbors < 3;
}

export function isBuriedCollectible(
  rows: Tile[][],
  r: number,
  c: number,
  tile: Tile | undefined
): boolean {
  if (!tile) return false;
  if (
    tile.type !== 'loot' &&
    tile.type !== 'sharp_edge' &&
    tile.type !== 'lantern_flare' &&
    tile.type !== 'bore_bomb' &&
    tile.type !== 'moonshine' &&
    tile.type !== 'mushroom' &&
    tile.type !== 'extra_life' &&
    tile.type !== 'turbo_drill' &&
    tile.type !== 'astral_flask' &&
    tile.type !== 'flare_pack'
  ) {
    return false;
  }
  return isBuriedInStratum(rows, r, c);
}

export function isSubCellSolid(
  rows: Tile[][],
  subRow: number,
  subCol: number,
  includeBuriedCollectibles = false
): boolean {
  if (subRow < 0) return false;
  if (subCol < 0 || subCol >= GRID_COLS * SUB_RES) return true;

  const macroRow = Math.floor(subRow / SUB_RES);
  const macroCol = Math.floor(subCol / SUB_RES);
  const tile = rows[macroRow]?.[macroCol];
  if (!tile) return false;
  if (!isSolidTile(tile.type)) {
    return includeBuriedCollectibles && isBuriedCollectible(rows, macroRow, macroCol, tile);
  }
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
    let blocked: boolean;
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
    case 'extra_life':
    case 'turbo_drill':
    case 'astral_flask':
    case 'flare_pack':
      return { type, hp: 0, maxHp: 0, variant };
    case 'dirt':
      return { type, hp: 1, maxHp: 1, variant, subMask: SUB_FULL_MASK };
    case 'gravel':
    case 'dynamite':
      return { type, hp: 1, maxHp: 1, variant };
    case 'clay':
    case 'moss_earth':
    case 'flesh_mass':
      return { type, hp: 2, maxHp: 2, variant, subMask: SUB_FULL_MASK };
    case 'root':
    case 'coffin':
    case 'tar_oil':
    case 'bile_acid':
      return { type, hp: 2, maxHp: 2, variant };
    case 'rock':
    case 'station_alloy':
      return { type, hp: 3, maxHp: 3, variant, subMask: SUB_FULL_MASK };
    case 'ruin_stone':
      return { type, hp: 4, maxHp: 4, variant, subMask: SUB_FULL_MASK };
    case 'hellstone':
      return { type, hp: 3, maxHp: 3, variant, subMask: SUB_FULL_MASK };
    case 'vault_brick':
      return { type, hp: VAULT_BRICK_HP, maxHp: VAULT_BRICK_HP, variant };
    case 'vault_chest':
      return { type, hp: VAULT_CHEST_HP, maxHp: VAULT_CHEST_HP, variant };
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
            : stratum === 'flesh_abyss'
            ? 'flesh_mass'
            : stratum === 'alien_station'
            ? 'station_alloy'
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
  private rowsSinceCavern = 12;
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

    const emitBlock = (block: Tile[][]) => {
      for (let i = 0; i < block.length; i++) {
        if (r < endRow) {
          rows.push(this.finalizeRow(block[i], r));
          r++;
        } else {
          this.queuedRows.push(block[i]);
        }
      }
    };

    while (r < endRow) {
      const depthRow = r - (SURFACE_GROUND_ROW - 1);
      // Checkpoint chamber every CHECKPOINT_INTERVAL_ROWS (200m, 400m, ...)
      if (depthRow >= CHECKPOINT_INTERVAL_ROWS && depthRow % CHECKPOINT_INTERVAL_ROWS === 0) {
        emitBlock(this.buildCheckpointChamber(depthRow));
        continue;
      }

      // Occasional forgotten crypt / temple vault open tunnel in deep zones (175m+)
      if (
        depthRow > 175 &&
        depthRow % 29 === 0 &&
        depthRow % CHECKPOINT_INTERVAL_ROWS < CHECKPOINT_INTERVAL_ROWS - 6
      ) {
        const roomStratum = this.getStratumForDepth(depthRow);
        emitBlock(this.buildCryptRoom(roomStratum));
        continue;
      }

      const activeStratum = this.getStratumForDepth(depthRow);
      const nearCheckpoint =
        depthRow % CHECKPOINT_INTERVAL_ROWS <= 8 ||
        depthRow % CHECKPOINT_INTERVAL_ROWS >= CHECKPOINT_INTERVAL_ROWS - 9;
      const nearCrypt = [0, 1, 2, 3, 4, 5, 6].some(
        (off) => depthRow + off > 175 && (depthRow + off) % 29 === 0
      );
      const nearVault =
        depthRow >= 180 &&
        [0, 1, 2].some(
          (off) => depthRow + off >= 185 && (depthRow + off) % 113 === 77
        );
      const nearWideFeature =
        nearCheckpoint ||
        nearCrypt ||
        nearVault ||
        (activeStratum === 'alien_station' &&
          [1, 2, 3, 4, 5, 6].some(
            (off) =>
              (depthRow + off) % CHECKPOINT_INTERVAL_ROWS === 0 ||
              ((depthRow + off) > 175 && (depthRow + off) % 29 === 0) ||
              ((depthRow + off) >= 185 && (depthRow + off) % 113 === 77)
          ));

      // Rare sealed reinforced-brick Treasure Vaults (185m+ across deeper strata, ~every 113m)
      if (
        depthRow >= 185 &&
        depthRow % 113 === 77 &&
        depthRow % CHECKPOINT_INTERVAL_ROWS > 8 &&
        depthRow % CHECKPOINT_INTERVAL_ROWS < CHECKPOINT_INTERVAL_ROWS - 8 &&
        (depthRow + 1) % 29 !== 0 &&
        (depthRow + 2) % 29 !== 0
      ) {
        emitBlock(this.buildVaultChamber(activeStratum, r));
        continue;
      }

      // Secret Underground Alien / Lizard-People Station:
      // Structured metallic corridor & connected room modules instead of rough-dug caverns
      if (
        activeStratum === 'alien_station' &&
        !nearWideFeature &&
        this.rowsSinceCavern >= 7 &&
        (this.rowsSinceCavern >= 12 || this.rng() < 0.55)
      ) {
        this.rowsSinceCavern = 0;
        const stationRows = this.buildAlienStationModule(r, goldRushActive);
        this.rowsSinceStructure += stationRows.length;
        emitBlock(stationRows);
        continue;
      }

      // Open subterranean caverns: tree/mushroom caverns in Hollow Earth, ribcage caverns,
      // man-made temple/library chambers in Ancient Ruins, and open chambers in deep zones
      const isHollowCavern = activeStratum === 'hollow_earth';
      const isFleshAbyss = activeStratum === 'flesh_abyss';
      const isAncientRuins = activeStratum === 'ancient_ruins';
      const supportsOpenCavern =
        isHollowCavern ||
        isFleshAbyss ||
        isAncientRuins ||
        activeStratum === 'bedrock' ||
        activeStratum === 'crypts' ||
        activeStratum === 'infernal_core';
      const cavernMinGap = isAncientRuins || isFleshAbyss ? 18 : isHollowCavern ? 22 : 40;
      const cavernMaxGap = isAncientRuins || isFleshAbyss ? 28 : isHollowCavern ? 32 : 60;
      const cavernChance = isAncientRuins || isFleshAbyss ? 0.34 : isHollowCavern ? 0.24 : 0.16;
      if (
        supportsOpenCavern &&
        depthRow >= 95 &&
        !nearCheckpoint &&
        !nearCrypt &&
        !nearVault &&
        this.rowsSinceCavern >= cavernMinGap &&
        (this.rowsSinceCavern >= cavernMaxGap || this.rng() < cavernChance)
      ) {
        this.rowsSinceCavern = 0;
        const cavernRows = this.buildOpenCavern(activeStratum, r, goldRushActive);
        this.rowsSinceStructure += cavernRows.length;
        emitBlock(cavernRows);
        continue;
      }

      // Buried structures & embedded silhouettes (Ancient Ruins temples/libraries, Giant Fossils, Saddam, Nether Portal, Internal Organs)
      const supportsStructure =
        activeStratum === 'clay_mains' ||
        activeStratum === 'crypts' ||
        activeStratum === 'bedrock' ||
        isAncientRuins ||
        activeStratum === 'hollow_earth' ||
        activeStratum === 'infernal_core' ||
        isFleshAbyss;
      const structMinGap = isAncientRuins ? 13 : isFleshAbyss ? 14 : 22;
      const structMaxGap = isAncientRuins ? 21 : isFleshAbyss ? 22 : 32;
      const structChance = isAncientRuins ? 0.36 : isFleshAbyss ? 0.34 : 0.24;
      if (
        supportsStructure &&
        depthRow >= 24 &&
        !nearCheckpoint &&
        !nearCrypt &&
        !nearVault &&
        this.rowsSinceStructure >= structMinGap &&
        (this.rowsSinceStructure >= structMaxGap || this.rng() < structChance)
      ) {
        this.rowsSinceStructure = 0;
        const structRows = this.buildGagStructure(activeStratum, r, goldRushActive);
        this.rowsSinceCavern += structRows.length;
        emitBlock(structRows);
        continue;
      }

      this.rowsSinceStructure++;
      this.rowsSinceCavern++;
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
        // Never leave an ungrounded coffin in prevRow hanging above open air
        if (
          col > 0 &&
          col < GRID_COLS - 1 &&
          this.prevRow[col].type === 'coffin' &&
          !isSolidTile(row[col].type)
        ) {
          this.prevRow[col] = createTile('empty', this.rng);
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

    // 1. Border-connected horizontal utility/magma/station conduit pipes
    const isAlienStation = stratum === 'alien_station';
    const isWallPipeRow =
      isAlienStation
        ? rowIndex % 3 === 0
        : (stratum === 'clay_mains' ||
            stratum === 'bedrock' ||
            stratum === 'ancient_ruins' ||
            stratum === 'infernal_core') &&
          rowIndex % 11 === 0;
    let placedPipeOnRow = false;
    if (isWallPipeRow) {
      const firstFromLeft = this.rng() < 0.5;
      const pipeLen = isAlienStation
        ? 4 + Math.floor(this.rng() * 4) // 4..7 tiles in sterile station
        : 3 + Math.floor(this.rng() * 3); // 3..5 tiles running across from the wall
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

    // 2. Mid-cavern thin non-venting utility pipes / station conduits running across decks
    const isMidPipeRow =
      !placedPipeOnRow &&
      ((isAlienStation && rowIndex % 3 === 1) ||
        ((stratum === 'clay_mains' || stratum === 'bedrock' || stratum === 'infernal_core') &&
          rowIndex % 13 === 5) ||
        ((stratum === 'crypts' || stratum === 'ancient_ruins') && rowIndex % 17 === 7));
    if (isMidPipeRow) {
      const pipeLen = isAlienStation
        ? 3 + Math.floor(this.rng() * 3)
        : 2 + Math.floor(this.rng() * 3); // 2..4 tiles across the middle ground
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

    const isProtectedFromPickupOverwrite = (t: TileType): boolean =>
      t === 'pipe' ||
      t === 'steam_pipe' ||
      t === 'crypt_brick' ||
      t === 'escape_hatch' ||
      t === 'mushroom' ||
      t === 'bounce_cap' ||
      t === 'tar_oil' ||
      t === 'bile_acid' ||
      t === 'shock_relic' ||
      t === 'sharp_edge' ||
      t === 'lantern_flare' ||
      t === 'bore_bomb' ||
      t === 'moonshine' ||
      t === 'loot' ||
      t === 'coffin';

    const pickLaneCol = (
      lane: PickupLane,
      avoidCols: number[],
      requireEarth = false
    ): number => {
      const candidates: number[] = [];
      for (let c = lane.minCol; c <= lane.maxCol; c++) {
        if (c >= protectedMinCol && c <= protectedMaxCol) continue;
        const t = row[c].type;
        if (requireEarth ? !isEarthTileType(t) : isProtectedFromPickupOverwrite(t)) continue;
        if (avoidCols.some((ac) => Math.abs(ac - c) < 3)) continue;
        candidates.push(c);
      }
      if (candidates.length === 0) {
        for (let c = lane.minCol; c <= lane.maxCol; c++) {
          if (c >= protectedMinCol && c <= protectedMaxCol) continue;
          const t = row[c].type;
          if (requireEarth ? !isEarthTileType(t) : isProtectedFromPickupOverwrite(t)) continue;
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
          const col = pickLaneCol(PICKUP_LANES[laneIdx], usedRushCols, true);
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

      const rushSharpThreshold = PICKUP_LANES.length >= 2 ? 1 : 2;
      if (this.rowsSinceRushSharp >= rushSharpThreshold) {
        const chance = this.rowsSinceRushSharp >= rushSharpThreshold + 1 ? 1 : 0.58;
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

      const rushFlareThreshold = PICKUP_LANES.length >= 2 ? 1 : 2;
      if (this.rowsSinceRushFlare >= rushFlareThreshold) {
        const chance = this.rowsSinceRushFlare >= rushFlareThreshold + 1 ? 1 : 0.58;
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

      const rushMoonThreshold = PICKUP_LANES.length >= 2 ? 3 : 5;
      if (this.rowsSinceRushMoon >= rushMoonThreshold) {
        const chance = this.rowsSinceRushMoon >= rushMoonThreshold + 2 ? 1 : 0.48;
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
      case 'flesh_abyss':
        return 'flesh_mass';
      case 'alien_station':
        return 'station_alloy';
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

    if (stratum === 'flesh_abyss') {
      const makeFlesh = (eyeChance: number): Tile => {
        const t = createTile('flesh_mass', this.rng);
        if (this.rng() < eyeChance) {
          t.decor = 'flesh_eye';
        }
        return t;
      };
      if (col === 0 || col === GRID_COLS - 1) {
        return this.rng() < 0.34 ? createTile('boulder', this.rng) : makeFlesh(0.14);
      }
      if (roll < 0.11) return createTile('empty', this.rng);
      if (roll < 0.18) return createTile('gravel', this.rng);
      if (roll < 0.25) return createTile('boulder', this.rng);
      if (roll < 0.30) return createTile('coffin', this.rng);
      if (roll < 0.345) return createTile('dynamite', this.rng);
      if (roll < 0.41) return createTile('loot', this.rng);
      if (roll >= mushroomThreshold) return createTile('mushroom', this.rng);
      if (roll < 0.465) return createTile('bile_acid', this.rng);
      if (roll < 0.56) return createTile('clay', this.rng);
      return makeFlesh(0.085);
    }

    if (stratum === 'alien_station') {
      const makeAlloyPanel = (): Tile => {
        const t = createTile('station_alloy', this.rng);
        const techRoll = this.rng();
        if (techRoll < 0.22) {
          t.decor = 'station_conduit';
        } else if (techRoll < 0.34) {
          t.decor = 'station_vent';
        }
        return t;
      };
      if (col === 0 || col === GRID_COLS - 1) {
        return this.rng() < 0.42 ? createTile('crypt_brick', this.rng) : makeAlloyPanel();
      }
      if (roll < 0.16) return createTile('empty', this.rng);
      if (roll < 0.21) return createTile('boulder', this.rng);
      if (roll < 0.245) return createTile('dynamite', this.rng);
      if (roll < 0.31) return createTile('loot', this.rng);
      if (roll >= mushroomThreshold) return createTile('mushroom', this.rng);
      return makeAlloyPanel();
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

  private buildCheckpointChamber(depthRow: number): Tile[][] {
    const mid = Math.floor(GRID_COLS / 2);
    const farHatchCol = GRID_COLS - 3;
    for (const state of this.laneStates) {
      state.rowsSinceFlare = 0;
    }

    const chamberBuff =
      LOOT_ROOM_BUFF_TYPES[Math.floor(this.rng() * LOOT_ROOM_BUFF_TYPES.length) % LOOT_ROOM_BUFF_TYPES.length];

    const r0 = Array.from({ length: GRID_COLS }, (_, col) => {
      // Protective brick awning above the center pedestal so Rick never lands on it blind
      if (col === 0 || col === GRID_COLS - 1 || col === mid) {
        return createTile('crypt_brick', this.rng);
      }
      return createTile('empty', this.rng);
    });

    const r1 = Array.from({ length: GRID_COLS }, (_, col) => {
      if (col === 0 || col === GRID_COLS - 1) return createTile('crypt_brick', this.rng);
      if (col === mid) {
        return { ...createTile(chamberBuff, this.rng), checkpointRoom: depthRow };
      }
      if (col === farHatchCol) {
        return { ...createTile('escape_hatch', this.rng), checkpointRoom: depthRow };
      }
      return createTile('empty', this.rng);
    });

    const r2 = Array.from({ length: GRID_COLS }, (_, col) => {
      const inLeftDrop = (col >= 5 && col <= 7) || (col >= 11 && col <= 12);
      const inRightDrop = (col >= 18 && col <= 19) || (col >= 23 && col <= 25);
      if (inLeftDrop || inRightDrop) return createTile('dirt', this.rng);
      return createTile('crypt_brick', this.rng);
    });

    this.pathCol = mid - 3;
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

    // Fully enclosed reinforced brick bunker (all sides take heavy vault_brick hits to breach)
    for (let c = vc - 2; c <= vc + 2; c++) {
      r0[c] = createTile('vault_brick', this.rng);
      r2[c] = createTile('vault_brick', this.rng);
    }

    const moonshineLeft = this.rng() < 0.5;
    r1[vc - 2] = createTile('vault_brick', this.rng);
    r1[vc - 1] = createTile(moonshineLeft ? 'moonshine' : 'mushroom', this.rng);
    r1[vc] = createTile('vault_chest', this.rng);
    r1[vc + 1] = createTile(moonshineLeft ? 'mushroom' : 'moonshine', this.rng);
    r1[vc + 2] = createTile('vault_brick', this.rng);

    if (guardCol > 1 && guardCol < GRID_COLS - 2 && Math.abs(guardCol - this.pathCol) > 1) {
      r1[guardCol] = createTile('dynamite', this.rng);
    }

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
    const wallEarth = this.baseFillForStratum(stratum);
    const makeFillRow = (rowIdx: number): Tile[] =>
      Array.from({ length: GRID_COLS }, (_, col) => {
        if (col === 0 || col === GRID_COLS - 1) return createTile('crypt_brick', this.rng);
        return this.pickTileForStratum(stratum, rowIdx, col);
      });

    const withDecor = (type: TileType, decor?: TileDecorKind, decorFlip = false): Tile => {
      const t = createTile(type, this.rng);
      if (decor) t.decor = decor;
      if (decorFlip) t.decorFlip = true;
      return t;
    };

    const pickTag = (candidates: readonly string[]): string => {
      const filtered = candidates.filter((c) => c !== this.lastStructureTag);
      const pool = filtered.length > 0 ? filtered : candidates;
      const chosen = pool[Math.floor(this.rng() * pool.length)];
      this.lastStructureTag = chosen;
      return chosen;
    };

    const tag = (() => {
      switch (stratum) {
        case 'clay_mains':
          return 'saddam';
        case 'crypts':
        case 'hollow_earth':
          return 'fossil_skeleton';
        case 'bedrock':
          return pickTag(['saddam', 'fossil_skeleton']);
        case 'infernal_core':
          return 'nether_portal';
        case 'flesh_abyss':
          return pickTag(['organ_heart', 'organ_stomach', 'organ_intestine', 'organ_lung']);
        case 'ancient_ruins':
        default:
          return pickTag([
            'ruins_temple',
            'ruins_library',
            'ruins_library',
            'ruins_temple',
            'ruins_mural',
            'ruins_free_gold',
            'vesuvius',
            'fossil_skeleton',
          ]);
      }
    })();

    const structWidth =
      tag === 'ruins_temple' ||
      tag === 'ruins_library' ||
      tag === 'organ_stomach' ||
      tag === 'organ_intestine'
        ? 6
        : tag === 'fossil_skeleton' || tag === 'organ_heart' || tag === 'organ_lung'
        ? 5
        : 4;
    const neighborCol = this.pathCol < GRID_COLS - 1 ? this.pathCol + 1 : this.pathCol - 1;
    const corridorMin = Math.min(this.pathCol, neighborCol);
    const corridorMax = Math.max(this.pathCol, neighborCol);
    const leftMax = corridorMin - structWidth;
    const rightMin = corridorMax + 1;
    const rightMax = GRID_COLS - 1 - structWidth;
    const canLeft = leftMax >= 2;
    const canRight = rightMin <= rightMax;
    const preferLeft = this.pathCol > Math.floor(GRID_COLS / 2);
    const useLeft = canLeft && (!canRight || (preferLeft ? this.rng() < 0.85 : this.rng() < 0.15));
    const sc = useLeft
      ? 2 + Math.floor(this.rng() * Math.max(1, leftMax - 1))
      : Math.max(2, rightMin + Math.floor(this.rng() * Math.max(1, rightMax - rightMin + 1)));

    const finalizeStructureRows = (gridRows: Tile[][]): Tile[][] => {
      for (let i = 0; i < gridRows.length; i++) {
        const row = gridRows[i];
        const rowIdx = startRowIndex + i;
        const depthMeters = Math.max(0, rowIdx - (SURFACE_GROUND_ROW - 1));
        this.applyLanePickupsToRow(
          row,
          depthMeters,
          stratum,
          goldRushActive,
          sc,
          sc + structWidth - 1
        );
        if (!isSafeEscapeTile(row[this.pathCol].type)) {
          row[this.pathCol] = createTile(wallEarth, this.rng);
        }
        if (!isSafeEscapeTile(row[neighborCol].type)) {
          row[neighborCol] = createTile(wallEarth, this.rng);
        }
      }
      return gridRows;
    };

    // 1. Buried Ancient Ruins Temple Silhouette (6x5): fluted ruin_stone pillars & lintels framed in softer clay
    if (tag === 'ruins_temple') {
      const grid = Array.from({ length: 5 }, (_, i) => makeFillRow(startRowIndex + i));
      for (let dr = 0; dr < 5; dr++) {
        for (let dc = 0; dc < 6; dc++) {
          grid[dr][sc + dc] = createTile('clay', this.rng);
        }
      }
      // Roof pediment (r0) and stepped plinth floor (r4)
      for (let dc = 1; dc <= 4; dc++) {
        grid[0][sc + dc] = withDecor('ruin_stone', 'ruins_lintel');
        grid[4][sc + dc] = withDecor('ruin_stone', 'ruins_lintel');
      }
      // Twin fluted stone columns framing contrasting soft-clay sanctum interior
      for (let dr = 1; dr <= 3; dr++) {
        grid[dr][sc + 1] = withDecor('ruin_stone', 'ruins_column');
        grid[dr][sc + 4] = withDecor('ruin_stone', 'ruins_column');
      }
      // Optional mural relief along upper interior beam + hidden treasure inside the soft clay core
      grid[1][sc + 2] = withDecor('ruin_stone', 'ruins_mural_l');
      grid[1][sc + 3] = withDecor('ruin_stone', 'ruins_mural_r');
      grid[2][sc + 2] = createTile(this.rng() < 0.28 ? 'moonshine' : 'loot', this.rng);
      grid[2][sc + 3] = createTile('dirt', this.rng);
      return finalizeStructureRows(grid);
    }

    // 1b. Buried Ancient Ruins Archive / Library Silhouette (6x5): stone bookshelves & rune lectern sealed in soft clay
    if (tag === 'ruins_library') {
      const grid = Array.from({ length: 5 }, (_, i) => makeFillRow(startRowIndex + i));
      for (let dr = 0; dr < 5; dr++) {
        for (let dc = 0; dc < 6; dc++) {
          grid[dr][sc + dc] = createTile('clay', this.rng);
        }
      }
      for (let dc = 1; dc <= 4; dc++) {
        grid[0][sc + dc] = withDecor('ruin_stone', 'ruins_lintel');
        grid[4][sc + dc] = withDecor('ruin_stone', 'ruins_lintel');
      }
      for (let dr = 1; dr <= 3; dr++) {
        grid[dr][sc + 1] = withDecor('ruin_stone', 'ruins_column');
        grid[dr][sc + 4] = withDecor('ruin_stone', 'ruins_column');
      }
      grid[1][sc + 2] = withDecor('ruin_stone', 'ruins_bookshelf');
      grid[1][sc + 3] = withDecor('ruin_stone', 'ruins_bookshelf');
      grid[2][sc + 2] = withDecor('clay', 'ruins_lectern');
      grid[2][sc + 3] = createTile(this.rng() < 0.3 ? 'moonshine' : 'loot', this.rng);
      grid[3][sc + 2] = createTile('loot', this.rng);
      grid[3][sc + 3] = createTile('dirt', this.rng);
      return finalizeStructureRows(grid);
    }

    // 2. Giant Fossilized Skeleton (5x3): embedded skull, spine, ribs & tail silhouettes facing left or right
    if (tag === 'fossil_skeleton') {
      const grid = Array.from({ length: 3 }, (_, i) => makeFillRow(startRowIndex + i));
      const softEarth: TileType =
        stratum === 'hollow_earth'
          ? 'dirt'
          : stratum === 'ancient_ruins' || stratum === 'bedrock' || stratum === 'crypts'
          ? 'clay'
          : wallEarth;
      for (let dr = 0; dr < 3; dr++) {
        for (let dc = 0; dc < 5; dc++) {
          grid[dr][sc + dc] = createTile(softEarth, this.rng);
        }
      }
      const facingRight = this.rng() < 0.5;
      const col = (dc: number) => sc + (facingRight ? 4 - dc : dc);
      // Unflipped skull points right, while unflipped tail tapers right: flip skull when facing left and body when facing right
      grid[0][col(0)] = withDecor(softEarth, 'fossil_skull', !facingRight);
      grid[0][col(1)] = withDecor(softEarth, 'fossil_spine', facingRight);
      grid[0][col(2)] = withDecor(softEarth, 'fossil_rib_top', facingRight);
      grid[0][col(3)] = withDecor(softEarth, 'fossil_rib_top', facingRight);
      grid[1][col(1)] = createTile(stratum === 'hollow_earth' ? 'mushroom' : 'loot', this.rng);
      grid[1][col(2)] = withDecor(softEarth, 'fossil_rib_bot', facingRight);
      grid[1][col(3)] = withDecor(softEarth, 'fossil_rib_bot', facingRight);
      grid[1][col(4)] = withDecor(softEarth, 'fossil_tail', facingRight);
      return finalizeStructureRows(grid);
    }

    // 3. Saddam Hussein hiding-spot pocket: plain 2-block-deep shaft into a horizontal chamber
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

    // 4. Obsidian Nether Portal Frame in Infernal Core (4x3 obsidian frame with unlit hollow middle)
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

    // 4b. MeatCanyon Internal Organ Sections (Heart, Acid Stomach, Coiled Intestines, Twin Lungs)
    if (tag === 'organ_heart') {
      const grid = Array.from({ length: 4 }, (_, i) => makeFillRow(startRowIndex + i));
      for (let dr = 0; dr < 4; dr++) {
        for (let dc = 0; dc < 5; dc++) {
          grid[dr][sc + dc] = createTile('flesh_mass', this.rng);
        }
      }
      grid[0][sc] = withDecor('flesh_mass', 'flesh_eye');
      grid[3][sc + 4] = withDecor('flesh_mass', 'flesh_eye');
      grid[1][sc + 1] = withDecor('flesh_mass', 'organ_heart_tl');
      grid[1][sc + 2] = withDecor('flesh_mass', 'organ_heart_tr');
      grid[2][sc + 1] = withDecor('flesh_mass', 'organ_heart_bl');
      grid[2][sc + 2] = withDecor('flesh_mass', 'organ_heart_br');
      grid[1][sc + 3] = createTile('empty', this.rng);
      grid[2][sc + 3] = createTile(this.rng() < 0.35 ? 'moonshine' : 'loot', this.rng);
      return finalizeStructureRows(grid);
    }

    if (tag === 'organ_stomach') {
      const grid = Array.from({ length: 4 }, (_, i) => makeFillRow(startRowIndex + i));
      for (let dr = 0; dr < 4; dr++) {
        for (let dc = 0; dc < 6; dc++) {
          grid[dr][sc + dc] = withDecor('flesh_mass', 'organ_stomach_wall');
        }
      }
      for (let dc = 1; dc <= 4; dc++) {
        grid[1][sc + dc] = createTile('empty', this.rng);
        grid[2][sc + dc] = createTile('empty', this.rng);
      }
      grid[0][sc + 2] = createTile('empty', this.rng);
      grid[2][sc + 1] = createTile('bile_acid', this.rng);
      grid[2][sc + 2] = createTile(this.rng() < 0.3 ? 'moonshine' : 'loot', this.rng);
      grid[2][sc + 3] = createTile('loot', this.rng);
      grid[2][sc + 4] = createTile('bile_acid', this.rng);
      grid[0][sc + 5] = withDecor('flesh_mass', 'flesh_eye');
      return finalizeStructureRows(grid);
    }

    if (tag === 'organ_intestine') {
      const grid = Array.from({ length: 3 }, (_, i) => makeFillRow(startRowIndex + i));
      for (let dr = 0; dr < 3; dr++) {
        for (let dc = 0; dc < 6; dc++) {
          grid[dr][sc + dc] = withDecor('flesh_mass', 'organ_gut');
        }
      }
      grid[0][sc + 2] = createTile('empty', this.rng);
      grid[1][sc + 1] = createTile('loot', this.rng);
      grid[1][sc + 3] = createTile('empty', this.rng);
      grid[1][sc + 5] = createTile(this.rng() < 0.45 ? 'mushroom' : 'loot', this.rng);
      grid[2][sc + 3] = createTile('bile_acid', this.rng);
      return finalizeStructureRows(grid);
    }

    if (tag === 'organ_lung') {
      const grid = Array.from({ length: 4 }, (_, i) => makeFillRow(startRowIndex + i));
      for (let dr = 0; dr < 4; dr++) {
        for (let dc = 0; dc < 5; dc++) {
          grid[dr][sc + dc] = createTile('flesh_mass', this.rng);
        }
      }
      grid[0][sc] = withDecor('flesh_mass', 'flesh_eye');
      grid[0][sc + 2] = createTile('empty', this.rng);
      grid[0][sc + 4] = withDecor('flesh_mass', 'flesh_eye');
      grid[1][sc + 1] = withDecor('flesh_mass', 'organ_lung', false);
      grid[2][sc + 1] = withDecor('flesh_mass', 'organ_lung', false);
      grid[1][sc + 2] = createTile('empty', this.rng);
      grid[2][sc + 2] = createTile(this.rng() < 0.38 ? 'mushroom' : 'loot', this.rng);
      grid[1][sc + 3] = withDecor('flesh_mass', 'organ_lung', true);
      grid[2][sc + 3] = withDecor('flesh_mass', 'organ_lung', true);
      return finalizeStructureRows(grid);
    }

    // 5. Compact 3-row x 4-col embedded biome chambers / structures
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

  private buildOpenCavern(
    stratum: StratumId,
    startRowIndex: number,
    goldRushActive = false
  ): Tile[][] {
    const floorEarth = this.baseFillForStratum(stratum);
    const makeFillRow = (rowIdx: number): Tile[] =>
      Array.from({ length: GRID_COLS }, (_, col) => {
        if (col === 0 || col === GRID_COLS - 1) return createTile('crypt_brick', this.rng);
        return this.pickTileForStratum(stratum, rowIdx, col);
      });

    const withDecor = (type: TileType, decor: TileDecorKind): Tile => {
      const t = createTile(type, this.rng);
      t.decor = decor;
      return t;
    };

    const ribcageChance =
      stratum === 'infernal_core' || stratum === 'flesh_abyss'
        ? 1
        : stratum === 'ancient_ruins'
        ? 0.14
        : stratum === 'hollow_earth'
        ? 0.28
        : 0.5;
    if (this.rng() < ribcageChance) {
      return this.buildRibcageCavern(stratum, startRowIndex, goldRushActive);
    }

    if (stratum === 'ancient_ruins') {
      return this.buildAncientRuinsCavern(startRowIndex, goldRushActive);
    }

    if (stratum === 'hollow_earth') {
      // Grand 6-row x 13..15-col Hollow Earth cavern with subterranean trees, giant mushrooms, & shroom clusters
      const width = 13 + Math.floor(this.rng() * 3); // 13..15 cols
      const maxStart = GRID_COLS - 1 - width;
      const desiredStart = Math.max(1, Math.min(maxStart, this.pathCol - Math.floor(width / 2)));
      const leftCol = Math.max(1, Math.min(maxStart, desiredStart + Math.floor(this.rng() * 3) - 1));
      const rightCol = leftCol + width - 1;

      const grid = Array.from({ length: 6 }, (_, i) => makeFillRow(startRowIndex + i));

      // Row 0: Arched subterranean roof (edges moss/root, wide central dome opening)
      for (let c = leftCol; c <= rightCol; c++) {
        if (c <= leftCol + 1 || c >= rightCol - 1) {
          grid[0][c] = createTile(this.rng() < 0.45 ? 'root' : 'moss_earth', this.rng);
        } else {
          grid[0][c] = createTile('empty', this.rng);
        }
      }

      // Rows 1..4: Wide open cavern interior
      for (let r = 1; r <= 4; r++) {
        for (let c = leftCol; c <= rightCol; c++) {
          grid[r][c] = createTile('empty', this.rng);
        }
      }

      // Optional hanging root stalactites at upper corners
      if (this.rng() < 0.7) grid[1][leftCol] = createTile('root', this.rng);
      if (this.rng() < 0.7) grid[1][rightCol] = createTile('root', this.rng);

      // Row 5: Solid mossy floor across cavern (safe diggable tiles only so canopies/pickups never drop unexpectedly)
      for (let c = leftCol; c <= rightCol; c++) {
        grid[5][c] = createTile(this.rng() < 0.3 ? 'dirt' : 'moss_earth', this.rng);
      }

      // Place subterranean trees & giant mushrooms spaced cleanly across [leftCol+1 .. rightCol-1]
      const floraSlots: number[] = [];
      for (let c = leftCol + 1; c <= rightCol - 1; c += 3) {
        const jitter = c + 1 <= rightCol - 1 && this.rng() < 0.45 ? 1 : 0;
        floraSlots.push(c + jitter);
      }
      // Guarantee at least 1 tree and 1 giant mushroom per Hollow Earth cavern
      const treeCols = new Set<number>();
      const giantShroomCols = new Set<number>();
      floraSlots.forEach((fc, idx) => {
        if (idx % 2 === 0) {
          treeCols.add(fc);
          grid[4][fc] = withDecor('empty', 'cavern_tree_trunk');
          grid[3][fc] = withDecor('empty', 'cavern_tree_canopy');
        } else {
          giantShroomCols.add(fc);
          grid[4][fc] = withDecor('empty', 'giant_shroom_stem');
          grid[3][fc] = withDecor('empty', 'giant_shroom_cap');
        }
      });

      // Raised mossy shelf + springy bounce_cap on one side of the cavern
      const shelfCol = this.rng() < 0.5 ? leftCol : rightCol - 1;
      if (
        !treeCols.has(shelfCol) &&
        !giantShroomCols.has(shelfCol) &&
        !treeCols.has(shelfCol + 1) &&
        !giantShroomCols.has(shelfCol + 1)
      ) {
        grid[3][shelfCol] = createTile('moss_earth', this.rng);
        grid[3][shelfCol + 1] = createTile('moss_earth', this.rng);
        grid[2][shelfCol] = createTile('bounce_cap', this.rng);
        grid[2][shelfCol + 1] = createTile(this.rng() < 0.5 ? 'loot' : 'mushroom', this.rng);
      }

      // Generous clusters of collectible mushrooms nestled around tree roots & giant mushroom stems
      let placedMushrooms = 0;
      const targetMushrooms = 4 + Math.floor(this.rng() * 4); // 4..7 collectible mushrooms!
      const clusterCols: number[] = [];
      for (const fc of [...giantShroomCols, ...treeCols]) {
        if (fc - 1 >= leftCol) clusterCols.push(fc - 1);
        if (fc + 1 <= rightCol) clusterCols.push(fc + 1);
      }
      for (const mc of clusterCols) {
        if (placedMushrooms >= targetMushrooms) break;
        if (grid[4][mc].type === 'empty' && !grid[4][mc].decor) {
          grid[4][mc] = createTile('mushroom', this.rng);
          placedMushrooms++;
        }
      }

      // Extra floor bounce cap + gold loot if room remains
      for (let c = leftCol; c <= rightCol; c++) {
        if (grid[4][c].type === 'empty' && !grid[4][c].decor && this.rng() < 0.16) {
          grid[4][c] = createTile('bounce_cap', this.rng);
          break;
        }
      }

      // Ensure guaranteed corridor continuity & run Gold Rush / lane pickups only on outer floor/ceiling
      const neighborCol = this.pathCol < GRID_COLS - 1 ? this.pathCol + 1 : this.pathCol - 1;
      const floorDepthMeters = Math.max(0, startRowIndex + 5 - (SURFACE_GROUND_ROW - 1));
      this.applyLanePickupsToRow(
        grid[5],
        floorDepthMeters,
        stratum,
        goldRushActive,
        leftCol,
        rightCol
      );
      if (!isSafeEscapeTile(grid[0][this.pathCol].type)) {
        grid[0][this.pathCol] = createTile(floorEarth, this.rng);
      }
      if (!isSafeEscapeTile(grid[0][neighborCol].type)) {
        grid[0][neighborCol] = createTile(floorEarth, this.rng);
      }
      if (!isSafeEscapeTile(grid[5][this.pathCol].type)) {
        grid[5][this.pathCol] = createTile(floorEarth, this.rng);
      }
      if (!isSafeEscapeTile(grid[5][neighborCol].type)) {
        grid[5][neighborCol] = createTile(floorEarth, this.rng);
      }

      return grid;
    }

    // Mid-depth open cavern chamber (4 rows tall x 9..11 cols wide) for Ancient Ruins / Bedrock / Crypts
    const width = 9 + Math.floor(this.rng() * 3);
    const maxStart = GRID_COLS - 1 - width;
    const leftCol = Math.max(
      1,
      Math.min(maxStart, this.pathCol - Math.floor(width / 2) + Math.floor(this.rng() * 3) - 1)
    );
    const rightCol = leftCol + width - 1;
    const grid = Array.from({ length: 4 }, (_, i) => makeFillRow(startRowIndex + i));

    for (let c = leftCol; c <= rightCol; c++) {
      grid[0][c] =
        c === leftCol || c === rightCol
          ? createTile(floorEarth, this.rng)
          : createTile('empty', this.rng);
      grid[1][c] = createTile('empty', this.rng);
      grid[2][c] = createTile('empty', this.rng);
      grid[3][c] = createTile(floorEarth, this.rng);
    }

    // Subtle cavern props / loot inside open chamber
    const midC = Math.floor((leftCol + rightCol) / 2);
    grid[2][leftCol + 1] = createTile('coffin', this.rng);
    grid[2][midC] = createTile('loot', this.rng);
    if (this.rng() < 0.5) {
      grid[2][rightCol - 1] = createTile('mushroom', this.rng);
    }

    const neighborCol = this.pathCol < GRID_COLS - 1 ? this.pathCol + 1 : this.pathCol - 1;
    const floorDepthMeters = Math.max(0, startRowIndex + 3 - (SURFACE_GROUND_ROW - 1));
    this.applyLanePickupsToRow(
      grid[3],
      floorDepthMeters,
      stratum,
      goldRushActive,
      leftCol,
      rightCol
    );
    for (const row of grid) {
      if (!isSafeEscapeTile(row[this.pathCol].type)) {
        row[this.pathCol] = createTile(floorEarth, this.rng);
      }
      if (!isSafeEscapeTile(row[neighborCol].type)) {
        row[neighborCol] = createTile(floorEarth, this.rng);
      }
    }
    return grid;
  }

  /**
   * Builds compact man-made temple & buried library caverns for `ancient_ruins` —
   * short connected stonework chambers with lintel roofs, columns, bookshelves,
   * lecterns, and warm bronze braziers (structured like alien_station, kept compact).
   */
  private buildAncientRuinsCavern(
    startRowIndex: number,
    goldRushActive = false
  ): Tile[][] {
    const neighborCol = this.pathCol < GRID_COLS - 1 ? this.pathCol + 1 : this.pathCol - 1;
    const isCorridorCol = (c: number) => c === this.pathCol || c === neighborCol;

    const makeFillRow = (rowIdx: number): Tile[] =>
      Array.from({ length: GRID_COLS }, (_, col) => {
        if (col === 0 || col === GRID_COLS - 1) return createTile('crypt_brick', this.rng);
        return this.pickTileForStratum('ancient_ruins', rowIdx, col);
      });

    const withDecor = (type: TileType, decor: TileDecorKind): Tile => {
      const t = createTile(type, this.rng);
      t.decor = decor;
      return t;
    };

    const width = 11 + Math.floor(this.rng() * 3); // 11..13 cols wide
    const maxStart = GRID_COLS - 1 - width;
    const desiredStart = Math.max(1, Math.min(maxStart, this.pathCol - Math.floor(width / 2)));
    const leftCol = Math.max(1, Math.min(maxStart, desiredStart + Math.floor(this.rng() * 3) - 1));
    const rightCol = leftCol + width - 1;
    const midCol = Math.floor((leftCol + rightCol) / 2);

    const isLibrary = this.lastStructureTag === 'temple_hall' || this.rng() < 0.52;
    this.lastStructureTag = isLibrary ? 'library_vault' : 'temple_hall';
    const rowCount = isLibrary ? 5 : 6;
    const grid = Array.from({ length: rowCount }, (_, i) => makeFillRow(startRowIndex + i));

    // Carved stone lintel ceiling & solid foundation floor
    const lastR = rowCount - 1;
    for (let c = leftCol; c <= rightCol; c++) {
      grid[0][c] = isCorridorCol(c)
        ? createTile('clay', this.rng)
        : withDecor('ruin_stone', c === leftCol || c === rightCol ? 'ruins_column' : 'ruins_lintel');
      grid[lastR][c] = isCorridorCol(c)
        ? createTile('clay', this.rng)
        : withDecor('ruin_stone', 'ruins_lintel');
    }

    if (isLibrary) {
      // Buried Archive Hall: outer columns, stone reading shelves, lecterns & braziers
      for (let r = 1; r <= 3; r++) {
        for (let c = leftCol; c <= rightCol; c++) {
          grid[r][c] =
            c === leftCol || c === rightCol
              ? withDecor('ruin_stone', 'ruins_column')
              : createTile('empty', this.rng);
        }
      }
      // Raised sandstone book-alcove ledges on left & right wings (row 2 step -> row 1 shelves)
      for (const shelfCol of [leftCol + 1, leftCol + 2, rightCol - 2, rightCol - 1]) {
        if (!isCorridorCol(shelfCol)) {
          grid[2][shelfCol] = withDecor('ruin_stone', 'ruins_lintel');
          grid[1][shelfCol] = withDecor('empty', 'ruins_bookshelf');
        }
      }
      // Ground-floor archive furnishings & treasures
      grid[3][leftCol + 1] = withDecor('empty', 'ruins_brazier');
      grid[3][leftCol + 2] = withDecor('empty', 'ruins_bookshelf');
      grid[3][midCol] = withDecor('empty', 'ruins_lectern');
      grid[3][rightCol - 2] = createTile(this.rng() < 0.45 ? 'moonshine' : 'loot', this.rng);
      grid[3][rightCol - 1] = withDecor('empty', 'ruins_brazier');
      if (!isCorridorCol(midCol - 1) && grid[3][midCol - 1].type === 'empty' && !grid[3][midCol - 1].decor) {
        grid[3][midCol - 1] = createTile('loot', this.rng);
      }
    } else {
      // Compact 2-level Sanctum Chambers: upper gallery, carved mid-deck shaft, lower hall
      for (const r of [1, 2, 4]) {
        for (let c = leftCol; c <= rightCol; c++) {
          grid[r][c] =
            c === leftCol || c === rightCol
              ? withDecor('ruin_stone', 'ruins_column')
              : createTile('empty', this.rng);
        }
      }
      // Mid-deck divider with wide 2-tile central stairwell opening
      for (let c = leftCol; c <= rightCol; c++) {
        if (c === leftCol || c === rightCol) {
          grid[3][c] = withDecor('ruin_stone', 'ruins_column');
        } else if (Math.abs(c - midCol) <= 1 || isCorridorCol(c)) {
          grid[3][c] = createTile('empty', this.rng);
        } else {
          grid[3][c] = withDecor('ruin_stone', 'ruins_lintel');
        }
      }
      // Upper partition pillar with doorway gap + murals
      if (!isCorridorCol(midCol)) {
        grid[1][midCol] = withDecor('ruin_stone', 'ruins_column');
      }
      grid[2][leftCol + 1] = withDecor('empty', 'ruins_brazier');
      grid[2][leftCol + 2] = withDecor('empty', 'ruins_lectern');
      grid[2][rightCol - 1] = withDecor('empty', 'ruins_brazier');
      grid[2][rightCol - 2] = createTile('loot', this.rng);

      // Lower sanctum floor props
      grid[4][leftCol + 1] = createTile('coffin', this.rng);
      grid[4][leftCol + 2] = withDecor('empty', 'ruins_bookshelf');
      grid[4][midCol] = createTile(this.rng() < 0.35 ? 'lantern_flare' : 'loot', this.rng);
      grid[4][rightCol - 2] = withDecor('empty', 'ruins_brazier');
      grid[4][rightCol - 1] = createTile(this.rng() < 0.45 ? 'mushroom' : 'loot', this.rng);
    }

    const floorDepthMeters = Math.max(0, startRowIndex + lastR - (SURFACE_GROUND_ROW - 1));
    this.applyLanePickupsToRow(
      grid[lastR],
      floorDepthMeters,
      'ancient_ruins',
      goldRushActive,
      leftCol,
      rightCol
    );
    for (const row of grid) {
      if (!isSafeEscapeTile(row[this.pathCol].type)) {
        row[this.pathCol] = createTile('clay', this.rng);
      }
      if (!isSafeEscapeTile(row[neighborCol].type)) {
        row[neighborCol] = createTile('clay', this.rng);
      }
    }
    return grid;
  }

  /**
   * Builds a 6-row colossal hollow ribcage cavern — the open chamber itself IS the inside
   * of an ancient kaiju/dinosaur's vaulted ribcage, complete with skull entrance, arched
   * spine ceiling, towering curved rib struts, curled tail wall, and nested chest loot.
   */
  private buildRibcageCavern(
    stratum: StratumId,
    startRowIndex: number,
    goldRushActive = false
  ): Tile[][] {
    const floorEarth = this.baseFillForStratum(stratum);
    const isFlesh = stratum === 'flesh_abyss';
    const contrastEarth: TileType = isFlesh
      ? 'flesh_mass'
      : stratum === 'hollow_earth' || stratum === 'clay_mains'
      ? 'dirt'
      : 'clay';
    const makeFillRow = (rowIdx: number): Tile[] =>
      Array.from({ length: GRID_COLS }, (_, col) => {
        if (col === 0 || col === GRID_COLS - 1) return createTile('crypt_brick', this.rng);
        return this.pickTileForStratum(stratum, rowIdx, col);
      });

    const facingLeft = this.rng() < 0.5;
    const width = isFlesh
      ? 12 + Math.floor(this.rng() * 4)
      : 11 + Math.floor(this.rng() * 3); // wider ribcages in flesh_abyss (12..15 cols)
    const maxStart = GRID_COLS - 1 - width;
    const desiredStart = Math.max(1, Math.min(maxStart, this.pathCol - Math.floor(width / 2)));
    const leftCol = Math.max(1, Math.min(maxStart, desiredStart + Math.floor(this.rng() * 3) - 1));
    const rightCol = leftCol + width - 1;
    const colAt = (dc: number) => (facingLeft ? rightCol - dc : leftCol + dc);
    const withBone = (type: TileType, decor: TileDecorKind): Tile => {
      const t = createTile(type, this.rng);
      t.decor = decor;
      if (facingLeft) t.decorFlip = true;
      return t;
    };

    const grid = Array.from({ length: 6 }, (_, i) => makeFillRow(startRowIndex + i));

    // Row 0: Arched kaiju dorsal spine ceiling + skull overhanging front corner + pelvis/tail bend at rear
    grid[0][colAt(0)] = withBone(contrastEarth, 'kaiju_skull_snout');
    grid[0][colAt(1)] = withBone(contrastEarth, 'kaiju_skull_back');
    for (let dc = 2; dc <= width - 3; dc++) {
      grid[0][colAt(dc)] = withBone(contrastEarth, 'kaiju_dorsal');
    }
    grid[0][colAt(width - 2)] = withBone(contrastEarth, 'kaiju_pelvis');
    grid[0][colAt(width - 1)] = withBone(contrastEarth, 'kaiju_tail_bend');

    // Rows 1..4: Hollow cavern carved open inside the giant ribcage, framed by arching vault ribs
    for (let r = 1; r <= 4; r++) {
      for (let c = leftCol; c <= rightCol; c++) {
        grid[r][c] = createTile('empty', this.rng);
      }
    }

    // Connected 2x2 skull jaw overhang on entrance wall + continuous tapering tail on opposite wall
    grid[1][colAt(0)] = withBone(contrastEarth, 'kaiju_jaw_lower');
    grid[1][colAt(1)] = withBone(contrastEarth, 'kaiju_neck_jaw');
    grid[1][colAt(width - 1)] = withBone(contrastEarth, 'kaiju_tail');
    grid[2][colAt(width - 1)] = withBone(contrastEarth, 'kaiju_tail_tip');

    for (let dc = 2; dc <= width - 3; dc += 2) {
      const c = colAt(dc);
      grid[1][c] = withBone('empty', 'ribcage_vault_top');
      grid[2][c] = withBone('empty', 'ribcage_vault_mid');
      grid[3][c] = withBone('empty', 'ribcage_vault_mid');
      grid[4][c] = withBone('empty', 'ribcage_vault_base');
    }

    // Row 5: Solid sternum/bedrock cavern floor
    for (let c = leftCol; c <= rightCol; c++) {
      const floorTile = createTile(contrastEarth, this.rng);
      if (isFlesh && (c === leftCol + 1 || c === rightCol - 1) && this.rng() < 0.65) {
        floorTile.decor = 'flesh_eye';
      }
      grid[5][c] = floorTile;
    }

    // Scatter nested loot / moonshine / mushrooms / bile acid inside the ribcage cavity gaps
    let placedRewards = 0;
    for (let dc = 2; dc <= width - 3; dc += 2) {
      const floorSlot = colAt(dc + 1);
      if (floorSlot > leftCol && floorSlot < rightCol && grid[4][floorSlot].type === 'empty') {
        if (placedRewards === 0) {
          grid[4][floorSlot] = createTile(this.rng() < 0.4 ? 'moonshine' : 'loot', this.rng);
          placedRewards++;
        } else if (placedRewards === 1) {
          grid[4][floorSlot] = createTile(
            stratum === 'hollow_earth' ? 'mushroom' : isFlesh && this.rng() < 0.35 ? 'bile_acid' : 'loot',
            this.rng
          );
          placedRewards++;
        } else if (this.rng() < 0.45) {
          grid[4][floorSlot] = createTile(
            stratum === 'hollow_earth'
              ? 'mushroom'
              : isFlesh
              ? this.rng() < 0.35
                ? 'bile_acid'
                : this.rng() < 0.45
                ? 'mushroom'
                : 'loot'
              : this.rng() < 0.3
              ? 'bounce_cap'
              : 'loot',
            this.rng
          );
          placedRewards++;
        }
      }
    }

    const neighborCol = this.pathCol < GRID_COLS - 1 ? this.pathCol + 1 : this.pathCol - 1;
    const floorDepthMeters = Math.max(0, startRowIndex + 5 - (SURFACE_GROUND_ROW - 1));
    this.applyLanePickupsToRow(
      grid[5],
      floorDepthMeters,
      stratum,
      goldRushActive,
      leftCol,
      rightCol
    );
    if (!isSafeEscapeTile(grid[0][this.pathCol].type)) {
      grid[0][this.pathCol] = createTile(floorEarth, this.rng);
    }
    if (!isSafeEscapeTile(grid[0][neighborCol].type)) {
      grid[0][neighborCol] = createTile(floorEarth, this.rng);
    }
    if (!isSafeEscapeTile(grid[5][this.pathCol].type)) {
      grid[5][this.pathCol] = createTile(floorEarth, this.rng);
    }
    if (!isSafeEscapeTile(grid[5][neighborCol].type)) {
      grid[5][neighborCol] = createTile(floorEarth, this.rng);
    }

    return grid;
  }

  /**
   * Builds a clinical, structured sci-fi station sector for `alien_station`:
   * sleek metallic corridors and small connected rooms packed with pipes, conduits,
   * machinery, stasis pods, and Lizard-People personnel.
   */
  private buildAlienStationModule(
    startRowIndex: number,
    goldRushActive = false
  ): Tile[][] {
    const neighborCol = this.pathCol < GRID_COLS - 1 ? this.pathCol + 1 : this.pathCol - 1;
    const isCorridorCol = (c: number) => c === this.pathCol || c === neighborCol;

    const makeFillRow = (rowIdx: number): Tile[] =>
      Array.from({ length: GRID_COLS }, (_, col) => {
        if (col === 0 || col === GRID_COLS - 1) return createTile('crypt_brick', this.rng);
        return this.pickTileForStratum('alien_station', rowIdx, col);
      });

    const withDecor = (type: TileType, decor: TileDecorKind, decorFlip = false): Tile => {
      const t = createTile(type, this.rng);
      t.decor = decor;
      if (decorFlip) t.decorFlip = true;
      return t;
    };

    const alloyWall = (idx: number): Tile => {
      const decor: TileDecorKind = idx % 3 === 0 ? 'station_vent' : 'station_conduit';
      return withDecor('station_alloy', decor);
    };

    const layouts = ['medbay_pods', 'machinery_hub', 'command_deck'] as const;
    const candidates = layouts.filter((l) => l !== this.lastStructureTag);
    const chosen = candidates[Math.floor(this.rng() * candidates.length)] ?? 'medbay_pods';
    this.lastStructureTag = chosen;

    const width = 14 + Math.floor(this.rng() * 3); // 14..16 cols
    const maxStart = GRID_COLS - 1 - width;
    const desiredStart = Math.max(1, Math.min(maxStart, this.pathCol - Math.floor(width / 2)));
    const leftCol = Math.max(1, Math.min(maxStart, desiredStart + Math.floor(this.rng() * 3) - 1));
    const rightCol = leftCol + width - 1;
    const midCol = Math.floor((leftCol + rightCol) / 2);

    const rowCount = chosen === 'medbay_pods' ? 7 : 6;
    const grid = Array.from({ length: rowCount }, (_, i) => makeFillRow(startRowIndex + i));

    // Top ceiling deck: sleek alloy paneling & overhead pipe conduits (keeping corridor & prevRow safe)
    for (let c = leftCol; c <= rightCol; c++) {
      const prevUnbreakable = Boolean(this.prevRow && !isPassableOrBreakable(this.prevRow[c].type));
      if (isCorridorCol(c)) {
        grid[0][c] = createTile('station_alloy', this.rng);
      } else if (
        !prevUnbreakable &&
        (c === leftCol + 2 || c === leftCol + 3 || c === rightCol - 2 || c === rightCol - 3)
      ) {
        grid[0][c] = createTile('pipe', this.rng);
      } else {
        grid[0][c] = alloyWall(c);
      }
    }

    // Bottom floor deck: solid clinical station plating
    const lastR = rowCount - 1;
    for (let c = leftCol; c <= rightCol; c++) {
      grid[lastR][c] = isCorridorCol(c)
        ? createTile('station_alloy', this.rng)
        : alloyWall(c + 1);
    }

    if (chosen === 'medbay_pods') {
      // Upper connected bio-lab wing (rows 1..2), mid-deck divider (row 3), lower observation hall (rows 4..5)
      for (const r of [1, 2, 4, 5]) {
        for (let c = leftCol; c <= rightCol; c++) {
          grid[r][c] =
            c === leftCol || c === rightCol
              ? alloyWall(c + r)
              : createTile('empty', this.rng);
        }
      }
      // Mid-deck partition with central 2-col vertical drop shaft + side conduit pipes
      for (let c = leftCol; c <= rightCol; c++) {
        if (Math.abs(c - midCol) <= 1 || isCorridorCol(c)) {
          grid[3][c] = createTile('empty', this.rng);
        } else if (c === leftCol + 2 || c === rightCol - 2) {
          grid[3][c] = createTile('pipe', this.rng);
        } else {
          grid[3][c] = alloyWall(c);
        }
      }
      // Partition wall between Left Cryo Room & Right Lab Room with open 1-tile doorway (row 2)
      const partCol = midCol;
      if (!isCorridorCol(partCol)) {
        grid[1][partCol] = alloyWall(partCol);
      }

      // Left room: 2-tile tall Lizard Bio-Stasis Pod + Lizard Scientist + Console
      grid[2][leftCol + 2] = withDecor('empty', 'station_pod_bot');
      grid[1][leftCol + 2] = withDecor('empty', 'station_pod_top');
      grid[2][leftCol + 3] = withDecor('empty', 'lizard_scientist');
      grid[2][leftCol + 4] = withDecor('empty', 'station_console');

      // Right room: Console + Lizard Security + Pod
      grid[2][rightCol - 2] = withDecor('empty', 'station_pod_bot');
      grid[1][rightCol - 2] = withDecor('empty', 'station_pod_top');
      grid[2][rightCol - 3] = withDecor('empty', 'lizard_security', true);
      grid[2][rightCol - 4] = createTile('loot', this.rng);

      // Lower connected corridor: server banks, lizard personnel, overhead pipe manifold
      grid[5][leftCol + 1] = withDecor('empty', 'station_server');
      grid[5][leftCol + 2] = withDecor('empty', 'lizard_scientist');
      grid[5][leftCol + 4] = createTile(this.rng() < 0.35 ? 'moonshine' : 'loot', this.rng);
      grid[5][rightCol - 1] = withDecor('empty', 'station_server');
      grid[5][rightCol - 2] = withDecor('empty', 'lizard_security', true);
      grid[5][rightCol - 4] = createTile(this.rng() < 0.3 ? 'lantern_flare' : 'loot', this.rng);

      // Overhead steam/coolant pipe stub on upper corner
      if (!isCorridorCol(leftCol + 1)) {
        const vent = createTile('steam_pipe', this.rng);
        vent.steamDir = 'right';
        grid[1][leftCol + 1] = vent;
      }
    } else if (chosen === 'machinery_hub') {
      // Twin stacked machinery/server bays flanking a central access corridor (rows 1..4)
      for (let r = 1; r <= 4; r++) {
        for (let c = leftCol; c <= rightCol; c++) {
          grid[r][c] =
            c === leftCol || c === rightCol
              ? alloyWall(c + r)
              : createTile('empty', this.rng);
        }
      }
      // Upper catwalk decks on left & right wings (row 2), leaving central 3-col elevator shaft open
      for (let c = leftCol + 1; c <= rightCol - 1; c++) {
        if (Math.abs(c - midCol) <= 1 || isCorridorCol(c)) continue;
        if (c === leftCol + 2 || c === rightCol - 2) {
          grid[2][c] = createTile('pipe', this.rng);
        } else {
          grid[2][c] = alloyWall(c + 2);
        }
      }
      // Vertical room divider walls at row 3 with open doorways (row 4) connecting bays
      if (!isCorridorCol(midCol - 2)) grid[3][midCol - 2] = alloyWall(3);
      if (!isCorridorCol(midCol + 2)) grid[3][midCol + 2] = alloyWall(4);

      // Upper machinery bays (row 1 sitting on row 2 catwalk)
      grid[1][leftCol + 3] = withDecor('empty', 'station_server');
      grid[1][leftCol + 4] = withDecor('empty', 'lizard_scientist');
      grid[1][rightCol - 3] = withDecor('empty', 'station_console', true);
      grid[1][rightCol - 4] = createTile('loot', this.rng);

      // Lower connected reactor bays (row 4 sitting on row 5 deck)
      grid[4][leftCol + 1] = withDecor('empty', 'station_server');
      grid[4][leftCol + 2] = withDecor('empty', 'station_console');
      grid[4][leftCol + 3] = withDecor('empty', 'lizard_security');
      grid[4][rightCol - 1] = withDecor('empty', 'station_pod_bot');
      grid[3][rightCol - 1] = withDecor('empty', 'station_pod_top');
      grid[4][rightCol - 2] = withDecor('empty', 'lizard_scientist', true);
      grid[4][midCol] = createTile(this.rng() < 0.35 ? 'bore_bomb' : 'loot', this.rng);
    } else {
      // command_deck: upper sleek patrol corridor (rows 1..2) -> mid-floor hatch (row 3) -> command & holo room (rows 4)
      for (let r = 1; r <= 4; r++) {
        for (let c = leftCol; c <= rightCol; c++) {
          grid[r][c] =
            c === leftCol || c === rightCol
              ? alloyWall(c + r)
              : createTile('empty', this.rng);
        }
      }
      // Mid-deck floor at row 2 separating upper corridor from command hall, with drop hatch
      for (let c = leftCol + 1; c <= rightCol - 1; c++) {
        if (Math.abs(c - midCol) <= 1 || isCorridorCol(c)) continue;
        grid[2][c] = c % 2 === 0 ? createTile('pipe', this.rng) : alloyWall(c);
      }
      // Upper corridor (row 1): patrolling lizard guard + server rack
      grid[1][leftCol + 2] = withDecor('empty', 'station_server');
      grid[1][leftCol + 3] = withDecor('empty', 'lizard_security');
      grid[1][rightCol - 2] = withDecor('empty', 'station_console', true);
      grid[1][rightCol - 3] = createTile('loot', this.rng);

      // Lower Command & Hologram Briefing Room (rows 3..4 sitting on row 5 deck)
      grid[4][leftCol + 1] = withDecor('empty', 'station_pod_bot');
      grid[3][leftCol + 1] = withDecor('empty', 'station_pod_top');
      grid[4][leftCol + 3] = withDecor('empty', 'lizard_scientist');
      grid[4][midCol] = withDecor('empty', 'station_holo');
      grid[4][rightCol - 3] = withDecor('empty', 'lizard_scientist', true);
      grid[4][rightCol - 2] = withDecor('empty', 'station_console', true);
      grid[4][rightCol - 1] = createTile(this.rng() < 0.35 ? 'moonshine' : 'loot', this.rng);
    }

    // Guarantee main 2-column path continuity across every row of the module
    const floorDepthMeters = Math.max(0, startRowIndex + lastR - (SURFACE_GROUND_ROW - 1));
    this.applyLanePickupsToRow(
      grid[lastR],
      floorDepthMeters,
      'alien_station',
      goldRushActive,
      leftCol,
      rightCol
    );
    for (const row of grid) {
      if (!isSafeEscapeTile(row[this.pathCol].type)) {
        row[this.pathCol] = createTile('station_alloy', this.rng);
      }
      if (!isSafeEscapeTile(row[neighborCol].type)) {
        row[neighborCol] = createTile('station_alloy', this.rng);
      }
    }

    return grid;
  }
}
