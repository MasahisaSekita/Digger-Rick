import {
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PLAYFIELD_WIDTH,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
  getEnlightenedChainTier,
} from '../constants';
import type { DeathSequence, PlayerState } from '../types';
import { drawJackhammerSprite } from './sprites';

export function drawPlayer(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  cameraX: number,
  cameraY: number,
  buffActive: boolean,
  goldRushIntensity: number,
  moonshineIntensity: number,
  moonshineGrace: boolean,
  graceInvulnTimer: number,
  nauseaIntensity: number,
  storedFlares: number,
  enlightenedChain: number,
  hangoverTimer: number,
  pukeTimer: number,
  shockTimer: number,
  time: number,
  death: DeathSequence | null
): void {
  const px = player.x - cameraX;
  const py = player.y - cameraY;
  const cx = px + PLAYER_WIDTH / 2;
  const cy = py + PLAYER_HEIGHT / 2;

  ctx.save();
  ctx.translate(cx, cy);

  if (graceInvulnTimer > 0 && !death) {
    const graceAlpha = Math.min(1, graceInvulnTimer);
    const pulse = 0.55 + 0.45 * Math.sin(time * 36);
    ctx.strokeStyle = `rgba(148, 163, 184, ${(0.72 * graceAlpha * pulse).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(0, -1, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = Math.sin(time * 36) < 0 ? 0.52 : 1;
  }

  const hangoverActive = hangoverTimer > 0 && !death;
  const shockedActive = shockTimer > 0 && !death;
  let drawHat = true;
  let drawShovel = true;
  let handsUp = false;
  let headTint = shockedActive
    ? Math.sin(time * 48) > 0
      ? '#cffafe'
      : '#22d3ee'
    : pukeTimer > 0
    ? '#84cc16'
    : hangoverActive
    ? '#9ec95b'
    : '#e2b89b';
  let coatTint = shockedActive ? '#0e7490' : hangoverActive ? '#3f4a3c' : '#334155';

  if (death) {
    const t = death.timer;
    if (death.cause === 'dynamite') {
      // Spin tumbling through the air + soot blackened
      ctx.rotate(t * 14 * player.facing);
      headTint = '#57534e';
      coatTint = '#1c1917';
      drawHat = false;
      drawShovel = false;
    } else if (death.cause === 'tar_fire') {
      ctx.translate(Math.sin(t * 48) * 2.5, Math.abs(Math.sin(t * 18)) * -4);
      headTint = '#7c2d12';
      coatTint = '#1c1917';
      drawShovel = false;
    } else if (death.cause === 'falling_rubble') {
      // Squashed flat beneath falling gravel
      const crush = Math.min(1, t / 0.16);
      ctx.translate(0, crush * 12);
      ctx.scale(1 + crush * 0.48, 1 - crush * 0.65);
      drawShovel = false;
    } else if (death.cause === 'steam_pipe') {
      // Flushed red and shivering from scalding steam
      ctx.translate(Math.sin(t * 55) * 3.5, Math.abs(Math.sin(t * 18)) * -4);
      headTint = '#f87171';
    } else if (death.cause === 'spotlight') {
      // Surrender with arms raised
      handsUp = true;
      drawShovel = false;
    } else if (death.cause === 'tommy_gun' || death.cause === 'cave_in') {
      // Shot down by mobster Tommy guns: shocked flail, hat knocked off
      ctx.rotate(-0.35 * Math.min(1, t / 0.25));
      handsUp = true;
      drawHat = false;
      drawShovel = false;
    } else if (death.cause === 'digworm') {
      // Snatched by Digworm: startled flail & crimson shake
      ctx.translate(Math.sin(t * 50) * 2.5, Math.sin(t * 36) * 2);
      handsUp = true;
      headTint = '#fda4af';
      drawHat = false;
      drawShovel = false;
    } else if (death.cause === 'lizard_shot') {
      // Zapped by Lizard Security blaster: green plasma singe & knockback tilt
      ctx.rotate(-0.32 * Math.min(1, t / 0.22));
      handsUp = true;
      headTint = '#86efac';
      drawHat = false;
      drawShovel = false;
    } else if (death.cause === 'spider_shock') {
      // Electrocuted by Clockwork Spider: rapid cyan electric jitter
      ctx.translate(Math.sin(t * 64) * 3, Math.cos(t * 52) * 1.5);
      handsUp = true;
      headTint = Math.sin(t * 48) > 0 ? '#cffafe' : '#22d3ee';
      coatTint = '#0e7490';
      drawHat = false;
      drawShovel = false;
    } else if (death.cause === 'bile_spider') {
      // Ruptured by Bile Spider: toxic yellow-green + dark tar stagger
      ctx.rotate(-0.28 * Math.min(1, t / 0.25));
      ctx.translate(Math.sin(t * 38) * 2, Math.cos(t * 28) * 1.5);
      handsUp = true;
      headTint = '#bef264';
      coatTint = '#713f12';
      drawHat = false;
      drawShovel = false;
    } else if (death.cause === 'escaped') {
      // Shrinking cleanly into the exit hatch
      const shrink = Math.max(0.15, 1 - t / death.duration);
      ctx.scale(shrink, shrink);
      ctx.globalAlpha = shrink;
    }
  } else {
    const bob =
      player.grounded && Math.abs(player.vx) > 20 ? Math.sin(player.walkPhase * 14) * 2 : 0;
    const digProgress = player.digSwingTimer > 0 ? 1 - Math.min(1, player.digSwingTimer / 0.17) : 0;
    const digLean =
      player.digSwingTimer > 0 ? Math.sin(digProgress * Math.PI) * 0.16 * player.facing : 0;
    const pukeFrac = pukeTimer > 0 ? Math.min(1, pukeTimer / 0.7) : 0;
    const pukeLean = pukeFrac > 0 ? Math.sin(pukeFrac * Math.PI) * 0.24 * player.facing : 0;
    const hangoverSway = hangoverActive ? Math.sin(time * 2.4) * 0.06 : 0;
    const shockJitter = shockedActive ? Math.sin(time * 62) * 2.4 : 0;
    const digDip = player.digSwingTimer > 0 ? Math.sin(digProgress * Math.PI) * 2.5 : 0;
    ctx.translate(shockJitter, bob + digDip + (pukeFrac > 0 ? 2 : hangoverActive ? 1.2 : 0));
    ctx.rotate(digLean + pukeLean + hangoverSway);
  }

  if (hangoverActive && goldRushIntensity <= 0) {
    const sickPulse = 0.55 + 0.45 * Math.sin(time * 3.1);
    const sickGrad = ctx.createRadialGradient(0, -6, 5, 0, -4, 27);
    sickGrad.addColorStop(0, `rgba(163, 230, 53, ${(0.22 * sickPulse).toFixed(3)})`);
    sickGrad.addColorStop(0.65, `rgba(101, 163, 13, ${(0.14 * sickPulse).toFixed(3)})`);
    sickGrad.addColorStop(1, 'rgba(101, 163, 13, 0)');
    ctx.fillStyle = sickGrad;
    ctx.beginPath();
    ctx.arc(0, -4, 27, 0, Math.PI * 2);
    ctx.fill();
  }

  if (goldRushIntensity > 0 && !death) {
    const rushPulse = (0.6 + 0.4 * Math.sin(time * 12)) * goldRushIntensity;
    const auraGrad = ctx.createRadialGradient(0, -6, 6, 0, -4, 30);
    auraGrad.addColorStop(0, `rgba(254, 240, 138, ${(0.32 * rushPulse).toFixed(3)})`);
    auraGrad.addColorStop(0.6, `rgba(250, 204, 21, ${(0.18 * rushPulse).toFixed(3)})`);
    auraGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(0, -4, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  if (moonshineIntensity > 0 && !death) {
    const isEnlightenedGlow = nauseaIntensity > 0 || enlightenedChain > 0;
    const shinePulse = (0.62 + 0.38 * Math.sin(time * 10)) * moonshineIntensity;
    if (isEnlightenedGlow || moonshineGrace) {
      const shieldGrad = ctx.createRadialGradient(0, -4, 6, 0, -4, 30);
      shieldGrad.addColorStop(0, `rgba(167, 243, 208, ${(0.34 * shinePulse).toFixed(3)})`);
      shieldGrad.addColorStop(0.6, `rgba(52, 211, 153, ${(0.22 * shinePulse).toFixed(3)})`);
      shieldGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = shieldGrad;
      ctx.beginPath();
      ctx.arc(0, -4, 30, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(110, 231, 183, ${(0.72 * shinePulse).toFixed(3)})`;
      ctx.lineWidth = isEnlightenedGlow ? 2.2 : 1.7;
      if (!isEnlightenedGlow) {
        ctx.setLineDash([6, 4]);
      }
      ctx.beginPath();
      ctx.arc(0, -2, 25 + Math.sin(time * 9) * 1.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Floating moonshine fizz bubbles around Rick
    for (let i = 0; i < 4; i++) {
      const a = time * 4 + i * (Math.PI / 2);
      const bx = Math.cos(a) * 20;
      const by = -4 + Math.sin(a * 1.3) * 18;
      ctx.fillStyle = `rgba(209, 250, 229, ${(0.78 * moonshineIntensity).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (buffActive && !death) {
    const ringRgb = goldRushIntensity > 0 ? '250, 204, 21' : '249, 115, 22';
    ctx.strokeStyle = `rgba(${ringRgb}, ${0.45 + Math.sin(time * 18) * 0.25})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Body (coat & overalls)
  ctx.fillStyle = coatTint;
  ctx.beginPath();
  ctx.roundRect(-11, -5, 22, 22, 5);
  ctx.fill();

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-7, 2, 14, 15);

  // Leather utility belt + brass buckle around waist
  ctx.fillStyle = '#451a03';
  ctx.fillRect(-11, 5.5, 22, 2.8);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(-2, 5.3, 4, 3.2);

  // Up to 2 stored flare canisters hanging off Rick's belt hips
  const beltFlares = Math.min(2, storedFlares);
  if (beltFlares > 0 && death?.cause !== 'escaped') {
    const walkSwing =
      player.grounded && Math.abs(player.vx) > 20 ? Math.sin(player.walkPhase * 14) * 0.1 : 0;
    const slots = [-player.facing, player.facing];
    for (let i = 0; i < beltFlares; i++) {
      const hipDir = slots[i];
      ctx.save();
      ctx.translate(hipDir * 8.6, 7.6);
      ctx.rotate(hipDir * 0.16 + walkSwing * (i === 0 ? 1 : -1));

      // Belt holster strap loop
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-1.4, -1.5, 2.8, 2.5);

      // Mini orange flare canister + brass collar + lit yellow tip
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.roundRect(-2.3, 0.5, 4.6, 8.2, 1.4);
      ctx.fill();
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-1.8, 0.2, 3.6, 1.8);

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, 4.4, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  if (handsUp) {
    ctx.strokeStyle = coatTint;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, -2);
    ctx.lineTo(-16, -16);
    ctx.moveTo(10, -2);
    ctx.lineTo(16, -16);
    ctx.stroke();
  }

  // Head
  ctx.fillStyle = headTint;
  ctx.beginPath();
  ctx.arc(0, -11, 9, 0, Math.PI * 2);
  ctx.fill();

  // Flashing Gold Vision eyes during Gold Rush (smoothly dims when nearing expiry)
  if (goldRushIntensity > 0 && !death) {
    const flash = (0.55 + 0.45 * Math.sin(time * 18)) * goldRushIntensity;
    const eyeCenterX = player.facing * 2.2;
    const eyeY = -12.6;
    const leftEyeX = eyeCenterX - 2.6;
    const rightEyeX = eyeCenterX + 2.6;

    // Warm glowing gold halo around Rick's eyes
    for (const ex of [leftEyeX, rightEyeX]) {
      const eyeGlow = ctx.createRadialGradient(ex, eyeY, 0.5, ex, eyeY, 7);
      eyeGlow.addColorStop(0, `rgba(254, 249, 195, ${(0.95 * flash).toFixed(3)})`);
      eyeGlow.addColorStop(0.45, `rgba(250, 204, 21, ${(0.65 * flash).toFixed(3)})`);
      eyeGlow.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = eyeGlow;
      ctx.beginPath();
      ctx.arc(ex, eyeY, 7, 0, Math.PI * 2);
      ctx.fill();

      // Solid flashing gold iris + bright white-gold pupil glint
      ctx.save();
      ctx.globalAlpha = 0.45 + 0.55 * goldRushIntensity;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(ex, eyeY, 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(ex, eyeY, 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Horizontal gold-vision flare streak on peak flash
    if (flash > 0.65) {
      const flareAlpha = Math.min(1, (flash - 0.65) / 0.35);
      ctx.save();
      ctx.globalAlpha = flareAlpha * 0.9 * goldRushIntensity;
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(eyeCenterX - 11, eyeY);
      ctx.lineTo(eyeCenterX + 11, eyeY);
      ctx.moveTo(leftEyeX, eyeY - 4.5);
      ctx.lineTo(leftEyeX, eyeY + 4.5);
      ctx.moveTo(rightEyeX, eyeY - 4.5);
      ctx.lineTo(rightEyeX, eyeY + 4.5);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Sickly droopy eyes, forehead sweat drop & rising queasy green fumes during Hangover
  if (hangoverActive && goldRushIntensity <= 0) {
    const eyeCenterX = player.facing * 2.2;
    const eyeY = -12.2;
    const leftEyeX = eyeCenterX - 2.6;
    const rightEyeX = eyeCenterX + 2.6;

    // Tired dark-olive eyelids & heavy bags
    ctx.strokeStyle = '#365314';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 1.6, eyeY - 0.5);
    ctx.quadraticCurveTo(leftEyeX, eyeY + 1.1, leftEyeX + 1.6, eyeY - 0.2);
    ctx.moveTo(rightEyeX - 1.6, eyeY - 0.2);
    ctx.quadraticCurveTo(rightEyeX, eyeY + 1.1, rightEyeX + 1.6, eyeY - 0.5);
    ctx.stroke();

    // Queasy pale-lime cheek & cold sweat drop
    ctx.fillStyle = 'rgba(132, 204, 22, 0.55)';
    ctx.beginPath();
    ctx.arc(eyeCenterX - 3.6, -9.8, 1.5, 0, Math.PI * 2);
    ctx.arc(eyeCenterX + 3.6, -9.8, 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#d9f99d';
    ctx.beginPath();
    ctx.arc(-player.facing * 4.5, -14.5 + Math.sin(time * 5) * 0.4, 1.1, 0, Math.PI * 2);
    ctx.fill();

    // Rising queasy green stink bubbles drifting above Rick's cap
    for (let i = 0; i < 3; i++) {
      const cycle = (time * 0.85 + i * 0.34) % 1;
      const fx = Math.sin(time * 2.6 + i * 2.1) * 7 + (i - 1) * 4;
      const fy = -20 - cycle * 15;
      const fade = (1 - cycle) * 0.72;
      ctx.fillStyle = `rgba(163, 230, 53, ${fade.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.4 + (1 - cycle) * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Grizzled mustache
  ctx.fillStyle = hangoverActive ? '#94a3b8' : '#cbd5e1';
  ctx.fillRect(-5 + player.facing * 2, -9, 10, 3);

  // Hangover puke stream when picking up mushroom/moonshine while sobering up
  if (pukeTimer > 0 && !death) {
    const dir = player.facing;
    const pukeFrac = Math.min(1, pukeTimer / 0.7);
    const alpha = Math.min(1, pukeTimer * 3.5);
    const mouthX = dir * 5.5;
    const mouthY = -5.5;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Wide gagging mouth
    ctx.fillStyle = '#365314';
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY, 3.2, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Main arcing vomit jet
    ctx.strokeStyle = '#65a30d';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mouthX, mouthY);
    ctx.quadraticCurveTo(mouthX + dir * 13, mouthY + 3, mouthX + dir * (19 + pukeFrac * 4), mouthY + 20);
    ctx.stroke();

    ctx.strokeStyle = '#a3e635';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(mouthX, mouthY);
    ctx.quadraticCurveTo(mouthX + dir * 12, mouthY + 2.5, mouthX + dir * (17 + pukeFrac * 3), mouthY + 18);
    ctx.stroke();

    // Flowing chunky globs
    for (let i = 0; i < 4; i++) {
      const flow = ((time * 4.5 + i * 0.25) % 1);
      const gx = mouthX + dir * (6 + flow * 15);
      const gy = mouthY + flow * flow * 22 + Math.sin(time * 24 + i) * 1.4;
      ctx.fillStyle = i % 2 === 0 ? '#84cc16' : '#bef264';
      ctx.beginPath();
      ctx.arc(gx, gy, 2.1 - flow * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // Flat cap (on head unless blown off)
  if (drawHat) {
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(0, -17, 11, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(player.facing > 0 ? 0 : -11, -17, 11, 3);
  }

  // Orbiting dizzy stars when mushroom Nausea is active
  if (nauseaIntensity > 0 && !death) {
    for (let i = 0; i < 3; i++) {
      const angle = time * 5.2 + i * ((Math.PI * 2) / 3);
      const sx = Math.cos(angle) * 14;
      const sy = -24 + Math.sin(angle) * 4.5;
      ctx.fillStyle =
        i % 2 === 0
          ? `rgba(190, 242, 100, ${(0.92 * nauseaIntensity).toFixed(3)})`
          : `rgba(216, 180, 254, ${(0.92 * nauseaIntensity).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Enlightened Chain Multiplier badge above Rick's head
  if (moonshineIntensity > 0 && nauseaIntensity > 0 && enlightenedChain >= 2 && !death) {
    const tier = getEnlightenedChainTier(enlightenedChain);
    const bobY = -38 + Math.sin(time * 8.5) * 1.6;
    const badgeScale =
      enlightenedChain >= 5 ? 1.06 + Math.sin(time * 14) * 0.05 : 1;
    const text = `x${enlightenedChain}`;

    ctx.save();
    ctx.translate(0, bobY);
    ctx.scale(badgeScale, badgeScale);
    ctx.font = '900 11px ui-monospace, SFMono-Regular, monospace';
    const tw = ctx.measureText(text).width;
    const pw = tw + 12;
    const ph = 16;

    ctx.fillStyle = tier.bg;
    ctx.beginPath();
    ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 999);
    ctx.fill();
    ctx.strokeStyle = tier.border;
    ctx.lineWidth = enlightenedChain >= 5 ? 2 : 1.5;
    ctx.stroke();

    ctx.fillStyle = tier.color;
    ctx.textAlign = 'center';
    ctx.fillText(text, 0, 3.8);
    ctx.restore();
  }

  // Tool: Jackhammer when upgrade is active, otherwise Rick's trusty shovel
  if (drawShovel && buffActive) {
    const isHammering = player.digSwingTimer > 0;
    const jitter = isHammering ? Math.sin(time * 95) * 2.4 : Math.sin(time * 28) * 0.7;
    const thrust = isHammering ? 5 + Math.abs(Math.sin(time * 80)) * 4 : 2;
    const toolRot = player.aimAngle - Math.PI / 2;
    const pivotX = Math.cos(player.aimAngle) * (6 + thrust + jitter);
    const pivotY = Math.sin(player.aimAngle) * (6 + thrust + jitter) + 2;

    if (!handsUp) {
      ctx.strokeStyle = coatTint;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(player.facing * 5, 1);
      ctx.lineTo(pivotX - Math.cos(player.aimAngle) * 3, pivotY - Math.sin(player.aimAngle) * 3);
      ctx.stroke();

      ctx.fillStyle = headTint;
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(toolRot);
    drawJackhammerSprite(ctx, isHammering, goldRushIntensity > 0);
    ctx.restore();
  } else if (drawShovel) {
    const isSwinging = player.digSwingTimer > 0;
    const p = isSwinging ? 1 - Math.min(1, player.digSwingTimer / 0.17) : 0;
    const dir = player.facing;

    let scoopOffset = 0;
    let thrust = 0;
    let hasDirtOnBlade = false;

    if (isSwinging) {
      if (p < 0.32) {
        // 1. Plunge shovel forward into the dirt
        const t = p / 0.32;
        thrust = t * 10;
        scoopOffset = -0.45 * dir * t;
      } else if (p < 0.78) {
        // 2. Scoop & lift through an arc
        const t = (p - 0.32) / 0.46;
        thrust = 10 - t * 4;
        scoopOffset = (-0.45 + t * 1.2) * dir;
        hasDirtOnBlade = t < 0.85;
      } else {
        // 3. Fling dirt and recover
        const t = (p - 0.78) / 0.22;
        thrust = 6 * (1 - t);
        scoopOffset = 0.75 * (1 - t) * dir;
      }
    }

    const activeAimAngle = player.aimAngle + scoopOffset;
    const shovelRot = activeAimAngle - Math.PI / 2;
    const pivotX = Math.cos(activeAimAngle) * (5 + thrust);
    const pivotY = Math.sin(activeAimAngle) * (5 + thrust) + 2;

    // Arm & hand gripping the shovel handle
    if (!handsUp) {
      ctx.strokeStyle = coatTint;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(dir * 5, 1);
      ctx.lineTo(pivotX - Math.cos(activeAimAngle) * 2, pivotY - Math.sin(activeAimAngle) * 2);
      ctx.stroke();

      ctx.fillStyle = headTint;
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(shovelRot);

    // Handle
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(0, 14);
    ctx.stroke();

    // Blade
    ctx.fillStyle = buffActive ? '#38bdf8' : '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(-6, 13);
    ctx.lineTo(6, 13);
    ctx.lineTo(0, 23);
    ctx.closePath();
    ctx.fill();

    // Dirt clump being scooped on blade
    if (hasDirtOnBlade) {
      ctx.fillStyle = '#784829';
      ctx.beginPath();
      ctx.arc(0, 17, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 180-degree motion swoosh arc during the scoop sweep
    if (isSwinging && p >= 0.25 && p <= 0.85) {
      ctx.strokeStyle = buffActive
        ? 'rgba(56, 189, 248, 0.5)'
        : 'rgba(251, 191, 36, 0.42)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 2, 26, player.aimAngle - Math.PI * 0.48, player.aimAngle + Math.PI * 0.48);
      ctx.stroke();
    }
  }

  if (shockedActive) {
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-16, -18);
    ctx.lineTo(-10, -7);
    ctx.lineTo(-17, 4);
    ctx.moveTo(16, -15);
    ctx.lineTo(10, -4);
    ctx.lineTo(17, 8);
    ctx.stroke();
  }

  ctx.restore();

  // Flying flat cap during dynamite, tommy_gun, or cornered hit-squad death
  if (
    death &&
    (death.cause === 'dynamite' || death.cause === 'tommy_gun' || death.cause === 'cave_in')
  ) {
    ctx.save();
    ctx.translate(
      death.originX + PLAYER_WIDTH / 2 + death.hatVx * death.timer - cameraX,
      death.originY - cameraY + death.hatOffsetY
    );
    ctx.rotate(death.hatRot);
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function drawDeathOverlayEffects(
  ctx: CanvasRenderingContext2D,
  death: DeathSequence,
  player: PlayerState,
  cameraX: number,
  cameraY: number
): void {
  const t = death.timer;
  const px = player.x + PLAYER_WIDTH / 2 - cameraX;
  const py = player.y - cameraY + PLAYER_HEIGHT / 2;

  if (death.cause === 'dynamite') {
    const ex = (death.impactX ?? death.originX + PLAYER_WIDTH / 2) - cameraX;
    const ey = (death.impactY ?? death.originY + PLAYER_HEIGHT / 2) - cameraY;
    if (t < 0.45) {
      const p = t / 0.45;
      ctx.strokeStyle = `rgba(251, 146, 60, ${1 - p})`;
      ctx.lineWidth = 6 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(ex, ey, 14 + p * 95, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = `rgba(254, 240, 138, ${(1 - p) * 0.7})`;
      ctx.beginPath();
      ctx.arc(ex, ey, 28 * (1 - p), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (death.cause === 'falling_rubble') {
    // Pile of heavy rock/rubble slabs resting directly on Rick
    const crush = Math.min(1, t / 0.16);
    const dropY = py - 24 * (1 - crush);
    ctx.save();
    ctx.translate(px, dropY);
    const rocks = [
      { ox: -12, oy: 2, r: 12, c: '#64748b' },
      { ox: 10, oy: 3, r: 11, c: '#475569' },
      { ox: 0, oy: -4, r: 14, c: '#78716c' },
    ];
    for (const r of rocks) {
      ctx.fillStyle = r.c;
      ctx.beginPath();
      ctx.arc(r.ox, r.oy, r.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  } else if (death.cause === 'cave_in') {
    // Point-blank tracers & muzzle flashes from the rappelling hit squad overhead
    const originY = Math.max(12, (death.impactY ?? death.originY - 26) - cameraY);
    if (t < 0.85 && Math.sin(t * 44) > -0.25) {
      const muzzles = [px - 32, px + 32];
      for (const mx of muzzles) {
        ctx.fillStyle = 'rgba(253, 224, 71, 0.92)';
        ctx.beginPath();
        ctx.arc(mx, originY, 6 + Math.sin(t * 58) * 2.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(254, 240, 138, 0.9)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(mx, originY);
        ctx.lineTo(px + Math.sin(t * 33 + mx) * 6, py - 2);
        ctx.stroke();
      }
    }
  } else if (death.cause === 'steam_pipe') {
    // Comic billowing steam puffs around Rick
    for (let i = 0; i < 4; i++) {
      const angle = i * 1.57 + t * 5;
      const dist = 14 + t * 24;
      ctx.fillStyle = `rgba(241, 245, 249, ${Math.max(0, 0.7 - t * 0.55)})`;
      ctx.beginPath();
      ctx.arc(px + Math.cos(angle) * dist, py + Math.sin(angle) * dist, 13, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (death.cause === 'tar_fire') {
    for (let i = 0; i < 5; i++) {
      const fx = px - 14 + i * 7;
      const fh = 18 + Math.sin(t * 24 + i * 2) * 8;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(239, 68, 68, 0.85)' : 'rgba(251, 146, 60, 0.88)';
      ctx.beginPath();
      ctx.moveTo(fx - 5, py + 14);
      ctx.lineTo(fx, py + 14 - fh);
      ctx.lineTo(fx + 5, py + 14);
      ctx.closePath();
      ctx.fill();
    }
  } else if (death.cause === 'tommy_gun') {
    // Muzzle flash & tracers straight from the surface Tommy-gunner
    const gx = (death.impactX ?? PLAYFIELD_WIDTH / 2 + 122) - cameraX;
    const gy = (death.impactY ?? SURFACE_GROUND_ROW * TILE_SIZE - 26) - cameraY;
    if (t < 0.8 && Math.sin(t * 42) > -0.2) {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.92)';
      ctx.beginPath();
      ctx.arc(gx, gy, 7 + Math.sin(t * 60) * 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(254, 240, 138, 0.92)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(px + Math.sin(t * 31) * 5, py - 4);
      ctx.moveTo(gx, gy + 2);
      ctx.lineTo(px - 6, py + 5);
      ctx.stroke();
    }
  } else if (death.cause === 'spotlight') {
    // Muzzle flash streaks from above
    if (Math.sin(t * 28) > 0.25) {
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(px - 18, 12);
      ctx.lineTo(px - 10, py - 20);
      ctx.moveTo(px + 14, 12);
      ctx.lineTo(px + 8, py - 18);
      ctx.stroke();
    }
  } else if (death.cause === 'digworm') {
    // Snapping ivory-gold Digworm mandibles clamping around Rick
    const clamp = Math.min(1, t / 0.25);
    const jawAngle = (1 - clamp) * 0.55 + 0.08;
    ctx.save();
    ctx.translate(px, py);
    for (const side of [-1, 1] as const) {
      ctx.save();
      ctx.translate(side * 22, 6);
      ctx.rotate(side * jawAngle);
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-side * 10, -20, -side * 22, -24);
      ctx.quadraticCurveTo(-side * 8, -10, 0, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  } else if (death.cause === 'lizard_shot') {
    // Plasma burst halo & crackling green bolt impact
    if (t < 0.65) {
      const p = t / 0.65;
      ctx.strokeStyle = `rgba(74, 222, 128, ${(1 - p).toFixed(2)})`;
      ctx.lineWidth = 4 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(px, py, 10 + p * 46, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (death.cause === 'spider_shock') {
    // Crackling cyan-gold lightning arcs jumping around electrocuted Rick
    for (let i = 0; i < 3; i++) {
      const a0 = t * 14 + i * 2.1;
      ctx.strokeStyle = i % 2 === 0 ? '#67e8f9' : '#fde047';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(a0) * 18, py + Math.sin(a0) * 18);
      ctx.lineTo(px + Math.cos(a0 + 1.1) * 8, py + Math.sin(a0 + 1.1) * 10);
      ctx.lineTo(px - Math.cos(a0) * 16, py - Math.sin(a0) * 16);
      ctx.stroke();
    }
  } else if (death.cause === 'bile_spider') {
    // Expanding toxic yellow-green bile cloud & tar-splat droplets around Rick
    if (t < 0.7) {
      const p = t / 0.7;
      ctx.strokeStyle = `rgba(234, 179, 8, ${(1 - p).toFixed(2)})`;
      ctx.lineWidth = 4.5 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(px, py, 12 + p * 48, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

