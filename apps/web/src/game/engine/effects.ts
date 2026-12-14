import { soundFx } from '../audio';
import {
  GRAVITY,
  HANGOVER_DURATION,
  MAX_FALL_SPEED,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
  TAR_BLIND_DURATION,
} from '../constants';
import { isSubCellSolid } from '../generator';
import {
  type EngineOps,
  type EngineState,
  MAX_PARTICLES,
  addFloatingText,
  isFullImmortal,
  spawnParticles,
} from './state';

export function updateEffects(s: EngineState, ops: EngineOps, dt: number): void {
  if (s.mobBarkCooldown > 0) {
    s.mobBarkCooldown = Math.max(0, s.mobBarkCooldown - dt);
  }
  if (s.mobBark) {
    s.mobBark.timer -= dt;
    if (s.mobBark.timer <= 0) {
      s.mobBark = null;
    }
  }

  // Update flying flare projectiles homing toward the nearest worm or gangster light source
  for (let i = s.activeFlares.length - 1; i >= 0; i--) {
    const flare = s.activeFlares[i];
    flare.timer += dt;
    const p = Math.min(1, flare.timer / flare.duration);
    const eased = 1 - Math.pow(1 - p, 2);

    let targetX: number;
    let targetY: number;
    if (flare.targetWorm) {
      if (s.digworms.includes(flare.targetWorm)) {
        flare.targetX = flare.targetWorm.x;
        flare.targetY = flare.targetWorm.y;
      }
      targetX = flare.targetX ?? flare.startX;
      targetY = flare.targetY ?? flare.startY;
    } else if (flare.targetCritter) {
      if (s.critters.includes(flare.targetCritter)) {
        flare.targetX = flare.targetCritter.x;
        flare.targetY =
          flare.targetCritter.kind === 'bile_spider'
            ? flare.targetCritter.y
            : flare.targetCritter.y - 16;
      }
      targetX = flare.targetX ?? flare.startX;
      targetY = flare.targetY ?? flare.startY;
    } else {
      targetX = s.mobAlerted ? s.spotlightX : PLAYFIELD_WIDTH / 2 - 140;
      targetY = s.mobAlerted
        ? Math.max(SURFACE_GROUND_ROW * TILE_SIZE, Math.max(s.cameraY + 12, s.collapseY + 4))
        : SURFACE_GROUND_ROW * TILE_SIZE - 34;
    }

    flare.x =
      flare.startX +
      (targetX - flare.startX) * eased +
      Math.sin(p * Math.PI) * flare.arcOffset;
    flare.y = flare.startY + (targetY - flare.startY) * eased;

    // Hot fiery spark trail
    if (s.particles.length < MAX_PARTICLES) {
      s.particles.push({
        x: flare.x + (Math.random() - 0.5) * 6,
        y: flare.y + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 45,
        vy: 30 + Math.random() * 50,
        life: 0.25,
        maxLife: 0.25,
        color: Math.random() < 0.5 ? '#fde047' : '#f97316',
        size: 3.5,
      });
    }

    if (p >= 1) {
      s.activeFlares.splice(i, 1);
      ops.detonateFlareAtLight(targetX, targetY);
    }
  }

  for (let i = s.flareBursts.length - 1; i >= 0; i--) {
    const burst = s.flareBursts[i];
    burst.timer += dt;
    if (burst.timer >= burst.duration) {
      s.flareBursts.splice(i, 1);
    }
  }

  for (let i = s.discardedTools.length - 1; i >= 0; i--) {
    const tool = s.discardedTools[i];
    tool.vy = Math.min(540, tool.vy + 880 * dt);
    tool.x += tool.vx * dt;
    tool.y += tool.vy * dt;
    tool.rot += tool.vrot * dt;
    tool.life -= dt;
    if (tool.life <= 0) {
      s.discardedTools.splice(i, 1);
    }
  }

  for (let i = s.ricochetBullets.length - 1; i >= 0; i--) {
    const b = s.ricochetBullets[i];
    b.timer += dt;
    if (b.timer >= b.duration) {
      s.ricochetBullets.splice(i, 1);
    }
  }

  for (let i = s.boreBlasts.length - 1; i >= 0; i--) {
    const blast = s.boreBlasts[i];
    blast.timer += dt;
    if (blast.timer >= blast.duration) {
      s.boreBlasts.splice(i, 1);
    }
  }

  for (let i = s.tntBlasts.length - 1; i >= 0; i--) {
    const blast = s.tntBlasts[i];
    blast.timer += dt;
    if (blast.timer >= blast.duration) {
      s.tntBlasts.splice(i, 1);
    }
  }

  for (let i = s.shockArcs.length - 1; i >= 0; i--) {
    const arc = s.shockArcs[i];
    arc.timer += dt;
    if (arc.timer >= arc.duration) {
      s.shockArcs.splice(i, 1);
    }
  }

  // Lingering toxic bile/tar gas clouds from ruptured Bile Spiders
  const pxCenter = s.player.x + PLAYER_WIDTH / 2;
  const pyCenter = s.player.y + PLAYER_HEIGHT / 2;
  for (let i = s.gasClouds.length - 1; i >= 0; i--) {
    const cloud = s.gasClouds[i];
    cloud.timer -= dt;
    if (cloud.timer <= 0) {
      s.gasClouds.splice(i, 1);
      continue;
    }
    if (s.phase === 'playing' && Math.hypot(pxCenter - cloud.x, pyCenter - cloud.y) <= cloud.radius) {
      if (isFullImmortal(s)) {
        if (s.acidSplashCooldown <= 0) {
          s.acidSplashCooldown = 1.0;
          spawnParticles(s, pxCenter, pyCenter, '#bef264', 5);
          addFloatingText(s, pxCenter, pyCenter - 18, 'TOXIN IGNORED!', '#bef264');
        }
      } else {
        s.hangoverTimer = Math.max(s.hangoverTimer, HANGOVER_DURATION);
        s.tarBlindTimer = Math.max(s.tarBlindTimer, TAR_BLIND_DURATION);
        s.moonshineGrace = false;
        if (s.acidSplashCooldown <= 0) {
          s.acidSplashCooldown = 1.0;
          soundFx.playAcidSplash();
          soundFx.playTarSplash();
          spawnParticles(s, pxCenter, pyCenter, '#eab308', 6);
          spawnParticles(s, pxCenter, pyCenter, '#09090b', 5);
          addFloatingText(s, pxCenter, pyCenter - 22, 'BILE CLOUD! HANGOVER + BLIND!', '#facc15');
          ops.emitHud();
        }
      }
    }
  }

  for (let i = s.particles.length - 1; i >= 0; i--) {
    const p = s.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 420 * dt;
    p.life -= dt;
    if (p.life <= 0) {
      // Swap-pop avoids shifting array elements on heavy chain bursts
      const last = s.particles.length - 1;
      if (i !== last) s.particles[i] = s.particles[last];
      s.particles.pop();
    }
  }

  for (let i = s.creatureGibs.length - 1; i >= 0; i--) {
    const g = s.creatureGibs[i];
    g.life -= dt;
    if (g.life <= 0) {
      const last = s.creatureGibs.length - 1;
      if (i !== last) s.creatureGibs[i] = s.creatureGibs[last];
      s.creatureGibs.pop();
      continue;
    }

    g.vy = Math.min(540, g.vy + GRAVITY * 0.85 * dt);
    const nextX = g.x + g.vx * dt;
    const hitSide =
      nextX < TILE_SIZE + 4 ||
      nextX > PLAYFIELD_WIDTH - TILE_SIZE - 4 ||
      isSubCellSolid(s.rows, Math.floor(g.y / SUB_SIZE), Math.floor(nextX / SUB_SIZE), true);
    if (hitSide) {
      g.vx *= -0.52;
      g.vrot *= -0.7;
    } else {
      g.x = nextX;
    }

    const nextY = g.y + g.vy * dt;
    const hitVert = isSubCellSolid(
      s.rows,
      Math.floor(nextY / SUB_SIZE),
      Math.floor(g.x / SUB_SIZE),
      true
    );
    if (hitVert) {
      if (g.vy > 0) {
        g.vy = Math.abs(g.vy) > 85 ? -g.vy * 0.4 : 0;
        g.vx *= 0.72;
        g.vrot *= 0.65;
      } else {
        g.vy = 0;
      }
    } else {
      g.y = nextY;
    }
    g.rot += g.vrot * dt;
  }

  for (let i = s.floatingTexts.length - 1; i >= 0; i--) {
    const ft = s.floatingTexts[i];
    ft.y -= 36 * dt;
    ft.life -= dt;
    if (ft.life <= 0) {
      const last = s.floatingTexts.length - 1;
      if (i !== last) s.floatingTexts[i] = s.floatingTexts[last];
      s.floatingTexts.pop();
    }
  }
}

export function updateDeathSequence(s: EngineState, ops: EngineOps, dt: number): void {
  const death = s.deathSequence;
  if (!death) {
    ops.completeDeathToGameOver();
    return;
  }

  death.timer += dt;
  if (s.shakeAmount > 0) s.shakeAmount = Math.max(0, s.shakeAmount - dt * 22);

  const px = s.player.x + PLAYER_WIDTH / 2;
  const py = s.player.y + PLAYER_HEIGHT / 2;

  if (death.cause === 'dynamite') {
    s.player.vy = Math.min(MAX_FALL_SPEED, s.player.vy + GRAVITY * 0.85 * dt);
    s.player.x = Math.max(
      0,
      Math.min(PLAYFIELD_WIDTH - PLAYER_WIDTH, s.player.x + s.player.vx * dt)
    );
    s.player.y += s.player.vy * dt;

    death.hatVy += 760 * dt;
    death.hatOffsetY += death.hatVy * dt;
    death.hatRot += 11 * dt;

    if (Math.random() < 0.55) {
      spawnParticles(s, px, py, '#52525b', 2);
    }
  } else if (death.cause === 'steam_pipe') {
    if (Math.random() < 0.45) {
      spawnParticles(s, px, py - 8, '#e2e8f0', 2);
    }
  } else if (death.cause === 'tar_fire') {
    if (Math.random() < 0.6) {
      spawnParticles(s, px, py - 6, Math.random() < 0.5 ? '#f97316' : '#fbbf24', 2);
    }
  } else if (death.cause === 'spotlight') {
    s.spotlightX += (px - s.spotlightX) * Math.min(1, dt * 14);
  } else if (death.cause === 'tommy_gun' || death.cause === 'cave_in' || death.cause === 'lizard_shot') {
    s.player.vy = Math.min(MAX_FALL_SPEED, s.player.vy + GRAVITY * 0.75 * dt);
    s.player.x = Math.max(
      0,
      Math.min(PLAYFIELD_WIDTH - PLAYER_WIDTH, s.player.x + s.player.vx * dt)
    );
    s.player.y += s.player.vy * dt;
    ops.resolveVerticalCollisions();
    death.hatVy += 720 * dt;
    death.hatOffsetY += death.hatVy * dt;
    death.hatRot += 9 * dt;
  } else if (death.cause === 'digworm') {
    death.hatVy += 700 * dt;
    death.hatOffsetY += death.hatVy * dt;
    death.hatRot += 10 * dt;
    if (Math.random() < 0.45) {
      spawnParticles(s, px, py, '#fb7185', 2);
    }
  } else if (death.cause === 'spider_shock') {
    death.hatVy += 700 * dt;
    death.hatOffsetY += death.hatVy * dt;
    death.hatRot += 10 * dt;
    if (Math.random() < 0.55) {
      spawnParticles(s, px, py, Math.random() < 0.5 ? '#22d3ee' : '#fde047', 2);
    }
  } else if (death.cause === 'bile_spider') {
    death.hatVy += 700 * dt;
    death.hatOffsetY += death.hatVy * dt;
    death.hatRot += 10 * dt;
    if (Math.random() < 0.55) {
      spawnParticles(s, px, py, Math.random() < 0.5 ? '#eab308' : '#84cc16', 2);
    }
  }

  if (death.timer >= death.duration) {
    ops.completeDeathToGameOver();
  }
}
