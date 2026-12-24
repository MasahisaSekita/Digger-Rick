import {
  GRID_COLS,
  LOOT_ROOM_BUFF_INFO,
  SHOCK_RADIUS_PX,
  SUB_FULL_MASK,
  TILE_SIZE,
} from '../constants';
import {
  isBuriedInStratum,
  isEarthTileType,
  isSolidTile,
} from '../generator';
import { canRenderEmptyDecor, drawObsidianTile, drawSolidEarthDecor, drawTileDecor } from '../tileDecor';
import type { EarthTileType, Tile } from '../types';
import {
  EARTH_STYLE,
  type NeighborMask,
  drawDirtTopCrust,
  drawEmbeddedStratumBg,
  drawMaterialBlendSeam,
  drawSubCellEarth,
  drawTunnelCornerFillets,
  earthToneFor,
  hasPartialNeighbor,
  strokeOrganicEarthRim,
  traceOrganicEarthBlock,
} from './earthTerrain';
import {
  BOULDER_POLYGONS,
  BOULDER_SPRITE_PAD,
  drawBoreChargeSprite,
  drawCavernBackdrop,
  drawGoldSparkle,
  drawGoldVisionGlow,
  drawJackhammerSprite,
  drawLootBuffSprite,
  drawMoonshineSprite,
  drawMushroomSprite,
  drawPositiveItemGlint,
  drawRelicGear,
  getBoulderSprite,
} from './sprites';
import { drawEarthSurfacePattern, tileVisualHash } from './terrainInclusions';
import { drawRadialGlowSprite, type GradientStop } from './canvasUtils';

const ACID_GRAD_CACHE = new WeakMap<CanvasRenderingContext2D, CanvasGradient>();
const SHOCK_GLOW_STOPS: ReadonlyArray<GradientStop> = [
  [0, 'rgba(103, 232, 249, 0.85)'],
  [1, 'rgba(6, 182, 212, 0)'],
];
const BOUNCE_GLOW_STOPS: ReadonlyArray<GradientStop> = [
  [0, 'rgba(96, 165, 250, 0.34)'],
  [1, 'rgba(59, 130, 246, 0)'],
];

function getAcidPoolGrad(ctx: CanvasRenderingContext2D): CanvasGradient {
  let grad = ACID_GRAD_CACHE.get(ctx);
  if (!grad) {
    grad = ctx.createRadialGradient(0, 0, 3, 0, 0, 20);
    grad.addColorStop(0, '#bef264');
    grad.addColorStop(0.55, '#84cc16');
    grad.addColorStop(1, '#3f6212');
    ACID_GRAD_CACHE.set(ctx, grad);
  }
  return grad;
}

const PIPE_PALETTES = [
  // 0: Brushed industrial steel
  {
    stop0: '#334155',
    stop1: '#94a3b8',
    stop2: '#475569',
    stop3: '#1e293b',
    flange: '#64748b',
    endCap: '#475569',
    outline: '#0f172a',
  },
  // 1: Heavily rusted iron
  {
    stop0: '#4a2a1d',
    stop1: '#945232',
    stop2: '#5c2e1b',
    stop3: '#29150d',
    flange: '#7c3d21',
    endCap: '#5c2b16',
    outline: '#1c0f0a',
  },
  // 2: Burnished copper
  {
    stop0: '#7c2d12',
    stop1: '#ea8c55',
    stop2: '#b4532a',
    stop3: '#4a1d0b',
    flange: '#c26538',
    endCap: '#9a3412',
    outline: '#2b1006',
  },
  // 3: Oxidized verdigris brass
  {
    stop0: '#2f4a43',
    stop1: '#689485',
    stop2: '#3e6358',
    stop3: '#1d2e29',
    flange: '#8c6b32',
    endCap: '#6b5125',
    outline: '#0f1d19',
  },
] as const;

export function drawTile(
  ctx: CanvasRenderingContext2D,
  rows: Tile[][],
  r: number,
  c: number,
  tile: Tile,
  x: number,
  y: number,
  time: number,
  n: NeighborMask,
  goldRushIntensity = 0,
  lookTarget?: { x: number; y: number }
): void {
  const s = TILE_SIZE;
  const tl = !n.top && !n.left ? 14 : 0;
  const tr = !n.top && !n.right ? 14 : 0;
  const br = !n.bottom && !n.right ? 14 : 0;
  const bl = !n.bottom && !n.left ? 14 : 0;

  // Approach 2: Brush-carved earth tiles (plus intact neighbors touching them)
  if (
    isEarthTileType(tile.type) &&
    ((tile.subMask !== undefined && tile.subMask < SUB_FULL_MASK) || hasPartialNeighbor(rows, r, c))
  ) {
    drawSubCellEarth(ctx, rows, r, c, tile, x, y);
    return;
  }

  switch (tile.type) {
    case 'empty': {
      drawCavernBackdrop(ctx, x, y, s);
      // Concave organic earth fillets at tunnel corners
      drawTunnelCornerFillets(ctx, rows, r, c, x, y, s, n);
      if (tile.decor) {
        const below = rows[r + 1]?.[c];
        const floorReady = canRenderEmptyDecor(
          tile.decor,
          below,
          isSolidTile(below?.type ?? 'empty')
        );
        if (floorReady) {
          drawTileDecor(
            ctx,
            tile.decor,
            x,
            y,
            s,
            time,
            tile.hp < tile.maxHp,
            tile.decorFlip
          );
        }
      }
      return;
    }

    case 'dirt':
    case 'clay':
    case 'rock':
    case 'ruin_stone':
    case 'moss_earth':
    case 'hellstone':
    case 'flesh_mass':
    case 'station_alloy': {
      const kind = tile.type;
      const hash = tileVisualHash(r, c, tile.variant);
      const baseColor = tile.decor === 'obsidian' ? '#150a22' : earthToneFor(kind, r, c, tile.variant);
      const lookDx = lookTarget ? lookTarget.x - (x + s / 2) : 0;
      const lookDy = lookTarget ? lookTarget.y - (y + s / 2) : 0;

      if (n.top && n.bottom && n.left && n.right) {
        // Fast path for flush interior blocks: zero clip() or rim curve work
        ctx.fillStyle = baseColor;
        ctx.fillRect(x - 0.4, y - 0.4, s + 0.8, s + 0.8);
        if (tile.decor === 'obsidian') {
          drawObsidianTile(ctx, x, y, s, hash);
        } else {
          drawEarthSurfacePattern(ctx, kind, tile.variant, r, c, x, y, s);
          if (tile.decor) {
            drawSolidEarthDecor(ctx, tile.decor, x, y, s, tile.decorFlip, time, hash, lookDx, lookDy);
          }
        }
        drawMaterialBlendSeam(ctx, rows, r, c, tile, x, y, s);
        break;
      }

      if (tl || tr || br || bl) drawCavernBackdrop(ctx, x, y, s);
      const rimColor = tile.decor === 'obsidian' ? '#581c87' : EARTH_STYLE[kind].rim;

      ctx.save();
      traceOrganicEarthBlock(ctx, x, y, s, n, hash);
      ctx.fillStyle = baseColor;
      ctx.fill();
      ctx.clip();

      if (tile.decor === 'obsidian') {
        drawObsidianTile(ctx, x, y, s, hash);
      } else {
        if (kind === 'dirt' && !n.top) {
          drawDirtTopCrust(ctx, rows, r, c, x, y, s, tl, tr);
        }
        drawEarthSurfacePattern(ctx, kind, tile.variant, r, c, x, y, s);
        if (tile.decor) {
          drawSolidEarthDecor(ctx, tile.decor, x, y, s, tile.decorFlip, time, hash, lookDx, lookDy);
        }
      }
      ctx.restore();

      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      strokeOrganicEarthRim(ctx, rows, r, c, x, y, s, n, hash, tl, tr, br, bl);

      drawMaterialBlendSeam(ctx, rows, r, c, tile, x, y, s);
      break;
    }

    case 'boulder': {
      // Unbreakable bedrock boulder with pre-baked jagged silhouette sprites
      drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      const hash = tileVisualHash(r, c, tile.variant);
      const sprite = getBoulderSprite(hash);
      if (sprite) {
        ctx.drawImage(sprite, x - BOULDER_SPRITE_PAD, y - BOULDER_SPRITE_PAD);
        break;
      }

      // Fallback for non-DOM environments
      const cx = x + s / 2;
      const cy = y + s / 2;
      const basePts = BOULDER_POLYGONS[hash % 5];
      const mirrorX = ((hash >>> 3) & 1) === 1 ? -1 : 1;
      ctx.fillStyle = '#14171f';
      ctx.beginPath();
      for (let i = 0; i < basePts.length; i++) {
        const vx = cx + basePts[i][0] * mirrorX;
        const vy = cy + basePts[i][1];
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'root': {
      // Varied underground roots (bioluminescent teal-bark in Hollow Earth, rich wood bark elsewhere)
      const rootSoilKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      const isHollowRoot = rootSoilKind === 'moss_earth';

      const rootHash = tileVisualHash(r, c, tile.variant);
      const rootStyle = rootHash % 4;
      const rootWoodTones = isHollowRoot
        ? ['#0f766e', '#115e59', '#14847a', '#0d544f']
        : ['#995923', '#84481b', '#a8652c', '#763e15'];
      const rootMidTones = isHollowRoot
        ? ['#2dd4bf', '#14b8a6', '#5eead4', '#0f766e']
        : ['#8d5120', '#774018', '#995b27', '#6a3712'];
      const rootWood = rootWoodTones[(rootHash >>> 2) % rootWoodTones.length];
      const rootBranchWood = rootMidTones[(rootHash >>> 2) % rootMidTones.length];

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, s, s, [tl, tr, br, bl]);
      ctx.clip();

      // Mirror horizontally based on hash/variant so adjacent roots stay varied
      if ((rootHash & 1) === 1) {
        ctx.translate(x + s, y);
        ctx.scale(-1, 1);
        ctx.translate(-x, -y);
      }

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const drawRootBranch = (
        x0: number,
        y0: number,
        cx1: number,
        cy1: number,
        x1: number,
        y1: number,
        w: number
      ) => {
        ctx.strokeStyle = '#3f200a';
        ctx.lineWidth = w + 3;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx1, cy1, x1, y1);
        ctx.stroke();

        ctx.strokeStyle = rootBranchWood;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx1, cy1, x1, y1);
        ctx.stroke();
      };

      if (rootStyle === 1) {
        // 1: Sweeping horizontal crawling rhizome with feeder tendrils
        ctx.strokeStyle = '#6b3b16';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 12, y + 21);
        ctx.quadraticCurveTo(x + 9, y + 10, x + 5, y + 6);
        ctx.moveTo(x + 34, y + 25);
        ctx.quadraticCurveTo(x + 41, y + 14, x + 46, y + 9);
        ctx.moveTo(x + 25, y + 29);
        ctx.quadraticCurveTo(x + 29, y + 40, x + 36, y + s - 4);
        ctx.stroke();

        drawRootBranch(x + 18, y + 24, x + 13, y + 36, x + 7, y + s - 4, 3.8);
        drawRootBranch(x + 33, y + 25, x + 38, y + 34, x + 45, y + 44, 3.2);

        // Thick gnarled horizontal root snake across the block
        ctx.strokeStyle = '#3f200a';
        ctx.lineWidth = 10.5;
        ctx.beginPath();
        ctx.moveTo(x - 2, y + 22);
        ctx.bezierCurveTo(x + 16, y + 31, x + 32, y + 15, x + s + 2, y + 26);
        ctx.stroke();

        ctx.strokeStyle = rootWood;
        ctx.lineWidth = 6.8;
        ctx.beginPath();
        ctx.moveTo(x - 2, y + 22);
        ctx.bezierCurveTo(x + 16, y + 31, x + 32, y + 15, x + s + 2, y + 26);
        ctx.stroke();

        ctx.strokeStyle = '#c47d3d';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + 21);
        ctx.bezierCurveTo(x + 16, y + 29, x + 32, y + 14, x + s - 3, y + 24);
        ctx.stroke();
      } else if (rootStyle === 2) {
        // 2: Tangled knotty root nest radiating from center knot
        ctx.strokeStyle = '#6b3b16';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x + 16, y + 22);
        ctx.quadraticCurveTo(x + 7, y + 17, x + 4, y + 11);
        ctx.moveTo(x + 37, y + 24);
        ctx.quadraticCurveTo(x + 44, y + 18, x + 48, y + 12);
        ctx.moveTo(x + 14, y + 35);
        ctx.quadraticCurveTo(x + 7, y + 42, x + 4, y + s - 3);
        ctx.stroke();

        drawRootBranch(x + 6, y + 14, x + 21, y + 20, x + 45, y + 40, 4.4);
        drawRootBranch(x + 45, y + 12, x + 28, y + 24, x + 9, y + 44, 4.6);
        drawRootBranch(x + 26, y + 26, x + 33, y + 37, x + 30, y + s - 2, 3.6);

        // Central woody root knot highlight
        ctx.fillStyle = '#3f200a';
        ctx.beginPath();
        ctx.ellipse(x + 26, y + 25, 7.5, 6, 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rootWood;
        ctx.beginPath();
        ctx.ellipse(x + 26, y + 25, 5.2, 4, 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#c47d3d';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(x + 25, y + 24, 3, Math.PI * 0.9, Math.PI * 1.9);
        ctx.stroke();
      } else if (rootStyle === 3) {
        // 3: Heavy diagonal creeping tree-root & twin forks
        ctx.strokeStyle = '#6b3b16';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 19, y + 20);
        ctx.quadraticCurveTo(x + 9, y + 24, x + 5, y + 33);
        ctx.moveTo(x + 34, y + 24);
        ctx.quadraticCurveTo(x + 44, y + 20, x + 48, y + 14);
        ctx.stroke();

        drawRootBranch(x + 26, y + 26, x + 15, y + 33, x + 8, y + s - 3, 3.8);
        drawRootBranch(x + 28, y + 25, x + 35, y + 35, x + 42, y + s - 2, 4.2);

        // Heavy diagonal main root plunging from upper-left
        ctx.strokeStyle = '#3f200a';
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(x + 7, y - 2);
        ctx.bezierCurveTo(x + 15, y + 14, x + 23, y + 19, x + 32, y + 31);
        ctx.stroke();

        ctx.strokeStyle = rootWood;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(x + 7, y - 2);
        ctx.bezierCurveTo(x + 15, y + 14, x + 23, y + 19, x + 32, y + 31);
        ctx.stroke();

        ctx.strokeStyle = '#c47d3d';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(x + 6, y + 1);
        ctx.bezierCurveTo(x + 14, y + 14, x + 21, y + 18, x + 29, y + 29);
        ctx.stroke();
      } else {
        // 0: Classic branching vertical taproot & gnarled rootlets
        ctx.strokeStyle = '#6b3b16';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 17, y + 18);
        ctx.quadraticCurveTo(x + 8, y + 21, x + 5, y + 29);
        ctx.moveTo(x + 31, y + 23);
        ctx.quadraticCurveTo(x + 41, y + 26, x + 46, y + 34);
        ctx.moveTo(x + 22, y + 36);
        ctx.quadraticCurveTo(x + 15, y + 43, x + 11, y + s - 3);
        ctx.moveTo(x + 32, y + 39);
        ctx.quadraticCurveTo(x + 39, y + 45, x + 44, y + s - 4);
        ctx.stroke();

        drawRootBranch(x + 25, y + 15, x + 13, y + 24, x + 6, y + 42, 4.2);
        drawRootBranch(x + 28, y + 20, x + 39, y + 28, x + 47, y + 45, 3.6);
        drawRootBranch(x + 24, y + 29, x + 28, y + 40, x + 23, y + s - 2, 3.2);

        // Main crooked taproot descending from the top edge
        ctx.strokeStyle = '#3f200a';
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(x + 23, y - 1);
        ctx.bezierCurveTo(x + 30, y + 11, x + 19, y + 20, x + 27, y + 33);
        ctx.stroke();

        ctx.strokeStyle = rootWood;
        ctx.lineWidth = 7.2;
        ctx.beginPath();
        ctx.moveTo(x + 23, y - 1);
        ctx.bezierCurveTo(x + 30, y + 11, x + 19, y + 20, x + 27, y + 33);
        ctx.stroke();

        // Bark ridge highlight along the main taproot
        ctx.strokeStyle = '#c47d3d';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x + 21, y + 2);
        ctx.bezierCurveTo(x + 27, y + 12, x + 17, y + 20, x + 24, y + 30);
        ctx.stroke();
      }

      // Soil clods overlapping root bends so it weaves naturally through dirt
      ctx.fillStyle = rootSoilKind === 'clay' ? '#8f3c20' : '#4e311d';
      ctx.beginPath();
      ctx.ellipse(x + 20, y + 19, 4.5, 2.8, 0.25, 0, Math.PI * 2);
      ctx.ellipse(x + 34, y + 34, 4.2, 2.6, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'coffin': {
      // Varied wood & stone coffins (basic & ornate) buried vertically, horizontally, or at an angle
      const buried = isBuriedInStratum(rows, r, c);
      let bgKind: EarthTileType = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      } else {
        drawCavernBackdrop(ctx, x, y, s);
        drawTunnelCornerFillets(ctx, rows, r, c, x, y, s, n);
      }

      const cx = x + s / 2;
      const midY = y + s / 2;
      const cHash = tileVisualHash(r, c, tile.variant);
      // Skew slightly toward stone/ornate coffins in deeper crypts & bedrock
      const pool: ReadonlyArray<number> =
        r >= 150 ? [0, 2, 3, 3, 4, 4] : r >= 60 ? [0, 1, 2, 3, 4] : [0, 0, 1, 1, 2, 3];
      const coffinStyle = pool[cHash % pool.length];

      // Burial orientation: tilted/angled when encased inside dirt walls, flat/grounded when resting in open air
      const orientIdx = (cHash >>> 4) % 6;
      const diagSign = ((cHash >>> 7) & 1) === 1 ? 1 : -1;
      const angle = buried
        ? orientIdx <= 1
          ? 0
          : orientIdx === 2
          ? -0.34
          : orientIdx === 3
          ? 0.34
          : orientIdx === 4
          ? (Math.PI / 2) * diagSign
          : 0.78 * diagSign
        : (Math.PI / 2) * diagSign;
      const fitScale = buried
        ? orientIdx <= 1
          ? 1
          : orientIdx === 4
          ? 0.91
          : 0.94
        : 0.92;
      const groundShiftY = buried ? 0 : 9;

      const traceCoffinBody = (pad = 0) => {
        ctx.beginPath();
        ctx.moveTo(cx - (10 + pad), y + 5 - pad);
        ctx.lineTo(cx + (10 + pad), y + 5 - pad);
        ctx.lineTo(cx + (17 + pad), y + 18);
        ctx.lineTo(cx + (12 + pad), y + s - 5 + pad);
        ctx.lineTo(cx - (12 + pad), y + s - 5 + pad);
        ctx.lineTo(cx - (17 + pad), y + 18);
        ctx.closePath();
      };

      if (!buried) {
        // Grounded floor shadow directly beneath exposed coffins resting on tunnel/cavern floors
        ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
        ctx.beginPath();
        ctx.ellipse(cx, y + s - 2.5, 20, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(cx, midY + groundShiftY);
      ctx.rotate(angle);
      ctx.scale(fitScale, fitScale);
      ctx.translate(-cx, -midY);

      // Recessed grave pocket shadow
      ctx.fillStyle = 'rgba(10, 7, 6, 0.6)';
      traceCoffinBody(2.2);
      ctx.fill();

      if (coffinStyle === 0) {
        // 0: Basic pine/oak wooden coffin with brass cross
        ctx.fillStyle = '#73411f';
        traceCoffinBody(0);
        ctx.fill();
        ctx.strokeStyle = '#381e0c';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Subtle vertical wood plank seams
        ctx.strokeStyle = 'rgba(42, 20, 8, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - 4.5, y + 6);
        ctx.lineTo(cx - 5.5, y + s - 6);
        ctx.moveTo(cx + 4.5, y + 6);
        ctx.lineTo(cx + 5.5, y + s - 6);
        ctx.stroke();

        ctx.fillStyle = '#eab308';
        ctx.fillRect(cx - 2, y + 11, 4, s - 22);
        ctx.fillRect(cx - 7, y + 17, 14, 3.5);
      } else if (coffinStyle === 1) {
        // 1: Weathered dark walnut coffin with riveted iron straps
        ctx.fillStyle = '#54301b';
        traceCoffinBody(0);
        ctx.fill();
        ctx.strokeStyle = '#29150a';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Iron horizontal binding bands & corner nails
        ctx.fillStyle = '#475569';
        ctx.fillRect(cx - 12.5, y + 14, 25, 3.5);
        ctx.fillRect(cx - 12, y + s - 16, 24, 3.5);
        ctx.fillStyle = '#94a3b8';
        for (const rx of [cx - 9, cx, cx + 9]) {
          ctx.fillRect(rx - 0.8, y + 15, 1.6, 1.6);
          ctx.fillRect(rx - 0.8, y + s - 15, 1.6, 1.6);
        }

        // Small tarnished bronze cross
        ctx.fillStyle = '#a16207';
        ctx.fillRect(cx - 1.5, y + 20, 3, 12);
        ctx.fillRect(cx - 4.5, y + 23, 9, 2.6);
      } else if (coffinStyle === 2) {
        // 2: Ornate mahogany & velvet inlaid gilded coffin
        ctx.fillStyle = '#6b261b';
        traceCoffinBody(0);
        ctx.fill();
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 2.1;
        ctx.stroke();

        // Crimson velvet inner lid panel
        ctx.fillStyle = '#451218';
        traceCoffinBody(-3.5);
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Ornate flared gold cross & medallion rivets
        ctx.fillStyle = '#facc15';
        ctx.fillRect(cx - 1.8, y + 12, 3.6, s - 24);
        ctx.fillRect(cx - 6.5, y + 17.5, 13, 3.2);
        ctx.beginPath();
        ctx.arc(cx, y + 19, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(cx - 6, y + 7.5, 2, 2);
        ctx.fillRect(cx + 4, y + 7.5, 2, 2);
      } else if (coffinStyle === 3) {
        // 3: Carved rough-hewn limestone casket (basic stone coffin)
        ctx.fillStyle = '#64748b';
        traceCoffinBody(0);
        ctx.fill();
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Recessed stone lid slab + weathered crack
        ctx.fillStyle = '#7c8ba1';
        traceCoffinBody(-3.2);
        ctx.fill();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.fillRect(cx - 2, y + 12, 4, s - 24);
        ctx.fillRect(cx - 6.5, y + 18, 13, 3.5);

        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(cx - 10, y + 32);
        ctx.lineTo(cx - 2, y + 35);
        ctx.lineTo(cx + 5, y + 41);
        ctx.stroke();
      } else {
        // 4: Elaborate ancient crypt sarcophagus (dark carved granite + gold trim)
        ctx.fillStyle = '#3b4658';
        traceCoffinBody(0);
        ctx.fill();
        ctx.strokeStyle = '#ca8a04';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Stepped inner marble lid panel
        ctx.fillStyle = '#526075';
        traceCoffinBody(-3.5);
        ctx.fill();
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Gilded emblem crest & corner studs
        ctx.fillStyle = '#eab308';
        ctx.beginPath();
        ctx.arc(cx, y + 18, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(cx - 1.6, y + 22, 3.2, 16);
        ctx.fillRect(cx - 7, y + 26, 14, 2.8);
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(cx, y + 18, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (buried) {
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
        ctx.beginPath();
        ctx.ellipse(cx - 7, y + s - 7, 6.5, 2.8, 0.2, 0, Math.PI * 2);
        ctx.ellipse(cx + 8, y + s - 6, 6, 2.6, -0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'gravel': {
      // Loose pebble/rubble pocket embedded in surrounding earth (4 geological styles)
      drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      ctx.fillStyle = 'rgba(14, 11, 10, 0.56)';
      ctx.beginPath();
      ctx.roundRect(x + 4, y + 4, s - 8, s - 8, 10);
      ctx.fill();

      const shakeX = tile.fuseTimer !== undefined ? Math.sin(time * 48) * 2.5 : 0;
      const gHash = tileVisualHash(r, c, tile.variant);
      const gStyle = gHash % 4;
      const flipG = ((gHash >>> 2) & 1) === 1;

      if (gStyle === 1) {
        // Jagged angular crushed slate scree
        const shards = [
          { px: 16, py: 15, rx: 8, ry: 6, rot: 0.3, c: '#64748b' },
          { px: 34, py: 14, rx: 9, ry: 5.5, rot: -0.4, c: '#94a3b8' },
          { px: 25, py: 25, rx: 8.5, ry: 6.5, rot: 0.7, c: '#475569' },
          { px: 14, py: 32, rx: 7.5, ry: 6, rot: -0.2, c: '#cbd5e1' },
          { px: 38, py: 31, rx: 7.5, ry: 6.5, rot: 0.5, c: '#64748b' },
          { px: 24, py: 39, rx: 9, ry: 5.5, rot: -0.15, c: '#78716c' },
        ];
        shards.forEach((sh, idx) => {
          const sx = x + (flipG ? s - sh.px : sh.px) + shakeX;
          const sy = y + sh.py;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(sh.rot + ((gHash >>> (idx * 2)) & 1) * 0.25);
          ctx.fillStyle = sh.c;
          ctx.beginPath();
          ctx.moveTo(-sh.rx, -sh.ry * 0.4);
          ctx.lineTo(-sh.rx * 0.2, -sh.ry);
          ctx.lineTo(sh.rx, -sh.ry * 0.3);
          ctx.lineTo(sh.rx * 0.65, sh.ry);
          ctx.lineTo(-sh.rx * 0.6, sh.ry * 0.8);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.restore();
        });
      } else if (gStyle === 2) {
        // Fine sandstone & clay-stained pea gravel cluster
        const peaPebbles = [
          { px: 13, py: 13, r: 5.5, c: '#c29b7a' },
          { px: 25, py: 12, r: 6.2, c: '#a8a29e' },
          { px: 37, py: 15, r: 5.5, c: '#d6bfa9' },
          { px: 18, py: 23, r: 6, c: '#8c7a6b' },
          { px: 31, py: 24, r: 6.4, c: '#c29b7a' },
          { px: 40, py: 27, r: 5, c: '#a8a29e' },
          { px: 12, py: 34, r: 6, c: '#d6d3d1' },
          { px: 24, py: 35, r: 6.5, c: '#9e8977' },
          { px: 36, py: 38, r: 5.8, c: '#a8a29e' },
        ];
        peaPebbles.forEach((p, idx) => {
          const gx = flipG ? s - p.px : p.px;
          const jx = (((gHash >>> (idx % 10)) & 3) - 1.5) * 0.9;
          const jy = (((gHash >>> ((idx + 3) % 10)) & 3) - 1.5) * 0.9;
          ctx.fillStyle = p.c;
          ctx.beginPath();
          ctx.arc(x + gx + jx + shakeX, y + p.py + jy, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#382c24';
          ctx.lineWidth = 1.3;
          ctx.stroke();
        });
      } else {
        // Coarse river pebbles (0) or cobble + pale flint mix (3)
        const pebbles =
          gStyle === 3
            ? [
                { px: 16, py: 16, r: 9, c: '#78716c' },
                { px: 34, py: 15, r: 8.5, c: '#a8a29e' },
                { px: 26, py: 28, r: 9.5, c: '#57534e' },
                { px: 14, py: 36, r: 7.5, c: '#d6d3d1' },
                { px: 37, py: 36, r: 8, c: '#8c857e' },
              ]
            : [
                { px: 15, py: 15, r: 7.5, c: '#a8a29e' },
                { px: 31, py: 14, r: 8.5, c: '#78716c' },
                { px: 39, py: 24, r: 6.5, c: '#d6d3d1' },
                { px: 13, py: 32, r: 8, c: '#78716c' },
                { px: 26, py: 27, r: 9, c: '#a8a29e' },
                { px: 20, py: 40, r: 7, c: '#d6d3d1' },
                { px: 35, py: 38, r: 7.5, c: '#8c857e' },
              ];
        for (let idx = 0; idx < pebbles.length; idx++) {
          const p = pebbles[idx];
          const gx = flipG ? s - p.px : p.px;
          const jx = (((gHash >>> (idx * 2)) & 3) - 1.5) * 1.1;
          const jy = (((gHash >>> (idx * 2 + 1)) & 3) - 1.5) * 1.1;
          ctx.fillStyle = p.c;
          ctx.beginPath();
          ctx.arc(x + gx + jx + shakeX, y + p.py + jy, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#292524';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
      break;
    }

    case 'crypt_brick': {
      ctx.fillStyle = '#202736';
      ctx.fillRect(x, y, s, s);
      const bHash = tileVisualHash(r, c, tile.variant);
      ctx.fillStyle = bHash % 2 === 0 ? '#2b3447' : '#263042';
      ctx.fillRect(x + 2, y + 2, s - 4, s / 2 - 3);
      ctx.fillRect(x + 2, y + s / 2 + 1, s / 2 - 3, s / 2 - 3);
      ctx.fillRect(x + s / 2 + 1, y + s / 2 + 1, s / 2 - 3, s / 2 - 3);
      if ((bHash >>> 3) % 3 === 0) {
        // Weathered crypt stone crack
        ctx.strokeStyle = '#141924';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x + 12, y + 6);
        ctx.lineTo(x + 19, y + 16);
        ctx.lineTo(x + 15, y + 22);
        ctx.stroke();
      } else if ((bHash >>> 3) % 4 === 1) {
        // Subtle damp crypt moss along mortar line
        ctx.fillStyle = 'rgba(52, 92, 68, 0.55)';
        ctx.fillRect(x + 6, y + s / 2 - 2, 13, 3);
      }
      break;
    }

    case 'vault_brick': {
      // Reinforced breakable treasure vault masonry (bronze-slate bricks + brass corner rivets)
      ctx.fillStyle = '#1f1610';
      ctx.fillRect(x, y, s, s);
      const bHash = tileVisualHash(r, c, tile.variant);
      ctx.fillStyle = bHash % 2 === 0 ? '#473628' : '#3d2e22';
      ctx.fillRect(x + 2, y + 2, s - 4, s / 2 - 3);
      ctx.fillRect(x + 2, y + s / 2 + 1, s / 2 - 3, s / 2 - 3);
      ctx.fillRect(x + s / 2 + 1, y + s / 2 + 1, s / 2 - 3, s / 2 - 3);

      // Subtle beveled top bronze rim & amber vault seam
      ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
      ctx.fillRect(x + 2, y + 2, s - 4, 2);
      ctx.fillRect(x + 2, y + s / 2 + 1, s - 4, 1.5);

      // Brass reinforcement rivets at the four corners
      ctx.fillStyle = '#fbbf24';
      const rivetOffsets = [
        [6, 6],
        [s - 6, 6],
        [6, s - 6],
        [s - 6, s - 6],
      ];
      for (const [rx, ry] of rivetOffsets) {
        ctx.beginPath();
        ctx.arc(x + rx, y + ry, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'vault_chest': {
      const cx = x + s / 2;
      const cy = y + s / 2 + 3;
      const shimmer = 0.72 + 0.28 * Math.sin(time * 5 + x * 0.4);
      ctx.save();
      drawPositiveItemGlint(ctx, cx, cy - 2, time, x + y, '251, 191, 36', '#fef08a', 22);

      // Heavy oak chest base
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.roundRect(x + 9, y + 22, s - 18, 22, 3);
      ctx.fill();
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Domed brass-trimmed chest lid
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.moveTo(x + 8, y + 23);
      ctx.quadraticCurveTo(cx, y + 9, x + s - 8, y + 23);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Vertical gold-brass iron straps
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(x + 14, y + 17, 4, 27);
      ctx.fillRect(x + s - 18, y + 17, 4, 27);

      // Central brass clasp & glowing keyhole
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.roundRect(cx - 4.5, y + 20, 9, 9, 2);
      ctx.fill();
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.fillStyle = '#451a03';
      ctx.beginPath();
      ctx.arc(cx, y + 24.5, 1.6, 0, Math.PI * 2);
      ctx.fill();

      // Lid sparkle showing it's packed with gold
      ctx.fillStyle = `rgba(254, 240, 138, ${shimmer.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(cx - 8, y + 13, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'pipe':
    case 'steam_pipe': {
      const buried = isBuriedInStratum(rows, r, c);
      if (buried) {
        drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      } else {
        drawCavernBackdrop(ctx, x, y, s);
        drawTunnelCornerFillets(ctx, rows, r, c, x, y, s, n);
      }

      const isPipeLike = (t: Tile['type'] | undefined) => t === 'pipe' || t === 'steam_pipe';
      const leftType = c > 0 ? rows[r]?.[c - 1]?.type : undefined;
      const rightType = c < GRID_COLS - 1 ? rows[r]?.[c + 1]?.type : undefined;
      const wallLeft = c === 0 || leftType === 'crypt_brick';
      const wallRight = c === GRID_COLS - 1 || rightType === 'crypt_brick';
      const connectsLeft = wallLeft || isPipeLike(leftType);
      const connectsRight = wallRight || isPipeLike(rightType);

      // Share one cohesive material across the whole connected pipe run (iron, rusty, copper, verdigris brass)
      let runStartCol = c;
      while (runStartCol > 0 && isPipeLike(rows[r]?.[runStartCol - 1]?.type)) {
        runStartCol--;
      }
      const pipeRunHash = tileVisualHash(r, runStartCol, 7);
      const pipeLocalHash = tileVisualHash(r, c, tile.variant);
      const pipeMatIdx = pipeRunHash % 4;
      const pPal = PIPE_PALETTES[pipeMatIdx];

      const midY = y + s / 2;
      const midX = x + s / 2;
      const pipeHalfH = 7; // Sleek 14px cylindrical pipe embedded cleanly in the soil
      // Anchor flush into outer borders & crypt walls so wall pipes never look disconnected
      const pipeLeft = wallLeft ? x - 4 : connectsLeft ? x : x + 4;
      const pipeRight = wallRight ? x + s + 4 : connectsRight ? x + s : x + s - 4;
      const pipeW = pipeRight - pipeLeft;

      // Grounded shadow strip tucked beneath the cylindrical pipe
      ctx.fillStyle = 'rgba(6, 8, 12, 0.5)';
      ctx.fillRect(pipeLeft, midY + pipeHalfH - 1, pipeW, 3.5);

      // Banded cylindrical shading (zero per-tile createLinearGradient allocation)
      ctx.fillStyle = pPal.stop2;
      ctx.fillRect(pipeLeft, midY - pipeHalfH, pipeW, pipeHalfH * 2);
      ctx.fillStyle = pPal.stop0;
      ctx.fillRect(pipeLeft, midY - pipeHalfH, pipeW, 3);
      ctx.fillStyle = pPal.stop1;
      ctx.fillRect(pipeLeft, midY - pipeHalfH + 2.5, pipeW, 3.5);
      ctx.fillStyle = pPal.stop3;
      ctx.fillRect(pipeLeft, midY + pipeHalfH - 3.2, pipeW, 3.2);

      // Material-specific surface wear (rust crusts on rusty iron, verdigris patina on copper/brass)
      if (pipeMatIdx === 1) {
        ctx.fillStyle = '#9a3412';
        ctx.fillRect(pipeLeft + 6 + (pipeLocalHash % 10), midY - 4, 9, 4);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(pipeLeft + 18 + ((pipeLocalHash >>> 3) % 8), midY + 1, 7, 3.5);
      } else if (pipeMatIdx === 2 && (pipeLocalHash % 3 === 0)) {
        // Subtle green patina drip on copper joint
        ctx.fillStyle = 'rgba(74, 155, 132, 0.72)';
        ctx.fillRect(pipeLeft + 4, midY - 6, 4, 7);
      } else if (pipeMatIdx === 3) {
        ctx.fillStyle = 'rgba(180, 140, 72, 0.45)';
        ctx.fillRect(pipeLeft + 10 + (pipeLocalHash % 12), midY - 3, 10, 3);
      }

      // Subtle dark outline along top & bottom edges of the horizontal pipe
      ctx.strokeStyle = pPal.outline;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(pipeLeft, midY - pipeHalfH);
      ctx.lineTo(pipeRight, midY - pipeHalfH);
      ctx.moveTo(pipeLeft, midY + pipeHalfH);
      ctx.lineTo(pipeRight, midY + pipeHalfH);
      ctx.stroke();

      // Compact bolted flange collars at pipe joints, wall mounts, or capped ends
      const drawVerticalFlange = (fx: number, color: string = pPal.flange, width = 4, extraH = 2.5) => {
        ctx.fillStyle = color;
        ctx.fillRect(fx, midY - pipeHalfH - extraH, width, pipeHalfH * 2 + extraH * 2);
        ctx.strokeStyle = pPal.outline;
        ctx.lineWidth = 1;
        ctx.strokeRect(fx, midY - pipeHalfH - extraH, width, pipeHalfH * 2 + extraH * 2);
      };

      if (wallLeft) {
        drawVerticalFlange(x - 1, pPal.endCap, 5, 4);
      } else if (connectsLeft) {
        drawVerticalFlange(x + 0.5);
      } else if (tile.type === 'pipe') {
        drawVerticalFlange(pipeLeft - 1.5, pPal.endCap);
      }

      if (wallRight) {
        drawVerticalFlange(x + s - 4, pPal.endCap, 5, 4);
      } else if (connectsRight) {
        drawVerticalFlange(x + s - 4.5);
      } else if (tile.type === 'pipe') {
        drawVerticalFlange(pipeRight - 2.5, pPal.endCap);
      }

      if (tile.type === 'steam_pipe') {
        const cycle = (time + (tile.steamPhase ?? 0)) % 3.4;
        const warning = cycle >= 1.8 && cycle < 2.4;
        const erupting = cycle >= 2.4;
        const ventDir = tile.steamDir ?? 'up';

        const nozzleColor = erupting ? '#ef4444' : warning ? '#f59e0b' : '#b45309';
        const nozzleHi = erupting ? '#fca5a5' : warning ? '#fde68a' : '#f59e0b';
        const branchHalfW = 5.5; // 11px T-branch stem

        const drawVerticalBranch = (toTop: boolean) => {
          const by = toTop ? y + 4 : midY;
          const bh = toTop ? midY - (y + 4) : y + s - 4 - midY;
          const bx = midX - branchHalfW;
          ctx.fillStyle = pPal.stop2;
          ctx.fillRect(bx, by, branchHalfW * 2, bh);
          ctx.fillStyle = pPal.stop0;
          ctx.fillRect(bx, by, 2.4, bh);
          ctx.fillStyle = pPal.stop1;
          ctx.fillRect(bx + 2.2, by, 2.8, bh);
          ctx.fillStyle = pPal.stop3;
          ctx.fillRect(bx + branchHalfW * 2 - 2.6, by, 2.6, bh);
          ctx.strokeStyle = pPal.outline;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bx, by, branchHalfW * 2, bh);

          // Flared brass/heat-tinted vent flange at the tip of the T-stem
          const mouthY = toTop ? y + 2 : y + s - 6;
          ctx.fillStyle = nozzleColor;
          ctx.fillRect(midX - branchHalfW - 2.5, mouthY, branchHalfW * 2 + 5, 4);
          ctx.fillStyle = nozzleHi;
          ctx.fillRect(midX - branchHalfW - 1, mouthY + 0.8, 3.5, 2.4);
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1;
          ctx.strokeRect(midX - branchHalfW - 2.5, mouthY, branchHalfW * 2 + 5, 4);
        };

        // Draw T-branch ONLY in this steam_pipe's randomized vent direction
        if (ventDir === 'up') {
          drawVerticalBranch(true);
        } else if (ventDir === 'down') {
          drawVerticalBranch(false);
        }

        // Unconnected horizontal ends: heated flared vent mouth if venting horizontally, else closed end-cap
        if (!connectsLeft) {
          if (ventDir === 'left') {
            drawVerticalFlange(pipeLeft - 2, nozzleColor, 4.5, 3);
            ctx.fillStyle = nozzleHi;
            ctx.fillRect(pipeLeft - 1, midY - pipeHalfH - 1.5, 2.5, 3.5);
          } else {
            drawVerticalFlange(pipeLeft - 1.5, pPal.endCap);
          }
        }
        if (!connectsRight) {
          if (ventDir === 'right') {
            drawVerticalFlange(pipeRight - 2.5, nozzleColor, 4.5, 3);
            ctx.fillStyle = nozzleHi;
            ctx.fillRect(pipeRight - 1.5, midY - pipeHalfH - 1.5, 2.5, 3.5);
          } else {
            drawVerticalFlange(pipeRight - 2.5, pPal.endCap);
          }
        }

        // Central T-junction collar & color-changing pressure valve wheel (grey -> amber warning -> red erupting)
        ctx.fillStyle = pPal.stop0;
        ctx.beginPath();
        ctx.roundRect(midX - 8, midY - 8, 16, 16, 3);
        ctx.fill();
        ctx.strokeStyle = pPal.outline;
        ctx.lineWidth = 1.3;
        ctx.stroke();

        ctx.fillStyle = erupting ? '#ef4444' : warning ? '#f59e0b' : '#cbd5e1';
        ctx.beginPath();
        ctx.arc(midX, midY, 5.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Cross spokes on the pressure valve wheel
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(midX - 4, midY);
        ctx.lineTo(midX + 4, midY);
        ctx.moveTo(midX, midY - 4);
        ctx.lineTo(midX, midY + 4);
        ctx.stroke();
      }
      break;
    }

    case 'dynamite': {
      // Bundle of TNT sticks buried inside a small earthen niche
      const bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      ctx.fillStyle = 'rgba(10, 8, 8, 0.62)';
      ctx.beginPath();
      ctx.roundRect(x + 7, y + 8, s - 14, s - 12, 8);
      ctx.fill();

      const stickXs = [x + 11, x + 21, x + 31];
      for (const sx of stickXs) {
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.roundRect(sx, y + 12, 9, s - 18, 4);
        ctx.fill();
        ctx.fillStyle = '#f87171';
        ctx.fillRect(sx + 2, y + 14, 2, s - 22);
      }
      // Black binding straps & white TNT band
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x + 10, y + 17, 31, 4);
      ctx.fillRect(x + 10, y + s - 13, 31, 4);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 12, y + 23, 27, 11);
      ctx.fillStyle = '#991b1b';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TNT', x + s / 2, y + 32);

      // Soil clods partially burying the bottom of the TNT bundle
      ctx.fillStyle = EARTH_STYLE[bgKind].ring;
      ctx.beginPath();
      ctx.ellipse(x + 17, y + s - 6, 8, 3.8, 0.1, 0, Math.PI * 2);
      ctx.ellipse(x + 34, y + s - 6, 8, 3.8, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Fuse cord
      ctx.strokeStyle = '#d6d3d1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + s / 2, y + 12);
      ctx.quadraticCurveTo(x + s / 2 + 5, y + 6, x + s / 2 + 10, y + 6);
      ctx.stroke();

      if (tile.fuseTimer !== undefined) {
        const flash = Math.sin(time * 32) > 0;
        ctx.fillStyle = flash ? '#fde047' : '#f97316';
        ctx.beginPath();
        ctx.arc(x + s / 2 + 10, y + 6, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'escape_hatch': {
      const sealed = Boolean(tile.triggered);
      ctx.fillStyle = sealed ? 'rgba(30, 41, 59, 0.25)' : 'rgba(16, 185, 129, 0.14)';
      ctx.fillRect(x, y, s, s);
      ctx.fillStyle = sealed ? '#1e293b' : '#065f46';
      ctx.beginPath();
      ctx.roundRect(x + 6, y + 4, s - 12, s - 4, [14, 14, 0, 0]);
      ctx.fill();
      ctx.strokeStyle = sealed ? '#475569' : '#34d399';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      if (sealed) {
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 10, y + 14);
        ctx.lineTo(x + s - 10, y + 14);
        ctx.moveTo(x + 10, y + s - 10);
        ctx.lineTo(x + s - 10, y + s - 10);
        ctx.stroke();
        ctx.fillStyle = '#f87171';
        ctx.font = 'bold 8.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SEALED', x + s / 2, y + 31);
      } else {
        ctx.fillStyle = '#ecfdf5';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('EXIT', x + s / 2, y + 22);
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 8.5px sans-serif';
        ctx.fillText('1.25x', x + s / 2, y + 34);
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(x + s - 14, y + s / 2 + 4, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'tar_oil': {
      // Crude tar pocket contained inside surrounding rock / hellstone / earth casing
      const bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      const cx = x + s / 2;
      const cy = y + s / 2;

      // Craggy hollowed-out pocket in the stone holding viscous black tar
      const tracePocket = (expand: number) => {
        const p = tile.variant % 2 === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(x + 9 - expand, y + 13 - expand);
        ctx.quadraticCurveTo(cx, y + 6 - expand + p * 1.5, x + s - 9 + expand, y + 12 - expand);
        ctx.quadraticCurveTo(x + s - 5 + expand, cy + p * 2, x + s - 8 + expand, y + s - 10 + expand);
        ctx.quadraticCurveTo(cx - p * 2, y + s - 6 + expand, x + 9 - expand, y + s - 11 + expand);
        ctx.quadraticCurveTo(x + 5 - expand, cy - p * 2, x + 9 - expand, y + 13 - expand);
        ctx.closePath();
      };

      // Shadowed stone cavity lip
      ctx.fillStyle = EARTH_STYLE[bgKind].rim;
      tracePocket(2.2);
      ctx.fill();

      // Glossy pitch-black crude tar filling the rocky cavity
      ctx.fillStyle = '#09090b';
      tracePocket(0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(124, 45, 18, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Wet oily amber & slate specular sheen inside the pool
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.4)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x + 13, y + 17 + (tile.variant % 2) * 2);
      ctx.quadraticCurveTo(cx, y + 12, x + s - 13, y + 19);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(254, 215, 170, 0.18)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + 14, y + s - 15);
      ctx.quadraticCurveTo(cx + 2, y + s - 11, x + s - 14, y + s - 14);
      ctx.stroke();

      // Slow popping tar bubbles inside the pocket
      for (let i = 0; i < 3; i++) {
        const phase = (time * 0.9 + tile.variant * 0.25 + i * 0.33) % 1;
        const bx = x + 16 + i * 10;
        const by = y + s - 14 - phase * 18;
        const br = 1.7 + Math.sin(phase * Math.PI) * 2.1;
        ctx.fillStyle = '#27272a';
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.5)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }

      // Small viscous tar seep drips hugging the lower stone rim
      ctx.fillStyle = '#09090b';
      ctx.fillRect(x + 15, y + s - 11, 3.5, 5);
      ctx.fillRect(x + s - 19, y + s - 11, 3, 4.5);

      if (tile.hp < tile.maxHp) {
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 11, y + 11);
        ctx.lineTo(cx, cy);
        ctx.lineTo(x + 20, y + s - 10);
        ctx.stroke();
      }
      break;
    }

    case 'bile_acid': {
      // Glowing battery-acid green visceral pocket contained inside surrounding flesh/earth
      const bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
      const cx = x + s / 2;
      const cy = y + s / 2;

      const traceAcidPocket = (expand: number) => {
        const p = tile.variant % 2 === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(x + 9 - expand, y + 12 - expand);
        ctx.quadraticCurveTo(cx, y + 5 - expand + p * 1.5, x + s - 9 + expand, y + 11 - expand);
        ctx.quadraticCurveTo(x + s - 5 + expand, cy + p * 2, x + s - 8 + expand, y + s - 10 + expand);
        ctx.quadraticCurveTo(cx - p * 2, y + s - 6 + expand, x + 9 - expand, y + s - 10 + expand);
        ctx.quadraticCurveTo(x + 5 - expand, cy - p * 2, x + 9 - expand, y + 12 - expand);
        ctx.closePath();
      };

      // Corroded mucosal cavity rim
      ctx.fillStyle = EARTH_STYLE[bgKind].rim;
      traceAcidPocket(2.2);
      ctx.fill();

      // Radioactive battery-acid green pool
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = getAcidPoolGrad(ctx);
      const p = tile.variant % 2 === 0 ? 1 : -1;
      const hs = s / 2;
      ctx.beginPath();
      ctx.moveTo(-hs + 9, -hs + 12);
      ctx.quadraticCurveTo(0, -hs + 5 + p * 1.5, hs - 9, -hs + 11);
      ctx.quadraticCurveTo(hs - 5, p * 2, hs - 8, hs - 10);
      ctx.quadraticCurveTo(-p * 2, hs - 6, -hs + 9, hs - 10);
      ctx.quadraticCurveTo(-hs + 5, -p * 2, -hs + 9, -hs + 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(217, 249, 157, 0.8)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.restore();

      // Caustic neon highlight ripples
      ctx.strokeStyle = 'rgba(236, 252, 203, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + 13, y + 16 + (tile.variant % 2) * 2);
      ctx.quadraticCurveTo(cx, y + 11, x + s - 13, y + 18);
      ctx.stroke();

      // Rising bubbling battery-acid blisters
      for (let i = 0; i < 3; i++) {
        const phase = (time * 1.25 + tile.variant * 0.27 + i * 0.34) % 1;
        const bx = x + 15 + i * 9.5;
        const by = y + s - 13 - phase * 19;
        const br = 1.8 + Math.sin(phase * Math.PI) * 2.2;
        ctx.fillStyle = '#d9f99d';
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#365314';
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }

      // Dripping toxic lime ooze along the bottom rim
      ctx.fillStyle = '#84cc16';
      ctx.fillRect(x + 15, y + s - 11, 3.5, 5.5);
      ctx.fillRect(x + s - 19, y + s - 11, 3, 4.5);

      if (tile.hp < tile.maxHp) {
        ctx.strokeStyle = '#ecfccb';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 11, y + 11);
        ctx.lineTo(cx, cy);
        ctx.lineTo(x + 20, y + s - 10);
        ctx.stroke();
      }
      break;
    }

    case 'shock_relic': {
      // Ancient Ruins sandstone & clockwork brass-gear capacitor trap
      const armed = tile.fuseTimer !== undefined;
      const spent = Boolean(tile.triggered) && !armed;
      ctx.fillStyle = '#5c4623';
      ctx.fillRect(x, y, s, s);
      ctx.strokeStyle = '#2e220f';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x + 0.8, y + 0.8, s - 1.6, s - 1.6);

      // Recessed dark gear cavity with bronze rim
      ctx.fillStyle = '#231809';
      ctx.beginPath();
      ctx.roundRect(x + 5, y + 5, s - 10, s - 10, 4);
      ctx.fill();
      ctx.strokeStyle = spent ? '#78716c' : '#d97706';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const cx = x + s / 2;
      const cy = y + s / 2;
      const spin = armed ? time * 9.5 : spent ? 0 : time * 0.55 + tile.variant;
      const pulse = armed ? 0.5 + 0.5 * Math.sin(time * 24) : 0.35;

      // 4 interlocking brass/copper clockwork gears
      drawRelicGear(ctx, cx - 9.5, cy - 8.5, 9.5, 6.8, 7, spin, '#d97706', '#78350f');
      drawRelicGear(ctx, cx + 10, cy + 9, 9.5, 6.8, 7, -spin + 0.45, '#b45309', '#451a03');
      drawRelicGear(ctx, cx + 9.5, cy - 9.5, 7.0, 4.9, 6, -spin * 1.2, '#f59e0b', '#78350f');
      drawRelicGear(ctx, cx - 9.5, cy + 9.5, 6.8, 4.7, 6, spin * 1.2 + 0.3, '#ca8a04', '#713f12');

      if (armed) {
        const ringR = 26 + ((time * 90) % Math.max(24, SHOCK_RADIUS_PX - 26));
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        drawRadialGlowSprite(ctx, 'shock_relic_glow', cx, cy, 22, SHOCK_GLOW_STOPS, pulse, 22, 2);
      }

      ctx.fillStyle = spent
        ? '#334155'
        : armed
        ? pulse > 0.5
          ? '#fde047'
          : '#22d3ee'
        : '#155e75';
      ctx.beginPath();
      ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = spent ? '#64748b' : '#fbbf24';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      break;
    }

    case 'loot': {
      const buried = isBuriedInStratum(rows, r, c);
      let bgKind: EarthTileType = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
        ctx.fillStyle = 'rgba(10, 7, 6, 0.58)';
        ctx.beginPath();
        ctx.ellipse(x + s / 2, y + s / 2 + 4, 16, 11, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      const bob = buried ? 0 : Math.sin(time * 5 + x) * 3;
      const cx = x + s / 2;
      const cy = y + s / 2 + bob + 2;
      const isGoldRush = goldRushIntensity > 0;

      ctx.save();
      if (tile.goldRushBonus && isGoldRush) {
        ctx.globalAlpha = 0.52 + 0.48 * goldRushIntensity;
      }
      if (isGoldRush) {
        drawGoldVisionGlow(ctx, cx, cy, time, x + y, goldRushIntensity);
      } else {
        drawPositiveItemGlint(ctx, cx, cy, time, x + y, '250, 204, 21', '#fef9c3', 18);
      }

      // Pile of stacked gold coins
      const coins = [
        { ox: -8, oy: 6 },
        { ox: 0, oy: 7 },
        { ox: 8, oy: 6 },
        { ox: -4, oy: 1 },
        { ox: 5, oy: 1 },
        { ox: 0, oy: -4 },
      ];
      for (const coin of coins) {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.ellipse(cx + coin.ox, cy + coin.oy, 5.8, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.3;
        ctx.stroke();

        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.ellipse(cx + coin.ox - 1.2, cy + coin.oy - 0.8, 2.2, 1, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Twinkling star sparkle on the top coin
      if (Math.sin(time * 6 + x) > 0.35) {
        drawGoldSparkle(ctx, cx + 1, cy - 6, 4, 0.95, '#fef9c3');
      }
      ctx.restore();

      if (buried) {
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
        ctx.beginPath();
        ctx.ellipse(x + s / 2, y + s / 2 + 12, 14, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'sharp_edge': {
      const buried = isBuriedInStratum(rows, r, c);
      const isGolden = goldRushIntensity > 0;
      const glowScale = goldRushIntensity;
      let bgKind: EarthTileType = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
        ctx.fillStyle = isGolden ? 'rgba(42, 28, 6, 0.62)' : 'rgba(10, 7, 6, 0.58)';
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2 + 1, 15, 0, Math.PI * 2);
        ctx.fill();
      }
      const bob = buried ? 0 : Math.sin(time * 5 + y) * 3;
      ctx.save();
      if (tile.goldRushBonus && goldRushIntensity > 0) {
        ctx.globalAlpha = 0.52 + 0.48 * goldRushIntensity;
      }
      if (isGolden) {
        drawGoldVisionGlow(ctx, x + s / 2, y + s / 2 + bob, time, x * 0.7 + y, glowScale);
      } else {
        drawPositiveItemGlint(
          ctx,
          x + s / 2,
          y + s / 2 + bob,
          time,
          x * 0.7 + y,
          '249, 115, 22',
          '#fed7aa',
          20
        );
      }
      ctx.save();
      ctx.translate(x + s / 2, y + s / 2 + bob - 5);
      ctx.rotate(-0.22);
      drawJackhammerSprite(ctx, false, isGolden);
      ctx.restore();
      if (isGolden && Math.sin(time * 8 + x + y) > 0.2) {
        drawGoldSparkle(ctx, x + s / 2 + 9, y + s / 2 - 9 + bob, 4.5, 0.95 * glowScale);
      }
      ctx.restore();
      if (buried) {
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
        ctx.beginPath();
        ctx.ellipse(x + s / 2, y + s / 2 + 12, 13, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'lantern_flare': {
      const buried = isBuriedInStratum(rows, r, c);
      const isGolden = goldRushIntensity > 0;
      const glowScale = goldRushIntensity;
      let bgKind: EarthTileType = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
        ctx.fillStyle = isGolden ? 'rgba(42, 28, 6, 0.62)' : 'rgba(10, 7, 6, 0.58)';
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2 + 1, 14, 0, Math.PI * 2);
        ctx.fill();
      }
      const bob = buried ? 0 : Math.sin(time * 5 + x) * 3;
      ctx.save();
      if (tile.goldRushBonus && goldRushIntensity > 0) {
        ctx.globalAlpha = 0.52 + 0.48 * goldRushIntensity;
      }
      if (isGolden) {
        drawGoldVisionGlow(ctx, x + s / 2, y + s / 2 + bob, time, x + y * 0.7, glowScale);
      } else {
        drawPositiveItemGlint(
          ctx,
          x + s / 2,
          y + s / 2 + bob,
          time,
          x + y * 0.7,
          '251, 146, 60',
          '#fef9c3',
          20
        );
      }
      // Solid 24k gold canister during Gold Rush, brass & orange flare normally
      ctx.fillStyle = isGolden ? '#facc15' : '#ea580c';
      ctx.beginPath();
      ctx.roundRect(x + s / 2 - 7, y + s / 2 - 11 + bob, 14, 21, 4);
      ctx.fill();
      ctx.strokeStyle = isGolden ? '#a16207' : '#7c2d12';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      if (isGolden) {
        // Metallic gold highlight stripe
        ctx.fillStyle = 'rgba(254, 249, 195, 0.65)';
        ctx.fillRect(x + s / 2 - 4.5, y + s / 2 - 9 + bob, 2.5, 16);
      }
      // Top cap & glowing flame window
      ctx.fillStyle = isGolden ? '#fef08a' : '#fbbf24';
      ctx.fillRect(x + s / 2 - 5, y + s / 2 - 13 + bob, 10, 3);
      ctx.fillStyle = isGolden ? '#ffffff' : '#fef08a';
      ctx.beginPath();
      ctx.arc(x + s / 2, y + s / 2 + bob, isGolden ? 5 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      if (isGolden && Math.sin(time * 8 + x * 1.3) > 0.2) {
        drawGoldSparkle(ctx, x + s / 2 - 8, y + s / 2 - 10 + bob, 4.5, 0.95 * glowScale);
      }
      ctx.restore();
      if (buried) {
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
        ctx.beginPath();
        ctx.ellipse(x + s / 2, y + s / 2 + 10, 11, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'bore_bomb': {
      const buried = isBuriedInStratum(rows, r, c);
      const isGolden = goldRushIntensity > 0;
      const glowScale = goldRushIntensity;
      let bgKind: EarthTileType = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
        ctx.fillStyle = isGolden ? 'rgba(42, 28, 6, 0.62)' : 'rgba(14, 11, 8, 0.58)';
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2 + 1, 16, 0, Math.PI * 2);
        ctx.fill();
      }
      const bob = buried ? 0 : Math.sin(time * 5.2 + x + y) * 2.5;
      const cx = x + s / 2;
      const cy = y + s / 2 + bob;

      ctx.save();
      if (tile.goldRushBonus && goldRushIntensity > 0) {
        ctx.globalAlpha = 0.52 + 0.48 * goldRushIntensity;
      }
      if (isGolden) {
        drawGoldVisionGlow(ctx, cx, cy, time, x * 0.9 + y * 0.5, glowScale);
      } else {
        drawPositiveItemGlint(ctx, cx, cy, time, x * 0.9 + y * 0.5, '56, 189, 248', '#e0f2fe', 20);
      }

      // Simple vintage wooden plunger detonator box (gilded gold in Gold Rush)
      drawBoreChargeSprite(ctx, cx, cy, isGolden, time, y);

      if (isGolden && Math.sin(time * 8 + x * 0.9 + y) > 0.2) {
        drawGoldSparkle(ctx, cx + 9, cy - 10, 4.5, 0.95 * glowScale);
      }
      ctx.restore();
      if (buried) {
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
        ctx.beginPath();
        ctx.ellipse(cx, y + s / 2 + 13, 12, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'moonshine': {
      const buried = isBuriedInStratum(rows, r, c);
      const isGolden = goldRushIntensity > 0;
      const glowScale = goldRushIntensity;
      let bgKind: EarthTileType = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
        ctx.fillStyle = isGolden ? 'rgba(42, 28, 6, 0.62)' : 'rgba(8, 28, 21, 0.56)';
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2 + 1, 16, 0, Math.PI * 2);
        ctx.fill();
      }
      const bob = buried ? 0 : Math.sin(time * 4.8 + x + y) * 2.4;
      const cx = x + s / 2;
      const cy = y + s / 2 + bob;

      ctx.save();
      if (tile.goldRushBonus && goldRushIntensity > 0) {
        ctx.globalAlpha = 0.52 + 0.48 * goldRushIntensity;
      }
      if (isGolden) {
        drawGoldVisionGlow(ctx, cx, cy, time, x * 0.7 + y * 0.6, glowScale);
      } else {
        drawPositiveItemGlint(ctx, cx, cy, time, x * 0.7 + y * 0.6, '52, 211, 153', '#d1fae5', 20);
      }
      drawMoonshineSprite(ctx, cx, cy, isGolden, time, x + y);
      if (isGolden && Math.sin(time * 8 + x + y) > 0.2) {
        drawGoldSparkle(ctx, cx + 9, cy - 10, 4.5, 0.95 * glowScale);
      }
      ctx.restore();
      if (buried) {
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
        ctx.beginPath();
        ctx.ellipse(cx, y + s / 2 + 13, 12, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'mushroom': {
      const buried = isBuriedInStratum(rows, r, c);
      let bgKind: EarthTileType = 'dirt';
      if (buried) {
        bgKind = drawEmbeddedStratumBg(ctx, rows, r, c, tile.variant, x, y, s, n);
        ctx.fillStyle = 'rgba(28, 12, 34, 0.52)';
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2 + 2, 15, 0, Math.PI * 2);
        ctx.fill();
      }
      const cx = x + s / 2;
      const cy = y + s / 2;
      drawMushroomSprite(ctx, cx, cy, tile.variant, time, x + y);
      if (buried) {
        ctx.fillStyle = EARTH_STYLE[bgKind].ring;
        ctx.beginPath();
        ctx.ellipse(cx, y + s / 2 + 13, 12, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'bounce_cap': {
      const cx = x + s / 2;
      const baseBottom = y + s - 2;
      const squish =
        tile.fuseTimer !== undefined && tile.fuseTimer > 0
          ? Math.sin(Math.min(1, tile.fuseTimer / 0.26) * Math.PI)
          : 0;
      const pulse = 0.72 + 0.28 * Math.sin(time * 4.5 + cx * 0.05);

      // Anchored moss-earth dirt chunk + hanging roots so the mushroom never looks mid-air floating
      ctx.save();
      ctx.translate(cx, baseBottom);

      // Dangling subterranean root tendrils underneath the turf clump
      ctx.strokeStyle = '#3f2818';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-10, 1);
      ctx.quadraticCurveTo(-12, 6, -9, 10);
      ctx.moveTo(-1, 2);
      ctx.quadraticCurveTo(2, 7, 0, 11);
      ctx.moveTo(9, 1);
      ctx.quadraticCurveTo(11, 5, 8, 9);
      ctx.stroke();

      // Rugged moss-earth soil mound under the mushroom stalk
      ctx.fillStyle = '#0f4c42';
      ctx.beginPath();
      ctx.moveTo(-19, -2);
      ctx.quadraticCurveTo(-16, -8, 0, -8);
      ctx.quadraticCurveTo(16, -8, 19, -2);
      ctx.lineTo(15, 3);
      ctx.lineTo(6, 5);
      ctx.lineTo(-4, 4);
      ctx.lineTo(-14, 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#042f2e';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Mossy teal-green turf highlight along the top edge of the dirt mound
      ctx.fillStyle = '#14b8a6';
      ctx.beginPath();
      ctx.ellipse(0, -6.5, 17, 3, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2dd4bf';
      ctx.fillRect(-13, -7.5, 5, 2);
      ctx.fillRect(7, -7.5, 6, 2);

      // Springy mushroom body growing out of the dirt clump
      ctx.translate(0, -5);
      ctx.scale(1 + squish * 0.24, 1 - squish * 0.34);

      // Soft electric cobalt-blue bounce aura (distinct from green moss, purple shrooms, red & gold)
      drawRadialGlowSprite(ctx, 'bounce_cap_glow', 0, -18, 26, BOUNCE_GLOW_STOPS, pulse, 26, 3);

      // Sturdy pale-cream mushroom stalk anchored into the dirt clump
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.roundRect(-7, -18, 14, 19, 4);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(1, -18, 6, 19);

      // Wide springy dome cap (vivid royal/sky blue so it pops immediately in fast-paced runs)
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.ellipse(0, -18, 21, 13, 0, Math.PI, Math.PI * 2);
      ctx.lineTo(21, -14);
      ctx.quadraticCurveTo(0, -11, -21, -14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 1.7;
      ctx.stroke();

      // Bright electric-blue top highlight & crisp ice-white spots
      ctx.fillStyle = '#60a5fa';
      ctx.beginPath();
      ctx.ellipse(0, -22, 16, 7, 0, Math.PI, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#eff6ff';
      ctx.beginPath();
      ctx.arc(-9, -21, 2.6, 0, Math.PI * 2);
      ctx.arc(2, -25, 3.1, 0, Math.PI * 2);
      ctx.arc(11, -20, 2.3, 0, Math.PI * 2);
      ctx.fill();

      // Subtle upward bounce chevron
      ctx.strokeStyle = `rgba(191, 219, 254, ${(0.78 * pulse).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, -34);
      ctx.lineTo(0, -38);
      ctx.lineTo(4, -34);
      ctx.stroke();

      ctx.restore();
      break;
    }

    case 'extra_life':
    case 'turbo_drill':
    case 'astral_flask':
    case 'flare_pack': {
      const info = LOOT_ROOM_BUFF_INFO[tile.type];
      const isGolden = goldRushIntensity > 0;
      const glowScale = goldRushIntensity;
      const bob = Math.sin(time * 4.5 + x) * 2.5;
      const cx = x + s / 2;
      const cy = y + s / 2 + bob - 3;

      ctx.save();
      if (isGolden) {
        drawGoldVisionGlow(ctx, cx, cy, time, x + y, glowScale);
      } else {
        drawPositiveItemGlint(ctx, cx, cy, time, x + y, info.auraRgb, info.sparkle, 22);
      }
      drawLootBuffSprite(ctx, tile.type, cx, cy, time, x + y);
      ctx.restore();
      break;
    }
  }

  // Stone choice altar pedestal under 200m+ Loot Room buff items (plaque renders post-lighting in renderer.ts)
  if (tile.checkpointRoom !== undefined && tile.type !== 'escape_hatch') {
    ctx.save();
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(x + 7, y + s - 9, s - 14, 8, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.fillRect(x + 12, y + s - 7, s - 24, 1.5);
    ctx.restore();
  }

  // Damage cracks on partially damaged blocks
  if (Number.isFinite(tile.maxHp) && tile.hp > 0 && tile.hp < tile.maxHp) {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x + 11, y + 11);
    ctx.lineTo(x + s * 0.48, y + s * 0.46);
    ctx.lineTo(x + s * 0.34, y + s * 0.78);
    if (tile.maxHp - tile.hp >= 2) {
      ctx.moveTo(x + s - 11, y + 14);
      ctx.lineTo(x + s * 0.52, y + s * 0.5);
      ctx.lineTo(x + s * 0.72, y + s * 0.84);
    }
    if (tile.maxHp >= 6 && tile.hp <= Math.ceil(tile.maxHp * 0.4)) {
      ctx.moveTo(x + 8, y + s * 0.52);
      ctx.lineTo(x + s * 0.46, y + s * 0.56);
      ctx.lineTo(x + s - 9, y + s * 0.44);
    }
    ctx.stroke();
  }
}

