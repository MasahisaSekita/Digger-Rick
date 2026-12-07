import { soundFx } from '../audio';
import {
  ENLIGHTENED_DURATION,
  GOLD_RUSH_DURATION,
  GRID_COLS,
  MAX_FALL_SPEED,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
} from '../constants';
import { isEarthTileType, revertGoldRushBonusTiles } from '../generator';
import type { EarthTileType, PickupTileType, Tile } from '../types';
import {
  type EngineOps,
  type EngineState,
  addFloatingText,
  isEnlightenedActive,
  spawnParticles,
} from './state';

export function addGoldRushCharge(s: EngineState, ops: EngineOps, amount: number): void {
  if (s.goldRushTimer > 0 || amount <= 0) return;
  const prevCharge = s.goldRushCharge;
  s.goldRushCharge = Math.min(100, s.goldRushCharge + amount);
  if (s.goldRushCharge >= 100) {
    if (!isEnlightenedActive(s) || s.hangoverTimer > 0) {
      if (prevCharge < 100) {
        addFloatingText(s, 
          s.player.x + PLAYER_WIDTH / 2,
          s.player.y - 18,
          'GOLD RUSH FULL! GET ENLIGHTENED TO TRIGGER!',
          '#fcd34d'
        );
        ops.emitHud();
      }
      return;
    }
    activateGoldRush(s, ops);
  }
}

export function activateGoldRush(s: EngineState, ops: EngineOps): void {
  if (s.goldRushTimer > 0 || !isEnlightenedActive(s) || s.hangoverTimer > 0) return;
  s.goldRushTimer = GOLD_RUSH_DURATION;
  s.sharpEdgeTimer = Math.max(s.sharpEdgeTimer, GOLD_RUSH_DURATION);
  const refreshed = Math.max(s.moonshineTimer, s.nauseaTimer, ENLIGHTENED_DURATION);
  s.moonshineTimer = refreshed;
  s.nauseaTimer = refreshed;
  s.enlightenedActive = true;
  spawnParticles(s, 
    s.player.x + PLAYER_WIDTH / 2,
    s.player.y + PLAYER_HEIGHT / 2,
    '#e879f9',
    10
  );
  s.shakeAmount = Math.max(s.shakeAmount, 4.5);
  soundFx.playGoldRush();
  addFloatingText(s, 
    s.player.x + PLAYER_WIDTH / 2,
    s.player.y - 34,
    'GOLD RUSH! ENLIGHTENED REFRESHED!',
    '#facc15'
  );
  boostRowsForGoldRush(s);
  ops.emitHud();
}

export function boostRowsForGoldRush(s: EngineState): void {
  const startRow = Math.max(SURFACE_GROUND_ROW + 2, Math.floor(s.player.y / TILE_SIZE) + 2);
  const endRow = Math.min(s.rows.length - 1, startRow + 40);
  const playerCol = Math.max(
    1,
    Math.min(GRID_COLS - 2, Math.floor((s.player.x + PLAYER_WIDTH / 2) / TILE_SIZE))
  );
  const minBoostCol = Math.max(1, playerCol - 6);
  const maxBoostCol = Math.min(GRID_COLS - 2, playerCol + 6);

  for (let r = startRow; r <= endRow; r++) {
    const row = s.rows[r];
    if (!row) continue;

    // Skip checkpoint chambers (escape hatches or interior crypt_brick floors),
    // while allowing regular Crypts rows that only have crypt_brick on outer walls (col 0 / GRID_COLS - 1)
    let skipRow = false;
    for (let c = 0; c < GRID_COLS; c++) {
      const t = row[c].type;
      if (
        t === 'escape_hatch' ||
        t === 'vault_brick' ||
        t === 'vault_chest' ||
        (t === 'crypt_brick' && c > 0 && c < GRID_COLS - 1)
      ) {
        skipRow = true;
        break;
      }
    }
    if (skipRow) continue;

    const rel = r - startRow;
    const earthCols: number[] = [];
    const outerEarthCols: number[] = [];
    for (let c = 1; c < GRID_COLS - 1; c++) {
      const type = row[c].type;
      if (isEarthTileType(type)) {
        if (c >= minBoostCol && c <= maxBoostCol) {
          earthCols.push(c);
        } else {
          outerEarthCols.push(c);
        }
      }
    }

    const pickFrom = (pool: number[]): number | null => {
      if (pool.length === 0) return null;
      const idx = Math.floor(Math.random() * pool.length);
      return pool.splice(idx, 1)[0];
    };

    const windowHasType = (type: Tile['type']): boolean => {
      for (let c = minBoostCol; c <= maxBoostCol; c++) {
        if (row[c].type === type) return true;
      }
      return false;
    };

    const injectBonus = (col: number | null, type: PickupTileType): void => {
      if (col === null) return;
      const orig = row[col].type as EarthTileType;
      row[col] = {
        type,
        hp: 0,
        maxHp: 0,
        variant: Math.floor(Math.random() * 4),
        goldRushBonus: true,
        goldRushOriginalType: orig,
      };
    };

    // Make Bore Detonators abundant during Gold Rush for big chain detonations
    if (!windowHasType('bore_bomb')) {
      injectBonus(pickFrom(earthCols), 'bore_bomb');
    }

    if (rel % 2 === 0) {
      injectBonus(pickFrom(earthCols), 'bore_bomb');
    }

    // Populate outer cavern lanes too so blasting sideways keeps chaining cleanly
    injectBonus(pickFrom(outerEarthCols), 'bore_bomb');

    // Mix in Jackhammers and Flares every 3 rows inside Rick's window
    if (rel % 3 === 0 && !windowHasType('sharp_edge')) {
      injectBonus(pickFrom(earthCols), 'sharp_edge');
    }

    if (rel % 3 === 1 && !windowHasType('lantern_flare')) {
      injectBonus(pickFrom(earthCols), 'lantern_flare');
    }

    // Sprinkle extra 2x coin piles across Rick's window and outer lanes
    if (rel % 2 === 0) {
      injectBonus(pickFrom(earthCols), 'loot');
    }
    if (rel % 3 === 2) {
      injectBonus(pickFrom(outerEarthCols), 'loot');
    }
  }
}

export function clearGoldRushBonusTiles(s: EngineState, ops: EngineOps): void {
  const pLeft = s.player.x;
  const pRight = s.player.x + PLAYER_WIDTH;
  const pTop = s.player.y;
  const pBottom = s.player.y + PLAYER_HEIGHT;

  revertGoldRushBonusTiles(s.rows, Math.random, {
    zoneSegments: s.generator.getZoneSegments(),
    isOverlappingPlayer: (r, c) => {
      const tLeft = c * TILE_SIZE;
      const tRight = tLeft + TILE_SIZE;
      const tTop = r * TILE_SIZE;
      const tBottom = tTop + TILE_SIZE;
      return pRight > tLeft && pLeft < tRight && pBottom > tTop && pTop < tBottom;
    },
    onTileReverted: (r, c) => {
      const cy = r * TILE_SIZE + TILE_SIZE / 2;
      if (cy >= s.cameraY - TILE_SIZE && cy <= s.cameraY + s.viewHeight + TILE_SIZE) {
        spawnParticles(s, c * TILE_SIZE + TILE_SIZE / 2, cy, '#facc15', 4);
      }
    },
  });

  // Also dissolve any mid-air/settled Gold Rush bonus pickups
  for (let i = s.fallingPickups.length - 1; i >= 0; i--) {
    const p = s.fallingPickups[i];
    if (!p.goldRushBonus) continue;
    if (p.y >= s.cameraY - TILE_SIZE && p.y <= s.cameraY + s.viewHeight + TILE_SIZE) {
      spawnParticles(s, p.x, p.y, '#facc15', 4);
    }
    s.fallingPickups.splice(i, 1);
  }

  // Ensure suspicion starts clean at 0 and fall speed returns to normal cap when Gold Rush ends
  s.suspicion = 0;
  s.player.vy = Math.min(MAX_FALL_SPEED, s.player.vy);
  if (s.mobAlerted) {
    s.collapseY = Math.min(s.collapseY, s.player.y - TILE_SIZE * 2);
  }

  addFloatingText(s, 
    s.player.x + PLAYER_WIDTH / 2,
    s.player.y - 20,
    'GOLD RUSH OVER!',
    '#cbd5e1'
  );
  ops.emitHud();
}
