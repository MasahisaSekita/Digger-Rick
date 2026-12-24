import { GRID_COLS, SUB_FULL_MASK, TILE_SIZE } from '../constants';
import { hashTileDecor } from '../tileDecor';
import type { Tile } from '../types';
import { getNeighborMask } from './earthTerrain';
import { drawTile } from './tiles';

export const TERRAIN_CHUNK_ROWS = 2;
export const TERRAIN_CHUNK_COLS = 8;
export const TERRAIN_CHUNK_PAD = 6;
const MAX_TERRAIN_CHUNKS = 96;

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
  extra_life: 26,
  turbo_drill: 27,
  astral_flask: 28,
  flare_pack: 29,
  vault_brick: 30,
  vault_chest: 31,
  flesh_mass: 32,
  bile_acid: 33,
  station_alloy: 34,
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
const TERRAIN_CANVAS_POOL: Array<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }> = [];
let cachedTerrainRowsRef: Tile[][] | null = null;
let terrainChunkFrame = 0;

function releaseTerrainEntryToPool(entry: TerrainChunkEntry): void {
  if (TERRAIN_CANVAS_POOL.length < MAX_TERRAIN_CHUNKS) {
    TERRAIN_CANVAS_POOL.push({ canvas: entry.canvas, ctx: entry.ctx });
  }
}

export function isStaticTerrainTile(tile: Tile): boolean {
  switch (tile.type) {
    case 'empty':
      return (
        tile.decor !== 'station_pod_bot' &&
        tile.decor !== 'station_pod_top' &&
        tile.decor !== 'station_console' &&
        tile.decor !== 'station_server' &&
        tile.decor !== 'station_holo' &&
        tile.decor !== 'lizard_scientist' &&
        tile.decor !== 'lizard_security'
      );
    case 'dirt':
    case 'clay':
    case 'rock':
    case 'ruin_stone':
    case 'moss_earth':
    case 'hellstone':
    case 'station_alloy':
    case 'boulder':
    case 'root':
    case 'coffin':
    case 'crypt_brick':
    case 'pipe':
    case 'escape_hatch':
      return true;
    case 'flesh_mass':
      // Uncanny eyes and beating heart chambers animate live every frame
      return (
        tile.decor !== 'flesh_eye' &&
        tile.decor !== 'organ_heart_tl' &&
        tile.decor !== 'organ_heart_tr' &&
        tile.decor !== 'organ_heart_bl' &&
        tile.decor !== 'organ_heart_br'
      );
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

export function getOrBakeTerrainChunk(
  rows: Tile[][],
  chunkRow: number,
  chunkCol: number
): TerrainChunkEntry | null {
  if (typeof document === 'undefined') return null;
  if (cachedTerrainRowsRef !== rows) {
    for (const entry of TERRAIN_CHUNK_CACHE.values()) {
      releaseTerrainEntryToPool(entry);
    }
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
        const evicted = TERRAIN_CHUNK_CACHE.get(oldestKey);
        TERRAIN_CHUNK_CACHE.delete(oldestKey);
        if (evicted) {
          releaseTerrainEntryToPool(evicted);
        }
      }
    }
    const pooled = TERRAIN_CANVAS_POOL.pop();
    const canvas = pooled ? pooled.canvas : document.createElement('canvas');
    if (canvas.width !== neededWidth) canvas.width = neededWidth;
    if (canvas.height !== neededHeight) canvas.height = neededHeight;
    const cctx = pooled ? pooled.ctx : canvas.getContext('2d');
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

export function advanceTerrainChunkFrame(): void {
  terrainChunkFrame++;
}
