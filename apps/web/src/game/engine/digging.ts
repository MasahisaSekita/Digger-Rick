import { soundFx, type DigMaterial } from '../audio';
import {
  DIG_COOLDOWN,
  ENLIGHTENED_DURATION,
  GOLD_RUSH_CLUTCH_EXTEND,
  GOLD_RUSH_CLUTCH_WINDOW,
  GOLD_RUSH_COFFIN_CHARGE,
  GOLD_RUSH_DURATION,
  GOLD_RUSH_GOLD_TEETH_CHARGE,
  GOLD_RUSH_LOOT_CHARGE,
  GRID_COLS,
  LOOT_ROOM_BUFF_INFO,
  LOOT_ROOM_BUFF_TYPES,
  LOOT_ROOM_ENLIGHTENED_DURATION,
  LOOT_ROOM_TURBO_DURATION,
  MAX_ENLIGHTENED_CHAIN,
  MAX_EXTRA_LIVES,
  MAX_STORED_FLARES,
  MOONSHINE_DURATION,
  NAUSEA_DURATION,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  POWER_BRUSH_RADIUS,
  POWER_SWEEP_RADIUS,
  SHARP_EDGE_DURATION,
  SHOVEL_REACH,
  SUB_RES,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
  TNT_FUSE_DURATION,
  VAULT_CHEST_GOLD_RUSH_CHARGE,
  VAULT_CHEST_SCORE,
  getEnlightenedChainTier,
} from '../constants';
import {
  carveSubMaskSweep,
  isBrushCarvableTile,
  isDestructibleTile,
  isEarthTileType,
  isPointInShovelSweep,
  isSolidTile,
} from '../generator';
import { getDecorParticleColor, isDestructibleEmptyDecor } from '../tileDecor';
import type { AimTarget, PickupTileType, Tile } from '../types';
import {
  type EngineOps,
  type EngineState,
  MAX_PARTICLES,
  addFloatingText,
  colorForTile,
  isEnlightenedActive,
  isFullImmortal,
  isPickupTileType,
  materialForTile,
  quantize4WayDirection,
  spawnParticles,
} from './state';
import { dischargeSpiderShock } from './critters';
import { isPointNearDigworm, killDigworm } from './worms';

export function updateKeyboardAimAngle(s: EngineState): void {
  const moveDir = (s.controls.right ? 1 : 0) - (s.controls.left ? 1 : 0);
  if (s.controls.down && moveDir !== 0) {
    s.player.aimAngle = moveDir > 0 ? Math.PI * 0.25 : Math.PI * 0.75;
  } else if (s.controls.down) {
    s.player.aimAngle = Math.PI * 0.5;
  } else if (moveDir < 0) {
    s.player.aimAngle = Math.PI;
  } else if (moveDir > 0) {
    s.player.aimAngle = 0;
  } else {
    s.player.aimAngle = Math.PI * 0.5;
  }
}

export function canBreachSolids(s: EngineState): boolean {
  return (
    s.goldRushTimer > 0 ||
    s.turboDigTimer > 0 ||
    (s.moonshineTimer > 0 && s.sharpEdgeTimer > 0)
  );
}

export function canDigTile(s: EngineState, type: Tile['type']): boolean {
  if (isDestructibleTile(type)) return true;
  return canBreachSolids(s) && isSolidTile(type);
}

export function isTargetableTile(s: EngineState, tile: Tile | undefined): boolean {
  if (!tile) return false;
  return canDigTile(s, tile.type) || isDestructibleEmptyDecor(tile.decor);
}

export function computeAimTarget(s: EngineState): AimTarget | null {
  const px = s.player.x + PLAYER_WIDTH / 2;
  const py = s.player.y + PLAYER_HEIGHT / 2;
  const radius = POWER_BRUSH_RADIUS;

  if (s.touchStick.active) {
    const dx = s.touchStick.currentX - s.touchStick.anchorX;
    const dy = s.touchStick.currentY - s.touchStick.anchorY;
    const dist = Math.hypot(dx, dy);
    const isDigging = dist >= 10;
    const angle = isDigging ? Math.atan2(dy, dx) : s.player.aimAngle;
    if (isDigging) {
      s.player.aimAngle = angle;
    }
    const brushX = Math.max(8, Math.min(PLAYFIELD_WIDTH - 8, px + Math.cos(angle) * 28));
    const brushY = Math.max(8, py + Math.sin(angle) * 28);
    const row = Math.max(0, Math.floor(brushY / TILE_SIZE));
    const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(brushX / TILE_SIZE)));
    const tile = s.rows[row]?.[col];

    return {
      brushX,
      brushY,
      radius,
      row,
      col,
      isDigging,
      isDestructible: isTargetableTile(s, tile),
      inRange: true,
    };
  }

  if (s.controlMode === 'keyboard') {
    updateKeyboardAimAngle(s);
    const angle = s.player.aimAngle;
    const brushX = Math.max(8, Math.min(PLAYFIELD_WIDTH - 8, px + Math.cos(angle) * 28));
    const brushY = Math.max(8, py + Math.sin(angle) * 28);
    const row = Math.max(0, Math.floor(brushY / TILE_SIZE));
    const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(brushX / TILE_SIZE)));
    const tile = s.rows[row]?.[col];
    const isDigging =
      s.controls.down ||
      s.controls.left ||
      s.controls.right ||
      s.controls.powerDig;

    return {
      brushX,
      brushY,
      radius,
      row,
      col,
      isDigging,
      isDestructible: isTargetableTile(s, tile),
      inRange: true,
    };
  }

  if (!s.pointer.active) return null;

  const worldX = s.pointer.canvasX + s.cameraX;
  const worldY = s.pointer.canvasY + s.cameraY;

  const dx = worldX - px;
  const dy = worldY - py;
  const angle = Math.atan2(dy, dx);
  s.player.aimAngle = angle;

  const dist = Math.hypot(dx, dy);
  const clampedDist = Math.min(SHOVEL_REACH, Math.max(14, dist));
  const brushX = Math.max(8, Math.min(PLAYFIELD_WIDTH - 8, px + Math.cos(angle) * clampedDist));
  const brushY = Math.max(8, py + Math.sin(angle) * clampedDist);

  const row = Math.max(0, Math.floor(brushY / TILE_SIZE));
  const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(brushX / TILE_SIZE)));
  const tile = s.rows[row]?.[col];

  return {
    brushX,
    brushY,
    radius,
    row,
    col,
    isDigging: s.pointer.down,
    isDestructible: isTargetableTile(s, tile),
    inRange: true,
  };
}

export function handleDigging(s: EngineState, ops: EngineOps, _dt: number): void {
  if (s.shockTimer > 0) return;
  const aimTarget = computeAimTarget(s);
  if (s.digCooldown > 0) return;

  const isMousePower = s.controlMode === 'mouse_keyboard' && s.pointer.powerQueued;
  const isKeyPower = s.powerQueued || s.controls.powerDig;
  const isPower = isMousePower || isKeyPower;
  s.powerQueued = false;
  s.pointer.powerQueued = false;

  const isSuperTrip = isEnlightenedActive(s);
  const hasMoonshineSpeed = s.moonshineTimer > 0;
  const hasTurbo = s.turboDigTimer > 0;
  const damage = hasTurbo ? 4 : s.sharpEdgeTimer > 0 ? 3 : 2;
  const baseCooldown = hasTurbo ? 0.055 : s.sharpEdgeTimer > 0 ? 0.09 : DIG_COOLDOWN;
  const cooldown = isSuperTrip
    ? baseCooldown * 0.6
    : hasMoonshineSpeed
    ? baseCooldown * 0.72
    : baseCooldown;
  const radius = POWER_BRUSH_RADIUS;

  // 0. Touch-drag or mouse hold-click directional carving (always clamped to shovel reach around Rick)
  let didSwingInAir = false;
  const isTouchDig = s.touchStick.active && aimTarget?.isDigging;
  if (
    aimTarget &&
    (isTouchDig ||
      (s.controlMode === 'mouse_keyboard' && (s.pointer.down || isMousePower)))
  ) {
    s.player.facing =
      aimTarget.brushX >= s.player.x + PLAYER_WIDTH / 2 ? 1 : -1;
    if (carveBrushAt(s, ops, aimTarget.brushX, aimTarget.brushY, radius, damage, isPower, cooldown)) {
      return;
    }
    didSwingInAir = true;
  }

  // 1. Keyboard directional digging: Down, Left, Right, Diagonal (S+A/D), or Space Power Strike
  const px = s.player.x + PLAYER_WIDTH / 2;
  const py = s.player.y + PLAYER_HEIGHT / 2;

  if (s.controls.down || s.controls.left || s.controls.right || isKeyPower) {
    if (s.controlMode === 'keyboard' || !s.pointer.active) {
      updateKeyboardAimAngle(s);
    }
    const bx = Math.max(8, Math.min(PLAYFIELD_WIDTH - 8, px + Math.cos(s.player.aimAngle) * 28));
    const by = Math.max(8, py + Math.sin(s.player.aimAngle) * 28);
    if (carveBrushAt(s, ops, bx, by, radius, damage, isPower, cooldown)) {
      return;
    }
    // Only play empty-air swing sound/animation on explicit downward/power swings (avoid spam while walking)
    if (s.controls.down || isKeyPower) {
      didSwingInAir = true;
    }
  }

  if (didSwingInAir) {
    s.digCooldown = cooldown;
    s.player.digSwingTimer = 0.17;
    soundFx.playSwing(isPower, s.sharpEdgeTimer > 0);
  }
}

export function carveBrushAt(s: EngineState, ops: EngineOps, brushX: number,
  brushY: number,
  radius: number,
  damage: number,
  isPower: boolean,
  cooldown: number): boolean {
  const px = s.player.x + PLAYER_WIDTH / 2;
  const py = s.player.y + PLAYER_HEIGHT / 2;
  const sweepRadius = POWER_SWEEP_RADIUS;
  const aimAngle = s.player.aimAngle;

  const minRow = Math.max(
    0,
    Math.floor(Math.min(brushY - radius, py - sweepRadius) / TILE_SIZE)
  );
  const maxRow = Math.min(
    s.rows.length - 1,
    Math.floor(Math.max(brushY + radius, py + sweepRadius) / TILE_SIZE)
  );
  const minCol = Math.max(
    0,
    Math.floor(Math.min(brushX - radius, px - sweepRadius) / TILE_SIZE)
  );
  const maxCol = Math.min(
    GRID_COLS - 1,
    Math.floor(Math.max(brushX + radius, px + sweepRadius) / TILE_SIZE)
  );

  let hitAnything = false;
  let totalCarvedSubCells = 0;
  let hitDiscreteProp: { row: number; col: number; distSq: number } | null = null;
  let hitIndestructible = false;
  let primaryMaterial: DigMaterial = 'dirt';
  let primaryColor = '#6b4c35';

  const maxPropReach = SHOVEL_REACH + TILE_SIZE * 0.7;
  const maxBrushPropDist = radius + TILE_SIZE * 0.45;
  const aimCos = Math.cos(aimAngle);
  const aimSin = Math.sin(aimAngle);

  // Check if Rick's shovel/drill strike hits any Digworm or Clockwork Spider in range
  for (let wi = s.digworms.length - 1; wi >= 0; wi--) {
    const worm = s.digworms[wi];
    if (isPointNearDigworm(worm, brushX, brushY, radius + 8)) {
      if (isFullImmortal(s)) {
        killDigworm(
          s,
          ops,
          worm,
          isEnlightenedActive(s) ? 'DRILLED!' : 'SHREDDED!',
          160
        );
        hitAnything = true;
      } else if (worm.clangCooldown <= 0) {
        worm.clangCooldown = 0.55;
        hitIndestructible = true;
        addFloatingText(s, worm.x, worm.y - 22, 'ARMORED! USE TNT / ENLIGHTENED', '#fda4af');
      }
    }
  }
  for (let ci = s.critters.length - 1; ci >= 0; ci--) {
    const cr = s.critters[ci];
    if (!cr || cr.squishedTimer !== undefined) continue;
    if (cr.kind === 'clockwork_spider') {
      if (Math.hypot(cr.x - brushX, cr.y - 12 - brushY) <= radius + 14) {
        if (isFullImmortal(s)) {
          ops.crushCritter(cr, isEnlightenedActive(s) ? 'DRILLED!' : 'SHREDDED!', 100);
          hitAnything = true;
        } else {
          hitIndestructible = true;
          if ((cr.shotCooldown ?? 0) <= 0 && s.shockTimer <= 0) {
            dischargeSpiderShock(s, ops, cr);
          }
        }
      }
    } else if (cr.kind === 'bile_spider') {
      if (Math.hypot(cr.x - brushX, cr.y - brushY) <= radius + 15) {
        if (isFullImmortal(s)) {
          ops.detonateBileSac(
            cr,
            isEnlightenedActive(s) ? 'DRILLED!' : 'SHREDDED!',
            150,
            false,
            0
          );
          hitAnything = true;
        } else if ((cr.clangCooldown ?? 0) <= 0) {
          cr.clangCooldown = 0.5;
          cr.wallAlerted = true;
          hitIndestructible = true;
          addFloatingText(s, cr.x, cr.y - 24, 'VOLATILE! USE TNT / ENLIGHTENED', '#facc15');
        }
      }
    }
  }

  for (let r = minRow; r <= maxRow; r++) {
    const row = s.rows[r];
    if (!row) continue;

    for (let c = minCol; c <= maxCol; c++) {
      const tile = row[c];
      if (!tile) continue;

      // Allow striking a Bore Charge directly with the shovel/jackhammer to launch it in that direction
      if (tile.type === 'bore_bomb') {
        const propCx = c * TILE_SIZE + TILE_SIZE / 2;
        const propCy = r * TILE_SIZE + TILE_SIZE / 2;
        if (Math.hypot(propCx - brushX, propCy - brushY) <= radius + 16) {
          const isGolden = Boolean(tile.goldRushBonus) || s.goldRushTimer > 0;
          row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
          const { dirRow, dirCol } = quantize4WayDirection(propCx - px, propCy - py);
          ops.detonateBoreBomb(r, c, isGolden, 0, dirRow, dirCol);
          s.digCooldown = cooldown;
          s.player.digSwingTimer = 0.17;
          return true;
        }
        continue;
      }

      // Allow digging/breaking any floor-sitting gag artifact/formation (Saddam, Vesuvius ash cast, skeleton hand)
      if (isDestructibleEmptyDecor(tile.decor)) {
        const propCx = c * TILE_SIZE + TILE_SIZE / 2;
        const propCy = r * TILE_SIZE + TILE_SIZE * 0.72;
        if (Math.hypot(propCx - brushX, propCy - brushY) <= radius + 14) {
          const debColor = getDecorParticleColor(tile.decor);
          hitAnything = true;
          primaryMaterial = 'stone';
          primaryColor = debColor;
          tile.hp = Math.max(0, tile.hp - damage);
          if (tile.hp <= 0) {
            row[c] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
            s.obstaclesCleared++;
            s.score += 35;
            s.comboTimer = 1.65;
            spawnParticles(s, propCx, propCy, debColor, 8);
          }
        }
        continue;
      }

      if (!isSolidTile(tile.type)) continue;

      if (isBrushCarvableTile(tile.type)) {
        // Verify the brush/180-deg shovel sweep actually touches an active sub-cell
        if (
          !brushOverlapsActiveSubCell(s, 
            tile,
            r,
            c,
            brushX,
            brushY,
            radius,
            px,
            py,
            aimAngle,
            sweepRadius
          )
        ) {
          continue;
        }

        hitAnything = true;
        primaryMaterial = materialForTile(tile.type);
        primaryColor = colorForTile(tile.type);

        if (tile.hp > 0) {
          tile.hp -= damage;
        }

        if (tile.hp <= 0) {
          const carved = carveSubMaskSweep(
            tile,
            r,
            c,
            brushX,
            brushY,
            radius,
            px,
            py,
            aimAngle,
            sweepRadius
          );
          totalCarvedSubCells += carved;

          if (tile.subMask === 0) {
            breakTile(s, ops, r, c, tile);
          } else if (carved > 0) {
            const firstCarve = !tile.playerDug;
            tile.playerDug = true;
            s.score += carved * 2;
            s.comboTimer = 1.65;
            if (firstCarve && isEarthTileType(tile.type)) {
              ops.maybeUnearthCritter(r, c);
            }
            ops.collapseFloatingCoffinsInRegion(r - 1, r, c - 1, c + 1);
          }
        }
      } else if (canDigTile(s, tile.type)) {
        const propCx = c * TILE_SIZE + TILE_SIZE / 2;
        const propCy = r * TILE_SIZE + TILE_SIZE / 2;
        const relX = propCx - px;
        const relY = propCy - py;
        const brushDist = Math.hypot(propCx - brushX, propCy - brushY);
        const forwardDot = relX * aimCos + relY * aimSin;
        if (
          Math.hypot(relX, relY) <= maxPropReach &&
          brushDist <= maxBrushPropDist &&
          forwardDot >= -8
        ) {
          const dSq = brushDist * brushDist;
          if (!hitDiscreteProp || dSq < hitDiscreteProp.distSq) {
            hitDiscreteProp = { row: r, col: c, distSq: dSq };
          }
        }
      } else {
        // Only clang indestructible props inside the main brush circle
        const propCx = c * TILE_SIZE + TILE_SIZE / 2;
        const propCy = r * TILE_SIZE + TILE_SIZE / 2;
        if (Math.hypot(propCx - brushX, propCy - brushY) <= radius + TILE_SIZE * 0.45) {
          hitIndestructible = true;
          if (tile.type === 'shock_relic') {
            ops.armShockRelic(tile, r, c);
          }
        }
      }
    }
  }

  const hitPropIsDynamite =
    hitDiscreteProp !== null &&
    s.rows[hitDiscreteProp.row]?.[hitDiscreteProp.col]?.type === 'dynamite';
  const shouldSwingDiscrete =
    hitDiscreteProp !== null &&
    (totalCarvedSubCells === 0 ||
      ((canBreachSolids(s) || (isFullImmortal(s) && hitPropIsDynamite)) &&
        Math.sqrt(hitDiscreteProp.distSq) <= radius + TILE_SIZE * 0.4));

  if (hitAnything) {
    s.digCooldown = cooldown;
    s.player.digSwingTimer = 0.17;
    if (!shouldSwingDiscrete) {
      if (s.sharpEdgeTimer > 0) {
        soundFx.playJackhammer();
        s.shakeAmount = Math.max(s.shakeAmount, 2.4);
      } else {
        soundFx.playDig(primaryMaterial);
        if (primaryMaterial === 'stone' || primaryMaterial === 'root') {
          s.shakeAmount = Math.max(s.shakeAmount, 1.8);
        }
      }
    }
    spawnParticles(s, brushX, brushY, primaryColor, totalCarvedSubCells > 0 ? 7 : 4);
    if (shouldSwingDiscrete && hitDiscreteProp) {
      swingAtTile(s, ops, hitDiscreteProp.row, hitDiscreteProp.col, damage, isPower, cooldown);
    }
    return true;
  }

  if (shouldSwingDiscrete && hitDiscreteProp) {
    swingAtTile(s, ops, hitDiscreteProp.row, hitDiscreteProp.col, damage, isPower, cooldown);
    return true;
  }

  if (hitIndestructible) {
    s.digCooldown = cooldown;
    s.player.digSwingTimer = 0.17;
    soundFx.playDig('clang');
    spawnParticles(s, brushX, brushY, '#94a3b8', 5);
    if (isPower) s.shakeAmount = Math.max(s.shakeAmount, 3);
    return true;
  }

  return false;
}

export function brushOverlapsActiveSubCell(_s: EngineState, tile: Tile,
  tileRow: number,
  tileCol: number,
  brushX: number,
  brushY: number,
  radius: number,
  originX: number,
  originY: number,
  aimAngle: number,
  sweepRadius: number): boolean {
  const mask = tile.subMask ?? 0xffff;
  const baseX = tileCol * TILE_SIZE;
  const baseY = tileRow * TILE_SIZE;
  const aimCos = Math.cos(aimAngle);
  const aimSin = Math.sin(aimAngle);

  for (let sr = 0; sr < SUB_RES; sr++) {
    const cy = baseY + (sr + 0.5) * SUB_SIZE;
    for (let sc = 0; sc < SUB_RES; sc++) {
      if (((mask >> (sr * SUB_RES + sc)) & 1) === 0) continue;
      const cx = baseX + (sc + 0.5) * SUB_SIZE;
      if (
        isPointInShovelSweep(
          cx,
          cy,
          brushX,
          brushY,
          radius,
          originX,
          originY,
          aimCos,
          aimSin,
          sweepRadius
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

export function swingAtTile(s: EngineState, ops: EngineOps, row: number,
  col: number,
  damage: number,
  isPower: boolean,
  cooldown: number): void {
  const tile = s.rows[row]?.[col];
  if (!tile) return;

  s.digCooldown = cooldown;
  s.player.digSwingTimer = 0.17;

  if (!canDigTile(s, tile.type)) {
    soundFx.playDig('clang');
    spawnParticles(s, col * TILE_SIZE + TILE_SIZE / 2, row * TILE_SIZE + TILE_SIZE / 2, '#94a3b8', 5);
    if (tile.type === 'shock_relic') {
      ops.armShockRelic(tile, row, col);
    }
    if (isPower) s.shakeAmount = Math.max(s.shakeAmount, 3);
    return;
  }

  // Trigger dynamite: instant blast only during Gold Rush or Enlightened; timed fuse normally (including solo Moonshine)
  if (tile.type === 'dynamite') {
    if (isFullImmortal(s)) {
      ops.detonateDynamite(row, col, 0);
      return;
    }
    if (tile.fuseTimer === undefined) {
      tile.fuseTimer = TNT_FUSE_DURATION;
      soundFx.playFuseHiss();
      addFloatingText(s, col * TILE_SIZE + TILE_SIZE / 2, row * TILE_SIZE, 'FUSE LIT!', '#f97316');
    }
    return;
  }

  // During Gold Rush, Turbo Auger, or Moonshine + Jackhammer, Rick tears straight through pipes, bedrock & crypt bricks
  if (!isDestructibleTile(tile.type) && canBreachSolids(s)) {
    soundFx.playJackhammer();
    s.shakeAmount = Math.max(s.shakeAmount, 4.2);
    const cx = col * TILE_SIZE + TILE_SIZE / 2;
    const cy = row * TILE_SIZE + TILE_SIZE / 2;
    const breachColor =
      s.goldRushTimer > 0 ? '#fde047' : s.turboDigTimer > 0 ? '#38bdf8' : '#34d399';
    spawnParticles(s, cx, cy, breachColor, 8);
    breakTile(s, ops, row, col, tile);
    return;
  }

  tile.hp -= damage;
  if (s.sharpEdgeTimer > 0) {
    soundFx.playJackhammer();
    s.shakeAmount = Math.max(s.shakeAmount, 2.4);
  } else {
    soundFx.playDig(materialForTile(tile.type));
    if (tile.type !== 'dirt' && tile.type !== 'clay' && tile.type !== 'moss_earth') {
      s.shakeAmount = Math.max(s.shakeAmount, 2.0);
    }
  }

  const cx = col * TILE_SIZE + TILE_SIZE / 2;
  const cy = row * TILE_SIZE + TILE_SIZE / 2;
  spawnParticles(s, cx, cy, colorForTile(tile.type), isPower ? 10 : 6);

  if (tile.hp <= 0) {
    breakTile(s, ops, row, col, tile);
  } else if (tile.type === 'bile_acid') {
    ops.triggerAcidHangover(cx, cy, true);
  }
}

export function breakTile(s: EngineState, ops: EngineOps, row: number, col: number, tile: Tile): void {
  const cx = col * TILE_SIZE + TILE_SIZE / 2;
  const cy = row * TILE_SIZE + TILE_SIZE / 2;

  s.rows[row][col] = { type: 'empty', hp: 0, maxHp: 0, variant: 0, playerDug: true };
  s.obstaclesCleared++;
  s.combo = Math.min(8, s.combo + 1);
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  s.comboTimer = 1.65;

  let points = 10;
  if (tile.type === 'root') {
    points = 25;
    addFloatingText(s, cx, cy, 'ROOT SNAPPED!', '#d97706');
  } else if (tile.type === 'coffin') {
    points = 50;
    s.coffinsSmashed++;
    if (s.mobAlerted && Math.random() < 0.35) {
      ops.triggerMobBark('coffin', 'angry', 2.6);
    }
    const roll = Math.random();
    if (roll < 0.35) {
      points += 75;
      addFloatingText(s, cx, cy, 'GOLD TEETH +125', '#fbbf24');
      ops.addGoldRushCharge(GOLD_RUSH_GOLD_TEETH_CHARGE);
    } else if (roll < 0.55) {
      points += 80;
      addFloatingText(s, cx, cy, 'SPOOKED SKELETON +130', '#e2e8f0');
      ops.addGoldRushCharge(GOLD_RUSH_COFFIN_CHARGE);
    } else {
      addFloatingText(s, cx, cy, 'COFFIN SMASHED!', '#ca8a04');
      ops.addGoldRushCharge(GOLD_RUSH_COFFIN_CHARGE);
    }
  } else if (tile.type === 'rock') {
    points = 30;
  } else if (tile.type === 'moss_earth') {
    points = 25;
  } else if (tile.type === 'ruin_stone') {
    points = 35;
  } else if (tile.type === 'hellstone') {
    points = 45;
  } else if (tile.type === 'flesh_mass') {
    points = 35;
  } else if (tile.type === 'station_alloy') {
    points = 40;
  } else if (tile.type === 'tar_oil') {
    points = 50;
    ops.triggerTarBlindness(cx, cy, true);
  } else if (tile.type === 'bile_acid') {
    points = 50;
    ops.triggerAcidHangover(cx, cy, true);
  } else if (tile.type === 'boulder') {
    points = 60;
    addFloatingText(s, cx, cy, 'BEDROCK CRUSHED!', '#fde047');
  } else if (tile.type === 'pipe' || tile.type === 'steam_pipe') {
    points = 60;
    addFloatingText(s, cx, cy, 'PIPE SHREDDED!', '#fde047');
  } else if (tile.type === 'crypt_brick') {
    points = 40;
  } else if (tile.type === 'vault_brick') {
    points = 80;
  } else if (tile.type === 'vault_chest') {
    points = VAULT_CHEST_SCORE;
    soundFx.playPickup('loot');
    spawnParticles(s, cx, cy, '#fbbf24', 18);
    spawnParticles(s, cx, cy, '#fef08a', 12);
    s.shakeAmount = Math.max(s.shakeAmount, 5);
    addFloatingText(
      s,
      cx,
      cy - 10,
      `VAULT JACKPOT! +${(VAULT_CHEST_SCORE * s.combo * (s.goldRushTimer > 0 ? 2 : 1)).toLocaleString()} • +50% GOLD!`,
      '#fde047'
    );
    ops.addGoldRushCharge(VAULT_CHEST_GOLD_RUSH_CHARGE);

    const droppedBuff =
      LOOT_ROOM_BUFF_TYPES[
        Math.floor(Math.random() * LOOT_ROOM_BUFF_TYPES.length) % LOOT_ROOM_BUFF_TYPES.length
      ];
    const buffInfo = LOOT_ROOM_BUFF_INFO[droppedBuff];
    s.fallingPickups.push({
      type: droppedBuff,
      x: cx,
      y: cy,
      vx: (Math.random() - 0.5) * 30,
      vy: -115,
      rot: 0,
      vrot: (Math.random() < 0.5 ? -1 : 1) * 3.5,
      variant: 0,
    });
    spawnParticles(s, cx, cy, buffInfo.accent, 12);
    addFloatingText(s, cx, cy - 30, `${buffInfo.title} DROPPED!`, buffInfo.accent);
  }

  const rushMult = s.goldRushTimer > 0 ? 2 : 1;
  s.score += points * s.combo * rushMult;
  spawnParticles(s, cx, cy, colorForTile(tile.type), 12);

  // Trigger unstable gravel above if unsupported, or drop any freed pickup above
  const above = s.rows[row - 1]?.[col];
  if (above && above.type === 'gravel' && above.fuseTimer === undefined) {
    above.fuseTimer = 0.45;
  } else if (above && isPickupTileType(above.type)) {
    ops.releaseUnsupportedPickupsInRegion(row - 1, row - 1, col, col, false);
  }

  // Occasionally unearth a startled burrowing critter from freshly dug earth!
  if (!tile.playerDug && isEarthTileType(tile.type)) {
    ops.maybeUnearthCritter(row, col);
  }

  ops.collapseFloatingCoffinsInRegion(row - 1, row + 1, col - 1, col + 1);
}

function sealCheckpointRoom(
  s: EngineState,
  checkpointRoom: number,
  pickupX: number,
  pickupY: number
): void {
  if (s.sealedCheckpointRooms.has(checkpointRoom)) return;
  s.sealedCheckpointRooms.add(checkpointRoom);
  const pickupRow = Math.floor(pickupY / TILE_SIZE);
  const roomRow = SURFACE_GROUND_ROW - 1 + checkpointRoom;
  const rStart = Math.max(0, Math.min(pickupRow, roomRow) - 8);
  const rEnd = Math.min(s.rows.length - 1, Math.max(pickupRow, roomRow) + 8);
  for (let r = rStart; r <= rEnd; r++) {
    const row = s.rows[r];
    if (!row) continue;
    for (let c = 0; c < row.length; c++) {
      const t = row[c];
      if (t && t.type === 'escape_hatch' && t.checkpointRoom === checkpointRoom && !t.triggered) {
        t.triggered = true;
        const hx = c * TILE_SIZE + TILE_SIZE / 2;
        const hy = r * TILE_SIZE + TILE_SIZE / 2;
        spawnParticles(s, hx, hy, '#64748b', 10);
        addFloatingText(s, hx, hy - 14, 'EXIT SEALED!', '#f87171');
      }
    }
  }
  s.nearEscapeHatch = false;
  addFloatingText(s, pickupX, pickupY - 30, 'HATCH LOCKED — KEEP DIGGING!', '#fbbf24');
}

export function collectPickup(s: EngineState, ops: EngineOps, type: PickupTileType,
  worldX: number,
  worldY: number,
  gridRow: number,
  gridCol: number,
  isGolden: boolean,
  checkpointRoom?: number): void {
  if (checkpointRoom !== undefined) {
    sealCheckpointRoom(s, checkpointRoom, worldX, worldY);
  }
  if (type === 'loot') {
    const rushMult = s.goldRushTimer > 0 ? 2 : 1;
    const gain = 100 * s.combo * rushMult;
    s.score += gain;
    soundFx.playPickup('loot');

    let clutchLabel = '';
    if (s.goldRushTimer > 0 && s.goldRushTimer < GOLD_RUSH_CLUTCH_WINDOW) {
      const nextTimer = Math.min(
        GOLD_RUSH_CLUTCH_WINDOW,
        s.goldRushTimer + GOLD_RUSH_CLUTCH_EXTEND
      );
      const added = nextTimer - s.goldRushTimer;
      if (added > 0.001) {
        s.goldRushTimer = nextTimer;
        s.sharpEdgeTimer = Math.max(s.sharpEdgeTimer, nextTimer);
        clutchLabel = ` +${added.toFixed(1)}s`;
        spawnParticles(s, worldX, worldY, '#fde047', 6);
      }
    }

    addFloatingText(s, worldX, worldY - 12, `+${gain}${clutchLabel}`, '#fbbf24');
    ops.addGoldRushCharge(GOLD_RUSH_LOOT_CHARGE);
  } else if (type === 'sharp_edge') {
    s.sharpEdgeTimer = Math.max(s.sharpEdgeTimer, SHARP_EDGE_DURATION);
    soundFx.playPickup('buff');
    addFloatingText(s, worldX, worldY - 12, 'JACKHAMMER!', '#fb923c');
  } else if (type === 'lantern_flare') {
    if (s.storedFlares < MAX_STORED_FLARES) {
      s.storedFlares++;
      soundFx.playPickup('flare');
      spawnParticles(s, worldX, worldY, '#fb923c', 8);
      addFloatingText(s, 
        worldX,
        worldY - 12,
        `FLARE STORED (${s.storedFlares}/${MAX_STORED_FLARES})`,
        '#fdba74'
      );
      ops.emitHud();
    } else {
      ops.launchFlare(worldX, worldY, 'MAX FLARES! FLARE AWAY!');
    }
  } else if (type === 'bore_bomb') {
    const px = s.player.x + PLAYER_WIDTH / 2;
    const py = s.player.y + PLAYER_HEIGHT / 2;
    const dx = worldX - px;
    const dy = worldY - py;
    const { dirRow, dirCol } =
      Math.hypot(dx, dy) >= 4
        ? quantize4WayDirection(dx, dy)
        : quantize4WayDirection(Math.cos(s.player.aimAngle), Math.sin(s.player.aimAngle));
    ops.detonateBoreBomb(gridRow, gridCol, isGolden, 0, dirRow, dirCol);
  } else if (type === 'moonshine') {
    if (s.hangoverTimer > 0 && !isEnlightenedActive(s)) {
      triggerHangoverPuke(s, ops, worldX, worldY);
      return;
    }
    const wasEnlightened = isEnlightenedActive(s);
    const hadNausea = s.nauseaTimer > 0 || wasEnlightened;
    const combinedDuration = hadNausea
      ? Math.max(s.moonshineTimer, s.nauseaTimer, ENLIGHTENED_DURATION)
      : Math.max(s.moonshineTimer, MOONSHINE_DURATION);
    s.moonshineTimer = combinedDuration;
    soundFx.playMoonshine();
    spawnParticles(s, worldX, worldY, '#34d399', 14);
    if (hadNausea) {
      s.suspicion = 0;
      s.nauseaTimer = combinedDuration;
      s.enlightenedActive = true;
      handleEnlightenedFusionOrChain(s, ops, worldX, worldY, 'moonshine', wasEnlightened);
    } else {
      s.moonshineGrace = true;
      addFloatingText(s, 
        worldX,
        worldY - 14,
        'MOONSHINE! FAST DIG + 1-HIT GRACE!',
        '#34d399'
      );
    }
  } else if (type === 'mushroom') {
    if (s.hangoverTimer > 0 && !isEnlightenedActive(s)) {
      triggerHangoverPuke(s, ops, worldX, worldY);
      return;
    }
    soundFx.playMushroomNausea();
    spawnParticles(s, worldX, worldY, '#a3e635', 10);
    spawnParticles(s, worldX, worldY, '#a855f7', 8);
    const wasEnlightened = isEnlightenedActive(s);
    if (s.moonshineTimer > 0 || wasEnlightened) {
      // Eternal Enlightened state: picking up either mushroom or moonshine refreshes both timers
      const tripDuration = Math.max(s.moonshineTimer, s.nauseaTimer, ENLIGHTENED_DURATION);
      s.moonshineTimer = tripDuration;
      s.nauseaTimer = tripDuration;
      s.enlightenedActive = true;
      handleEnlightenedFusionOrChain(s, ops, worldX, worldY, 'mushroom', wasEnlightened);
    } else {
      s.nauseaTimer = Math.max(s.nauseaTimer, NAUSEA_DURATION);
      addFloatingText(s, 
        worldX,
        worldY - 14,
        'GROGGY SPORES! NAUSEA!',
        '#a3e635'
      );
    }
  } else if (type === 'extra_life') {
    const info = LOOT_ROOM_BUFF_INFO.extra_life;
    soundFx.playCheckpoint();
    spawnParticles(s, worldX, worldY, info.accent, 16);
    if (s.extraLives < MAX_EXTRA_LIVES) {
      s.extraLives += 1;
      addFloatingText(
        s,
        worldX,
        worldY - 14,
        `+1 EXTRA LIFE! (${s.extraLives}/${MAX_EXTRA_LIVES})`,
        info.accent
      );
    } else {
      s.score += 2500;
      if (s.storedFlares < MAX_STORED_FLARES) {
        s.storedFlares += 1;
      }
      addFloatingText(s, worldX, worldY - 14, 'MAX 2 LIVES! +2,500 GOLD RESERVE!', '#fde047');
    }
    ops.emitHud();
  } else if (type === 'turbo_drill') {
    const info = LOOT_ROOM_BUFF_INFO.turbo_drill;
    s.turboDigTimer = Math.max(s.turboDigTimer, LOOT_ROOM_TURBO_DURATION);
    s.sharpEdgeTimer = Math.max(s.sharpEdgeTimer, LOOT_ROOM_TURBO_DURATION);
    soundFx.playPickup('buff');
    spawnParticles(s, worldX, worldY, info.accent, 16);
    addFloatingText(s, worldX, worldY - 14, `${info.title}! ${LOOT_ROOM_TURBO_DURATION}s`, info.accent);
    ops.emitHud();
  } else if (type === 'astral_flask') {
    const info = LOOT_ROOM_BUFF_INFO.astral_flask;
    const wasEnlightened = isEnlightenedActive(s);
    s.hangoverTimer = 0;
    s.suspicion = 0;
    const nextDuration = Math.max(
      s.moonshineTimer,
      s.nauseaTimer,
      LOOT_ROOM_ENLIGHTENED_DURATION
    );
    s.moonshineTimer = nextDuration;
    s.nauseaTimer = nextDuration;
    s.enlightenedActive = true;
    soundFx.playMoonshine();
    spawnParticles(s, worldX, worldY, info.accent, 16);
    handleEnlightenedFusionOrChain(s, ops, worldX, worldY, 'moonshine', wasEnlightened);
    ops.emitHud();
  } else if (type === 'flare_pack') {
    const info = LOOT_ROOM_BUFF_INFO.flare_pack;
    const prevFlares = s.storedFlares;
    s.storedFlares = MAX_STORED_FLARES;
    s.sharpEdgeTimer = Math.max(s.sharpEdgeTimer, SHARP_EDGE_DURATION);
    if (prevFlares >= MAX_STORED_FLARES) {
      s.score += 1000;
    }
    soundFx.playPickup('flare');
    spawnParticles(s, worldX, worldY, info.accent, 16);
    if (s.goldRushTimer > 0) {
      s.goldRushTimer = Math.max(s.goldRushTimer, GOLD_RUSH_DURATION);
      addFloatingText(s, worldX, worldY - 14, 'EQUIPMENT CACHE! +DRILL +GOLD RUSH!', info.accent);
    } else if (s.goldRushCharge >= 100) {
      s.score += 1500;
      addFloatingText(s, worldX, worldY - 14, 'EQUIPMENT CACHE! +DRILL +1,500 GOLD!', info.accent);
    } else {
      addFloatingText(s, worldX, worldY - 14, 'EQUIPMENT CACHE! +DRILL +GOLD BAR!', info.accent);
      ops.addGoldRushCharge(100);
    }
    ops.emitHud();
  }
}

export function triggerHangoverPuke(s: EngineState, ops: EngineOps, worldX: number, worldY: number): void {
  s.pukeTimer = 0.85;
  s.shakeAmount = Math.max(s.shakeAmount, 3);
  soundFx.playPuke();
  ops.emitHud();

  const mouthX = s.player.x + PLAYER_WIDTH / 2 + s.player.facing * 9;
  const mouthY = s.player.y + PLAYER_HEIGHT / 2 - 4;
  for (let i = 0; i < 16; i++) {
    if (s.particles.length >= MAX_PARTICLES) break;
    const forward = 70 + Math.random() * 140;
    const life = 0.35 + Math.random() * 0.35;
    s.particles.push({
      x: mouthX,
      y: mouthY,
      vx: s.player.facing * forward + (Math.random() - 0.5) * 35,
      vy: -20 + Math.random() * 75,
      life,
      maxLife: life,
      color: i % 3 === 0 ? '#65a30d' : i % 3 === 1 ? '#84cc16' : '#a16207',
      size: 3 + Math.random() * 4.5,
    });
  }

  addFloatingText(s, worldX, worldY - 14, 'BLEGH!! (NO EFFECT)', '#84cc16');
}

export function handleEnlightenedFusionOrChain(s: EngineState, ops: EngineOps, worldX: number,
  worldY: number,
  source: 'moonshine' | 'mushroom',
  alreadyCombined: boolean): void {
  if (!alreadyCombined) {
    s.enlightenedChain = 1;
    soundFx.playEnlightened();
    soundFx.updateStreakChoir(1);
    ops.emitHud();
    spawnParticles(s, worldX, worldY, source === 'moonshine' ? '#e879f9' : '#38bdf8', 10);
    addFloatingText(s, 
      worldX,
      worldY - 14,
      source === 'moonshine' ? 'MOONSHINE + SHROOMS! ENLIGHTENED!' : 'SHROOMS + BOOZE! ENLIGHTENED!',
      source === 'moonshine' ? '#f472b6' : '#e879f9'
    );
    if (s.goldRushTimer <= 0 && s.goldRushCharge >= 100 && isEnlightenedActive(s)) {
      ops.activateGoldRush();
    }
    return;
  }

  const prevChain = s.enlightenedChain;
  s.enlightenedChain = Math.min(
    MAX_ENLIGHTENED_CHAIN,
    Math.max(2, prevChain + 1)
  );
  const tier = getEnlightenedChainTier(s.enlightenedChain);
  const rushMult = s.goldRushTimer > 0 ? 2 : 1;
  const bonus = tier.bonus * rushMult;
  s.score += bonus;

  if (s.enlightenedChain > prevChain) {
    soundFx.playEnlightenedChain(s.enlightenedChain);
    soundFx.updateStreakChoir(s.enlightenedChain);
  } else {
    soundFx.playEnlightened();
  }
  ops.emitHud();
  spawnParticles(s, worldX, worldY, tier.color, 14);
  if (s.enlightenedChain >= 4) {
    spawnParticles(s, worldX, worldY, '#ffffff', 8);
  }
  addFloatingText(s, worldX, worldY - 16, `${tier.label} +${bonus}`, tier.color);
  if (s.goldRushTimer <= 0 && s.goldRushCharge >= 100 && isEnlightenedActive(s)) {
    ops.activateGoldRush();
  }
}
