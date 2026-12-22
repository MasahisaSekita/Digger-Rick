import { soundFx } from '../audio';
import {
  BILE_SPIDER_CHASE_SPEED,
  CHECKPOINT_INTERVAL_ROWS,
  GRAVITY,
  GRID_COLS,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
  TNT_FUSE_DURATION,
} from '../constants';
import { isSolidTile, isSubCellSolid } from '../generator';
import type { Critter, CritterKind, StratumId, Tile } from '../types';
import {
  type EngineOps,
  type EngineState,
  addFloatingText,
  isBoxOverlappingSubCells,
  isEnlightenedActive,
  isFullImmortal,
  isInvulnerable,
  spawnParticles,
} from './state';

export function critterSpecForStratum(stratum: StratumId): {
  kind: CritterKind;
  speed: number;
  squishColor: string;
} {
  switch (stratum) {
    case 'topsoil':
      return { kind: 'mole', speed: 34, squishColor: '#78350f' };
    case 'clay_mains':
      return { kind: 'sewer_rat', speed: 56, squishColor: '#64748b' };
    case 'crypts':
      return { kind: 'scarab', speed: 48, squishColor: '#0f766e' };
    case 'bedrock':
      return { kind: 'rock_crab', speed: 42, squishColor: '#9333ea' };
    case 'ancient_ruins':
      return { kind: 'clockwork_bug', speed: 52, squishColor: '#d97706' };
    case 'hollow_earth':
      return { kind: 'glow_grub', speed: 30, squishColor: '#14b8a6' };
    case 'infernal_core':
      return { kind: 'magma_imp', speed: 62, squishColor: '#dc2626' };
    case 'flesh_abyss':
      return { kind: 'flesh_maggot', speed: 36, squishColor: '#be123c' };
    case 'alien_station':
      return { kind: 'lizard_drone', speed: 58, squishColor: '#22c55e' };
  }
}

export function populateCrittersForRows(s: EngineState, startRow: number, endRow: number): void {
  const MAX_CRITTERS = 85;
  const minRow = Math.max(SURFACE_GROUND_ROW + 2, startRow);
  const maxRow = Math.min(s.rows.length - 2, endRow);

  for (let r = minRow; r <= maxRow; r++) {
    const row = s.rows[r];
    const belowRow = s.rows[r + 1];
    if (!row || !belowRow) continue;

    // Convert station Lizard-People personnel in rooms into live patrolling, crumpable critters
    for (let lc = 1; lc < GRID_COLS - 1; lc++) {
      const cell = row[lc];
      if (
        cell.type === 'empty' &&
        (cell.decor === 'lizard_scientist' || cell.decor === 'lizard_security') &&
        isSolidTile(belowRow[lc].type) &&
        belowRow[lc].type !== 'dynamite'
      ) {
        const lizardKind = cell.decor;
        const dir: -1 | 1 = cell.decorFlip ? -1 : 1;
        cell.decor = undefined;
        cell.decorFlip = undefined;
        if (s.critters.length < 115) {
          s.critters.push({
            x: lc * TILE_SIZE + TILE_SIZE / 2,
            y: (r + 1) * TILE_SIZE,
            vx: 0,
            vy: 0,
            dir,
            kind: lizardKind,
            speed: lizardKind === 'lizard_security' ? 40 : 28,
            phase: Math.random() * Math.PI * 2,
            squishColor: '#22c55e',
          });
        }
      }
    }

    if (s.critters.length >= MAX_CRITTERS) continue;

    const depthMeters = Math.max(0, r - (SURFACE_GROUND_ROW - 1));
    // Keep checkpoint escape hatches quiet
    if (
      depthMeters >= CHECKPOINT_INTERVAL_ROWS &&
      depthMeters % CHECKPOINT_INTERVAL_ROWS <= 2
    ) {
      continue;
    }

    const stratum = s.generator.getStratumForDepth(depthMeters);
    const spec = critterSpecForStratum(stratum);

    // Detect wide open cavern floor runs vs smaller pockets for natural pacing
    let c = 1;
    while (c < GRID_COLS - 1) {
      if (s.critters.length >= MAX_CRITTERS) break;
      const canOccupyFloor = (cell: Tile): boolean =>
        cell.type === 'empty' && (!cell.decor || cell.decor === 'ribcage_vault_base');
      const isFloorSpot =
        canOccupyFloor(row[c]) &&
        isSolidTile(belowRow[c].type) &&
        belowRow[c].type !== 'dynamite';
      if (!isFloorSpot) {
        c++;
        continue;
      }
      const spanStart = c;
      while (
        c < GRID_COLS - 1 &&
        canOccupyFloor(row[c]) &&
        isSolidTile(belowRow[c].type) &&
        belowRow[c].type !== 'dynamite'
      ) {
        c++;
      }
      const spanLen = c - spanStart;
      // Spawn Clockwork Spiders in open spaces of Ancient Ruins (temples, libraries, skeleton caverns)
      let spiderPlacedCol = -1;
      if (stratum === 'ancient_ruins' && spanLen >= 3) {
        const spiderChance = spanLen >= 4 ? 0.72 : 0.45;
        if (Math.random() < spiderChance) {
          const midCol = Math.floor((spanStart + c - 1) / 2);
          const spX = Math.max(
            spanStart * TILE_SIZE + 16,
            Math.min(c * TILE_SIZE - 16, midCol * TILE_SIZE + TILE_SIZE * 0.5)
          );
          const spY = (r + 1) * TILE_SIZE;
          if (
            !isBoxOverlappingSubCells(s.rows, spX - 13, spY - 18, spX + 13, spY - 2, true) &&
            isBoxOverlappingSubCells(s.rows, spX - 8, spY + 0.2, spX + 8, spY + 2, true)
          ) {
            s.critters.push({
              x: spX,
              y: spY,
              vx: 0,
              vy: 0,
              dir: Math.random() < 0.5 ? -1 : 1,
              kind: 'clockwork_spider',
              speed: 52,
              phase: Math.random() * Math.PI * 2,
              squishColor: '#d97706',
            });
            spiderPlacedCol = midCol;
          }
        }
      }

      const spawnChance =
        stratum === 'hollow_earth' && spanLen >= 4 ? 0.36 : spanLen >= 4 ? 0.3 : 0.24;

      for (let sc = spanStart; sc < c; sc++) {
        if (s.critters.length >= MAX_CRITTERS) break;
        if (spiderPlacedCol !== -1 && Math.abs(sc - spiderPlacedCol) <= 1) continue;
        if (Math.random() < spawnChance) {
          const rawX = sc * TILE_SIZE + TILE_SIZE * (0.3 + Math.random() * 0.4);
          const spawnX = Math.max(
            spanStart * TILE_SIZE + 13,
            Math.min(c * TILE_SIZE - 13, rawX)
          );
          const spawnY = (r + 1) * TILE_SIZE;
          if (
            isBoxOverlappingSubCells(s.rows, 
              spawnX - 11,
              spawnY - 14,
              spawnX + 11,
              spawnY - 2,
              true
            ) ||
            !isBoxOverlappingSubCells(s.rows, 
              spawnX - 6,
              spawnY + 0.2,
              spawnX + 6,
              spawnY + 2,
              true
            )
          ) {
            continue;
          }
          s.critters.push({
            x: spawnX,
            y: spawnY,
            vx: 0,
            vy: 0,
            dir: Math.random() < 0.5 ? -1 : 1,
            kind: spec.kind,
            speed: spec.speed * (0.85 + Math.random() * 0.3),
            phase: Math.random() * Math.PI * 2,
            squishColor: spec.squishColor,
          });
          sc += 2; // Space out wildlife across wide caverns cleanly
        }
      }
    }

    // Spawn wall-crawling Bile Spiders on solid meat walls in The Flesh Abyss
    if (stratum === 'flesh_abyss') {
      const activeBileSpiders = s.critters.filter((cr) => cr.kind === 'bile_spider').length;
      if (activeBileSpiders < 12 && r % 7 === 0 && Math.random() < 0.42) {
        const wallCandidates: number[] = [];
        for (let wc = 3; wc < GRID_COLS - 3; wc++) {
          const cell = row[wc];
          const prevRow = s.rows[r - 1];
          if (
            !cell ||
            !prevRow ||
            !isSolidTile(cell.type) ||
            cell.type === 'dynamite' ||
            cell.type === 'escape_hatch'
          ) {
            continue;
          }
          const solidNeighbors =
            (isSolidTile(row[wc - 1]?.type ?? 'empty') ? 1 : 0) +
            (isSolidTile(row[wc + 1]?.type ?? 'empty') ? 1 : 0) +
            (isSolidTile(prevRow[wc]?.type ?? 'empty') ? 1 : 0) +
            (isSolidTile(belowRow[wc]?.type ?? 'empty') ? 1 : 0);
          if (solidNeighbors >= 2) {
            wallCandidates.push(wc);
          }
        }
        if (wallCandidates.length > 0) {
          const chosenCol =
            wallCandidates[Math.floor(Math.random() * wallCandidates.length)];
          s.critters.push({
            x: chosenCol * TILE_SIZE + TILE_SIZE / 2,
            y: r * TILE_SIZE + TILE_SIZE / 2,
            vx: 0,
            vy: 0,
            dir: Math.random() < 0.5 ? -1 : 1,
            kind: 'bile_spider',
            speed: BILE_SPIDER_CHASE_SPEED,
            phase: Math.random() * Math.PI * 2,
            squishColor: '#eab308',
            aimAngle: Math.random() < 0.5 ? 0 : Math.PI,
          });
        }
      }
    }
  }
}

export function maybeUnearthCritter(s: EngineState, row: number, col: number): void {
  if (s.critters.length >= 85) return;
  if (row < SURFACE_GROUND_ROW + 2) return;
  if (Math.random() >= 0.095) return;

  const spawnX = col * TILE_SIZE + TILE_SIZE / 2;
  let spawnY = (row + 1) * TILE_SIZE - 4;
  if (isBoxOverlappingSubCells(s.rows, spawnX - 11, spawnY - 14, spawnX + 11, spawnY - 2, true)) {
    const midY = row * TILE_SIZE + TILE_SIZE * 0.65;
    if (isBoxOverlappingSubCells(s.rows, spawnX - 11, midY - 14, spawnX + 11, midY - 2, true)) {
      return;
    }
    spawnY = midY;
  }

  const depthMeters = Math.max(0, row - (SURFACE_GROUND_ROW - 1));
  const stratum = s.generator.getStratumForDepth(depthMeters);
  const spec = critterSpecForStratum(stratum);
  s.critters.push({
    x: spawnX,
    y: spawnY,
    vx: 0,
    vy: -135,
    dir: Math.random() < 0.5 ? -1 : 1,
    kind: spec.kind,
    speed: spec.speed * (0.9 + Math.random() * 0.25),
    phase: Math.random() * Math.PI * 2,
    squishColor: spec.squishColor,
  });
}

export function crushCritter(s: EngineState, ops: EngineOps, cr: Critter, verb: string, basePoints = 40): void {
  if (cr.squishedTimer !== undefined) return;
  cr.squishedTimer = 0.65;
  cr.vy = 0;

  soundFx.playCritterStomp();
  s.shakeAmount = Math.max(s.shakeAmount, 2.4);

  const rushMult = s.goldRushTimer > 0 ? 2 : 1;
  const gain = basePoints * s.combo * rushMult;
  s.score += gain;
  s.combo = Math.min(8, s.combo + 1);
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  s.comboTimer = 1.65;
  ops.addGoldRushCharge(1.5);

  spawnParticles(s, cr.x, cr.y - 6, cr.squishColor, 11);
  spawnParticles(s, cr.x, cr.y - 6, '#e2e8f0', 4);
  addFloatingText(s, cr.x, cr.y - 20, `${verb} +${gain}`, cr.squishColor);
}

function isHumanoidLizard(kind: CritterKind): boolean {
  return kind === 'lizard_scientist' || kind === 'lizard_security';
}

function hasClearHorizontalSight(rows: Tile[][], x0: number, y: number, x1: number): boolean {
  const sr = Math.floor(y / SUB_SIZE);
  const startX = Math.min(x0, x1);
  const endX = Math.max(x0, x1);
  for (let sampleX = startX + SUB_SIZE; sampleX <= endX - SUB_SIZE; sampleX += SUB_SIZE) {
    const sc = Math.floor(sampleX / SUB_SIZE);
    if (isSubCellSolid(rows, sr, sc, true)) {
      return false;
    }
  }
  return true;
}

export function hasClearLineOfSight(
  rows: Tile[][],
  x0: number,
  y0: number,
  x1: number,
  y1: number
): boolean {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  if (dist <= SUB_SIZE) return true;
  const steps = Math.ceil(dist / (SUB_SIZE * 0.75));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = x0 + (x1 - x0) * t;
    const sy = y0 + (y1 - y0) * t;
    const sr = Math.floor(sy / SUB_SIZE);
    const sc = Math.floor(sx / SUB_SIZE);
    if (isSubCellSolid(rows, sr, sc, true)) {
      return false;
    }
  }
  return true;
}

const LIZARD_SIGHT_RANGE_PX = TILE_SIZE * 7.5;
const LIZARD_ALERT_WINDUP_SEC = 0.85;
const LIZARD_LOCK_FINAL_SEC = 0.28;
const LIZARD_SHOT_COOLDOWN_SEC = 1.6;
const LIZARD_PROJECTILE_SPEED = 430;

export const SPIDER_PROXIMITY_RANGE_PX = TILE_SIZE * 1.9;
export const SPIDER_SHOCK_RANGE_PX = TILE_SIZE * 2.3;
export const SPIDER_HISS_WINDUP_SEC = 0.7;
export const SPIDER_SHOCK_COOLDOWN_SEC = 1.6;
export const SPIDER_SHOCK_STUN_SEC = 0.6;

export const BILE_SPIDER_DETECT_RANGE_PX = TILE_SIZE * 6.5;
export const BILE_SPIDER_CHASE_LOST_RANGE_PX = TILE_SIZE * 10.5;
export const BILE_SPIDER_LUNGE_RANGE_PX = TILE_SIZE * 2.65;
export const BILE_SPIDER_EDGE_LUNGE_RANGE_PX = TILE_SIZE * 4.2;
export const BILE_SPIDER_LUNGE_WINDUP_SEC = 0.26;
export const BILE_SPIDER_LUNGE_DURATION_SEC = 0.55;
export const BILE_SPIDER_LUNGE_SPEED = 320;
const BILE_SPIDER_HALF_BOUND = 14;
const BILE_SPIDER_FORWARD_OFFSETS = [0, 0.4, -0.4, 0.85, -0.85];
const BILE_SPIDER_FLANK_OFFSETS = [1.3, -1.3, 1.75, -1.75];

export function isBileSpiderWallSupported(rows: Tile[][], x: number, y: number): boolean {
  const offsets: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [-9, 0],
    [9, 0],
    [0, -9],
    [0, 9],
  ];
  for (const [ox, oy] of offsets) {
    const sr = Math.floor((y + oy) / SUB_SIZE);
    const sc = Math.floor((x + ox) / SUB_SIZE);
    if (isSubCellSolid(rows, sr, sc, true)) {
      return true;
    }
  }
  return false;
}

function tryStepBileSpiderOnWall(
  rows: Tile[][],
  sp: Critter,
  baseAngle: number,
  moveDist: number,
  offsets: readonly number[],
  minX: number,
  maxX: number,
  minY: number,
  dt: number,
  crawlSpeed: number
): boolean {
  for (const offset of offsets) {
    const candAngle = baseAngle + offset;
    const nx = Math.max(minX, Math.min(maxX, sp.x + Math.cos(candAngle) * moveDist));
    const ny = Math.max(minY, sp.y + Math.sin(candAngle) * moveDist);
    if (isBileSpiderWallSupported(rows, nx, ny)) {
      sp.x = nx;
      sp.y = ny;
      sp.aimAngle = candAngle;
      sp.dir = Math.cos(candAngle) >= 0 ? 1 : -1;
      sp.phase += dt * (crawlSpeed * 0.085);
      return true;
    }
  }
  return false;
}

export function armBileSpiderFuse(s: EngineState, sp: Critter, fromFlare = false): void {
  if (sp.fuseTimer !== undefined) return;
  sp.fuseTimer = TNT_FUSE_DURATION;
  sp.fuseFromFlare = fromFlare || undefined;
  sp.lungeTimer = undefined;
  sp.lungeWindupTimer = undefined;
  sp.vx = 0;
  sp.vy = 0;
  soundFx.playFuseHiss();
  spawnParticles(s, sp.x, sp.y, '#f97316', 6);
  spawnParticles(s, sp.x, sp.y, '#facc15', 6);
  addFloatingText(s, sp.x, sp.y - 24, 'HISS..!', '#facc15');
}

function updateBileSpider(
  s: EngineState,
  ops: EngineOps,
  sp: Critter,
  dt: number,
  pCx: number,
  pCy: number
): void {
  if (sp.blindTimer !== undefined && sp.blindTimer > 0) {
    sp.blindTimer = Math.max(0, sp.blindTimer - dt);
    if (sp.blindTimer === 0) sp.blindTimer = undefined;
    sp.wallAlerted = false;
    sp.lungeWindupTimer = undefined;
  }
  if (sp.shotCooldown !== undefined && sp.shotCooldown > 0) {
    sp.shotCooldown = Math.max(0, sp.shotCooldown - dt);
  }
  if (sp.clangCooldown !== undefined && sp.clangCooldown > 0) {
    sp.clangCooldown = Math.max(0, sp.clangCooldown - dt);
  }

  const isBlinded = (sp.blindTimer ?? 0) > 0;
  const distToPlayer = Math.hypot(pCx - sp.x, pCy - sp.y);
  const minX = TILE_SIZE + BILE_SPIDER_HALF_BOUND;
  const maxX = PLAYFIELD_WIDTH - TILE_SIZE - BILE_SPIDER_HALF_BOUND;
  const minY = SURFACE_GROUND_ROW * TILE_SIZE + BILE_SPIDER_HALF_BOUND;

  if (isFullImmortal(s) && distToPlayer <= 28) {
    ops.detonateBileSac(sp, isEnlightenedActive(s) ? 'DRILLED!' : 'SHREDDED!', 150, false, 0);
    return;
  }

  // Armed TNT-style fuse: hisses in place for TNT_FUSE_DURATION (1.05s) before exploding
  if (sp.fuseTimer !== undefined) {
    if (!isBileSpiderWallSupported(s.rows, sp.x, sp.y)) {
      sp.vy = Math.min(480, sp.vy + GRAVITY * 0.78 * dt);
      sp.y = Math.max(minY, sp.y + sp.vy * dt);
      if (isBileSpiderWallSupported(s.rows, sp.x, sp.y)) {
        sp.vy = 0;
      }
    }
    sp.fuseTimer -= dt;
    sp.phase += dt * 32;
    if (Math.random() < 0.55) {
      spawnParticles(s, sp.x, sp.y - 10, Math.random() < 0.5 ? '#fde047' : '#f97316', 1);
    }
    if (sp.fuseTimer <= 0) {
      if (sp.fuseFromFlare) {
        ops.detonateBileSac(sp, 'FLARE BLAST!', 150, false, 0);
      } else {
        ops.detonateBileSac(sp, 'RUPTURED!', 0, true, 0);
      }
    }
    return;
  }

  // Active airborne lunge toward Rick
  if (sp.lungeTimer !== undefined && sp.lungeTimer > 0) {
    sp.lungeTimer = Math.max(0, sp.lungeTimer - dt);
    sp.vy = Math.min(480, sp.vy + GRAVITY * 0.55 * dt);
    sp.x = Math.max(minX, Math.min(maxX, sp.x + sp.vx * dt));
    sp.y = Math.max(minY, sp.y + sp.vy * dt);
    sp.phase += dt * 18;
    sp.aimAngle = Math.atan2(sp.vy, sp.vx);
    sp.dir = sp.vx >= 0 ? 1 : -1;

    if (Math.random() < 0.45) {
      spawnParticles(s, sp.x, sp.y, '#eab308', 1);
    }

    if (Math.hypot(pCx - sp.x, pCy - sp.y) <= 30) {
      armBileSpiderFuse(s, sp);
      return;
    }

    const elapsed = BILE_SPIDER_LUNGE_DURATION_SEC - sp.lungeTimer;
    if (
      sp.lungeTimer <= 0 ||
      (elapsed >= 0.14 && isBileSpiderWallSupported(s.rows, sp.x, sp.y))
    ) {
      sp.lungeTimer = undefined;
      sp.vx = 0;
      sp.vy = 0;
      sp.shotCooldown = 0.75;
    }
    return;
  }

  // Pre-lunge bulbous sac swell & quiver telegraph
  if (sp.lungeWindupTimer !== undefined && sp.lungeWindupTimer > 0) {
    sp.lungeWindupTimer = Math.max(0, sp.lungeWindupTimer - dt);
    const dx = pCx - sp.x;
    const dy = pCy - sp.y;
    sp.aimAngle = Math.atan2(dy, dx);
    sp.dir = dx >= 0 ? 1 : -1;
    sp.phase += dt * 22;

    if (distToPlayer <= 22) {
      armBileSpiderFuse(s, sp);
      return;
    }

    if (sp.lungeWindupTimer <= 0) {
      sp.lungeWindupTimer = undefined;
      sp.lungeTimer = BILE_SPIDER_LUNGE_DURATION_SEC;
      const len = Math.max(1, Math.hypot(dx, dy));
      sp.vx = (dx / len) * BILE_SPIDER_LUNGE_SPEED;
      sp.vy = (dy / len) * BILE_SPIDER_LUNGE_SPEED - 75;
      soundFx.playBileSpiderLunge();
      spawnParticles(s, sp.x, sp.y, '#eab308', 7);
    }
    return;
  }

  const wallSupported = isBileSpiderWallSupported(s.rows, sp.x, sp.y);
  if (!wallSupported) {
    // Wall below/behind was dug away -> drops until clinging onto another solid wall
    sp.vy = Math.min(480, sp.vy + GRAVITY * 0.78 * dt);
    sp.vx *= 0.9;
    sp.x = Math.max(minX, Math.min(maxX, sp.x + sp.vx * dt));
    sp.y = Math.max(minY, sp.y + sp.vy * dt);
    sp.phase += dt * 10;

    if (isBileSpiderWallSupported(s.rows, sp.x, sp.y)) {
      sp.vy = 0;
      sp.vx = 0;
    }
    if (!isBlinded && Math.hypot(pCx - sp.x, pCy - sp.y) <= 24) {
      armBileSpiderFuse(s, sp);
    }
    return;
  }

  sp.vx = 0;
  sp.vy = 0;

  if (!isBlinded) {
    if (!sp.wallAlerted && distToPlayer <= BILE_SPIDER_DETECT_RANGE_PX) {
      sp.wallAlerted = true;
      soundFx.playBileSpiderAlert();
      addFloatingText(s, sp.x, sp.y - 22, 'BILE SPIDER!', '#facc15');
    } else if (sp.wallAlerted && distToPlayer > BILE_SPIDER_CHASE_LOST_RANGE_PX) {
      sp.wallAlerted = false;
    }
  } else {
    sp.wallAlerted = false;
  }

  if (!isBlinded && distToPlayer <= 22) {
    armBileSpiderFuse(s, sp);
    return;
  }

  if (
    !isBlinded &&
    sp.wallAlerted &&
    (sp.shotCooldown ?? 0) <= 0 &&
    distToPlayer <= BILE_SPIDER_LUNGE_RANGE_PX
  ) {
    sp.lungeWindupTimer = BILE_SPIDER_LUNGE_WINDUP_SEC;
    sp.aimAngle = Math.atan2(pCy - sp.y, pCx - sp.x);
    sp.dir = pCx >= sp.x ? 1 : -1;
    soundFx.playBileSpiderAlert();
    addFloatingText(s, sp.x, sp.y - 22, 'SWELL..!', '#eab308');
    return;
  }

  const dx = pCx - sp.x;
  const dy = pCy - sp.y;
  const crawlSpeed = isBlinded
    ? sp.speed * 0.35
    : sp.wallAlerted
    ? sp.speed
    : 38;
  const moveDist = crawlSpeed * dt;
  const baseAngle = isBlinded
    ? Math.atan2(-dy, -dx)
    : sp.wallAlerted
    ? Math.atan2(dy, dx)
    : (sp.aimAngle ?? (sp.dir > 0 ? 0 : Math.PI)) + Math.sin(sp.phase * 0.65) * 0.12;

  const movedForward = tryStepBileSpiderOnWall(
    s.rows,
    sp,
    baseAngle,
    moveDist,
    BILE_SPIDER_FORWARD_OFFSETS,
    minX,
    maxX,
    minY,
    dt,
    crawlSpeed
  );

  if (!movedForward) {
    if (
      !isBlinded &&
      sp.wallAlerted &&
      (sp.shotCooldown ?? 0) <= 0 &&
      distToPlayer <= BILE_SPIDER_EDGE_LUNGE_RANGE_PX
    ) {
      sp.lungeWindupTimer = BILE_SPIDER_LUNGE_WINDUP_SEC;
      sp.aimAngle = Math.atan2(dy, dx);
      sp.dir = dx >= 0 ? 1 : -1;
      soundFx.playBileSpiderAlert();
      addFloatingText(s, sp.x, sp.y - 22, 'SWELL..!', '#eab308');
      return;
    }

    const movedFlank = tryStepBileSpiderOnWall(
      s.rows,
      sp,
      baseAngle,
      moveDist,
      BILE_SPIDER_FLANK_OFFSETS,
      minX,
      maxX,
      minY,
      dt,
      crawlSpeed
    );
    if (!movedFlank && !sp.wallAlerted) {
      sp.aimAngle = (sp.aimAngle ?? 0) + Math.PI * 0.85;
      sp.dir = Math.cos(sp.aimAngle) >= 0 ? 1 : -1;
    }
  }
}

export function dischargeSpiderShock(s: EngineState, ops: EngineOps, cr: Critter): void {
  if (cr.squishedTimer !== undefined) return;
  cr.alertTimer = undefined;
  cr.alertMaxTimer = undefined;
  cr.shotCooldown = SPIDER_SHOCK_COOLDOWN_SEC;

  const cx = cr.x;
  const cy = cr.y - 12;
  const px = s.player.x + PLAYER_WIDTH / 2;
  const py = s.player.y + PLAYER_HEIGHT / 2;
  const dist = Math.hypot(px - cx, py - cy);

  soundFx.playShockZap();
  spawnParticles(s, cx, cy, '#67e8f9', 14);
  spawnParticles(s, cx, cy, '#fde047', 6);
  s.shakeAmount = Math.max(s.shakeAmount, 4.5);

  const inRange = dist <= SPIDER_SHOCK_RANGE_PX;
  const targetAngle = Math.atan2(py - cy, px - cx);
  s.shockArcs.push({
    x: cx,
    y: cy,
    targetX: inRange ? px : cx + Math.cos(targetAngle) * SPIDER_SHOCK_RANGE_PX * 0.85,
    targetY: inRange ? py : cy + Math.sin(targetAngle) * SPIDER_SHOCK_RANGE_PX * 0.85,
    hitPlayer: inRange,
    timer: 0,
    duration: 0.38,
  });

  if (!inRange) return;

  if (isInvulnerable(s)) {
    spawnParticles(s, px, py, '#fde047', 8);
    addFloatingText(s, px, py - 24, 'SHOCK IGNORED!', '#fde047');
    return;
  }

  ops.finishRun('spider_shock', cx, cy);
  if (s.phase === 'playing') {
    s.shockTimer = Math.max(s.shockTimer, SPIDER_SHOCK_STUN_SEC);
    s.flinchTimer = Math.max(s.flinchTimer, 0.55);
    spawnParticles(s, px, py, '#22d3ee', 12);
    addFloatingText(s, px, py - 26, 'ZAPPED! -1 HP!', '#67e8f9');
  }
}

function updateLizardProjectiles(s: EngineState, ops: EngineOps, dt: number): void {
  const pLeft = s.player.x;
  const pRight = s.player.x + PLAYER_WIDTH;
  const pTop = s.player.y;
  const pBottom = s.player.y + PLAYER_HEIGHT;

  for (let i = s.lizardProjectiles.length - 1; i >= 0; i--) {
    const proj = s.lizardProjectiles[i];
    proj.life -= dt;
    if (
      proj.life <= 0 ||
      proj.y < s.cameraY - 260 ||
      proj.y > s.cameraY + s.viewHeight + 260
    ) {
      s.lizardProjectiles.splice(i, 1);
      continue;
    }

    const totalDx = proj.vx * dt;
    const totalDy = proj.vy * dt;
    const subSteps = Math.max(1, Math.ceil(Math.hypot(totalDx, totalDy) / 8));
    const stepDx = totalDx / subSteps;
    const stepDy = totalDy / subSteps;

    let hitWall = false;
    let hitPlayer = false;

    for (let st = 0; st < subSteps; st++) {
      proj.x += stepDx;
      proj.y += stepDy;

      const sr = Math.floor(proj.y / SUB_SIZE);
      const sc = Math.floor(proj.x / SUB_SIZE);
      if (isSubCellSolid(s.rows, sr, sc, true)) {
        hitWall = true;
        break;
      }

      if (
        proj.x >= pLeft - 3 &&
        proj.x <= pRight + 3 &&
        proj.y >= pTop - 3 &&
        proj.y <= pBottom + 3
      ) {
        hitPlayer = true;
        break;
      }
    }

    if (hitWall) {
      spawnParticles(s, proj.x, proj.y, '#4ade80', 7);
      s.lizardProjectiles.splice(i, 1);
      continue;
    }

    if (hitPlayer) {
      const impactX = proj.x;
      const impactY = proj.y;
      s.lizardProjectiles.splice(i, 1);
      if (isInvulnerable(s)) {
        const pingColor = s.goldRushTimer > 0 ? '#fde047' : '#34d399';
        soundFx.playRicochet();
        spawnParticles(s, impactX, impactY, pingColor, 8);
        addFloatingText(s, impactX, impactY - 14, 'ZAP DEFLECTED!', pingColor);
      } else {
        ops.finishRun('lizard_shot', impactX, impactY);
        if (s.phase !== 'playing') {
          return;
        }
      }
      continue;
    }

    if (Math.random() < 0.45) {
      spawnParticles(s, proj.x, proj.y, '#86efac', 1);
    }
  }
}

export function updateCritters(s: EngineState, ops: EngineOps, dt: number, playerDropStomping = false): void {
  const CRITTER_HALF_W = 11;
  const pLeft = s.player.x;
  const pRight = s.player.x + PLAYER_WIDTH;
  const pTop = s.player.y;
  const pBottom = s.player.y + PLAYER_HEIGHT;
  const pCx = s.player.x + PLAYER_WIDTH / 2;
  const pCy = s.player.y + PLAYER_HEIGHT / 2;
  const canStomp =
    playerDropStomping ||
    s.player.vy > 20 ||
    !s.player.grounded ||
    s.goldRushTimer > 0 ||
    isEnlightenedActive(s);

  for (let i = s.critters.length - 1; i >= 0; i--) {
    const cr = s.critters[i];

    if (
      cr.y < s.cameraY - 260 ||
      (s.mobAlerted && cr.y < s.collapseY - 120)
    ) {
      s.critters.splice(i, 1);
      continue;
    }

    if (cr.squishedTimer !== undefined) {
      cr.squishedTimer -= dt;
      if (cr.squishedTimer <= 0) {
        s.critters.splice(i, 1);
      }
      continue;
    }

    if (cr.y > s.cameraY + s.viewHeight + 280) {
      continue;
    }

    if (cr.kind === 'bile_spider') {
      updateBileSpider(s, ops, cr, dt, pCx, pCy);
      continue;
    }

    // Sub-stepped gravity checking strictly ceiling above & floor below feet (never adjacent side walls)
    cr.vy = Math.min(460, cr.vy + GRAVITY * 0.72 * dt);
    const totalDy = cr.vy * dt;
    const vSteps = Math.max(1, Math.ceil(Math.abs(totalDy) / 6));
    const stepDy = totalDy / vSteps;
    let supported = false;
    for (let st = 0; st < vSteps; st++) {
      const nextY = cr.y + stepDy;
      if (stepDy < 0) {
        if (isBoxOverlappingSubCells(s.rows, cr.x - 8, nextY - 14, cr.x + 8, nextY - 2, true)) {
          const ceilSr = Math.floor((nextY - 14) / SUB_SIZE);
          cr.y = (ceilSr + 1) * SUB_SIZE + 14.1;
          cr.vy = 0;
          break;
        }
        cr.y = nextY;
      } else {
        if (isBoxOverlappingSubCells(s.rows, cr.x - 7, nextY + 0.1, cr.x + 7, nextY + 1.5, true)) {
          const footSr = Math.floor((nextY + 1.5) / SUB_SIZE);
          cr.y = footSr * SUB_SIZE;
          cr.vy = 0;
          supported = true;
          break;
        }
        cr.y = nextY;
      }
    }
    if (!supported && cr.vy >= 0) {
      supported = isBoxOverlappingSubCells(s.rows, cr.x - 7, cr.y + 0.1, cr.x + 7, cr.y + 1.6, true);
    }

    // Gently depenetrate if a side wall/edge was brushing one shoulder before moving
    const leftPinch = isBoxOverlappingSubCells(s.rows, 
      cr.x - CRITTER_HALF_W,
      cr.y - 14,
      cr.x - 2,
      cr.y - 2,
      true
    );
    const rightPinch = isBoxOverlappingSubCells(s.rows, 
      cr.x + 2,
      cr.y - 14,
      cr.x + CRITTER_HALF_W,
      cr.y - 2,
      true
    );
    if (leftPinch && !rightPinch) {
      cr.x = Math.min(PLAYFIELD_WIDTH - TILE_SIZE - CRITTER_HALF_W, cr.x + 2);
    } else if (rightPinch && !leftPinch) {
      cr.x = Math.max(TILE_SIZE + CRITTER_HALF_W, cr.x - 2);
    }

    // Lizard Scientists panic & flee when facing Rick on the same horizontal Y axis.
    // Lizard Security guards spot Rick, get alerted with a laser telegraph, and fire a plasma shot!
    const humanoidLizard = isHumanoidLizard(cr.kind);
    const dxToPlayer = pCx - cr.x;
    const sameYAxis = Math.abs(cr.y - 18 - pCy) <= TILE_SIZE * 0.9;
    let holdingPositionToShoot = false;

    if (cr.kind === 'lizard_scientist') {
      const facingPlayer =
        (cr.dir === 1 && dxToPlayer >= -4) || (cr.dir === -1 && dxToPlayer <= 4);
      const inRange = Math.abs(dxToPlayer) <= TILE_SIZE * 6.5;
      if (
        sameYAxis &&
        facingPlayer &&
        inRange &&
        hasClearHorizontalSight(s.rows, cr.x, cr.y - 18, pCx)
      ) {
        cr.dir = dxToPlayer >= 0 ? -1 : 1;
        cr.panicTimer = 2.6;
      } else if (cr.panicTimer !== undefined && cr.panicTimer > 0) {
        cr.panicTimer = Math.max(0, cr.panicTimer - dt);
      }
    } else if (cr.kind === 'lizard_security') {
      if (cr.blindTimer !== undefined && cr.blindTimer > 0) {
        cr.blindTimer = Math.max(0, cr.blindTimer - dt);
        if (cr.blindTimer === 0) cr.blindTimer = undefined;
        cr.alertTimer = undefined;
        cr.alertMaxTimer = undefined;
        cr.aimAngle = undefined;
      }
      if (cr.shotCooldown !== undefined && cr.shotCooldown > 0) {
        cr.shotCooldown = Math.max(0, cr.shotCooldown - dt);
      }
      const isBlinded = (cr.blindTimer ?? 0) > 0;
      const gunX = cr.x + cr.dir * 8;
      const gunY = cr.y - 22;
      const dyToPlayer = pCy - gunY;
      const distToPlayer = Math.hypot(pCx - gunX, dyToPlayer);
      const facingPlayer =
        (cr.dir === 1 && dxToPlayer >= -14) || (cr.dir === -1 && dxToPlayer <= 14);
      const inSightBox =
        distToPlayer <= LIZARD_SIGHT_RANGE_PX && Math.abs(dyToPlayer) <= TILE_SIZE * 2.5;
      const clearSight =
        !isBlinded && inSightBox && hasClearLineOfSight(s.rows, gunX, gunY, pCx, pCy);

      if (!isBlinded && cr.alertTimer !== undefined && cr.alertTimer > 0) {
        holdingPositionToShoot = true;
        cr.dir = dxToPlayer >= 0 ? 1 : -1;
        cr.alertTimer = Math.max(0, cr.alertTimer - dt);

        // Track Rick during initial wind-up; lock final angle before firing so Rick can dodge!
        if (cr.alertTimer > LIZARD_LOCK_FINAL_SEC) {
          if (!clearSight && cr.alertTimer > LIZARD_LOCK_FINAL_SEC + 0.12) {
            // Rick ducked out of sight early before lock-on
            cr.alertTimer = undefined;
            cr.alertMaxTimer = undefined;
            cr.shotCooldown = 0.45;
          } else {
            cr.aimAngle = Math.atan2(pCy - gunY, pCx - (cr.x + cr.dir * 8));
          }
        }

        if (cr.alertTimer !== undefined && cr.alertTimer <= 0) {
          const angle = cr.aimAngle ?? (cr.dir === 1 ? 0 : Math.PI);
          const muzzleX = cr.x + cr.dir * 12 + Math.cos(angle) * 6;
          const muzzleY = gunY + Math.sin(angle) * 6;
          s.lizardProjectiles.push({
            x: muzzleX,
            y: muzzleY,
            vx: Math.cos(angle) * LIZARD_PROJECTILE_SPEED,
            vy: Math.sin(angle) * LIZARD_PROJECTILE_SPEED,
            life: 1.8,
          });
          soundFx.playLizardShot();
          spawnParticles(s, muzzleX, muzzleY, '#4ade80', 6);
          cr.alertTimer = undefined;
          cr.alertMaxTimer = undefined;
          cr.shotCooldown = LIZARD_SHOT_COOLDOWN_SEC;
        }
      } else if (!isBlinded && (cr.shotCooldown ?? 0) <= 0 && facingPlayer && clearSight) {
        holdingPositionToShoot = true;
        cr.dir = dxToPlayer >= 0 ? 1 : -1;
        cr.alertMaxTimer = LIZARD_ALERT_WINDUP_SEC;
        cr.alertTimer = LIZARD_ALERT_WINDUP_SEC;
        cr.aimAngle = Math.atan2(pCy - gunY, pCx - (cr.x + cr.dir * 8));
        soundFx.playLizardAlert();
        addFloatingText(s, cr.x, cr.y - 44, 'INTRUDER!', '#4ade80');
      }
    }

    const isPanicking = (cr.panicTimer ?? 0) > 0;
    const isBlinded =
      (cr.kind === 'lizard_security' || cr.kind === 'clockwork_spider') &&
      (cr.blindTimer ?? 0) > 0;
    let holdingPosition = holdingPositionToShoot;

    if (cr.kind === 'clockwork_spider') {
      if (cr.blindTimer !== undefined && cr.blindTimer > 0) {
        cr.blindTimer = Math.max(0, cr.blindTimer - dt);
        if (cr.blindTimer === 0) cr.blindTimer = undefined;
        cr.alertTimer = undefined;
        cr.alertMaxTimer = undefined;
      }
      if (cr.shotCooldown !== undefined && cr.shotCooldown > 0) {
        cr.shotCooldown = Math.max(0, cr.shotCooldown - dt);
      }

      const spiderBlinded = (cr.blindTimer ?? 0) > 0;
      const distToPlayer = Math.hypot(pCx - cr.x, pCy - (cr.y - 12));
      const playerRecovering = s.shockTimer > 0 || s.graceInvulnTimer > 0;

      if (!spiderBlinded && cr.alertTimer !== undefined && cr.alertTimer > 0) {
        holdingPosition = true;
        cr.dir = dxToPlayer >= 0 ? 1 : -1;
        cr.alertTimer = Math.max(0, cr.alertTimer - dt);
        if (Math.random() < 0.35) {
          spawnParticles(s, cr.x, cr.y - 20, '#67e8f9', 1);
        }
        if (cr.alertTimer <= 0) {
          dischargeSpiderShock(s, ops, cr);
        }
      } else if (
        !spiderBlinded &&
        !playerRecovering &&
        (cr.shotCooldown ?? 0) <= 0 &&
        distToPlayer <= SPIDER_PROXIMITY_RANGE_PX
      ) {
        holdingPosition = true;
        cr.dir = dxToPlayer >= 0 ? 1 : -1;
        cr.alertMaxTimer = SPIDER_HISS_WINDUP_SEC;
        cr.alertTimer = SPIDER_HISS_WINDUP_SEC;
        soundFx.playSpiderHiss();
        spawnParticles(s, cr.x, cr.y - 18, '#fde047', 5);
        addFloatingText(s, cr.x, cr.y - 32, 'HISS..!', '#67e8f9');
      }
    }

    const moveSpeed = holdingPosition
      ? 0
      : isBlinded
      ? cr.speed * 0.55
      : isPanicking
      ? cr.speed * 2.35
      : cr.speed;

    // Sub-stepped horizontal scuttling using leading-edge box against solid & buried blocks
    const totalDx = cr.dir * moveSpeed * dt;
    const hSteps = Math.max(1, Math.ceil(Math.abs(totalDx) / 5));
    const stepDx = totalDx / hSteps;
    for (let st = 0; st < hSteps; st++) {
      const nextX = Math.max(
        TILE_SIZE + CRITTER_HALF_W,
        Math.min(PLAYFIELD_WIDTH - TILE_SIZE - CRITTER_HALF_W, cr.x + stepDx)
      );
      const hitBound =
        nextX <= TILE_SIZE + CRITTER_HALF_W + 0.5 ||
        nextX >= PLAYFIELD_WIDTH - TILE_SIZE - CRITTER_HALF_W - 0.5;
      const leadLeft = cr.dir > 0 ? cr.x : nextX - CRITTER_HALF_W;
      const leadRight = cr.dir > 0 ? nextX + CRITTER_HALF_W : cr.x;
      const wallAhead = isBoxOverlappingSubCells(s.rows, 
        leadLeft,
        cr.y - 14,
        leadRight,
        cr.y - 2,
        true
      );
      const ledgeAhead =
        !supported ||
        isBoxOverlappingSubCells(s.rows, 
          nextX + cr.dir * 9 - 2,
          cr.y + 0.5,
          nextX + cr.dir * 9 + 2,
          cr.y + 4,
          true
        );

      if (hitBound || wallAhead || !ledgeAhead) {
        const runningAwayFromRick =
          isPanicking &&
          sameYAxis &&
          Math.abs(dxToPlayer) <= TILE_SIZE * 5.5 &&
          (dxToPlayer >= 0 ? cr.dir === -1 : cr.dir === 1);
        if (!runningAwayFromRick) {
          cr.dir = cr.dir === 1 ? -1 : 1;
        }
        break;
      }
      cr.x = nextX;
    }
    cr.phase += dt * (moveSpeed * (isPanicking ? 0.22 : 0.16));

    // Rick drop-stomping onto a critter or Lizard Person crushes/crumps it to bits!
    const isSpider = cr.kind === 'clockwork_spider';
    const stompAllowed = isSpider
      ? isFullImmortal(s) || playerDropStomping || s.player.vy > 20
      : canStomp;
    const stompTop = humanoidLizard ? cr.y - 34 : isSpider ? cr.y - 24 : cr.y - 18;
    const halfW = isSpider ? 15 : 13;
    if (
      stompAllowed &&
      cr.vy >= -25 &&
      pRight > cr.x - halfW &&
      pLeft < cr.x + halfW &&
      pBottom >= stompTop &&
      pTop <= cr.y + 4
    ) {
      crushCritter(
        s,
        ops,
        cr,
        cr.kind === 'glow_grub' ? 'SQUISH!' : 'CRUMPED!',
        humanoidLizard ? 60 : isSpider ? 80 : 40
      );
      if (s.controls.up && s.player.vy > 0) {
        s.player.vy = -310;
        s.player.grounded = false;
      }
    }
  }

  updateLizardProjectiles(s, ops, dt);
}
