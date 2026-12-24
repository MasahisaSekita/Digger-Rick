import { useEffect, useRef } from 'react';
import type { GamePhase } from '../game/types';

export interface RickStatusPortraitProps {
  phase: GamePhase;
  extraLives: number;
  moonshineTimer: number;
  moonshineGrace: boolean;
  nauseaTimer: number;
  enlightenedActive: boolean;
  enlightenedChain: number;
  goldRushTimer: number;
  hangoverTimer: number;
  pukeTimer: number;
  flinchTimer: number;
  tarBlindTimer: number;
  shockTimer: number;
  sharpEdgeTimer: number;
  suspicion: number;
  mobAlerted: boolean;
}

type PortraitMood =
  | 'dead'
  | 'puking'
  | 'shocked'
  | 'flinch'
  | 'hangover'
  | 'enlightened'
  | 'gold_rush'
  | 'moonshine'
  | 'nausea'
  | 'panic'
  | 'tarred'
  | 'normal';

function resolveMood(p: RickStatusPortraitProps): PortraitMood {
  if (p.phase === 'dying' || p.phase === 'gameover') return 'dead';
  if (p.pukeTimer > 0) return 'puking';
  if (p.shockTimer > 0) return 'shocked';
  if (p.flinchTimer > 0) return 'flinch';
  if (p.enlightenedActive || (p.moonshineTimer > 0 && p.nauseaTimer > 0)) return 'enlightened';
  if (p.hangoverTimer > 0) return 'hangover';
  if (p.goldRushTimer > 0) return 'gold_rush';
  if (p.moonshineTimer > 0) return 'moonshine';
  if (p.nauseaTimer > 0) return 'nausea';
  if (p.mobAlerted && p.suspicion >= 65) return 'panic';
  if (p.tarBlindTimer > 0) return 'tarred';
  return 'normal';
}

const MOOD_THEME: Record<
  PortraitMood,
  { border: string; bgTop: string; bgBot: string; glow: string; label: string }
> = {
  dead: {
    border: 'rgba(239, 68, 68, 0.8)',
    bgTop: '#291114',
    bgBot: '#0f0709',
    glow: '0 0 12px rgba(239, 68, 68, 0.45)',
    label: 'DOWN',
  },
  puking: {
    border: 'rgba(132, 204, 22, 0.9)',
    bgTop: '#1f3310',
    bgBot: '#0d1908',
    glow: '0 0 14px rgba(132, 204, 22, 0.5)',
    label: 'SICK!',
  },
  shocked: {
    border: 'rgba(34, 211, 238, 0.96)',
    bgTop: '#083344',
    bgBot: '#04121b',
    glow: '0 0 16px rgba(34, 211, 238, 0.65)',
    label: 'ZAPPED!',
  },
  flinch: {
    border: 'rgba(251, 146, 60, 0.98)',
    bgTop: '#451a08',
    bgBot: '#180a08',
    glow: '0 0 16px rgba(249, 115, 22, 0.65)',
    label: 'WHOA!',
  },
  hangover: {
    border: 'rgba(161, 112, 69, 0.85)',
    bgTop: '#2b1d12',
    bgBot: '#140d08',
    glow: '0 0 10px rgba(146, 98, 57, 0.4)',
    label: 'HUNGOVER',
  },
  enlightened: {
    border: 'rgba(232, 121, 249, 0.95)',
    bgTop: '#2e1065',
    bgBot: '#091529',
    glow: '0 0 16px rgba(217, 70, 239, 0.6)',
    label: 'ENLIGHTENED',
  },
  gold_rush: {
    border: 'rgba(250, 204, 21, 0.95)',
    bgTop: '#422006',
    bgBot: '#170d03',
    glow: '0 0 16px rgba(250, 204, 21, 0.55)',
    label: 'GOLD RUSH',
  },
  moonshine: {
    border: 'rgba(52, 211, 153, 0.9)',
    bgTop: '#063d2d',
    bgBot: '#041c16',
    glow: '0 0 14px rgba(16, 185, 129, 0.48)',
    label: 'TIPSY',
  },
  nausea: {
    border: 'rgba(163, 230, 53, 0.85)',
    bgTop: '#262f12',
    bgBot: '#151026',
    glow: '0 0 12px rgba(163, 230, 53, 0.42)',
    label: 'NAUSEA',
  },
  panic: {
    border: 'rgba(248, 113, 113, 0.88)',
    bgTop: '#331217',
    bgBot: '#110a12',
    glow: '0 0 12px rgba(248, 113, 113, 0.48)',
    label: 'HEAT!',
  },
  tarred: {
    border: 'rgba(217, 119, 6, 0.9)',
    bgTop: '#26180d',
    bgBot: '#0f0a06',
    glow: '0 0 12px rgba(180, 83, 9, 0.45)',
    label: 'TARRED!',
  },
  normal: {
    border: 'rgba(100, 116, 139, 0.72)',
    bgTop: '#162033',
    bgBot: '#090e1a',
    glow: '0 2px 10px rgba(0, 0, 0, 0.45)',
    label: 'RICK',
  },
};

function drawPortraitFrame(
  ctx: CanvasRenderingContext2D,
  p: RickStatusPortraitProps,
  time: number
): void {
  const size = 54;
  const mood = resolveMood(p);
  const theme = MOOD_THEME[mood];
  const isGold = p.goldRushTimer > 0 && mood !== 'dead';
  const wear = p.extraLives >= 2 ? 0 : p.extraLives === 1 ? 1 : 2;

  ctx.save();
  ctx.clearRect(0, 0, size * 3, size * 3);
  ctx.scale(3, 3);

  // Portrait backdrop gradient
  const bg = ctx.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0, theme.bgTop);
  bg.addColorStop(1, theme.bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  if (mood === 'flinch') {
    const flashAlpha = Math.min(0.42, p.flinchTimer * 0.7);
    ctx.fillStyle = `rgba(251, 146, 60, ${flashAlpha.toFixed(2)})`;
    ctx.fillRect(0, 0, size, size);
  }

  // Background aura flares for special states
  if (mood === 'enlightened') {
    const pulse = 0.5 + 0.5 * Math.sin(time * 7);
    const halo = ctx.createRadialGradient(27, 29, 3, 27, 29, 26);
    halo.addColorStop(0, isGold ? 'rgba(254, 240, 138, 0.48)' : 'rgba(232, 121, 249, 0.42)');
    halo.addColorStop(0.6, `rgba(52, 211, 153, ${(0.22 + 0.14 * pulse).toFixed(2)})`);
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size, size);
  } else if (isGold) {
    const halo = ctx.createRadialGradient(27, 29, 4, 27, 29, 25);
    halo.addColorStop(0, 'rgba(254, 240, 138, 0.36)');
    halo.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size, size);
  }

  // Subtle reactive head motion
  let ox = 0;
  let oy = 0;
  let rot = 0;
  if (mood === 'moonshine') {
    rot = Math.sin(time * 4.2) * 0.08;
    oy = Math.sin(time * 8.4) * 0.7;
  } else if (mood === 'nausea') {
    ox = Math.sin(time * 7.5) * 1.1;
    rot = Math.sin(time * 5.2) * 0.07;
  } else if (mood === 'puking') {
    ox = Math.sin(time * 36) * 0.8;
    oy = 2;
    rot = 0.09;
  } else if (mood === 'shocked') {
    ox = Math.sin(time * 66) * 1.9;
    oy = Math.cos(time * 58) * 1.2;
    rot = Math.sin(time * 48) * 0.08;
  } else if (mood === 'flinch') {
    ox = Math.sin(time * 54) * 1.6;
    oy = Math.cos(time * 47) * 1.0 - 0.8;
    rot = Math.sin(time * 42) * 0.09;
  } else if (mood === 'hangover') {
    oy = 1 + Math.sin(time * 2.2) * 0.5;
    rot = Math.sin(time * 1.9) * 0.04;
  } else if (mood === 'panic') {
    ox = Math.sin(time * 26) * 0.65;
  } else if (mood === 'enlightened') {
    oy = Math.sin(time * 4.8) * 0.9;
  }

  ctx.save();
  ctx.translate(27 + ox, 31 + oy);
  ctx.rotate(rot);

  // Coat shoulders silhouette peeking at bottom of portrait (gritty weathered collar)
  ctx.fillStyle = mood === 'hangover' || mood === 'puking' ? '#3f4a3c' : '#334155';
  ctx.beginPath();
  ctx.roundRect(-19, 11, 38, 16, 7);
  ctx.fill();
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-10, 13, 20, 14);
  // Dirt scuffs on coat shoulder
  ctx.fillStyle = 'rgba(78, 49, 29, 0.45)';
  ctx.fillRect(-15, 14, 5, 3);
  ctx.fillRect(10, 15, 4, 2.5);

  // Skin tone (weathered gravedigger tan, cyan-shocked, or sickly green)
  const skinColor =
    mood === 'shocked'
      ? Math.sin(time * 50) > 0
        ? '#cffafe'
        : '#22d3ee'
      : mood === 'puking'
      ? '#84cc16'
      : mood === 'hangover'
      ? '#a9c96b'
      : mood === 'nausea'
      ? '#c6d68f'
      : mood === 'dead'
      ? '#a8a29e'
      : '#d6a485';

  // Scraggly gray side hair tufts poking out by ears
  ctx.fillStyle = mood === 'hangover' ? '#64748b' : '#94a3b8';
  ctx.beginPath();
  ctx.moveTo(-14, -10);
  ctx.lineTo(-17, -6);
  ctx.lineTo(-14.5, -4);
  ctx.lineTo(-16.5, -1);
  ctx.lineTo(-13.5, 1);
  ctx.moveTo(14, -10);
  ctx.lineTo(17, -6);
  ctx.lineTo(14.5, -4);
  ctx.lineTo(16.5, -1);
  ctx.lineTo(13.5, 1);
  ctx.fill();

  // Notched ears
  ctx.fillStyle = skinColor;
  ctx.beginPath();
  ctx.arc(-14.5, -1, 3.2, 0, Math.PI * 2);
  ctx.arc(14.5, -1, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Craggy square-jaw head
  ctx.fillStyle = skinColor;
  ctx.beginPath();
  ctx.roundRect(-14, -15, 28, 28, 7.5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Earthy dirt smudges & weathered cheekbone shadows
  ctx.fillStyle = 'rgba(78, 49, 29, 0.3)';
  ctx.beginPath();
  ctx.ellipse(-9.5, 4.5, 4.2, 2.6, -0.3, 0, Math.PI * 2);
  ctx.ellipse(9, -8.5, 3.8, 1.8, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(60, 35, 18, 0.24)';
  ctx.fillRect(-5, 9.5, 9, 2.5);

  // Coarse 5-o'clock jaw stubble
  ctx.fillStyle = 'rgba(30, 41, 59, 0.48)';
  for (const [sx, sy] of [
    [-11, 5],
    [-9.5, 8],
    [-7.5, 10.5],
    [-4.5, 11.2],
    [0.5, 11.4],
    [5, 11],
    [8.5, 9.5],
    [10.5, 6.5],
    [-11.5, 2],
    [11, 3],
  ]) {
    ctx.fillRect(sx, sy, 1.1, 1.1);
  }

  // Forehead worry wrinkles
  ctx.strokeStyle = 'rgba(92, 52, 32, 0.42)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-6, -11.5);
  ctx.quadraticCurveTo(0, -12.4, 5.5, -11.3);
  ctx.moveTo(-4, -9.8);
  ctx.lineTo(3.5, -9.6);
  ctx.stroke();

  // Worn, dirty bandage on right cheekbone
  ctx.save();
  ctx.translate(8.5, 1.2);
  ctx.rotate(-0.28);
  ctx.fillStyle = '#d6cab8';
  ctx.strokeStyle = 'rgba(68, 52, 36, 0.6)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.roundRect(-3.8, -1.7, 7.6, 3.4, 0.9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#bfb19d';
  ctx.fillRect(-1.3, -1.4, 2.6, 2.8);
  ctx.restore();

  // Jagged healed scar across left brow & cheek
  ctx.strokeStyle = 'rgba(138, 66, 52, 0.85)';
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-9.2, -10.5);
  ctx.lineTo(-4.8, -1.2);
  ctx.stroke();
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-8.2, -8.2);
  ctx.lineTo(-6.2, -9.0);
  ctx.moveTo(-7.1, -5.6);
  ctx.lineTo(-5.1, -6.4);
  ctx.stroke();

  // Progressive battle wear based on remaining extra lives (2 = clean, 1 = scuffed, 0 = battered)
  if (wear >= 1) {
    // 1+ hits taken: cheek scuff, mild under-eye bruise, and chin nick
    ctx.fillStyle = wear === 1 ? 'rgba(91, 33, 182, 0.24)' : 'rgba(76, 29, 149, 0.56)';
    ctx.beginPath();
    ctx.ellipse(-6.0, -2.3, wear === 1 ? 3.8 : 5.0, wear === 1 ? 2.4 : 3.5, -0.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(78, 49, 29, 0.36)';
    ctx.beginPath();
    ctx.ellipse(2.5, -10.8, 4.4, 1.8, 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Small chin / jaw scrape
    ctx.strokeStyle = 'rgba(153, 27, 27, 0.65)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-5.4, 10.2);
    ctx.lineTo(-2.6, 11.4);
    ctx.stroke();
  }

  if (wear >= 2) {
    // 0 extra lives: full Doom-style battered & bruised look
    ctx.fillStyle = 'rgba(49, 46, 129, 0.44)';
    ctx.beginPath();
    ctx.ellipse(-6.2, -1.3, 4.2, 2.2, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // Tired dark bag under right eye
    ctx.fillStyle = 'rgba(88, 28, 135, 0.32)';
    ctx.beginPath();
    ctx.ellipse(5.8, -1.0, 3.6, 1.5, 0.12, 0, Math.PI * 2);
    ctx.fill();

    // Cross-taped plaster on left forehead/brow
    ctx.save();
    ctx.translate(-8.4, -10.2);
    ctx.rotate(0.42);
    ctx.fillStyle = '#e7dec8';
    ctx.strokeStyle = 'rgba(68, 52, 36, 0.65)';
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.roundRect(-3.4, -1.3, 6.8, 2.6, 0.7);
    ctx.fill();
    ctx.stroke();
    ctx.rotate(-0.84);
    ctx.beginPath();
    ctx.roundRect(-3.2, -1.2, 6.4, 2.4, 0.7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Nose bridge / right cheek crimson graze
    ctx.strokeStyle = 'rgba(185, 28, 28, 0.72)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(-1.2, -1.8);
    ctx.lineTo(2.4, -0.5);
    ctx.moveTo(6.2, 4.2);
    ctx.lineTo(9.4, 5.4);
    ctx.stroke();
  }

  // Flushed cheeks for Moonshine / Nausea / Hangover / Puking
  if (mood === 'moonshine') {
    ctx.fillStyle = 'rgba(251, 113, 133, 0.55)';
    ctx.beginPath();
    ctx.ellipse(-8.5, 2, 3.4, 2, 0, 0, Math.PI * 2);
    ctx.ellipse(8.5, 2, 3.4, 2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === 'hangover' || mood === 'nausea' || mood === 'puking') {
    ctx.fillStyle =
      mood === 'puking' ? 'rgba(101, 163, 13, 0.72)' : 'rgba(132, 204, 22, 0.45)';
    ctx.beginPath();
    ctx.ellipse(-8.5, 2, 3.8, 2.5, 0, 0, Math.PI * 2);
    ctx.ellipse(8.5, 2, 3.8, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyes & brows
  const leftX = -5.6;
  const rightX = 5.6;
  const eyeY = -3.6;

  if (mood === 'dead') {
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (const ex of [leftX, rightX]) {
      ctx.beginPath();
      ctx.moveTo(ex - 2.6, eyeY - 2.6);
      ctx.lineTo(ex + 2.6, eyeY + 2.6);
      ctx.moveTo(ex + 2.6, eyeY - 2.6);
      ctx.lineTo(ex - 2.6, eyeY + 2.6);
      ctx.stroke();
    }
  } else if (mood === 'flinch' || mood === 'shocked') {
    // Wide startled eyes with pinprick pupils + high shocked eyebrows
    for (const ex of [leftX, rightX]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, eyeY - 0.4, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(ex, eyeY - 0.4, 1.05, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(leftX - 3.6, eyeY - 5.2);
    ctx.quadraticCurveTo(leftX, eyeY - 6.6, leftX + 3.2, eyeY - 4.8);
    ctx.moveTo(rightX - 3.2, eyeY - 4.8);
    ctx.quadraticCurveTo(rightX, eyeY - 6.6, rightX + 3.6, eyeY - 5.2);
    ctx.stroke();
  } else if (mood === 'puking') {
    ctx.strokeStyle = '#365314';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    // Squeezed > < wince eyes
    ctx.beginPath();
    ctx.moveTo(leftX - 3, eyeY - 2);
    ctx.lineTo(leftX + 1.5, eyeY);
    ctx.lineTo(leftX - 3, eyeY + 2);
    ctx.moveTo(rightX + 3, eyeY - 2);
    ctx.lineTo(rightX - 1.5, eyeY);
    ctx.lineTo(rightX + 3, eyeY + 2);
    ctx.stroke();
  } else if (mood === 'hangover') {
    // Heavy dark olive eyebags + half-shut bloodshot eyes
    ctx.fillStyle = '#fef2f2';
    ctx.beginPath();
    ctx.ellipse(leftX, eyeY + 0.6, 3.4, 1.8, 0, 0, Math.PI);
    ctx.ellipse(rightX, eyeY + 0.6, 3.4, 1.8, 0, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(leftX - 2.6, eyeY + 0.6, 1.2, 0.7);
    ctx.fillRect(rightX + 1.4, eyeY + 0.6, 1.2, 0.7);
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(leftX, eyeY + 0.8, 1.1, 0, Math.PI * 2);
    ctx.arc(rightX, eyeY + 0.8, 1.1, 0, Math.PI * 2);
    ctx.fill();

    // Heavy drooping lids & bags
    ctx.strokeStyle = '#365314';
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(leftX - 3.6, eyeY);
    ctx.lineTo(leftX + 3.4, eyeY + 0.8);
    ctx.moveTo(rightX - 3.4, eyeY + 0.8);
    ctx.lineTo(rightX + 3.6, eyeY);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(54, 83, 20, 0.65)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(leftX, eyeY + 1.4, 3.3, 0.15, Math.PI - 0.15);
    ctx.arc(rightX, eyeY + 1.4, 3.3, 0.15, Math.PI - 0.15);
    ctx.stroke();
  } else if (mood === 'enlightened') {
    // Wide hypnotic swirling eyes
    for (let i = 0; i < 2; i++) {
      const ex = i === 0 ? leftX : rightX;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, eyeY, 3.9, 0, Math.PI * 2);
      ctx.fill();

      const a = time * 6 + i * Math.PI;
      ctx.strokeStyle = isGold ? '#eab308' : '#d946ef';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ex, eyeY, 2.6, a, a + Math.PI * 1.35);
      ctx.stroke();

      ctx.fillStyle = isGold ? '#fef08a' : '#22d3ee';
      ctx.beginPath();
      ctx.arc(ex + Math.cos(a) * 0.7, eyeY + Math.sin(a) * 0.7, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mood === 'gold_rush') {
    // Gleaming golden eyes with animated star glint
    for (const ex of [leftX, rightX]) {
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(ex, eyeY, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.arc(ex, eyeY, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ex - 0.6, eyeY - 2.7, 1.2, 5.4);
      ctx.fillRect(ex - 2.7, eyeY - 0.6, 5.4, 1.2);
    }
  } else if (mood === 'moonshine') {
    // Relaxed half-lidded tipsy eyes with cross-eyed/offset pupils
    for (let i = 0; i < 2; i++) {
      const ex = i === 0 ? leftX : rightX;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, eyeY, 3.4, 0, Math.PI * 2);
      ctx.fill();
      const px = ex + (i === 0 ? 1.0 : -0.4) + Math.sin(time * 2.5) * 0.5;
      const py = eyeY + 0.7;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(px, py, 1.45, 0, Math.PI * 2);
      ctx.fill();
      // Heavy relaxed upper lid
      ctx.fillStyle = skinColor;
      ctx.fillRect(ex - 3.8, eyeY - 3.8, 7.6, 2.6);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ex - 3.6, eyeY - 1.1);
      ctx.lineTo(ex + 3.6, eyeY - 1.1);
      ctx.stroke();
    }
  } else if (mood === 'nausea') {
    // Dizzy spinning uneven pupils
    for (let i = 0; i < 2; i++) {
      const ex = i === 0 ? leftX : rightX;
      ctx.fillStyle = '#ecfccb';
      ctx.beginPath();
      ctx.arc(ex, eyeY, 3.6, 0, Math.PI * 2);
      ctx.fill();
      const angle = time * (i === 0 ? 7.5 : -6.5);
      ctx.fillStyle = '#365314';
      ctx.beginPath();
      ctx.arc(ex + Math.cos(angle) * 1.4, eyeY + Math.sin(angle) * 1.4, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#365314';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
  } else if (mood === 'tarred') {
    // One eye squeezed shut > against oil stinging, other eye squinting upward
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(leftX - 3.2, eyeY - 1.8);
    ctx.lineTo(leftX + 1.8, eyeY);
    ctx.lineTo(leftX - 3.2, eyeY + 1.8);
    ctx.stroke();

    // Right eye half-open squint clearly visible beneath crude oil
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(rightX, eyeY + 0.2, 3.4, 2.0, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(rightX - 0.3, eyeY + 0.2, 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = skinColor;
    ctx.fillRect(rightX - 3.6, eyeY - 3.4, 7.2, 2.0);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(rightX - 3.4, eyeY - 1.3);
    ctx.lineTo(rightX + 3.5, eyeY - 1.6);
    ctx.stroke();

    // Tight furrowed brows
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(leftX - 3.8, eyeY - 4.4);
    ctx.lineTo(leftX + 3.0, eyeY - 2.6);
    ctx.moveTo(rightX - 3.0, eyeY - 2.8);
    ctx.lineTo(rightX + 3.8, eyeY - 4.6);
    ctx.stroke();
  } else {
    // Normal or Panic (asymmetric grizzled squint & tired eye bags on normal)
    const blinkCycle = time % 3.9;
    const isBlinking = mood === 'normal' && blinkCycle > 3.74;
    if (isBlinking) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(leftX - 3.2, eyeY);
      ctx.lineTo(leftX + 3.2, eyeY);
      ctx.moveTo(rightX - 3.2, eyeY);
      ctx.lineTo(rightX + 3.2, eyeY);
      ctx.stroke();
    } else {
      const dartX = mood === 'panic' ? Math.sin(time * 9) * 1.1 : 0.4;
      for (let i = 0; i < 2; i++) {
        const ex = i === 0 ? leftX : rightX;
        const r = mood === 'panic' ? 3.8 : 3.2;
        ctx.fillStyle = mood === 'normal' ? '#f8fafc' : '#ffffff';
        ctx.beginPath();
        ctx.arc(ex, eyeY, r, 0, Math.PI * 2);
        ctx.fill();
        if (mood === 'normal') {
          // Tiny tired bloodshot fleck
          ctx.fillStyle = 'rgba(220, 38, 38, 0.45)';
          ctx.fillRect(ex - 2.4, eyeY + 0.3, 1.1, 0.7);
        }
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(ex + dartX, eyeY, mood === 'panic' ? 1.25 : 1.35, 0, Math.PI * 2);
        ctx.fill();
        if (mood === 'normal' && i === 0) {
          // Grizzled scarred squint on left eye
          ctx.fillStyle = skinColor;
          ctx.fillRect(ex - 3.5, eyeY - 3.5, 7, 1.9);
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(ex - 3.4, eyeY - 1.5);
          ctx.lineTo(ex + 3.3, eyeY - 1.2);
          ctx.stroke();
        }
      }
      // Permanent tired under-eye fatigue creases
      ctx.strokeStyle = 'rgba(74, 42, 26, 0.52)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(leftX, eyeY + 1.2, 3.2, 0.25, Math.PI - 0.2);
      ctx.arc(rightX, eyeY + 1.2, 3.2, 0.2, Math.PI - 0.25);
      ctx.stroke();
    }
    // Scraggly bushy gray/dark eyebrows
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (mood === 'panic') {
      ctx.moveTo(leftX - 3.8, eyeY - 3.2);
      ctx.lineTo(leftX + 2.8, eyeY - 5);
      ctx.moveTo(rightX - 2.8, eyeY - 5);
      ctx.lineTo(rightX + 3.8, eyeY - 3.2);
    } else {
      ctx.moveTo(leftX - 4.0, eyeY - 4.5);
      ctx.lineTo(leftX + 3.2, eyeY - 3.0);
      ctx.moveTo(rightX - 3.2, eyeY - 3.8);
      ctx.lineTo(rightX + 4.0, eyeY - 4.7);
    }
    ctx.stroke();
  }

  // Slightly crooked weathered gravedigger nose
  ctx.fillStyle = mood === 'puking' ? '#65a30d' : 'rgba(184, 98, 74, 0.62)';
  ctx.beginPath();
  ctx.ellipse(-0.3, 1.1, 2.7, 2.1, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(84, 42, 30, 0.55)';
  ctx.fillRect(-1.4, 1.8, 1.0, 0.9);
  ctx.fillRect(0.6, 1.9, 1.0, 0.9);

  // Shaggy ragged walrus mustache
  ctx.fillStyle = mood === 'hangover' || mood === 'puking' ? '#94a3b8' : '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(-9.5, 4.2);
  ctx.quadraticCurveTo(-5, 1.8, 0, 2.6);
  ctx.quadraticCurveTo(5, 1.8, 9.8, 4.6);
  ctx.lineTo(8.5, 7.6);
  ctx.lineTo(5.6, 6.2);
  ctx.lineTo(3.2, 7.5);
  ctx.lineTo(0, 6.1);
  ctx.lineTo(-3.4, 7.6);
  ctx.lineTo(-6.2, 6.1);
  ctx.lineTo(-8.8, 7.4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.55)';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // Mouth & dramatic puke cascade beneath mustache
  if (mood === 'flinch' || mood === 'shocked') {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, 8.8, 3.6, 3.0, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === 'puking') {
    // Wide gagging mouth + overflowing chunky green vomit waterfall across the bottom of the portrait
    ctx.fillStyle = '#1a2e05';
    ctx.beginPath();
    ctx.ellipse(0, 8.4, 4.6, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Thick flowing vomit torrent pouring straight down over chin & collar
    ctx.fillStyle = '#65a30d';
    ctx.beginPath();
    ctx.moveTo(-4.2, 8.2);
    ctx.quadraticCurveTo(-6.5, 16, -9.5, 25);
    ctx.lineTo(9.5, 25);
    ctx.quadraticCurveTo(6.2, 16, 4.2, 8.2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#84cc16';
    ctx.beginPath();
    ctx.moveTo(-2.6, 8.4);
    ctx.quadraticCurveTo(-3.8, 16, -5.2, 25);
    ctx.lineTo(5.4, 25);
    ctx.quadraticCurveTo(3.5, 16, 2.6, 8.4);
    ctx.closePath();
    ctx.fill();

    // Animated chunky globs & flying splatter droplets above/across collar & chin
    for (let i = 0; i < 6; i++) {
      const flow = (time * 5.2 + i * 0.17) % 1;
      const vx = Math.sin(i * 2.1 + time * 14) * (2.5 + flow * 8.5);
      const vy = 7.5 + flow * 10.5;
      ctx.fillStyle = i % 2 === 0 ? '#bef264' : '#4d7c0f';
      ctx.beginPath();
      ctx.arc(vx, vy, 2.0 - flow * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mood === 'enlightened' || mood === 'gold_rush' || mood === 'moonshine') {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, 6.8, mood === 'moonshine' ? 4.4 : 4.8, 0.1, Math.PI - 0.1);
    ctx.closePath();
    ctx.fill();
    // Missing tooth gap for chopped look
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(1.1, 7.2, 1.5, 2.1);
  } else if (mood === 'hangover' || mood === 'nausea') {
    ctx.strokeStyle = '#365314';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-4, 9);
    ctx.quadraticCurveTo(-1.5, 7.2, 0, 8.8);
    ctx.quadraticCurveTo(2, 10.2, 4, 8.4);
    ctx.stroke();
  } else if (mood === 'tarred') {
    // Tight clenched teeth grimace trying to wipe oil off
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.roundRect(-4.6, 7.4, 9.2, 2.6, 1.1);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4.2, 8.7);
    ctx.lineTo(4.2, 8.7);
    ctx.stroke();
  } else if (mood === 'panic' || mood === 'dead') {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-4.2, 7.2, 8.4, 3.2, 1.2);
    ctx.fill();
  } else {
    // Hard-bitten crooked scowl
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-4.2, 8.8);
    ctx.quadraticCurveTo(0, 7.6, 4.6, 9.5);
    ctx.stroke();
  }

  if (wear >= 2 && mood !== 'puking') {
    // Bruised split-lip notch at mouth corner
    ctx.strokeStyle = 'rgba(185, 28, 28, 0.85)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(2.8, 7.8);
    ctx.lineTo(3.9, 10.2);
    ctx.stroke();
  }

  // Beat-up, dusty, slightly crooked charcoal flat-cap
  ctx.save();
  if (mood === 'dead') {
    ctx.rotate(-0.18);
  } else if (mood === 'flinch') {
    ctx.translate(0, -1.6);
    ctx.rotate(0.08);
  } else if (mood === 'moonshine') {
    ctx.rotate(-0.09 - wear * 0.03);
  } else {
    ctx.rotate(-0.045 - wear * 0.045);
  }
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.ellipse(0, -14.5, 16, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();
  // Dirty patch & worn stitch seam on cap crown
  ctx.fillStyle = 'rgba(78, 49, 29, 0.35)';
  ctx.beginPath();
  ctx.ellipse(-6, -15.5, 4.5, 2.2, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, -20.5);
  ctx.lineTo(0, -13.5);
  ctx.stroke();

  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.roundRect(-14.5, -13.5, 29, 3.6, 1.8);
  ctx.fill();
  // Chipped notch out of visor edge
  ctx.fillStyle = skinColor;
  ctx.fillRect(6.5, -11.3, 2.2, 1.5);
  if (p.sharpEdgeTimer > 0 && mood !== 'dead') {
    // Small orange safety glint on cap when Jackhammer is active
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(-10, -13, 6, 2);
  }
  ctx.restore();

  // Sweat bead (Hangover, Panic, or 0 spare lives remaining)
  if (mood === 'hangover' || mood === 'panic' || (wear >= 2 && mood !== 'dead')) {
    ctx.fillStyle = mood === 'hangover' ? '#bef264' : '#7dd3fc';
    ctx.beginPath();
    ctx.ellipse(10.5, -6.5 + Math.sin(time * 5) * 0.6, 1.5, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Orbiting dizzy stars when Nauseated
  if (mood === 'nausea') {
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < 2; i++) {
      const a = time * 6 + i * Math.PI;
      const sx = Math.cos(a) * 14;
      const sy = -21 + Math.sin(a) * 2.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Crackling lightning around shocked Rick
  if (mood === 'shocked') {
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-18, -14);
    ctx.lineTo(-12, -5);
    ctx.lineTo(-19, 3);
    ctx.moveTo(18, -12);
    ctx.lineTo(13, -3);
    ctx.lineTo(19, 6);
    ctx.stroke();
  }

  // Translucent glossy crude-oil cascade over cap brim, shoulder & side drips (inside head space)
  if (p.tarBlindTimer > 0 && mood !== 'dead') {
    const tarStrength = Math.min(1, p.tarBlindTimer / 0.85);
    const dripSlide = ((time * 2.4) % 1) * 2.8;

    ctx.save();
    // 1. Translucent amber-brown crude-oil glaze over crown of cap & left temple drip path
    // Kept translucent + asymmetric so weathered skin, eye sclera & mustache stay clear underneath
    ctx.fillStyle = `rgba(34, 19, 8, ${(0.56 * tarStrength).toFixed(2)})`;
    ctx.beginPath();
    ctx.moveTo(-15.5, -15.5);
    ctx.quadraticCurveTo(-2, -19.8, 15, -14.2);
    ctx.lineTo(13.8, -10.4);
    // Cascading oil fingers down forehead, left temple & right cheek rim
    ctx.quadraticCurveTo(11.5, -4.5, 12.2, 2.2);
    ctx.quadraticCurveTo(10.2, 4.4, 9.2, -1.5);
    ctx.quadraticCurveTo(8.5, -8.5, 3.8, -9.8);
    ctx.quadraticCurveTo(1.8, -5.2, 0.5, -10.2);
    ctx.quadraticCurveTo(-3.2, -9.8, -5.2, -5.8);
    ctx.quadraticCurveTo(-7.2, -2.6, -8.8, -8.2);
    ctx.quadraticCurveTo(-11.2, -2.0, -10.4, 6.2 + dripSlide * 0.45);
    ctx.quadraticCurveTo(-12.6, 8.0 + dripSlide * 0.45, -13.6, 2.5);
    ctx.quadraticCurveTo(-14.6, -6.5, -15.5, -15.5);
    ctx.closePath();
    ctx.fill();

    // Thick oily sheen edge pooled on the cap visor + left shoulder splash
    ctx.fillStyle = `rgba(22, 13, 6, ${(0.72 * tarStrength).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(-6.5, -14.8, 8.6, 3.4, -0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-13.8, 16.5, 5.2, 3.6, 0.25, 0, Math.PI * 2);
    ctx.ellipse(12.2, 18.0, 4.4, 2.6, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Hanging viscous droplet slowly sliding off cap visor tip & temple
    ctx.beginPath();
    ctx.ellipse(-11.8, -8.8 + dripSlide, 1.5, 2.4, 0, 0, Math.PI * 2);
    ctx.ellipse(10.6, -9.4 + dripSlide * 0.7, 1.25, 2.0, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wet golden-amber crude-oil specular highlights so it reads clearly as shiny liquid oil
    ctx.strokeStyle = `rgba(217, 155, 72, ${(0.58 * tarStrength).toFixed(2)})`;
    ctx.lineWidth = 1.15;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-11.8, -15.8);
    ctx.quadraticCurveTo(-6.2, -17.3, -1.2, -15.5);
    ctx.moveTo(-12.0, -4.5);
    ctx.lineTo(-11.7, 2.8 + dripSlide * 0.35);
    ctx.moveTo(10.6, -7.8);
    ctx.lineTo(10.9, -2.4);
    ctx.stroke();

    ctx.fillStyle = `rgba(255, 242, 204, ${(0.45 * tarStrength).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(-12.1, -9.2 + dripSlide, 0.65, 0, Math.PI * 2);
    ctx.arc(10.3, -9.8 + dripSlide * 0.7, 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}

export function RickStatusPortrait(props: RickStatusPortraitProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const mood = resolveMood(props);
  const theme = MOOD_THEME[mood];
  const isGold = props.goldRushTimer > 0 && mood !== 'dead';
  const hasTarFade = props.tarBlindTimer > 0 && mood !== 'dead';
  const needsContinuousAnim =
    (mood !== 'normal' && mood !== 'dead') || isGold || hasTarFade;

  const isFlinching = props.flinchTimer > 0;
  const hasSharpEdge = props.sharpEdgeTimer > 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (ctx) {
      drawPortraitFrame(ctx, propsRef.current, performance.now() * 0.001);
    }

    if (needsContinuousAnim) {
      let rafId = 0;
      let lastDraw = performance.now();
      const tick = (now: number) => {
        if (!document.hidden && now - lastDraw >= 50) {
          lastDraw = now;
          const c = canvasRef.current;
          const cctx = c?.getContext('2d');
          if (cctx) {
            drawPortraitFrame(cctx, propsRef.current, now * 0.001);
          }
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    }

    // Normal state: schedule redraws right on the 3.9s blink edges instead of staying frozen
    if (mood === 'normal') {
      let timerId = 0;
      const scheduleNextBlinkStep = () => {
        const nowSec = performance.now() * 0.001;
        const cyclePos = nowSec % 3.9;
        const waitMs =
          cyclePos <= 3.74
            ? Math.max(16, Math.ceil((3.76 - cyclePos) * 1000))
            : Math.max(16, Math.ceil((3.92 - cyclePos) * 1000));
        timerId = window.setTimeout(() => {
          const c = canvasRef.current;
          const cctx = c?.getContext('2d');
          if (cctx) {
            drawPortraitFrame(cctx, propsRef.current, performance.now() * 0.001);
          }
          scheduleNextBlinkStep();
        }, waitMs);
      };
      scheduleNextBlinkStep();
      return () => window.clearTimeout(timerId);
    }
  }, [needsContinuousAnim, mood]);

  useEffect(() => {
    if (needsContinuousAnim) return;
    const cctx = canvasRef.current?.getContext('2d');
    if (cctx) {
      drawPortraitFrame(cctx, propsRef.current, performance.now() * 0.001);
    }
  }, [
    needsContinuousAnim,
    props.extraLives,
    isGold,
    hasTarFade,
    props.enlightenedChain,
    props.moonshineGrace,
    isFlinching,
    hasSharpEdge,
  ]);

  return (
    <div
      className="rick-portrait-frame"
      style={{
        borderColor: theme.border,
        boxShadow: theme.glow,
      }}
      title={`Digger Rick: ${theme.label}`}
    >
      <canvas ref={canvasRef} width={162} height={162} className="rick-portrait-canvas" />
      <span
        className="rick-portrait-tag"
        style={{
          color:
            mood === 'enlightened'
              ? '#f5d0fe'
              : mood === 'gold_rush'
              ? '#fef08a'
              : mood === 'flinch'
              ? '#fed7aa'
              : '#e2e8f0',
        }}
      >
        {theme.label}
      </span>
      {props.moonshineGrace && props.moonshineTimer > 0 && (
        <span className="rick-portrait-shield" title="Moonshine 1-Hit Shield Intact">
          +1
        </span>
      )}
    </div>
  );
}
