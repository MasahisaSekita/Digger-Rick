import type { TileDecorKind } from './types';

const DECOR_HASH_MAP: Record<TileDecorKind, number> = {
  saddam_head: 1,
  saddam_legs: 2,
  obsidian: 3,
  vesuvius_l: 4,
  vesuvius_r: 5,
  ruins_mural_l: 6,
  ruins_mural_r: 7,
  ruins_free_gold_hand: 8,
};

export function hashTileDecor(decor: TileDecorKind | undefined): number {
  return decor ? DECOR_HASH_MAP[decor] ?? 0 : 0;
}

export function requiresFloorForEmptyDecor(_decor: TileDecorKind): boolean {
  return true;
}

export function isDestructibleEmptyDecor(decor: TileDecorKind | undefined): boolean {
  return (
    decor === 'saddam_head' ||
    decor === 'saddam_legs' ||
    decor === 'vesuvius_l' ||
    decor === 'vesuvius_r' ||
    decor === 'ruins_free_gold_hand'
  );
}

export function getDecorParticleColor(decor: TileDecorKind | undefined): string {
  if (decor === 'saddam_head' || decor === 'saddam_legs') return '#99362b';
  if (decor === 'ruins_free_gold_hand') return '#d6d3d1';
  return '#a8a29e';
}

/**
 * Renders muted dark-violet Obsidian stone blocks for Infernal Core portal frames.
 */
export function drawObsidianTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  hash: number
): void {
  ctx.fillStyle = '#120b1b';
  ctx.fillRect(x, y, s, s);
  ctx.strokeStyle = 'rgba(76, 29, 149, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x + 1.5, y + 1.5, s - 3, s - 3);
  ctx.fillStyle = '#1e122d';
  ctx.fillRect(x + 4, y + 4, s - 12, 8);
  ctx.fillRect(x + 6, y + 26, s - 16, 10);
  // Subtle muted violet obsidian flecks so it integrates darkly into Infernal Core
  ctx.fillStyle = 'rgba(107, 33, 168, 0.55)';
  ctx.fillRect(x + 10 + (hash % 12), y + 14, 5, 4);
  ctx.fillRect(x + 28, y + 32 + ((hash >>> 3) % 8), 6, 4);
  ctx.fillStyle = 'rgba(168, 85, 247, 0.35)';
  ctx.fillRect(x + 16 + ((hash >>> 5) % 14), y + 8, 3, 3);
}

/**
 * Renders faded sandstone fresco carvings directly onto ruin_stone blocks.
 */
export function drawSolidRuinDecor(
  ctx: CanvasRenderingContext2D,
  decor: TileDecorKind,
  x: number,
  y: number,
  s: number
): void {
  ctx.save();
  ctx.globalAlpha = 0.58;
  ctx.strokeStyle = '#6c512c';
  ctx.lineWidth = 1.5;

  if (decor === 'ruins_mural_l') {
    ctx.strokeRect(x + 4, y + 5, s - 4, s - 10);
    ctx.strokeStyle = '#927039';
    ctx.beginPath();
    ctx.arc(x + 22, y + 18, 4, 0, Math.PI * 2);
    ctx.moveTo(x + 22, y + 22);
    ctx.lineTo(x + 22, y + 35);
    ctx.moveTo(x + 22, y + 25);
    ctx.lineTo(x + 37, y + 16);
    ctx.stroke();
    ctx.fillStyle = 'rgba(45, 212, 191, 0.45)';
    ctx.beginPath();
    ctx.arc(x + s - 3, y + 16, 7.5, Math.PI * 0.5, Math.PI * 1.5);
    ctx.fill();
  } else if (decor === 'ruins_mural_r') {
    ctx.strokeRect(x, y + 5, s - 4, s - 10);
    ctx.fillStyle = 'rgba(45, 212, 191, 0.45)';
    ctx.beginPath();
    ctx.arc(x + 3, y + 16, 7.5, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.fill();
    ctx.strokeStyle = '#927039';
    ctx.beginPath();
    ctx.arc(x + 30, y + 18, 4, 0, Math.PI * 2);
    ctx.moveTo(x + 30, y + 22);
    ctx.lineTo(x + 30, y + 35);
    ctx.moveTo(x + 30, y + 25);
    ctx.lineTo(x + 15, y + 16);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Renders subtle structural details resting on solid floor tiles inside generated pockets.
 */
export function drawTileDecor(
  ctx: CanvasRenderingContext2D,
  decor: TileDecorKind,
  x: number,
  y: number,
  s: number,
  _time: number,
  cracked = false
): void {
  const floorY = y + s;
  ctx.save();

  switch (decor) {
    case 'saddam_head': {
      // Vaguely human-shaped weathered reddish stone boulder head + chest slab lying flat
      ctx.fillStyle = '#7c2d23';
      ctx.strokeStyle = '#3b140f';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + 11, floorY - 7);
      ctx.lineTo(x + 10, floorY - 14);
      ctx.lineTo(x + 15, floorY - 18);
      ctx.lineTo(x + 21, floorY - 15);
      ctx.lineTo(x + 24, floorY - 14);
      ctx.lineTo(x + s, floorY - 15);
      ctx.lineTo(x + s, floorY - 4);
      ctx.lineTo(x + 14, floorY - 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Subtle mineral facets & crack so it reads like natural iron-oxide rock
      ctx.fillStyle = '#99362b';
      ctx.beginPath();
      ctx.moveTo(x + 25, floorY - 14);
      ctx.lineTo(x + s - 2, floorY - 14);
      ctx.lineTo(x + s - 6, floorY - 9);
      ctx.lineTo(x + 27, floorY - 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = cracked ? '#1c0907' : '#4a1b14';
      ctx.lineWidth = cracked ? 1.8 : 1;
      ctx.beginPath();
      ctx.moveTo(x + 31, floorY - 12);
      ctx.lineTo(x + 36, floorY - 6);
      if (cracked) {
        ctx.moveTo(x + 16, floorY - 16);
        ctx.lineTo(x + 23, floorY - 7);
        ctx.moveTo(x + 41, floorY - 15);
        ctx.lineTo(x + 44, floorY - 5);
      }
      ctx.stroke();
      break;
    }

    case 'saddam_legs': {
      // Raised angular bent-knee stone ridge + upright rock boot tip matching lying figure
      ctx.fillStyle = '#7c2d23';
      ctx.strokeStyle = '#3b140f';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x, floorY - 15);
      ctx.lineTo(x + 15, floorY - 22);
      ctx.lineTo(x + 22, floorY - 20);
      ctx.lineTo(x + 33, floorY - 11);
      ctx.lineTo(x + 36, floorY - 20);
      ctx.lineTo(x + 42, floorY - 19);
      ctx.lineTo(x + 40, floorY - 4);
      ctx.lineTo(x, floorY - 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#99362b';
      ctx.beginPath();
      ctx.moveTo(x + 1, floorY - 14);
      ctx.lineTo(x + 16, floorY - 20);
      ctx.lineTo(x + 29, floorY - 10);
      ctx.lineTo(x + 12, floorY - 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = cracked ? '#1c0907' : '#4a1b14';
      ctx.lineWidth = cracked ? 1.8 : 1;
      ctx.beginPath();
      ctx.moveTo(x + 16, floorY - 16);
      ctx.lineTo(x + 21, floorY - 7);
      if (cracked) {
        ctx.moveTo(x + 8, floorY - 17);
        ctx.lineTo(x + 12, floorY - 6);
        ctx.moveTo(x + 28, floorY - 13);
        ctx.lineTo(x + 33, floorY - 5);
      }
      ctx.stroke();
      break;
    }

    case 'vesuvius_l': {
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = '#44403c';
      ctx.fillRect(x + 4, floorY - 5, s - 4, 5);
      ctx.fillStyle = '#78716c';
      ctx.strokeStyle = cracked ? '#1c1917' : '#292524';
      ctx.lineWidth = cracked ? 1.7 : 1.3;
      ctx.beginPath();
      ctx.moveTo(x + 22, floorY - 6);
      ctx.lineTo(x + 12, floorY - 22);
      ctx.lineTo(x + 23, floorY - 29);
      ctx.lineTo(x + 41, floorY - 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + 15, floorY - 29, 6.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 21, floorY - 20);
      ctx.quadraticCurveTo(x + 34, floorY - 12, x + 43, floorY - 9);
      if (cracked) {
        ctx.moveTo(x + 15, floorY - 24);
        ctx.lineTo(x + 26, floorY - 11);
      }
      ctx.stroke();
      ctx.fillStyle = '#a8a29e';
      ctx.beginPath();
      ctx.ellipse(x + 44, floorY - 9, 4.2, 3, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'vesuvius_r': {
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = '#44403c';
      ctx.fillRect(x, floorY - 5, s - 4, 5);
      ctx.fillStyle = '#78716c';
      ctx.strokeStyle = cracked ? '#1c1917' : '#292524';
      ctx.lineWidth = cracked ? 1.7 : 1.3;
      ctx.beginPath();
      ctx.moveTo(x - 2, floorY - 12);
      ctx.lineTo(x + 14, floorY - 22);
      ctx.lineTo(x + 31, floorY - 6);
      ctx.lineTo(x + 22, floorY - 5);
      ctx.lineTo(x + 11, floorY - 14);
      ctx.lineTo(x - 2, floorY - 5);
      ctx.closePath();
      ctx.fill();
      if (cracked) {
        ctx.moveTo(x + 10, floorY - 18);
        ctx.lineTo(x + 16, floorY - 9);
      }
      ctx.stroke();
      break;
    }

    case 'ruins_free_gold_hand': {
      ctx.globalAlpha = 0.68;
      ctx.strokeStyle = '#a8a29e';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x, floorY - 7);
      ctx.lineTo(x + 18, floorY - 6);
      ctx.stroke();
      ctx.fillStyle = '#ca8a04';
      ctx.beginPath();
      ctx.arc(x + 26, floorY - 7, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'obsidian':
    case 'ruins_mural_l':
    case 'ruins_mural_r':
      break;
  }

  ctx.restore();
}
