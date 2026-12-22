import { soundFx } from '../audio';
import {
  CANVAS_HEIGHT,
  FLARE_BLIND_DURATION,
  FLARE_CREATURE_BLIND_RADIUS_PX,
  MOB_ALERT_DEPTH_METERS,
  MOB_BARKS,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  STALL_CREEP_BASE_SPEED,
  STALL_CREEP_MAX_SPEED,
  STALL_GRACE_SECONDS,
  SURFACE_GROUND_ROW,
  SURFACE_LOITER_GRACE_SECONDS,
  SURFACE_LOITER_LIMIT_SECONDS,
  TILE_SIZE,
} from '../constants';
import { castSpotlightRayY, findTopDugOpeningSpan } from '../generator';
import type { Digworm, MobBarkTone } from '../types';
import { armBileSpiderFuse } from './critters';
import {
  type EngineOps,
  type EngineState,
  MAX_RICOCHET_BULLETS,
  addFloatingText,
  getDepthMeters,
  isInvulnerable,
  spawnParticles,
} from './state';

export function updatePressure(s: EngineState, ops: EngineOps, dt: number): void {
  const depth = getDepthMeters(s);

  // Mobsters watch casually from the surface until Rick descends past MOB_ALERT_DEPTH_METERS
  // (if Rick lingers/hops around at the top too long, they lose patience and open fire)
  if (!s.mobAlerted) {
    if (depth >= MOB_ALERT_DEPTH_METERS) {
      s.mobAlerted = true;
      s.suspicion = 0;
      s.surfaceLoiterTimer = 0;
      s.stallTimer = 0;
      s.stallRefY = s.player.y;
      s.collapseY = Math.min(s.player.y - TILE_SIZE * 2.5, (SURFACE_GROUND_ROW - 0.6) * TILE_SIZE);
      soundFx.playWarning();
      triggerMobBark(s, 'alert', 'alert', 2.6, true);
      addFloatingText(s, 
        s.player.x + PLAYER_WIDTH / 2,
        s.player.y - 26,
        "HEY! HE'S BOLTING!",
        '#ef4444'
      );
    } else {
      const hopMultiplier = s.player.grounded ? 1 : 1.5;
      s.surfaceLoiterTimer += dt * hopMultiplier;
      if (s.surfaceLoiterTimer > SURFACE_LOITER_GRACE_SECONDS) {
        const span = Math.max(1, SURFACE_LOITER_LIMIT_SECONDS - SURFACE_LOITER_GRACE_SECONDS);
        const ratio = (s.surfaceLoiterTimer - SURFACE_LOITER_GRACE_SECONDS) / span;
        s.suspicion = Math.min(100, ratio * 100);
        if (s.suspicion > 50) {
          soundFx.playWarning();
        }
        if (s.suspicion >= 100) {
          const shooterX = PLAYFIELD_WIDTH / 2 + 122;
          const shooterY = SURFACE_GROUND_ROW * TILE_SIZE - 26;
          soundFx.playTommyBurst();
          ops.finishRun('tommy_gun', shooterX, shooterY);
        }
      } else {
        s.suspicion = 0;
      }
      return;
    }
  }

  // 0. Stall-triggered downward camera creep (forces Rick to keep pushing deeper!)
  const stallPaused =
    s.nearEscapeHatch ||
    s.flareBlindTimer > 0 ||
    s.activeFlares.length > 0 ||
    s.goldRushTimer > 0;

  if (s.player.y >= s.stallRefY + TILE_SIZE * 0.65) {
    s.stallRefY = s.player.y;
    s.stallTimer = 0;
  }

  let stallRamp = 0;
  if (stallPaused) {
    s.stallTimer = 0;
    s.stallRefY = Math.max(s.stallRefY, s.player.y);
    s.cameraCreepOffset = Math.max(0, s.cameraCreepOffset - dt * 240);
  } else {
    s.stallTimer += dt;
    if (s.stallTimer > STALL_GRACE_SECONDS) {
      stallRamp = Math.min(1, (s.stallTimer - STALL_GRACE_SECONDS) / 2.8);
      const creepSpeed =
        STALL_CREEP_BASE_SPEED + stallRamp * (STALL_CREEP_MAX_SPEED - STALL_CREEP_BASE_SPEED);
      const maxCreep = CANVAS_HEIGHT * 0.42 - 18;
      s.cameraCreepOffset = Math.min(maxCreep, s.cameraCreepOffset + creepSpeed * dt);
      if (stallRamp > 0.25) {
        triggerMobBark(s, 'stalling', 'alert', 2.6);
      }
    } else {
      s.cameraCreepOffset = Math.max(0, s.cameraCreepOffset - dt * 210);
    }
  }

  // 1. Rappelling Hit Squad descent (smooth scaling through deep cycled zones + extra heat in Infernal Core)
  if (!s.nearEscapeHatch && s.flareBlindTimer <= 0) {
    const zone = s.generator.getStratumForDepth(depth);
    const baseSpeed =
      Math.min(165, 39 + Math.min(300, depth) * 0.14 + Math.max(0, depth - 300) * 0.068) +
      (zone === 'infernal_core' ? 14 : 0);
    const stallBonus = stallRamp > 0 ? 20 + stallRamp * 46 : 0;
    s.collapseY += (baseSpeed + stallBonus) * dt;
    // Balanced rubberband so mobsters keep steady pressure without feeling unfair
    const minTrailY = s.cameraY - (175 - stallRamp * 95);
    if (s.collapseY < minTrailY) {
      s.collapseY += (minTrailY - s.collapseY) * Math.min(1, dt * (1.55 + stallRamp * 1.6));
    }
  }

  if (s.flareBlindTimer <= 0 && s.collapseY >= s.player.y + 8) {
    if (isInvulnerable(s)) {
      s.collapseY = s.player.y - 10;
      const px = s.player.x + PLAYER_WIDTH / 2;
      const pingColor = s.goldRushTimer > 0 ? '#fde047' : '#34d399';
      if (s.mobShotCooldown <= 0) {
        s.mobShotCooldown = 0.22 + Math.random() * 0.14;
        const shooterX = px + (Math.random() < 0.5 ? -36 : 36);
        const shooterY = s.collapseY - 12;
        const hitX = px + (Math.random() - 0.5) * 14;
        const hitY = s.player.y + 8 + Math.random() * 14;
        const deflectSide = Math.random() < 0.5 ? -1 : 1;
        s.ricochetBullets.push({
          startX: shooterX,
          startY: shooterY,
          hitX,
          hitY,
          endX: hitX + deflectSide * (85 + Math.random() * 85),
          endY: hitY - (20 + Math.random() * 65),
          timer: 0,
          duration: 0.24,
        });
        if (s.ricochetBullets.length > MAX_RICOCHET_BULLETS) {
          s.ricochetBullets.shift();
        }
        soundFx.playRicochet();
        spawnParticles(s, hitX, hitY, pingColor, 6);
      }
      if (s.goldDeflectCooldown <= 0) {
        s.goldDeflectCooldown = 0.55;
        addFloatingText(s, 
          px,
          s.player.y - 16,
          Math.random() < 0.5 ? 'TING!' : 'BULLETPROOF!',
          pingColor
        );
      }
    } else {
      ops.finishRun('cave_in', s.player.x + PLAYER_WIDTH / 2, s.collapseY - 14);
      return;
    }
  }

  // 2. Gangster Spotlight tracks the top opening with a fair reaction window
  if (s.flareBlindTimer > 0) {
    s.suspicion = Math.max(0, s.suspicion - 35 * dt);
    return;
  }

  const rawOriginWorldY = Math.max(
    SURFACE_GROUND_ROW * TILE_SIZE,
    Math.max(s.cameraY, s.collapseY + 2)
  );
  const span = findTopDugOpeningSpan(
    s.rows,
    rawOriginWorldY,
    s.player.x + PLAYER_WIDTH / 2
  );
  s.spotlightX += (span.centerX - s.spotlightX) * Math.min(1, dt * 7.8);

  if (s.activeFlares.length > 0 || s.nearEscapeHatch) {
    s.suspicion = Math.max(0, s.suspicion - 35 * dt);
    return;
  }

  const maxWobble = Math.max(0, Math.min(11, span.halfWidth - 7));
  const beamCenterX = s.spotlightX + Math.sin(s.time * 3.5) * maxWobble;
  const playerCenterX = s.player.x + PLAYER_WIDTH / 2;
  const playerHeadY = s.player.y + 8;
  const topHalf = Math.min(18, Math.max(6, span.halfWidth - 2));
  const rayTopX =
    beamCenterX + Math.max(-topHalf, Math.min(topHalf, (playerCenterX - beamCenterX) * 0.28));
  const rayHitY = castSpotlightRayY(s.rows, rayTopX, playerCenterX, span.openingY, 365);
  const inSpotlightCone =
    Math.abs(playerCenterX - beamCenterX) < 66 &&
    playerHeadY >= span.openingY - 8 &&
    playerHeadY <= rayHitY + 10;

  if (inSpotlightCone) {
    if (isInvulnerable(s)) {
      // While invulnerable (Gold Rush or Moonshine), suspicion cools down while bullets ricochet off Rick!
      s.suspicion = Math.max(0, s.suspicion - 45 * dt);
      const pingColor = s.goldRushTimer > 0 ? '#fde047' : '#34d399';
      if (s.mobShotCooldown <= 0) {
        s.mobShotCooldown = 0.22 + Math.random() * 0.14;
        const hitX = playerCenterX + (Math.random() - 0.5) * 14;
        const hitY = s.player.y + 8 + Math.random() * 18;
        const deflectSide = Math.random() < 0.5 ? -1 : 1;
        const endX = hitX + deflectSide * (90 + Math.random() * 90);
        const endY = hitY - (25 + Math.random() * 75);
        if (s.ricochetBullets.length < MAX_RICOCHET_BULLETS) {
          s.ricochetBullets.push({
            startX: rayTopX,
            startY: span.openingY,
            hitX,
            hitY,
            endX,
            endY,
            timer: 0,
            duration: 0.24,
          });
        }
        soundFx.playRicochet();
        spawnParticles(s, hitX, hitY, pingColor, 6);
        if (s.goldDeflectCooldown <= 0) {
          s.goldDeflectCooldown = 0.65;
          addFloatingText(s, 
            playerCenterX,
            s.player.y - 18,
            Math.random() < 0.5 ? 'TING!' : 'BULLETPROOF!',
            pingColor
          );
        }
        triggerMobBark(s, 'immortal', 'angry', 2.8);
      }
    } else {
      s.suspicion = Math.min(100, s.suspicion + 32 * dt);
      if (s.suspicion > 55) {
        soundFx.playWarning();
      }
      if (s.suspicion > 68) {
        triggerMobBark(s, 'alert', 'alert', 2.4);
      }
    }
  } else {
    s.suspicion = Math.max(0, s.suspicion - 30 * dt);
    if (s.mobBarkCooldown <= 0 && !s.mobBark && Math.random() < dt * 0.28) {
      triggerMobBark(s, 'ambient', 'angry', 2.7);
    }
  }

  if (s.suspicion >= 100 && !isInvulnerable(s)) {
    ops.finishRun('spotlight');
  }
}

export function triggerMobBark(s: EngineState, category: keyof typeof MOB_BARKS,
  tone: MobBarkTone,
  duration = 2.8,
  force = false): void {
  if (!force && (s.mobBark !== null || s.mobBarkCooldown > 0)) return;
  const pool = MOB_BARKS[category];
  const text = pool[Math.floor(Math.random() * pool.length)];
  s.mobBark = { text, timer: duration, maxTimer: duration, tone };
  s.mobBarkCooldown = 5.5;
}

export function launchFlare(s: EngineState, originX: number, originY: number, announcement = 'FLARE AWAY!'): void {
  s.suspicion = 0;
  soundFx.playPickup('flare');
  addFloatingText(s, originX, originY - 12, announcement, '#fb923c');

  const mobTargetX = s.mobAlerted ? s.spotlightX : PLAYFIELD_WIDTH / 2 - 140;
  const mobTargetY = s.mobAlerted
    ? Math.max(SURFACE_GROUND_ROW * TILE_SIZE, Math.max(s.cameraY + 12, s.collapseY + 4))
    : SURFACE_GROUND_ROW * TILE_SIZE - 34;
  const mobDist = Math.hypot(mobTargetX - originX, mobTargetY - originY);

  let bestWorm: Digworm | undefined;
  let bestScore = Infinity;
  for (const w of s.digworms) {
    const dist = Math.hypot(w.x - originX, w.y - originY);
    if (dist > TILE_SIZE * 8.5) continue;
    // Prefer alerted/chasing worms and closer worms; travel to worm if alerted or closer than mobsters
    if (!w.alerted && dist > mobDist) continue;
    const score = w.alerted ? dist * 0.65 : dist;
    if (score < bestScore) {
      bestScore = score;
      bestWorm = w;
    }
  }

  let bestBileSpider: (typeof s.critters)[number] | undefined;
  if (!bestWorm) {
    let bestSpiderScore = Infinity;
    for (const cr of s.critters) {
      if (cr.kind !== 'bile_spider' || cr.squishedTimer !== undefined) continue;
      const dist = Math.hypot(cr.x - originX, cr.y - originY);
      if (dist > TILE_SIZE * 8.5) continue;
      if (!cr.wallAlerted && dist > mobDist) continue;
      const score = cr.wallAlerted ? dist * 0.65 : dist;
      if (score < bestSpiderScore) {
        bestSpiderScore = score;
        bestBileSpider = cr;
      }
    }
  }

  s.activeFlares.push({
    startX: originX,
    startY: originY,
    x: originX,
    y: originY,
    timer: 0,
    duration: 0.38,
    arcOffset: (Math.random() < 0.5 ? -1 : 1) * 26,
    ...(bestWorm
      ? { targetWorm: bestWorm, targetX: bestWorm.x, targetY: bestWorm.y }
      : bestBileSpider
      ? { targetCritter: bestBileSpider, targetX: bestBileSpider.x, targetY: bestBileSpider.y }
      : {}),
  });
}

export function detonateFlareAtLight(s: EngineState, _ops: EngineOps, x: number, y: number): void {
  s.flareBlindTimer = FLARE_BLIND_DURATION;
  s.suspicion = 0;
  s.shakeAmount = Math.max(s.shakeAmount, 5.5);
  soundFx.playFlareBurst();

  s.flareBursts.push({ x, y, timer: 0, duration: 0.5 });
  spawnParticles(s, x, y, '#fef08a', 18);
  spawnParticles(s, x, y, '#fb923c', 16);

  if (s.mobAlerted) {
    triggerMobBark(s, 'blinded', 'blinded', 3.4, true);
  }

  // Blind Digworms and Lizard Security guards within a limited diameter around Digger Rick
  const rickX = s.player.x + PLAYER_WIDTH / 2;
  const rickY = s.player.y + PLAYER_HEIGHT / 2;

  for (const worm of s.digworms) {
    if (Math.hypot(worm.x - rickX, worm.y - rickY) > FLARE_CREATURE_BLIND_RADIUS_PX) {
      continue;
    }
    worm.blindTimer = FLARE_BLIND_DURATION;
    worm.alerted = false;
    worm.alertFlashTimer = 0;
    spawnParticles(s, worm.x, worm.y, '#fde047', 10);
    addFloatingText(s, worm.x, worm.y - 22, 'BLINDED!', '#fb923c');
  }

  for (const cr of s.critters) {
    if (
      (cr.kind !== 'lizard_security' &&
        cr.kind !== 'clockwork_spider' &&
        cr.kind !== 'bile_spider') ||
      cr.squishedTimer !== undefined
    ) {
      continue;
    }
    const crCy = cr.kind === 'bile_spider' ? cr.y : cr.y - 18;
    const nearRick = Math.hypot(cr.x - rickX, crCy - rickY) <= FLARE_CREATURE_BLIND_RADIUS_PX;
    const nearDetonation =
      cr.kind === 'bile_spider' && Math.hypot(cr.x - x, crCy - y) <= TILE_SIZE * 2.0;
    if (!nearRick && !nearDetonation) {
      continue;
    }
    cr.blindTimer = FLARE_BLIND_DURATION;
    cr.alertTimer = undefined;
    cr.alertMaxTimer = undefined;
    cr.lungeWindupTimer = undefined;
    cr.lungeTimer = undefined;
    if (cr.kind !== 'bile_spider') {
      cr.aimAngle = undefined;
      spawnParticles(s, cr.x, crCy, '#fde047', 8);
      addFloatingText(s, cr.x, crCy - 24, 'BLINDED!', '#fb923c');
    } else {
      cr.wallAlerted = false;
      armBileSpiderFuse(s, cr, true);
    }
  }
}
