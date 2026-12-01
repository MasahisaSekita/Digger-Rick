import {
  CHECKPOINT_INTERVAL_ROWS,
  GRID_COLS,
  SUB_FULL_MASK,
  SUB_RES,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  getStratumForDepth,
} from './constants';
import type { Tile, TileType } from './types';

export type RngFn = () => number;

export function isSolidTile(type: TileType): boolean {
  return (
    type !== 'empty' &&
    type !== 'escape_hatch' &&
    type !== 'loot' &&
    type !== 'sharp_edge' &&
    type !== 'lantern_flare' &&
    type !== 'bore_bomb'
  );
}

export function isDestructibleTile(type: TileType): boolean {
  return (
    type === 'dirt' ||
    type === 'clay' ||
    type === 'rock' ||
    type === 'root' ||
    type === 'coffin' ||
    type === 'gravel' ||
    type === 'dynamite'
  );
}

export function isPassableOrBreakable(type: TileType): boolean {
  return !isSolidTile(type) || isDestructibleTile(type);
}

export function isSafeEscapeTile(type: TileType): boolean {
  return isPassableOrBreakable(type) && type !== 'dynamite';
}

export function isBrushCarvableTile(type: TileType): boolean {
  return type === 'dirt' || type === 'clay' || type === 'rock';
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
      return { type, hp: 0, maxHp: 0, variant };
    case 'dirt':
      return { type, hp: 1, maxHp: 1, variant, subMask: SUB_FULL_MASK };
    case 'gravel':
    case 'dynamite':
      return { type, hp: 1, maxHp: 1, variant };
    case 'clay':
      return { type, hp: 2, maxHp: 2, variant, subMask: SUB_FULL_MASK };
    case 'root':
    case 'coffin':
      return { type, hp: 2, maxHp: 2, variant };
    case 'rock':
      return { type, hp: 3, maxHp: 3, variant, subMask: SUB_FULL_MASK };
    case 'steam_pipe':
      return {
        type,
        hp: Number.POSITIVE_INFINITY,
        maxHp: Number.POSITIVE_INFINITY,
        variant,
        steamPhase: rng() * 3.4,
        steamActive: false,
      };
    case 'pipe':
    case 'boulder':
    case 'crypt_brick':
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
        const stratum = getStratumForDepth(depthMeters);
        const fallback: 'dirt' | 'clay' | 'rock' =
          stratum === 'topsoil' ? 'dirt' : stratum === 'bedrock' ? 'rock' : 'clay';
        row[c] = createTile(tile.goldRushOriginalType ?? fallback, rng);
      }

      options?.onTileReverted?.(r, c);
      revertedCount++;
    }
  }

  return revertedCount;
}

export class WorldGenerator {
  private rng: RngFn;
  private pathCol = Math.floor(GRID_COLS / 2);
  private rowsSinceLastSharp = 6;
  private rowsSinceLastFlare = 4;
  private rowsSinceLastBore = 5;
  private rowsSinceRushSharp = 1;
  private rowsSinceRushFlare = 1;
  private rowsSinceRushBore = 1;
  private prevRow: Tile[] | null = null;

  constructor(rng: RngFn = Math.random) {
    this.rng = rng;
  }

  /**
   * Generates a deterministic chunk of rows starting at `startRow` up to `endRow` (exclusive).
   */
  generateRows(startRow: number, endRow: number, goldRushActive = false): Tile[][] {
    const rows: Tile[][] = [];
    let r = startRow;

    while (r < endRow) {
      const depthRow = r - (SURFACE_GROUND_ROW - 1);
      // Checkpoint chamber every CHECKPOINT_INTERVAL_ROWS (150m, 300m, ...)
      if (depthRow >= CHECKPOINT_INTERVAL_ROWS && depthRow % CHECKPOINT_INTERVAL_ROWS === 0) {
        const chamber = this.buildCheckpointChamber(depthRow);
        for (let i = 0; i < chamber.length && r < endRow; i++) {
          rows.push(this.finalizeRow(chamber[i], r));
          r++;
        }
        continue;
      }

      // Occasional forgotten crypt open tunnel in deep zones (150m+)
      if (
        depthRow > 165 &&
        depthRow % 29 === 0 &&
        depthRow % CHECKPOINT_INTERVAL_ROWS < CHECKPOINT_INTERVAL_ROWS - 6
      ) {
        const crypt = this.buildCryptRoom();
        for (let i = 0; i < crypt.length && r < endRow; i++) {
          rows.push(this.finalizeRow(crypt[i], r));
          r++;
        }
        continue;
      }

      rows.push(this.finalizeRow(this.generateSingleRow(r, goldRushActive), r));
      r++;
    }

    return rows;
  }

  private finalizeRow(row: Tile[], rowIndex: number): Tile[] {
    if (this.prevRow && rowIndex > SURFACE_GROUND_ROW) {
      const depthMeters = Math.max(0, rowIndex - (SURFACE_GROUND_ROW - 1));
      const stratum = getStratumForDepth(depthMeters);
      this.enforceNoPocketTraps(this.prevRow, row, stratum);
    }
    this.prevRow = row;
    return row;
  }

  private wouldSealPrevRow(candidateRow: Tile[]): boolean {
    const prev = this.prevRow;
    if (!prev) return false;

    let col = 0;
    while (col < GRID_COLS) {
      if (!isPassableOrBreakable(prev[col].type)) {
        col++;
        continue;
      }
      const start = col;
      while (col < GRID_COLS && isPassableOrBreakable(prev[col].type)) {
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
  }

  private enforceNoPocketTraps(
    prevRow: Tile[],
    row: Tile[],
    stratum: ReturnType<typeof getStratumForDepth>
  ): void {
    let col = 0;
    while (col < GRID_COLS) {
      if (!isPassableOrBreakable(prevRow[col].type)) {
        col++;
        continue;
      }
      const start = col;
      while (col < GRID_COLS && isPassableOrBreakable(prevRow[col].type)) {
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
    const stratum = getStratumForDepth(depthMeters);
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

    // Never stack boulders directly underneath another indestructible tile (prevents unjumpable 2-high pillars)
    if (this.prevRow) {
      for (let col = 0; col < GRID_COLS; col++) {
        if (row[col].type === 'boulder' && !isPassableOrBreakable(this.prevRow[col].type)) {
          row[col] = createTile(this.baseFillForStratum(stratum), this.rng);
        }
      }
    }

    // Inject occasional horizontal utility pipe in clay_mains / bedrock (only on a side that won't trap prevRow)
    const isPipeRow = (stratum === 'clay_mains' || stratum === 'bedrock') && rowIndex % 11 === 0;
    if (isPipeRow) {
      const firstFromLeft = this.rng() < 0.5;
      const pipeLen = 2 + Math.floor(this.rng() * 2);
      const trySides = [firstFromLeft, !firstFromLeft];

      for (const fromLeft of trySides) {
        const candidate = row.slice();
        for (let i = 0; i < pipeLen; i++) {
          const c = fromLeft ? i : GRID_COLS - 1 - i;
          const isTip = i === pipeLen - 1;
          candidate[c] = createTile(isTip && this.rng() < 0.72 ? 'steam_pipe' : 'pipe', this.rng);
        }
        if (!this.wouldSealPrevRow(candidate)) {
          for (let c = 0; c < GRID_COLS; c++) {
            row[c] = candidate[c];
          }
          break;
        }
      }
    }

    // Guarantee a 2-column navigable corridor so no row can soft-lock the player
    const neighborCol = this.pathCol < GRID_COLS - 1 ? this.pathCol + 1 : this.pathCol - 1;
    if (!isPassableOrBreakable(row[this.pathCol].type)) {
      row[this.pathCol] = createTile(this.baseFillForStratum(stratum), this.rng);
    }
    if (!isPassableOrBreakable(row[neighborCol].type)) {
      row[neighborCol] = createTile(this.baseFillForStratum(stratum), this.rng);
    }

    // Regular, anti-clump pacing for permanent Jackhammer, Lantern Flare & Bore Charge pickups
    if (depthMeters >= 10 && !isPipeRow) {
      this.rowsSinceLastSharp++;
      this.rowsSinceLastFlare++;
      if (depthMeters >= 14) {
        this.rowsSinceLastBore++;
      }

      const sharpMin = 15;
      const sharpMax = 24;
      const flareMin = 17;
      const flareMax = 26;
      const boreMin = 18;
      const boreMax = 28;

      let spawnedNormalPickupThisRow = false;
      let sharpCol = -1;
      let flareCol = -1;
      let boreCol = -1;

      const pickPlayfieldCol = (): number => {
        if (this.rng() < 0.55) {
          const offset = Math.floor(this.rng() * 9) - 4; // near pathCol
          return Math.max(1, Math.min(GRID_COLS - 2, this.pathCol + offset));
        }
        return 1 + Math.floor(this.rng() * (GRID_COLS - 2));
      };

      if (this.rowsSinceLastSharp >= sharpMin) {
        const chance =
          this.rowsSinceLastSharp >= sharpMax
            ? 1
            : (this.rowsSinceLastSharp - (sharpMin - 1)) * 0.14;
        if (this.rng() < chance) {
          const col = pickPlayfieldCol();
          row[col] = createTile('sharp_edge', this.rng);
          this.rowsSinceLastSharp = 0;
          sharpCol = col;
          spawnedNormalPickupThisRow = true;
        }
      }

      if (!spawnedNormalPickupThisRow && this.rowsSinceLastFlare >= flareMin) {
        const chance =
          this.rowsSinceLastFlare >= flareMax
            ? 1
            : (this.rowsSinceLastFlare - (flareMin - 1)) * 0.14;
        if (this.rng() < chance) {
          const col = pickPlayfieldCol();
          row[col] = createTile('lantern_flare', this.rng);
          this.rowsSinceLastFlare = 0;
          flareCol = col;
          spawnedNormalPickupThisRow = true;
        }
      }

      if (!spawnedNormalPickupThisRow && depthMeters >= 14 && this.rowsSinceLastBore >= boreMin) {
        const chance =
          this.rowsSinceLastBore >= boreMax
            ? 1
            : (this.rowsSinceLastBore - (boreMin - 1)) * 0.12;
        if (this.rng() < chance) {
          const col = pickPlayfieldCol();
          row[col] = createTile('bore_bomb', this.rng);
          this.rowsSinceLastBore = 0;
          boreCol = col;
          spawnedNormalPickupThisRow = true;
        }
      }

      // Temporary Gold Rush bonus spawns (spread across the wider cavern; vanish when Gold Rush ends)
      if (goldRushActive) {
        this.rowsSinceRushSharp++;
        this.rowsSinceRushFlare++;
        this.rowsSinceRushBore++;

        const toEarthType = (t: TileType): 'dirt' | 'clay' | 'rock' => {
          if (t === 'dirt' || t === 'clay' || t === 'rock') return t;
          const fill = this.baseFillForStratum(stratum);
          return fill === 'clay' || fill === 'rock' ? fill : 'dirt';
        };

        const pickDistinctCol = (avoid: number[]): number => {
          const col = 1 + Math.floor(this.rng() * (GRID_COLS - 2));
          if (!avoid.includes(col)) return col;
          for (let delta = 1; delta < GRID_COLS - 1; delta++) {
            const right = col + delta;
            if (right <= GRID_COLS - 2 && !avoid.includes(right)) return right;
            const left = col - delta;
            if (left >= 1 && !avoid.includes(left)) return left;
          }
          return col;
        };

        if (boreCol === -1 && this.rowsSinceRushBore >= 1) {
          const chance = this.rowsSinceRushBore >= 2 ? 1 : 0.88;
          if (this.rng() < chance) {
            const col = pickDistinctCol([sharpCol, flareCol]);
            const origType = toEarthType(row[col].type);
            row[col] = {
              ...createTile('bore_bomb', this.rng),
              goldRushBonus: true,
              goldRushOriginalType: origType,
            };
            this.rowsSinceRushBore = 0;
            boreCol = col;
          }
        }

        // Second Bore Charge across the wider 21-col cavern so whichever side Rick digs has juicy chains
        if (boreCol !== -1 && this.rng() < 0.72) {
          const col2 = pickDistinctCol([sharpCol, flareCol, boreCol]);
          if (col2 !== boreCol && col2 !== sharpCol && col2 !== flareCol) {
            const origType = toEarthType(row[col2].type);
            row[col2] = {
              ...createTile('bore_bomb', this.rng),
              goldRushBonus: true,
              goldRushOriginalType: origType,
            };
          }
        }

        if (sharpCol === -1 && this.rowsSinceRushSharp >= 2) {
          const chance =
            this.rowsSinceRushSharp >= 4 ? 1 : (this.rowsSinceRushSharp - 1) * 0.48;
          if (this.rng() < chance) {
            const col = pickDistinctCol([flareCol, boreCol]);
            const origType = toEarthType(row[col].type);
            row[col] = {
              ...createTile('sharp_edge', this.rng),
              goldRushBonus: true,
              goldRushOriginalType: origType,
            };
            this.rowsSinceRushSharp = 0;
            sharpCol = col;
          }
        }

        if (flareCol === -1 && this.rowsSinceRushFlare >= 2) {
          const chance =
            this.rowsSinceRushFlare >= 4 ? 1 : (this.rowsSinceRushFlare - 1) * 0.48;
          if (this.rng() < chance) {
            const col = pickDistinctCol([sharpCol, boreCol]);
            const origType = toEarthType(row[col].type);
            row[col] = {
              ...createTile('lantern_flare', this.rng),
              goldRushBonus: true,
              goldRushOriginalType: origType,
            };
            this.rowsSinceRushFlare = 0;
            flareCol = col;
          }
        }

        // Bonus gold coin piles during Gold Rush
        if (this.rng() < 0.55) {
          const col = 1 + Math.floor(this.rng() * (GRID_COLS - 2));
          if (
            col !== sharpCol &&
            col !== flareCol &&
            col !== boreCol &&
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
          }
        }
      } else {
        this.rowsSinceRushSharp = 1;
        this.rowsSinceRushFlare = 1;
        this.rowsSinceRushBore = 1;
      }
    }

    return row;
  }

  private baseFillForStratum(stratum: ReturnType<typeof getStratumForDepth>): TileType {
    switch (stratum) {
      case 'topsoil':
        return 'dirt';
      case 'clay_mains':
        return 'clay';
      case 'crypts':
        return this.rng() < 0.5 ? 'clay' : 'rock';
      case 'bedrock':
        return 'rock';
    }
  }

  private pickTileForStratum(
    stratum: ReturnType<typeof getStratumForDepth>,
    rowIndex: number,
    col: number
  ): Tile {
    const roll = this.rng();
    const depthMeters = Math.max(0, rowIndex - (SURFACE_GROUND_ROW - 1));

    if (stratum === 'topsoil') {
      if (roll < 0.06) return createTile('empty', this.rng);
      if (roll < 0.14) return createTile('root', this.rng);
      if (roll < 0.21) return createTile('coffin', this.rng);
      if (roll < 0.27 && rowIndex > 12) return createTile('boulder', this.rng);
      if (roll < 0.31 && rowIndex > 18) return createTile('gravel', this.rng);
      if (roll < 0.345) return createTile('loot', this.rng);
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
      if (roll < 0.4) return createTile('dynamite', this.rng);
      if (roll < 0.435) return createTile('loot', this.rng);
      if (depthMeters >= 142 && this.rng() < 0.32) return createTile('rock', this.rng);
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
      if (roll < 0.42) return createTile('dynamite', this.rng);
      if (roll < 0.465) return createTile('loot', this.rng);
      if (roll < 0.72) return createTile('clay', this.rng);
      return createTile('rock', this.rng);
    }

    // bedrock (endless mode 260m+)
    if (roll < 0.11) return createTile('empty', this.rng);
    if (roll < 0.19) return createTile('gravel', this.rng);
    if (roll < 0.27) return createTile('boulder', this.rng);
    if (roll < 0.34) return createTile('coffin', this.rng);
    if (roll < 0.4) return createTile('dynamite', this.rng);
    if (roll < 0.445) return createTile('loot', this.rng);
    if (roll < 0.62) return createTile('clay', this.rng);
    return createTile('rock', this.rng);
  }

  private buildCheckpointChamber(_depthRow: number): Tile[][] {
    const mid = Math.floor(GRID_COLS / 2);
    const leftHatchCol = Math.max(2, Math.floor(GRID_COLS * 0.22));
    const rightHatchCol = Math.min(GRID_COLS - 3, GRID_COLS - 1 - leftHatchCol);
    this.rowsSinceLastFlare = 0;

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

  private buildCryptRoom(): Tile[][] {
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
    const r2 = Array.from({ length: GRID_COLS }, (_, col) => {
      if (col === 0 || col === GRID_COLS - 1) return createTile('crypt_brick', this.rng);
      if (col === 2 || col === GRID_COLS - 3) return createTile('steam_pipe', this.rng);
      if (Math.abs(col - mid) <= 2) return createTile('gravel', this.rng);
      return createTile('clay', this.rng);
    });
    this.pathCol = mid;
    return [r0, r1, r2];
  }
}
