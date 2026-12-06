export interface IntroSlideMeta {
  readonly id: 'gate' | 'graveyard' | 'fps_dig' | 'triumph';
  readonly stamp: string;
  readonly speaker: string;
  readonly quote: string;
}

export const INTRO_SLIDES: readonly IntroSlideMeta[] = [
  {
    id: 'gate',
    stamp: "11:44 PM • St. Jude's Cemetery Gates",
    speaker: 'Narrator',
    quote:
      'Wrong night to work overtime. One glance at an unmarked black sedan, and the next thing Rick smelled was rain and pine.',
  },
  {
    id: 'graveyard',
    stamp: '11:46 PM • Cold Iron, Fresh Graves',
    speaker: 'Mob Enforcer',
    quote:
      '"No witnesses, no pension, gramps. Grab the shovel and start diggin\'. Six feet oughta cover it."',
  },
  {
    id: 'fps_dig',
    stamp: '11:48 PM • Breaking Ground',
    speaker: 'Mob Enforcer (Flashlight)',
    quote:
      '"Keep diggin\', and try anything funny, you\'re Swiss cheese." Beneath the steel blade, the old cemetery loam gives way.',
  },
  {
    id: 'triumph',
    stamp: '11:49 PM • Thirty Years of Dirt',
    speaker: 'Digger Rick',
    quote:
      '"Six feet? Amateur hour. Thirty years on this dirt, I know every root, coffin, and forgotten drain tunnel underneath."',
  },
];

function drawRain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  time: number,
  density = 36
): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let i = 0; i < density; i++) {
    const seed = (i * 73 + 19) % 1000;
    const rx = ((seed * 1.37 + time * 110) % (w + 60)) - 30;
    const ry = ((seed * 2.91 + time * 420) % (h + 40)) - 20;
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 7, ry + 18);
  }
  ctx.stroke();
  ctx.restore();
}

function drawHeadstone(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  width: number,
  height: number,
  tilt: number,
  kind: 'arch' | 'cross' | 'slab',
  color = '#1e293b'
): void {
  ctx.save();
  ctx.translate(x, groundY);
  ctx.rotate(tilt);
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1.2;

  if (kind === 'cross') {
    const postW = Math.max(5, width * 0.28);
    ctx.fillRect(-postW / 2, -height, postW, height);
    ctx.strokeRect(-postW / 2, -height, postW, height);
    ctx.fillRect(-width * 0.45, -height * 0.74, width * 0.9, postW);
    ctx.strokeRect(-width * 0.45, -height * 0.74, width * 0.9, postW);
  } else {
    ctx.beginPath();
    if (kind === 'arch') {
      ctx.roundRect(-width / 2, -height, width, height, [width * 0.48, width * 0.48, 0, 0]);
    } else {
      ctx.moveTo(-width / 2, 0);
      ctx.lineTo(-width * 0.46, -height * 0.88);
      ctx.lineTo(0, -height);
      ctx.lineTo(width * 0.46, -height * 0.88);
      ctx.lineTo(width / 2, 0);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();

    // Subtle carved R.I.P. lines
    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.fillRect(-width * 0.26, -height * 0.68, width * 0.52, 2);
    ctx.fillRect(-width * 0.2, -height * 0.54, width * 0.4, 1.8);
  }
  ctx.restore();
}

function drawFedoraMobster(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  withTommyGun = false,
  facing = 1
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * facing, scale);
  ctx.fillStyle = '#05070d';

  ctx.beginPath();
  ctx.moveTo(-16, 12);
  ctx.lineTo(16, 12);
  ctx.lineTo(22, 72);
  ctx.lineTo(-22, 72);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-19, -8, 38, 4);
  ctx.beginPath();
  ctx.roundRect(-12, -19, 24, 12, 3);
  ctx.fill();

  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.arc(10, 4, 1.8, 0, Math.PI * 2);
  ctx.fill();

  if (withTommyGun) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(8, 22, 32, 5);
    ctx.fillRect(-4, 24, 15, 6);
    ctx.beginPath();
    ctx.arc(20, 31, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.fillRect(36, 21, 5, 3);
  }
  ctx.restore();
}

function drawShovel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  scale = 1
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(0, 14);
  ctx.stroke();

  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-7, -42, 14, 9, 3);
  ctx.stroke();

  ctx.fillStyle = '#cbd5e1';
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-10, 12);
  ctx.lineTo(10, 12);
  ctx.lineTo(8, 28);
  ctx.lineTo(0, 35);
  ctx.lineTo(-8, 28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawRickFigure(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  holdingShovel = false,
  grinning = false
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Legs / boots
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-11, 50, 8, 18);
  ctx.fillRect(3, 50, 8, 18);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-13, 66, 11, 5);
  ctx.fillRect(2, 66, 11, 5);

  // Overalls & jacket
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.roundRect(-16, 12, 32, 42, 7);
  ctx.fill();
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-10, 20, 20, 24);
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(-8, 20, 2, 0, Math.PI * 2);
  ctx.arc(8, 20, 2, 0, Math.PI * 2);
  ctx.fill();

  if (holdingShovel) {
    // Shovel held cleanly out in front beside Rick (spade resting on ground, D-handle clear of face/neck)
    drawShovel(ctx, -23, 39, -0.16, 1.05);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 6.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    // Right forearm reaching across body to grip upper handle below chin
    ctx.moveTo(10, 20);
    ctx.lineTo(-4, 24);
    ctx.lineTo(-17, 15);
    // Left arm gripping middle wooden shaft
    ctx.moveTo(-14, 22);
    ctx.lineTo(-22, 34);
    ctx.stroke();

    ctx.fillStyle = '#d6a485';
    ctx.beginPath();
    ctx.arc(-18, 14, 3.7, 0, Math.PI * 2);
    ctx.arc(-22, 34, 3.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Head & cap
  ctx.fillStyle = '#d6a485';
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.ellipse(0, -10, 16, 6.5, -0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.ellipse(-5, -7, 13, 3.2, -0.08, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.roundRect(-7, 3, 14, 4.5, 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-4.5, -2, 1.8, 0, Math.PI * 2);
  ctx.arc(4.5, -2, 1.8, 0, Math.PI * 2);
  ctx.fill();

  if (grinning) {
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(0, 7.5, 5, 0.1, Math.PI - 0.1);
    ctx.fill();
  }
  ctx.restore();
}

function drawDetailedTriumphantRickFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  time: number
): void {
  const pulse = 0.72 + 0.28 * Math.sin(time * 3.4);
  const rim = ctx.createRadialGradient(w * 0.5, h * 0.48, 28, w * 0.5, h * 0.5, 230);
  rim.addColorStop(0, `rgba(250, 204, 21, ${(0.34 * pulse).toFixed(2)})`);
  rim.addColorStop(0.55, 'rgba(245, 158, 11, 0.12)');
  rim.addColorStop(1, 'rgba(3, 5, 10, 0.95)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, w, h);

  // Subtle upward subterranean lantern/gold shimmer lighting his face from below
  const underGlow = ctx.createRadialGradient(w * 0.5, h * 0.96, 8, w * 0.5, h * 0.9, 175);
  underGlow.addColorStop(0, `rgba(52, 211, 153, ${(0.28 * pulse).toFixed(2)})`);
  underGlow.addColorStop(0.5, 'rgba(251, 191, 36, 0.14)');
  underGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = underGlow;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w * 0.5, h * 0.54 + Math.sin(time * 2.1) * 1.6);
  ctx.scale(5.4, 5.4);

  // Weathered work coat & collar
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.roundRect(-22, 11, 44, 20, 7);
  ctx.fill();
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-11, 12, 22, 18);
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(-9, 17, 1.5, 0, Math.PI * 2);
  ctx.arc(9, 17, 1.5, 0, Math.PI * 2);
  ctx.fill();

  const skinColor = '#d6a485';

  // Scraggly gray side hair tufts
  ctx.fillStyle = '#94a3b8';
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
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Earth smudges & cheekbone contour
  ctx.fillStyle = 'rgba(78, 49, 29, 0.3)';
  ctx.beginPath();
  ctx.ellipse(-9.5, 4.5, 4.2, 2.5, -0.3, 0, Math.PI * 2);
  ctx.ellipse(9, -8.5, 3.8, 1.8, 0.25, 0, Math.PI * 2);
  ctx.fill();

  // Jaw stubble
  ctx.fillStyle = 'rgba(30, 41, 59, 0.5)';
  for (const [sx, sy] of [
    [-11, 5], [-9.5, 8], [-7.5, 10.5], [-4.5, 11.2], [0.5, 11.4],
    [5, 11], [8.5, 9.5], [10.5, 6.5], [-11.5, 2], [11, 3],
  ]) {
    ctx.fillRect(sx, sy, 1.05, 1.05);
  }

  // Laugh & forehead crinkles
  ctx.strokeStyle = 'rgba(92, 52, 32, 0.45)';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(-6, -11.4);
  ctx.quadraticCurveTo(0, -12.4, 5.8, -11.2);
  ctx.moveTo(-10.2, -1.2);
  ctx.lineTo(-11.8, -2.2);
  ctx.moveTo(10.2, -1.2);
  ctx.lineTo(11.8, -2.2);
  ctx.stroke();

  // Worn bandage on right cheekbone
  ctx.save();
  ctx.translate(8.5, 1.2);
  ctx.rotate(-0.28);
  ctx.fillStyle = '#d6cab8';
  ctx.strokeStyle = 'rgba(68, 52, 36, 0.65)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.roundRect(-3.8, -1.7, 7.6, 3.4, 0.9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#bfb19d';
  ctx.fillRect(-1.3, -1.4, 2.6, 2.8);
  ctx.restore();

  // Chiaroscuro left-side noir face shadow for a scheming, moody contrast
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.beginPath();
  ctx.roundRect(-14, -15, 13.5, 28, [7.5, 0, 0, 7.5]);
  ctx.fill();

  // Jagged healed brow/cheek scar
  ctx.strokeStyle = 'rgba(138, 66, 52, 0.85)';
  ctx.lineWidth = 1.05;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-9.2, -10.5);
  ctx.lineTo(-4.8, -1.2);
  ctx.stroke();

  // Smug asymmetrical gray eyebrows (one arched cockily high, one dipped scheming low)
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(-9.8, -6.2);
  ctx.quadraticCurveTo(-5.8, -6.5, -2.1, -4.4);
  ctx.moveTo(2.4, -7.0);
  ctx.quadraticCurveTo(6.4, -10.3, 10.0, -6.8);
  ctx.stroke();

  // Half-lidded sly eyes glancing sideways with smug cheek-squint lines
  for (let i = 0; i < 2; i++) {
    const ex = i === 0 ? -5.8 : 5.8;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(ex, -3.2, 3.1, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(ex + 0.9, -3.1, 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(ex + 1.35, -3.6, 0.65, 0, Math.PI * 2);
    ctx.fill();

    // Heavy lowered upper eyelid cutting top half of eye into a sly devious squint
    ctx.fillStyle = skinColor;
    ctx.beginPath();
    ctx.moveTo(ex - 3.4, -5.8);
    ctx.lineTo(ex + 3.4, -5.8);
    ctx.lineTo(ex + 3.4, i === 0 ? -3.2 : -3.7);
    ctx.quadraticCurveTo(ex, i === 0 ? -2.9 : -3.5, ex - 3.4, i === 0 ? -3.7 : -3.1);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(30, 41, 59, 0.78)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(ex - 3.2, i === 0 ? -3.7 : -3.1);
    ctx.quadraticCurveTo(ex, i === 0 ? -2.9 : -3.5, ex + 3.2, i === 0 ? -3.2 : -3.7);
    ctx.stroke();

    // Lower cheek-squint crease pushing up from his smirk
    ctx.strokeStyle = 'rgba(92, 52, 32, 0.5)';
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(ex - 2.6, -1.1);
    ctx.quadraticCurveTo(ex, -1.6, ex + 2.7, -1.0);
    ctx.stroke();
  }

  // Crooked weathered nose
  ctx.fillStyle = 'rgba(184, 98, 74, 0.65)';
  ctx.beginPath();
  ctx.ellipse(-0.3, 1.0, 2.7, 2.1, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(84, 42, 30, 0.55)';
  ctx.fillRect(-1.4, 1.8, 1.0, 0.85);
  ctx.fillRect(0.6, 1.9, 1.0, 0.85);

  // Shaggy walrus mustache tilted higher on the cocky smirk side
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(-9.6, 4.4);
  ctx.quadraticCurveTo(-4.8, 2.1, 0, 2.5);
  ctx.quadraticCurveTo(5.6, 0.9, 10.6, 2.8);
  ctx.lineTo(9.4, 5.8);
  ctx.lineTo(5.8, 4.9);
  ctx.lineTo(3.2, 6.4);
  ctx.lineTo(0, 5.5);
  ctx.lineTo(-3.4, 6.9);
  ctx.lineTo(-6.2, 5.8);
  ctx.lineTo(-8.8, 7.0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.55)';
  ctx.lineWidth = 0.75;
  ctx.stroke();

  // Crooked lopsided devious toothy smirk pulled up toward his right cheek
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(-4.6, 7.1);
  ctx.quadraticCurveTo(1.2, 6.5, 6.9, 4.6);
  ctx.quadraticCurveTo(5.4, 9.6, -0.4, 9.8);
  ctx.quadraticCurveTo(-3.5, 9.6, -4.6, 7.1);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.75;
  ctx.stroke();
  // Missing-tooth gap & tooth separator
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(1.8, 6.0, 1.45, 2.4);

  // Beat-up charcoal flat-cap pulled menacingly low & tilted at a sly angle
  ctx.save();
  ctx.rotate(-0.09);
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.ellipse(0, -14.0, 16, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(78, 49, 29, 0.35)';
  ctx.beginPath();
  ctx.ellipse(-6, -14.8, 4.5, 2.2, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(0, -19.8);
  ctx.lineTo(0, -12.8);
  ctx.stroke();
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.roundRect(-14.5, -12.8, 29, 3.6, 1.8);
  ctx.fill();
  ctx.fillStyle = skinColor;
  ctx.fillRect(6.5, -10.6, 2.2, 1.5);
  ctx.restore();

  ctx.restore();

  // Golden triumph sparkle glints near Rick's grin & cap
  const glint = Math.max(0, Math.sin(time * 4.5));
  if (glint > 0.25) {
    ctx.save();
    ctx.translate(w * 0.56, h * 0.52);
    ctx.fillStyle = `rgba(254, 240, 138, ${glint.toFixed(2)})`;
    for (const [ang] of [[0], [Math.PI / 2]]) {
      ctx.save();
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.ellipse(0, 0, 11 * glint, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}

export function drawIntroSlideFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  slideIndex: number,
  time: number
): void {
  ctx.save();
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#050811');
  sky.addColorStop(0.65, '#0f172a');
  sky.addColorStop(1, '#1e1b18');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const drift = Math.sin(time * 0.7) * 3;

  if (slideIndex === 0) {
    // SLIDE 1: Cemetery Gates & Black Sedan Headlights
    const moonGlow = ctx.createRadialGradient(w * 0.78, h * 0.22, 6, w * 0.78, h * 0.22, 95);
    moonGlow.addColorStop(0, 'rgba(226, 232, 240, 0.35)');
    moonGlow.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = moonGlow;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(w * 0.78, h * 0.22, 18, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#090d16';
    for (let x = 22; x < w - 20; x += 38) {
      ctx.fillRect(x, h * 0.42, 3, h * 0.4);
      ctx.beginPath();
      ctx.moveTo(x - 2, h * 0.42);
      ctx.lineTo(x + 1.5, h * 0.37);
      ctx.lineTo(x + 5, h * 0.42);
      ctx.fill();
    }
    ctx.fillRect(0, h * 0.78, w, h * 0.24);
    drawHeadstone(ctx, 342, h * 0.78, 24, 44, -0.06, 'arch');
    drawHeadstone(ctx, 394, h * 0.78, 26, 56, 0.04, 'cross');
    drawHeadstone(ctx, 440, h * 0.78, 22, 38, -0.07, 'slab');

    ctx.save();
    ctx.translate(drift * 0.4, 0);
    const beam = ctx.createLinearGradient(185, h * 0.67, 450, h * 0.85);
    beam.addColorStop(0, 'rgba(253, 224, 71, 0.44)');
    beam.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(185, h * 0.65);
    ctx.lineTo(w, h * 0.44);
    ctx.lineTo(w, h * 0.94);
    ctx.lineTo(185, h * 0.72);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#03050a';
    ctx.beginPath();
    ctx.roundRect(22, h * 0.58, 165, 42, 10);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(48, h * 0.45, 92, 24, 8);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(60, h * 0.49, 28, 13);
    ctx.fillRect(96, h * 0.49, 32, 13);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(184, h * 0.67, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    drawFedoraMobster(ctx, 255, h * 0.56, 0.95, true, 1);
    drawRickFigure(ctx, 322, h * 0.62, 0.92, false, false);
    drawRain(ctx, w, h, time, 44);
  } else if (slideIndex === 1) {
    // SLIDE 2: Clear Midnight Graveyard with Rows of Graves & Rick Holding the Shovel
    const moonGlow = ctx.createRadialGradient(w * 0.22, h * 0.2, 6, w * 0.22, h * 0.2, 95);
    moonGlow.addColorStop(0, 'rgba(226, 232, 240, 0.28)');
    moonGlow.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = moonGlow;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(w * 0.22, h * 0.2, 14, 0, Math.PI * 2);
    ctx.fill();

    // Rolling misty graveyard hill & background stone graves
    ctx.fillStyle = '#0d1a14';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.7);
    ctx.quadraticCurveTo(w * 0.35, h * 0.58, w * 0.72, h * 0.66);
    ctx.lineTo(w, h * 0.62);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Background row of graveyard crosses & tombstones
    drawHeadstone(ctx, 48, h * 0.68, 22, 36, -0.05, 'arch', '#172030');
    drawHeadstone(ctx, 178, h * 0.63, 24, 48, 0.04, 'cross', '#172030');
    drawHeadstone(ctx, 236, h * 0.64, 24, 34, -0.03, 'slab', '#1e293b');
    drawHeadstone(ctx, 412, h * 0.66, 26, 46, 0.06, 'arch', '#1e293b');
    drawHeadstone(ctx, 452, h * 0.67, 22, 42, -0.05, 'cross', '#172030');

    // Foreground cemetery turf & freshly dug grave plot with dirt mound
    ctx.fillStyle = '#14261c';
    ctx.fillRect(0, h * 0.74, w, h * 0.26);

    // Sunken / freshly heaped grave mounds + foreground headstone marking Rick's "spot"
    ctx.fillStyle = '#2d1c11';
    ctx.beginPath();
    ctx.ellipse(238, h * 0.79, 36, 9, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    drawHeadstone(ctx, 304, h * 0.78, 30, 50, 0.03, 'slab', '#334155');
    ctx.fillStyle = '#4a2e1b';
    ctx.beginPath();
    ctx.ellipse(358, h * 0.81, 48, 14, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    // Dark shallow pit lip
    ctx.fillStyle = '#140c07';
    ctx.beginPath();
    ctx.ellipse(356, h * 0.83, 34, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mobster aiming flashlight beam & Tommy gun at Rick from left
    const spot = ctx.createLinearGradient(125, h * 0.56, 390, h * 0.8);
    spot.addColorStop(0, 'rgba(250, 204, 21, 0.36)');
    spot.addColorStop(1, 'rgba(250, 204, 21, 0.02)');
    ctx.fillStyle = spot;
    ctx.beginPath();
    ctx.moveTo(128, h * 0.52);
    ctx.lineTo(w * 0.94, h * 0.34);
    ctx.lineTo(w * 0.94, h * 0.96);
    ctx.lineTo(128, h * 0.62);
    ctx.closePath();
    ctx.fill();

    drawFedoraMobster(ctx, 108, h * 0.5, 1.2, true, 1);
    // Digger Rick standing beside his grave pit gripping the steel shovel in his hands
    drawRickFigure(ctx, 355, h * 0.56, 1.08, true, false);
    drawRain(ctx, w, h, time, 34);
  } else if (slideIndex === 2) {
    // SLIDE 3: First-Person POV (FPS) Looking Down at Shovel Pressing Into Ground
    // Cemetery grass edge & distant dark graves at top of view, open fresh loam filling lower 72%
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h * 0.32);
    drawHeadstone(ctx, 88, h * 0.31, 24, 42, -0.05, 'arch', '#182234');
    drawHeadstone(ctx, 152, h * 0.3, 20, 38, 0.04, 'cross', '#151e2e');
    drawHeadstone(ctx, 392, h * 0.31, 26, 44, -0.03, 'slab', '#182234');

    // Mob boots silhouette + overhead flashlight beam pouring forward across the turf
    const sway = Math.sin(time * 1.5) * 14;
    const beam = ctx.createLinearGradient(w * 0.5, 10, w * 0.5, h);
    beam.addColorStop(0, 'rgba(254, 240, 138, 0.52)');
    beam.addColorStop(0.5, 'rgba(250, 204, 21, 0.22)');
    beam.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(w * 0.44, 14);
    ctx.lineTo(w * 0.56, 14);
    ctx.lineTo(w * 0.88 + sway, h);
    ctx.lineTo(w * 0.12 + sway, h);
    ctx.closePath();
    ctx.fill();

    // Rich textured earth / grave floor sloping down toward camera
    const earthGrad = ctx.createLinearGradient(0, h * 0.28, 0, h);
    earthGrad.addColorStop(0, '#14261c');
    earthGrad.addColorStop(0.2, '#4e311d');
    earthGrad.addColorStop(1, '#2d1a0e');
    ctx.fillStyle = earthGrad;
    ctx.fillRect(0, h * 0.29, w, h * 0.71);

    // Digging motion: real foreshortened FPS shovel tilted toward bottom-right hands, spade pressing into earth
    const thrust = Math.max(0, Math.sin(time * 4.2)) * 7;
    const tipX = w * 0.44;
    const tipY = h * 0.62 + thrust * 0.45;

    // Fresh dark split trench / furrow where spade tip bites into earth
    ctx.fillStyle = '#120a05';
    ctx.beginPath();
    ctx.ellipse(tipX, tipY + 2, 48, 11, -0.08, 0, Math.PI * 2);
    ctx.fill();

    // 1. Wide curved steel spade blade embedded point-first into the dirt furrow
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-34, -38);
    ctx.lineTo(34, -38);
    ctx.lineTo(30, -10);
    ctx.quadraticCurveTo(22, -2, 0, 6);
    ctx.quadraticCurveTo(-22, -2, -30, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bent top foot-step treads on left/right shoulders of spade
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-34, -41, 23, 5);
    ctx.fillRect(11, -41, 23, 5);
    ctx.strokeRect(-34, -41, 23, 5);
    ctx.strokeRect(11, -41, 23, 5);

    // Metallic highlight bevel & center spine ridge on blade
    ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.beginPath();
    ctx.moveTo(-26, -34);
    ctx.lineTo(-4, -34);
    ctx.lineTo(-4, -3);
    ctx.lineTo(-22, -12);
    ctx.closePath();
    ctx.fill();

    // Earth grime covering the buried tip
    ctx.fillStyle = 'rgba(45, 26, 14, 0.72)';
    ctx.beginPath();
    ctx.ellipse(0, 1, 24, 6, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // 2. Steel ferrule/collar socket where blade joins the foreshortened wooden shaft
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-10, -40);
    ctx.lineTo(10, -40);
    ctx.lineTo(14, -18);
    ctx.lineTo(-5, -15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(3, -31, 1.8, 0, Math.PI * 2);
    ctx.arc(5, -23, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3. Foreshortened tapered wooden handle rising from collar (tipX+4, tipY-24) toward player D-grip
    const sockX = tipX + 4;
    const sockY = tipY - 24;
    const gripX = w * 0.59;
    const gripY = h * 0.86 + thrust * 0.35;

    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#3f1d08';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sockX - 5, sockY + 2);
    ctx.lineTo(sockX + 7, sockY - 4);
    ctx.lineTo(gripX + 10, gripY - 6);
    ctx.lineTo(gripX - 7, gripY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Wood grain highlight strip along shaft
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sockX + 2, sockY);
    ctx.lineTo(gripX + 2, gripY - 2);
    ctx.stroke();

    // 4. Foreground D-grip handle at player end of shovel
    ctx.save();
    ctx.translate(gripX + 3, gripY + 3);
    ctx.rotate(-0.56);
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(-18, -6, 36, 22, 7);
    ctx.stroke();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-14, 14);
    ctx.lineTo(14, 14);
    ctx.stroke();
    ctx.restore();

    // 5. FPS Forearms & hands gripping mid-shaft (left) and foreground D-grip (right)
    const midX = sockX + (gripX - sockX) * 0.48;
    const midY = sockY + (gripY - sockY) * 0.48;
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(w * 0.08, h + 10);
    ctx.lineTo(w * 0.25, h + 10);
    ctx.lineTo(midX + 6, midY + 8);
    ctx.lineTo(midX - 6, midY - 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#d6a485';
    ctx.beginPath();
    ctx.ellipse(midX + 2, midY - 1, 16, 11, -0.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(w * 0.92, h + 10);
    ctx.lineTo(w * 0.74, h + 10);
    ctx.lineTo(gripX - 6, gripY + 14);
    ctx.lineTo(gripX + 12, gripY - 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#d6a485';
    ctx.beginPath();
    ctx.ellipse(gripX + 4, gripY + 6, 18, 12, -0.52, 0, Math.PI * 2);
    ctx.fill();

    // Flying dirt clods bursting up around shovel edge
    ctx.fillStyle = '#784828';
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const cycle = (time * 2.4 + i * 0.13) % 1;
      const dx = side * (24 + cycle * 46 + (i % 3) * 8);
      const dy = -cycle * 28 + cycle * cycle * 34;
      ctx.beginPath();
      ctx.arc(tipX + dx, tipY + dy, 3.8 - cycle * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    drawRain(ctx, w, h, time, 22);
  } else {
    // SLIDE 4 (FINAL): Detailed Face of Digger Rick Smiling Triumphant!
    drawDetailedTriumphantRickFace(ctx, w, h, time);
  }

  // Noir widescreen vignette & letterbox frame
  const vignette = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.25, w * 0.5, h * 0.5, w * 0.68);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#03050a';
  ctx.fillRect(0, 0, w, 12);
  ctx.fillRect(0, h - 12, w, 12);
  ctx.restore();
}
