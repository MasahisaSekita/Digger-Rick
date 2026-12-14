import { soundFx } from '../audio';
import {
  CHECKPOINT_INTERVAL_ROWS,
  DEEP_CYCLE_START_DEPTH,
  GRID_COLS,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
} from '../constants';
import { carveSubMaskCircle, isBrushCarvableTile, isEarthTileType } from '../generator';
import type { BobbitSegment, BobbitWorm, StratumId } from '../types';
import {
  type EngineOps,
  type EngineState,
  addFloatingText,
  colorForTile,
  isEnlightenedActive,
  isFullImmortal,
  isInvulnerable,
  spawnParticles,
} from './state';

export const BOBBIT_SEGMENT_COUNT = 10;
export const BOBBIT_SEGMENT_SPACING = 11.5;
export const BOBBIT_DETECT_RANGE_PX = TILE_SIZE * 5.6;
export const BOBBIT_CHASE_LOST_RANGE_PX = TILE_SIZE * 9.5;
export const BOBBIT_MAX_ACTIVE = 14;

export function isBobbitWormEligibleStratum(
  stratum: StratumId,
  depthMeters: number
): boolean {
  return depthMeters >= DEEP_CYCLE_START_DEPTH && stratum !== 'alien_station';
}

export function createBobbitWorm(
  x: number,
  y: number,
  angle = Math.random() < 0.5 ? 0 : Math.PI
): BobbitWorm {
  const segments: BobbitSegment[] = [];
  for (let i = 1; i <= BOBBIT_SEGMENT_COUNT; i++) {
    segments.push({
      x: x - Math.cos(angle) * i * BOBBIT_SEGMENT_SPACING,
      y: y - Math.sin(angle) * i * BOBBIT_SEGMENT_SPACING,
    });
  }
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    angle,
    speed: 112 + Math.random() * 14,
    phase: Math.random() * Math.PI * 2,
    alerted: false,
    alertFlashTimer: 0,
    jawSnapTimer: 0,
    digSoundCooldown: 0,
    clangCooldown: 0,
    segments,
  };
}

export function populateBobbitWormsForRows(
  s: EngineState,
  startRow: number,
  endRow: number
): void {
  const minRow = Math.max(SURFACE_GROUND_ROW + 4, startRow);
  const maxRow = Math.min(s.rows.length - 4, endRow);

  for (let r = minRow; r <= maxRow; r++) {
    if (s.bobbitWorms.length >= BOBBIT_MAX_ACTIVE) break;
    if (r % 18 !== 7) continue;

    const depthMeters = Math.max(0, r - (SURFACE_GROUND_ROW - 1));
    const modCheckpoint = depthMeters % CHECKPOINT_INTERVAL_ROWS;
    if (
      depthMeters >= CHECKPOINT_INTERVAL_ROWS - 6 &&
      (modCheckpoint <= 8 || modCheckpoint >= CHECKPOINT_INTERVAL_ROWS - 6)
    ) {
      continue;
    }

    const stratum = s.generator.getStratumForDepth(depthMeters);
    if (!isBobbitWormEligibleStratum(stratum, depthMeters)) continue;

    const row = s.rows[r];
    if (!row) continue;

    const candidateCols: number[] = [];
    for (let c = 3; c <= GRID_COLS - 4; c++) {
      if (isEarthTileType(row[c]?.type)) {
        candidateCols.push(c);
      }
    }
    if (candidateCols.length === 0) continue;

    // Spawn 1-2 worms spread across the 31-col cavern so the player encounters them reliably
    const firstCol = candidateCols[Math.floor(Math.random() * candidateCols.length)];
    const chosenCols = [firstCol];
    const farCols = candidateCols.filter((c) => Math.abs(c - firstCol) >= 9);
    if (farCols.length > 0 && s.bobbitWorms.length + 1 < BOBBIT_MAX_ACTIVE && Math.random() < 0.72) {
      chosenCols.push(farCols[Math.floor(Math.random() * farCols.length)]);
    }

    for (const col of chosenCols) {
      if (s.bobbitWorms.length >= BOBBIT_MAX_ACTIVE) break;
      const wx = col * TILE_SIZE + TILE_SIZE / 2;
      const wy = r * TILE_SIZE + TILE_SIZE / 2;
      s.bobbitWorms.push(createBobbitWorm(wx, wy));
    }
  }
}

export function killBobbitWorm(
  s: EngineState,
  ops: EngineOps,
  worm: BobbitWorm,
  verb: string,
  basePoints = 160
): void {
  const idx = s.bobbitWorms.indexOf(worm);
  if (idx === -1) return;
  s.bobbitWorms.splice(idx, 1);

  soundFx.playWormKill();
  s.shakeAmount = Math.max(s.shakeAmount, 5.5);

  const rushMult = s.goldRushTimer > 0 ? 2 : 1;
  const gain = basePoints * s.combo * rushMult;
  s.score += gain;
  s.combo = Math.min(8, s.combo + 1);
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  s.comboTimer = 1.8;
  ops.addGoldRushCharge(4);

  spawnParticles(s, worm.x, worm.y, '#f43f5e', 14);
  spawnParticles(s, worm.x, worm.y, '#fde047', 6);
  for (let i = 0; i < worm.segments.length; i += 2) {
    const seg = worm.segments[i];
    spawnParticles(s, seg.x, seg.y, i % 4 === 0 ? '#be123c' : '#2dd4bf', 5);
  }
  addFloatingText(s, worm.x, worm.y - 22, `${verb} +${gain}`, '#fb7185');
}

function normalizeAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function carveWormBurrow(s: EngineState, ops: EngineOps, worm: BobbitWorm): boolean {
  const minR = Math.max(SURFACE_GROUND_ROW, Math.floor((worm.y - 18) / TILE_SIZE));
  const maxR = Math.min(s.rows.length - 2, Math.floor((worm.y + 18) / TILE_SIZE));
  const minC = Math.max(1, Math.floor((worm.x - 18) / TILE_SIZE));
  const maxC = Math.min(GRID_COLS - 2, Math.floor((worm.x + 18) / TILE_SIZE));

  let carvedAny = false;
  let sampleColor = '#9f1239';
  let brokeTile = false;

  for (let r = minR; r <= maxR; r++) {
    const row = s.rows[r];
    if (!row) continue;
    for (let c = minC; c <= maxC; c++) {
      const tile = row[c];
      if (!tile || !isBrushCarvableTile(tile.type)) continue;
      const carved = carveSubMaskCircle(tile, r, c, worm.x, worm.y, 15.5);
      if (carved > 0) {
        carvedAny = true;
        sampleColor = colorForTile(tile.type);
        tile.playerDug = true;
        if (tile.subMask === 0) {
          row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
          brokeTile = true;
        }
      }
    }
  }

  if (brokeTile) {
    ops.releaseUnsupportedPickupsInRegion(minR - 1, maxR + 1, minC, maxC, false);
    ops.triggerUnsupportedGravelInRegion(minR - 1, maxR, minC, maxC);
    ops.collapseFloatingCoffinsInRegion(minR - 1, maxR, minC, maxC);
  }

  if (carvedAny && Math.random() < 0.65) {
    spawnParticles(s, worm.x, worm.y, sampleColor, 2);
  }
  return carvedAny;
}

export function isPointNearBobbitWorm(
  worm: BobbitWorm,
  x: number,
  y: number,
  radius: number
): boolean {
  const headLimit = radius + 16;
  if (Math.hypot(worm.x - x, worm.y - y) <= headLimit) {
    return true;
  }
  const bodyLimit = radius + 11;
  for (const seg of worm.segments) {
    if (Math.hypot(seg.x - x, seg.y - y) <= bodyLimit) {
      return true;
    }
  }
  return false;
}

export function updateBobbitWorms(s: EngineState, ops: EngineOps, dt: number): void {
  const pCx = s.player.x + PLAYER_WIDTH / 2;
  const pCy = s.player.y + PLAYER_HEIGHT / 2;
  const pRadius = 13;

  for (let i = s.bobbitWorms.length - 1; i >= 0; i--) {
    const worm = s.bobbitWorms[i];

    if (
      worm.y < s.cameraY - 320 ||
      (s.mobAlerted && worm.y < s.collapseY - 140)
    ) {
      s.bobbitWorms.splice(i, 1);
      continue;
    }

    if (worm.y > s.cameraY + s.viewHeight + 340) {
      continue;
    }

    if (worm.alertFlashTimer > 0) worm.alertFlashTimer = Math.max(0, worm.alertFlashTimer - dt);
    if (worm.jawSnapTimer > 0) worm.jawSnapTimer = Math.max(0, worm.jawSnapTimer - dt);
    if (worm.digSoundCooldown > 0) worm.digSoundCooldown = Math.max(0, worm.digSoundCooldown - dt);
    if (worm.clangCooldown > 0) worm.clangCooldown = Math.max(0, worm.clangCooldown - dt);

    const dx = pCx - worm.x;
    const dy = pCy - worm.y;
    const dist = Math.hypot(dx, dy);

    if (!worm.alerted) {
      if (dist <= BOBBIT_DETECT_RANGE_PX) {
        worm.alerted = true;
        worm.alertFlashTimer = 0.85;
        worm.jawSnapTimer = 0.45;
        soundFx.playWormAlert();
        addFloatingText(s, worm.x, worm.y - 24, 'BOBBIT WORM!', '#fb7185');
      }
    } else if (dist > BOBBIT_CHASE_LOST_RANGE_PX) {
      worm.alerted = false;
    }

    if (worm.alerted) {
      const targetAngle = Math.atan2(dy, dx);
      const turnDiff = normalizeAngleDiff(targetAngle, worm.angle);
      const maxTurn = 3.5 * dt;
      worm.angle += Math.max(-maxTurn, Math.min(maxTurn, turnDiff));

      const wiggle = Math.sin(worm.phase * 3.1) * 0.14;
      const moveAngle = worm.angle + wiggle;
      const moveSpeed = worm.speed * (dist < TILE_SIZE * 2.2 ? 1.12 : 1);
      worm.vx = Math.cos(moveAngle) * moveSpeed;
      worm.vy = Math.sin(moveAngle) * moveSpeed;
      worm.phase += dt * 7.2;
    } else {
      // Slow subterranean patrol weave while dormant
      const moveSpeed = worm.speed * 0.32;
      worm.vx = Math.cos(worm.angle) * moveSpeed;
      worm.vy = Math.sin(worm.phase * 1.4) * 18;
      worm.phase += dt * 3.2;
    }

    const minX = TILE_SIZE + 18;
    const maxX = PLAYFIELD_WIDTH - TILE_SIZE - 18;
    const minY = SURFACE_GROUND_ROW * TILE_SIZE + 18;

    let nextX = worm.x + worm.vx * dt;
    let nextY = Math.max(minY, worm.y + worm.vy * dt);

    if (nextX <= minX) {
      nextX = minX;
      if (!worm.alerted) worm.angle = 0;
    } else if (nextX >= maxX) {
      nextX = maxX;
      if (!worm.alerted) worm.angle = Math.PI;
    }

    worm.x = nextX;
    worm.y = nextY;

    const carved = carveWormBurrow(s, ops, worm);
    if (carved && worm.alerted && worm.digSoundCooldown <= 0) {
      worm.digSoundCooldown = 0.24;
      soundFx.playGravelCrumble();
    }

    // Update trailing segment chain to follow the head smoothly along its dug tunnel
    let leaderX = worm.x;
    let leaderY = worm.y;
    for (const seg of worm.segments) {
      const sdx = leaderX - seg.x;
      const sdy = leaderY - seg.y;
      const sDist = Math.hypot(sdx, sdy);
      if (sDist > BOBBIT_SEGMENT_SPACING && sDist > 0.001) {
        const pull = (sDist - BOBBIT_SEGMENT_SPACING) / sDist;
        seg.x += sdx * pull;
        seg.y += sdy * pull;
      }
      leaderX = seg.x;
      leaderY = seg.y;
    }

    // Player collision: Enlightened/Gold Rush shreds the worm; otherwise costs Rick 1 HP!
    if (isPointNearBobbitWorm(worm, pCx, pCy, pRadius)) {
      if (isFullImmortal(s)) {
        killBobbitWorm(
          s,
          ops,
          worm,
          isEnlightenedActive(s) ? 'DRILLED!' : 'SHREDDED!',
          160
        );
        continue;
      }
      if (!isInvulnerable(s)) {
        const impactX = worm.x;
        const impactY = worm.y;
        ops.finishRun('bobbit_worm', impactX, impactY);
        if (s.phase !== 'playing') {
          return;
        }
        worm.jawSnapTimer = 0.55;
      }
    }
  }
}
