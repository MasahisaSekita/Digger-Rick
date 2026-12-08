import { TILE_SIZE } from '../constants';

export function drawCavernBackdrop(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = 'rgba(10, 8, 8, 0.42)';
  ctx.fillRect(x, y, s, s);
}

const GOLD_GLOW_CACHE = new Map<number, HTMLCanvasElement>();

export function getGoldGlowSprite(radius: number, innerAlpha: number, midAlpha: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = (radius << 16) | (Math.round(innerAlpha * 100) << 8) | Math.round(midAlpha * 100);
  const existing = GOLD_GLOW_CACHE.get(key);
  if (existing) return existing;

  const size = Math.ceil(radius * 2 + 2);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const gctx = canvas.getContext('2d');
  if (!gctx) return null;

  const center = size / 2;
  const grad = gctx.createRadialGradient(center, center, 1, center, center, radius);
  grad.addColorStop(0, `rgba(254, 240, 138, ${innerAlpha})`);
  grad.addColorStop(0.55, `rgba(250, 204, 21, ${midAlpha})`);
  grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, size, size);

  if (GOLD_GLOW_CACHE.size < 16) {
    GOLD_GLOW_CACHE.set(key, canvas);
  }
  return canvas;
}

export function drawGoldVisionGlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  time: number,
  phase: number,
  intensity = 1
): void {
  const pulse = (0.65 + 0.35 * Math.sin(time * 9 + phase)) * intensity;
  const sprite = getGoldGlowSprite(22, 0.55, 0.28);
  if (sprite) {
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * pulse;
    ctx.drawImage(sprite, cx - sprite.width / 2, cy - sprite.height / 2);
    ctx.globalAlpha = prevAlpha;
    return;
  }
  const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 22);
  grad.addColorStop(0, `rgba(254, 240, 138, ${(0.55 * pulse).toFixed(3)})`);
  grad.addColorStop(0.55, `rgba(250, 204, 21, ${(0.28 * pulse).toFixed(3)})`);
  grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();
}

export function drawGoldSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  alpha: number,
  color = '#fef9c3'
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - size);
  ctx.quadraticCurveTo(cx + size * 0.18, cy - size * 0.18, cx + size, cy);
  ctx.quadraticCurveTo(cx + size * 0.18, cy + size * 0.18, cx, cy + size);
  ctx.quadraticCurveTo(cx - size * 0.18, cy + size * 0.18, cx - size, cy);
  ctx.quadraticCurveTo(cx - size * 0.18, cy - size * 0.18, cx, cy - size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const POSITIVE_GLOW_CACHE = new Map<string, HTMLCanvasElement>();

function getPositiveGlowSprite(auraRgb: string, radius: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = `${auraRgb}|${radius}`;
  const existing = POSITIVE_GLOW_CACHE.get(key);
  if (existing) return existing;

  const size = Math.ceil(radius * 2 + 2);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const gctx = canvas.getContext('2d');
  if (!gctx) return null;

  const center = size / 2;
  const grad = gctx.createRadialGradient(center, center, 2, center, center, radius);
  grad.addColorStop(0, `rgba(${auraRgb}, 0.24)`);
  grad.addColorStop(0.65, `rgba(${auraRgb}, 0.1)`);
  grad.addColorStop(1, `rgba(${auraRgb}, 0)`);
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, size, size);

  if (POSITIVE_GLOW_CACHE.size < 32) {
    POSITIVE_GLOW_CACHE.set(key, canvas);
  }
  return canvas;
}

export function drawPositiveItemGlint(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  time: number,
  phase: number,
  auraRgb: string,
  sparkleColor: string,
  radius = 19
): void {
  const pulse = 0.55 + 0.45 * Math.sin(time * 4.5 + phase * 0.05);
  const glowSprite = getPositiveGlowSprite(auraRgb, radius);
  if (glowSprite) {
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * pulse;
    ctx.drawImage(glowSprite, cx - glowSprite.width / 2, cy - glowSprite.height / 2);
    ctx.globalAlpha = prevAlpha;
  } else {
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, radius);
    grad.addColorStop(0, `rgba(${auraRgb}, ${(0.24 * pulse).toFixed(3)})`);
    grad.addColorStop(0.65, `rgba(${auraRgb}, ${(0.1 * pulse).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${auraRgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Periodic traveling 4-point star glint marking positive collectibles
  const cycle = ((time * 0.95 + Math.abs(phase) * 0.017) % 1 + 1) % 1;
  if (cycle < 0.52) {
    const p = cycle / 0.52;
    const alpha = Math.sin(p * Math.PI) * 0.92;
    const gx = cx - 8 + p * 16;
    const gy = cy - 9 + Math.sin(p * Math.PI) * -2;
    drawGoldSparkle(ctx, gx, gy, 4.2 + Math.sin(p * Math.PI) * 2.2, alpha, sparkleColor);
  }
}

export const BOULDER_POLYGONS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  // 0: Broad craggy slab-stone
  [
    [-17, -14],
    [-4, -20],
    [11, -18],
    [21, -7],
    [22, 8],
    [15, 19],
    [-3, 21],
    [-19, 17],
    [-23, 3],
  ],
  // 1: Jagged faceted monolith
  [
    [-11, -21],
    [5, -22],
    [19, -11],
    [21, 5],
    [11, 20],
    [-6, 22],
    [-19, 12],
    [-21, -6],
  ],
  // 2: Tilted cleft boulder with notched flank
  [
    [-19, -16],
    [-2, -21],
    [16, -15],
    [22, -2],
    [14, 5],
    [20, 14],
    [4, 21],
    [-16, 18],
    [-22, 4],
  ],
  // 3: Heavy asymmetric cave outcrop
  [
    [-21, -10],
    [-10, -20],
    [7, -17],
    [16, -21],
    [22, -5],
    [18, 13],
    [6, 21],
    [-12, 19],
    [-22, 9],
  ],
  // 4: Stepped basalt quarry chunk
  [
    [-18, -19],
    [2, -20],
    [9, -14],
    [21, -13],
    [22, 7],
    [13, 20],
    [-9, 21],
    [-21, 12],
    [-21, -4],
  ],
];

const BOULDER_BANDS: ReadonlyArray<{ y: number; h: number; color: string; jag: number }> = [
  { y: -24, h: 6, color: '#586478', jag: 2.2 },
  { y: -18, h: 5.5, color: '#07080c', jag: 2.6 },
  { y: -12.5, h: 5, color: '#94a3b8', jag: 2.0 },
  { y: -7.5, h: 6, color: '#1b202b', jag: 2.8 },
  { y: -1.5, h: 5.5, color: '#64748b', jag: 2.4 },
  { y: 4, h: 6.5, color: '#06070a', jag: 2.6 },
  { y: 10.5, h: 5, color: '#7c8ba1', jag: 2.0 },
  { y: 15.5, h: 8, color: '#141821', jag: 2.2 },
];

export const BOULDER_SPRITE_PAD = 4;
const BOULDER_SPRITE_SIZE = TILE_SIZE + BOULDER_SPRITE_PAD * 2;
const BOULDER_SPRITE_CACHE = new Map<number, HTMLCanvasElement>();

export function getBoulderSprite(hash: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const shapeKind = hash % 5;
  const mirrorBit = (hash >>> 3) & 1;
  const tiltIdx = (hash >>> 6) % 5;
  const hasCrystal = (hash >>> 9) % 4 === 0 ? 1 : 0;
  const jitterSeed = hash & 0xf;
  const cacheKey =
    shapeKind | (mirrorBit << 3) | (tiltIdx << 4) | (hasCrystal << 7) | (jitterSeed << 8);

  const cached = BOULDER_SPRITE_CACHE.get(cacheKey);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = BOULDER_SPRITE_SIZE;
  canvas.height = BOULDER_SPRITE_SIZE;
  const bctx = canvas.getContext('2d');
  if (!bctx) return null;

  const s = TILE_SIZE;
  const cx = BOULDER_SPRITE_PAD + s / 2;
  const cy = BOULDER_SPRITE_PAD + s / 2;
  const basePts = BOULDER_POLYGONS[shapeKind];
  const mirrorX = mirrorBit === 1 ? -1 : 1;

  const tracePath = (ox: number, oy: number, scale: number) => {
    bctx.beginPath();
    for (let i = 0; i < basePts.length; i++) {
      const [px, py] = basePts[i];
      const jx = (((jitterSeed >>> (i % 4)) & 3) - 1.5) * 1.4;
      const jy = (((jitterSeed >>> ((i + 2) % 4)) & 3) - 1.5) * 1.4;
      const vx = ox + (px * mirrorX + jx) * scale;
      const vy = oy + (py + jy) * scale;
      if (i === 0) bctx.moveTo(vx, vy);
      else bctx.lineTo(vx, vy);
    }
    bctx.closePath();
  };

  // Shadow
  bctx.fillStyle = 'rgba(8, 7, 7, 0.62)';
  tracePath(cx + 1, cy + 2.5, 1.04);
  bctx.fill();

  bctx.save();
  tracePath(cx, cy, 1);
  bctx.clip();

  bctx.fillStyle = '#14171f';
  bctx.fillRect(BOULDER_SPRITE_PAD, BOULDER_SPRITE_PAD, s, s);

  bctx.save();
  bctx.translate(cx, cy);
  bctx.rotate((tiltIdx - 2) * 0.14);

  const radius = s * 0.48;
  for (let b = 0; b < BOULDER_BANDS.length; b++) {
    const band = BOULDER_BANDS[b];
    bctx.fillStyle = band.color;
    bctx.beginPath();
    bctx.moveTo(-radius - 4, band.y);
    for (let sx = -radius - 4; sx <= radius + 4; sx += 7) {
      const j = (((jitterSeed + b * 19 + Math.round(sx) * 7) % 5) - 2) * (band.jag * 0.45);
      bctx.lineTo(sx, band.y + j);
    }
    for (let sx = radius + 4; sx >= -radius - 4; sx -= 7) {
      const j = (((jitterSeed + b * 29 + Math.round(sx) * 11) % 5) - 2) * (band.jag * 0.45);
      bctx.lineTo(sx, band.y + band.h + j);
    }
    bctx.closePath();
    bctx.fill();
  }

  bctx.strokeStyle = '#050609';
  bctx.lineWidth = 1.9;
  bctx.beginPath();
  bctx.moveTo(-14, -9);
  bctx.lineTo(-3, -2);
  bctx.lineTo(6, -5);
  bctx.lineTo(15, 3);
  bctx.moveTo(-11, 9);
  bctx.lineTo(1, 5);
  bctx.lineTo(12, 11);
  bctx.stroke();

  bctx.strokeStyle = 'rgba(226, 232, 240, 0.38)';
  bctx.lineWidth = 1.3;
  bctx.beginPath();
  bctx.moveTo(-13, -11);
  bctx.lineTo(-2, -10.5);
  bctx.moveTo(-8, 0);
  bctx.lineTo(6, -0.5);
  bctx.stroke();
  bctx.restore();

  const rockGrad = bctx.createLinearGradient(
    BOULDER_SPRITE_PAD + 4,
    BOULDER_SPRITE_PAD + 4,
    BOULDER_SPRITE_PAD + s - 4,
    BOULDER_SPRITE_PAD + s - 4
  );
  rockGrad.addColorStop(0, 'rgba(241, 245, 249, 0.2)');
  rockGrad.addColorStop(0.45, 'rgba(15, 23, 42, 0)');
  rockGrad.addColorStop(1, 'rgba(2, 4, 8, 0.62)');
  bctx.fillStyle = rockGrad;
  bctx.fillRect(BOULDER_SPRITE_PAD, BOULDER_SPRITE_PAD, s, s);

  if (hasCrystal) {
    bctx.fillStyle = '#94a3b8';
    bctx.beginPath();
    bctx.moveTo(cx + 6, cy - 6);
    bctx.lineTo(cx + 10, cy - 9);
    bctx.lineTo(cx + 11, cy - 3);
    bctx.closePath();
    bctx.fill();
  }
  bctx.restore();

  bctx.strokeStyle = '#050609';
  bctx.lineWidth = 2.4;
  bctx.lineJoin = 'round';
  tracePath(cx, cy, 1);
  bctx.stroke();

  if (BOULDER_SPRITE_CACHE.size < 160) {
    BOULDER_SPRITE_CACHE.set(cacheKey, canvas);
  }
  return canvas;
}


export function drawBoreChargeSprite(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  isGolden: boolean,
  time: number,
  phase: number
): void {
  // Subtle primed bob on the simple wooden T-handle plunger
  const plungerLift = Math.sin(time * 4.8 + phase) * 0.9;

  // Box geometry: tall upright plain wooden blasting box (ye olde style)
  const boxW = 18;
  const boxH = 19;
  const boxX = cx - boxW / 2;
  const boxY = cy - 3.5;

  // 1. Plain matte-black iron plunger rod rising from the top center-left
  const rodX = cx - 1;
  const rodTopY = cy - 14 + plungerLift;
  ctx.fillStyle = isGolden ? '#713f12' : '#18181b';
  ctx.fillRect(rodX - 1.5, rodTopY + 2, 3, boxY - rodTopY - 1);

  // Small flat black washer collar where the rod enters the lid
  ctx.fillStyle = isGolden ? '#854d0e' : '#18181b';
  ctx.beginPath();
  ctx.ellipse(rodX, boxY - 0.5, 3.6, 1.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Plain round wooden T-handle crossbar
  const handleGrad = ctx.createLinearGradient(0, rodTopY - 1.8, 0, rodTopY + 2.6);
  if (isGolden) {
    handleGrad.addColorStop(0, '#fef08a');
    handleGrad.addColorStop(1, '#ca8a04');
  } else {
    handleGrad.addColorStop(0, '#c2ab8a');
    handleGrad.addColorStop(1, '#7c674d');
  }
  ctx.fillStyle = handleGrad;
  ctx.beginPath();
  ctx.roundRect(rodX - 8, rodTopY - 1.6, 16, 4, 2);
  ctx.fill();
  ctx.strokeStyle = isGolden ? '#713f12' : '#261c12';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // 3. Two tiny black wing-nut terminal posts on the right side of the top lid
  const drawWingNut = (nx: number, ny: number) => {
    ctx.strokeStyle = isGolden ? '#713f12' : '#18181b';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.lineTo(nx, ny - 2.6);
    ctx.moveTo(nx - 1.8, ny - 3.2);
    ctx.lineTo(nx, ny - 2.1);
    ctx.lineTo(nx + 1.8, ny - 3.2);
    ctx.stroke();
  };
  drawWingNut(boxX + boxW - 5.8, boxY - 0.8);
  drawWingNut(boxX + boxW - 2.2, boxY - 0.8);

  // 4. Plain upright weathered-wood box body
  const boxGrad = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY);
  if (isGolden) {
    boxGrad.addColorStop(0, '#fde047');
    boxGrad.addColorStop(0.6, '#eab308');
    boxGrad.addColorStop(1, '#a16207');
  } else {
    boxGrad.addColorStop(0, '#a89274');
    boxGrad.addColorStop(0.55, '#8a7459');
    boxGrad.addColorStop(1, '#63513c');
  }

  ctx.fillStyle = boxGrad;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 1.5);
  ctx.fill();

  // Subtle vertical wood grain lines
  ctx.strokeStyle = isGolden ? 'rgba(113, 63, 18, 0.25)' : 'rgba(38, 28, 18, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(boxX + 5, boxY + 3.5);
  ctx.lineTo(boxX + 5, boxY + boxH - 1.5);
  ctx.moveTo(boxX + 11.5, boxY + 3.5);
  ctx.lineTo(boxX + 11.5, boxY + boxH - 1.5);
  ctx.stroke();

  // Thin wooden top lid cap overhang (matches classic plank-box construction)
  ctx.fillStyle = isGolden ? '#fef08a' : '#baa485';
  ctx.fillRect(boxX - 1, boxY - 1, boxW + 2, 3.2);
  ctx.strokeStyle = isGolden ? '#713f12' : '#261c12';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(boxX - 1, boxY - 1, boxW + 2, 3.2);

  // Crisp dark box outline
  ctx.strokeStyle = isGolden ? '#713f12' : '#261c12';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 1.5);
  ctx.stroke();

  // Tiny corner wood screws
  ctx.fillStyle = isGolden ? '#713f12' : '#261c12';
  ctx.fillRect(boxX + 2, boxY + 4, 1.4, 1.4);
  ctx.fillRect(boxX + boxW - 3.4, boxY + 4, 1.4, 1.4);
  ctx.fillRect(boxX + 2, boxY + boxH - 3.4, 1.4, 1.4);
  ctx.fillRect(boxX + boxW - 3.4, boxY + boxH - 3.4, 1.4, 1.4);
}

export function drawJackhammerSprite(
  ctx: CanvasRenderingContext2D,
  activeSpark: boolean,
  golden = false
): void {
  // T-handle grips
  ctx.fillStyle = golden ? '#b45309' : '#0f172a';
  ctx.fillRect(-9, -11, 18, 3.5);
  ctx.fillStyle = golden ? '#f59e0b' : '#334155';
  ctx.fillRect(-2, -9, 4, 4);

  // Pneumatic housing (safety-orange normally to distinguish from gold, gleaming 24k gold during Gold Rush)
  ctx.fillStyle = golden ? '#fde047' : '#f97316';
  ctx.beginPath();
  ctx.roundRect(-5, -5, 10, 15, 2.5);
  ctx.fill();
  ctx.strokeStyle = golden ? '#ca8a04' : '#9a3412';
  ctx.lineWidth = golden ? 1.6 : 1.4;
  ctx.stroke();

  if (golden) {
    ctx.fillStyle = 'rgba(254, 249, 195, 0.72)';
    ctx.fillRect(-3.5, -4, 2.2, 13);
  } else {
    ctx.fillStyle = 'rgba(254, 215, 170, 0.55)';
    ctx.fillRect(-3.5, -4, 2, 13);
  }

  // Vents on casing
  ctx.fillStyle = golden ? '#a16207' : '#7c2d12';
  ctx.fillRect(-3, -1, 6, 2);
  ctx.fillRect(-3, 3, 6, 2);

  // Chuck & chisel bit (solid gold-plated during Gold Rush)
  ctx.fillStyle = golden ? '#eab308' : '#64748b';
  ctx.fillRect(-2.5, 10, 5, 3);
  ctx.fillStyle = golden ? '#fef08a' : '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(-2, 13);
  ctx.lineTo(2, 13);
  ctx.lineTo(0, 19);
  ctx.closePath();
  ctx.fill();

  if (activeSpark) {
    ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
    ctx.beginPath();
    ctx.arc(0, 19, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}


export function drawRelicGear(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  teeth: number,
  angle: number,
  fill: string,
  stroke: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.22;
    const a2 = a0 + step * 0.48;
    const a3 = a0 + step * 0.72;
    if (i === 0) ctx.moveTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
    else ctx.lineTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
    ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
    ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    ctx.lineTo(Math.cos(a3) * innerR, Math.sin(a3) * innerR);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#231809';
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2, innerR * 0.36), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawMoonshineSprite(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  isGolden: boolean,
  time: number,
  seed: number
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Curved glass handle on the right shoulder
  ctx.strokeStyle = isGolden ? '#facc15' : '#2d6a4f';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(7, -4, 4.5, -Math.PI * 0.55, Math.PI * 0.55);
  ctx.stroke();

  // Jug body (distinct bottle-green glass matching buried bottle artifacts)
  ctx.fillStyle = isGolden ? '#eab308' : '#2d6a4f';
  ctx.beginPath();
  ctx.roundRect(-9, -3, 18, 16, 5);
  ctx.fill();
  ctx.strokeStyle = isGolden ? '#854d0e' : '#1b4332';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Upper glass shoulder (solid bottle-green base + subtle mint glass sheen)
  ctx.fillStyle = isGolden ? '#fef08a' : '#2d6a4f';
  ctx.beginPath();
  ctx.roundRect(-8.5, -6, 17, 7, [6, 6, 2, 2]);
  ctx.fill();
  if (!isGolden) {
    ctx.fillStyle = 'rgba(183, 228, 199, 0.22)';
    ctx.fill();
  }

  // Bottle neck + cork stopper
  ctx.fillStyle = isGolden ? '#facc15' : '#2d6a4f';
  ctx.fillRect(-3.5, -11, 7, 5);
  ctx.fillStyle = '#d6a36c';
  ctx.fillRect(-3, -14, 6, 4);

  // White paper label wrapped across the green glass bottle (non-golden)
  if (!isGolden) {
    ctx.fillStyle = '#f5f5f4';
    ctx.beginPath();
    ctx.roundRect(-7.5, 1.8, 15, 9.2, 1.5);
    ctx.fill();
    ctx.strokeStyle = '#1b4332';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // "XXX" prohibition mark
  ctx.fillStyle = isGolden ? '#713f12' : '#065f46';
  ctx.font = 'bold 7px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('XXX', 0, 6.5);

  // Highlight glint on bottle shoulder
  const gl = 0.55 + 0.4 * Math.sin(time * 6 + seed);
  ctx.fillStyle = isGolden
    ? `rgba(255, 255, 255, ${gl.toFixed(2)})`
    : `rgba(183, 228, 199, ${gl.toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(-4.5, -2.2, 1.3, 2.6, 0.25, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

let cachedSporeGlowSprite: HTMLCanvasElement | null = null;
function getMushroomSporeGlowSprite(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedSporeGlowSprite) return cachedSporeGlowSprite;
  const c = document.createElement('canvas');
  c.width = 36;
  c.height = 36;
  const gctx = c.getContext('2d');
  if (!gctx) return null;
  const grad = gctx.createRadialGradient(18, 18, 2, 18, 18, 16);
  grad.addColorStop(0, 'rgba(163, 230, 53, 0.24)');
  grad.addColorStop(0.65, 'rgba(168, 85, 247, 0.18)');
  grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, 36, 36);
  cachedSporeGlowSprite = c;
  return c;
}

export function drawMushroomSprite(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  variant: number,
  time: number,
  seed: number
): void {
  ctx.save();
  ctx.translate(cx, cy + 2);

  // Faint toxic spore halo (pre-baked radial glow sprite; avoids per-frame gradient allocation)
  const pulse = 0.65 + 0.35 * Math.sin(time * 4.5 + seed);
  const halo = getMushroomSporeGlowSprite();
  if (halo) {
    ctx.globalAlpha = pulse;
    ctx.drawImage(halo, -18, -21);
    ctx.globalAlpha = 1;
  }

  // Stalk
  ctx.fillStyle = '#d9f99d';
  ctx.beginPath();
  ctx.roundRect(-3.8, -2, 7.6, 12, 3);
  ctx.fill();
  ctx.strokeStyle = '#365314';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Secondary tiny side cap for cluster look on some variants
  if (variant % 2 === 1) {
    ctx.fillStyle = '#bef264';
    ctx.fillRect(-9.5, 3, 4, 6);
    ctx.fillStyle = '#9333ea';
    ctx.beginPath();
    ctx.arc(-7.5, 3, 5.2, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#d9f99d';
    ctx.beginPath();
    ctx.arc(-8.5, 1, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Main bulbous purple cap
  ctx.fillStyle = variant % 2 === 0 ? '#9333ea' : '#7e22ce';
  ctx.beginPath();
  ctx.ellipse(0, -3.5, 11.5, 8, 0, Math.PI, 0);
  ctx.lineTo(11.5, -1.5);
  ctx.quadraticCurveTo(0, 1, -11.5, -1.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#3b0764';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Neon chartreuse toxic spots
  const spots = [
    { ox: -5.5, oy: -5.5, r: 2.1 },
    { ox: 1.5, oy: -8, r: 2.3 },
    { ox: 6.2, oy: -4.2, r: 1.8 },
    { ox: -0.5, oy: -3.2, r: 1.5 },
  ];
  ctx.fillStyle = '#bef264';
  for (const spot of spots) {
    ctx.beginPath();
    ctx.arc(spot.ox, spot.oy, spot.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rising tiny spore speck
  const sporeY = -12 - ((time * 12 + seed * 3) % 8);
  ctx.fillStyle = `rgba(190, 242, 100, ${(0.55 * pulse).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(Math.sin(time * 3 + seed) * 4, sporeY, 1.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function drawLootBuffSprite(
  ctx: CanvasRenderingContext2D,
  type: 'extra_life' | 'turbo_drill' | 'astral_flask' | 'flare_pack',
  cx: number,
  cy: number,
  time: number,
  seed: number
): void {
  ctx.save();
  ctx.translate(cx, cy);

  if (type === 'extra_life') {
    // Gleaming emerald-and-gold 1-UP miner helmet crest with glowing heart core
    const pulse = 0.8 + 0.2 * Math.sin(time * 5 + seed);
    ctx.fillStyle = '#065f46';
    ctx.beginPath();
    ctx.arc(0, 1, 13, Math.PI, 0);
    ctx.lineTo(15, 4);
    ctx.lineTo(-15, 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Rim & headlamp crest
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.roundRect(-15, 2.5, 30, 3.6, 1.8);
    ctx.fill();
    ctx.fillStyle = `rgba(110, 231, 183, ${pulse.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(0, -6.5, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#064e3b';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // "+1" badge underneath brim
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 8.5px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('1-UP', 0, 10.5);
  } else if (type === 'turbo_drill') {
    // High-speed cobalt & gold spiral auger drill
    ctx.rotate(-0.35);
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.roundRect(-11, -7, 13, 14, 3);
    ctx.fill();
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Brass speed coil
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-7, -8.5, 5, 17);

    // Spinning helical auger tip
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(2, -6);
    ctx.lineTo(15, 0);
    ctx.lineTo(2, 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.3;
    const stripeShift = ((time * 18) % 5) - 2.5;
    ctx.beginPath();
    ctx.moveTo(4 + stripeShift * 0.4, -4.5);
    ctx.lineTo(7 + stripeShift * 0.4, 4);
    ctx.moveTo(8 + stripeShift * 0.4, -3);
    ctx.lineTo(10.5 + stripeShift * 0.4, 2.5);
    ctx.stroke();
  } else if (type === 'astral_flask') {
    // Swirling cosmic violet & gold elixir bottle
    const swirl = Math.sin(time * 5 + seed);
    ctx.fillStyle = '#701a75';
    ctx.beginPath();
    ctx.moveTo(-4, -12);
    ctx.lineTo(4, -12);
    ctx.lineTo(5, -6);
    ctx.lineTo(11, 2);
    ctx.quadraticCurveTo(12, 11, 0, 12);
    ctx.quadraticCurveTo(-12, 11, -11, 2);
    ctx.lineTo(-5, -6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f0abfc';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Glowing cosmic core
    ctx.fillStyle = '#e879f9';
    ctx.beginPath();
    ctx.ellipse(swirl * 1.4, 4, 6.5, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, -13, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-3, 2, 1.5, 0, Math.PI * 2);
    ctx.arc(3.5, 5, 1.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'flare_pack') {
    // Brass-strapped equipment supply crate packed with flares & a strapped jackhammer drill
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.roundRect(-12, -5, 24, 15, 3);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 2 glowing flares poking out the left side
    for (const ox of [-7, -1.5]) {
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.roundRect(ox - 2.5, -12, 5, 10, 1.5);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(ox, -12.5, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mini jackhammer drill strapped upright on the right side
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.roundRect(3, -12.5, 7, 6.5, 1.5);
    ctx.fill();
    ctx.strokeStyle = '#fdba74';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(5.6, -6, 2, 4);

    // Center brass buckle clasp
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-12, 1, 24, 2.6);
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.roundRect(-3.5, -0.5, 7, 5.5, 1);
    ctx.fill();
  }

  ctx.restore();
}


