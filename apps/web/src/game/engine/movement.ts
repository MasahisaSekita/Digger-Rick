import { soundFx } from '../audio';
import {
  CANVAS_WIDTH,
  CHECKPOINT_INTERVAL_ROWS,
  DEPTH_BAR_WIDTH,
  GRAVITY,
  JUMP_VELOCITY,
  MAX_FALL_SPEED,
  MOVE_SPEED,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
} from '../constants';
import { isSubCellSolid } from '../generator';
import { type EngineOps, type EngineState, addFloatingText, spawnParticles } from './state';

export function computeTargetCameraX(s: EngineState): number {
  const viewCenterX = DEPTH_BAR_WIDTH + (CANVAS_WIDTH - DEPTH_BAR_WIDTH) / 2;
  const minCamX = -DEPTH_BAR_WIDTH - 14;
  const maxCamX = PLAYFIELD_WIDTH - CANVAS_WIDTH + 14;
  const desired = s.player.x + PLAYER_WIDTH / 2 - viewCenterX;
  return Math.max(minCamX, Math.min(maxCamX, desired));
}

export function updatePlayerMovement(s: EngineState, ops: EngineOps, dt: number): void {
  if (s.shockTimer > 0) {
    s.player.vx = 0;
    s.player.vy = 0;
    s.jumpQueued = false;
    s.knockbackVx = 0;
    return;
  }

  let moveDir = 0;
  if (s.controls.left) moveDir -= 1;
  if (s.controls.right) moveDir += 1;

  // Move smoothly toward the clicked/held direction or touch-drag virtual stick
  if (moveDir === 0 && s.touchStick.active) {
    const dx = s.touchStick.currentX - s.touchStick.anchorX;
    const dy = s.touchStick.currentY - s.touchStick.anchorY;
    const dist = Math.hypot(dx, dy);
    if (Math.abs(dx) > 12) {
      moveDir = Math.sign(dx) * Math.min(1, (Math.abs(dx) - 12) / 34);
    }
    if (dy < -26 && dist >= 26 && Math.abs(dy) > Math.abs(dx) * 0.72) {
      if (!s.touchStick.jumpTriggered) {
        s.jumpQueued = true;
        s.touchStick.jumpTriggered = true;
      }
    } else if (dy > -14) {
      s.touchStick.jumpTriggered = false;
    }
  } else if (
    s.controlMode === 'mouse_keyboard' &&
    moveDir === 0 &&
    s.pointer.active &&
    (s.pointer.down || s.pointer.moveImpulseTimer > 0)
  ) {
    const px = s.player.x + PLAYER_WIDTH / 2;
    const worldX = s.pointer.canvasX + s.cameraX;
    const dx = worldX - px;
    if (Math.abs(dx) > 6) {
      moveDir = Math.sign(dx) * Math.min(1, Math.abs(dx) / 14);
    }
  }

  if (moveDir !== 0) {
    s.player.facing = moveDir > 0 ? 1 : -1;
  }

  // Update default keyboard aim angle when neither touch-drag nor pointer steers it
  if (!s.touchStick.active && (s.controlMode === 'keyboard' || !s.pointer.active)) {
    ops.updateKeyboardAimAngle();
  }

  s.player.vx = moveDir * MOVE_SPEED + s.knockbackVx;
  if (moveDir !== 0 && s.player.grounded) {
    s.player.walkPhase += dt;
  }

  // Coyote time & jump
  if (s.player.grounded) {
    s.coyoteTimer = 0.09;
  } else if (s.coyoteTimer > 0) {
    s.coyoteTimer -= dt;
  }

  if (s.jumpQueued) {
    s.jumpQueued = false;
    if (s.coyoteTimer > 0) {
      s.player.vy = JUMP_VELOCITY;
      s.player.grounded = false;
      s.coyoteTimer = 0;
      soundFx.playJump();
    }
  }

  // Gravity (uncapped falling acceleration during Gold Rush for fast chain-detonation drops)
  if (s.goldRushTimer > 0) {
    s.player.vy += GRAVITY * dt;
  } else {
    s.player.vy = Math.min(MAX_FALL_SPEED, s.player.vy + GRAVITY * dt);
  }

  // Horizontal step + collision
  s.player.x += s.player.vx * dt;
  s.player.x = Math.max(0, Math.min(PLAYFIELD_WIDTH - PLAYER_WIDTH, s.player.x));
  resolveHorizontalCollisions(s);

  // Vertical step + collision (sub-stepped so high-speed Gold Rush drops never tunnel through 13px sub-cells)
  const wasGrounded = s.player.grounded;
  const impactSpeed = s.player.vy;
  const totalDy = s.player.vy * dt;
  const maxStep = SUB_SIZE * 0.75;
  const steps = Math.max(1, Math.ceil(Math.abs(totalDy) / maxStep));
  const stepDy = totalDy / steps;

  for (let stepIdx = 0; stepIdx < steps; stepIdx++) {
    s.player.y += stepDy;
    if (s.player.y < 0) {
      s.player.y = 0;
      s.player.vy = 0;
      break;
    }
    resolveVerticalCollisions(s);
    if (steps > 1) {
      ops.checkTileOverlaps();
    }
    if (s.player.grounded || s.player.vy === 0 || (stepDy > 0 && s.player.vy < 0)) {
      break;
    }
  }

  // Landing thump after falls (subtle on normal landings, heavy shockwave on Gold Rush drops)
  if (!wasGrounded && s.player.grounded && impactSpeed > 180) {
    if (impactSpeed > MAX_FALL_SPEED + 120) {
      const thump = Math.min(6.5, 2 + (impactSpeed - MAX_FALL_SPEED) / 140);
      s.shakeAmount = Math.max(s.shakeAmount, thump);
      soundFx.playLand(true);
      soundFx.playDig('stone');
      spawnParticles(s, 
        s.player.x + PLAYER_WIDTH / 2,
        s.player.y + PLAYER_HEIGHT,
        '#fde047',
        10
      );
    } else if (impactSpeed > 260) {
      soundFx.playLand(false);
    }
  }

  // Depth tracking & checkpoint milestone check
  const currentRow = Math.max(0, Math.floor((s.player.y + PLAYER_HEIGHT / 2) / TILE_SIZE));
  if (currentRow > s.maxDepthRow) {
    const gained = currentRow - s.maxDepthRow;
    s.maxDepthRow = currentRow;
    s.score += gained * 5;
    s.surfaceLoiterTimer = Math.max(0, s.surfaceLoiterTimer - gained * 2.5);

    const depthRow = Math.max(0, currentRow - (SURFACE_GROUND_ROW - 1));
    if (s.initialBestDepth >= 20 && !s.passedBestDepth && depthRow > s.initialBestDepth) {
      s.passedBestDepth = true;
      s.score += 300;
      soundFx.playCheckpoint();
      spawnParticles(s, 
        s.player.x + PLAYER_WIDTH / 2,
        s.player.y - 6,
        '#fde047',
        22
      );
      addFloatingText(s, 
        s.player.x + PLAYER_WIDTH / 2,
        s.player.y - 26,
        `NEW RECORD! ${depthRow}m +300`,
        '#fde047'
      );
    }

    const checkpointIndex = Math.floor(depthRow / CHECKPOINT_INTERVAL_ROWS);
    if (
      checkpointIndex > 0 &&
      checkpointIndex * CHECKPOINT_INTERVAL_ROWS > s.lastCheckpointDepth
    ) {
      s.lastCheckpointDepth = checkpointIndex * CHECKPOINT_INTERVAL_ROWS;
      s.checkpointsReached++;
      s.score += 250;
      soundFx.playCheckpoint();
      addFloatingText(s, 
        s.player.x + PLAYER_WIDTH / 2,
        s.player.y - 18,
        `CHECKPOINT ${s.lastCheckpointDepth}m! +250`,
        '#34d399'
      );
    }
  }

  // Check pickups & escape hatch overlap
  ops.checkTileOverlaps();
}

export function resolveHorizontalCollisions(s: EngineState): void {
  const leftSubCol = Math.floor(s.player.x / SUB_SIZE);
  const rightSubCol = Math.floor((s.player.x + PLAYER_WIDTH - 0.01) / SUB_SIZE);
  const topSubRow = Math.floor((s.player.y + 3) / SUB_SIZE);
  const botSubRow = Math.floor((s.player.y + PLAYER_HEIGHT - 3) / SUB_SIZE);

  if (s.player.vx < 0) {
    let blockedCount = 0;
    for (let sr = topSubRow; sr <= botSubRow; sr++) {
      if (isSubCellSolid(s.rows, sr, leftSubCol)) {
        blockedCount++;
      }
    }

    if (blockedCount > 0) {
      // Step up 1-2 sub-cells (up to 26px) so Rick walks cleanly up diagonal carved slopes
      const lowestClearRow = botSubRow - blockedCount + 1;
      let onlyBottomBlocked = true;
      for (let sr = topSubRow; sr < lowestClearRow; sr++) {
        if (isSubCellSolid(s.rows, sr, leftSubCol)) {
          onlyBottomBlocked = false;
          break;
        }
      }
      const stepY = lowestClearRow * SUB_SIZE - PLAYER_HEIGHT;
      if (
        blockedCount <= 2 &&
        onlyBottomBlocked &&
        s.player.grounded &&
        !hasSolidHeadroom(s, s.player.x, stepY)
      ) {
        s.player.y = stepY;
      } else {
        s.player.x = (leftSubCol + 1) * SUB_SIZE;
      }
    }
  } else if (s.player.vx > 0) {
    let blockedCount = 0;
    for (let sr = topSubRow; sr <= botSubRow; sr++) {
      if (isSubCellSolid(s.rows, sr, rightSubCol)) {
        blockedCount++;
      }
    }

    if (blockedCount > 0) {
      const lowestClearRow = botSubRow - blockedCount + 1;
      let onlyBottomBlocked = true;
      for (let sr = topSubRow; sr < lowestClearRow; sr++) {
        if (isSubCellSolid(s.rows, sr, rightSubCol)) {
          onlyBottomBlocked = false;
          break;
        }
      }
      const stepY = lowestClearRow * SUB_SIZE - PLAYER_HEIGHT;
      if (
        blockedCount <= 2 &&
        onlyBottomBlocked &&
        s.player.grounded &&
        !hasSolidHeadroom(s, s.player.x, stepY)
      ) {
        s.player.y = stepY;
      } else {
        s.player.x = rightSubCol * SUB_SIZE - PLAYER_WIDTH;
      }
    }
  }
}

export function hasSolidHeadroom(s: EngineState, px: number, py: number): boolean {
  const leftSubCol = Math.floor((px + 2) / SUB_SIZE);
  const rightSubCol = Math.floor((px + PLAYER_WIDTH - 2) / SUB_SIZE);
  const topSubRow = Math.floor(py / SUB_SIZE);
  for (let sc = leftSubCol; sc <= rightSubCol; sc++) {
    if (isSubCellSolid(s.rows, topSubRow, sc)) return true;
  }
  return false;
}

export function resolveVerticalCollisions(s: EngineState): void {
  s.player.grounded = false;
  const leftSubCol = Math.floor((s.player.x + 3) / SUB_SIZE);
  const rightSubCol = Math.floor((s.player.x + PLAYER_WIDTH - 3) / SUB_SIZE);
  const topSubRow = Math.floor(s.player.y / SUB_SIZE);
  const botSubRow = Math.floor((s.player.y + PLAYER_HEIGHT) / SUB_SIZE);

  if (s.player.vy >= 0) {
    for (let sc = leftSubCol; sc <= rightSubCol; sc++) {
      if (isSubCellSolid(s.rows, botSubRow, sc)) {
        s.player.y = botSubRow * SUB_SIZE - PLAYER_HEIGHT;
        s.player.vy = 0;
        s.player.grounded = true;
        return;
      }
    }
  } else {
    for (let sc = leftSubCol; sc <= rightSubCol; sc++) {
      if (isSubCellSolid(s.rows, topSubRow, sc)) {
        s.player.y = (topSubRow + 1) * SUB_SIZE;
        s.player.vy = 0;
        return;
      }
    }
  }
}
