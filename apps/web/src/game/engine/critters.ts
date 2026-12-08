import { soundFx } from '../audio';
import {
  CHECKPOINT_INTERVAL_ROWS,
  GRAVITY,
  GRID_COLS,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
} from '../constants';
import { isSolidTile, isSubCellSolid } from '../generator';
import type { Critter, CritterKind, StratumId, Tile } from '../types';
import {
  type EngineOps,
  type EngineState,
  addFloatingText,
  isBoxOverlappingSubCells,
  isEnlightenedActive,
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
      const spawnChance =
        stratum === 'hollow_earth' && spanLen >= 4 ? 0.36 : spanLen >= 4 ? 0.3 : 0.24;

      for (let sc = spanStart; sc < c; sc++) {
        if (s.critters.length >= MAX_CRITTERS) break;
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

    // Lizard Men panic & flee away when they face Digger Rick on the same horizontal Y axis
    const humanoidLizard = isHumanoidLizard(cr.kind);
    const dxToPlayer = pCx - cr.x;
    const sameYAxis = Math.abs(cr.y - 18 - pCy) <= TILE_SIZE * 0.9;
    if (humanoidLizard) {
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
    }

    const isPanicking = (cr.panicTimer ?? 0) > 0;
    const moveSpeed = isPanicking ? cr.speed * 2.35 : cr.speed;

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
    const stompTop = humanoidLizard ? cr.y - 34 : cr.y - 18;
    if (
      canStomp &&
      cr.vy >= -25 &&
      pRight > cr.x - 13 &&
      pLeft < cr.x + 13 &&
      pBottom >= stompTop &&
      pTop <= cr.y + 4
    ) {
      crushCritter(
        s,
        ops,
        cr,
        cr.kind === 'glow_grub' ? 'SQUISH!' : 'CRUMPED!',
        humanoidLizard ? 60 : 40
      );
      if (s.controls.up && s.player.vy > 0) {
        s.player.vy = -310;
        s.player.grounded = false;
      }
    }
  }
}
