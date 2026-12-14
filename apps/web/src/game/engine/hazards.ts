import { soundFx } from '../audio';
import {
  BILE_GAS_CLOUD_DURATION,
  GRID_COLS,
  HANGOVER_DURATION,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  SHOCK_RADIUS_PX,
  SHOCK_STUN_DURATION,
  SHOCK_WINDUP_DURATION,
  SUB_FULL_MASK,
  SUB_RES,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
  TAR_BLIND_DURATION,
  TAR_FIRE_DURATION,
} from '../constants';
import {
  carveSubMaskCircle,
  getSteamJetReachPx,
  getSteamPipeActiveDirections,
  isBrushCarvableTile,
  isBuriedInStratum,
  isDestructibleTile,
  isSolidTile,
  isSubCellSolid,
} from '../generator';
import type { Critter, GamePhase, Tile } from '../types';
import {
  type EngineOps,
  type EngineState,
  MAX_BLAST_EFFECTS,
  MAX_CHAIN_DEPTH,
  MAX_CREATURE_GIBS,
  MAX_PARTICLES,
  MAX_PENDING_CHAIN_BLASTS,
  addFloatingText,
  arrowForDirection,
  colorForTile,
  isBoxOverlappingSubCells,
  isEnlightenedActive,
  isFullImmortal,
  isInvulnerable,
  isPickupTileType,
  isTileNearPlayerView,
  quantize4WayDirection,
  spawnParticles,
} from './state';
import { isPointNearDigworm, killDigworm } from './worms';

export function releaseUnsupportedPickupsInRegion(s: EngineState, minRow: number,
  maxRow: number,
  minCol: number,
  maxCol: number,
  withBlastPop: boolean): void {
  const rStart = Math.max(SURFACE_GROUND_ROW, minRow);
  const rEnd = Math.min(s.rows.length - 2, maxRow);
  const cStart = Math.max(0, minCol);
  const cEnd = Math.min(GRID_COLS - 1, maxCol);

  // Scan bottom-up so stacked pickups all cascade downward cleanly
  for (let r = rEnd; r >= rStart; r--) {
    const row = s.rows[r];
    const belowRow = s.rows[r + 1];
    if (!row || !belowRow) continue;

    for (let c = cStart; c <= cEnd; c++) {
      const tile = row[c];
      if (!tile || !isPickupTileType(tile.type)) continue;
      const hasFloorSupport = isBoxOverlappingSubCells(s.rows, 
        c * TILE_SIZE + 14,
        (r + 1) * TILE_SIZE,
        c * TILE_SIZE + TILE_SIZE - 14,
        (r + 1) * TILE_SIZE + 2
      );
      if (hasFloorSupport) continue;

      row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
      s.fallingPickups.push({
        type: tile.type,
        x: c * TILE_SIZE + TILE_SIZE / 2,
        y: r * TILE_SIZE + TILE_SIZE / 2,
        vx: withBlastPop ? (Math.random() - 0.5) * 75 : (Math.random() - 0.5) * 20,
        vy: withBlastPop ? -75 - Math.random() * 55 : 20,
        rot: 0,
        vrot: (Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 4),
        variant: tile.variant,
        goldRushBonus: tile.goldRushBonus,
        goldRushOriginalType: tile.goldRushOriginalType,
        checkpointRoom: tile.checkpointRoom,
      });
    }
  }
}

export function collapseFloatingCoffinsInRegion(s: EngineState, minRow: number,
  maxRow: number,
  minCol: number,
  maxCol: number): void {
  const rStart = Math.max(SURFACE_GROUND_ROW, minRow);
  const rEnd = Math.min(s.rows.length - 2, maxRow);
  const cStart = Math.max(1, minCol);
  const cEnd = Math.min(GRID_COLS - 2, maxCol);

  // Scan bottom-up so stacked or newly unbacked coffins settle/collapse in order
  for (let r = rEnd; r >= rStart; r--) {
    const row = s.rows[r];
    const belowRow = s.rows[r + 1];
    if (!row || !belowRow) continue;

    for (let c = cStart; c <= cEnd; c++) {
      const tile = row[c];
      if (!tile || tile.type !== 'coffin') continue;
      if (isBuriedInStratum(s.rows, r, c)) continue;

      const hasFloorSupport = isBoxOverlappingSubCells(s.rows, 
        c * TILE_SIZE + 10,
        (r + 1) * TILE_SIZE,
        c * TILE_SIZE + TILE_SIZE - 10,
        (r + 1) * TILE_SIZE + 2,
        true
      );
      if (hasFloorSupport) continue;

      const cx = c * TILE_SIZE + TILE_SIZE / 2;
      const cy = r * TILE_SIZE + TILE_SIZE / 2;
      row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };

      const belowTile = belowRow[c];
      const floorBelow = s.rows[r + 2]?.[c];
      const canDropOneRow =
        belowTile?.type === 'empty' &&
        floorBelow &&
        isSolidTile(floorBelow.type) &&
        isBoxOverlappingSubCells(s.rows, 
          c * TILE_SIZE + 10,
          (r + 2) * TILE_SIZE,
          c * TILE_SIZE + TILE_SIZE - 10,
          (r + 2) * TILE_SIZE + 2,
          true
        );

      if (canDropOneRow) {
        belowRow[c] = { ...tile };
        spawnParticles(s, cx, cy + TILE_SIZE * 0.5, '#73411f', 6);
        soundFx.playDig('wood');
      } else {
        s.coffinsSmashed++;
        s.score += 50;
        spawnParticles(s, cx, cy, '#73411f', 10);
        soundFx.playDig('wood');
        addFloatingText(s, cx, cy, 'COFFIN COLLAPSED! +50', '#ca8a04');
      }
    }
  }
}

export function triggerUnsupportedGravelInRegion(s: EngineState, minRow: number,
  maxRow: number,
  minCol: number,
  maxCol: number,
  fuseSeconds = 0.42): void {
  const rStart = Math.max(SURFACE_GROUND_ROW, minRow);
  const rEnd = Math.min(s.rows.length - 2, maxRow);
  const cStart = Math.max(0, minCol);
  const cEnd = Math.min(GRID_COLS - 1, maxCol);

  for (let r = rEnd; r >= rStart; r--) {
    const row = s.rows[r];
    if (!row) continue;

    for (let c = cStart; c <= cEnd; c++) {
      const tile = row[c];
      if (!tile || tile.type !== 'gravel' || tile.fuseTimer !== undefined) continue;

      const baseSr = (r + 1) * SUB_RES;
      const baseSc = c * SUB_RES;
      const hasSupportBelow =
        isSubCellSolid(s.rows, baseSr, baseSc + 1) ||
        isSubCellSolid(s.rows, baseSr, baseSc + 2);
      if (!hasSupportBelow) {
        tile.fuseTimer = fuseSeconds;
      }
    }
  }
}

export function checkTileOverlaps(s: EngineState, ops: EngineOps): void {
  const leftCol = Math.floor((s.player.x + 4) / TILE_SIZE);
  const rightCol = Math.floor((s.player.x + PLAYER_WIDTH - 4) / TILE_SIZE);
  const topRow = Math.floor((s.player.y + 4) / TILE_SIZE);
  const botRow = Math.floor((s.player.y + PLAYER_HEIGHT - 4) / TILE_SIZE);

  let touchingHatch = false;

  for (let r = topRow; r <= botRow; r++) {
    const row = s.rows[r];
    if (!row) continue;

    for (let c = leftCol; c <= rightCol; c++) {
      const tile = row[c];
      if (!tile) continue;

      if (!isSolidTile(tile.type)) {
        tile.playerDug = true;
      }

      if (
        tile.type === 'escape_hatch' &&
        !tile.triggered &&
        (tile.checkpointRoom === undefined || !s.sealedCheckpointRooms.has(tile.checkpointRoom))
      ) {
        touchingHatch = true;
        continue;
      }

      if (tile.type === 'bounce_cap') {
        const capTop = r * TILE_SIZE + 12;
        if (
          s.player.vy >= -60 &&
          s.player.y + PLAYER_HEIGHT >= capTop &&
          (tile.fuseTimer === undefined || tile.fuseTimer <= 0)
        ) {
          s.player.vy = -590;
          s.player.grounded = false;
          s.player.y = Math.min(s.player.y, r * TILE_SIZE - PLAYER_HEIGHT + 16);
          tile.fuseTimer = 0.26;
          soundFx.playBounce();
          spawnParticles(s, c * TILE_SIZE + TILE_SIZE / 2, r * TILE_SIZE + 22, '#60a5fa', 12);
          addFloatingText(s, 
            c * TILE_SIZE + TILE_SIZE / 2,
            r * TILE_SIZE + 4,
            'BOING!',
            '#93c5fd'
          );
        }
        continue;
      }

      if (isPickupTileType(tile.type)) {
        const type = tile.type;
        const checkpointRoom = tile.checkpointRoom;
        const isGolden = Boolean(tile.goldRushBonus) || s.goldRushTimer > 0;
        row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
        ops.collectPickup(
          type,
          c * TILE_SIZE + TILE_SIZE / 2,
          r * TILE_SIZE + TILE_SIZE / 2,
          r,
          c,
          isGolden,
          checkpointRoom
        );
      }
    }
  }

  s.nearEscapeHatch = touchingHatch;
  checkAdjacentTileHazards(s, ops);
}

export function checkAdjacentTileHazards(s: EngineState, ops: EngineOps): void {
  const pad = 4;
  const minC = Math.max(0, Math.floor((s.player.x - pad) / TILE_SIZE));
  const maxC = Math.min(GRID_COLS - 1, Math.floor((s.player.x + PLAYER_WIDTH + pad) / TILE_SIZE));
  const minR = Math.max(SURFACE_GROUND_ROW, Math.floor((s.player.y - pad) / TILE_SIZE));
  const maxR = Math.min(
    s.rows.length - 1,
    Math.floor((s.player.y + PLAYER_HEIGHT + pad) / TILE_SIZE)
  );

  for (let r = minR; r <= maxR; r++) {
    const row = s.rows[r];
    if (!row) continue;
    for (let c = minC; c <= maxC; c++) {
      const tile = row[c];
      if (!tile) continue;

      const tileCx = c * TILE_SIZE + TILE_SIZE / 2;
      const tileCy = r * TILE_SIZE + TILE_SIZE / 2;

      if (tile.type === 'tar_oil') {
        triggerTarBlindness(s, ops, tileCx, tileCy, false);
      } else if (tile.type === 'bile_acid') {
        triggerAcidHangover(s, ops, tileCx, tileCy, false);
      } else if (tile.type === 'shock_relic') {
        armShockRelic(s, tile, r, c);
      }

      if (tile.fireTimer !== undefined && tile.fireTimer > 0 && isSolidTile(tile.type)) {
        if (!isNearSolidSubCells(s, tile, r, c, pad)) {
          continue;
        }
        if (isInvulnerable(s)) {
          if (s.goldDeflectCooldown <= 0) {
            s.goldDeflectCooldown = 0.25;
            spawnParticles(s, 
              s.player.x + PLAYER_WIDTH / 2,
              s.player.y + PLAYER_HEIGHT / 2,
              s.goldRushTimer > 0 ? '#fde047' : '#34d399',
              6
            );
          }
        } else {
          ops.finishRun('tar_fire', tileCx, tileCy);
          return;
        }
      }
    }
  }
}

export function isNearSolidSubCells(s: EngineState, tile: Tile, r: number, c: number, pad: number): boolean {
  const mask = tile.subMask ?? SUB_FULL_MASK;
  if (mask === 0) return false;
  const pLeft = s.player.x - pad;
  const pRight = s.player.x + PLAYER_WIDTH + pad;
  const pTop = s.player.y - pad;
  const pBottom = s.player.y + PLAYER_HEIGHT + pad;
  const tx = c * TILE_SIZE;
  const ty = r * TILE_SIZE;
  if (mask === SUB_FULL_MASK) {
    return pRight > tx && pLeft < tx + TILE_SIZE && pBottom > ty && pTop < ty + TILE_SIZE;
  }
  for (let sr = 0; sr < SUB_RES; sr++) {
    for (let sc = 0; sc < SUB_RES; sc++) {
      if (((mask >> (sr * SUB_RES + sc)) & 1) === 0) continue;
      const sx0 = tx + sc * SUB_SIZE;
      const sy0 = ty + sr * SUB_SIZE;
      if (pRight > sx0 && pLeft < sx0 + SUB_SIZE && pBottom > sy0 && pTop < sy0 + SUB_SIZE) {
        return true;
      }
    }
  }
  return false;
}

export function triggerTarBlindness(s: EngineState, _ops: EngineOps, x: number, y: number, immediate: boolean): void {
  if (!immediate && s.tarSplashCooldown > 0) return;
  s.tarSplashCooldown = 0.85;
  s.tarBlindTimer = Math.max(s.tarBlindTimer, TAR_BLIND_DURATION);
  soundFx.playTarSplash();
  spawnParticles(s, x, y, '#09090b', 10);
  spawnParticles(s, x, y, '#7c2d12', 5);
  addFloatingText(s, x, y - 16, 'TAR SPLATTER!', '#fb923c');
}

export function triggerAcidHangover(
  s: EngineState,
  ops: EngineOps,
  x: number,
  y: number,
  immediate: boolean
): void {
  if (isEnlightenedActive(s) || s.goldRushTimer > 0) {
    if (!immediate && s.acidSplashCooldown > 0) return;
    s.acidSplashCooldown = 0.85;
    spawnParticles(s, x, y, '#a3e635', 6);
    spawnParticles(s, x, y, '#fde047', 6);
    if (immediate) {
      addFloatingText(s, x, y - 16, 'ACID IGNORED!', '#bef264');
    }
    return;
  }
  if (!immediate && s.acidSplashCooldown > 0) return;
  s.acidSplashCooldown = 0.85;
  s.hangoverTimer = Math.max(s.hangoverTimer, HANGOVER_DURATION);
  s.moonshineGrace = false;
  soundFx.playAcidSplash();
  spawnParticles(s, x, y, '#84cc16', 12);
  spawnParticles(s, x, y, '#bef264', 6);
  addFloatingText(s, x, y - 16, `MYSTERY ACID! HANGOVER (${HANGOVER_DURATION}s)`, '#a3e635');
  ops.emitHud();
}

export function armShockRelic(s: EngineState, tile: Tile, r: number, c: number): void {
  if (tile.triggered || tile.fuseTimer !== undefined) return;
  tile.fuseTimer = SHOCK_WINDUP_DURATION;
  soundFx.playShockWindup();
  const cx = c * TILE_SIZE + TILE_SIZE / 2;
  const cy = r * TILE_SIZE + TILE_SIZE / 2;
  spawnParticles(s, cx, cy, '#fde047', 6);
  spawnParticles(s, cx, cy, '#22d3ee', 6);
  addFloatingText(s, cx, cy - 18, 'RELIC CHARGING!', '#fde047');
}

export function dischargeShockRelic(s: EngineState, _ops: EngineOps, tile: Tile, r: number, c: number): void {
  tile.fuseTimer = undefined;
  tile.triggered = true;
  const cx = c * TILE_SIZE + TILE_SIZE / 2;
  const cy = r * TILE_SIZE + TILE_SIZE / 2;
  const px = s.player.x + PLAYER_WIDTH / 2;
  const py = s.player.y + PLAYER_HEIGHT / 2;
  const dist = Math.hypot(px - cx, py - cy);

  soundFx.playShockZap();
  spawnParticles(s, cx, cy, '#67e8f9', 14);
  spawnParticles(s, cx, cy, '#fde047', 6);
  s.shakeAmount = Math.max(s.shakeAmount, 4.5);

  const inRange = dist <= SHOCK_RADIUS_PX;
  const targetAngle = Math.atan2(py - cy, px - cx);
  s.shockArcs.push({
    x: cx,
    y: cy,
    targetX: inRange ? px : cx + Math.cos(targetAngle) * SHOCK_RADIUS_PX * 0.85,
    targetY: inRange ? py : cy + Math.sin(targetAngle) * SHOCK_RADIUS_PX * 0.85,
    hitPlayer: inRange,
    timer: 0,
    duration: 0.38,
  });

  if (!inRange) return;

  // Ignored during Enlightened and/or Gold Rush
  if (isEnlightenedActive(s) || s.goldRushTimer > 0) {
    spawnParticles(s, px, py, '#fde047', 8);
    addFloatingText(s, px, py - 24, 'SHOCK IGNORED!', '#fde047');
    return;
  }

  s.shockTimer = Math.max(s.shockTimer, SHOCK_STUN_DURATION);
  s.flinchTimer = Math.max(s.flinchTimer, 0.55);
  s.player.vx = 0;
  s.player.vy = 0;
  spawnParticles(s, px, py, '#22d3ee', 14);
  addFloatingText(s, px, py - 26, 'ZAPPED! FROZEN!', '#67e8f9');
}

export function igniteSurfacesAroundTar(s: EngineState, tarRow: number, tarCol: number): void {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const rr = tarRow + dr;
      const cc = tarCol + dc;
      if (rr < SURFACE_GROUND_ROW || cc < 0 || cc >= GRID_COLS) continue;
      if (Math.hypot(dr, dc) > 2.2) continue;

      const target = s.rows[rr]?.[cc];
      if (!target || !isSolidTile(target.type)) continue;
      if (target.type === 'escape_hatch' || target.type === 'tar_oil') continue;

      // Only burn exposed block surfaces bordering open air or carved crater sub-cells
      const hasPartialCarve = target.subMask !== undefined && target.subMask < SUB_FULL_MASK;
      const hasOpenFace =
        hasPartialCarve ||
        !isSolidTile(s.rows[rr - 1]?.[cc]?.type ?? 'empty') ||
        !isSolidTile(s.rows[rr + 1]?.[cc]?.type ?? 'empty') ||
        !isSolidTile(s.rows[rr]?.[cc - 1]?.type ?? 'empty') ||
        !isSolidTile(s.rows[rr]?.[cc + 1]?.type ?? 'empty');

      if (hasOpenFace && (target.subMask ?? SUB_FULL_MASK) !== 0) {
        target.fireTimer = Math.max(target.fireTimer ?? 0, TAR_FIRE_DURATION);
      }
    }
  }
}

export function updateWorldHazards(s: EngineState, ops: EngineOps, dt: number): void {
  // Process staggered Bore Charge chain detonations
  for (let i = s.pendingChainBlasts.length - 1; i >= 0; i--) {
    const pending = s.pendingChainBlasts[i];
    pending.timer -= dt;
    if (pending.timer <= 0) {
      s.pendingChainBlasts.splice(i, 1);
      detonateBoreBomb(s, ops, 
        pending.row,
        pending.col,
        pending.golden,
        pending.chainDepth,
        pending.dirRow,
        pending.dirCol
      );
    }
  }

  const firstRow = Math.max(0, Math.floor(s.cameraY / TILE_SIZE) - 4);
  const lastRow = Math.min(
    s.rows.length - 1,
    Math.ceil((s.cameraY + s.viewHeight) / TILE_SIZE) + 4
  );

  const pxCenter = s.player.x + PLAYER_WIDTH / 2;
  const pyCenter = s.player.y + PLAYER_HEIGHT / 2;
  const isHotStreak = s.goldRushTimer > 0 || isEnlightenedActive(s);

  for (let r = firstRow; r <= lastRow; r++) {
    const row = s.rows[r];
    if (!row) continue;

    for (let c = 0; c < GRID_COLS; c++) {
      const tile = row[c];

      // Hot-streak gold magnet: pull exposed loot within range cleanly off ledges into fallingPickups
      if (isHotStreak && tile.type === 'loot') {
        const lx = c * TILE_SIZE + TILE_SIZE / 2;
        const ly = r * TILE_SIZE + TILE_SIZE / 2;
        if (Math.hypot(lx - pxCenter, ly - pyCenter) <= 85) {
          const exposed =
            Boolean(tile.playerDug) ||
            !isSolidTile(row[c - 1]?.type ?? 'empty') ||
            !isSolidTile(row[c + 1]?.type ?? 'empty') ||
            !isSolidTile(s.rows[r - 1]?.[c]?.type ?? 'empty') ||
            !isSolidTile(s.rows[r + 1]?.[c]?.type ?? 'empty');
          if (exposed) {
            row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
            s.fallingPickups.push({
              type: 'loot',
              x: lx,
              y: ly,
              vx: 0,
              vy: 0,
              rot: 0,
              vrot: (Math.random() - 0.5) * 6,
              variant: tile.variant,
              settled: false,
              goldRushBonus: tile.goldRushBonus,
              goldRushOriginalType: tile.goldRushOriginalType,
              checkpointRoom: tile.checkpointRoom,
            });
            continue;
          }
        }
      }

      // Bouncy mushroom squish recovery timer
      if (tile.type === 'bounce_cap' && tile.fuseTimer !== undefined) {
        tile.fuseTimer -= dt;
        if (tile.fuseTimer <= 0) {
          tile.fuseTimer = undefined;
        }
      }

      // Ancient Ruins shock relic wind-up countdown
      if (tile.type === 'shock_relic' && tile.fuseTimer !== undefined) {
        tile.fuseTimer -= dt;
        if (tile.fuseTimer <= 0) {
          dischargeShockRelic(s, ops, tile, r, c);
        }
      }

      // Surface fire timer from TNT-ignited Infernal Core tar
      if (tile.fireTimer !== undefined) {
        tile.fireTimer -= dt;
        const mask = tile.subMask ?? SUB_FULL_MASK;
        if (tile.fireTimer <= 0 || !isSolidTile(tile.type) || mask === 0) {
          tile.fireTimer = undefined;
        } else if (Math.random() < dt * 2.2 && s.particles.length < MAX_PARTICLES) {
          // Spawn ember sparks directly from an actual solid sub-cell instead of carved empty air
          let pickedBit = -1;
          if (mask === SUB_FULL_MASK) {
            pickedBit = Math.floor(Math.random() * 4);
          } else {
            for (let tryIdx = 0; tryIdx < 6; tryIdx++) {
              const bit = Math.floor(Math.random() * 16);
              if ((mask >> bit) & 1) {
                pickedBit = bit;
                break;
              }
            }
          }
          if (pickedBit >= 0) {
            const sr = Math.floor(pickedBit / SUB_RES);
            const sc = pickedBit % SUB_RES;
            spawnParticles(s, 
              c * TILE_SIZE + sc * SUB_SIZE + SUB_SIZE * 0.5,
              r * TILE_SIZE + sr * SUB_SIZE + 2,
              Math.random() < 0.5 ? '#f97316' : '#fbbf24',
              1
            );
          }
        }
      }

      // Dynamite fuse countdown
      if (tile.type === 'dynamite' && tile.fuseTimer !== undefined) {
        tile.fuseTimer -= dt;
        if (tile.fuseTimer <= 0) {
          detonateDynamite(s, ops, r, c, tile.chainDepth ?? 0);
          if (s.phase !== 'playing') return;
        }
      }

      // Unstable gravel collapse countdown
      if (tile.type === 'gravel' && tile.fuseTimer !== undefined) {
        tile.fuseTimer -= dt;
        if (tile.fuseTimer <= 0) {
          row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0 };
          soundFx.playGravelCrumble();
          s.fallingRubble.push({
            x: c * TILE_SIZE + TILE_SIZE / 2,
            y: r * TILE_SIZE + TILE_SIZE / 2,
            vy: 90,
          });
          const above = s.rows[r - 1]?.[c];
          if (above && above.type === 'gravel' && above.fuseTimer === undefined) {
            above.fuseTimer = 0.25;
          } else if (above && isPickupTileType(above.type)) {
            releaseUnsupportedPickupsInRegion(s, r - 1, r - 1, c, c, false);
          }
          collapseFloatingCoffinsInRegion(s, r - 1, r, c - 1, c + 1);
        }
      }

      // Steam pipe jets (venting in this pipe's randomized direction whenever that side is free)
      if (tile.type === 'steam_pipe') {
        const cycle = (s.time + (tile.steamPhase ?? 0)) % 3.4;
        const erupting = cycle >= 2.4;
        if (erupting) {
          const openDirs = getSteamPipeActiveDirections(s.rows, r, c);
          const tileCx = c * TILE_SIZE + TILE_SIZE / 2;
          const tileCy = r * TILE_SIZE + TILE_SIZE / 2;
          const halfW = 14;
          if (Math.hypot(tileCx - pxCenter, tileCy - pyCenter) < 260) {
            soundFx.playSteamVent(false);
          }

          for (const dir of openDirs) {
            const reach = getSteamJetReachPx(s.rows, r, c, dir);
            if (reach <= 0) continue;

            let jetLeft = tileCx - halfW;
            let jetRight = tileCx + halfW;
            let jetTop = tileCy - halfW;
            let jetBottom = tileCy + halfW;

            if (dir === 'up') {
              jetTop = r * TILE_SIZE - reach;
              jetBottom = r * TILE_SIZE + 12;
            } else if (dir === 'down') {
              jetTop = (r + 1) * TILE_SIZE - 12;
              jetBottom = (r + 1) * TILE_SIZE + reach;
            } else if (dir === 'left') {
              jetLeft = c * TILE_SIZE - reach;
              jetRight = c * TILE_SIZE + 12;
            } else {
              jetLeft = (c + 1) * TILE_SIZE - 12;
              jetRight = (c + 1) * TILE_SIZE + reach;
            }

            if (
              pxCenter >= jetLeft &&
              pxCenter <= jetRight &&
              pyCenter >= jetTop &&
              pyCenter <= jetBottom
            ) {
              if (isInvulnerable(s)) {
                if (s.goldDeflectCooldown <= 0) {
                  s.goldDeflectCooldown = 0.25;
                  spawnParticles(s, 
                    pxCenter,
                    pyCenter,
                    s.goldRushTimer > 0 ? '#fde047' : '#34d399',
                    6
                  );
                }
              } else {
                ops.finishRun('steam_pipe');
                return;
              }
            }
          }
        }
      }
    }
  }

  // Update falling rubble pebbles
  for (let i = s.fallingRubble.length - 1; i >= 0; i--) {
    const rubble = s.fallingRubble[i];
    rubble.vy = Math.min(540, rubble.vy + 760 * dt);
    rubble.x += (rubble.vx ?? 0) * dt;
    rubble.y += rubble.vy * dt;

    const dist = Math.hypot(rubble.x - pxCenter, rubble.y - pyCenter);
    if (dist < 22 && !rubble.bounced) {
      if (isInvulnerable(s)) {
        const pingColor = s.goldRushTimer > 0 ? '#fde047' : '#34d399';
        rubble.bounced = true;
        rubble.vy = -250;
        rubble.vx = (rubble.x >= pxCenter ? 1 : -1) * (135 + Math.random() * 80);
        soundFx.playDig('clang');
        spawnParticles(s, rubble.x, rubble.y, pingColor, 8);
        if (s.goldDeflectCooldown <= 0) {
          s.goldDeflectCooldown = 0.35;
          addFloatingText(s, pxCenter, s.player.y - 16, 'PING!', pingColor);
        }
        continue;
      }
      ops.finishRun('falling_rubble', rubble.x, rubble.y);
      if ((s.phase as GamePhase) === 'playing') {
        rubble.bounced = true;
        rubble.vy = -250;
        rubble.vx = (rubble.x >= pxCenter ? 1 : -1) * (135 + Math.random() * 80);
      } else {
        return;
      }
    }

    for (const cr of s.critters) {
      if (
        cr.squishedTimer === undefined &&
        Math.abs(rubble.x - cr.x) < 18 &&
        rubble.y >= cr.y - 20 &&
        rubble.y <= cr.y + 6
      ) {
        ops.crushCritter(cr, 'CRUSHED!', 40);
      }
    }

    const rSubRow = Math.floor(rubble.y / SUB_SIZE);
    const rSubCol = Math.floor(rubble.x / SUB_SIZE);
    if (
      isSubCellSolid(s.rows, rSubRow, rSubCol) ||
      rubble.y > s.cameraY + s.viewHeight + 120 ||
      rubble.x < -20 ||
      rubble.x > PLAYFIELD_WIDTH + 20
    ) {
      if (isSubCellSolid(s.rows, rSubRow, rSubCol) && Math.abs(rubble.y - pyCenter) < 360) {
        soundFx.playGravelCrumble();
      }
      spawnParticles(s, rubble.x, rubble.y, '#8b7b6b', 6);
      s.fallingRubble.splice(i, 1);
    }
  }

  // Update freed pickups tumbling down to the crater bottom
  const maxWorldY = (s.rows.length - 1) * TILE_SIZE - 16;
  for (let i = s.fallingPickups.length - 1; i >= 0; i--) {
    const p = s.fallingPickups[i];

    // Cull pickups far above the screen/collapse
    if (p.y < s.cameraY - 320 || (s.mobAlerted && p.y < s.collapseY - 120)) {
      s.fallingPickups.splice(i, 1);
      continue;
    }

    // Hot-streak gold magnet: pull freed coins toward Rick without phasing through solid walls
    if (isHotStreak && p.type === 'loot') {
      const dx = pxCenter - p.x;
      const dy = pyCenter - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 115) {
        if (
          dist < 28 &&
          !isBoxOverlappingSubCells(s.rows, 
            Math.min(p.x, pxCenter),
            Math.min(p.y, pyCenter),
            Math.max(p.x, pxCenter),
            Math.max(p.y, pyCenter),
            true
          )
        ) {
          s.fallingPickups.splice(i, 1);
          const gridRow = Math.max(0, Math.min(s.rows.length - 1, Math.floor(p.y / TILE_SIZE)));
          const gridCol = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(p.x / TILE_SIZE)));
          const isGolden = Boolean(p.goldRushBonus) || s.goldRushTimer > 0;
          ops.collectPickup(p.type, p.x, p.y, gridRow, gridCol, isGolden, p.checkpointRoom);
          continue;
        }
        const pullSpeed = 540;
        const stepDist = pullSpeed * dt;
        const subSteps = Math.max(1, Math.ceil(stepDist / 6));
        const stepDx = ((dx / dist) * stepDist) / subSteps;
        const stepDy = ((dy / dist) * stepDist) / subSteps;
        let moved = false;
        for (let st = 0; st < subSteps; st++) {
          const tryX = Math.max(TILE_SIZE + 8, Math.min(PLAYFIELD_WIDTH - TILE_SIZE - 8, p.x + stepDx));
          if (!isBoxOverlappingSubCells(s.rows, tryX - 5, p.y - 5, tryX + 5, p.y + 5, true)) {
            p.x = tryX;
            moved = true;
          }
          const tryY = Math.min(maxWorldY, p.y + stepDy);
          if (!isBoxOverlappingSubCells(s.rows, p.x - 5, tryY - 5, p.x + 5, tryY + 5, true)) {
            p.y = tryY;
            moved = true;
          }
        }
        if (moved) {
          p.settled = false;
          p.vx = 0;
          p.vy = 0;
          p.rot += p.vrot * dt;
          continue;
        }
      }
    }

    // Check if floor underneath a settled pickup was blasted/dug out
    const supported = isBoxOverlappingSubCells(s.rows, 
      p.x - 7,
      p.y + 15,
      p.x + 7,
      p.y + 16,
      true
    );

    if (!supported || p.vy < 0) {
      p.settled = false;
      p.vy = Math.min(580, p.vy + 980 * dt);

      // Sub-stepped horizontal drift with leading-edge wall bounce
      if (Math.abs(p.vx) > 0.5) {
        const totalDx = p.vx * dt;
        const hSteps = Math.max(1, Math.ceil(Math.abs(totalDx) / 6));
        const stepDx = totalDx / hSteps;
        for (let st = 0; st < hSteps; st++) {
          const nextX = Math.max(
            TILE_SIZE + 10,
            Math.min(PLAYFIELD_WIDTH - TILE_SIZE - 10, p.x + stepDx)
          );
          const hitBorder =
            nextX <= TILE_SIZE + 10.5 || nextX >= PLAYFIELD_WIDTH - TILE_SIZE - 10.5;
          const leadLeft = stepDx > 0 ? p.x : nextX - 8;
          const leadRight = stepDx > 0 ? nextX + 8 : p.x;
          if (
            hitBorder ||
            isBoxOverlappingSubCells(s.rows, leadLeft, p.y - 11, leadRight, p.y + 13, true)
          ) {
            p.vx = -p.vx * 0.35;
            break;
          }
          p.x = nextX;
        }
        p.vx *= Math.max(0, 1 - dt * 1.8);
      }

      // Sub-stepped vertical motion checking both upward ceilings & downward partial floors
      const totalDy = p.vy * dt;
      const vSteps = Math.max(1, Math.ceil(Math.abs(totalDy) / 6));
      const stepDy = totalDy / vSteps;
      let landed = false;
      for (let st = 0; st < vSteps; st++) {
        const nextY = Math.min(maxWorldY, p.y + stepDy);
        if (stepDy < 0) {
          if (isBoxOverlappingSubCells(s.rows, p.x - 7, nextY - 12, p.x + 7, nextY - 2, true)) {
            const ceilSr = Math.floor((nextY - 12) / SUB_SIZE);
            p.y = (ceilSr + 1) * SUB_SIZE + 12.1;
            p.vy = 0;
            break;
          }
          p.y = nextY;
        } else {
          if (isBoxOverlappingSubCells(s.rows, p.x - 7, nextY + 13, p.x + 7, nextY + 15, true)) {
            const landSr = Math.floor((nextY + 15) / SUB_SIZE);
            p.y = landSr * SUB_SIZE - 15;
            p.vy = 0;
            p.vx = 0;
            p.rot = 0;
            p.settled = true;
            landed = true;
            break;
          }
          p.y = nextY;
        }
      }

      if (landed) {
        // Snap back into the tile grid only if that cell is truly empty & unobstructed
        const landRow = Math.max(0, Math.min(s.rows.length - 1, Math.floor(p.y / TILE_SIZE)));
        const landCol = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(p.x / TILE_SIZE)));
        const targetTile = s.rows[landRow]?.[landCol];
        if (targetTile && targetTile.type === 'empty') {
          s.rows[landRow][landCol] = {
            type: p.type,
            hp: 0,
            maxHp: 0,
            variant: p.variant,
            playerDug: true,
            goldRushBonus: p.goldRushBonus,
            goldRushOriginalType: p.goldRushOriginalType,
          };
          spawnParticles(s, p.x, p.y + 10, '#a8a29e', 3);
          s.fallingPickups.splice(i, 1);
          continue;
        }
      } else {
        p.rot += p.vrot * dt;
      }
    } else {
      p.vy = 0;
      p.vx = 0;
      p.rot *= Math.max(0, 1 - dt * 12);
      p.settled = true;
    }

    // Allow Rick to catch falling or floor-stacked pickups immediately
    if (Math.abs(p.x - pxCenter) < 24 && Math.abs(p.y - pyCenter) < 26) {
      s.fallingPickups.splice(i, 1);
      const gridRow = Math.max(0, Math.min(s.rows.length - 1, Math.floor(p.y / TILE_SIZE)));
      const gridCol = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(p.x / TILE_SIZE)));
      const isGolden = Boolean(p.goldRushBonus) || s.goldRushTimer > 0;
      ops.collectPickup(p.type, p.x, p.y, gridRow, gridCol, isGolden, p.checkpointRoom);
    }
  }
}


export function queueBoreChainBlast(s: EngineState, row: number,
  col: number,
  golden: boolean,
  chainDepth: number,
  dirRow: number,
  dirCol: number): boolean {
  if (
    chainDepth > MAX_CHAIN_DEPTH ||
    s.pendingChainBlasts.length >= MAX_PENDING_CHAIN_BLASTS ||
    !isTileNearPlayerView(s, row, col)
  ) {
    return false;
  }
  s.pendingChainBlasts.push({
    row,
    col,
    kind: 'bore_bomb',
    timer: 0.11,
    golden,
    chainDepth,
    dirRow,
    dirCol,
  });
  return true;
}

export function igniteChainedDynamite(s: EngineState, row: number,
  col: number,
  fuseSeconds: number,
  chainDepth: number): void {
  if (!isTileNearPlayerView(s, row, col)) return;
  const tile = s.rows[row]?.[col];
  if (!tile || tile.type !== 'dynamite') return;
  const alreadyLit = tile.fuseTimer !== undefined;
  tile.fuseTimer = alreadyLit ? Math.min(tile.fuseTimer!, fuseSeconds) : fuseSeconds;
  tile.chainDepth = Math.max(tile.chainDepth ?? 0, chainDepth);
  if (!alreadyLit) {
    const tx = col * TILE_SIZE + TILE_SIZE / 2;
    const ty = row * TILE_SIZE + TILE_SIZE / 2;
    spawnParticles(s, tx, ty - 6, '#f97316', 8);
    addFloatingText(s, tx, row * TILE_SIZE, 'FUSE LIT!', '#f97316');
  }
}

export function detonateBoreBomb(s: EngineState, ops: EngineOps, centerRow: number,
  centerCol: number,
  golden: boolean,
  chainDepth = 0,
  dirRow = 1,
  dirCol = 0): void {
  soundFx.playBoreBlast();
  s.shakeAmount = Math.max(s.shakeAmount, chainDepth > 0 ? 9 : 7.5);
  const blastAngle = Math.atan2(dirRow, dirCol);

  // Subtle safe opposite recoil on initial blast — never hurts Rick!
  if (chainDepth === 0) {
    if (dirRow > 0) {
      s.player.vy = Math.min(s.player.vy, -110);
    } else if (dirCol !== 0) {
      s.knockbackVx = -dirCol * 85;
    }
  }

  const bx = centerCol * TILE_SIZE + TILE_SIZE / 2;
  const by = centerRow * TILE_SIZE + TILE_SIZE / 2;

  s.boreBlasts.push({
    x: bx,
    y: by,
    angle: blastAngle,
    timer: 0,
    duration: 0.38,
    golden,
  });
  if (s.boreBlasts.length > MAX_BLAST_EFFECTS) {
    s.boreBlasts.splice(0, s.boreBlasts.length - MAX_BLAST_EFFECTS);
  }

  // Directional electric-cyan sparks shooting along the 3-wide cardinal bore corridor
  const baseSparks = chainDepth > 0 ? 12 : 20;
  const sparkCount = Math.min(baseSparks, Math.max(4, MAX_PARTICLES - s.particles.length));
  for (let i = 0; i < sparkCount; i++) {
    const spread = (Math.random() - 0.5) * 0.52;
    const angle = blastAngle + spread;
    const speed = 165 + Math.random() * 235;
    const life = 0.24 + Math.random() * 0.26;
    const roll = Math.random();
    s.particles.push({
      x: bx + Math.cos(blastAngle) * 8 + (Math.random() - 0.5) * 26,
      y: by + Math.sin(blastAngle) * 8 + (Math.random() - 0.5) * 26,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life,
      maxLife: life,
      color:
        roll < 0.5
          ? '#22d3ee'
          : roll < 0.82
          ? '#38bdf8'
          : golden
          ? '#fef08a'
          : '#e0f2fe',
      size: 3.5 + Math.random() * 4,
    });
  }

  const rushMult = s.goldRushTimer > 0 ? 2 : 1;
  let cleared = 0;
  let coffinsInBlast = 0;

  // 3-wide x 5-long cardinal breaching corridor (North / South / East / West)
  const blastPattern: Array<[number, number]> = [];
  const perpRow = -dirCol;
  const perpCol = dirRow;
  for (let step = 1; step <= 5; step++) {
    for (let side = -1; side <= 1; side++) {
      blastPattern.push([dirRow * step + perpRow * side, dirCol * step + perpCol * side]);
    }
  }

  let minBlastRow = centerRow;
  let maxBlastRow = centerRow;
  let minBlastCol = centerCol;
  let maxBlastCol = centerCol;

  for (const [dr, dc] of blastPattern) {
    const rr = centerRow + dr;
    const cc = centerCol + dc;
    if (rr < SURFACE_GROUND_ROW || cc < 0 || cc >= GRID_COLS) continue;
    minBlastRow = Math.min(minBlastRow, rr);
    maxBlastRow = Math.max(maxBlastRow, rr);
    minBlastCol = Math.min(minBlastCol, cc);
    maxBlastCol = Math.max(maxBlastCol, cc);

    const t = s.rows[rr]?.[cc];
    if (!t) continue;
    if (isPickupTileType(t.type) && t.type !== 'bore_bomb') {
      // Blown free in the blast — render unburied and drop intact to crater bottom
      t.playerDug = true;
      continue;
    }
    if (
      t.type === 'empty' ||
      t.type === 'escape_hatch' ||
      t.type === 'crypt_brick' ||
      t.type === 'pipe' ||
      t.type === 'steam_pipe'
    ) {
      continue;
    }

    if (t.type === 'bore_bomb') {
      const queued = queueBoreChainBlast(s, 
        rr,
        cc,
        Boolean(t.goldRushBonus) || s.goldRushTimer > 0,
        chainDepth + 1,
        dirRow,
        dirCol
      );
      if (queued) {
        s.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
      }
      continue;
    }

    if (t.type === 'dynamite') {
      // Safely destroy/neutralize TNT inside the Bore Charge crater without hurting Rick
      s.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
      s.obstaclesCleared++;
      cleared++;
      spawnParticles(s, 
        cc * TILE_SIZE + TILE_SIZE / 2,
        rr * TILE_SIZE + TILE_SIZE / 2,
        '#38bdf8',
        7
      );
      continue;
    }

    if (t.type === 'vault_chest') {
      ops.breakTile(rr, cc, t);
      cleared++;
      continue;
    }

    if (t.type === 'coffin') {
      coffinsInBlast++;
      s.coffinsSmashed++;
    }
    s.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
    s.obstaclesCleared++;
    cleared++;
    spawnParticles(s, 
      cc * TILE_SIZE + TILE_SIZE / 2,
      rr * TILE_SIZE + TILE_SIZE / 2,
      colorForTile(t.type),
      5
    );
  }

  if (cleared > 0) {
    s.combo = Math.min(8, s.combo + 1);
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    s.comboTimer = 1.85;
    s.score += cleared * 25 * s.combo * rushMult;
  }

  if (coffinsInBlast >= 2) {
    const graveBonus = 150 * rushMult;
    s.score += graveBonus;
    addFloatingText(s, bx, by - 32, `GRAVE ROBBER! +${graveBonus}`, '#fbbf24');
  }

  const dirArrow = arrowForDirection(dirRow, dirCol);
  let label = `BORE BLAST! ${dirArrow}`;
  if (chainDepth > 0) {
    const chainBonus = 120 * chainDepth * rushMult;
    s.score += chainBonus;
    label = `CHAIN REACTION! x${chainDepth + 1} +${chainBonus}`;
  }
  addFloatingText(s, bx, by - 12, label, golden ? '#67e8f9' : '#38bdf8');

  // Blast any critters, Bile Spiders, and Digworms caught in the Bore Charge corridor
  for (let ci = s.critters.length - 1; ci >= 0; ci--) {
    const cr = s.critters[ci];
    if (!cr || cr.squishedTimer !== undefined) continue;
    const crCy = cr.kind === 'bile_spider' ? cr.y : cr.y - 6;
    for (const [dr, dc] of blastPattern) {
      const cellCx = (centerCol + dc) * TILE_SIZE + TILE_SIZE / 2;
      const cellCy = (centerRow + dr) * TILE_SIZE + TILE_SIZE / 2;
      if (Math.hypot(cr.x - cellCx, crCy - cellCy) <= TILE_SIZE * 0.72) {
        if (cr.kind === 'bile_spider') {
          detonateBileSacExplosion(s, ops, cr, 'DETONATED!', 150, false, chainDepth + 1);
        } else {
          ops.crushCritter(cr, 'BLASTED!', 40);
        }
        break;
      }
    }
  }
  for (let wi = s.digworms.length - 1; wi >= 0; wi--) {
    const worm = s.digworms[wi];
    let hitWorm = false;
    for (const [dr, dc] of blastPattern) {
      const cellCx = (centerCol + dc) * TILE_SIZE + TILE_SIZE / 2;
      const cellCy = (centerRow + dr) * TILE_SIZE + TILE_SIZE / 2;
      if (isPointNearDigworm(worm, cellCx, cellCy, TILE_SIZE * 0.65)) {
        hitWorm = true;
        break;
      }
    }
    if (hitWorm) {
      killDigworm(s, ops, worm, 'DETONATED!', 180);
    }
  }

  // Drop any pickups & loose gravel blown unsupported inside or directly above the blast column
  releaseUnsupportedPickupsInRegion(s, 
    minBlastRow - 1,
    maxBlastRow,
    minBlastCol,
    maxBlastCol,
    true
  );
  triggerUnsupportedGravelInRegion(s, 
    minBlastRow - 1,
    maxBlastRow,
    minBlastCol,
    maxBlastCol
  );
}

const MAX_GAS_CLOUDS = 16;

function applyTntBlastCrater(
  s: EngineState,
  ops: EngineOps,
  centerRow: number,
  centerCol: number,
  ex: number,
  ey: number,
  chainDepth: number,
  skipRow = -1,
  skipCol = -1
): void {
  const blastRadiusTiles = 2.25;
  const burnedTarCoords: Array<{ r: number; c: number }> = [];
  for (let dr = -3; dr <= 3; dr++) {
    for (let dc = -3; dc <= 3; dc++) {
      const rr = centerRow + dr;
      const cc = centerCol + dc;
      const t = s.rows[rr]?.[cc];
      if (!t) continue;
      if (t.type === 'escape_hatch' || t.type === 'crypt_brick') continue;

      const tileDist = Math.hypot(dr, dc);

      if (
        tileDist <= blastRadiusTiles &&
        isPickupTileType(t.type) &&
        t.type !== 'bore_bomb' &&
        (t.type !== 'mushroom' ||
          s.rows[rr]?.[cc - 1]?.type === 'vault_chest' ||
          s.rows[rr]?.[cc + 1]?.type === 'vault_chest')
      ) {
        t.playerDug = true;
        continue;
      }

      if (tileDist <= blastRadiusTiles && t.type === 'vault_chest') {
        ops.breakTile(rr, cc, t);
        continue;
      }

      if (tileDist <= blastRadiusTiles && t.type === 'vault_brick') {
        t.hp -= 4;
        if (t.hp <= 0) {
          ops.breakTile(rr, cc, t);
        } else {
          spawnParticles(s, cc * TILE_SIZE + TILE_SIZE / 2, rr * TILE_SIZE + TILE_SIZE / 2, '#d97706', 6);
        }
        continue;
      }

      if (tileDist <= blastRadiusTiles && (t.type === 'mushroom' || t.type === 'bounce_cap')) {
        s.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
        spawnParticles(
          s,
          cc * TILE_SIZE + TILE_SIZE / 2,
          rr * TILE_SIZE + TILE_SIZE / 2,
          t.type === 'bounce_cap' ? '#3b82f6' : '#a855f7',
          t.type === 'bounce_cap' ? 10 : 6
        );
        continue;
      }

      if (tileDist <= blastRadiusTiles && t.type === 'bore_bomb') {
        const { dirRow, dirCol } = quantize4WayDirection(dc, dr);
        const queued = queueBoreChainBlast(
          s,
          rr,
          cc,
          Boolean(t.goldRushBonus) || s.goldRushTimer > 0,
          chainDepth + 1,
          dirRow,
          dirCol
        );
        if (queued) {
          s.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
        }
        continue;
      }

      if (
        tileDist <= blastRadiusTiles &&
        t.type === 'dynamite' &&
        (rr !== skipRow || cc !== skipCol)
      ) {
        // Light neighboring TNT on a rapid visible fuse instead of instant detonation
        if (chainDepth < MAX_CHAIN_DEPTH) {
          igniteChainedDynamite(s, rr, cc, 0.36, chainDepth + 1);
        }
        continue;
      }

      if (tileDist <= blastRadiusTiles && t.type === 'tar_oil') {
        s.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
        s.obstaclesCleared++;
        s.score += 30;
        burnedTarCoords.push({ r: rr, c: cc });
        spawnParticles(
          s,
          cc * TILE_SIZE + TILE_SIZE / 2,
          rr * TILE_SIZE + TILE_SIZE / 2,
          '#09090b',
          8
        );
        spawnParticles(
          s,
          cc * TILE_SIZE + TILE_SIZE / 2,
          rr * TILE_SIZE + TILE_SIZE / 2,
          '#f97316',
          8
        );
        continue;
      }

      if (tileDist <= blastRadiusTiles && t.type === 'bile_acid') {
        s.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
        s.obstaclesCleared++;
        s.score += 30;
        spawnParticles(
          s,
          cc * TILE_SIZE + TILE_SIZE / 2,
          rr * TILE_SIZE + TILE_SIZE / 2,
          '#84cc16',
          10
        );
        spawnParticles(
          s,
          cc * TILE_SIZE + TILE_SIZE / 2,
          rr * TILE_SIZE + TILE_SIZE / 2,
          '#bef264',
          6
        );
        continue;
      }

      if (isBrushCarvableTile(t.type)) {
        const carved = carveSubMaskCircle(t, rr, cc, ex, ey, TILE_SIZE * blastRadiusTiles);
        if (carved > 0) {
          t.playerDug = true;
          if (t.subMask === 0) {
            s.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
            s.obstaclesCleared++;
            s.score += 20;
          }
        }
      } else if (
        tileDist <= blastRadiusTiles &&
        (isDestructibleTile(t.type) || t.type === 'boulder' || t.type === 'shock_relic')
      ) {
        s.rows[rr][cc] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
        s.obstaclesCleared++;
        s.score += 20;
      }
    }
  }

  for (const tarPos of burnedTarCoords) {
    igniteSurfacesAroundTar(s, tarPos.r, tarPos.c);
  }

  for (let ci = s.critters.length - 1; ci >= 0; ci--) {
    const cr = s.critters[ci];
    if (!cr || cr.squishedTimer !== undefined) continue;
    const crCy = cr.kind === 'bile_spider' ? cr.y : cr.y - 6;
    if (Math.hypot(cr.x - ex, crCy - ey) <= TILE_SIZE * blastRadiusTiles) {
      if (cr.kind === 'bile_spider') {
        if (chainDepth < MAX_CHAIN_DEPTH) {
          detonateBileSacExplosion(s, ops, cr, 'BLASTED!', 150, false, chainDepth + 1);
        } else {
          s.critters.splice(ci, 1);
        }
      } else {
        ops.crushCritter(cr, 'BLASTED!', 40);
      }
    }
  }

  for (let wi = s.digworms.length - 1; wi >= 0; wi--) {
    const worm = s.digworms[wi];
    if (isPointNearDigworm(worm, ex, ey, TILE_SIZE * blastRadiusTiles)) {
      killDigworm(s, ops, worm, 'BLASTED!', 180);
    }
  }

  // Drop any pickups & loose gravel blown unsupported inside or right above the blast crater
  releaseUnsupportedPickupsInRegion(
    s,
    centerRow - 3,
    centerRow + 3,
    centerCol - 3,
    centerCol + 3,
    true
  );
  triggerUnsupportedGravelInRegion(
    s,
    centerRow - 4,
    centerRow + 3,
    centerCol - 3,
    centerCol + 3
  );
  collapseFloatingCoffinsInRegion(
    s,
    centerRow - 4,
    centerRow + 3,
    centerCol - 3,
    centerCol + 3
  );
}

export function detonateBileSacExplosion(
  s: EngineState,
  ops: EngineOps,
  spider: Critter,
  verb: string,
  basePoints = 150,
  selfDetonated = false,
  chainDepth = 0
): void {
  const idx = s.critters.indexOf(spider);
  if (idx === -1) return;
  // Remove spider immediately before crater/chain blast so it can never trigger twice
  s.critters.splice(idx, 1);

  const ex = spider.x;
  const ey = spider.y;
  const centerRow = Math.max(SURFACE_GROUND_ROW, Math.min(s.rows.length - 2, Math.floor(ey / TILE_SIZE)));
  const centerCol = Math.max(1, Math.min(GRID_COLS - 2, Math.floor(ex / TILE_SIZE)));

  soundFx.playExplosion();
  soundFx.playAcidSplash();
  s.shakeAmount = Math.max(s.shakeAmount, 12.5);

  s.tntBlasts.push({ x: ex, y: ey, timer: 0, duration: 0.44 });
  if (s.tntBlasts.length > MAX_BLAST_EFFECTS) {
    s.tntBlasts.splice(0, s.tntBlasts.length - MAX_BLAST_EFFECTS);
  }

  // Momentary toxic bile + tar gas cloud that lingers and inflicts Hangover + Tar Blindness
  s.gasClouds.push({
    x: ex,
    y: ey,
    radius: TILE_SIZE * 2.1,
    timer: BILE_GAS_CLOUD_DURATION,
    duration: BILE_GAS_CLOUD_DURATION,
  });
  if (s.gasClouds.length > MAX_GAS_CLOUDS) {
    s.gasClouds.splice(0, s.gasClouds.length - MAX_GAS_CLOUDS);
  }

  spawnParticles(s, ex, ey, '#eab308', 20);
  spawnParticles(s, ex, ey, '#84cc16', 14);
  spawnParticles(s, ex, ey, '#be123c', 12);
  spawnParticles(s, ex, ey, '#09090b', 8);

  // Scatter multi-eyed MeatCanyon Bile Spider gibs outward across the crater
  const pushSpiderGib = (
    kind: 'bile_sac' | 'bile_eye' | 'bile_leg',
    radius: number,
    colorIndex: number,
    angle: number,
    speedMin: number,
    speedMax: number
  ) => {
    const spd = speedMin + Math.random() * (speedMax - speedMin);
    const maxLife = 1.2 + Math.random() * 0.55;
    s.creatureGibs.push({
      kind,
      x: ex + (Math.random() - 0.5) * 10,
      y: ey + (Math.random() - 0.5) * 10,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd - (140 + Math.random() * 140),
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 9),
      radius,
      colorIndex,
      life: maxLife,
      maxLife,
    });
  };
  pushSpiderGib('bile_sac', 11.5, 0, -Math.PI * 0.5 + (Math.random() - 0.5) * 0.9, 120, 220);
  for (let eIdx = 0; eIdx < 3; eIdx++) {
    pushSpiderGib('bile_eye', 5.2, eIdx, Math.random() * Math.PI * 2, 130, 260);
  }
  for (let lIdx = 0; lIdx < 4; lIdx++) {
    pushSpiderGib('bile_leg', 9.5, lIdx, (lIdx * Math.PI) / 2 + (Math.random() - 0.5) * 0.6, 140, 275);
  }
  if (s.creatureGibs.length > MAX_CREATURE_GIBS) {
    s.creatureGibs.splice(0, s.creatureGibs.length - MAX_CREATURE_GIBS);
  }

  if (basePoints > 0 && !selfDetonated) {
    const rushMult = s.goldRushTimer > 0 ? 2 : 1;
    const gain = basePoints * s.combo * rushMult;
    s.score += gain;
    s.combo = Math.min(8, s.combo + 1);
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    s.comboTimer = 1.8;
    ops.addGoldRushCharge(3);
    addFloatingText(s, ex, ey - 22, `${verb} +${gain}`, '#facc15');
  } else {
    addFloatingText(s, ex, ey - 22, verb, '#facc15');
  }

  applyTntBlastCrater(s, ops, centerRow, centerCol, ex, ey, chainDepth);

  const px = s.player.x + PLAYER_WIDTH / 2;
  const py = s.player.y + PLAYER_HEIGHT / 2;
  const distToPlayer = Math.hypot(px - ex, py - ey);
  if (distToPlayer <= TILE_SIZE * 5) {
    s.flinchTimer = Math.max(s.flinchTimer, 0.45);
  }

  if (selfDetonated || distToPlayer < TILE_SIZE * 2.05) {
    if (isFullImmortal(s)) {
      const shieldColor = s.goldRushTimer > 0 ? '#fde047' : '#34d399';
      addFloatingText(s, px, py - 24, 'TOXIN SHED!', shieldColor);
    } else {
      triggerAcidHangover(s, ops, ex, ey, true);
      triggerTarBlindness(s, ops, ex, ey, true);
      if (isInvulnerable(s)) {
        const pushDir = px >= ex ? 1 : -1;
        s.knockbackVx = pushDir * 220;
        s.player.vy = -245;
        s.player.grounded = false;
      } else {
        ops.finishRun('bile_spider', ex, ey);
      }
    }
  }
}

export function detonateDynamite(s: EngineState, ops: EngineOps, centerRow: number, centerCol: number, chainDepth = 0): void {
  // Clear the detonating TNT tile first so it can never re-trigger itself
  if (s.rows[centerRow]?.[centerCol]?.type === 'dynamite') {
    s.rows[centerRow][centerCol] = {
      type: 'empty',
      hp: 0,
      maxHp: 0,
      variant: 0,
      playerDug: true,
    };
  }

  soundFx.playExplosion();
  s.shakeAmount = Math.max(s.shakeAmount, 13);
  if (s.mobAlerted && Math.random() < 0.55) {
    ops.triggerMobBark('dynamite', 'angry', 2.6);
  }

  const ex = centerCol * TILE_SIZE + TILE_SIZE / 2;
  const ey = centerRow * TILE_SIZE + TILE_SIZE / 2;
  const distToPlayer = Math.hypot(
    s.player.x + PLAYER_WIDTH / 2 - ex,
    s.player.y + PLAYER_HEIGHT / 2 - ey
  );
  if (distToPlayer <= TILE_SIZE * 5) {
    s.flinchTimer = Math.max(s.flinchTimer, 0.45);
  }
  s.tntBlasts.push({ x: ex, y: ey, timer: 0, duration: 0.44 });
  if (s.tntBlasts.length > MAX_BLAST_EFFECTS) {
    s.tntBlasts.splice(0, s.tntBlasts.length - MAX_BLAST_EFFECTS);
  }

  // Distinct fiery crimson-red & blazing orange particles (danger palette)
  spawnParticles(s, ex, ey, '#ef4444', chainDepth > 0 ? 14 : 22);
  spawnParticles(s, ex, ey, '#f97316', chainDepth > 0 ? 10 : 16);
  spawnParticles(s, ex, ey, '#3f3f46', chainDepth > 0 ? 5 : 8);

  applyTntBlastCrater(s, ops, centerRow, centerCol, ex, ey, chainDepth, centerRow, centerCol);

  if (chainDepth > 0) {
    const rushMult = s.goldRushTimer > 0 ? 2 : 1;
    const chainBonus = 100 * chainDepth * rushMult;
    s.score += chainBonus;
    addFloatingText(
      s,
      ex,
      ey - 14,
      `CHAIN REACTION! x${chainDepth + 1} +${chainBonus}`,
      '#fde047'
    );
  }

  const px = s.player.x + PLAYER_WIDTH / 2;
  const py = s.player.y + PLAYER_HEIGHT / 2;
  if (Math.hypot(px - ex, py - ey) < TILE_SIZE * 2.05) {
    if (isInvulnerable(s)) {
      const shieldColor = s.goldRushTimer > 0 ? '#fde047' : '#34d399';
      const pushDir = px >= ex ? 1 : -1;
      s.knockbackVx = pushDir * 240;
      s.player.vy = -270;
      s.player.grounded = false;
      spawnParticles(s, px, py, shieldColor, 14);
      addFloatingText(s, px, py - 24, 'NOT A SCRATCH!', shieldColor);
    } else {
      ops.finishRun('dynamite', ex, ey);
    }
  }
}
